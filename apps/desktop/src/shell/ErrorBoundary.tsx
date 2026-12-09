import { Component, type ErrorInfo, type ReactNode } from "react";

interface State {
  error: Error | null;
}

/** Contains a crashing module so the rest of the shell keeps working. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Diagnostics only; no user content is attached (doc 07 §8).
    console.error("Module crashed:", error.name, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <section className="panel" role="alert">
          <h2>This view stopped working</h2>
          <p>The rest of Captain is unaffected. You can retry, or switch to another environment.</p>
          <button onClick={() => this.setState({ error: null })}>Retry</button>
        </section>
      );
    }
    return this.props.children;
  }
}
