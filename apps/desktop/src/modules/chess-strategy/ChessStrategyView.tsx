import { useCallback, useEffect, useMemo, useState } from "react";
import { useFocusTarget } from "../../core/focus";
import { useServices } from "../../core/services";
import {
  applyMove,
  CHESS_PUZZLES,
  type ChessMove,
  type ChessPuzzle,
  type ChessState,
  gameStatus,
  INITIAL_FEN,
  legalMoves,
  makeSq,
  moveToSan,
  parseFen,
  parsePgn,
  parseSan,
  sqName,
  toFen,
  toPgn,
} from "./chess";
import type { SavedChessGame } from "./chess-store";

const newId = () => crypto.randomUUID();
const GLYPHS: Record<string, string> = {
  wp: "♙",
  wn: "♘",
  wb: "♗",
  wr: "♖",
  wq: "♕",
  wk: "♔",
  bp: "♟",
  bn: "♞",
  bb: "♝",
  br: "♜",
  bq: "♛",
  bk: "♚",
};

interface HistoryEntry {
  state: ChessState;
  san: string | null;
}

export function ChessStrategyView() {
  const { chess } = useServices();
  const focusId = useFocusTarget("chess-games");
  const [tab, setTab] = useState<"board" | "puzzles">("board");
  const [history, setHistory] = useState<HistoryEntry[]>(() => [{ state: parseFen(INITIAL_FEN)!, san: null }]);
  const [ply, setPly] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [selectedSq, setSelectedSq] = useState<number | null>(null);
  const [pgnInput, setPgnInput] = useState("");
  const [fenInput, setFenInput] = useState(INITIAL_FEN);
  const [error, setError] = useState<string | null>(null);
  const [gameTitle, setGameTitle] = useState("");
  const [gameNotes, setGameNotes] = useState("");
  const [games, setGames] = useState<SavedChessGame[]>([]);
  const [activePuzzle, setActivePuzzle] = useState<ChessPuzzle>(CHESS_PUZZLES[0]!);
  const [puzzleState, setPuzzleState] = useState<ChessState>(() => parseFen(CHESS_PUZZLES[0]!.fen)!);
  const [puzzleStep, setPuzzleStep] = useState(0);
  const [puzzleMsg, setPuzzleMsg] = useState<string | null>(null);

  const refreshGames = useCallback(async () => setGames(await chess.listGames()), [chess]);
  useEffect(() => {
    void refreshGames();
  }, [refreshGames]);

  useEffect(() => {
    if (!focusId || games.length === 0) return;
    const found = games.find((g) => g.id === focusId);
    if (found) loadSavedGame(found);
  }, [focusId, games]);

  const current = history[ply]!.state;
  const moves = useMemo(() => legalMoves(current), [current]);
  const status = useMemo(() => gameStatus(current), [current]);

  const boardMove = (m: ChessMove) => {
    const san = moveToSan(current, m, moves);
    const next = applyMove(current, m);
    const trimmed = history.slice(0, ply + 1);
    setHistory([...trimmed, { state: next, san }]);
    setPly(trimmed.length);
    setSelectedSq(null);
    setFenInput(toFen(next));
    setError(null);
  };

  const clickBoardSquare = (sq: number) => {
    if (tab === "board") {
      if (selectedSq !== null) {
        const match = moves.filter((m) => m.from === selectedSq && m.to === sq);
        if (match.length > 0) {
          // Prefer queen promotion directly on board click; SAN input supports underpromotions.
          const chosen = match.find((m) => m.promotion === "q") ?? match[0]!;
          boardMove(chosen);
          return;
        }
      }
      const p = current.board[sq];
      setSelectedSq(p && p.color === current.turn ? sq : null);
    } else {
      const pMoves = legalMoves(puzzleState);
      if (selectedSq !== null) {
        const match = pMoves.filter((m) => m.from === selectedSq && m.to === sq);
        if (match.length > 0) {
          const expectedSan = activePuzzle.solutionSan[puzzleStep];
          const expected = expectedSan ? parseSan(puzzleState, expectedSan) : null;
          const chosen = match.find((m) => expected && m.promotion === expected.promotion) ?? match.find((m) => m.promotion === "q") ?? match[0]!;
          const san = moveToSan(puzzleState, chosen, pMoves);
          if (expected && chosen.from === expected.from && chosen.to === expected.to && chosen.promotion === expected.promotion) {
            const next = applyMove(puzzleState, chosen);
            setPuzzleState(next);
            const nextStep = puzzleStep + 1;
            setPuzzleStep(nextStep);
            setPuzzleMsg(nextStep >= activePuzzle.solutionSan.length ? `Solved (${san})! ${activePuzzle.note}` : `Good move: ${san}`);
          } else {
            setPuzzleMsg(`${san} is legal, but not the puzzle solution. Try again.`);
          }
          setSelectedSq(null);
          return;
        }
      }
      const p = puzzleState.board[sq];
      setSelectedSq(p && p.color === puzzleState.turn ? sq : null);
    }
  };

  const loadFen = () => {
    const parsed = parseFen(fenInput);
    if (!parsed) {
      setError("Invalid FEN string.");
      return;
    }
    setError(null);
    setHistory([{ state: parsed, san: null }]);
    setPly(0);
    setSelectedSq(null);
  };

  const importPgn = () => {
    const parsed = parsePgn(pgnInput);
    if (parsed.error) {
      setError(parsed.error);
      return;
    }
    setError(null);
    let st = parseFen(parsed.startFen)!;
    const entries: HistoryEntry[] = [{ state: st, san: null }];
    for (let i = 0; i < parsed.moves.length; i++) {
      st = applyMove(st, parsed.moves[i]!);
      entries.push({ state: st, san: parsed.sans[i]! });
    }
    setHistory(entries);
    setPly(entries.length - 1);
    setFenInput(toFen(st));
    setSelectedSq(null);
    if (parsed.headers.Event && !gameTitle) setGameTitle(parsed.headers.Event);
  };

  const sans = history.slice(1).map((h) => h.san!);
  const saveCurrentGame = async () => {
    const title = gameTitle.trim() || `Chess study ${games.length + 1}`;
    const pgn = toPgn(
      { Event: title, ...(history[0]!.state && toFen(history[0]!.state) !== INITIAL_FEN ? { FEN: toFen(history[0]!.state) } : {}) },
      sans,
      status === "checkmate" ? (current.turn === "b" ? "1-0" : "0-1") : "*",
    );
    await chess.saveGame({ id: newId(), title, pgn, notes: gameNotes.trim(), updatedAt: new Date().toISOString() });
    setGameTitle("");
    setGameNotes("");
    await refreshGames();
  };

  const loadSavedGame = (g: SavedChessGame) => {
    setTab("board");
    setPgnInput(g.pgn);
    setGameTitle(g.title);
    setGameNotes(g.notes);
    const parsed = parsePgn(g.pgn);
    if (!parsed.error) {
      let st = parseFen(parsed.startFen)!;
      const entries: HistoryEntry[] = [{ state: st, san: null }];
      for (let i = 0; i < parsed.moves.length; i++) {
        st = applyMove(st, parsed.moves[i]!);
        entries.push({ state: st, san: parsed.sans[i]! });
      }
      setHistory(entries);
      setPly(entries.length - 1);
      setFenInput(toFen(st));
    }
  };

  const activeState = tab === "board" ? current : puzzleState;
  const activeMoves = tab === "board" ? moves : legalMoves(puzzleState);
  const targets = new Set(selectedSq === null ? [] : activeMoves.filter((m) => m.from === selectedSq).map((m) => m.to));
  const ranks = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const files = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];

  return (
    <div className="chess-center">
      <div className="tabs" role="tablist" aria-label="Chess mode">
        <button type="button" role="tab" aria-selected={tab === "board"} className={tab === "board" ? "primary" : undefined} onClick={() => { setTab("board"); setSelectedSq(null); }}>
          Board & PGN
        </button>
        <button type="button" role="tab" aria-selected={tab === "puzzles"} className={tab === "puzzles" ? "primary" : undefined} onClick={() => { setTab("puzzles"); setSelectedSq(null); }}>
          Tactics & Endgames
        </button>
      </div>

      <div className="chess-layout">
        <section className="panel">
          <div className="measure-bar">
            <strong>{activeState.turn === "w" ? "White to move" : "Black to move"}</strong>
            {tab === "board" && <span className="muted">Status: {status}</span>}
            <button type="button" onClick={() => setFlipped((f) => !f)}>
              Flip board
            </button>
          </div>
          <div className="chess-board" role="grid" aria-label="Chessboard">
            {ranks.map((r) =>
              files.map((f) => {
                const sq = makeSq(r, f);
                const piece = activeState.board[sq];
                const dark = (r + f) % 2 === 1;
                const isSel = selectedSq === sq;
                const isTarget = targets.has(sq);
                return (
                  <button
                    key={sq}
                    type="button"
                    aria-label={`${sqName(sq)}${piece ? ` ${piece.color}${piece.kind}` : ""}`}
                    className={`chess-sq ${dark ? "dark" : "light"}${isSel ? " selected" : ""}${isTarget ? " target" : ""}`}
                    onClick={() => clickBoardSquare(sq)}
                  >
                    {piece ? GLYPHS[`${piece.color}${piece.kind}`] : isTarget ? "·" : ""}
                  </button>
                );
              }),
            )}
          </div>
          {tab === "board" && (
            <div className="measure-bar" style={{ marginTop: "0.75rem" }}>
              <button type="button" onClick={() => setPly(0)} disabled={ply === 0}>
                |&lt;
              </button>
              <button type="button" onClick={() => setPly((p) => Math.max(0, p - 1))} disabled={ply === 0}>
                &lt; Prev
              </button>
              <button type="button" onClick={() => setPly((p) => Math.min(history.length - 1, p + 1))} disabled={ply === history.length - 1}>
                Next &gt;
              </button>
              <button
                type="button"
                onClick={() => {
                  setHistory([{ state: parseFen(INITIAL_FEN)!, san: null }]);
                  setPly(0);
                  setFenInput(INITIAL_FEN);
                  setSelectedSq(null);
                  setError(null);
                }}
              >
                Reset
              </button>
            </div>
          )}
        </section>

        <section className="panel">
          {tab === "board" ? (
            <>
              <h2>Moves & PGN</h2>
              <p className="chess-moves">{sans.length === 0 ? "No moves yet. Click pieces on the board." : toPgn({}, sans)}</p>
              <label>
                FEN
                <div className="measure-bar">
                  <input aria-label="FEN" value={fenInput} onChange={(e) => setFenInput(e.target.value)} style={{ flex: 1 }} />
                  <button type="button" onClick={loadFen}>
                    Load FEN
                  </button>
                </div>
              </label>
              <label style={{ display: "block", marginTop: "0.75rem" }}>
                PGN import
                <textarea aria-label="PGN" rows={4} style={{ width: "100%" }} value={pgnInput} onChange={(e) => setPgnInput(e.target.value)} />
              </label>
              <div className="actions" style={{ marginTop: "0.5rem" }}>
                <button type="button" onClick={importPgn}>
                  Import PGN
                </button>
                <button type="button" onClick={() => setPgnInput(toPgn({ Event: gameTitle || "Captain study" }, sans))}>
                  Export current PGN
                </button>
              </div>
              {error && (
                <p className="errors" role="alert">
                  {error}
                </p>
              )}
              <hr style={{ borderColor: "var(--border)", margin: "1rem 0" }} />
              <h3>Save study</h3>
              <div className="vault-form">
                <label>
                  Title
                  <input aria-label="Study title" value={gameTitle} onChange={(e) => setGameTitle(e.target.value)} />
                </label>
                <label>
                  Notes
                  <textarea aria-label="Study notes" rows={2} value={gameNotes} onChange={(e) => setGameNotes(e.target.value)} />
                </label>
                <div className="actions">
                  <button type="button" className="primary" onClick={() => void saveCurrentGame()}>
                    Save game
                  </button>
                </div>
              </div>
              {games.length > 0 && (
                <ul className="experiment-list" style={{ marginTop: "0.75rem" }}>
                  {games.map((g) => (
                    <li key={g.id} className="measure-bar">
                      <button type="button" className="link" onClick={() => loadSavedGame(g)}>
                        {g.title}
                      </button>
                      <button type="button" className="link muted" onClick={() => void chess.deleteGame(g.id).then(refreshGames)}>
                        Delete
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <>
              <h2>Tactics & Endgames</h2>
              <ul className="experiment-list">
                {CHESS_PUZZLES.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      className={activePuzzle.id === p.id ? "primary" : "link"}
                      onClick={() => {
                        setActivePuzzle(p);
                        setPuzzleState(parseFen(p.fen)!);
                        setPuzzleStep(0);
                        setPuzzleMsg(null);
                        setSelectedSq(null);
                      }}
                    >
                      {p.title} ({p.theme})
                    </button>
                  </li>
                ))}
              </ul>
              <p className="muted">
                <strong>{activePuzzle.title}</strong> — {activePuzzle.theme}
              </p>
              {puzzleMsg && (
                <p className="notice" role="status">
                  {puzzleMsg}
                </p>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
