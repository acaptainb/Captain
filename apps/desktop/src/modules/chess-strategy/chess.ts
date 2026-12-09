/**
 * Deterministic chess rules engine, FEN/SAN/PGN codec, and built-in tactics
 * (doc 03 §10, module 10). Zero external dependencies.
 */

export type Color = "w" | "b";
export type PieceKind = "p" | "n" | "b" | "r" | "q" | "k";
export type PromoKind = "q" | "r" | "b" | "n";

export interface Piece {
  color: Color;
  kind: PieceKind;
}

export interface CastlingRights {
  wK: boolean;
  wQ: boolean;
  bK: boolean;
  bQ: boolean;
}

export interface ChessState {
  board: (Piece | null)[];
  turn: Color;
  castling: CastlingRights;
  ep: number | null;
  halfmove: number;
  fullmove: number;
}

export interface ChessMove {
  from: number;
  to: number;
  promotion?: PromoKind;
}

export const INITIAL_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

export const sqRank = (sq: number) => sq >> 3;
export const sqFile = (sq: number) => sq & 7;
export const makeSq = (rank: number, file: number) => (rank << 3) | file;
export const opp = (c: Color): Color => (c === "w" ? "b" : "w");

export function sqName(sq: number): string {
  return String.fromCharCode(97 + sqFile(sq)) + String(8 - sqRank(sq));
}

export function parseSq(s: string): number | null {
  if (!/^[a-h][1-8]$/.test(s)) return null;
  const file = s.charCodeAt(0) - 97;
  const rank = 8 - (s.charCodeAt(1) - 48);
  return makeSq(rank, file);
}

const CHAR_TO_KIND: Record<string, PieceKind> = { p: "p", n: "n", b: "b", r: "r", q: "q", k: "k" };

export function parseFen(fen: string): ChessState | null {
  const parts = fen.trim().split(/\s+/);
  if (parts.length < 4) return null;
  const rows = parts[0]!.split("/");
  if (rows.length !== 8) return null;
  const board: (Piece | null)[] = Array(64).fill(null);
  for (let r = 0; r < 8; r++) {
    let f = 0;
    for (const ch of rows[r]!) {
      if (ch >= "1" && ch <= "8") {
        f += Number(ch);
      } else {
        const lower = ch.toLowerCase();
        const kind = CHAR_TO_KIND[lower];
        if (!kind || f >= 8) return null;
        board[makeSq(r, f)] = { color: ch === lower ? "b" : "w", kind };
        f++;
      }
    }
    if (f !== 8) return null;
  }
  const turn = parts[1] === "w" ? "w" : parts[1] === "b" ? "b" : null;
  if (!turn) return null;
  const cStr = parts[2]!;
  const castling: CastlingRights = {
    wK: cStr.includes("K"),
    wQ: cStr.includes("Q"),
    bK: cStr.includes("k"),
    bQ: cStr.includes("q"),
  };
  const ep = parts[3] === "-" ? null : parseSq(parts[3]!);
  if (parts[3] !== "-" && ep === null) return null;
  const halfmove = parts[4] ? Number(parts[4]) : 0;
  const fullmove = parts[5] ? Number(parts[5]) : 1;
  if (!Number.isInteger(halfmove) || halfmove < 0 || !Number.isInteger(fullmove) || fullmove < 1) return null;
  return { board, turn, castling, ep, halfmove, fullmove };
}

export function toFen(s: ChessState): string {
  const rows: string[] = [];
  for (let r = 0; r < 8; r++) {
    let row = "";
    let empty = 0;
    for (let f = 0; f < 8; f++) {
      const p = s.board[makeSq(r, f)];
      if (!p) {
        empty++;
      } else {
        if (empty > 0) {
          row += String(empty);
          empty = 0;
        }
        row += p.color === "w" ? p.kind.toUpperCase() : p.kind;
      }
    }
    if (empty > 0) row += String(empty);
    rows.push(row);
  }
  const c =
    (s.castling.wK ? "K" : "") +
      (s.castling.wQ ? "Q" : "") +
      (s.castling.bK ? "k" : "") +
      (s.castling.bQ ? "q" : "") || "-";
  return `${rows.join("/")} ${s.turn} ${c} ${s.ep === null ? "-" : sqName(s.ep)} ${s.halfmove} ${s.fullmove}`;
}

