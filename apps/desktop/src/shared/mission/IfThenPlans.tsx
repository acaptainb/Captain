import { useCallback, useEffect, useState } from "react";
import { useServices } from "../../core/services";
import { type IfThenPlan, localParts, plansToPrompt, validatePlan } from "./mission";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/**
 * "If it's 21:00, then I open Putnam A1." Plans are checked every 30 s while
 * Captain is open; a due plan shows one gentle prompt per day. No system
 * notifications (they would need a new Tauri permission).
 */
export function IfThenPlans({ modules, onOpen }: { modules: readonly { id: string; title: string }[]; onOpen: (id: string) => void }) {
  const { mission } = useServices();
  const [plans, setPlans] = useState<IfThenPlan[]>([]);
  const [due, setDue] = useState<IfThenPlan[]>([]);
  const [draft, setDraft] = useState({ time: "21:00", action: "", moduleId: "", weekdays: [] as number[] });
  const [errors, setErrors] = useState<string[]>([]);

  const reload = useCallback(async () => setPlans(await mission.listPlans()), [mission]);
  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    const check = () => setDue(plansToPrompt(plans, localParts(new Date())));
    check();
    const id = window.setInterval(check, 30_000);
    return () => window.clearInterval(id);
  }, [plans]);

  const acknowledge = async (p: IfThenPlan, open: boolean) => {
    await mission.savePlan({ ...p, lastPromptedDay: localParts(new Date()).dayKey });
    await reload();
    if (open && p.moduleId) onOpen(p.moduleId);
  };

  const add = async () => {
    const errs = validatePlan(draft);
    setErrors(errs);
    if (errs.length) return;
    await mission.savePlan({ id: crypto.randomUUID(), time: draft.time, weekdays: draft.weekdays, action: draft.action.trim(), ...(draft.moduleId ? { moduleId: draft.moduleId } : {}), enabled: true, lastPromptedDay: null });
    setDraft((d) => ({ ...d, action: "" }));
    await reload();
  };

  return (
    <div className="ifthen">
      {due.map((p) => (
        <div key={p.id} className="ifthen-prompt" role="status">
          It's {p.time}: <strong>{p.action}</strong>
          <span className="actions">
            {p.moduleId && (
              <button className="primary" onClick={() => acknowledge(p, true)}>
                Start now
              </button>
            )}
            <button onClick={() => acknowledge(p, false)}>Not now</button>
          </span>
        </div>
      ))}
      <details>
        <summary>If–then plans ({plans.length})</summary>
        <p className="muted">Decide in advance: "If it's 21:00, then I open Putnam A1." Captain reminds you once that day while it is open.</p>
        <ul className="plan-list">
          {plans.map((p) => (
            <li key={p.id}>
              <label className="check">
                <input type="checkbox" checked={p.enabled} onChange={async () => (await mission.savePlan({ ...p, enabled: !p.enabled }), await reload())} />
                If it's <strong>{p.time}</strong>
                {p.weekdays.length > 0 && ` on ${p.weekdays.map((d) => DAYS[d]).join(", ")}`}, then {p.action}
              </label>{" "}
              <button className="link-button" onClick={async () => (await mission.deletePlan(p.id), await reload())}>
                Delete
              </button>
            </li>
          ))}
        </ul>
        <div className="plan-form">
          <label>
            If it's
            <input type="time" value={draft.time} onChange={(e) => setDraft({ ...draft, time: e.target.value })} />
          </label>
          <label>
            then I will
            <input value={draft.action} onChange={(e) => setDraft({ ...draft, action: e.target.value })} placeholder="open Putnam A1" />
          </label>
          <select aria-label="Environment to open" value={draft.moduleId} onChange={(e) => setDraft({ ...draft, moduleId: e.target.value })}>
            <option value="">(no environment)</option>
            {modules.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title}
              </option>
            ))}
          </select>
          <span className="weekday-picks" aria-label="Days (none = every day)">
            {DAYS.map((d, i) => (
              <label key={d} className="check">
                <input
                  type="checkbox"
                  checked={draft.weekdays.includes(i)}
                  onChange={() => setDraft({ ...draft, weekdays: draft.weekdays.includes(i) ? draft.weekdays.filter((x) => x !== i) : [...draft.weekdays, i].sort() })}
                />
                {d}
              </label>
            ))}
          </span>
          <button onClick={add}>Add plan</button>
        </div>
        {errors.length > 0 && (
          <ul className="errors" role="alert">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        )}
      </details>
    </div>
  );
}
