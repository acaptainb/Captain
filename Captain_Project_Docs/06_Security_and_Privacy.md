# 06 — Security and Privacy

## 1. Security objective

Protect personal books, documents, notes, journals, conversations, code, market research, and progress data against unauthorized access to files at rest. Make the local application difficult to misuse, but do not promise absolute security. A compromised or unlocked operating system can expose data to malware, keyloggers, malicious processes, or an attacker with sufficient privileges.

Security is a product requirement and must be designed before bulk data import.

## 2. Threat model

Primary threats:
- Someone copies the database or user vault from disk.
- Someone accesses the Windows user account while Captain is locked.
- A backup or export is lost.
- A model/runtime or document parser processes malicious files.
- A module accesses data it should not see (especially MINDSCAPE journal content).
- A secret or key leaks through logs, crash reports, frontend state, or repository files.
- A malicious or compromised plugin/network connector exfiltrates data.
- A corrupt process or power loss interrupts a write/import.

Out of scope for a first personal release (must be stated clearly):
- Protection against a fully compromised OS while Captain is unlocked.
- Guaranteed prevention of memory scraping by an administrator/kernel-level attacker.
- Formal certification or independent security audit.
- Perfect protection against every side-channel or physical attack.

## 3. Cryptographic design

### 3.1 Do not encrypt the whole database with RSA

RSA is not the appropriate bulk data-encryption mechanism. Use authenticated symmetric encryption for database/files and public-key cryptography only where a specific key-exchange, sharing, or signature use case justifies it.

### 3.2 Recommended envelope-encryption model

- Generate a random Data Encryption Key (DEK) using a cryptographically secure random generator.
- Encrypt data using an authenticated cipher such as AES-256-GCM (or another reviewed AEAD construction selected by implementation review).
- Derive a Key Encryption Key (KEK) from the user's master password using Argon2id with a unique random salt and calibrated parameters.
- Use the KEK to wrap/protect the DEK.
- Store salts, nonces, KDF parameters, algorithm/version identifiers, and wrapped keys—not the plaintext master password or DEK.
- Use distinct nonces according to the chosen cipher's requirements; never reuse AES-GCM nonces with the same key.
- Design a versioned key-rotation and migration procedure before release.

### 3.3 Database and file protection

Evaluate a vetted encrypted SQLite implementation such as SQLCipher for database-at-rest protection and confirm its licensing/build requirements. Alternatively, evaluate a reviewed architecture with encrypted database pages and encrypted object storage. FTS/vector indexes, WAL files, journals, temporary files, thumbnails, exports, and backups must be included in the threat model; encrypting only the main database file is insufficient.

Large originals and attachments should use chunked authenticated encryption or a vetted encrypted object-store design. Do not invent custom cryptography.

### 3.4 Master password and additional factors

- Master password is never stored in plaintext.
- Argon2id parameters are benchmarked on target machines and recorded with each vault.
- Optional Windows Hello/OS-protected key wrapping can improve convenience but does not replace the master password's recovery role.
- A separate TOTP/security-key factor may be offered as additional protection.
- Do not use a password that changes predictably by weekday/date as the security mechanism. Predictable calendar transformations do not create a strong independent factor and risk lockout.
- Provide a recovery key/backup mechanism stored separately from the encrypted vault. Explain that losing both master password and recovery material may make data unrecoverable.

## 4. Authentication and locking

- Initial setup creates a vault and recovery material.
- Unlock requires the configured master secret and optional second factor.
- Auto-lock after user-configurable inactivity.
- Reauthentication for sensitive exports, key changes, recovery, and security settings.
- Lock screen hides private previews and notifications.
- Provide emergency/manual lock shortcut.
- Do not display private MINDSCAPE content in OS notifications by default.

## 5. Data isolation and permissions

- MINDSCAPE personal memory/journal is private by default.
- Fictional scenario memory is separate from real-person/personal memory.
- General research assistant cannot search MINDSCAPE unless explicitly granted for that query/session.
- Modules receive only the services and data scopes they require.
- Tauri capabilities should be least-privilege and separated by window/module where practical.
- Do not expose unrestricted shell, arbitrary filesystem, or network access to the frontend.
- Background workers receive scoped file handles/paths and limited permissions.

## 6. Logs, telemetry, and secrets

- No analytics or telemetry by default.
- Logs redact prompts, document contents, personal names, tokens, secrets, and full file paths where practical.
- API keys are development secrets only and must not be included in frontend bundles or release artifacts.
- Use OS credential storage for optional connector credentials.
- Diagnostic export requires user review and redacts sensitive information.
- Crash dumps should not automatically include plaintext vault contents.

## 7. Import and execution safety

- Treat PDFs, EPUBs, office files, HTML, images, code repositories, model files, and network responses as untrusted input.
- Validate type, size, path, and decompression limits.
- Avoid path traversal and archive extraction vulnerabilities.
- Run parsers and OCR in constrained worker processes where appropriate.
- Do not execute imported scripts automatically.
- Untrusted code submissions must not execute in the main app process. Use an OS-level sandbox/container/isolated runner with CPU, memory, time, filesystem, and network controls. A simple child process is not a security sandbox.
- Make compilation/execution opt-in and show the environment used.

## 8. Backup and recovery

- Encrypted backups with versioning and integrity checks.
- Backup before destructive migrations or bulk deletion.
- Restore wizard with a dry-run/validation step where possible.
- Periodic restore test is part of QA.
- Recovery materials are not stored inside the same directory as the only encrypted copy.
- Explain whether metadata required to locate/unlock a vault is encrypted or public.

## 9. Security verification checklist

- Master password is never logged or stored in plaintext.
- Database, WAL/journal files, object store, exports, and backups are considered.
- No predictable date-based password scheme.
- Password KDF is Argon2id or a reviewed equivalent with calibrated parameters.
- Encryption uses vetted authenticated encryption.
- Key/nonce handling reviewed by a qualified engineer.
- Lock/unlock, wrong password, interrupted write, key rotation, recovery, and backup restore tested.
- MINDSCAPE data isolation tested.
- Tauri capabilities audited.
- Import parsers and code runner treated as attack surfaces.
- Security claims reviewed before publication.

## 10. Reference

Use RFC 9106 (Argon2) as a design reference. Final implementation parameters must be measured and reviewed; do not blindly copy server-oriented RFC examples onto a 16 GB laptop. Select parameters appropriate to the local threat model, latency, and memory budget.
