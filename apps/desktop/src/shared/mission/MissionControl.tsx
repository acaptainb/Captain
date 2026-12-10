import { useCallback, useEffect, useState } from "react";
import { useServices } from "../../core/services";
import { AddTask } from "./AddTask";
import { FocusTimer } from "./FocusTimer";
import { IfThenPlans } from "./IfThenPlans";
import { estimateStats, type MissionTask, nextAction, nextStep, pinTask, softStreak } from "./mission";

type Focus = { task: MissionTask; plannedMin: number; kind: "just-5" | "timed"; wallStart: Date } | null;
type Mod = { id: string; title: string };

/** Home-screen focus layer: one Next Action, a visible timer, tiny starts. */
export function MissionControl({ modules, onOpen }: { modules: readonly Mod[]; onOpen: (id: string) => void }) {
  const { mission, drillHistory, cognitive } = useServices();
  const [tasks, setTasks] = useState<MissionTask[] | null>(null);
  const [activity, setActivity] = useState<Date[]>([]);
  const [focus, setFocus] = useState<Focus>(null);
  const [adding, setAdding] = useState(false);

  const reload = useCallback(async () => {
    const ts = await mission.listTasks();
    setTasks(ts);
    const [drills, cogSessions] = await Promise.all([drillHistory.list(), cognitive.listSessions()]);
    setActivity([...ts.flatMap((t) => t.sessions.map((s) => s.startedAt)), ...drills.map((d) => d.startedAt), ...cogSessions.map((c) => c.startedAt)].map((s) => new Date(s)));
  }, [mission, drillHistory, cognitive]);

  useEffect(() => {
    void reload();
  }, [reload]);

  if (tasks === null) return <section className="panel mission muted">Loading Mission Control…</section>;

  const save = async (t: MissionTask) => {
    await mission.saveTask(t);
    await reload();
  };

  if (focus) {
    return (
      <FocusTimer
        title={focus.task.title}
        plannedMin={focus.plannedMin}
        kind={focus.kind}
        onCancel={() => setFocus(null)}
        onFinish={async (actualMin, plannedMin) => {
          const session = { startedAt: focus.wallStart.toISOString(), plannedMin, actualMin, estimateMin: focus.task.estimateMin, kind: focus.kind };
          setFocus(null);
          await save({ ...focus.task, sessions: [...focus.task.sessions, session] });
        }}
      />
    );
  }

  const next = nextAction(tasks);
  const est = estimateStats(tasks);
  const streak = softStreak(activity, new Date(), new Date().getTimezoneOffset());
  const open = tasks.filter((t) => !t.done);
  const start = (task: MissionTask, kind: "just-5" | "timed") =>
    setFocus({ task, kind, plannedMin: kind === "just-5" ? 5 : (task.estimateMin ?? 25), wallStart: new Date() });

  return (
    <section className="panel mission" aria-label="Mission Control">
      <div className="mission-head">
        <h2>Mission Control</h2>
        <div className="soft-streak" title={streak.message}>
          <span className="dots" aria-hidden="true">
            {streak.days.map((d) => (
              <span key={d.key} className={d.active ? "dot on" : "dot"} />
            ))}
          </span>
          <span className="muted">{streak.message}</span>
        </div>
      </div>

      {next ? (
        <div className="next-action">
          <span className="muted">Next action</span>
          <strong className="next-title">{next.title}</strong>
          {nextStep(next) && <span>First step: {nextStep(next)}</span>}
          <div className="actions">
            <button className="primary" onClick={() => start(next, "just-5")}>
              Just 5 minutes
            </button>
            <button onClick={() => start(next, "timed")}>Focus {next.estimateMin ?? 25} min</button>
            {next.moduleId && <button onClick={() => onOpen(next.moduleId!)}>Open {modules.find((m) => m.id === next.moduleId)?.title ?? "environment"}</button>}
            <button onClick={() => save({ ...next, done: true, pinned: false })}>Mark done</button>
          </div>
        </div>
      ) : (
        <p className="muted">Nothing planned. Add one small thing you could start in under 5 minutes.</p>
      )}

      {adding ? (
        <AddTask modules={modules} onCancel={() => setAdding(false)} onAdd={(t) => (setAdding(false), void save(t))} />
      ) : (
        <button onClick={() => setAdding(true)}>+ Add task</button>
      )}

      {open.length > 1 && (
        <details className="task-list">
          <summary>All open tasks ({open.length})</summary>
          <ul>
            {open.map((t) => (
              <li key={t.id}>
                <span>{t.title}</span>
                {t.estimateMin !== null && <span className="muted"> · est. {t.estimateMin} min</span>}{" "}
                <button className="link-button" disabled={t.pinned} onClick={async () => (await mission.saveTasks(pinTask(tasks, t.id)), await reload())}>
                  {t.pinned ? "Next action" : "Make next"}
                </button>{" "}
                <button className="link-button" onClick={async () => (await mission.deleteTask(t.id), await reload())}>
                  Delete
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}

      <div className="estimate-box">
        <h3>Estimate vs actual</h3>
        {est.count === 0 ? (
          <p className="muted">Give a task a time guess and finish a timed session to start training your sense of time.</p>
        ) : (
          <p>
            Over {est.count} timed {est.count === 1 ? "session" : "sessions"}, tasks took <strong>{est.medianRatio!.toFixed(1)}×</strong> your guess (median).
            {est.suggestedFactor! > 1.2 && ` Try multiplying your next guess by ${est.suggestedFactor}.`}
            {est.suggestedFactor! < 0.8 && " You tend to over-estimate: tasks are quicker than you think."}
          </p>
        )}
      </div>

      <IfThenPlans modules={modules} onOpen={onOpen} />
    </section>
  );
}
