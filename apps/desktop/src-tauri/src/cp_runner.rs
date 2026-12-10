//! Opt-in isolated local runner for Competitive Programming practice.
//!
//! Runs user code ONLY inside a fresh throwaway temp directory with a strict
//! wall-clock timeout, bounded stdout/stderr, scrubbed Captain environment
//! variables, and automatic directory cleanup. Never runs automatically.

use serde::{Deserialize, Serialize};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, Instant};

const MAX_CODE_BYTES: usize = 128 * 1024;
const MAX_OUTPUT_BYTES: usize = 64 * 1024;
const MAX_TESTS: usize = 25;
const COMPILE_TIMEOUT_MS: u64 = 12_000;

static NEXT_DIR_ID: AtomicU64 = AtomicU64::new(1);

#[cfg(windows)]
fn apply_no_window(cmd: &mut Command) {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    cmd.creation_flags(CREATE_NO_WINDOW);
}

#[cfg(not(windows))]
fn apply_no_window(_cmd: &mut Command) {}

struct TempDirGuard(PathBuf);

impl TempDirGuard {
    fn create() -> Result<Self, String> {
        let id = NEXT_DIR_ID.fetch_add(1, Ordering::Relaxed);
        let pid = std::process::id();
        let dir = std::env::temp_dir().join(format!("captain-cp-{pid}-{id}"));
        if dir.exists() {
            let _ = std::fs::remove_dir_all(&dir);
        }
        std::fs::create_dir_all(&dir).map_err(|e| format!("failed to create runner temp dir: {e}"))?;
        Ok(Self(dir))
    }

    fn path(&self) -> &Path {
        &self.0
    }
}

