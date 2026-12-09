import { describe, expect, it } from "vitest";
import {
  applyMove,
  CHESS_PUZZLES,
  gameStatus,
  INITIAL_FEN,
  legalMoves,
  moveToSan,
  parseFen,
  parsePgn,
  parseSan,
  parseSq,
  toFen,
  toPgn,
} from "./chess";

describe("chess rules engine and PGN codec", () => {
  it("generates exact opening legal moves and round-trips FEN", () => {
    const start = parseFen(INITIAL_FEN)!;
    expect(toFen(start)).toBe(INITIAL_FEN);
    expect(legalMoves(start)).toHaveLength(20);

    const e4 = parseSan(start, "e4")!;
    const s1 = applyMove(start, e4);
    expect(toFen(s1)).toBe("rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1");
    expect(legalMoves(s1)).toHaveLength(20);
  });

  it("enforces castling legality (not through check), en passant, and promotion", () => {
    // Cannot castle kingside through f1 when f1 is attacked by black rook on f8.
    const blocked = parseFen("5r2/8/8/8/8/8/8/4K2R w K - 0 1")!;
    expect(parseSan(blocked, "O-O")).toBeNull();
    // Can castle queenside if path is clear and safe.
    const qs = parseFen("4k3/8/8/8/8/8/8/R3K3 w Q - 0 1")!;
    const oo = parseSan(qs, "O-O-O")!;
    expect(moveToSan(qs, oo)).toBe("O-O-O");

    // En passant capture
    const epPos = parseFen("4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1")!;
    const epMove = parseSan(epPos, "exd6")!;
    const afterEp = applyMove(epPos, epMove);
    expect(afterEp.board[parseSq("d5")!]).toBeNull();
    expect(afterEp.board[parseSq("d6")!]?.kind).toBe("p");

    // Underpromotion
    const promo = parseFen("7k/4P3/6K1/8/8/8/8/8 w - - 0 1")!;
    expect(parseSan(promo, "e8=N")).not.toBeNull();
    const mate = parseSan(promo, "e8=Q#")!;
    expect(gameStatus(applyMove(promo, mate))).toBe("checkmate");
  });

  it("imports and exports PGN including Scholar's mate checkmate", () => {
    const pgn = '[Event "Practice"]\n[White "A"]\n\n1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 {blunder} 4. Qxf7# 1-0';
    const parsed = parsePgn(pgn);
    expect(parsed.error).toBeNull();
    expect(parsed.sans).toEqual(["e4", "e5", "Bc4", "Nc6", "Qh5", "Nf6", "Qxf7#"]);
    expect(gameStatus(parsed.finalState)).toBe("checkmate");

    const exported = toPgn(parsed.headers, parsed.sans, "1-0");
    expect(parsePgn(exported).sans).toEqual(parsed.sans);
  });

  it("verifies every built-in puzzle solution", () => {
    for (const p of CHESS_PUZZLES) {
      const s = parseFen(p.fen);
      expect(s).not.toBeNull();
      let cur = s!;
      for (const san of p.solutionSan) {
        const m = parseSan(cur, san);
        expect(m, `${p.id}: ${san}`).not.toBeNull();
        cur = applyMove(cur, m!);
      }
    }
  });
});
