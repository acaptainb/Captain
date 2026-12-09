import type { HintPolicy } from "./hint-ladder";

/** No-spoiler and hint-cooldown controls shared by the academies. */
export function HintPolicyBar({ policy, onChange }: { policy: HintPolicy; onChange: (p: HintPolicy) => void }) {
  return (
    <section className="panel policy">
      <label className="check">
        <input type="checkbox" checked={policy.noSpoiler} onChange={(e) => onChange({ ...policy, noSpoiler: e.target.checked })} />
        No-spoiler mode (hide topics; full solution needs confirmation)
      </label>
      <label>
        Wait between hints{" "}
        <select value={policy.cooldownMs} onChange={(e) => onChange({ ...policy, cooldownMs: Number(e.target.value) })} aria-label="Wait between hints">
          <option value={0}>none</option>
          <option value={30_000}>30 s</option>
          <option value={60_000}>1 min</option>
          <option value={120_000}>2 min</option>
          <option value={300_000}>5 min</option>
        </select>
      </label>
    </section>
  );
}
