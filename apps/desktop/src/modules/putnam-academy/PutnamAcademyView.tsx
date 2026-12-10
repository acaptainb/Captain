import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFocusTarget } from "../../core/focus";
import { useServices } from "../../core/services";
import { useAppSettings } from "../../core/app-settings";
import type { HintPolicy } from "../../shared/hint-ladder";
import { HintLadderPanel } from "../../shared/HintLadderPanel";
import { HintPolicyBar } from "../../shared/HintPolicyBar";
import { LocalAiNudge } from "../../shared/LocalAiNudge";
import { MathText } from "../../shared/MathText";
import { elapsedMs, pauseTimer, resumeTimer } from "../../shared/timer";
import { PROOF_CHECKLIST, proofChecks } from "./proof-check";
import {
  EMPTY_PUTNAM_DRAFT,
  OFFICIAL_ARCHIVE_URL,
  PUTNAM_TOPICS,
  type ProofStatus,
  type ProofWorkspace,
  type PutnamDraft,
  type PutnamProblem,
  editWorkspace,
  emptyWorkspace,
  findDuplicatePutnam,
  problemLabel,
  putnamFromDraft,
  putnamTopic,
  restoreVersion,
  saveVersion,
  sortProblems,
  statusCounts,
  toggleChecked,
} from "./putnam";
import { PUTNAM_LEVEL_NAMES, putnamHint } from "./putnam-hints";

const newId = () => crypto.randomUUID();
const topicLabel = (id: string) => putnamTopic(id)?.label ?? id;
const STATUS_LABEL: Record<ProofStatus, string> = {
  "not-started": "not started",
  working: "working",
  proved: "proved (self-assessed)",
  stuck: "stuck",
};

