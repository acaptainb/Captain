//! Vault key hierarchy, domain-separated subkeys, and encrypted object store
//! (sprint item 4, doc 06 §3, decision D-045).
//!
//! Envelope encryption with vetted primitives only (RustCrypto `argon2`,
//! `aes-gcm`, `sha2`; OS randomness via `getrandom`); no custom cryptography:
//!
//! - A random 256-bit data-encryption key (DEK) protects the data; it never
//!   changes when the password changes.
//! - Domain-separated subkeys are derived from the DEK with SHA-256: one for
//!   SQLCipher whole-database encryption and one for the AEAD object store.
//! - Password path: Argon2id(password, random salt, calibrated parameters)
//!   derives a key-encryption key that wraps the DEK with AES-256-GCM.
//! - Recovery path: a separate random 256-bit recovery key (shown to the user
//!   once, to store away from the computer) also wraps the DEK.
//! - Both wrapped keys are bound (as AEAD associated data) to the format
//!   version and the exact KDF parameters, so weakening the stored parameters
//!   or swapping wrapped keys makes unlocking fail instead of silently working.
//! - Every wrap and object write uses a fresh random 96-bit nonce.
//!
//! STATUS: **not independently reviewed** (doc 06 §9 requires a qualified review).

use aes_gcm::aead::{Aead, Payload};
use aes_gcm::{Aes256Gcm, KeyInit, Nonce};
use argon2::{Algorithm, Argon2, Params, Version};
use data_encoding::{BASE32_NOPAD, BASE64};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::path::Path;
use std::time::{Duration, Instant};
use zeroize::Zeroizing;

pub const FORMAT_VERSION: u32 = 1;
pub const MIN_PASSWORD_CHARS: usize = 12;
const KEY_LEN: usize = 32;
const SALT_LEN: usize = 16;
const NONCE_LEN: usize = 12;

/// A 256-bit key that is wiped from memory when dropped.
pub type SecretKey = Zeroizing<[u8; KEY_LEN]>;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct KdfParams {
    /// Memory in KiB.
    pub m_kib: u32,
    /// Iterations.
    pub t: u32,
    /// Lanes.
    pub p: u32,
}

impl KdfParams {
    /// Floor below which a stored vault is rejected (protects against downgraded headers
    /// even before the AEAD check, and gives a clear error).
    pub const MINIMUM: KdfParams = KdfParams { m_kib: 19 * 1024, t: 2, p: 1 };
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Wrapped {
    pub nonce: String,
    pub ciphertext: String,
}

/// Public, non-secret vault metadata (salt, parameters, wrapped keys). Stored next
/// to the encrypted data; useless without the password or the recovery key.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct VaultHeader {
    pub version: u32,
    pub kdf: KdfParams,
    pub salt: String,
    pub by_password: Wrapped,
    pub by_recovery: Wrapped,
}

#[derive(Debug, PartialEq, Eq)]
pub enum VaultError {
    /// Wrong password or recovery key, or a tampered header. Deliberately one error.
    CannotUnlock,
    WeakPassword(String),
    InvalidRecoveryKey,
    Unsupported(String),
    Crypto(String),
}

impl std::fmt::Display for VaultError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            VaultError::CannotUnlock => write!(f, "the password or recovery key is not correct"),
            VaultError::WeakPassword(why) => write!(f, "password too weak: {why}"),
            VaultError::InvalidRecoveryKey => write!(f, "that is not a valid recovery key"),
            VaultError::Unsupported(why) => write!(f, "unsupported vault: {why}"),
            VaultError::Crypto(why) => write!(f, "cryptography error: {why}"),
        }
    }
}

impl std::error::Error for VaultError {}

fn random<const N: usize>() -> Result<[u8; N], VaultError> {
    let mut b = [0u8; N];
    getrandom::fill(&mut b).map_err(|e| VaultError::Crypto(format!("OS random generator: {e}")))?;
    Ok(b)
}

fn random_key() -> Result<SecretKey, VaultError> {
    Ok(Zeroizing::new(random::<KEY_LEN>()?))
}

