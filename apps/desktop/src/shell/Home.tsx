import type { CaptainModule } from "../core/module-contract";
import { JobsPanel } from "./JobsPanel";

export function Home({ modules, onOpen }: { modules: readonly CaptainModule[]; onOpen: (id: string) => void }) {
  const available = modules.filter((m) => m.status !== "planned");
  return (
    <div className="home">
      <header>
        <h1>Captain</h1>
        <p className="muted">Local-first personal learning and experimentation workstation. Nothing here needs a network connection.</p>
      </header>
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
          {available.length} of {modules.length} environments have a working slice. The rest are listed so the roadmap stays visible; they are
          labelled <em>planned</em> and do nothing yet.
        </p>
      </section>
    </div>
  );
}