export function findKing(s: ChessState, color: Color): number {
  return s.board.findIndex((p) => p?.color === color && p.kind === "k");
}

const KNIGHT_DELTAS = [
  [-2, -1],
  [-2, 1],
  [-1, -2],
  [-1, 2],
  [1, -2],
  [1, 2],
  [2, -1],
  [2, 1],
] as const;

const KING_DELTAS = [
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 0],
  [1, 1],
] as const;

const BISHOP_DIRS = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
] as const;

const ROOK_DIRS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
] as const;

export function isSquareAttacked(s: ChessState, sq: number, by: Color): boolean {
  const r = sqRank(sq);
  const f = sqFile(sq);

  // Pawn attacks (from attacker's perspective).
  const pawnDir = by === "w" ? 1 : -1;
  for (const df of [-1, 1]) {
    const pr = r + pawnDir;
    const pf = f + df;
    if (pr >= 0 && pr < 8 && pf >= 0 && pf < 8) {
      const p = s.board[makeSq(pr, pf)];
      if (p?.color === by && p.kind === "p") return true;
    }
  }

  for (const [dr, df] of KNIGHT_DELTAS) {
    const nr = r + dr;
    const nf = f + df;
    if (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
      const p = s.board[makeSq(nr, nf)];
      if (p?.color === by && p.kind === "n") return true;
    }
  }

  for (const [dr, df] of KING_DELTAS) {
    const kr = r + dr;
    const kf = f + df;
    if (kr >= 0 && kr < 8 && kf >= 0 && kf < 8) {
      const p = s.board[makeSq(kr, kf)];
      if (p?.color === by && p.kind === "k") return true;
    }
  }

  for (const [dr, df] of BISHOP_DIRS) {
    let cr = r + dr;
    let cf = f + df;
    while (cr >= 0 && cr < 8 && cf >= 0 && cf < 8) {
      const p = s.board[makeSq(cr, cf)];
      if (p) {
        if (p.color === by && (p.kind === "b" || p.kind === "q")) return true;
        break;
      }
      cr += dr;
      cf += df;
    }
  }

  for (const [dr, df] of ROOK_DIRS) {
    let cr = r + dr;
    let cf = f + df;
    while (cr >= 0 && cr < 8 && cf >= 0 && cf < 8) {
      const p = s.board[makeSq(cr, cf)];
      if (p) {
        if (p.color === by && (p.kind === "r" || p.kind === "q")) return true;
        break;
      }
      cr += dr;
      cf += df;
    }
  }
  return false;
}

export function inCheck(s: ChessState, color: Color): boolean {
  const k = findKing(s, color);
  return k >= 0 && isSquareAttacked(s, k, opp(color));
}