fn derive_kek(password: &str, salt: &[u8], p: KdfParams) -> Result<SecretKey, VaultError> {
    let params = Params::new(p.m_kib, p.t, p.p, Some(KEY_LEN)).map_err(|e| VaultError::Crypto(e.to_string()))?;
    let mut out = Zeroizing::new([0u8; KEY_LEN]);
    Argon2::new(Algorithm::Argon2id, Version::V0x13, params)
        .hash_password_into(password.as_bytes(), salt, out.as_mut())
        .map_err(|e| VaultError::Crypto(e.to_string()))?;
    Ok(out)
}

/// Associated data binding a wrapped key to its purpose, version and KDF parameters.
fn aad(purpose: &str, kdf: KdfParams) -> Vec<u8> {
    format!("captain-vault|v{FORMAT_VERSION}|{purpose}|argon2id|m={}|t={}|p={}", kdf.m_kib, kdf.t, kdf.p).into_bytes()
}

fn wrap(kek: &SecretKey, dek: &SecretKey, aad: &[u8]) -> Result<Wrapped, VaultError> {
    let cipher = Aes256Gcm::new_from_slice(kek.as_ref()).map_err(|e| VaultError::Crypto(e.to_string()))?;
    let nonce = random::<NONCE_LEN>()?;
    let ct = cipher
        .encrypt(&Nonce::from(nonce), Payload { msg: dek.as_ref(), aad })
        .map_err(|_| VaultError::Crypto("encryption failed".into()))?;
    Ok(Wrapped { nonce: BASE64.encode(&nonce), ciphertext: BASE64.encode(&ct) })
}

fn unwrap(kek: &SecretKey, w: &Wrapped, aad: &[u8]) -> Result<SecretKey, VaultError> {
    let cipher = Aes256Gcm::new_from_slice(kek.as_ref()).map_err(|e| VaultError::Crypto(e.to_string()))?;
    let nonce: [u8; NONCE_LEN] = BASE64
        .decode(w.nonce.as_bytes())
        .ok()
        .and_then(|n| n.try_into().ok())
        .ok_or(VaultError::CannotUnlock)?;
    let ct = BASE64.decode(w.ciphertext.as_bytes()).map_err(|_| VaultError::CannotUnlock)?;
    let pt = Zeroizing::new(cipher.decrypt(&Nonce::from(nonce), Payload { msg: &ct, aad }).map_err(|_| VaultError::CannotUnlock)?);
    let key: [u8; KEY_LEN] = pt.as_slice().try_into().map_err(|_| VaultError::CannotUnlock)?;
    Ok(Zeroizing::new(key))
}

/// Minimal policy: length, not one repeated character. (Length beats composition rules.)
pub fn check_password(password: &str) -> Result<(), VaultError> {
    let n = password.chars().count();
    if n < MIN_PASSWORD_CHARS {
        return Err(VaultError::WeakPassword(format!("use at least {MIN_PASSWORD_CHARS} characters (you used {n})")));
    }
    let first = password.chars().next().unwrap_or_default();
    if password.chars().all(|c| c == first) {
        return Err(VaultError::WeakPassword("it repeats a single character".into()));
    }
    Ok(())
}

/// Recovery key shown as 13 groups of 4 base32 characters (256 bits).
pub fn format_recovery_key(key: &SecretKey) -> String {
    let s = BASE32_NOPAD.encode(key.as_ref());
    s.as_bytes().chunks(4).map(|c| std::str::from_utf8(c).unwrap()).collect::<Vec<_>>().join("-")
}

pub fn parse_recovery_key(text: &str) -> Result<SecretKey, VaultError> {
    let cleaned: String = text.chars().filter(|c| !c.is_whitespace() && *c != '-').collect::<String>().to_uppercase();
    let bytes = Zeroizing::new(BASE32_NOPAD.decode(cleaned.as_bytes()).map_err(|_| VaultError::InvalidRecoveryKey)?);
    let key: [u8; KEY_LEN] = bytes.as_slice().try_into().map_err(|_| VaultError::InvalidRecoveryKey)?;
    Ok(Zeroizing::new(key))
}

pub struct NewVault {
    pub header: VaultHeader,
    pub dek: SecretKey,
    /// Show once to the user; never store it next to the vault.
    pub recovery_key: String,
}

