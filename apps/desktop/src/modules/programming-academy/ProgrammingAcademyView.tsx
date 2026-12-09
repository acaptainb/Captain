import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFocusTarget } from "../../core/focus";
import { useServices } from "../../core/services";
import { useAppSettings } from "../../core/app-settings";
import type { HintPolicy } from "../../shared/hint-ladder";
import { HintLadderPanel } from "../../shared/HintLadderPanel";
import { HintPolicyBar } from "../../shared/HintPolicyBar";
import { LocalAiNudge } from "../../shared/LocalAiNudge";
import { elapsedMs, pauseTimer, resumeTimer } from "../../shared/timer";
import { CodeforcesFileError, IMPORT_LIMITS, type ImportPlan, parseCodeforcesFileText, planImport, summarizeSkipped } from "./codeforces-import";
import { CP_LEVEL_NAMES, genericHintSource } from "./hint-sources";
import { EMPTY_QUERY, type ProblemQuery, paginate, parseRatingBound, queryProblems } from "./problem-query";
import {
  type AttemptRecord,
  EMPTY_DRAFT,
  type ProblemDraft,
  type ProblemRecord,
  SOURCES,
  findDuplicate,
  finishAttempt,
  problemFromDraft,
  problemStatus,
  startAttempt,
  topicProgress,
} from "./practice";
import { TOPICS, TOPIC_GROUPS, getTopic } from "./taxonomy";

const newId = () => crypto.randomUUID();
const topicLabel = (id: string) => getTopic(id)?.label ?? id;
const sourceLabel = (id: string) => SOURCES.find((s) => s.id === id)?.label ?? id;

function fmtDuration(ms: number): string {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

/** Loads problems + attempts from the store and writes through it. */
function usePracticeData() {
  const { practice } = useServices();
  const [problems, setProblems] = useState<ProblemRecord[] | null>(null);
  const [attempts, setAttempts] = useState<AttemptRecord[]>([]);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [p, a] = await Promise.all([practice.listProblems(), practice.listAttempts()]);
      setProblems(p);
      setAttempts(a);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [practice]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const write = useCallback(
    async (op: () => Promise<void>) => {
      try {
        await op();
        await refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    },
    [refresh],
  );

  return {
    problems,
    attempts,
    error,
    saveProblem: (p: ProblemRecord) => write(() => practice.saveProblem(p)),
    saveProblems: (ps: readonly ProblemRecord[]) => write(() => practice.saveProblems(ps)),
    saveAttempt: (a: AttemptRecord) => write(() => practice.saveAttempt(a)),
  };
}

type Tab = "problems" | "progress";

export function ProgrammingAcademyView() {
  const data = usePracticeData();
  const [tab, setTab] = useState<Tab>("problems");
  // Opened from search: show that problem first.
  const [openId, setOpenId] = useState<string | null>(useFocusTarget("cp-problems"));
  const { hintDefaults } = useAppSettings().settings;
  const [policy, setPolicy] = useState<HintPolicy>(() => hintDefaults);

  if (data.error) return <p className="errors" role="alert">Could not load practice data: {data.error}</p>;
  if (!data.problems) return <p className="muted">Loading…</p>;

  const open = data.problems.find((p) => p.id === openId);
  if (open) {
    return <ProblemDetail problem={open} attempts={data.attempts.filter((a) => a.problemId === open.id)} policy={policy} onBack={() => setOpenId(null)} onSaveAttempt={data.saveAttempt} />;
  }

  return (
    <>
      <div className="tabs" role="tablist">
        {(["problems", "progress"] as const).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? "active" : ""} onClick={() => setTab(t)}>
            {t === "problems" ? "Problems" : "Topic progress"}
          </button>
        ))}
      </div>
      {tab === "problems" ? (
        <>
          <HintPolicyBar policy={policy} onChange={setPolicy} />
          <ProblemList problems={data.problems} attempts={data.attempts} noSpoiler={policy.noSpoiler} onOpen={setOpenId} />
          <AddProblem existing={data.problems} onAdd={data.saveProblem} />
          <CodeforcesImport existing={data.problems} onImport={data.saveProblems} />
        </>
      ) : (
        <ProgressTable problems={data.problems} attempts={data.attempts} />
      )}
    </>
  );
}

