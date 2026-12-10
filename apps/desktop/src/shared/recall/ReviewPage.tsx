import { useCallback, useEffect, useState } from "react";
import { useServices } from "../../core/services";
import { dueItems, GRADES, type Grade4, previewIntervals, type RecallItem, recallStats, reviewItem } from "./recall";

const LABEL: Record<Grade4, string> = { again: "Again", hard: "Hard", good: "Good", easy: "Easy" };

function localMidnight(d: Date): Date {
  const m = new Date(d);
  m.setHours(0, 0, 0, 0);
  return m;
}

/**
 * Recall review session: front → reveal → grade (1–4 keys). Items come from
 * every module; the source module is shown on each card.
 */
export function ReviewPage({ moduleTitle, limit = 50, onDone }: { moduleTitle: (id: string) => string; limit?: number; onDone?: () => void }) {
  const { recall } = useServices();
  const [items, setItems] = useState<RecallItem[] | null>(null);
  const [queue, setQueue] = useState<RecallItem[]>([]);
  const [revealed, setRevealed] = useState(false);
  const [doneCount, setDoneCount] = useState(0);

  const load = useCallback(async () => {
    const all = await recall.list();
    setItems(all);
    setQueue(dueItems(all, new Date(), limit));
  }, [recall, limit]);

  useEffect(() => {
    void load();
  }, [load]);

  const current = queue[0];

  const grade = useCallback(
    async (g: Grade4) => {
      if (!current) return;
      const updated = reviewItem(current, g, new Date());
      await recall.save(updated);
      setRevealed(false);
      setDoneCount((n) => n + 1);
      // "Again" items come back later in the same session once their short step is due.
      setQueue((q) => {
        const rest = q.slice(1);
        return g === "again" ? [...rest, updated] : rest;
      });
    },
    [current, recall],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (!revealed && (e.key === " " || e.key === "Enter")) {
        e.preventDefault();
        setRevealed(true);
      } else if (revealed && ["1", "2", "3", "4"].includes(e.key)) {
        void grade(GRADES[Number(e.key) - 1]!);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [revealed, grade]);

  if (items === null) return <p className="muted">Loading review queue…</p>;

  const stats = recallStats(items, new Date(), localMidnight(new Date()));

  if (!current) {
    return (
      <section className="panel review">
        <h2>{doneCount > 0 ? `Done: ${doneCount} reviewed` : "Nothing due"}</h2>
        <p className="muted">
          {stats.total === 0
            ? "Your review queue is empty. Mistakes from drills, sentences from the Language Lab and other items you choose to remember land here."
            : `${stats.total} items in your queue; none are due right now. Come back later.`}
        </p>
        {onDone && <button onClick={onDone}>Back</button>}
      </section>
    );
  }

  const preview = previewIntervals(current, new Date());
  return (
    <section className="panel review" aria-label="Review">
      <div className="review-meta">
        <span className="muted">
          {queue.length} left · from {moduleTitle(current.source.moduleId)}
        </span>
        {current.tags.length > 0 && <span className="muted">{current.tags.join(" · ")}</span>}
      </div>
      <div className="review-front" lang="und" dir="auto">
        {current.front}
      </div>
      {revealed ? (
        <>
          <div className="review-back" dir="auto">
            {current.back}
          </div>
          {current.note && <p className="review-note muted" dir="auto">{current.note}</p>}
          <div className="grade-buttons" role="group" aria-label="How well did you remember?">
            {GRADES.map((g, i) => (
              <button key={g} className={`grade grade-${g}`} onClick={() => void grade(g)}>
                <kbd>{i + 1}</kbd> {LABEL[g]} <span className="muted">· {preview[g]}</span>
              </button>
            ))}
          </div>
        </>
      ) : (
        <button className="primary" onClick={() => setRevealed(true)}>
          Show answer <kbd>Space</kbd>
        </button>
      )}
    </section>
  );
}