pub fn create(password: &str, kdf: KdfParams) -> Result<NewVault, VaultError> {
    check_password(password)?;
    let dek = random_key()?;
    let recovery = random_key()?;
    let salt = random::<SALT_LEN>()?;
    let kek = derive_kek(password, &salt, kdf)?;
    let header = VaultHeader {
        version: FORMAT_VERSION,
        kdf,
        salt: BASE64.encode(&salt),
        by_password: wrap(&kek, &dek, &aad("password", kdf))?,
        by_recovery: wrap(&recovery, &dek, &aad("recovery", kdf))?,
    };
    Ok(NewVault { header, dek, recovery_key: format_recovery_key(&recovery) })
}

fn check_header(h: &VaultHeader) -> Result<Vec<u8>, VaultError> {
    if h.version != FORMAT_VERSION {
        return Err(VaultError::Unsupported(format!("format version {}", h.version)));
    }
    let k = h.kdf;
    let min = KdfParams::MINIMUM;
    if k.m_kib < min.m_kib || k.t < min.t || k.p < min.p {
        return Err(VaultError::Unsupported("key-derivation parameters are below the safe minimum".into()));
    }
    BASE64.decode(h.salt.as_bytes()).map_err(|_| VaultError::CannotUnlock)
}

pub fn unlock_with_password(h: &VaultHeader, password: &str) -> Result<SecretKey, VaultError> {
    let salt = check_header(h)?;
    let kek = derive_kek(password, &salt, h.kdf)?;
    unwrap(&kek, &h.by_password, &aad("password", h.kdf))
}

pub fn unlock_with_recovery(h: &VaultHeader, recovery_key: &str) -> Result<SecretKey, VaultError> {
    check_header(h)?;
    let key = parse_recovery_key(recovery_key)?;
    unwrap(&key, &h.by_recovery, &aad("recovery", h.kdf))
}

/// New password (new salt, possibly new parameters). The DEK and the recovery key stay the same.
/// The recovery wrap is re-made because its associated data includes the KDF parameters.
pub fn change_password(h: &VaultHeader, dek: &SecretKey, recovery_key: &str, new_password: &str, kdf: KdfParams) -> Result<VaultHeader, VaultError> {
    check_password(new_password)?;
    let recovery = parse_recovery_key(recovery_key)?;
    // Prove the recovery key belongs to this vault before re-wrapping with it.
    if *unwrap(&recovery, &h.by_recovery, &aad("recovery", h.kdf))? != **dek {
        return Err(VaultError::CannotUnlock);
    }
    let salt = random::<SALT_LEN>()?;
    let kek = derive_kek(new_password, &salt, kdf)?;
    Ok(VaultHeader {
        version: FORMAT_VERSION,
        kdf,
        salt: BASE64.encode(&salt),
        by_password: wrap(&kek, dek, &aad("password", kdf))?,
        by_recovery: wrap(&recovery, dek, &aad("recovery", kdf))?,
    })
}

const OBJECT_MAGIC: &[u8; 8] = b"CAPOBJ1\0";

fn derive_subkey(dek: &SecretKey, domain: &[u8]) -> SecretKey {
    let mut hasher = Sha256::new();
    hasher.update(domain);
    hasher.update(dek.as_ref());
    let digest = hasher.finalize();
    let mut out = [0u8; KEY_LEN];
    out.copy_from_slice(&digest);
    Zeroizing::new(out)
}

/// Raw-key PRAGMA value (`x'<64-hex>'`) derived from the DEK for SQLCipher.
pub fn sqlcipher_key_hex(dek: &SecretKey) -> Zeroizing<String> {
    let sub = derive_subkey(dek, b"captain-vault-sqlcipher-v1|");
    let mut hex = String::with_capacity(2 + KEY_LEN * 2 + 1);
    hex.push_str("x'");
    for b in sub.as_ref() {
        use std::fmt::Write;
        let _ = write!(hex, "{b:02x}");
    }
    hex.push('\'');
    Zeroizing::new(hex)
}

/// Domain-separated 256-bit key for encrypting binary originals (e.g. EPUBs).
pub fn object_subkey(dek: &SecretKey) -> SecretKey {
    derive_subkey(dek, b"captain-vault-objects-v1|")
}