function pseudoMoves(s: ChessState): ChessMove[] {
  const moves: ChessMove[] = [];
  const us = s.turn;
  const them = opp(us);
  const promos: PromoKind[] = ["q", "r", "b", "n"];

  for (let sq = 0; sq < 64; sq++) {
    const p = s.board[sq];
    if (!p || p.color !== us) continue;
    const r = sqRank(sq);
    const f = sqFile(sq);

    if (p.kind === "p") {
      const dir = us === "w" ? -1 : 1;
      const startRank = us === "w" ? 6 : 1;
      const promoRank = us === "w" ? 0 : 7;
      const one = makeSq(r + dir, f);
      if (r + dir >= 0 && r + dir < 8 && !s.board[one]) {
        if (r + dir === promoRank) {
          for (const promotion of promos) moves.push({ from: sq, to: one, promotion });
        } else {
          moves.push({ from: sq, to: one });
          if (r === startRank) {
            const two = makeSq(r + 2 * dir, f);
            if (!s.board[two]) moves.push({ from: sq, to: two });
          }
        }
      }
      for (const df of [-1, 1]) {
        const nf = f + df;
        const nr = r + dir;
        if (nf < 0 || nf >= 8 || nr < 0 || nr >= 8) continue;
        const to = makeSq(nr, nf);
        const target = s.board[to];
        if ((target && target.color === them) || to === s.ep) {
          if (nr === promoRank) {
            for (const promotion of promos) moves.push({ from: sq, to, promotion });
          } else {
            moves.push({ from: sq, to });
          }
        }
      }
    } else if (p.kind === "n") {
      for (const [dr, df] of KNIGHT_DELTAS) {
        const nr = r + dr;
        const nf = f + df;
        if (nr < 0 || nr >= 8 || nf < 0 || nf >= 8) continue;
        const to = makeSq(nr, nf);
        if (s.board[to]?.color !== us) moves.push({ from: sq, to });
      }
    } else if (p.kind === "b" || p.kind === "r" || p.kind === "q") {
      const dirs = p.kind === "b" ? BISHOP_DIRS : p.kind === "r" ? ROOK_DIRS : [...BISHOP_DIRS, ...ROOK_DIRS];
      for (const [dr, df] of dirs) {
        let nr = r + dr;
        let nf = f + df;
        while (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
          const to = makeSq(nr, nf);
          const target = s.board[to];
          if (!target) {
            moves.push({ from: sq, to });
          } else {
            if (target.color === them) moves.push({ from: sq, to });
            break;
          }
          nr += dr;
          nf += df;
        }
      }
    } else if (p.kind === "k") {
      for (const [dr, df] of KING_DELTAS) {
        const nr = r + dr;
        const nf = f + df;
        if (nr < 0 || nr >= 8 || nf < 0 || nf >= 8) continue;
        const to = makeSq(nr, nf);
        if (s.board[to]?.color !== us) moves.push({ from: sq, to });
      }
      const homeRank = us === "w" ? 7 : 0;
      if (r === homeRank && f === 4 && !isSquareAttacked(s, sq, them)) {
        const canK = us === "w" ? s.castling.wK : s.castling.bK;
        const canQ = us === "w" ? s.castling.wQ : s.castling.bQ;
        if (
          canK &&
          !s.board[makeSq(homeRank, 5)] &&
          !s.board[makeSq(homeRank, 6)] &&
          s.board[makeSq(homeRank, 7)]?.color === us &&
          s.board[makeSq(homeRank, 7)]?.kind === "r" &&
          !isSquareAttacked(s, makeSq(homeRank, 5), them) &&
          !isSquareAttacked(s, makeSq(homeRank, 6), them)
        ) {
          moves.push({ from: sq, to: makeSq(homeRank, 6) });
        }
        if (
          canQ &&
          !s.board[makeSq(homeRank, 3)] &&
          !s.board[makeSq(homeRank, 2)] &&
          !s.board[makeSq(homeRank, 1)] &&
          s.board[makeSq(homeRank, 0)]?.color === us &&
          s.board[makeSq(homeRank, 0)]?.kind === "r" &&
          !isSquareAttacked(s, makeSq(homeRank, 3), them) &&
          !isSquareAttacked(s, makeSq(homeRank, 2), them)
        ) {
          moves.push({ from: sq, to: makeSq(homeRank, 2) });
        }
      }
    }
  }
  return moves;
}

export function applyMove(s: ChessState, m: ChessMove): ChessState {
  const board = s.board.slice();
  const piece = board[m.from]!;
  const captured = board[m.to];
  const castling = { ...s.castling };

  // En passant capture removes the opponent's pawn on the same rank as `from`.
  let epCapture = false;
  if (piece.kind === "p" && m.to === s.ep && !captured) {
    board[makeSq(sqRank(m.from), sqFile(m.to))] = null;
    epCapture = true;
  }

  board[m.from] = null;
  board[m.to] = m.promotion ? { color: piece.color, kind: m.promotion } : piece;

  // Castling moves the rook as well.
  if (piece.kind === "k" && Math.abs(sqFile(m.to) - sqFile(m.from)) === 2) {
    const r = sqRank(m.from);
    if (sqFile(m.to) === 6) {
      board[makeSq(r, 5)] = board[makeSq(r, 7)] ?? null;
      board[makeSq(r, 7)] = null;
    } else {
      board[makeSq(r, 3)] = board[makeSq(r, 0)] ?? null;
      board[makeSq(r, 0)] = null;
    }
  }

  if (piece.kind === "k") {
    if (piece.color === "w") {
      castling.wK = false;
      castling.wQ = false;
    } else {
      castling.bK = false;
      castling.bQ = false;
    }
  }
  const clearRookSquare = (sq: number) => {
    if (sq === 63) castling.wK = false;
    if (sq === 56) castling.wQ = false;
    if (sq === 7) castling.bK = false;
    if (sq === 0) castling.bQ = false;
  };
  clearRookSquare(m.from);
  clearRookSquare(m.to);

  const ep =
    piece.kind === "p" && Math.abs(sqRank(m.to) - sqRank(m.from)) === 2
      ? makeSq((sqRank(m.from) + sqRank(m.to)) >> 1, sqFile(m.from))
      : null;

  const halfmove = piece.kind === "p" || captured || epCapture ? 0 : s.halfmove + 1;
  const fullmove = s.turn === "b" ? s.fullmove + 1 : s.fullmove;
  return { board, turn: opp(s.turn), castling, ep, halfmove, fullmove };
}

