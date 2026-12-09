import { MEMORY_BACKEND, type StorageBackendInfo } from "../../core/storage";

export interface SavedChessGame {
  id: string;
  title: string;
  pgn: string;
  notes: string;
  updatedAt: string;
}

export interface ChessStore {
  readonly backend: StorageBackendInfo;
  saveGame(g: SavedChessGame): Promise<void>;
  listGames(): Promise<SavedChessGame[]>;
  deleteGame(id: string): Promise<void>;
}

export class MemoryChessStore implements ChessStore {
  readonly backend = MEMORY_BACKEND;
  private readonly games = new Map<string, SavedChessGame>();

  async saveGame(g: SavedChessGame) {
    this.games.set(g.id, structuredClone(g));
  }
  async listGames() {
    return [...this.games.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map((g) => structuredClone(g));
  }
  async deleteGame(id: string) {
    this.games.delete(id);
  }
}
