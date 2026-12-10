import { lazy, Suspense, useMemo } from "react";
import type { CaptainModule } from "../core/module-contract";
import { JobsPanel } from "./JobsPanel";

const HomeDashboard = lazy(() => import("./HomeDashboard").then((m) => ({ default: m.HomeDashboard })));

export function Home({
  modules,
  onOpen,
  onReview,
}: {
  modules: readonly CaptainModule[];
  onOpen: (id: string) => void;
  onReview?: () => void;
}) {
  const available = useMemo(() => modules.filter((m) => m.status !== "planned"), [modules]);
  return (
    <div className="home">
      <header>
        <h1>Captain</h1>
        <p className="muted">Local-first personal learning and experimentation workstation. Nothing here needs a network connection.</p>
      </header>
      <Suspense fallback={null}>
        <HomeDashboard modules={available} onOpen={onOpen} onReview={onReview ?? (() => onOpen("math-gym"))} />
      </Suspense>
      <section className="panel">
        <h2>Available now</h2>
        <div className="cards">
          {available.map((m) => (
            <button key={m.id} className="card" onClick={() => onOpen(m.id)}>
              <span className={`badge ${m.status}`}>{m.status}</span>
              <strong>{m.title}</strong>
              <span className="muted">{m.summary}</span>
            </button>
          ))}
        </div>
      </section>
      <JobsPanel />
      <section className="panel">
        <h2>Build status</h2>
        <p className="muted">
          {available.length} of {modules.length} environments have interactive slices ready. Everything saves locally in your encrypted vault on desktop.
        </p>
      </section>
    </div>
  );
}