export function legalMoves(s: ChessState): ChessMove[] {
  const us = s.turn;
  return pseudoMoves(s).filter((m) => !inCheck(applyMove(s, m), us));
}

export type GameStatus = "playing" | "check" | "checkmate" | "stalemate" | "draw-50";

export function gameStatus(s: ChessState): GameStatus {
  const moves = legalMoves(s);
  const check = inCheck(s, s.turn);
  if (moves.length === 0) return check ? "checkmate" : "stalemate";
  if (s.halfmove >= 100) return "draw-50";
  return check ? "check" : "playing";
}

export function moveToSan(s: ChessState, m: ChessMove, allLegal: readonly ChessMove[] = legalMoves(s)): string {
  const p = s.board[m.from]!;
  const isCapture = Boolean(s.board[m.to]) || (p.kind === "p" && m.to === s.ep);
  let base = "";

  if (p.kind === "k" && Math.abs(sqFile(m.to) - sqFile(m.from)) === 2) {
    base = sqFile(m.to) === 6 ? "O-O" : "O-O-O";
  } else if (p.kind === "p") {
    if (isCapture) base += `${sqName(m.from)[0]}x`;
    base += sqName(m.to);
    if (m.promotion) base += `=${m.promotion.toUpperCase()}`;
  } else {
    base += p.kind.toUpperCase();
    const peers = allLegal.filter((o) => o.from !== m.from && o.to === m.to && s.board[o.from]?.kind === p.kind);
    if (peers.length > 0) {
      const sameFile = peers.some((o) => sqFile(o.from) === sqFile(m.from));
      const sameRank = peers.some((o) => sqRank(o.from) === sqRank(m.from));
      if (!sameFile) base += sqName(m.from)[0];
      else if (!sameRank) base += sqName(m.from)[1];
      else base += sqName(m.from);
    }
    if (isCapture) base += "x";
    base += sqName(m.to);
  }

  const next = applyMove(s, m);
  const st = gameStatus(next);
  if (st === "checkmate") base += "#";
  else if (st === "check") base += "+";
  return base;
}

