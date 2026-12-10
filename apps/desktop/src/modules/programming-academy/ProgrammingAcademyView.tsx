import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFocusTarget } from "../../core/focus";
import { isTauri } from "../../core/records";
import { useServices } from "../../core/services";
import { useAppSettings } from "../../core/app-settings";
import type { HintPolicy } from "../../shared/hint-ladder";
import { HintLadderPanel } from "../../shared/HintLadderPanel";
import { HintPolicyBar } from "../../shared/HintPolicyBar";
import { LocalAiNudge } from "../../shared/LocalAiNudge";
import { MathText } from "../../shared/MathText";
import { elapsedMs, pauseTimer, resumeTimer } from "../../shared/timer";
import { CodeforcesFileError, IMPORT_LIMITS, type ImportPlan, parseCodeforcesFileText, planImport, summarizeSkipped } from "./codeforces-import";
import { CP_LEVEL_NAMES, genericHintSource } from "./hint-sources";
import { OPEN_R1_COUNT, loadOpenR1Pack, normalizeCfMath } from "./open-r1";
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
import { buildSampleTests, type CpRunSummary, type CpRuntimeInfo, detectCpRuntimes, runCpTests } from "./runner";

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
  const [loadingPack, setLoadingPack] = useState(false);
  const [packNotice, setPackNotice] = useState<string | null>(null);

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
          <ProblemList
            problems={data.problems}
            attempts={data.attempts}
            noSpoiler={policy.noSpoiler}
            onOpen={setOpenId}
            loadingPack={loadingPack}
            onLoadOpenR1={async () => {
              setLoadingPack(true);
              setPackNotice(null);
              try {
                const pack = await loadOpenR1Pack(new Date(), newId);
                const plan = planImport(pack, data.problems ?? []);
                if (plan.toAdd.length > 0) await data.saveProblems(plan.toAdd);
                setPackNotice(`Loaded Open-R1 Codeforces offline pack: ${plan.toAdd.length} added, ${plan.alreadyPresent} already saved.`);
              } finally {
                setLoadingPack(false);
              }
            }}
          />
          {packNotice && <p className="ok-line" role="status">{packNotice}</p>}
          <AddProblem existing={data.problems} onAdd={data.saveProblem} />
          <CodeforcesImport existing={data.problems} onImport={data.saveProblems} loadingPack={loadingPack} onLoadOpenR1={async () => {
              setLoadingPack(true);
              setPackNotice(null);
              try {
                const pack = await loadOpenR1Pack(new Date(), newId);
                const plan = planImport(pack, data.problems ?? []);
                if (plan.toAdd.length > 0) await data.saveProblems(plan.toAdd);
                setPackNotice(`Loaded Open-R1 Codeforces offline pack: ${plan.toAdd.length} added, ${plan.alreadyPresent} already saved.`);
              } finally {
                setLoadingPack(false);
              }
          }} />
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
  onLoadOpenR1,
  loadingPack,
}: {
  problems: ProblemRecord[];
  attempts: AttemptRecord[];
  noSpoiler: boolean;
  onOpen: (id: string) => void;
  onLoadOpenR1: () => Promise<void>;
  loadingPack: boolean;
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
        <div className="empty-problems">
          <p className="muted">No problems yet. Load the curated offline Open-R1 Codeforces pack (statements, samples, and editorials included), add one below, or import Codeforces JSON.</p>
          <button type="button" className="primary" disabled={loadingPack} onClick={() => void onLoadOpenR1()}>
            {loadingPack ? "Loading offline pack…" : `Load Open-R1 Codeforces pack (${OPEN_R1_COUNT} problems)`}
          </button>
        </div>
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
function CodeforcesImport({
  existing,
  onImport,
  loadingPack,
  onLoadOpenR1,
}: {
  existing: ProblemRecord[];
  onImport: (ps: readonly ProblemRecord[]) => Promise<void>;
  loadingPack: boolean;
  onLoadOpenR1: () => Promise<void>;
}) {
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
      <h2>Import Codeforces problems</h2>
      <div className="actions" style={{ marginBottom: "0.75rem" }}>
        <button type="button" disabled={loadingPack} onClick={() => void onLoadOpenR1()}>
          {loadingPack ? "Loading offline pack…" : `Load Open-R1 Codeforces offline pack (${OPEN_R1_COUNT} problems, CC-BY-4.0)`}
        </button>
      </div>
      <p className="muted">
        Or choose a local JSON/JSONL file: either a Codeforces API response from{" "}
        <a href="https://codeforces.com/api/problemset.problems" target="_blank" rel="noreferrer noopener">
          codeforces.com/api/problemset.problems ↗
        </a>{" "}
        (metadata & links) or an <code>open-r1/codeforces</code> JSON/JSONL export (includes statements, samples, and editorials).
      </p>
      <input ref={fileRef} type="file" accept=".json,.jsonl,application/json" aria-label="Codeforces JSON file" onChange={(e) => void onFile(e.target.files?.[0])} />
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
          {problem.timeLimitSeconds != null && ` · ${problem.timeLimitSeconds}s`}
          {problem.memoryLimitMb != null && ` · ${problem.memoryLimitMb} MB`}
          {problem.sourceSolvedCount !== null && ` · solved by ${problem.sourceSolvedCount.toLocaleString()} as of ${new Date(problem.addedAt).toLocaleDateString()}`}
          {problem.license && ` · ${problem.license}`}
        </p>
        <p>
          {problem.url ? (
            <a href={problem.url} target="_blank" rel="noreferrer noopener">
              Open on {sourceLabel(problem.source)} ↗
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
        {problem.statement && (
          <div className="cp-statement">
            <h3>Statement</h3>
            <MathText text={normalizeCfMath(problem.statement)} />
            {problem.inputFormat && (
              <>
                <h4>Input</h4>
                <MathText text={normalizeCfMath(problem.inputFormat)} />
              </>
            )}
            {problem.outputFormat && (
              <>
                <h4>Output</h4>
                <MathText text={normalizeCfMath(problem.outputFormat)} />
              </>
            )}
            {problem.interactionFormat && (
              <>
                <h4>Interaction</h4>
                <MathText text={normalizeCfMath(problem.interactionFormat)} />
              </>
            )}
            {problem.examples && problem.examples.length > 0 && (
              <div className="cp-examples">
                <h4>Examples</h4>
                {problem.examples.map((ex, i) => (
                  <div key={i} className="cp-example-grid">
                    <div>
                      <span className="muted">Input {i + 1}</span>
                      <pre className="cp-sample-pre">{ex.input}</pre>
                    </div>
                    <div>
                      <span className="muted">Output {i + 1}</span>
                      <pre className="cp-sample-pre">{ex.output}</pre>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {problem.note && (
              <>
                <h4>Note</h4>
                <MathText text={normalizeCfMath(problem.note)} />
              </>
            )}
          </div>
        )}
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
        Code <span className="muted">(saved with the attempt; opt-in local test runner below)</span>
        <textarea name="code" className="code" rows={8} spellCheck={false} value={a.code} onChange={(e) => setA({ ...a, code: e.target.value })} onBlur={() => void onSave(a)} />
      </label>

      <CpRunnerPanel problem={problem} code={a.code} />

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
            content: `Problem: ${problem.title} (${sourceLabel(problem.source)} ${problem.sourceId ?? ""})\n${problem.statement ? `Statement:\n${problem.statement.slice(0, 1800)}\n` : ""}My notes:\n${a.notes.slice(0, 1000) || "(none)"}\nMy draft code snippet:\n${a.code.slice(0, 1000) || "(none)"}\nHints already revealed: ${a.ladder.revealed.length}/4`,
          },
        ]}
      />
    </section>
  );
}

function CpRunnerPanel({ problem, code }: { problem: ProblemRecord; code: string }) {
  const desktop = isTauri();
  const [runtimes, setRuntimes] = useState<CpRuntimeInfo[]>([]);
  const [language, setLanguage] = useState("python");
  const [acknowledged, setAcknowledged] = useState(false);
  const [customInput, setCustomInput] = useState("");
  const [customExpected, setCustomExpected] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<CpRunSummary | null>(null);

  useEffect(() => {
    if (!desktop) return;
    void detectCpRuntimes().then((list) => {
      setRuntimes(list);
      const firstAvail = list.find((r) => r.available);
      if (firstAvail) setLanguage(firstAvail.id);
    }, () => undefined);
  }, [desktop]);

  const samples = useMemo(() => buildSampleTests(problem.examples), [problem.examples]);

  const execute = async (tests: { input: string; expected: string }[]) => {
    if (!acknowledged || busy || tests.length === 0) return;
    setBusy(true);
    setError(null);
    setSummary(null);
    try {
      const limitMs = Math.min(10_000, Math.max(2_000, Math.round((problem.timeLimitSeconds ?? 2) * 1500)));
      const res = await runCpTests(language, code, tests, limitMs);
      setSummary(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <details className="cp-runner">
      <summary>Local test runner (opt-in)</summary>
      {!desktop ? (
        <p className="muted">Local code execution requires the Captain desktop app.</p>
      ) : (
        <div className="cp-runner-body">
          <p className="muted">
            Executes in a fresh throwaway temp folder with scrubbed Captain environment variables, a 64 KiB output cap, and a strict wall-clock kill timeout.
          </p>
          <label className="check">
            <input type="checkbox" checked={acknowledged} onChange={(e) => setAcknowledged(e.target.checked)} />
            I understand local code runs as a child process on this PC without full container isolation (run only code you wrote or trust).
          </label>
          <div className="actions">
            <label>
              Runtime{" "}
              <select value={language} onChange={(e) => setLanguage(e.target.value)} disabled={busy}>
                {(runtimes.length > 0
                  ? runtimes
                  : [
                      { id: "python", label: "Python 3", available: false, executable: "python", version: null },
                      { id: "node", label: "Node.js", available: false, executable: "node", version: null },
                    ]
                ).map((rt) => (
                  <option key={rt.id} value={rt.id} disabled={!rt.available}>
                    {rt.label} {rt.available ? `(${rt.version ?? "ready"})` : "(not installed)"}
                  </option>
                ))}
              </select>
            </label>
            {samples.length > 0 && (
              <button type="button" className="primary" disabled={!acknowledged || busy || !code.trim()} onClick={() => void execute(samples)}>
                {busy ? "Running…" : `Run sample tests (${samples.length})`}
              </button>
            )}
            <button
              type="button"
              disabled={!acknowledged || busy || !code.trim()}
              onClick={() => void execute([{ input: customInput, expected: customExpected }])}
            >
              {busy ? "Running…" : "Run custom input"}
            </button>
          </div>
          <div className="cp-example-grid">
            <label className="block">
              Custom stdin
              <textarea rows={3} spellCheck={false} value={customInput} onChange={(e) => setCustomInput(e.target.value)} placeholder="Sample input…" />
            </label>
            <label className="block">
              Expected stdout <span className="muted">(optional)</span>
              <textarea rows={3} spellCheck={false} value={customExpected} onChange={(e) => setCustomExpected(e.target.value)} placeholder="Leave blank for stdout-only run" />
            </label>
          </div>
          {error && (
            <p className="errors" role="alert">
              {error}
            </p>
          )}
          {summary && !summary.compileOk && (
            <div className="errors" role="alert">
              <strong>Compilation failed ({summary.language}):</strong>
              <pre className="cp-sample-pre">{summary.compileError}</pre>
            </div>
          )}
          {summary && summary.compileOk && (
            <div className="cp-verdicts" aria-live="polite">
              <p className={summary.passedCount === summary.totalCount ? "ok-line" : "notice"}>
                {summary.passedCount} / {summary.totalCount} test case(s) passed ({summary.language})
              </p>
              {summary.verdicts.map((v) => (
                <div key={v.index} className={`cp-verdict ${v.passed ? "pass" : "fail"}`}>
                  <strong>
                    Test {v.index}: {v.timedOut ? "Timed out" : v.passed ? "Passed" : v.exitCode !== 0 ? `Runtime error (${v.exitCode})` : "Wrong answer"}
                  </strong>{" "}
                  <span className="muted">({v.runtimeMs} ms)</span>
                  <div className="cp-example-grid">
                    <div>
                      <span className="muted">Actual stdout</span>
                      <pre className="cp-sample-pre">{v.actual || "(empty)"}</pre>
                    </div>
                    {v.expected !== "" && (
                      <div>
                        <span className="muted">Expected stdout</span>
                        <pre className="cp-sample-pre">{v.expected}</pre>
                      </div>
                    )}
                  </div>
                  {v.stderr && <pre className="cp-sample-pre errors">{v.stderr}</pre>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </details>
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
