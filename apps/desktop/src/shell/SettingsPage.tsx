import { type FormEvent, useState } from "react";
import { COOLDOWNS_MS, UI_SCALES, useAppSettings } from "../core/app-settings";
import { isTauri } from "../core/records";
import { useServices } from "../core/services";
import { AUTO_LOCK_OPTIONS, vaultChangePassword } from "../core/vault";
import { FONT_STACKS, type ReaderSettings, SETTING_RANGES } from "../modules/reader/settings";

const cooldownLabel = (ms: number) => (ms === 0 ? "No wait" : ms < 60_000 ? `${ms / 1000} seconds` : `${ms / 60_000} minute${ms === 60_000 ? "" : "s"}`);

/** Settings (sprint item 2). Changes apply immediately and are saved where the app can save. */
export function SettingsPage() {
  const { settings: s, update, reset } = useAppSettings();
  const { settings: store } = useServices();
  const setReader = (patch: Partial<ReaderSettings>) => update({ reader: { ...s.reader, ...patch } });

  return (
    <div className="module settings-page">
      <header>
        <h1>Settings</h1>
        <p className="muted">Changes apply immediately. {store.backend.persistent ? "They are saved on this computer." : "In this browser view they last until the window closes."}</p>
      </header>

      <section className="panel">
        <h2>Display and accessibility</h2>
        <div className="settings-grid">
          <label>
            Interface size
            <select aria-label="Interface size" value={s.uiScale} onChange={(e) => update({ uiScale: Number(e.target.value) })}>
              {UI_SCALES.map((v) => (
                <option key={v} value={v}>
                  {Math.round(v * 100)}%
                </option>
              ))}
            </select>
          </label>
          <label>
            Motion
            <select aria-label="Motion" value={s.motion} onChange={(e) => update({ motion: e.target.value === "reduce" ? "reduce" : "system" })}>
              <option value="system">Follow Windows setting</option>
              <option value="reduce">Always reduce motion</option>
            </select>
          </label>
        </div>
      </section>

      <section className="panel">
        <h2>Hints (Programming and Putnam academies)</h2>
        <p className="muted">Starting values for each session. You can still change them inside an academy.</p>
        <div className="settings-grid">
          <label className="check">
            <input
              type="checkbox"
              aria-label="No-spoiler mode by default"
              checked={s.hintDefaults.noSpoiler}
              onChange={(e) => update({ hintDefaults: { ...s.hintDefaults, noSpoiler: e.target.checked } })}
            />
            No-spoiler mode (hide topics; the full solution needs confirmation)
          </label>
          <label>
            Wait between hints
            <select aria-label="Default wait between hints" value={s.hintDefaults.cooldownMs} onChange={(e) => update({ hintDefaults: { ...s.hintDefaults, cooldownMs: Number(e.target.value) } })}>
              {COOLDOWNS_MS.map((ms) => (
                <option key={ms} value={ms}>
                  {cooldownLabel(ms)}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      <section className="panel">
        <h2>Math drill</h2>
        <div className="settings-grid">
          <label>
            Round length (seconds)
            <select aria-label="Default round length" value={s.drillDefaults.durationSeconds} onChange={(e) => update({ drillDefaults: { ...s.drillDefaults, durationSeconds: Number(e.target.value) } })}>
              {[30, 60, 120, 180, 300].map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label>
            Mode
            <select aria-label="Default drill mode" value={s.drillDefaults.mode} onChange={(e) => update({ drillDefaults: { ...s.drillDefaults, mode: e.target.value === "accuracy" ? "accuracy" : "speed" } })}>
              <option value="speed">Speed</option>
              <option value="accuracy">Accuracy</option>
            </select>
          </label>
        </div>
      </section>

      <section className="panel">
        <h2>Reader</h2>
        <p className="muted">The same settings as the Aa panel inside the Reader.</p>
        <div className="settings-grid">
          <label>
            Font
            <select aria-label="Reader font" value={s.reader.font} onChange={(e) => setReader({ font: e.target.value as ReaderSettings["font"] })}>
              {(Object.keys(FONT_STACKS) as ReaderSettings["font"][]).map((f) => (
                <option key={f} value={f}>
                  {f === "serif" ? "Serif" : f === "sans" ? "Sans-serif" : "Monospace"}
                </option>
              ))}
            </select>
          </label>
          <label>
            Text size: {s.reader.fontSize}px
            <input
              type="range"
              aria-label="Reader text size"
              min={SETTING_RANGES.fontSize.min}
              max={SETTING_RANGES.fontSize.max}
              step={SETTING_RANGES.fontSize.step}
              value={s.reader.fontSize}
              onChange={(e) => setReader({ fontSize: Number(e.target.value) })}
            />
          </label>
          <label>
            Theme
            <select aria-label="Reader theme" value={s.reader.theme} onChange={(e) => setReader({ theme: e.target.value as ReaderSettings["theme"] })}>
              <option value="dark">Dark</option>
              <option value="sepia">Sepia</option>
              <option value="light">Light</option>
            </select>
          </label>
          <label>
            Mode
            <select aria-label="Reader mode" value={s.reader.mode} onChange={(e) => setReader({ mode: e.target.value as ReaderSettings["mode"] })}>
              <option value="normal">Normal</option>
              <option value="bionic">Bionic-style</option>
              <option value="focus">Focus</option>
            </select>
          </label>
        </div>
      </section>

      <section className="panel">
        <h2>Vault & Security</h2>
        <div className="settings-grid">
          <label>
            Auto-lock after inactivity
            <select aria-label="Auto-lock after inactivity" value={s.autoLockMinutes} onChange={(e) => update({ autoLockMinutes: Number(e.target.value) })}>
              {AUTO_LOCK_OPTIONS.map((m) => (
                <option key={m} value={m}>
                  {m === 0 ? "Off" : `${m} minutes`}
                </option>
              ))}
            </select>
          </label>
        </div>
        {isTauri() && <ChangePasswordForm />}
      </section>

      <div className="actions">
        <button onClick={reset}>Reset all settings to defaults</button>
      </div>
    </div>
  );
}

function ChangePasswordForm() {
  const [recoveryKey, setRecoveryKey] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; msg: string } | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setStatus(null);
    if (newPassword.length < 12) return setStatus({ ok: false, msg: "Use at least 12 characters for the new password." });
    if (newPassword !== confirm) return setStatus({ ok: false, msg: "The new passwords do not match." });
    setBusy(true);
    try {
      await vaultChangePassword(recoveryKey, newPassword);
      setRecoveryKey("");
      setNewPassword("");
      setConfirm("");
      setStatus({ ok: true, msg: "Vault password updated. Your recovery key stays the same." });
    } catch (err) {
      setStatus({ ok: false, msg: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="vault-change" onSubmit={(e) => void submit(e)}>
      <h3>Change vault password</h3>
      <p className="muted">Requires your recovery key (re-wraps your data encryption key without changing it).</p>
      <div className="settings-grid">
        <label>
          Recovery key
          <input type="text" value={recoveryKey} onChange={(e) => setRecoveryKey(e.target.value)} disabled={busy} />
        </label>
        <label>
          New password (12+ characters)
          <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} disabled={busy} />
        </label>
        <label>
          Confirm new password
          <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} disabled={busy} />
        </label>
      </div>
      {status && (
        <p className={status.ok ? "notice" : "errors"} role="status">
          {status.msg}
        </p>
      )}
      <div className="actions">
        <button type="submit" disabled={busy || !recoveryKey.trim()}>
          {busy ? "Updating…" : "Update vault password"}
        </button>
      </div>
    </form>
  );
}
