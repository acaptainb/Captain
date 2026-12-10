//! Captain desktop host (Tauri 2). Exposes only narrow vault, storage,
//! encrypted object-store, and loopback Ollama commands to the frontend:
//! no shell, filesystem, or outbound internet capabilities (doc 06 §5, D-003).

mod ai;
mod cp_runner;
mod storage;
mod vault;

use ai::{AiManager, AiMessage, AiRuntimeStatus, DEFAULT_OLLAMA_ADDR};
use cp_runner::{detect_cp_runtimes, run_cp_tests, CpRunSummary, CpRuntimeInfo, CpTestCaseIn};
use serde::Serialize;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use storage::{migrate_plaintext_to_encrypted, RecordIn, SearchEntry, SearchHit, SearchStatus, SearchText, StorageInfo, Store};
use tauri::{AppHandle, Emitter, Manager, State};
use vault::{calibrate, change_password, create, create_backup, delete_object, load_object, open_and_verify_backup, save_object, sqlcipher_key_hex, unlock_with_password, unlock_with_recovery, verify_backup, BackupSummary, SecretKey, VaultHeader};

type CmdResult<T> = Result<T, String>;

fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}

struct VaultInner {
    store: Option<Store>,
    dek: Option<SecretKey>,
}

pub struct VaultManager {
    data_dir: PathBuf,
    header_path: PathBuf,
    db_path: PathBuf,
    objects_dir: PathBuf,
    inner: Mutex<VaultInner>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultStatusOut {
    pub state: String,
    pub has_plaintext_db: bool,
    pub encrypted: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultCreateOut {
    pub recovery_key: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct AiChunkPayload {
    request_id: String,
    content: String,
}

impl VaultManager {
    fn new(data_dir: PathBuf) -> Self {
        let header_path = data_dir.join("vault.json");
        let db_path = data_dir.join("captain.sqlite3");
        let objects_dir = data_dir.join("objects");
        Self {
            data_dir,
            header_path,
            db_path,
            objects_dir,
            inner: Mutex::new(VaultInner { store: None, dek: None }),
        }
    }

    fn status(&self) -> VaultStatusOut {
        let guard = self.inner.lock().expect("vault mutex poisoned");
        if guard.store.is_some() && guard.dek.is_some() {
            return VaultStatusOut {
                state: "unlocked".into(),
                has_plaintext_db: false,
                encrypted: true,
            };
        }
        if self.header_path.exists() {
            return VaultStatusOut {
                state: "locked".into(),
                has_plaintext_db: false,
                encrypted: true,
            };
        }
        VaultStatusOut {
            state: "uninitialized".into(),
            has_plaintext_db: self.db_path.exists(),
            encrypted: false,
        }
    }

    fn with_store<R>(&self, f: impl FnOnce(&Store) -> Result<R, storage::StoreError>) -> CmdResult<R> {
        let guard = self.inner.lock().expect("vault mutex poisoned");
        let store = guard.store.as_ref().ok_or_else(|| "vault is locked".to_string())?;
        f(store).map_err(err)
    }

    fn with_dek<R>(&self, f: impl FnOnce(&SecretKey) -> CmdResult<R>) -> CmdResult<R> {
        let guard = self.inner.lock().expect("vault mutex poisoned");
        let dek = guard.dek.as_ref().ok_or_else(|| "vault is locked".to_string())?;
        f(dek)
    }

    fn read_header(&self) -> CmdResult<VaultHeader> {
        let raw = std::fs::read_to_string(&self.header_path).map_err(|_| "vault has not been created yet".to_string())?;
        serde_json::from_str(&raw).map_err(|_| "vault header is unreadable".to_string())
    }

    fn write_header(&self, header: &VaultHeader) -> CmdResult<()> {
        std::fs::create_dir_all(&self.data_dir).map_err(err)?;
        let json = serde_json::to_string_pretty(header).map_err(err)?;
        let tmp = self.data_dir.join("vault.json.tmp");
        std::fs::write(&tmp, json).map_err(err)?;
        std::fs::rename(&tmp, &self.header_path).map_err(err)?;
        Ok(())
    }
}

#[tauri::command]
fn vault_status(vault: State<'_, Arc<VaultManager>>) -> VaultStatusOut {
    vault.status()
}

#[tauri::command]
async fn vault_create(vault: State<'_, Arc<VaultManager>>, password: String) -> CmdResult<VaultCreateOut> {
    let vm = vault.inner().clone();
    tauri::async_runtime::spawn_blocking(move || -> CmdResult<VaultCreateOut> {
        if vm.header_path.exists() {
            return Err("vault already exists".into());
        }
        let (kdf, _) = calibrate(Duration::from_millis(350)).map_err(err)?;
        let created = create(&password, kdf).map_err(err)?;
        let key_hex = sqlcipher_key_hex(&created.dek);
        let store = if vm.db_path.exists() {
            migrate_plaintext_to_encrypted(&vm.db_path, &key_hex).map_err(err)?
        } else {
            Store::open_encrypted(&vm.db_path, &key_hex).map_err(err)?
        };
        vm.write_header(&created.header)?;
        let mut guard = vm.inner.lock().expect("vault mutex poisoned");
        guard.store = Some(store);
        guard.dek = Some(created.dek);
        Ok(VaultCreateOut { recovery_key: created.recovery_key })
    })
    .await
    .map_err(err)?
}

#[tauri::command]
async fn vault_unlock(vault: State<'_, Arc<VaultManager>>, secret: String, is_recovery: bool) -> CmdResult<()> {
    let vm = vault.inner().clone();
    tauri::async_runtime::spawn_blocking(move || -> CmdResult<()> {
        let header = vm.read_header()?;
        let dek = if is_recovery {
            unlock_with_recovery(&header, &secret).map_err(err)?
        } else {
            unlock_with_password(&header, &secret).map_err(err)?
        };
        let key_hex = sqlcipher_key_hex(&dek);
        let store = Store::open_encrypted(&vm.db_path, &key_hex).map_err(err)?;
        let mut guard = vm.inner.lock().expect("vault mutex poisoned");
        guard.store = Some(store);
        guard.dek = Some(dek);
        Ok(())
    })
    .await
    .map_err(err)?
}

#[tauri::command]
fn vault_lock(vault: State<'_, Arc<VaultManager>>) {
    let mut guard = vault.inner.lock().expect("vault mutex poisoned");
    guard.store = None;
    guard.dek = None;
}

#[tauri::command]
async fn vault_change_password(vault: State<'_, Arc<VaultManager>>, recovery_key: String, new_password: String) -> CmdResult<()> {
    let vm = vault.inner().clone();
    tauri::async_runtime::spawn_blocking(move || -> CmdResult<()> {
        let header = vm.read_header()?;
        let dek = {
            let guard = vm.inner.lock().expect("vault mutex poisoned");
            guard.dek.clone().ok_or_else(|| "vault is locked".to_string())?
        };
        let next = change_password(&header, &dek, &recovery_key, &new_password, header.kdf).map_err(err)?;
        vm.write_header(&next)?;
        Ok(())
    })
    .await
    .map_err(err)?
}

#[tauri::command]
fn object_put(vault: State<'_, Arc<VaultManager>>, id: String, bytes: Vec<u8>) -> CmdResult<()> {
    vault.with_dek(|dek| save_object(&vault.objects_dir, dek, &id, &bytes).map_err(err))
}

#[tauri::command]
fn object_get(vault: State<'_, Arc<VaultManager>>, id: String) -> CmdResult<Option<Vec<u8>>> {
    vault.with_dek(|dek| load_object(&vault.objects_dir, dek, &id).map_err(err))
}

#[tauri::command]
fn object_delete(vault: State<'_, Arc<VaultManager>>, id: String) -> CmdResult<bool> {
    vault.with_dek(|_| delete_object(&vault.objects_dir, &id).map_err(err))
}

#[tauri::command]
fn record_put(vault: State<'_, Arc<VaultManager>>, collection: String, id: String, sort_key: String, data: String, search: Option<SearchText>) -> CmdResult<()> {
    vault.with_store(|store| store.put_many(&collection, &[RecordIn { id, sort_key, data, search }]))
}

#[tauri::command]
fn record_put_many(vault: State<'_, Arc<VaultManager>>, collection: String, records: Vec<RecordIn>) -> CmdResult<()> {
    vault.with_store(|store| store.put_many(&collection, &records))
}

#[tauri::command]
fn record_get(vault: State<'_, Arc<VaultManager>>, collection: String, id: String) -> CmdResult<Option<String>> {
    vault.with_store(|store| store.get(&collection, &id))
}

#[tauri::command]
fn record_list(vault: State<'_, Arc<VaultManager>>, collection: String, descending: bool, limit: Option<u32>) -> CmdResult<Vec<String>> {
    vault.with_store(|store| store.list(&collection, descending, limit))
}

#[tauri::command]
fn record_delete(vault: State<'_, Arc<VaultManager>>, collection: String, id: String) -> CmdResult<bool> {
    vault.with_store(|store| store.delete(&collection, &id))
}

#[tauri::command]
fn search(vault: State<'_, Arc<VaultManager>>, query: String, limit: u32) -> CmdResult<Vec<SearchHit>> {
    vault.with_store(|store| store.search(&query, limit))
}

#[tauri::command]
fn search_status(vault: State<'_, Arc<VaultManager>>) -> CmdResult<Vec<SearchStatus>> {
    vault.with_store(|store| store.search_status())
}

#[tauri::command]
fn search_reindex(vault: State<'_, Arc<VaultManager>>, collection: String, entries: Vec<SearchEntry>) -> CmdResult<usize> {
    vault.with_store(|store| store.search_reindex(&collection, &entries))
}

#[tauri::command]
fn storage_info(vault: State<'_, Arc<VaultManager>>) -> CmdResult<StorageInfo> {
    vault.with_store(|store| store.info())
}

#[tauri::command]
async fn ai_status() -> AiRuntimeStatus {
    tauri::async_runtime::spawn_blocking(|| ai::probe_ollama(DEFAULT_OLLAMA_ADDR))
        .await
        .unwrap_or_else(|e| AiRuntimeStatus {
            available: false,
            provider: "none".into(),
            endpoint: format!("http://{DEFAULT_OLLAMA_ADDR}"),
            version: None,
            models: Vec::new(),
            error: Some(e.to_string()),
        })
}

#[tauri::command]
async fn ai_chat(
    app: AppHandle,
    ai_mgr: State<'_, Arc<AiManager>>,
    request_id: String,
    model: String,
    messages: Vec<AiMessage>,
    temperature: Option<f32>,
) -> CmdResult<String> {
    let mgr = ai_mgr.inner().clone();
    let flag = mgr.register(&request_id);
    let rid = request_id.clone();
    let res = tauri::async_runtime::spawn_blocking(move || {
        ai::chat_ollama(DEFAULT_OLLAMA_ADDR, &model, &messages, temperature, &flag, |delta| {
            let _ = app.emit(
                "ai://chunk",
                AiChunkPayload {
                    request_id: rid.clone(),
                    content: delta.to_string(),
                },
            );
        })
    })
    .await
    .map_err(err)?;
    mgr.unregister(&request_id);
    res
}

#[tauri::command]
fn ai_cancel(ai_mgr: State<'_, Arc<AiManager>>, request_id: String) {
    ai_mgr.cancel(&request_id);
}

#[tauri::command]
async fn ai_embed(model: String, inputs: Vec<String>) -> CmdResult<Vec<Vec<f32>>> {
    tauri::async_runtime::spawn_blocking(move || ai::embed_ollama(DEFAULT_OLLAMA_ADDR, &model, &inputs))
        .await
        .map_err(err)?
}

#[tauri::command]
async fn cp_detect_runtimes() -> Vec<CpRuntimeInfo> {
    tauri::async_runtime::spawn_blocking(detect_cp_runtimes)
        .await
        .unwrap_or_default()
}

#[tauri::command]
async fn cp_run_tests(language: String, code: String, tests: Vec<CpTestCaseIn>, timeout_ms: Option<u64>) -> CmdResult<CpRunSummary> {
    let limit = timeout_ms.unwrap_or(5_000);
    tauri::async_runtime::spawn_blocking(move || run_cp_tests(&language, &code, &tests, limit))
        .await
        .map_err(err)?
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct PdfExtractOut {
    title: Option<String>,
    author: Option<String>,
    pages: Vec<String>,
}

const MAX_PDF_BYTES: usize = 20 * 1024 * 1024;

#[tauri::command]
async fn extract_pdf_pages(bytes: Vec<u8>) -> CmdResult<PdfExtractOut> {
    if bytes.len() > MAX_PDF_BYTES {
        return Err("PDF exceeds 20 MB limit".into());
    }
    tauri::async_runtime::spawn_blocking(move || -> CmdResult<PdfExtractOut> {
        let head = String::from_utf8_lossy(&bytes[..bytes.len().min(1024)]);
        if !head.contains("%PDF-") {
            return Err("Not a valid PDF file (missing %PDF- header).".into());
        }
        let parsed = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            pdf_extract::extract_text_from_mem_by_pages(&bytes)
        }))
        .map_err(|_| "Could not decode PDF structure cleanly.".to_string())?
        .map_err(|e| {
            let msg = e.to_string();
            if msg.to_lowercase().contains("encrypt") || msg.to_lowercase().contains("password") {
                "This PDF is encrypted or password-protected. Only DRM-free PDFs can be opened.".into()
            } else {
                format!("Could not extract PDF text: {msg}")
            }
        })?;
        Ok(PdfExtractOut {
            title: None,
            author: None,
            pages: parsed,
        })
    })
    .await
    .map_err(err)?
}

#[tauri::command]
async fn vault_export_backup(vault: State<'_, Arc<VaultManager>>, created_at: String) -> CmdResult<Vec<u8>> {
    let vm = vault.inner().clone();
    tauri::async_runtime::spawn_blocking(move || -> CmdResult<Vec<u8>> {
        let header = vm.read_header()?;
        let guard = vm.inner.lock().expect("vault mutex poisoned");
        let store = guard.store.as_ref().ok_or_else(|| "vault is locked".to_string())?;
        let dek = guard.dek.as_ref().ok_or_else(|| "vault is locked".to_string())?;
        store.checkpoint().map_err(err)?;
        create_backup(&header, dek, &vm.db_path, &vm.objects_dir, created_at).map_err(err)
    })
    .await
    .map_err(err)?
}

#[tauri::command]
async fn vault_verify_backup(bytes: Vec<u8>, secret: String, is_recovery: bool) -> CmdResult<BackupSummary> {
    tauri::async_runtime::spawn_blocking(move || verify_backup(&bytes, &secret, is_recovery).map_err(err))
        .await
        .map_err(err)?
}

#[tauri::command]
async fn vault_restore_backup(vault: State<'_, Arc<VaultManager>>, bytes: Vec<u8>, secret: String, is_recovery: bool) -> CmdResult<BackupSummary> {
    let vm = vault.inner().clone();
    tauri::async_runtime::spawn_blocking(move || -> CmdResult<BackupSummary> {
        let dec = open_and_verify_backup(&bytes, &secret, is_recovery).map_err(err)?;
        let key_hex = sqlcipher_key_hex(&dec.dek);

        let mut guard = vm.inner.lock().expect("vault mutex poisoned");
        // Drop active SQLite handle before replacing files on Windows.
        guard.store = None;
        guard.dek = None;

        std::fs::create_dir_all(&vm.data_dir).map_err(err)?;
        if vm.db_path.exists() {
            let bak = vm.data_dir.join("captain.sqlite3.pre-restore");
            let _ = std::fs::copy(&vm.db_path, &bak);
        }
        if vm.header_path.exists() {
            let bak = vm.data_dir.join("vault.json.pre-restore");
            let _ = std::fs::copy(&vm.header_path, &bak);
        }
        for suf in ["-wal", "-shm"] {
            let aux = vm.data_dir.join(format!("captain.sqlite3{suf}"));
            if aux.exists() {
                let _ = std::fs::remove_file(aux);
            }
        }
        let tmp_db = vm.data_dir.join("captain.sqlite3.restore-tmp");
        std::fs::write(&tmp_db, &dec.db_bytes).map_err(err)?;
        std::fs::rename(&tmp_db, &vm.db_path).map_err(err)?;
        vm.write_header(&dec.vault_header)?;

        std::fs::create_dir_all(&vm.objects_dir).map_err(err)?;
        for (name, raw) in &dec.objects {
            let tmp_obj = vm.objects_dir.join(format!("{name}.tmp"));
            let dst_obj = vm.objects_dir.join(name);
            std::fs::write(&tmp_obj, raw).map_err(err)?;
            std::fs::rename(&tmp_obj, &dst_obj).map_err(err)?;
        }

        let store = Store::open_encrypted(&vm.db_path, &key_hex).map_err(err)?;
        guard.store = Some(store);
        guard.dek = Some(dec.dek);
        Ok(dec.summary)
    })
    .await
    .map_err(err)?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            // Per-user app data folder, never the install directory (doc 02 §9).
            // CAPTAIN_DATA_DIR overrides it (used by the desktop persistence test so
            // it never touches real data).
            let dir = match std::env::var_os("CAPTAIN_DATA_DIR") {
                Some(d) if !d.is_empty() => PathBuf::from(d),
                _ => app.path().app_data_dir()?,
            };
            app.manage(Arc::new(VaultManager::new(dir)));
            app.manage(Arc::new(AiManager::default()));

            // The main window is declared in tauri.conf.json with `create: false` and built
            // here, so debug builds can opt into a WebView2 DevTools port for automated tests.
            let config = app
                .config()
                .app
                .windows
                .iter()
                .find(|w| w.label == "main")
                .cloned()
                .ok_or("tauri.conf.json has no \"main\" window")?;
            #[allow(unused_mut)]
            let mut builder = tauri::WebviewWindowBuilder::from_config(app.handle(), &config)?;
            // Debug builds only: never compiled into release builds, so a shipped app cannot expose a debugging port.
            #[cfg(debug_assertions)]
            if let Some(port) = std::env::var("CAPTAIN_WEBVIEW_DEBUG_PORT").ok().and_then(|p| p.parse::<u16>().ok()) {
                builder = builder.additional_browser_args(&format!(
                    "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --remote-debugging-port={port}"
                ));
            }
            builder.build()?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            vault_status,
            vault_create,
            vault_unlock,
            vault_lock,
            vault_change_password,
            vault_export_backup,
            vault_verify_backup,
            vault_restore_backup,
            extract_pdf_pages,
            object_put,
            object_get,
            object_delete,
            record_put,
            record_put_many,
            record_get,
            record_list,
            record_delete,
            search,
            search_status,
            search_reindex,
            storage_info,
            ai_status,
            ai_chat,
            ai_cancel,
            ai_embed,
            cp_detect_runtimes,
            cp_run_tests,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Captain");
}
