import { useMemo } from "react";
import type { CaptainModule } from "../core/module-contract";
import { DailyMixPanel } from "../shared/mission/DailyMixPanel";
import { MissionControl } from "../shared/mission/MissionControl";
import { RecallWidget } from "../shared/recall/RecallWidget";

/**
 * Lazy-loaded Home widgets (Mission Control, Recall queue, Daily Mix) so
 * start-up JS stays under budget while giving a daily landing cockpit.
 */
export function HomeDashboard({
  modules,
  onOpen,
  onReview,
}: {
  modules: readonly CaptainModule[];
  onOpen: (id: string) => void;
  onReview: () => void;
}) {
  const targets = useMemo(() => new Set(modules.map((m) => m.id)), [modules]);
  const go = (target: string) => (target === "recall" ? onReview() : onOpen(target));
  return (
    <div className="home-grid">
      <MissionControl modules={modules} onOpen={onOpen} />
      <div className="home-side">
        <RecallWidget onReview={onReview} />
        <DailyMixPanel availableTargets={targets} onGo={go} />
      </div>
    </div>
  );
}