function TopicPicker({ selected, onChange, label }: { selected: string[]; onChange: (t: string[]) => void; label: string }) {
  return (
    <div className="topic-picker">
      <select
        aria-label={label}
        value=""
        onChange={(e) => {
          if (e.target.value && !selected.includes(e.target.value)) onChange([...selected, e.target.value]);
        }}
      >
        <option value="">{label}…</option>
        {TOPIC_GROUPS.map((g) => (
          <optgroup key={g} label={g}>
            {TOPICS.filter((t) => t.group === g && !selected.includes(t.id)).map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      {selected.map((t) => (
        <button key={t} className="chip" onClick={() => onChange(selected.filter((x) => x !== t))} aria-label={`Remove ${topicLabel(t)}`}>
          {topicLabel(t)} ×
        </button>
      ))}
    </div>
  );
}

function ProblemList({
  problems,
  attempts,
  noSpoiler,
  onOpen,
}: {
  problems: ProblemRecord[];
  attempts: AttemptRecord[];
  noSpoiler: boolean;
  onOpen: (id: string) => void;
}) {
  const [query, setQuery] = useState<ProblemQuery>(EMPTY_QUERY);
  const [minRating, setMinRating] = useState("");
  const [maxRating, setMaxRating] = useState("");
  const [pageIndex, setPageIndex] = useState(0);
  const effective = useMemo(
    () => ({ ...query, minRating: parseRatingBound(minRating), maxRating: parseRatingBound(maxRating) }),
    [query, minRating, maxRating],
  );
  const matches = useMemo(() => queryProblems(problems, effective), [problems, effective]);
  const page = paginate(matches, pageIndex, PAGE_SIZE);
  // Any change to the filters starts again from the first page.
  useEffect(() => setPageIndex(0), [effective]);
  const shown = page.items;

  return (
    <section className="panel">
      <h2>Problems</h2>
      {problems.length === 0 ? (
        <p className="muted empty-problems">No problems yet. Add one below or import Codeforces metadata: Captain stores metadata and links, not statements.</p>
      ) : (
        <>
          <div className="query-bar">
            <input aria-label="Search problems" placeholder="Search title or ID" value={query.text} onChange={(e) => setQuery((q) => ({ ...q, text: e.target.value }))} />
            <input aria-label="Minimum rating" placeholder="Min rating" inputMode="numeric" value={minRating} onChange={(e) => setMinRating(e.target.value)} />
            <input aria-label="Maximum rating" placeholder="Max rating" inputMode="numeric" value={maxRating} onChange={(e) => setMaxRating(e.target.value)} />
          </div>
          <TopicPicker selected={query.topics} onChange={(topics) => setQuery((q) => ({ ...q, topics }))} label="Filter by topic" />
          <table className="table problem-table">
            <thead>
              <tr>
                <th>Problem</th>
                <th>Source</th>
                <th>Rating</th>
                <th>Topics</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((p) => (
                <tr key={p.id}>
                  <td>
                    <button className="link" onClick={() => onOpen(p.id)}>
                      {p.title}
                    </button>
                  </td>
                  <td>
                    {sourceLabel(p.source)} {p.sourceId ?? ""}
                  </td>
                  <td>{p.sourceRating ?? "—"}</td>
                  <td className="muted">{noSpoiler ? (p.topics.length ? `${p.topics.length} hidden` : "—") : p.topics.map(topicLabel).join(", ") || "—"}</td>
                  <td>
                    <span className={`status ${problemStatus(p.id, attempts)}`}>{problemStatus(p.id, attempts)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {page.total === 0 ? (
            <p className="muted">No problem matches these filters.</p>
          ) : (
            <div className="pager">
              <span className="muted page-info">
                {page.page * PAGE_SIZE + 1}–{page.page * PAGE_SIZE + shown.length} of {page.total}
                {page.total !== problems.length && ` (filtered from ${problems.length})`}
              </span>
              <button disabled={page.page === 0} onClick={() => setPageIndex(page.page - 1)}>
                ← Previous
              </button>
              <span className="muted">
                Page {page.page + 1} of {page.pageCount}
              </span>
              <button disabled={page.page >= page.pageCount - 1} onClick={() => setPageIndex(page.page + 1)}>
                Next →
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

const PAGE_SIZE = 50;

type ImportState =
  | { kind: "idle" }
  | { kind: "reading" }
  | { kind: "error"; message: string }
  | { kind: "preview"; fileName: string; plan: ImportPlan; skipped: ReturnType<typeof summarizeSkipped>; found: number }
  | { kind: "importing" }
  | { kind: "done"; added: number };

/** Imports problem metadata from a problemset.problems response the user saved themselves. */
function CodeforcesImport({ existing, onImport }: { existing: ProblemRecord[]; onImport: (ps: readonly ProblemRecord[]) => Promise<void> }) {
  const [state, setState] = useState<ImportState>({ kind: "idle" });
  const fileRef = useRef<HTMLInputElement>(null);

  const reset = () => {
    setState({ kind: "idle" });
    if (fileRef.current) fileRef.current.value = "";
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > IMPORT_LIMITS.maxFileBytes) {
      return setState({ kind: "error", message: `The file is ${(file.size / 1048576).toFixed(1)} MB; the limit is ${IMPORT_LIMITS.maxFileBytes / 1048576} MB.` });
    }
    setState({ kind: "reading" });
    try {
      const parsed = parseCodeforcesFileText(await file.text(), new Date(), newId);
      setState({ kind: "preview", fileName: file.name, plan: planImport(parsed.problems, existing), skipped: summarizeSkipped(parsed.skipped), found: parsed.problems.length });
    } catch (e) {
      setState({ kind: "error", message: e instanceof CodeforcesFileError ? e.message : "The file could not be read." });
    }
  };

  return (
    <section className="panel cf-import">
      <h2>Import Codeforces problem metadata</h2>
      <p className="muted">
        In your browser, open{" "}
        <a href="https://codeforces.com/api/problemset.problems" target="_blank" rel="noreferrer noopener">
          codeforces.com/api/problemset.problems ↗
        </a>{" "}
        and save the page as a <code>.json</code> file, then choose it here. Captain does not connect to Codeforces itself. The file holds names, tags, ratings and
        solve counts only; statements stay on Codeforces.
      </p>
      <input ref={fileRef} type="file" accept=".json,application/json" aria-label="Codeforces JSON file" onChange={(e) => void onFile(e.target.files?.[0])} />
      {state.kind === "reading" && <p className="muted">Reading file…</p>}
      {state.kind === "importing" && <p className="muted">Importing…</p>}
      {state.kind === "error" && (
        <p className="errors" role="alert">
          {state.message}
        </p>
      )}
      {state.kind === "done" && <p className="ok-line import-done">Imported {state.added} problems.</p>}
      {state.kind === "preview" && (
        <div className="import-preview">
          <p>
            <strong>{state.fileName}</strong>: {state.found} problems found. <span className="import-new">{state.plan.toAdd.length} new</span>,{" "}
            <span className="import-present">{state.plan.alreadyPresent} already in your list</span> (left unchanged).
          </p>
          {state.skipped.length > 0 && (
            <ul className="import-skipped muted">
              {state.skipped.map((s) => (
                <li key={s.reason}>
                  Skipped {s.count}: {s.reason} (e.g. {s.examples.join(", ")})
                </li>
              ))}
            </ul>
          )}
          <div className="actions">
            <button
              className="primary"
              disabled={state.plan.toAdd.length === 0}
              onClick={async () => {
                const added = state.plan.toAdd.length;
                setState({ kind: "importing" });
                await onImport(state.plan.toAdd);
                if (fileRef.current) fileRef.current.value = "";
                setState({ kind: "done", added });
              }}
            >
              Import {state.plan.toAdd.length} problems
            </button>
            <button onClick={reset}>Cancel</button>
          </div>
        </div>
      )}
    </section>
  );
}

function AddProblem({ existing, onAdd }: { existing: ProblemRecord[]; onAdd: (p: ProblemRecord) => Promise<void> }) {
  const [draft, setDraft] = useState<ProblemDraft>(EMPTY_DRAFT);
  const [errors, setErrors] = useState<string[]>([]);
  const set = (k: keyof ProblemDraft) => (e: { target: { value: string } }) => setDraft((d) => ({ ...d, [k]: e.target.value }));

  const submit = async () => {
    const r = problemFromDraft(draft, newId(), new Date());
    if (!r.ok) return setErrors(r.errors);
    const dup = findDuplicate(r.problem, existing);
    if (dup) return setErrors([`Already added as "${dup.title}"`]);
    setErrors([]);
    await onAdd(r.problem);
    setDraft(EMPTY_DRAFT);
  };

  return (
    <section className="panel add-problem">
      <h2>Add a problem</h2>
      <div className="form-grid three">
        <label>
          Source
          <select value={draft.source} onChange={set("source")} name="source">
            {SOURCES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Problem ID
          <input name="sourceId" value={draft.sourceId} onChange={set("sourceId")} placeholder={draft.source === "codeforces" ? "e.g. 1700B" : ""} />
        </label>
        <label>
          Rating (from source)
          <input name="sourceRating" value={draft.sourceRating} onChange={set("sourceRating")} inputMode="numeric" />
        </label>
        <label className="span-3">
          Title
          <input name="title" value={draft.title} onChange={set("title")} />
        </label>
        <label className="span-3">
          Link {draft.source === "codeforces" && <span className="muted">(optional: built from the Codeforces ID)</span>}
          <input name="url" value={draft.url} onChange={set("url")} placeholder="https://…" />
        </label>
        <label className="span-3">
          Editorial link (optional)
          <input name="editorialUrl" value={draft.editorialUrl} onChange={set("editorialUrl")} placeholder="https://…" />
        </label>
        <label className="span-3">
          Source tags, comma-separated (kept exactly as given)
          <input name="sourceTags" value={draft.sourceTags} onChange={set("sourceTags")} />
        </label>
      </div>
      <TopicPicker selected={draft.topics} onChange={(topics) => setDraft((d) => ({ ...d, topics }))} label="Add Captain topic" />
      {errors.length > 0 && (
        <ul className="errors" role="alert">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      <button className="primary" onClick={() => void submit()}>
        Add problem
      </button>
    </section>
  );
}

function ProblemDetail({
  problem,
  attempts,
  policy,
  onBack,
  onSaveAttempt,
}: {
  problem: ProblemRecord;
  attempts: AttemptRecord[];
  policy: HintPolicy;
  onBack: () => void;
  onSaveAttempt: (a: AttemptRecord) => Promise<void>;
}) {
  const active = attempts.find((a) => a.outcome === "in-progress");
  const past = attempts.filter((a) => a.outcome !== "in-progress");
  const [showTopics, setShowTopics] = useState(!policy.noSpoiler);
  const topicsRevealed = showTopics || (active?.ladder.revealed.length ?? 0) >= 3;

  return (
    <div className="problem-detail">
      <button onClick={onBack}>← All problems</button>
      <section className="panel">
        <h2>{problem.title}</h2>
        <p className="muted">
          {sourceLabel(problem.source)} {problem.sourceId ?? ""}
          {problem.sourceRating !== null && ` · rating ${problem.sourceRating} (from source)`}
          {problem.sourceSolvedCount !== null && ` · solved by ${problem.sourceSolvedCount.toLocaleString()} as of ${new Date(problem.addedAt).toLocaleDateString()}`}
        </p>
        <p>
          {problem.url ? (
            <a href={problem.url} target="_blank" rel="noreferrer noopener">
              Open the problem statement ↗
            </a>
          ) : (
            <span className="muted">No link saved.</span>
          )}
        </p>
        <p className="topics-line">
          Topics:{" "}
          {topicsRevealed ? (
            problem.topics.map(topicLabel).join(", ") || "none"
          ) : (
            <button className="link" onClick={() => setShowTopics(true)}>
              Show topics (spoiler)
            </button>
          )}
        </p>
      </section>
      {active ? (
        <ActiveAttempt key={active.id} problem={problem} attempt={active} policy={policy} onSave={onSaveAttempt} />
      ) : (
        <button className="primary" onClick={() => void onSaveAttempt(startAttempt(newId(), problem.id, performance.now(), new Date()))}>
          Start attempt
        </button>
      )}
      {past.length > 0 && (
        <section className="panel">
          <h3>Past attempts</h3>
          <ul className="past-attempts">
            {past.map((a) => (
              <li key={a.id}>
                {new Date(a.startedAt).toLocaleString()}: <span className={`status ${a.outcome}`}>{a.outcome}</span> in {fmtDuration(a.elapsedMs)}, {a.ladder.revealed.length} hint
                {a.ladder.revealed.length === 1 ? "" : "s"}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/**
 * The in-progress attempt is edited locally and written to the store on every
 * meaningful change (timer state, hints, outcome) and when notes/code lose focus.
 */
function ActiveAttempt({ problem, attempt, policy, onSave }: { problem: ProblemRecord; attempt: AttemptRecord; policy: HintPolicy; onSave: (a: AttemptRecord) => Promise<void> }) {
  const [a, setA] = useState(attempt);
  const [now, setNow] = useState(() => performance.now());
  const latest = useRef(a);
  latest.current = a;
  const saveRef = useRef(onSave);
  saveRef.current = onSave;

  // Final save on unmount so unsaved notes/code survive navigation. Saving is an idempotent upsert.
  useEffect(() => () => void saveRef.current(latest.current), []);

  useEffect(() => {
    const id = window.setInterval(() => setNow(performance.now()), 500);
    return () => window.clearInterval(id);
  }, []);

  const commit = (next: AttemptRecord) => {
    setA(next);
    void onSave(next);
  };
  const running = a.timer.runningSince !== null;

  return (
    <section className="panel attempt">
      <div className="attempt-bar">
        <span className="timer" aria-label="Working time">
          {fmtDuration(elapsedMs(a.timer, now))}
        </span>
        {running ? (
          <button onClick={() => commit({ ...a, timer: pauseTimer(a.timer, performance.now()) })}>Pause</button>
        ) : (
          <button onClick={() => commit({ ...a, timer: resumeTimer(a.timer, performance.now()) })}>Resume</button>
        )}
        <span className="spacer" />
        <button className="primary" onClick={() => commit(finishAttempt(a, "solved", performance.now(), new Date()))}>
          Mark solved
        </button>
        <button onClick={() => commit(finishAttempt(a, "gave-up", performance.now(), new Date()))}>Give up</button>
      </div>

      <label className="block">
        Notes
        <textarea name="notes" rows={4} value={a.notes} onChange={(e) => setA({ ...a, notes: e.target.value })} onBlur={() => void onSave(a)} />
      </label>
      <label className="block">
        Code <span className="muted">(saved with the attempt; Captain does not run code until a sandboxed runner exists)</span>
        <textarea name="code" className="code" rows={8} spellCheck={false} value={a.code} onChange={(e) => setA({ ...a, code: e.target.value })} onBlur={() => void onSave(a)} />
      </label>

      <HintLadderPanel
        ladder={a.ladder}
        policy={policy}
        levelNames={CP_LEVEL_NAMES}
        nowMono={now}
        getContent={(level) => genericHintSource.hintFor(problem, level)}
        onChange={(ladder) => commit({ ...a, ladder })}
      />
      <LocalAiNudge
        capability="programming_hinting"
        noSpoiler={policy.noSpoiler}
        buildMessages={() => [
          {
            role: "system",
            content:
              "You are a Socratic competitive programming coach running offline. Give one brief exploratory nudge or sanity-check question (under 80 words). NEVER write full solution code or give away the complete algorithm." +
              (policy.noSpoiler ? " CRITICAL: Do NOT name specific problem topic tags, named algorithms, or data structures." : ""),
          },
          {
            role: "user",
            content: `Problem: ${problem.title} (${sourceLabel(problem.source)} ${problem.sourceId ?? ""})\nMy notes:\n${a.notes.slice(0, 1200) || "(none)"}\nMy draft code snippet:\n${a.code.slice(0, 1200) || "(none)"}\nHints already revealed: ${a.ladder.revealed.length}/4`,
          },
        ]}
      />
    </section>
  );
}

function ProgressTable({ problems, attempts }: { problems: ProblemRecord[]; attempts: AttemptRecord[] }) {
  const rows = topicProgress(problems, attempts);
  return (
    <section className="panel">
      <h2>Topic progress</h2>
      {rows.length === 0 ? (
        <p className="muted">Finish an attempt (solved or gave up) on a problem with topics to see progress here.</p>
      ) : (
        <table className="table progress-table">
          <thead>
            <tr>
              <th>Topic</th>
              <th>Problems tried</th>
              <th>Solved</th>
              <th>Hints per attempt</th>
              <th>Median solve time</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.topic}>
                <td>{topicLabel(r.topic)}</td>
                <td>{r.problemsAttempted}</td>
                <td>{r.problemsSolved}</td>
                <td>{r.meanHints === null ? "—" : r.meanHints.toFixed(1)}</td>
                <td>{r.medianSolveMs === null ? "—" : fmtDuration(r.medianSolveMs)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