impl Drop for TempDirGuard {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn scrubbed_command(program: &str, cwd: &Path) -> Command {
    let mut cmd = Command::new(program);
    apply_no_window(&mut cmd);
    cmd.current_dir(cwd);
    cmd.env_clear();
    for key in [
        "PATH",
        "Path",
        "PATHEXT",
        "SystemRoot",
        "WINDIR",
        "COMSPEC",
        "USERPROFILE",
        "HOME",
        "TMP",
        "TEMP",
        "TMPDIR",
        "LOCALAPPDATA",
    ] {
        if let Some(val) = std::env::var_os(key) {
            cmd.env(key, val);
        }
    }
    cmd
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CpRuntimeInfo {
    pub id: String,
    pub label: String,
    pub executable: String,
    pub available: bool,
    pub version: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CpTestCaseIn {
    pub input: String,
    #[serde(default)]
    pub expected: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CpTestVerdict {
    pub index: usize,
    pub passed: bool,
    pub actual: String,
    pub expected: String,
    pub stderr: String,
    pub exit_code: Option<i32>,
    pub timed_out: bool,
    pub runtime_ms: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CpRunSummary {
    pub language: String,
    pub compile_ok: bool,
    pub compile_error: Option<String>,
    pub verdicts: Vec<CpTestVerdict>,
    pub passed_count: usize,
    pub total_count: usize,
}

fn probe_version(exe: &str, arg: &str) -> Option<String> {
    let mut cmd = scrubbed_command(exe, &std::env::temp_dir());
    cmd.arg(arg).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    let out = cmd.output().ok()?;
    if !out.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&out.stdout);
    let fallback = String::from_utf8_lossy(&out.stderr);
    let first = text
        .lines()
        .chain(fallback.lines())
        .map(str::trim)
        .find(|l| !l.is_empty())?;
    Some(first.chars().take(80).collect())
}

fn resolve_cpp_compiler() -> Option<(&'static str, String)> {
    for exe in ["g++", "clang++"] {
        if let Some(v) = probe_version(exe, "--version") {
            return Some((exe, v));
        }
    }
    None
}

pub fn detect_cp_runtimes() -> Vec<CpRuntimeInfo> {
    let py = probe_version("python", "--version");
    let node = probe_version("node", "--version");
    let cpp = resolve_cpp_compiler();
    let rust = probe_version("rustc", "--version");
    vec![
        CpRuntimeInfo {
            id: "python".into(),
            label: "Python 3".into(),
            executable: "python".into(),
            available: py.is_some(),
            version: py,
        },
        CpRuntimeInfo {
            id: "node".into(),
            label: "Node.js".into(),
            executable: "node".into(),
            available: node.is_some(),
            version: node,
        },
        CpRuntimeInfo {
            id: "cpp".into(),
            label: "C++17 (g++/clang++)".into(),
            executable: cpp.as_ref().map(|c| c.0).unwrap_or("g++").into(),
            available: cpp.is_some(),
            version: cpp.map(|c| c.1),
        },
        CpRuntimeInfo {
            id: "rust".into(),
            label: "Rust (rustc)".into(),
            executable: "rustc".into(),
            available: rust.is_some(),
            version: rust,
        },
    ]
}

pub fn normalize_cp_output(s: &str) -> String {
    s.replace("\r\n", "\n")
        .replace('\r', "\n")
        .lines()
        .map(str::trim_end)
        .collect::<Vec<_>>()
        .join("\n")
        .trim_end()
        .to_string()
}

fn read_capped<R: Read + Send + 'static>(mut reader: R) -> std::thread::JoinHandle<(String, bool)> {
    std::thread::spawn(move || {
        let mut buf = Vec::with_capacity(4096);
        let _ = (&mut reader).take((MAX_OUTPUT_BYTES + 1) as u64).read_to_end(&mut buf);
        let truncated = buf.len() > MAX_OUTPUT_BYTES;
        if truncated {
            buf.truncate(MAX_OUTPUT_BYTES);
        }
        let mut s = String::from_utf8_lossy(&buf).into_owned();
        if truncated {
            s.push_str("\n…[output truncated at 64 KiB]");
        }
        (s, truncated)
    })
}

fn run_with_timeout(mut child: Child, stdin_bytes: Option<&[u8]>, timeout: Duration) -> Result<(Option<i32>, String, String, bool, u64), String> {
    if let (Some(bytes), Some(mut stdin)) = (stdin_bytes, child.stdin.take()) {
        let data = bytes.to_vec();
        std::thread::spawn(move || {
            let _ = stdin.write_all(&data);
        });
    } else {
        drop(child.stdin.take());
    }

    let stdout_handle = child.stdout.take().map(read_capped);
    let stderr_handle = child.stderr.take().map(read_capped);

    let start = Instant::now();
    let mut timed_out = false;
    let status = loop {
        match child.try_wait() {
            Ok(Some(st)) => break Some(st),
            Ok(None) => {
                if start.elapsed() >= timeout {
                    timed_out = true;
                    let _ = child.kill();
                    let _ = child.wait();
                    break None;
                }
                std::thread::sleep(Duration::from_millis(12));
            }
            Err(e) => {
                let _ = child.kill();
                return Err(format!("wait failed: {e}"));
            }
        }
    };

    let elapsed = start.elapsed().as_millis() as u64;
    let stdout = stdout_handle.and_then(|h| h.join().ok()).map(|(s, _)| s).unwrap_or_default();
    let stderr = stderr_handle.and_then(|h| h.join().ok()).map(|(s, _)| s).unwrap_or_default();
    Ok((status.and_then(|s| s.code()), stdout, stderr, timed_out, elapsed))
}

pub fn run_cp_tests(language: &str, code: &str, tests: &[CpTestCaseIn], timeout_ms: u64) -> Result<CpRunSummary, String> {
    if code.len() > MAX_CODE_BYTES {
        return Err(format!("Source file exceeds {} KiB limit.", MAX_CODE_BYTES / 1024));
    }
    if tests.is_empty() {
        return Err("Provide at least one test case to run.".into());
    }
    if tests.len() > MAX_TESTS {
        return Err(format!("At most {MAX_TESTS} test cases can run in one batch."));
    }

    let timeout = Duration::from_millis(timeout_ms.clamp(200, 10_000));
    let guard = TempDirGuard::create()?;
    let dir = guard.path();

    enum Invocation {
        Script { exe: String, arg: String },
        Binary { exe: PathBuf },
    }

    let invocation = match language {
        "python" => {
            if probe_version("python", "--version").is_none() {
                return Err("Python runtime (`python`) was not found on PATH.".into());
            }
            let src = dir.join("main.py");
            std::fs::write(&src, code).map_err(|e| format!("failed to write script: {e}"))?;
            Invocation::Script { exe: "python".into(), arg: src.to_string_lossy().into_owned() }
        }
        "node" => {
            if probe_version("node", "--version").is_none() {
                return Err("Node.js runtime (`node`) was not found on PATH.".into());
            }
            let src = dir.join("main.mjs");
            std::fs::write(&src, code).map_err(|e| format!("failed to write script: {e}"))?;
            Invocation::Script { exe: "node".into(), arg: src.to_string_lossy().into_owned() }
        }
        "cpp" => {
            let Some((compiler, _)) = resolve_cpp_compiler() else {
                return Err("No C++ compiler (`g++` or `clang++`) found on PATH.".into());
            };
            let src = dir.join("main.cpp");
            let bin = dir.join(if cfg!(windows) { "main.exe" } else { "main" });
            std::fs::write(&src, code).map_err(|e| format!("failed to write C++ source: {e}"))?;
            let mut cmd = scrubbed_command(compiler, dir);
            cmd.args(["-O2", "-std=c++17"])
                .arg(&src)
                .arg("-o")
                .arg(&bin)
                .stdin(Stdio::null())
                .stdout(Stdio::piped())
                .stderr(Stdio::piped());
            let child = cmd.spawn().map_err(|e| format!("failed to launch {compiler}: {e}"))?;
            let (code_out, _, err_out, timed_out, _) = run_with_timeout(child, None, Duration::from_millis(COMPILE_TIMEOUT_MS))?;
            if timed_out || code_out != Some(0) {
                let msg = if timed_out {
                    "Compilation timed out.".into()
                } else if err_out.trim().is_empty() {
                    format!("Compilation exited with status {:?}.", code_out)
                } else {
                    err_out.trim().to_string()
                };
                return Ok(CpRunSummary {
                    language: language.into(),
                    compile_ok: false,
                    compile_error: Some(msg),
                    verdicts: Vec::new(),
                    passed_count: 0,
                    total_count: tests.len(),
                });
            }
            Invocation::Binary { exe: bin }
        }
        "rust" => {
            if probe_version("rustc", "--version").is_none() {
                return Err("Rust compiler (`rustc`) was not found on PATH.".into());
            }
            let src = dir.join("main.rs");
            let bin = dir.join(if cfg!(windows) { "main.exe" } else { "main" });
            std::fs::write(&src, code).map_err(|e| format!("failed to write Rust source: {e}"))?;
            let mut cmd = scrubbed_command("rustc", dir);
            cmd.args(["-O", "--edition", "2021"])
                .arg(&src)
                .arg("-o")
                .arg(&bin)
                .stdin(Stdio::null())
                .stdout(Stdio::piped())
                .stderr(Stdio::piped());
            let child = cmd.spawn().map_err(|e| format!("failed to launch rustc: {e}"))?;
            let (code_out, _, err_out, timed_out, _) = run_with_timeout(child, None, Duration::from_millis(COMPILE_TIMEOUT_MS))?;
            if timed_out || code_out != Some(0) {
                let msg = if timed_out {
                    "Compilation timed out.".into()
                } else if err_out.trim().is_empty() {
                    format!("Compilation exited with status {:?}.", code_out)
                } else {
                    err_out.trim().to_string()
                };
                return Ok(CpRunSummary {
                    language: language.into(),
                    compile_ok: false,
                    compile_error: Some(msg),
                    verdicts: Vec::new(),
                    passed_count: 0,
                    total_count: tests.len(),
                });
            }
            Invocation::Binary { exe: bin }
        }
        other => return Err(format!("Unsupported language '{other}'. Choose python, node, cpp, or rust.")),
    };

    let mut verdicts = Vec::with_capacity(tests.len());
    let mut passed_count = 0usize;

    for (idx, tc) in tests.iter().enumerate() {
        let mut cmd = match &invocation {
            Invocation::Script { exe, arg } => {
                let mut c = scrubbed_command(exe, dir);
                c.arg(arg);
                c
            }
            Invocation::Binary { exe } => scrubbed_command(&exe.to_string_lossy(), dir),
        };
        cmd.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
        let child = cmd.spawn().map_err(|e| format!("failed to start runner process: {e}"))?;
        let (exit_code, raw_out, raw_err, timed_out, runtime_ms) = run_with_timeout(child, Some(tc.input.as_bytes()), timeout)?;

        let actual = normalize_cp_output(&raw_out);
        let expected = normalize_cp_output(&tc.expected);
        let passed = if expected.is_empty() {
            !timed_out && exit_code == Some(0)
        } else {
            !timed_out && exit_code == Some(0) && actual == expected
        };
        if passed {
            passed_count += 1;
        }
        verdicts.push(CpTestVerdict {
            index: idx + 1,
            passed,
            actual,
            expected,
            stderr: raw_err.trim().to_string(),
            exit_code,
            timed_out,
            runtime_ms,
        });
    }

    Ok(CpRunSummary {
        language: language.into(),
        compile_ok: true,
        compile_error: None,
        verdicts,
        passed_count,
        total_count: tests.len(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_crlf_and_trailing_whitespace() {
        assert_eq!(normalize_cp_output("42  \r\nYES \r\n\r\n"), "42\nYES");
    }

    #[test]
    fn refuses_unknown_language_and_empty_tests() {
        assert!(run_cp_tests("python", "print(1)", &[], 2000).is_err());
        assert!(run_cp_tests("haskell", "main = pure ()", &[CpTestCaseIn { input: "".into(), expected: "".into() }], 2000).is_err());
    }

    #[test]
    fn runs_python_pass_fail_timeout_and_scrubs_env() {
        if probe_version("python", "--version").is_none() {
            return;
        }
        std::env::set_var("CAPTAIN_DATA_DIR", "should-not-leak");
        let code = "import os, sys\nprint('NONE' if 'CAPTAIN_DATA_DIR' in os.environ else int(sys.stdin.read().strip()) * 2)";
        let summary = run_cp_tests(
            "python",
            code,
            &[
                CpTestCaseIn { input: "21\n".into(), expected: "42".into() },
                CpTestCaseIn { input: "5\n".into(), expected: "99".into() },
            ],
            3000,
        )
        .unwrap();
        assert!(summary.compile_ok);
        assert_eq!(summary.passed_count, 1);
        assert_eq!(summary.total_count, 2);
        assert!(summary.verdicts[0].passed);
        assert_eq!(summary.verdicts[0].actual, "42");
        assert!(!summary.verdicts[1].passed);
        assert_eq!(summary.verdicts[1].actual, "10");

        let hang = run_cp_tests("python", "while True:\n  pass\n", &[CpTestCaseIn { input: "".into(), expected: "ok".into() }], 300).unwrap();
        assert!(hang.verdicts[0].timed_out);
        assert!(!hang.verdicts[0].passed);
    }
}