fn check_object_id(id: &str) -> Result<(), VaultError> {
    if id.len() == 64 && id.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f')) {
        Ok(())
    } else {
        Err(VaultError::Unsupported("object id must be a 64-char lowercase hex SHA-256".into()))
    }
}

/// Encrypts and atomically writes an object under `<objects_dir>/<id>.enc`.
pub fn save_object(objects_dir: &Path, dek: &SecretKey, id: &str, bytes: &[u8]) -> Result<(), VaultError> {
    check_object_id(id)?;
    std::fs::create_dir_all(objects_dir).map_err(|e| VaultError::Crypto(e.to_string()))?;
    let key = object_subkey(dek);
    let cipher = Aes256Gcm::new_from_slice(key.as_ref()).map_err(|e| VaultError::Crypto(e.to_string()))?;
    let nonce = random::<NONCE_LEN>()?;
    let aad = format!("captain-object|v1|{id}");
    let ct = cipher
        .encrypt(&Nonce::from(nonce), Payload { msg: bytes, aad: aad.as_bytes() })
        .map_err(|_| VaultError::Crypto("object encryption failed".into()))?;
    let mut buf = Vec::with_capacity(OBJECT_MAGIC.len() + NONCE_LEN + ct.len());
    buf.extend_from_slice(OBJECT_MAGIC);
    buf.extend_from_slice(&nonce);
    buf.extend_from_slice(&ct);
    let tmp = objects_dir.join(format!("{id}.enc.tmp"));
    let dst = objects_dir.join(format!("{id}.enc"));
    std::fs::write(&tmp, &buf).map_err(|e| VaultError::Crypto(e.to_string()))?;
    std::fs::rename(&tmp, &dst).map_err(|e| VaultError::Crypto(e.to_string()))?;
    Ok(())
}

/// Reads and authenticates an encrypted object from `<objects_dir>/<id>.enc`.
pub fn load_object(objects_dir: &Path, dek: &SecretKey, id: &str) -> Result<Option<Vec<u8>>, VaultError> {
    check_object_id(id)?;
    let path = objects_dir.join(format!("{id}.enc"));
    let buf = match std::fs::read(&path) {
        Ok(b) => b,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(VaultError::Crypto(e.to_string())),
    };
    if buf.len() < OBJECT_MAGIC.len() + NONCE_LEN || &buf[..OBJECT_MAGIC.len()] != OBJECT_MAGIC {
        return Err(VaultError::CannotUnlock);
    }
    let key = object_subkey(dek);
    let cipher = Aes256Gcm::new_from_slice(key.as_ref()).map_err(|e| VaultError::Crypto(e.to_string()))?;
    let nonce: [u8; NONCE_LEN] = buf[OBJECT_MAGIC.len()..OBJECT_MAGIC.len() + NONCE_LEN]
        .try_into()
        .map_err(|_| VaultError::CannotUnlock)?;
    let ct = &buf[OBJECT_MAGIC.len() + NONCE_LEN..];
    let aad = format!("captain-object|v1|{id}");
    let pt = cipher
        .decrypt(&Nonce::from(nonce), Payload { msg: ct, aad: aad.as_bytes() })
        .map_err(|_| VaultError::CannotUnlock)?;
    Ok(Some(pt))
}

pub fn delete_object(objects_dir: &Path, id: &str) -> Result<bool, VaultError> {
    check_object_id(id)?;
    let path = objects_dir.join(format!("{id}.enc"));
    match std::fs::remove_file(path) {
        Ok(()) => Ok(true),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(e) => Err(VaultError::Crypto(e.to_string())),
    }
}

pub const CALIBRATION_MAX_MIB: u32 = 256;

