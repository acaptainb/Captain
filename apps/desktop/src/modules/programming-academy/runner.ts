import { invoke as tauriInvoke } from "@tauri-apps/api/core";
import { isTauri, type Invoke } from "../../core/records";
import type { ProblemExample } from "./practice";

export interface CpRuntimeInfo {
  id: "python" | "node" | "cpp" | "rust" | string;
  label: string;
  executable: string;
  available: boolean;
  version: string | null;
}

export interface CpTestCaseIn {
  input: string;
  expected: string;
}

export interface CpTestVerdict {
  index: number;
  passed: boolean;
  actual: string;
  expected: string;
  stderr: string;
  exitCode: number | null;
  timedOut: boolean;
  runtimeMs: number;
}

export interface CpRunSummary {
  language: string;
  compileOk: boolean;
  compileError: string | null;
  verdicts: CpTestVerdict[];
  passedCount: number;
  totalCount: number;
}

export function buildSampleTests(examples: readonly ProblemExample[] | undefined): CpTestCaseIn[] {
  if (!examples || examples.length === 0) return [];
  return examples.map((ex) => ({
    input: ex.input,
    expected: ex.output,
  }));
}

export async function detectCpRuntimes(invoke: Invoke = tauriInvoke as Invoke): Promise<CpRuntimeInfo[]> {
  if (!isTauri()) return [];
  return await invoke<CpRuntimeInfo[]>("cp_detect_runtimes");
}

export async function runCpTests(
  language: string,
  code: string,
  tests: CpTestCaseIn[],
  timeoutMs = 5_000,
  invoke: Invoke = tauriInvoke as Invoke,
): Promise<CpRunSummary> {
  if (!isTauri()) {
    throw new Error("Local code execution requires the Captain desktop app.");
  }
  return await invoke<CpRunSummary>("cp_run_tests", { language, code, tests, timeoutMs });
}