function fmtDuration(ms: number): string {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}` : `${m}:${String(s % 60).padStart(2, "0")}`;
}

export function PutnamAcademyView() {
  const focusId = useFocusTarget("putnam-problems");
  const { putnam } = useServices();
  const [open, setOpen] = useState<PutnamProblem | null>(null);
  const { hintDefaults } = useAppSettings().settings;
  const [policy, setPolicy] = useState<HintPolicy>(() => hintDefaults);
  useEffect(() => {
    if (!focusId) return;
    let cancelled = false;
    void putnam.listProblems().then((list) => {
      if (cancelled) return;
      const found = list.find((p) => p.id === focusId);
      if (found) setOpen(found);
    });
    return () => {
      cancelled = true;
    };
  }, [focusId, putnam]);
  if (open) return <ProblemWorkspaceView problem={open} policy={policy} onBack={() => setOpen(null)} />;
  return (
    <>
      <HintPolicyBar policy={policy} onChange={setPolicy} />
      <ProblemList noSpoiler={policy.noSpoiler} onOpen={setOpen} />
    </>
  );
}

function ProblemList({ noSpoiler, onOpen }: { noSpoiler: boolean; onOpen: (p: PutnamProblem) => void }) {
  const { putnam } = useServices();
  const [problems, setProblems] = useState<PutnamProblem[] | null>(null);
  const [workspaces, setWorkspaces] = useState<ProofWorkspace[]>([]);
  const [topic, setTopic] = useState("");
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [p, w] = await Promise.all([putnam.listProblems(), putnam.listWorkspaces()]);
      setProblems(sortProblems(p));
      setWorkspaces(w);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [putnam]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  if (error) return <p className="errors" role="alert">Could not load Putnam data: {error}</p>;
  if (!problems) return <p className="muted">Loading…</p>;

  const statusOf = (id: string): ProofStatus => workspaces.find((w) => w.problemId === id)?.status ?? "not-started";
  const shown = topic ? problems.filter((p) => p.topics.includes(topic)) : problems;
  const counts = statusCounts(problems, workspaces);

  return (
    <>
      <section className="panel">
        <h2>Problems</h2>
        {problems.length === 0 ? (
          <p className="muted empty-putnam">
            No problems yet. Add one below. Captain ships no Putnam texts; link to the{" "}
            <a href={OFFICIAL_ARCHIVE_URL} target="_blank" rel="noreferrer noopener">
              official MAA archive ↗
            </a>{" "}
            and paste a statement only for your own study.
          </p>
        ) : (
          <>
            <p className="muted putnam-counts">
              {counts.proved} proved · {counts.working} working · {counts.stuck} stuck · {counts["not-started"]} not started
            </p>
            <label>
              Topic{" "}
              <select aria-label="Filter by topic" value={topic} onChange={(e) => setTopic(e.target.value)}>
                <option value="">all</option>
                {PUTNAM_TOPICS.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            <table className="table putnam-table">
              <thead>
                <tr>
                  <th>Problem</th>
                  <th>Topics</th>
                  <th>Your difficulty</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <button className="link" onClick={() => onOpen(p)}>
                        {problemLabel(p)}
                      </button>
                    </td>
                    <td className="muted">{noSpoiler ? (p.topics.length ? `${p.topics.length} hidden` : "—") : p.topics.map(topicLabel).join(", ") || "—"}</td>
                    <td>{p.userDifficulty ?? "—"}</td>
                    <td>
                      <span className={`status ${statusOf(p.id)}`}>{STATUS_LABEL[statusOf(p.id)]}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {shown.length === 0 && <p className="muted">No problem has this topic.</p>}
          </>
        )}
      </section>
      <AddPutnamProblem
        existing={problems}
        onAdd={async (p) => {
          await putnam.saveProblem(p);
          await refresh();
        }}
      />
    </>
  );
}

function AddPutnamProblem({ existing, onAdd }: { existing: PutnamProblem[]; onAdd: (p: PutnamProblem) => Promise<void> }) {
  const [draft, setDraft] = useState<PutnamDraft>(EMPTY_PUTNAM_DRAFT);
  const [errors, setErrors] = useState<string[]>([]);
  const set = (k: keyof PutnamDraft) => (e: { target: { value: string } }) => setDraft((d) => ({ ...d, [k]: e.target.value }));

  const submit = async () => {
    const r = putnamFromDraft(draft, newId(), new Date());
    if (!r.ok) return setErrors(r.errors);
    const dup = findDuplicatePutnam(r.problem, existing);
    if (dup) return setErrors([`${problemLabel(dup)} is already added`]);
    setErrors([]);
    await onAdd(r.problem);
    setDraft(EMPTY_PUTNAM_DRAFT);
  };

  return (
    <section className="panel add-putnam">
      <h2>Add a problem</h2>
      <div className="form-grid three">
        <label>
          Year
          <input name="year" value={draft.year} onChange={set("year")} inputMode="numeric" placeholder="e.g. 2019" />
        </label>
        <label>
          Problem
          <input name="label" value={draft.label} onChange={set("label")} placeholder="A1–A6 or B1–B6" />
        </label>
        <label>
          Your difficulty estimate (1–5)
          <input name="userDifficulty" value={draft.userDifficulty} onChange={set("userDifficulty")} inputMode="numeric" />
        </label>
        <label className="span-3">
          Official source link
          <input name="officialUrl" value={draft.officialUrl} onChange={set("officialUrl")} placeholder={OFFICIAL_ARCHIVE_URL} />
        </label>
        <label className="span-3">
          Solution link (optional; the last hint level points here)
          <input name="solutionUrl" value={draft.solutionUrl} onChange={set("solutionUrl")} placeholder="https://…" />
        </label>
        <label className="span-3">
          Statement (optional, for your private study; LaTeX with $…$ is rendered)
          <textarea name="statement" rows={3} value={draft.statement} onChange={set("statement")} />
        </label>
      </div>
      <div className="topic-picker">
        <select
          aria-label="Add topic"
          value=""
          onChange={(e) => e.target.value && !draft.topics.includes(e.target.value) && setDraft((d) => ({ ...d, topics: [...d.topics, e.target.value] }))}
        >
          <option value="">Add topic…</option>
          {PUTNAM_TOPICS.filter((t) => !draft.topics.includes(t.id)).map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>
        {draft.topics.map((t) => (
          <button key={t} className="chip" onClick={() => setDraft((d) => ({ ...d, topics: d.topics.filter((x) => x !== t) }))} aria-label={`Remove ${topicLabel(t)}`}>
            {topicLabel(t)} ×
          </button>
        ))}
      </div>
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

type SaveState = "saved" | "pending" | "error";
const AUTOSAVE_MS = 700;

/** Loads one workspace and autosaves it: text edits debounced, discrete actions immediately, and on leave. */
function useWorkspace(problemId: string) {
  const { putnam } = useServices();
  const [ws, setWs] = useState<ProofWorkspace | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const latest = useRef<ProofWorkspace | null>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    void putnam.getWorkspace(problemId).then((w) => {
      if (cancelled) return;
      // A stored running timer is only valid within one session (see shared/timer.ts); load paused.
      const loaded = w ? { ...w, timer: pauseTimer(w.timer, performance.now()) } : emptyWorkspace(problemId);
      latest.current = loaded;
      setWs(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, [putnam, problemId]);

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current);
    const cur = latest.current;
    if (!cur) return;
    try {
      await putnam.saveWorkspace(cur);
      if (latest.current === cur) setSaveState("saved");
    } catch {
      setSaveState("error");
    }
  }, [putnam]);

  const update = useCallback(
    (next: ProofWorkspace, immediate = false) => {
      latest.current = next;
      setWs(next);
      setSaveState("pending");
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void flush(), immediate ? 0 : AUTOSAVE_MS);
    },
    [flush],
  );

  // Save whatever is pending when the view goes away.
  useEffect(() => () => void flush(), [flush]);

  return { ws, saveState, update, flush };
}

function ProblemWorkspaceView({ problem, policy, onBack }: { problem: PutnamProblem; policy: HintPolicy; onBack: () => void }) {
  const { ws, saveState, update, flush } = useWorkspace(problem.id);
  const [now, setNow] = useState(() => performance.now());
  const [tab, setTab] = useState<"draft" | "scratch">("draft");
  const [versionNote, setVersionNote] = useState("");
  const [showTopics, setShowTopics] = useState(!policy.noSpoiler);

  useEffect(() => {
    const id = window.setInterval(() => setNow(performance.now()), 500);
    return () => window.clearInterval(id);
  }, []);

  const draftText = ws?.draft ?? "";
  const issues = useMemo(() => proofChecks(draftText), [draftText]);

  if (!ws) return <p className="muted">Loading…</p>;
  const running = ws.timer.runningSince !== null;
  const topicsVisible = showTopics || ws.ladder.revealed.length >= 3;

  return (
    <div className="putnam-workspace">
      <div className="workspace-top">
        <button
          onClick={async () => {
            await flush();
            onBack();
          }}
        >
          ← All problems
        </button>
        <span className={`save-state ${saveState}`} aria-live="polite">
          {saveState === "saved" ? "All changes saved" : saveState === "pending" ? "Saving…" : "Could not save. Changes are kept on this screen."}
        </span>
      </div>

      <section className="panel">
        <h2>Putnam {problemLabel(problem)}</h2>
        <p className="topics-line">
          Topics:{" "}
          {topicsVisible ? (
            problem.topics.map(topicLabel).join(", ") || "none"
          ) : (
            <button className="link" onClick={() => setShowTopics(true)}>
              Show topics (spoiler)
            </button>
          )}
        </p>
        {problem.statement ? (
          <>
            <MathText className="statement" text={problem.statement} />
            <p className="provenance">Statement entered by you for private study.</p>
          </>
        ) : (
          <p className="muted">No statement saved.</p>
        )}
        {problem.officialUrl && (
          <a href={problem.officialUrl} target="_blank" rel="noreferrer noopener">
            Official source ↗
          </a>
        )}
      </section>

      <section className="panel">
        <div className="attempt-bar">
          <span className="timer" aria-label="Working time">
            {fmtDuration(elapsedMs(ws.timer, now))}
          </span>
          {running ? (
            <button onClick={() => update({ ...ws, timer: pauseTimer(ws.timer, performance.now()) }, true)}>Pause timer</button>
          ) : (
            <button onClick={() => update({ ...ws, timer: resumeTimer(ws.timer, performance.now()) }, true)}>Start timer</button>
          )}
          <span className="spacer" />
          <label>
            Status{" "}
            <select aria-label="Status" value={ws.status} onChange={(e) => update({ ...ws, status: e.target.value as ProofStatus }, true)}>
              {(Object.keys(STATUS_LABEL) as ProofStatus[]).map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={tab === "draft"} className={tab === "draft" ? "active" : ""} onClick={() => setTab("draft")}>
            Proof
          </button>
          <button role="tab" aria-selected={tab === "scratch"} className={tab === "scratch" ? "active" : ""} onClick={() => setTab("scratch")}>
            Scratchpad
          </button>
        </div>
        <div className="split">
          <textarea
            key={tab}
            name={tab}
            className="proof-editor"
            aria-label={tab === "draft" ? "Proof" : "Scratchpad"}
            spellCheck={false}
            placeholder={tab === "draft" ? "Write your proof. Use $…$ for inline math and $$…$$ for displayed math." : "Rough work, small cases, ideas…"}
            value={ws[tab]}
            onChange={(e) => update(editWorkspace(ws, tab, e.target.value, new Date()))}
          />
          <MathText className="preview" text={ws[tab]} />
        </div>
      </section>

      <section className="panel">
        <h3>Versions</h3>
        <div className="version-bar">
          <input aria-label="Version note" placeholder="Note (optional)" value={versionNote} onChange={(e) => setVersionNote(e.target.value)} />
          <button
            onClick={() => {
              const next = saveVersion(ws, newId(), versionNote, new Date());
              if (next !== ws) update(next, true);
              setVersionNote("");
            }}
          >
            Save version
          </button>
        </div>
        {ws.versions.length === 0 ? (
          <p className="muted">No saved versions yet. The draft itself is saved automatically.</p>
        ) : (
          <ol className="versions" reversed>
            {[...ws.versions].reverse().map((v) => (
              <li key={v.id}>
                <span>{new Date(v.savedAt).toLocaleString()}</span>
                {v.note && <em> · {v.note}</em>}
                <span className="muted"> · {v.text.length} chars</span>
                <button className="link" onClick={() => update(restoreVersion(ws, v.id, newId(), new Date()), true)}>
                  Restore
                </button>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="panel self-review">
        <h3>Self-review</h3>
        <p className="muted">
          These checks only look at wording and LaTeX. They cannot tell whether the argument is correct, and Captain never marks a proof as verified.
        </p>
        {issues.length === 0 ? (
          <p className="ok-line">No wording or LaTeX issues found.</p>
        ) : (
          <ul className="issues">
            {issues.map((i, n) => (
              <li key={n} className={`issue ${i.kind}`}>
                {i.message}
                {i.excerpt && <code>{i.excerpt}</code>}
              </li>
            ))}
          </ul>
        )}
        <h4>Checklist</h4>
        <ul className="checklist">
          {PROOF_CHECKLIST.map((c) => (
            <li key={c.id}>
              <label className="check">
                <input type="checkbox" checked={ws.checked.includes(c.id)} onChange={() => update(toggleChecked(ws, c.id), true)} />
                {c.text}
              </label>
            </li>
          ))}
        </ul>
      </section>

      <section className="panel">
        <HintLadderPanel
          ladder={ws.ladder}
          policy={policy}
          levelNames={PUTNAM_LEVEL_NAMES}
          nowMono={now}
          getContent={(level) => putnamHint(problem, level)}
          onChange={(ladder) => update({ ...ws, ladder }, true)}
        />
        <LocalAiNudge
          capability="putnam_hinting"
          noSpoiler={policy.noSpoiler}
          buildMessages={() => [
            {
              role: "system",
              content:
                "You are a Socratic mathematics tutor helping on a Putnam proof offline. Give one brief exploratory question, small-case suggestion, or sanity check (under 80 words). NEVER write the full proof or complete solution." +
                (policy.noSpoiler ? " CRITICAL: Do NOT reveal named theorems or topic tags." : ""),
            },
            {
              role: "user",
              content: `Putnam ${problemLabel(problem)}\nStatement:\n${problem.statement?.slice(0, 1500) || "(not entered)"}\nMy proof draft:\n${ws.draft.slice(0, 1500) || "(empty)"}\nHints already revealed: ${ws.ladder.revealed.length}/4`,
            },
          ]}
          critiqueLabel="Ask local AI for structured proof critique (exploratory)"
          buildCritiqueMessages={() => [
            {
              role: "system",
              content:
                "You critique a mathematics proof draft offline. Respond with 3 concise bullet checks: (1) Hidden assumptions / edge cases (e.g. n=0,1, equality), (2) Logical transitions needing justification, (3) One sanity check. NEVER solve the problem or declare the proof verified/correct." +
                (policy.noSpoiler ? " CRITICAL: Do NOT name theorems or reveal techniques missing from the draft." : ""),
            },
            {
              role: "user",
              content: `Putnam ${problemLabel(problem)}\nStatement:\n${problem.statement?.slice(0, 1500) || "(not entered)"}\nDraft to critique:\n${ws.draft.slice(0, 2500) || "(draft is currently empty — state what edge cases a proof will need to cover first)"}`,
            },
          ]}
        />
      </section>
    </div>
  );
}
