import { isActive, type JobRecord } from "../core/jobs";
import { useServices } from "../core/services";
import { useJobs } from "../core/use-jobs";

const STATE_LABEL: Record<JobRecord["state"], string> = {
  queued: "Queued",
  running: "Running",
  succeeded: "Finished",
  failed: "Failed",
  cancelled: "Cancelled",
  interrupted: "Interrupted",
};

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "");

/** One job's status line: state, progress bar while active, error or message, cancel. */
export function JobStatus({ job }: { job: JobRecord }) {
  const { jobs } = useServices();
  return (
    <div className={`job job-${job.state}`} data-job={job.id}>
      <div className="job-head">
        <span className={`job-state state-${job.state}`}>{STATE_LABEL[job.state]}</span>
        <span className="job-title">{job.title}</span>
        {isActive(job.state) && (
          <button className="link danger" onClick={() => jobs.cancel(job.id)}>
            Cancel
          </button>
        )}
      </div>
      {isActive(job.state) && <progress max={1} value={job.progress} aria-label={`${job.title} progress`} />}
      <div className="muted job-detail">
        {job.error ? <span className="job-error">{job.error}</span> : job.message}
        {job.finishedAt ? ` · ${when(job.finishedAt)}` : job.startedAt ? ` · started ${when(job.startedAt)}` : ""}
      </div>
    </div>
  );
}

/** Recent background jobs (doc 01 §5 Home: "recent imports and background jobs"). */
export function JobsPanel({ limit = 5 }: { limit?: number }) {
  const list = useJobs().slice(0, limit);
  return (
    <section className="panel jobs-panel">
      <h2>Background jobs</h2>
      {list.length === 0 ? (
        <p className="muted">No background jobs yet. Long calculations (such as walk-forward tests) run here without freezing the app.</p>
      ) : (
        list.map((j) => <JobStatus key={j.id} job={j} />)
      )}
    </section>
  );
}

/** Compact sidebar indicator, shown only while something runs. */
export function JobsIndicator({ onClick }: { onClick: () => void }) {
  const running = useJobs().filter((j) => isActive(j.state)).length;
  if (running === 0) return null;
  return (
    <button className="jobs-indicator" onClick={onClick} aria-live="polite">
      ⟳ {running} background job{running === 1 ? "" : "s"} running
    </button>
  );
}
