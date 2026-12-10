/**
 * Frontend wrapper over the Tauri encrypted vault and encrypted object store
 * commands (sprint item 4, doc 06, decision D-045).
 *
 * Browser builds have no local database or vault; `isTauri()` gates vault
 * enforcement in the shell.
 */
import { invoke as tauriInvoke } from "@tauri-apps/api/core";
import { isTauri, type Invoke } from "./records";

export type VaultLifecycle = "uninitialized" | "locked" | "unlocked";

export interface VaultStatus {
  state: VaultLifecycle;
  hasPlaintextDb: boolean;
  encrypted: boolean;
}

export const AUTO_LOCK_OPTIONS = [0, 5, 15, 30, 60] as const;

export function vaultStatus(invoke: Invoke = tauriInvoke as Invoke): Promise<VaultStatus> {
  if (!isTauri() && invoke === (tauriInvoke as Invoke)) {
    return Promise.resolve({ state: "unlocked", hasPlaintextDb: false, encrypted: false });
  }
  return invoke("vault_status");
}

export function vaultCreate(password: string, invoke: Invoke = tauriInvoke as Invoke): Promise<{ recoveryKey: string }> {
  return invoke("vault_create", { password });
}

export function vaultUnlock(secret: string, isRecovery: boolean, invoke: Invoke = tauriInvoke as Invoke): Promise<void> {
  return invoke("vault_unlock", { secret, isRecovery });
}

export function vaultLock(invoke: Invoke = tauriInvoke as Invoke): Promise<void> {
  if (!isTauri() && invoke === (tauriInvoke as Invoke)) return Promise.resolve();
  return invoke("vault_lock");
}

export function vaultChangePassword(recoveryKey: string, newPassword: string, invoke: Invoke = tauriInvoke as Invoke): Promise<void> {
  return invoke("vault_change_password", { recoveryKey, newPassword });
}

export interface BackupSummary {
  version: number;
  createdAt: string;
  dbBytes: number;
  objectCount: number;
}

export async function vaultExportBackup(createdAt = new Date().toISOString(), invoke: Invoke = tauriInvoke as Invoke): Promise<Uint8Array> {
  const raw = await invoke<number[]>("vault_export_backup", { createdAt });
  return new Uint8Array(raw);
}

export function vaultVerifyBackup(bytes: Uint8Array, secret: string, isRecovery: boolean, invoke: Invoke = tauriInvoke as Invoke): Promise<BackupSummary> {
  return invoke("vault_verify_backup", { bytes: Array.from(bytes), secret, isRecovery });
}

export function vaultRestoreBackup(bytes: Uint8Array, secret: string, isRecovery: boolean, invoke: Invoke = tauriInvoke as Invoke): Promise<BackupSummary> {
  return invoke("vault_restore_backup", { bytes: Array.from(bytes), secret, isRecovery });
}

export function objectPut(id: string, bytes: Uint8Array, invoke: Invoke = tauriInvoke as Invoke): Promise<void> {
  return invoke("object_put", { id, bytes: Array.from(bytes) });
}

export async function objectGet(id: string, invoke: Invoke = tauriInvoke as Invoke): Promise<Uint8Array | null> {
  const raw = await invoke<number[] | null>("object_get", { id });
  return raw ? new Uint8Array(raw) : null;
}

export function objectDelete(id: string, invoke: Invoke = tauriInvoke as Invoke): Promise<boolean> {
  return invoke("object_delete", { id });
}
