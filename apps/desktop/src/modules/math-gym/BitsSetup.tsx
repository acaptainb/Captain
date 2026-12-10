import { BITS_CATEGORIES, type BitsSettings, validateBits } from "./bits";

export function BitsSetup({
  settings,
  onSettings,
  duration,
  onDuration,
  onStart,
}: {
  settings: BitsSettings;
  onSettings: (f: (s: BitsSettings) => BitsSettings) => void;
  duration: number;
  onDuration: (n: number) => void;
  onStart: () => void;
}) {
  const errors = validateBits(settings);
  return (
    <section className="panel">
      <h2>Hex, binary and bitwise</h2>
      <p className="muted">Fast conversions and bit operations. Every answer counts (Enter submits); missed problems go to Recall with an explanation.</p>
      <fieldset className="ops">
        <legend>Categories</legend>
        {BITS_CATEGORIES.map((c) => (
          <label key={c.id} className="check" title={c.example}>
            <input
              type="checkbox"
              checked={settings.categories.includes(c.id)}
              onChange={() => onSettings((s) => ({ ...s, categories: s.categories.includes(c.id) ? s.categories.filter((x) => x !== c.id) : [...s.categories, c.id] }))}
            />
            {c.label}
          </label>
        ))}
      </fieldset>
      <div className="form-grid">
        <label>
          Width
          <select value={settings.width} onChange={(e) => onSettings((s) => ({ ...s, width: Number(e.target.value) as 4 | 8 }))}>
            <option value={4}>4 bits (one hex digit)</option>
            <option value={8}>8 bits (one byte)</option>
          </select>
        </label>
        <label>
          Duration (seconds)
          <input type="number" min={30} max={600} value={duration} onChange={(e) => onDuration(Math.min(600, Math.max(30, Number(e.target.value) || 120)))} />
        </label>
      </div>
      {errors.length > 0 && (
        <p className="errors" role="alert">
          {errors.join("; ")}
        </p>
      )}
      <button className="primary" disabled={errors.length > 0} onClick={onStart}>
        Start bitwise round
      </button>
    </section>
  );
}