const stripSanDecor = (san: string) => san.replace(/[+#!?]+$/g, "").replace(/0-0-0/g, "O-O-O").replace(/0-0/g, "O-O");

export function parseSan(s: ChessState, token: string): ChessMove | null {
  const clean = stripSanDecor(token.trim());
  if (!clean) return null;
  const moves = legalMoves(s);
  for (const m of moves) {
    if (stripSanDecor(moveToSan(s, m, moves)) === clean) return m;
  }
  // Fallback: UCI notation like e2e4 or e7e8q
  if (/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(clean)) {
    const from = parseSq(clean.slice(0, 2));
    const to = parseSq(clean.slice(2, 4));
    const promo = clean[4] as PromoKind | undefined;
    return moves.find((m) => m.from === from && m.to === to && m.promotion === promo) ?? null;
  }
  return null;
}

export interface ParsedPgn {
  headers: Record<string, string>;
  startFen: string;
  moves: ChessMove[];
  sans: string[];
  finalState: ChessState;
  error: string | null;
}

export function parsePgn(pgn: string): ParsedPgn {
  const headers: Record<string, string> = {};
  const lines = pgn.split(/\r?\n/);
  const bodyLines: string[] = [];
  for (const line of lines) {
    const m = line.match(/^\s*\[([A-Za-z0-9_]+)\s+"((?:[^"\\]|\\.)*)"\]\s*$/);
    if (m) headers[m[1]!] = m[2]!.replace(/\\"/g, '"');
    else bodyLines.push(line);
  }
  const startFen = headers.FEN ?? INITIAL_FEN;
  let state = parseFen(startFen);
  if (!state) {
    return { headers, startFen, moves: [], sans: [], finalState: parseFen(INITIAL_FEN)!, error: "Invalid FEN header in PGN." };
  }

  // Strip comments and nested variations cleanly before tokenizing SAN moves.
  const rawBody = bodyLines.join(" ");
  let stripped = "";
  let inBrace = false;
  let parenDepth = 0;
  for (let i = 0; i < rawBody.length; i++) {
    const ch = rawBody[i]!;
    if (inBrace) {
      if (ch === "}") inBrace = false;
    } else if (ch === "{") {
      inBrace = true;
    } else if (ch === "(") {
      parenDepth++;
    } else if (ch === ")") {
      if (parenDepth > 0) parenDepth--;
    } else if (parenDepth === 0) {
      stripped += ch;
    }
  }

  const tokens = stripped.split(/\s+/).filter(Boolean);
  const moves: ChessMove[] = [];
  const sans: string[] = [];
  for (const tok of tokens) {
    if (/^\d+\.+$/.test(tok)) continue;
    const clean = tok.replace(/^\d+\.+/, "");
    if (!clean || /^(1-0|0-1|1\/2-1\/2|\*)$/.test(clean) || /^\$\d+$/.test(clean)) continue;
    const m = parseSan(state, clean);
    if (!m) {
      return { headers, startFen, moves, sans, finalState: state, error: `Illegal or unrecognised move "${tok}" at ply ${moves.length + 1}.` };
    }
    sans.push(moveToSan(state, m));
    moves.push(m);
    state = applyMove(state, m);
  }
  return { headers, startFen, moves, sans, finalState: state, error: null };
}

export function toPgn(headers: Record<string, string>, sans: readonly string[], result = "*"): string {
  const head = Object.entries(headers)
    .map(([k, v]) => `[${k} "${v.replace(/"/g, '\\"')}"]`)
    .join("\n");
  const body: string[] = [];
  for (let i = 0; i < sans.length; i += 2) {
    const moveNo = i / 2 + 1;
    body.push(sans[i + 1] ? `${moveNo}. ${sans[i]} ${sans[i + 1]}` : `${moveNo}. ${sans[i]}`);
  }
  body.push(result);
  return `${head}${head ? "\n\n" : ""}${body.join(" ")}`;
}

export interface ChessPuzzle {
  id: string;
  title: string;
  theme: string;
  fen: string;
  /** Exact SAN sequence solving the puzzle (including opponent replies if multi-move). */
  solutionSan: string[];
  note: string;
}

export const CHESS_PUZZLES: readonly ChessPuzzle[] = [
  {
    id: "back-rank-mate",
    title: "Back-rank checkmate",
    theme: "Checkmate in 1",
    fen: "6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1",
    solutionSan: ["Ra8#"],
    note: "Black's pawns trap the king on the 8th rank.",
  },
  {
    id: "smothered-knight",
    title: "Arabian mate",
    theme: "Checkmate in 1",
    fen: "7k/6R1/5N2/8/8/8/8/7K w - - 0 1",
    solutionSan: ["Rg8#"],
    note: "Knight covers g8 and h7 while the rook delivers mate.",
  },
  {
    id: "fork-knight",
    title: "Royal fork",
    theme: "Tactic (fork)",
    fen: "r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1",
    solutionSan: ["Nc7+"],
    note: "Forks the king on e8 and the rook on a8.",
  },
  {
    id: "lucena-promote",
    title: "Back-rank promotion",
    theme: "Endgame promotion",
    fen: "7k/4P3/6K1/8/8/8/8/8 w - - 0 1",
    solutionSan: ["e8=Q#"],
    note: "Promoting to a queen delivers immediate checkmate.",
  },
];
