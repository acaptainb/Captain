//! Local SQLite storage core (sprint item 3, decisions D-004, D-039).
//!
//! First version: one generic `records` table holding JSON documents per
//! whitelisted collection, behind the frontend's existing store interfaces.
//! Typed tables follow when full-text search or queries need them.
//!
//! Safety properties:
//! - Only whitelisted collections can be touched (doc 06 §5: modules only see
//!   their own data). Collections holding imported documents or free-form
//!   writing are deliberately absent until the encrypted vault exists (doc 06).
//! - Every write is a transaction; batch writes are all-or-nothing.
//! - WAL journal, foreign keys on, schema versioned with `PRAGMA user_version`.
//! - The data is NOT encrypted yet; the UI and diagnostics say so.

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::path::Path;
use std::sync::Mutex;

/// Collections the frontend may read and write.
pub const COLLECTIONS: &[&str] = &[
    "drill-sessions",
    "cp-problems",
    "cp-attempts",
    "quant-datasets",
    "quant-runs",
    "quant-walkforward",
    "quant-portfolios",
    "quantum-experiments",
    "physics-experiments",
    "cognitive-sessions",
    "reader-books",
    "reader-positions",
    "reader-bookmarks",
    "reader-highlights",
    "putnam-problems",
    "putnam-workspaces",
    "vault-notes",
    "chess-games",
    "recall-items",
    "mission-tasks",
    "mission-plans",
    "mindscape-threads",
    "app-settings",
    "jobs",
];

/// Upper bound for one stored document (a large imported price dataset fits easily).
pub const MAX_RECORD_BYTES: usize = 64 * 1024 * 1024;

const MIGRATIONS: &[&str] = &[
    // v1: generic JSON document table.
    "CREATE TABLE records (
        collection TEXT NOT NULL,
        id         TEXT NOT NULL,
        sort_key   TEXT NOT NULL,
        data       TEXT NOT NULL CHECK (json_valid(data)),
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        PRIMARY KEY (collection, id)
    ) WITHOUT ROWID;
    CREATE INDEX records_by_sort ON records (collection, sort_key);",
    // v2: full-text search (D-048). `search_docs` maps a record to an FTS5 row;
    // deleting the record cascades to its mapping, and the trigger removes the FTS row.
    "CREATE TABLE search_docs (
        doc        INTEGER PRIMARY KEY,
        collection TEXT NOT NULL,
        id         TEXT NOT NULL,
        UNIQUE (collection, id),
        FOREIGN KEY (collection, id) REFERENCES records (collection, id) ON DELETE CASCADE
    );
    CREATE VIRTUAL TABLE search_index USING fts5(title, body, tokenize = 'unicode61 remove_diacritics 2');
    CREATE TRIGGER search_docs_deleted AFTER DELETE ON search_docs BEGIN
        DELETE FROM search_index WHERE rowid = old.doc;
    END;",
];

/// Longest title and body accepted for the search index.
pub const MAX_SEARCH_TITLE_CHARS: usize = 500;
pub const MAX_SEARCH_BODY_BYTES: usize = 200 * 1024;
/// Most results one search returns.
pub const MAX_SEARCH_RESULTS: u32 = 100;
/// Private-use characters that mark matched terms in titles and snippets; the
/// frontend renders them as highlights without ever interpreting HTML.
pub const MARK_START: char = '\u{E000}';
pub const MARK_END: char = '\u{E001}';

#[cfg(test)]
pub const SCHEMA_VERSION: i64 = MIGRATIONS.len() as i64;

#[derive(Debug)]
pub enum StoreError {
    UnknownCollection(String),
    InvalidId,
    InvalidJson(String),
    TooLarge(usize),
    SearchTextTooLong,
    Sql(rusqlite::Error),
    Io(std::io::Error),
}

impl std::fmt::Display for StoreError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            StoreError::UnknownCollection(c) => write!(f, "unknown collection \"{c}\""),
            StoreError::InvalidId => write!(f, "record id must be 1-200 characters"),
            StoreError::InvalidJson(e) => write!(f, "record is not a JSON object: {e}"),
            StoreError::TooLarge(n) => write!(f, "record is too large ({n} bytes)"),
            StoreError::SearchTextTooLong => write!(f, "search text is too long"),
            StoreError::Sql(e) => write!(f, "database error: {e}"),
            StoreError::Io(e) => write!(f, "file error: {e}"),
        }
    }
}

impl std::error::Error for StoreError {}

