import { Suspense } from "react";
import { type FocusTarget, FocusProvider } from "../core/focus";
import type { CaptainModule } from "../core/module-contract";
import { useServices } from "../core/services";

export function ModulePage({ module: m, focus = null }: { module: CaptainModule; focus?: FocusTarget | null }) {
  const View = m.view;
  const backend = useServices().backendFor(m.id);
  return (
    <div className="module">
      <header>
        <h1>
          {m.title} <span className={`badge ${m.status}`}>{m.status}</span>
        </h1>
        <p className="muted">{m.summary}</p>
      </header>
      {View && backend && (
        <p className={`storage-note ${backend.persistent ? "saved" : "not-saved"}`} role="note">
          {backend.persistent ? "✓ " : ""}
          {backend.description}
        </p>
      )}
      {m.limitations.length > 0 && (
        <ul className="limitations" aria-label="Known limitations">
          {m.limitations.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      )}
      {View ? (
        <Suspense fallback={<p className="muted module-loading">Loading…</p>}>
          <FocusProvider value={focus}>
            <View />
          </FocusProvider>
        </Suspense>
      ) : (
        <section className="panel">
          <h2>Not built yet</h2>
          <p className="muted">This environment is planned for roadmap phase {m.phase}. It has no working features yet.</p>
        </section>
      )}
    </div>
  );
}
