import { useEffect, useState } from "react";
import { useServices } from "../../core/services";
import { recallStats, type RecallStats } from "./recall";

/** Home card: how many items are due, with a button into the review session. */
export function RecallWidget({ onReview }: { onReview: () => void }) {
  const { recall } = useServices();
  const [stats, setStats] = useState<RecallStats | null>(null);
  useEffect(() => {
    let alive = true;
    void (async () => {
      const midnight = new Date();
      midnight.setHours(0, 0, 0, 0);
      const s = recallStats(await recall.list(), new Date(), midnight);
      if (alive) setStats(s);
    })();
    return () => {
      alive = false;
    };
  }, [recall]);
  if (!stats) return null;
  return (
    <section className="panel recall-widget">
      <h2>Recall</h2>
      <p>
        <strong className="stat-value">{stats.due}</strong> <span className="muted">due now</span>
        <span className="muted">
          {" "}
          · {stats.total} in queue · {stats.reviewedToday} reviewed today
        </span>
      </p>
      <button className={stats.due > 0 ? "primary" : ""} onClick={onReview} disabled={stats.total === 0}>
        {stats.due > 0 ? "Review now" : "Open review"}
      </button>
    </section>
  );
}