impl From<rusqlite::Error> for StoreError {
    fn from(e: rusqlite::Error) -> Self {
        StoreError::Sql(e)
    }
}

impl From<std::io::Error> for StoreError {
    fn from(e: std::io::Error) -> Self {
        StoreError::Io(e)
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordIn {
    pub id: String,
    pub sort_key: String,
    /// JSON text of an object.
    pub data: String,
    /// What the search index should hold for this record; `None` removes it from search.
    #[serde(default)]
    pub search: Option<SearchText>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct SearchText {
    pub title: String,
    pub body: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct SearchEntry {
    pub id: String,
    pub title: String,
    pub body: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct SearchHit {
    pub collection: String,
    pub id: String,
    /// Title with matched terms between MARK_START and MARK_END.
    pub title: String,
    /// A short extract of the body around the matches, marked the same way.
    pub snippet: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct SearchStatus {
    pub collection: String,
    pub records: i64,
    pub indexed: i64,
}

fn check_search_text(title: &str, body: &str) -> Result<(), StoreError> {
    if title.chars().count() > MAX_SEARCH_TITLE_CHARS || body.len() > MAX_SEARCH_BODY_BYTES {
        return Err(StoreError::SearchTextTooLong);
    }
    Ok(())
}

/// Turns what the user typed into a safe FTS5 query: letters and digits only,
/// every word must match (as a prefix), at most 8 words. FTS5 operators and
/// quotes in the input are never passed through, so no input is a syntax error.
pub fn fts_query(input: &str) -> Option<String> {
    let words: Vec<String> = input
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| !w.is_empty())
        .take(8)
        .map(|w| format!("\"{}\"*", w.chars().take(64).collect::<String>()))
        .collect();
    if words.is_empty() {
        None
    } else {
        Some(words.join(" "))
    }
}

fn index_record(tx: &rusqlite::Transaction<'_>, collection: &str, id: &str, title: &str, body: &str) -> Result<(), StoreError> {
    tx.prepare_cached("INSERT INTO search_docs (collection, id) VALUES (?1, ?2)")?.execute(params![collection, id])?;
    let doc = tx.last_insert_rowid();
    tx.prepare_cached("INSERT INTO search_index (rowid, title, body) VALUES (?1, ?2, ?3)")?.execute(params![doc, title, body])?;
    Ok(())
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageInfo {
    pub schema_version: i64,
    pub sqlite_version: String,
    pub journal_mode: String,
    pub encrypted: bool,
    pub collections: Vec<String>,
}

pub struct Store {
    conn: Mutex<Connection>,
    encrypted: bool,
}

fn check_collection(c: &str) -> Result<(), StoreError> {
    if COLLECTIONS.contains(&c) {
        Ok(())
    } else {
        Err(StoreError::UnknownCollection(c.chars().take(60).collect()))
    }
}

fn check_record(id: &str, data: &str) -> Result<(), StoreError> {
    if id.is_empty() || id.chars().count() > 200 {
        return Err(StoreError::InvalidId);
    }
    if data.len() > MAX_RECORD_BYTES {
        return Err(StoreError::TooLarge(data.len()));
    }
    match serde_json::from_str::<serde_json::Value>(data) {
        Ok(serde_json::Value::Object(_)) => Ok(()),
        Ok(_) => Err(StoreError::InvalidJson("expected an object".into())),
        Err(e) => Err(StoreError::InvalidJson(e.to_string())),
    }
}

impl Store {
    /// Opens (creating if needed) an unencrypted database file (used by tests).
    #[cfg(test)]
    pub fn open(path: &Path) -> Result<Self, StoreError> {
        if let Some(dir) = path.parent() {
            std::fs::create_dir_all(dir)?;
        }
        let conn = Connection::open(path)?;
        // journal_mode returns the resulting mode, so it needs the "_and_check" variant.
        let mode: String = conn.pragma_update_and_check(None, "journal_mode", "WAL", |r| r.get(0))?;
        debug_assert_eq!(mode.to_lowercase(), "wal");
        conn.pragma_update(None, "synchronous", "NORMAL")?;
        Self::init(conn, false)
    }

    /// Opens (creating if needed) a SQLCipher-encrypted database using a raw hex key.
    pub fn open_encrypted(path: &Path, key_hex: &str) -> Result<Self, StoreError> {
        if let Some(dir) = path.parent() {
            std::fs::create_dir_all(dir)?;
        }
        let conn = Connection::open(path)?;
        conn.pragma_update(None, "key", key_hex)?;
        let cipher_ver: Option<String> = conn.pragma_query_value(None, "cipher_version", |r| r.get(0)).optional()?;
        if cipher_ver.as_deref().unwrap_or("").is_empty() {
            return Err(StoreError::Sql(rusqlite::Error::InvalidQuery));
        }
        // Force header verification right away so a wrong key fails on open.
        let _: i64 = conn.query_row("SELECT count(*) FROM sqlite_master", [], |r| r.get(0))?;
        let mode: String = conn.pragma_update_and_check(None, "journal_mode", "WAL", |r| r.get(0))?;
        debug_assert_eq!(mode.to_lowercase(), "wal");
        conn.pragma_update(None, "synchronous", "NORMAL")?;
        Self::init(conn, true)
    }

    #[cfg(test)]
    pub fn open_in_memory() -> Result<Self, StoreError> {
        Self::init(Connection::open_in_memory()?, false)
    }

    fn init(conn: Connection, encrypted: bool) -> Result<Self, StoreError> {
        conn.pragma_update(None, "foreign_keys", "ON")?;
        conn.busy_timeout(std::time::Duration::from_secs(5))?;
        let store = Store { conn: Mutex::new(conn), encrypted };
        store.migrate()?;
        Ok(store)
    }

    /// Flushes WAL pages into the main database file before taking an atomic backup snapshot.
    pub fn checkpoint(&self) -> Result<(), StoreError> {
        let conn = self.conn.lock().expect("storage mutex poisoned");
        conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);")?;
        Ok(())
    }

    fn migrate(&self) -> Result<(), StoreError> {
        let mut conn = self.conn.lock().expect("storage mutex poisoned");
        let current: i64 = conn.pragma_query_value(None, "user_version", |r| r.get(0))?;
        for (i, sql) in MIGRATIONS.iter().enumerate().skip(current.max(0) as usize) {
            let tx = conn.transaction()?;
            tx.execute_batch(sql)?;
            tx.pragma_update(None, "user_version", (i + 1) as i64)?;
            tx.commit()?;
        }
        Ok(())
    }

    #[cfg(test)]
    pub fn put(&self, collection: &str, id: &str, sort_key: &str, data: &str) -> Result<(), StoreError> {
        self.put_many(collection, &[RecordIn { id: id.into(), sort_key: sort_key.into(), data: data.into(), search: None }])
    }

    /// Upserts all records in one transaction: either all are written or none.
    pub fn put_many(&self, collection: &str, records: &[RecordIn]) -> Result<(), StoreError> {
        check_collection(collection)?;
        for r in records {
            check_record(&r.id, &r.data)?;
            if let Some(t) = &r.search {
                check_search_text(&t.title, &t.body)?;
            }
        }
        let mut conn = self.conn.lock().expect("storage mutex poisoned");
        let tx = conn.transaction()?;
        {
            let mut stmt = tx.prepare_cached(
                "INSERT INTO records (collection, id, sort_key, data, updated_at)
                 VALUES (?1, ?2, ?3, ?4, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
                 ON CONFLICT (collection, id) DO UPDATE SET
                   sort_key = excluded.sort_key, data = excluded.data, updated_at = excluded.updated_at",
            )?;
            let mut unindex = tx.prepare_cached("DELETE FROM search_docs WHERE collection = ?1 AND id = ?2")?;
            for r in records {
                stmt.execute(params![collection, r.id, r.sort_key, r.data])?;
                // The index always reflects the latest write, in the same transaction.
                unindex.execute(params![collection, r.id])?;
                if let Some(t) = &r.search {
                    index_record(&tx, collection, &r.id, &t.title, &t.body)?;
                }
            }
        }
        tx.commit()?;
        Ok(())
    }

    pub fn get(&self, collection: &str, id: &str) -> Result<Option<String>, StoreError> {
        check_collection(collection)?;
        let conn = self.conn.lock().expect("storage mutex poisoned");
        Ok(conn
            .query_row("SELECT data FROM records WHERE collection = ?1 AND id = ?2", params![collection, id], |r| r.get(0))
            .optional()?)
    }

    /// Records ordered by sort key (then id, for a stable order).
    pub fn list(&self, collection: &str, descending: bool, limit: Option<u32>) -> Result<Vec<String>, StoreError> {
        check_collection(collection)?;
        let conn = self.conn.lock().expect("storage mutex poisoned");
        let order = if descending { "DESC" } else { "ASC" };
        let sql = format!("SELECT data FROM records WHERE collection = ?1 ORDER BY sort_key {order}, id {order} LIMIT ?2");
        let mut stmt = conn.prepare_cached(&sql)?;
        let limit = limit.map(i64::from).unwrap_or(-1);
        let rows = stmt.query_map(params![collection, limit], |r| r.get::<_, String>(0))?;
        Ok(rows.collect::<Result<Vec<_>, _>>()?)
    }

    pub fn delete(&self, collection: &str, id: &str) -> Result<bool, StoreError> {
        check_collection(collection)?;
        let conn = self.conn.lock().expect("storage mutex poisoned");
        Ok(conn.execute("DELETE FROM records WHERE collection = ?1 AND id = ?2", params![collection, id])? > 0)
    }

    /// Ranked full-text search over indexed records (title matches weigh 10x).
    pub fn search(&self, query: &str, limit: u32) -> Result<Vec<SearchHit>, StoreError> {
        let Some(q) = fts_query(query) else { return Ok(Vec::new()) };
        let conn = self.conn.lock().expect("storage mutex poisoned");
        let mut stmt = conn.prepare_cached(
            "SELECT d.collection, d.id,
                    highlight(search_index, 0, ?3, ?4),
                    snippet(search_index, 1, ?3, ?4, '…', 16)
             FROM search_index JOIN search_docs d ON d.doc = search_index.rowid
             WHERE search_index MATCH ?1
             ORDER BY bm25(search_index, 10.0, 1.0), d.collection, d.id
             LIMIT ?2",
        )?;
        let rows = stmt.query_map(params![q, limit.min(MAX_SEARCH_RESULTS), MARK_START.to_string(), MARK_END.to_string()], |r| {
            Ok(SearchHit { collection: r.get(0)?, id: r.get(1)?, title: r.get(2)?, snippet: r.get(3)? })
        })?;
        Ok(rows.collect::<Result<Vec<_>, _>>()?)
    }

    /// Records versus index entries per collection, so the frontend can rebuild a stale index.
    pub fn search_status(&self) -> Result<Vec<SearchStatus>, StoreError> {
        let conn = self.conn.lock().expect("storage mutex poisoned");
        let mut stmt = conn.prepare_cached(
            "SELECT r.collection, COUNT(*), COUNT(d.doc)
             FROM records r LEFT JOIN search_docs d ON d.collection = r.collection AND d.id = r.id
             GROUP BY r.collection ORDER BY r.collection",
        )?;
        let rows = stmt.query_map([], |r| Ok(SearchStatus { collection: r.get(0)?, records: r.get(1)?, indexed: r.get(2)? }))?;
        Ok(rows.collect::<Result<Vec<_>, _>>()?)
    }

    /// Replaces a collection's index entries in one transaction (rebuilding never
    /// touches the records). Entries for ids with no record are skipped. Returns how many were indexed.
    pub fn search_reindex(&self, collection: &str, entries: &[SearchEntry]) -> Result<usize, StoreError> {
        check_collection(collection)?;
        for e in entries {
            check_search_text(&e.title, &e.body)?;
        }
        let mut conn = self.conn.lock().expect("storage mutex poisoned");
        let tx = conn.transaction()?;
        let mut indexed = 0;
        tx.execute("DELETE FROM search_docs WHERE collection = ?1", params![collection])?;
        for e in entries {
            let exists: bool = tx
                .prepare_cached("SELECT EXISTS (SELECT 1 FROM records WHERE collection = ?1 AND id = ?2)")?
                .query_row(params![collection, e.id], |r| r.get(0))?;
            let already: bool = tx
                .prepare_cached("SELECT EXISTS (SELECT 1 FROM search_docs WHERE collection = ?1 AND id = ?2)")?
                .query_row(params![collection, e.id], |r| r.get(0))?;
            if exists && !already {
                index_record(&tx, collection, &e.id, &e.title, &e.body)?;
                indexed += 1;
            }
        }
        tx.commit()?;
        Ok(indexed)
    }

    pub fn info(&self) -> Result<StorageInfo, StoreError> {
        let conn = self.conn.lock().expect("storage mutex poisoned");
        Ok(StorageInfo {
            schema_version: conn.pragma_query_value(None, "user_version", |r| r.get(0))?,
            sqlite_version: rusqlite::version().to_string(),
            journal_mode: conn.pragma_query_value(None, "journal_mode", |r| r.get(0))?,
            encrypted: self.encrypted,
            collections: COLLECTIONS.iter().map(|c| c.to_string()).collect(),
        })
    }
}

/// Backs up an existing plaintext SQLite database, exports all tables/indexes/triggers
/// into a new SQLCipher-encrypted database (`sqlcipher_export`), verifies record count,
/// replaces the original file, and removes the temporary plaintext backup.
pub fn migrate_plaintext_to_encrypted(db_path: &Path, key_hex: &str) -> Result<Store, StoreError> {
    let backup = db_path.with_extension("sqlite3.pre-vault.bak");
    let tmp = db_path.with_extension("sqlite3.enc.tmp");
    let _ = std::fs::remove_file(&tmp);
    std::fs::copy(db_path, &backup)?;

    let expected_records: i64 = {
        let plain = Connection::open(db_path)?;
        plain.busy_timeout(std::time::Duration::from_secs(5))?;
        let ver: i64 = plain.pragma_query_value(None, "user_version", |r| r.get(0))?;
        let count: i64 = plain
            .query_row("SELECT COUNT(*) FROM records", [], |r| r.get(0))
            .unwrap_or(0);
        let tmp_str = tmp.to_string_lossy().replace('\'', "''");
        let key_escaped = key_hex.replace('\'', "''");
        // Note: key_hex is already formatted as x'...' or similar; pass via ATTACH KEY syntax.
        let attach_sql = if key_hex.starts_with("x'") && key_hex.ends_with('\'') {
            format!("ATTACH DATABASE '{tmp_str}' AS encrypted KEY \"{key_hex}\"")
        } else {
            format!("ATTACH DATABASE '{tmp_str}' AS encrypted KEY '{key_escaped}'")
        };
        plain.execute_batch(&format!(
            "{attach_sql};
             SELECT sqlcipher_export('encrypted');
             PRAGMA encrypted.user_version = {ver};
             DETACH DATABASE encrypted;"
        ))?;
        count
    };

    // Verify the exported encrypted DB opens and kept every record before replacing the original.
    {
        let check = Store::open_encrypted(&tmp, key_hex)?;
        let got: i64 = check
            .conn
            .lock()
            .expect("storage mutex poisoned")
            .query_row("SELECT COUNT(*) FROM records", [], |r| r.get(0))
            .unwrap_or(0);
        if got != expected_records {
            let _ = std::fs::remove_file(&tmp);
            return Err(StoreError::InvalidJson(format!("migration count mismatch: expected {expected_records}, got {got}")));
        }
    }

    for suffix in ["-wal", "-shm"] {
        let sidecar = std::path::PathBuf::from(format!("{}{}", db_path.display(), suffix));
        let _ = std::fs::remove_file(sidecar);
    }
    std::fs::rename(&tmp, db_path)?;
    let _ = std::fs::remove_file(&backup);
    Store::open_encrypted(db_path, key_hex)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_db(name: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("captain-storage-test-{}-{name}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        dir.join("captain.sqlite3")
    }

    #[test]
    fn migrates_to_current_version() {
        let s = Store::open_in_memory().unwrap();
        assert_eq!(s.info().unwrap().schema_version, SCHEMA_VERSION);
        assert!(!s.info().unwrap().encrypted);
    }

    #[test]
    fn upserts_gets_lists_and_deletes() {
        let s = Store::open_in_memory().unwrap();
        s.put("drill-sessions", "a", "2026-12-08T10:00", r#"{"v":1}"#).unwrap();
        s.put("drill-sessions", "b", "2026-12-08T12:00", r#"{"v":2}"#).unwrap();
        s.put("drill-sessions", "c", "2026-12-08T11:00", r#"{"v":3}"#).unwrap();
        s.put("drill-sessions", "a", "2026-12-08T10:00", r#"{"v":10}"#).unwrap();
        assert_eq!(s.get("drill-sessions", "a").unwrap().as_deref(), Some(r#"{"v":10}"#));
        assert_eq!(s.get("drill-sessions", "zzz").unwrap(), None);
        assert_eq!(s.list("drill-sessions", true, None).unwrap(), vec![r#"{"v":2}"#, r#"{"v":3}"#, r#"{"v":10}"#]);
        assert_eq!(s.list("drill-sessions", false, Some(1)).unwrap(), vec![r#"{"v":10}"#]);
        assert!(s.delete("drill-sessions", "b").unwrap());
        assert!(!s.delete("drill-sessions", "b").unwrap());
        assert_eq!(s.list("drill-sessions", true, None).unwrap().len(), 2);
    }

    #[test]
    fn keeps_collections_separate_and_rejects_unknown_ones() {
        let s = Store::open_in_memory().unwrap();
        s.put("quant-runs", "x", "1", "{}").unwrap();
        assert!(s.list("drill-sessions", false, None).unwrap().is_empty());
        for bad in ["mindscape-journal", "unknown-collection", "records", "drill-sessions; DROP TABLE records"] {
            assert!(matches!(s.put(bad, "x", "1", "{}"), Err(StoreError::UnknownCollection(_))), "{bad}");
            assert!(matches!(s.list(bad, false, None), Err(StoreError::UnknownCollection(_))));
        }
    }

    #[test]
    fn rejects_bad_records_and_batches_are_all_or_nothing() {
        let s = Store::open_in_memory().unwrap();
        assert!(matches!(s.put("cp-problems", "", "1", "{}"), Err(StoreError::InvalidId)));
        assert!(matches!(s.put("cp-problems", "x", "1", "not json"), Err(StoreError::InvalidJson(_))));
        assert!(matches!(s.put("cp-problems", "x", "1", "[1,2]"), Err(StoreError::InvalidJson(_))));
        let batch = vec![
            RecordIn { id: "1".into(), sort_key: "1".into(), data: "{}".into(), search: None },
            RecordIn { id: "2".into(), sort_key: "2".into(), data: "oops".into(), search: None },
        ];
        assert!(s.put_many("cp-problems", &batch).is_err());
        assert!(s.list("cp-problems", false, None).unwrap().is_empty(), "nothing from a failed batch is written");
        let ok: Vec<RecordIn> = (0..1000).map(|i| RecordIn { id: i.to_string(), sort_key: format!("{i:05}"), data: format!("{{\"i\":{i}}}"), search: None }).collect();
        s.put_many("cp-problems", &ok).unwrap();
        assert_eq!(s.list("cp-problems", false, None).unwrap().len(), 1000);
    }

    #[test]
    fn persists_across_reopen_with_wal() {
        let path = temp_db("reopen");
        {
            let s = Store::open(&path).unwrap();
            assert_eq!(s.info().unwrap().journal_mode.to_lowercase(), "wal");
            s.put("physics-experiments", "e1", "2026", r#"{"name":"RLC"}"#).unwrap();
        }
        let s = Store::open(&path).unwrap();
        assert_eq!(s.get("physics-experiments", "e1").unwrap().as_deref(), Some(r#"{"name":"RLC"}"#));
        assert_eq!(s.info().unwrap().schema_version, SCHEMA_VERSION);
        drop(s);
        let _ = std::fs::remove_dir_all(path.parent().unwrap());
    }

    fn indexed(id: &str, title: &str, body: &str) -> RecordIn {
        RecordIn { id: id.into(), sort_key: id.into(), data: "{}".into(), search: Some(SearchText { title: title.into(), body: body.into() }) }
    }

    fn ids(hits: &[SearchHit]) -> Vec<String> {
        hits.iter().map(|h| format!("{}/{}", h.collection, h.id)).collect()
    }

    #[test]
    fn builds_safe_fts_queries() {
        assert_eq!(fts_query("  "), None);
        assert_eq!(fts_query("\"*()"), None);
        assert_eq!(fts_query("dyn prog"), Some("\"dyn\"* \"prog\"*".into()));
        assert_eq!(fts_query("NEAR(a b) OR \"x\" -y"), Some("\"NEAR\"* \"a\"* \"b\"* \"OR\"* \"x\"* \"y\"*".into()));
        assert_eq!(fts_query("a b c d e f g h i j").unwrap().matches('*').count(), 8);
    }

    #[test]
    fn indexes_on_write_and_searches_with_prefixes_ranking_and_marks() {
        let s = Store::open_in_memory().unwrap();
        s.put_many("cp-problems", &[indexed("p1", "Dynamic Programming on Trees", "Codeforces 1700B"), indexed("p2", "Graph colouring", "notes mention dynamic ideas")]).unwrap();
        s.put_many("quant-datasets", &[indexed("d1", "SPY daily prices", "Provider: Stooq, currency USD")]).unwrap();
        // Prefix match, title hits rank above body hits.
        let hits = s.search("dyna", 10).unwrap();
        assert_eq!(ids(&hits), vec!["cp-problems/p1", "cp-problems/p2"]);
        assert_eq!(hits[0].title, format!("{MARK_START}Dynamic{MARK_END} Programming on Trees"));
        assert!(hits[1].snippet.contains(&format!("{MARK_START}dynamic{MARK_END}")), "{}", hits[1].snippet);
        // Every word must match; case and diacritics are ignored; operators are inert.
        assert_eq!(ids(&s.search("trees DYNAMIC", 10).unwrap()), vec!["cp-problems/p1"]);
        assert_eq!(ids(&s.search("colóuring", 10).unwrap()), vec!["cp-problems/p2"]);
        assert_eq!(ids(&s.search("stooq OR graph", 10).unwrap()), Vec::<String>::new());
        assert_eq!(ids(&s.search("spy \"usd", 10).unwrap()), vec!["quant-datasets/d1"]);
        assert!(s.search("", 10).unwrap().is_empty());
        assert_eq!(s.search("dyn", 1).unwrap().len(), 1);
    }

    #[test]
    fn index_follows_updates_unindexed_writes_and_deletes() {
        let s = Store::open_in_memory().unwrap();
        s.put_many("physics-experiments", &[indexed("e1", "Underdamped RLC", ""), indexed("e2", "Critically damped", "")]).unwrap();
        s.put_many("physics-experiments", &[indexed("e1", "Overdamped RLC", "")]).unwrap();
        assert!(s.search("underdamped", 10).unwrap().is_empty(), "old text is gone after an update");
        assert_eq!(ids(&s.search("overdamped", 10).unwrap()), vec!["physics-experiments/e1"]);
        // A write without search text removes the record from search but keeps the record.
        s.put("physics-experiments", "e1", "e1", "{}").unwrap();
        assert!(s.search("overdamped", 10).unwrap().is_empty());
        assert!(s.get("physics-experiments", "e1").unwrap().is_some());
        // Deleting a record removes its index entry (cascade + trigger).
        assert!(s.delete("physics-experiments", "e2").unwrap());
        assert!(s.search("critically", 10).unwrap().is_empty());
        let conn = s.conn.lock().unwrap();
        let fts_rows: i64 = conn.query_row("SELECT COUNT(*) FROM search_index", [], |r| r.get(0)).unwrap();
        assert_eq!(fts_rows, 0, "no orphaned index rows");
    }

    #[test]
    fn rejects_oversized_search_text_atomically() {
        let s = Store::open_in_memory().unwrap();
        let long = "x".repeat(MAX_SEARCH_TITLE_CHARS + 1);
        let batch = vec![indexed("a", "fine", ""), indexed("b", &long, "")];
        assert!(matches!(s.put_many("cp-problems", &batch), Err(StoreError::SearchTextTooLong)));
        assert!(s.list("cp-problems", false, None).unwrap().is_empty());
    }

    #[test]
    fn reports_status_and_rebuilds_a_collection_index() {
        let s = Store::open_in_memory().unwrap();
        // Records written without search text, as before schema v2.
        for id in ["a", "b", "c"] {
            s.put("quantum-experiments", id, id, "{}").unwrap();
        }
        s.put("drill-sessions", "d", "d", "{}").unwrap();
        let status = s.search_status().unwrap();
        assert_eq!(status, vec![
            SearchStatus { collection: "drill-sessions".into(), records: 1, indexed: 0 },
            SearchStatus { collection: "quantum-experiments".into(), records: 3, indexed: 0 },
        ]);
        let entries = vec![
            SearchEntry { id: "a".into(), title: "Bell pair".into(), body: "".into() },
            SearchEntry { id: "b".into(), title: "GHZ state".into(), body: "".into() },
            SearchEntry { id: "c".into(), title: "Phase kickback".into(), body: "".into() },
            SearchEntry { id: "a".into(), title: "duplicate".into(), body: "".into() },
            SearchEntry { id: "ghost".into(), title: "no such record".into(), body: "".into() },
        ];
        assert_eq!(s.search_reindex("quantum-experiments", &entries).unwrap(), 3);
        assert_eq!(s.search_reindex("quantum-experiments", &entries).unwrap(), 3, "rebuilding is repeatable");
        assert_eq!(ids(&s.search("ghz", 10).unwrap()), vec!["quantum-experiments/b"]);
        assert!(s.search("ghost", 10).unwrap().is_empty());
        assert!(s.search("duplicate", 10).unwrap().is_empty());
        assert_eq!(s.search_status().unwrap()[1], SearchStatus { collection: "quantum-experiments".into(), records: 3, indexed: 3 });
        assert!(matches!(s.search_reindex("unknown-collection", &[]), Err(StoreError::UnknownCollection(_))));
    }

    #[test]
    fn searches_ten_thousand_problems_well_inside_the_doc_07_target() {
        let s = Store::open_in_memory().unwrap();
        let words = ["tree", "graph", "segment", "dynamic", "string", "flow", "geometry", "number", "greedy", "binary"];
        let batch: Vec<RecordIn> = (0..10_000)
            .map(|i| indexed(&format!("p{i:05}"), &format!("{} {} problem {i}", words[i % 10], words[(i / 10) % 10]), &format!("codeforces · {}{} · rated {}", 1000 + i / 7, ["A", "B", "C"][i % 3], 800 + (i % 28) * 100)))
            .collect();
        let t = std::time::Instant::now();
        s.put_many("cp-problems", &batch).unwrap();
        let write = t.elapsed();
        let t = std::time::Instant::now();
        let mut total = 0;
        for q in ["tree", "seg gra", "dyn rated 1500", "problem 9999", "zzz"] {
            total += s.search(q, 30).unwrap().len();
        }
        let per_query = t.elapsed() / 5;
        println!("10k problems: index write {write:?}, search {per_query:?} per query ({total} hits)");
        assert!(total > 0);
        assert!(per_query < std::time::Duration::from_millis(500), "search took {per_query:?}");
    }

    #[test]
    fn upgrades_a_v1_database_without_losing_records() {
        let path = temp_db("upgrade");
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        {
            let conn = Connection::open(&path).unwrap();
            conn.execute_batch(MIGRATIONS[0]).unwrap();
            conn.pragma_update(None, "user_version", 1).unwrap();
            conn.execute("INSERT INTO records (collection, id, sort_key, data) VALUES ('cp-problems', 'p', '1', '{}')", []).unwrap();
        }
        let s = Store::open(&path).unwrap();
        assert_eq!(s.info().unwrap().schema_version, SCHEMA_VERSION);
        assert_eq!(s.search_status().unwrap(), vec![SearchStatus { collection: "cp-problems".into(), records: 1, indexed: 0 }]);
        drop(s);
        let _ = std::fs::remove_dir_all(path.parent().unwrap());
    }

    #[test]
    fn sqlcipher_encrypts_database_and_fts_index() {
        let path = temp_db("sqlcipher");
        let key1 = "x'0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'";
        let key2 = "x'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210'";
        let secret = "CONFIDENTIAL_VAULT_TOKEN_98765";
        {
            let s = Store::open_encrypted(&path, key1).unwrap();
            assert!(s.info().unwrap().encrypted);
            s.put_many("reader-books", &[RecordIn {
                id: "b1".into(),
                sort_key: "1".into(),
                data: format!("{{\"title\":\"{secret}\"}}"),
                search: Some(SearchText { title: secret.into(), body: "private notes".into() }),
            }]).unwrap();
        }
        let raw = std::fs::read(&path).unwrap();
        assert!(!raw.windows(secret.len()).any(|w| w == secret.as_bytes()), "plaintext must not appear in encrypted DB");
        assert!(!raw.starts_with(b"SQLite format 3\0"), "SQLCipher header must not be plaintext SQLite");
        assert!(Store::open(&path).is_err(), "opening without key must fail");
        assert!(Store::open_encrypted(&path, key2).is_err(), "opening with wrong key must fail");

        let reopened = Store::open_encrypted(&path, key1).unwrap();
        assert!(reopened.get("reader-books", "b1").unwrap().unwrap().contains(secret));
        assert_eq!(ids(&reopened.search("CONFIDENTIAL", 10).unwrap()), vec!["reader-books/b1"]);
        drop(reopened);
        let _ = std::fs::remove_dir_all(path.parent().unwrap());
    }

    #[test]
    fn migrates_plaintext_v2_database_to_sqlcipher() {
        let path = temp_db("migrate-enc");
        let key = "x'111122223333444455556666777788889999aaaabbbbccccddddeeeeffff0000'";
        {
            let s = Store::open(&path).unwrap();
            s.put_many("cp-problems", &[indexed("p1", "Migrated Segment Tree", "Codeforces 1900C")]).unwrap();
        }
        let enc = migrate_plaintext_to_encrypted(&path, key).unwrap();
        assert!(enc.info().unwrap().encrypted);
        assert_eq!(enc.info().unwrap().schema_version, SCHEMA_VERSION);
        assert_eq!(ids(&enc.search("migrated", 10).unwrap()), vec!["cp-problems/p1"]);
        drop(enc);
        let raw = std::fs::read(&path).unwrap();
        assert!(!raw.starts_with(b"SQLite format 3\0"));
        assert!(!path.with_extension("sqlite3.pre-vault.bak").exists());
        let _ = std::fs::remove_dir_all(path.parent().unwrap());
    }
}
