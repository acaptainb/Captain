import { type FormEvent, useState } from "react";
import { vaultCreate, vaultUnlock, type VaultStatus } from "../core/vault";

/**
 * First-run vault creation and lock screen (doc 06 §4, D-045).
 * Hides all workspace views and data while the vault is locked or uninitialized.
 */
export function VaultGate({ status, onUnlocked }: { status: VaultStatus; onUnlocked: () => void }) {
  if (status.state === "uninitialized") {
    return <CreateVault hasPlaintextDb={status.hasPlaintextDb} onUnlocked={onUnlocked} />;
  }
  return <UnlockVault onUnlocked={onUnlocked} />;
}

function CreateVault({ hasPlaintextDb, onUnlocked }: { hasPlaintextDb: boolean; onUnlocked: () => void }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recoveryKey, setRecoveryKey] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 12) {
      setError("Use a password with at least 12 characters.");
      return;
    }
    if (password !== confirm) {
      setError("The two passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const res = await vaultCreate(password);
      setPassword("");
      setConfirm("");
      setRecoveryKey(res.recoveryKey);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  if (recoveryKey) {
    return (
      <div className="vault-gate">
        <section className="panel vault-card">
          <h1>Save your recovery key</h1>
          <p className="muted">
            This key can unlock your vault and reset your password if you forget it. It is shown only once and is not stored on this computer.
          </p>
          <pre className="recovery-key" aria-label="Recovery key">
            {recoveryKey}
          </pre>
          <div className="actions">
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(recoveryKey).then(() => setCopied(true));
              }}
            >
              {copied ? "Copied" : "Copy recovery key"}
            </button>
          </div>
          <label className="check vault-ack">
            <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
            I have saved my recovery key somewhere safe
          </label>
          <div className="actions">
            <button type="button" className="primary" disabled={!saved} onClick={onUnlocked}>
              Open Captain
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="vault-gate">
      <section className="panel vault-card">
        <h1>Create your Captain vault</h1>
        <p className="muted">
          Captain encrypts your local database, search index, and imported books with SQLCipher and Argon2id. Your password never leaves this computer.
        </p>
        {hasPlaintextDb && (
          <p className="notice" role="status">
            An existing unencrypted Captain database was found. Creating your vault will encrypt it and remove the unencrypted copy.
          </p>
        )}
        <form onSubmit={(e) => void submit(e)} className="vault-form">
          <label>
            Vault password (12+ characters)
            <input
              type="password"
              name="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={busy}
              autoFocus
            />
          </label>
          <label>
            Confirm password
            <input
              type="password"
              name="confirm"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              disabled={busy}
            />
          </label>
          {error && (
            <p className="errors" role="alert">
              {error}
            </p>
          )}
          <div className="actions">
            <button type="submit" className="primary" disabled={busy}>
              {busy ? "Creating vault…" : "Create vault"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

function UnlockVault({ onUnlocked }: { onUnlocked: () => void }) {
  const [secret, setSecret] = useState("");
  const [useRecovery, setUseRecovery] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!secret.trim()) return;
    setError(null);
    setBusy(true);
    try {
      await vaultUnlock(secret, useRecovery);
      setSecret("");
      onUnlocked();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="vault-gate">
      <section className="panel vault-card">
        <h1>Captain is locked</h1>
        <p className="muted">
          {useRecovery ? "Enter your 13-group recovery key to unlock the vault." : "Enter your vault password to unlock your workspace."}
        </p>
        <form onSubmit={(e) => void submit(e)} className="vault-form">
          <label>
            {useRecovery ? "Recovery key" : "Vault password"}
            <input
              type={useRecovery ? "text" : "password"}
              name="secret"
              autoComplete={useRecovery ? "off" : "current-password"}
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              disabled={busy}
              autoFocus
            />
          </label>
          {error && (
            <p className="errors" role="alert">
              {error}
            </p>
          )}
          <div className="actions">
            <button type="submit" className="primary" disabled={busy || !secret.trim()}>
              {busy ? "Unlocking…" : "Unlock"}
            </button>
            <button
              type="button"
              onClick={() => {
                setUseRecovery((v) => !v);
                setSecret("");
                setError(null);
              }}
              disabled={busy}
            >
              {useRecovery ? "Use password instead" : "Use recovery key"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
