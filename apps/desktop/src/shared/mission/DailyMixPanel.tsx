import { useEffect, useState } from "react";
import { useServices } from "../../core/services";
import { dueItems } from "../recall/recall";
import { buildDailyMix, type DailyMix, seedForDay } from "./daily-mix";
import { localParts } from "./mission";

/**
 * Today's ~25-minute mix. Blocks are ticked off in this session only; skipping
 * is always fine. "Shuffle" gives a different mix for today.
 */
export function DailyMixPanel({ availableTargets, onGo }: { availableTargets: ReadonlySet<string>; onGo: (target: string) => void }) {
  const { recall } = useServices();
  const [mix, setMix] = useState<DailyMix | null>(null);
  const [shuffle, setShuffle] = useState(0);
  const [done, setDone] = useState<Set<number>>(new Set());

  useEffect(() => {
    let alive = true;
    void (async () => {
      const due = dueItems(await recall.list(), new Date()).length;
      const seed = (seedForDay(localParts(new Date()).dayKey) + shuffle * 0x9e3779b1) >>> 0;
      if (alive) setMix(buildDailyMix(seed, availableTargets, due));
    })();
    return () => {
      alive = false;
    };
  }, [recall, availableTargets, shuffle]);

  if (!mix) return null;
  return (
    <section className="panel daily-mix" aria-label="Daily Mix">
      <div className="mission-head">
        <h2>Daily Mix · {mix.totalMinutes} min</h2>
        <button
          className="link-button"
          onClick={() => {
            setShuffle((s) => s + 1);
            setDone(new Set());
          }}
        >
          Shuffle
        </button>
      </div>
      <p className="muted">Short blocks from different environments. Do them in any order; skip anything.</p>
      <ol className="mix-blocks">
        {mix.blocks.map((b, i) => (
          <li key={`${b.target}-${i}`} className={done.has(i) ? "done" : ""}>
            <label className="check">
              <input type="checkbox" checked={done.has(i)} onChange={() => setDone((d) => (d.has(i) ? new Set([...d].filter((x) => x !== i)) : new Set([...d, i])))} />
              {b.label} <span className="muted">· {b.minutes} min</span>
            </label>
            <button onClick={() => onGo(b.target)}>Go</button>
          </li>
        ))}
      </ol>
    </section>
  );
}
