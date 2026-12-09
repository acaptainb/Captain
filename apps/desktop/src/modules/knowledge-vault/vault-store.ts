import { MEMORY_BACKEND, type StorageBackendInfo } from "../../core/storage";
import type { VaultNote } from "./vault-notes";

export interface VaultNotesStore {
  readonly backend: StorageBackendInfo;
  saveNote(n: VaultNote): Promise<void>;
  listNotes(): Promise<VaultNote[]>;
  deleteNote(id: string): Promise<void>;
}

export class MemoryVaultNotesStore implements VaultNotesStore {
  readonly backend = MEMORY_BACKEND;
  private readonly notes = new Map<string, VaultNote>();

  async saveNote(n: VaultNote) {
    this.notes.set(n.id, structuredClone(n));
  }
  async listNotes() {
    return [...this.notes.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map((n) => structuredClone(n));
  }
  async deleteNote(id: string) {
    this.notes.delete(id);
  }
}
