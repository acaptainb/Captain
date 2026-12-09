//! Captain desktop host (Tauri 2). Exposes only narrow storage commands to the
//! frontend: no shell, filesystem or network capabilities (doc 06 §5, D-003).

mod storage;
// Key hierarchy for the encrypted vault: implemented and tested, not yet wired into storage (D-045).
#[allow(dead_code)]
mod vault;

use storage::{RecordIn, SearchEntry, SearchHit, SearchStatus, SearchText, StorageInfo, Store};
use tauri::{Manager, State};

type CmdResult<T> = Result<T, String>;

fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}

#[tauri::command]
fn record_put(store: State<'_, Store>, collection: String, id: String, sort_key: String, data: String, search: Option<SearchText>) -> CmdResult<()> {
    store.put_many(&collection, &[RecordIn { id, sort_key, data, search }]).map_err(err)
}

#[tauri::command]
fn record_put_many(store: State<'_, Store>, collection: String, records: Vec<RecordIn>) -> CmdResult<()> {
    store.put_many(&collection, &records).map_err(err)
}

#[tauri::command]
fn record_get(store: State<'_, Store>, collection: String, id: String) -> CmdResult<Option<String>> {
    store.get(&collection, &id).map_err(err)
}

#[tauri::command]
fn record_list(store: State<'_, Store>, collection: String, descending: bool, limit: Option<u32>) -> CmdResult<Vec<String>> {
    store.list(&collection, descending, limit).map_err(err)
}

#[tauri::command]
fn record_delete(store: State<'_, Store>, collection: String, id: String) -> CmdResult<bool> {
    store.delete(&collection, &id).map_err(err)
}

#[tauri::command]
fn search(store: State<'_, Store>, query: String, limit: u32) -> CmdResult<Vec<SearchHit>> {
    store.search(&query, limit).map_err(err)
}

#[tauri::command]
fn search_status(store: State<'_, Store>) -> CmdResult<Vec<SearchStatus>> {
    store.search_status().map_err(err)
}

#[tauri::command]
fn search_reindex(store: State<'_, Store>, collection: String, entries: Vec<SearchEntry>) -> CmdResult<usize> {
    store.search_reindex(&collection, &entries).map_err(err)
}

#[tauri::command]
fn storage_info(store: State<'_, Store>) -> CmdResult<StorageInfo> {
    store.info().map_err(err)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            // Per-user app data folder, never the install directory (doc 02 §9).
            // CAPTAIN_DATA_DIR overrides it (used by the desktop persistence test so
            // it never touches real data).
            let dir = match std::env::var_os("CAPTAIN_DATA_DIR") {
                Some(d) if !d.is_empty() => std::path::PathBuf::from(d),
                _ => app.path().app_data_dir()?,
            };
            let path = dir.join("captain.sqlite3");
            let store = Store::open(&path)?;
            app.manage(store);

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
        .invoke_handler(tauri::generate_handler![record_put, record_put_many, record_get, record_list, record_delete, search, search_status, search_reindex, storage_info])
        .run(tauri::generate_context!())
        .expect("error while running Captain");
}
