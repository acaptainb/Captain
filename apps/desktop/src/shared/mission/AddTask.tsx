import { useState } from "react";
import { createTask, type MissionTask, MissionValidationError } from "./mission";

export function AddTask({ modules, onAdd, onCancel }: { modules: readonly { id: string; title: string }[]; onAdd: (t: MissionTask) => void; onCancel: () => void }) {
  const [title, setTitle] = useState("");
  const [estimate, setEstimate] = useState("");
  const [moduleId, setModuleId] = useState("");
  const [steps, setSteps] = useState("");
  const [error, setError] = useState<string | null>(null);
  const submit = () => {
    try {
      onAdd(
        createTask(
          { id: crypto.randomUUID(), title, moduleId: moduleId || undefined, estimateMin: estimate ? Number(estimate) : null, steps: steps.split("\n") },
          new Date(),
        ),
      );
    } catch (e) {
      setError(e instanceof MissionValidationError ? e.message : String(e));
    }
  };
  return (
    <div className="add-task">
      <div className="form-grid">
        <label>
          Task
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Putnam 2019 A1, first idea" autoFocus />
        </label>
        <label>
          Your time guess (minutes)
          <input type="number" min={1} value={estimate} onChange={(e) => setEstimate(e.target.value)} placeholder="optional" />
        </label>
        <label>
          Open environment
          <select value={moduleId} onChange={(e) => setModuleId(e.target.value)}>
            <option value="">None</option>
            {modules.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title}
              </option>
            ))}
          </select>
        </label>
        <label>
          Tiny steps (one per line, optional)
          <textarea rows={3} value={steps} onChange={(e) => setSteps(e.target.value)} placeholder={"Open the problem\nWrite the givens"} />
        </label>
      </div>
      {error && (
        <p className="errors" role="alert">
          {error}
        </p>
      )}
      <div className="actions">
        <button className="primary" onClick={submit}>
          Add
        </button>
        <button onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}