/// Chooses Argon2id parameters for this machine (doc 06 §10: measure, don't copy
/// server values). Starts at RFC 9106's second recommended option (64 MiB,
/// 4 lanes, 3 passes) and, until one derivation takes `target`, raises passes
/// to 4, then doubles memory up to 256 MiB (memory is the stronger defence
/// against GPU/ASIC guessing), then adds passes up to 10.
pub fn calibrate(target: Duration) -> Result<(KdfParams, Duration), VaultError> {
    let salt = random::<SALT_LEN>()?;
    let mut p = KdfParams { m_kib: 64 * 1024, t: 3, p: 4 };
    loop {
        let start = Instant::now();
        derive_kek("calibration-password", &salt, p)?;
        let took = start.elapsed();
        if took >= target {
            return Ok((p, took));
        }
        if p.t < 4 {
            p.t += 1;
        } else if p.m_kib < CALIBRATION_MAX_MIB * 1024 {
            p.m_kib *= 2;
        } else if p.t < 10 {
            p.t += 1;
        } else {
            return Ok((p, took));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // Light parameters keep tests fast; they are still at the enforced minimum.
    const TEST_KDF: KdfParams = KdfParams::MINIMUM;
    const PW: &str = "correct horse battery";

    #[test]
    fn create_then_unlock_with_password_and_recovery() {
        let v = create(PW, TEST_KDF).unwrap();
        assert_eq!(*unlock_with_password(&v.header, PW).unwrap(), *v.dek);
        assert_eq!(*unlock_with_recovery(&v.header, &v.recovery_key).unwrap(), *v.dek);
        // Recovery key is forgiving about case, spaces and dashes.
        let sloppy = v.recovery_key.to_lowercase().replace('-', " ");
        assert_eq!(*unlock_with_recovery(&v.header, &sloppy).unwrap(), *v.dek);
    }

    #[test]
    fn wrong_secrets_fail_with_one_opaque_error() {
        let v = create(PW, TEST_KDF).unwrap();
        assert_eq!(unlock_with_password(&v.header, "correct horse batterY"), Err(VaultError::CannotUnlock));
        let other = create(PW, TEST_KDF).unwrap();
        assert_eq!(unlock_with_recovery(&v.header, &other.recovery_key), Err(VaultError::CannotUnlock));
        assert_eq!(unlock_with_recovery(&v.header, "not-a-key"), Err(VaultError::InvalidRecoveryKey));
    }

    #[test]
    fn tampering_is_detected() {
        let v = create(PW, TEST_KDF).unwrap();
        // Raising parameters (or any change) breaks the binding: unlock fails rather than misbehaving.
        let mut h = v.header.clone();
        h.kdf.t += 1;
        assert_eq!(unlock_with_password(&h, PW), Err(VaultError::CannotUnlock));
        // Lowering below the floor is refused outright.
        let mut h = v.header.clone();
        h.kdf.m_kib = 8;
        assert!(matches!(unlock_with_password(&h, PW), Err(VaultError::Unsupported(_))));
        // Swapping wrapped keys between purposes fails.
        let mut h = v.header.clone();
        std::mem::swap(&mut h.by_password, &mut h.by_recovery);
        assert_eq!(unlock_with_password(&h, PW), Err(VaultError::CannotUnlock));
        // Flipping a ciphertext bit fails.
        let mut h = v.header.clone();
        let mut ct = BASE64.decode(h.by_password.ciphertext.as_bytes()).unwrap();
        ct[0] ^= 1;
        h.by_password.ciphertext = BASE64.encode(&ct);
        assert_eq!(unlock_with_password(&h, PW), Err(VaultError::CannotUnlock));
        // Unknown format versions are refused.
        let mut h = v.header.clone();
        h.version = 99;
        assert!(matches!(unlock_with_password(&h, PW), Err(VaultError::Unsupported(_))));
    }

    #[test]
    fn change_password_keeps_dek_and_recovery() {
        let v = create(PW, TEST_KDF).unwrap();
        let stronger = KdfParams { t: 3, ..TEST_KDF };
        let h2 = change_password(&v.header, &v.dek, &v.recovery_key, "a brand new passphrase", stronger).unwrap();
        assert_eq!(h2.kdf, stronger);
        assert_ne!(h2.salt, v.header.salt);
        assert_eq!(*unlock_with_password(&h2, "a brand new passphrase").unwrap(), *v.dek);
        assert_eq!(unlock_with_password(&h2, PW), Err(VaultError::CannotUnlock));
        assert_eq!(*unlock_with_recovery(&h2, &v.recovery_key).unwrap(), *v.dek);
        let other = create(PW, TEST_KDF).unwrap();
        assert_eq!(change_password(&v.header, &v.dek, &other.recovery_key, "another passphrase!", TEST_KDF).unwrap_err(), VaultError::CannotUnlock);
    }

    #[test]
    fn fresh_randomness_everywhere() {
        let a = create(PW, TEST_KDF).unwrap();
        let b = create(PW, TEST_KDF).unwrap();
        assert_ne!(*a.dek, *b.dek);
        assert_ne!(a.header.salt, b.header.salt);
        assert_ne!(a.header.by_password.nonce, a.header.by_recovery.nonce);
        assert_ne!(a.recovery_key, b.recovery_key);
        assert_eq!(a.recovery_key.len(), 13 * 4 + 12);
    }

    #[test]
    fn password_policy_and_header_round_trip() {
        assert!(matches!(create("short", TEST_KDF), Err(VaultError::WeakPassword(_))));
        assert!(matches!(create("aaaaaaaaaaaaaaaa", TEST_KDF), Err(VaultError::WeakPassword(_))));
        let v = create(PW, TEST_KDF).unwrap();
        let json = serde_json::to_string(&v.header).unwrap();
        assert!(!json.contains(&v.recovery_key));
        let back: VaultHeader = serde_json::from_str(&json).unwrap();
        assert_eq!(*unlock_with_password(&back, PW).unwrap(), *v.dek);
    }

    /// Measurement for the decision record (doc 06 §10). Run with:
    /// cargo test --release --lib measure_kdf -- --ignored --nocapture
    #[test]
    #[ignore]
    fn measure_kdf() {
        for ms in [250u64, 500, 1000] {
            let (p, took) = calibrate(Duration::from_millis(ms)).unwrap();
            println!("target {ms} ms -> m={} MiB t={} p={} took {:?}", p.m_kib / 1024, p.t, p.p, took);
        }
    }

    #[test]
    fn calibration_meets_the_target_or_the_cap() {
        let (p, took) = calibrate(Duration::from_millis(250)).unwrap();
        assert_eq!(p.p, 4);
        assert!([64, 128, 256].contains(&(p.m_kib / 1024)), "m={} KiB", p.m_kib);
        assert!(p.t >= 3);
        let capped = p.m_kib == CALIBRATION_MAX_MIB * 1024 && p.t == 10;
        assert!(took >= Duration::from_millis(250) || capped, "{p:?} took {took:?}");
    }

    #[test]
    fn subkeys_are_distinct_and_object_store_encrypts_and_authenticates() {
        let a = create(PW, TEST_KDF).unwrap();
        let b = create(PW, TEST_KDF).unwrap();
        assert_ne!(&sqlcipher_key_hex(&a.dek)[2..66], data_encoding::HEXLOWER.encode(object_subkey(&a.dek).as_ref()));
        let dir = std::env::temp_dir().join(format!("captain-obj-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let id = "a".repeat(64);
        let secret = b"TOP-SECRET-EPUB-BYTES";
        save_object(&dir, &a.dek, &id, secret).unwrap();
        let disk = std::fs::read(dir.join(format!("{id}.enc"))).unwrap();
        assert!(!disk.windows(secret.len()).any(|w| w == secret), "plaintext must not appear on disk");
        assert_eq!(load_object(&dir, &a.dek, &id).unwrap().as_deref(), Some(&secret[..]));
        assert_eq!(load_object(&dir, &b.dek, &id).unwrap_err(), VaultError::CannotUnlock);
        // Swapping id breaks AAD binding.
        let other_id = "b".repeat(64);
        std::fs::copy(dir.join(format!("{id}.enc")), dir.join(format!("{other_id}.enc"))).unwrap();
        assert_eq!(load_object(&dir, &a.dek, &other_id).unwrap_err(), VaultError::CannotUnlock);
        assert!(matches!(save_object(&dir, &a.dek, "../evil", b"x"), Err(VaultError::Unsupported(_))));
        assert!(delete_object(&dir, &id).unwrap());
        assert_eq!(load_object(&dir, &a.dek, &id).unwrap(), None);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
