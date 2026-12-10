import { useEffect, useRef, useState } from "react";
import { elapsedMs, pauseTimer, resumeTimer, startTimer, type TimerState } from "../timer";
import { countdown } from "./mission";

/**
 * Visible countdown bar (IDEA C-02). The bar shrinks and changes colour; the
 * session can be paused, extended by 5 minutes, or finished early. Going over
 * time is allowed and shown neutrally, never as a failure.
 */
export function FocusTimer({
  title,
  plannedMin,
  kind,
  onFinish,
  onCancel,
}: {
  title: string;
  plannedMin: number;
  kind: "just-5" | "timed";
  onFinish: (actualMin: number, plannedMin: number) => void;
  onCancel: () => void;
}) {
  const [planned, setPlanned] = useState(plannedMin);
  const [timer, setTimer] = useState<TimerState>(() => startTimer(performance.now()));
  const [now, setNow] = useState(() => performance.now());
  const [offerExtend, setOfferExtend] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNow(performance.now()), 250);
    return () => window.clearInterval(id);
  }, []);

  const elapsed = elapsedMs(timer, now);
  const c = countdown(planned * 60_000, elapsed);
  const running = timer.runningSince !== null;

  // "Just 5 minutes": when the 5 minutes are up, offer to continue instead of stopping.
  const offeredRef = useRef(false);
  useEffect(() => {
    if (kind === "just-5" && c.band === "over" && !offeredRef.current) {
      offeredRef.current = true;
      setOfferExtend(true);
    }
  }, [kind, c.band]);

  const finish = () => onFinish(Math.max(1, Math.round(elapsedMs(timer, performance.now()) / 60_000)), planned);

  return (
    <section className="panel focus-timer" aria-label="Focus session">
      <div className="focus-head">
        <strong>{title}</strong>
        <span className="muted">{kind === "just-5" ? "Just 5 minutes. Stopping after that is fine." : `${planned} min session`}</span>
      </div>
      <div
        className={`countdown-bar band-${c.band}`}
        role="progressbar"
        aria-label="Time remaining"
        aria-valuemin={0}
        aria-valuemax={planned * 60}
        aria-valuenow={Math.max(0, Math.round(c.remainingMs / 1000))}
        aria-valuetext={c.label}
      >
        <div className="countdown-fill" style={{ width: `${c.fraction * 100}%` }} />
      </div>
      <div className="countdown-label" aria-live="off">
        {c.label}
        {!running && <span className="muted"> (paused)</span>}
      </div>
      {offerExtend && (
        <p className="focus-offer" role="status">
          5 minutes done. That counts. Keep going?{" "}
          <button
            onClick={() => {
              setPlanned((p) => p + 15);
              setOfferExtend(false);
            }}
          >
            +15 minutes
          </button>{" "}
          <button className="primary" onClick={finish}>
            Stop here
          </button>
        </p>
      )}
      <div className="actions">
        <button onClick={() => setTimer((t) => (running ? pauseTimer(t, performance.now()) : resumeTimer(t, performance.now())))}>{running ? "Pause" : "Resume"}</button>
        <button onClick={() => setPlanned((p) => p + 5)}>+5 min</button>
        <button className="primary" onClick={finish}>
          Done
        </button>
        <button className="link-button" onClick={onCancel}>
          Cancel (not recorded)
        </button>
      </div>
    </section>
  );
}
