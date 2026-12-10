//! Local-only Ollama adapter (sprint item 6, doc 05, decision D-006).
//!
//! Talks strictly over loopback TCP (`127.0.0.1:11434` by default, or any
//! `127.0.0.1:<port>` override in tests) with zero DNS resolution, TLS, or
//! cloud fallback. Streams NDJSON responses line by line and supports cancel.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

pub const DEFAULT_OLLAMA_ADDR: &str = "127.0.0.1:11434";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalModelInfo {
    pub name: String,
    pub size_bytes: u64,
    pub family: Option<String>,
    pub parameter_size: Option<String>,
    pub quantization: Option<String>,
    pub modified_at: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiRuntimeStatus {
    pub available: bool,
    pub provider: String,
    pub endpoint: String,
    pub version: Option<String>,
    pub models: Vec<LocalModelInfo>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AiMessage {
    pub role: String,
    pub content: String,
}

#[derive(Default)]
pub struct AiManager {
    cancels: Mutex<HashMap<String, Arc<AtomicBool>>>,
}

impl AiManager {
    pub fn register(&self, request_id: &str) -> Arc<AtomicBool> {
        let flag = Arc::new(AtomicBool::new(false));
        self.cancels.lock().expect("ai mutex poisoned").insert(request_id.to_string(), flag.clone());
        flag
    }

    pub fn unregister(&self, request_id: &str) {
        self.cancels.lock().expect("ai mutex poisoned").remove(request_id);
    }

    pub fn cancel(&self, request_id: &str) {
        if let Some(flag) = self.cancels.lock().expect("ai mutex poisoned").get(request_id) {
            flag.store(true, Ordering::SeqCst);
        }
    }
}

fn connect_loopback(addr_str: &str, timeout: Duration) -> Result<TcpStream, String> {
    let addr: SocketAddr = addr_str.parse().map_err(|e| format!("invalid loopback address {addr_str}: {e}"))?;
    if !addr.ip().is_loopback() {
        return Err("refusing non-loopback AI endpoint (local-only policy)".into());
    }
    let stream = TcpStream::connect_timeout(&addr, timeout).map_err(|e| format!("cannot connect to Ollama at {addr}: {e}"))?;
    let _ = stream.set_read_timeout(Some(Duration::from_secs(120)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(10)));
    Ok(stream)
}

struct HttpResponseHead {
    status: u16,
    chunked: bool,
    content_length: Option<usize>,
}

fn read_headers(reader: &mut BufReader<TcpStream>) -> Result<HttpResponseHead, String> {
    let mut status_line = String::new();
    reader.read_line(&mut status_line).map_err(|e| format!("HTTP read failed: {e}"))?;
    let status = status_line
        .split_whitespace()
        .nth(1)
        .and_then(|s| s.parse::<u16>().ok())
        .ok_or_else(|| format!("malformed HTTP response: {status_line}"))?;
    let mut chunked = false;
    let mut content_length = None;
    loop {
        let mut line = String::new();
        reader.read_line(&mut line).map_err(|e| format!("HTTP header read failed: {e}"))?;
        let trimmed = line.trim();
        if trimmed.is_empty() {
            break;
        }
        if let Some((k, v)) = trimmed.split_once(':') {
            let kl = k.trim().to_ascii_lowercase();
            let vl = v.trim().to_ascii_lowercase();
            if kl == "transfer-encoding" && vl.contains("chunked") {
                chunked = true;
            } else if kl == "content-length" {
                content_length = vl.parse::<usize>().ok();
            }
        }
    }
    Ok(HttpResponseHead { status, chunked, content_length })
}

fn read_chunked_body(reader: &mut BufReader<TcpStream>, mut on_line: impl FnMut(&str) -> Result<(), String>) -> Result<(), String> {
    let mut pending = Vec::<u8>::new();
    loop {
        let mut size_line = String::new();
        if reader.read_line(&mut size_line).map_err(|e| format!("chunk header read failed: {e}"))? == 0 {
            break;
        }
        let hex = size_line.trim().split(';').next().unwrap_or("").trim();
        let len = usize::from_str_radix(hex, 16).map_err(|e| format!("invalid HTTP chunk size '{hex}': {e}"))?;
        if len == 0 {
            break;
        }
        let mut chunk = vec![0u8; len];
        reader.read_exact(&mut chunk).map_err(|e| format!("chunk body read failed: {e}"))?;
        pending.extend_from_slice(&chunk);
        // Consume trailing CRLF after each chunk.
        let mut crlf = String::new();
        let _ = reader.read_line(&mut crlf);
        while let Some(pos) = pending.iter().position(|&b| b == b'\n') {
            let line = String::from_utf8_lossy(&pending[..pos]).trim().to_string();
            pending.drain(..=pos);
            if !line.is_empty() {
                on_line(&line)?;
            }
        }
    }
    if !pending.is_empty() {
        let line = String::from_utf8_lossy(&pending).trim().to_string();
        if !line.is_empty() {
            on_line(&line)?;
        }
    }
    Ok(())
}

fn read_plain_body(reader: &mut BufReader<TcpStream>, content_length: Option<usize>) -> Result<String, String> {
    if let Some(len) = content_length {
        let mut buf = vec![0u8; len];
        reader.read_exact(&mut buf).map_err(|e| format!("body read failed: {e}"))?;
        Ok(String::from_utf8_lossy(&buf).into_owned())
    } else {
        let mut buf = String::new();
        reader.read_to_string(&mut buf).map_err(|e| format!("body read failed: {e}"))?;
        Ok(buf)
    }
}

fn http_get_json(addr: &str, path: &str) -> Result<serde_json::Value, String> {
    let mut stream = connect_loopback(addr, Duration::from_secs(2))?;
    let req = format!("GET {path} HTTP/1.1\r\nHost: {addr}\r\nConnection: close\r\n\r\n");
    stream.write_all(req.as_bytes()).map_err(|e| format!("write failed: {e}"))?;
    let mut reader = BufReader::new(stream);
    let head = read_headers(&mut reader)?;
    let body = if head.chunked {
        let mut collected = String::new();
        read_chunked_body(&mut reader, |line| {
            collected.push_str(line);
            collected.push('\n');
            Ok(())
        })?;
        collected
    } else {
        read_plain_body(&mut reader, head.content_length)?
    };
    if head.status >= 400 {
        return Err(format!("Ollama returned HTTP {}: {}", head.status, body.trim()));
    }
    serde_json::from_str(&body).map_err(|e| format!("invalid JSON from Ollama: {e}"))
}

#[derive(Deserialize)]
struct VersionResp {
    version: String,
}

#[derive(Deserialize)]
struct TagsResp {
    #[serde(default)]
    models: Vec<TagEntry>,
}

#[derive(Deserialize)]
struct TagEntry {
    name: String,
    #[serde(default)]
    size: u64,
    modified_at: Option<String>,
    details: Option<TagDetails>,
}

#[derive(Deserialize)]
struct TagDetails {
    family: Option<String>,
    parameter_size: Option<String>,
    quantization_level: Option<String>,
}

pub fn probe_ollama(addr: &str) -> AiRuntimeStatus {
    let endpoint = format!("http://{addr}");
    let version = match http_get_json(addr, "/api/version") {
        Ok(v) => serde_json::from_value::<VersionResp>(v).ok().map(|r| r.version),
        Err(e) => {
            return AiRuntimeStatus {
                available: false,
                provider: "none".into(),
                endpoint,
                version: None,
                models: Vec::new(),
                error: Some(e),
            };
        }
    };
    let models = match http_get_json(addr, "/api/tags") {
        Ok(v) => serde_json::from_value::<TagsResp>(v)
            .map(|r| {
                r.models
                    .into_iter()
                    .map(|m| LocalModelInfo {
                        name: m.name,
                        size_bytes: m.size,
                        modified_at: m.modified_at,
                        family: m.details.as_ref().and_then(|d| d.family.clone()),
                        parameter_size: m.details.as_ref().and_then(|d| d.parameter_size.clone()),
                        quantization: m.details.as_ref().and_then(|d| d.quantization_level.clone()),
                    })
                    .collect()
            })
            .unwrap_or_default(),
        Err(e) => {
            return AiRuntimeStatus {
                available: false,
                provider: "none".into(),
                endpoint,
                version,
                models: Vec::new(),
                error: Some(e),
            };
        }
    };
    AiRuntimeStatus {
        available: true,
        provider: "ollama".into(),
        endpoint,
        version,
        models,
        error: None,
    }
}

#[derive(Deserialize)]
struct ChatStreamLine {
    message: Option<AiMessage>,
    #[serde(default)]
    done: bool,
    error: Option<String>,
}

pub fn chat_ollama(
    addr: &str,
    model: &str,
    messages: &[AiMessage],
    temperature: Option<f32>,
    cancelled: &AtomicBool,
    mut on_delta: impl FnMut(&str),
) -> Result<String, String> {
    let mut stream = connect_loopback(addr, Duration::from_secs(5))?;
    let mut body = serde_json::json!({
        "model": model,
        "messages": messages,
        "stream": true,
    });
    if let Some(t) = temperature {
        body["options"] = serde_json::json!({ "temperature": t });
    }
    let payload = serde_json::to_string(&body).map_err(|e| e.to_string())?;
    let req = format!(
        "POST /api/chat HTTP/1.1\r\nHost: {addr}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{payload}",
        payload.len()
    );
    stream.write_all(req.as_bytes()).map_err(|e| format!("write failed: {e}"))?;
    let mut reader = BufReader::new(stream);
    let head = read_headers(&mut reader)?;
    if head.status >= 400 {
        let msg = if head.chunked {
            let mut s = String::new();
            let _ = read_chunked_body(&mut reader, |l| {
                s.push_str(l);
                Ok(())
            });
            s
        } else {
            read_plain_body(&mut reader, head.content_length).unwrap_or_default()
        };
        return Err(format!("Ollama returned HTTP {}: {}", head.status, msg.trim()));
    }

    let mut full = String::new();
    let mut handle_line = |line: &str| -> Result<(), String> {
        if cancelled.load(Ordering::SeqCst) {
            return Err("Generation cancelled.".into());
        }
        let parsed: ChatStreamLine = serde_json::from_str(line).map_err(|e| format!("invalid stream JSON: {e}"))?;
        if let Some(err) = parsed.error {
            return Err(err);
        }
        if let Some(msg) = parsed.message {
            if !msg.content.is_empty() {
                on_delta(&msg.content);
                full.push_str(&msg.content);
            }
        }
        let _ = parsed.done;
        Ok(())
    };

    if head.chunked {
        read_chunked_body(&mut reader, handle_line)?;
    } else {
        loop {
            if cancelled.load(Ordering::SeqCst) {
                return Err("Generation cancelled.".into());
            }
            let mut line = String::new();
            let n = reader.read_line(&mut line).map_err(|e| format!("stream read failed: {e}"))?;
            if n == 0 {
                break;
            }
            let trimmed = line.trim();
            if !trimmed.is_empty() {
                handle_line(trimmed)?;
            }
        }
    }
    Ok(full)
}

#[derive(Deserialize)]
struct EmbedResp {
    #[serde(default)]
    embeddings: Vec<Vec<f32>>,
}

/// Computes dense vector embeddings strictly over loopback (`POST /api/embed`).
pub fn embed_ollama(addr: &str, model: &str, inputs: &[String]) -> Result<Vec<Vec<f32>>, String> {
    if inputs.is_empty() {
        return Ok(Vec::new());
    }
    let mut stream = connect_loopback(addr, Duration::from_secs(5))?;
    let bounded: Vec<String> = inputs.iter().take(32).map(|s| s.chars().take(4000).collect()).collect();
    let payload = serde_json::to_string(&serde_json::json!({
        "model": model,
        "input": bounded,
    }))
    .map_err(|e| e.to_string())?;
    let req = format!(
        "POST /api/embed HTTP/1.1\r\nHost: {addr}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{payload}",
        payload.len()
    );
    stream.write_all(req.as_bytes()).map_err(|e| format!("write failed: {e}"))?;
    let mut reader = BufReader::new(stream);
    let head = read_headers(&mut reader)?;
    let body = if head.chunked {
        let mut collected = String::new();
        read_chunked_body(&mut reader, |line| {
            collected.push_str(line);
            collected.push('\n');
            Ok(())
        })?;
        collected
    } else {
        read_plain_body(&mut reader, head.content_length)?
    };
    if head.status >= 400 {
        return Err(format!("Ollama returned HTTP {}: {}", head.status, body.trim()));
    }
    let parsed: EmbedResp = serde_json::from_str(&body).map_err(|e| format!("invalid embed JSON: {e}"))?;
    Ok(parsed.embeddings)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::TcpListener;

    #[test]
    fn refuses_non_loopback_endpoints() {
        assert!(connect_loopback("8.8.8.8:11434", Duration::from_millis(50)).is_err());
    }

    #[test]
    fn probes_version_tags_and_streams_chunked_chat_over_loopback() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap().to_string();
        let server = std::thread::spawn(move || {
            for _ in 0..4 {
                let (mut sock, _) = listener.accept().unwrap();
                let mut buf = [0u8; 2048];
                let n = sock.read(&mut buf).unwrap();
                let req = String::from_utf8_lossy(&buf[..n]);
                if req.starts_with("GET /api/version") {
                    let body = r#"{"version":"0.40.21"}"#;
                    write!(sock, "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len()).unwrap();
                } else if req.starts_with("GET /api/tags") {
                    let body = r#"{"models":[{"name":"llama3.2:3b","size":2000000000,"details":{"family":"llama","parameter_size":"3B","quantization_level":"Q4_K_M"}}]}"#;
                    write!(sock, "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len()).unwrap();
                } else if req.starts_with("POST /api/embed") {
                    let body = r#"{"embeddings":[[1.0,0.0],[0.0,1.0]]}"#;
                    write!(sock, "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len()).unwrap();
                } else if req.starts_with("POST /api/chat") {
                    let c1 = "{\"message\":{\"role\":\"assistant\",\"content\":\"Hello \"},\"done\":false}\n";
                    let c2 = "{\"message\":{\"role\":\"assistant\",\"content\":\"world\"},\"done\":true}\n";
                    write!(
                        sock,
                        "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n{:x}\r\n{c1}\r\n{:x}\r\n{c2}\r\n0\r\n\r\n",
                        c1.len(),
                        c2.len()
                    )
                    .unwrap();
                }
            }
        });

        let st = probe_ollama(&addr);
        assert!(st.available);
        assert_eq!(st.version.as_deref(), Some("0.40.21"));
        assert_eq!(st.models.len(), 1);
        assert_eq!(st.models[0].name, "llama3.2:3b");

        let mut chunks = Vec::new();
        let flag = AtomicBool::new(false);
        let reply = chat_ollama(
            &addr,
            "llama3.2:3b",
            &[AiMessage { role: "user".into(), content: "hi".into() }],
            None,
            &flag,
            |d| chunks.push(d.to_string()),
        )
        .unwrap();
        assert_eq!(reply, "Hello world");
        assert_eq!(chunks, vec!["Hello ", "world"]);

        let vecs = embed_ollama(&addr, "llama3.2:3b", &["alpha".into(), "beta".into()]).unwrap();
        assert_eq!(vecs, vec![vec![1.0, 0.0], vec![0.0, 1.0]]);
        server.join().unwrap();
    }
}
