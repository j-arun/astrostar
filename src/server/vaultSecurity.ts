import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import QRCode from 'qrcode';

export interface EncryptedBlob {
  v: 1;
  iv: string; // base64
  tag: string; // base64
  ct: string; // base64
}

export interface ProfileVaultRecord {
  personId: string;
  enabled: boolean;
  /** Encrypted Base32 TOTP secret (wrapped with profile DEK) */
  totpSecretEnc: EncryptedBlob;
  /** Pending enrollment secret (only present while pairing before confirm) */
  pendingTotpSecretEnc?: EncryptedBlob;
  /** Scrypt hash of recovery passphrase (break-glass) */
  passphraseHash: string; // `${salt}:${hash}` hex
  /** Profile DEK wrapped with server master key */
  dekWrappedServer: EncryptedBlob;
  /** Profile DEK wrapped with key derived from recovery passphrase */
  dekWrappedPassphrase: EncryptedBlob;
  passphraseSalt: string; // hex
  createdAt: string;
  updatedAt: string;
  lastTotpStep?: number;
}

export interface UnlockSession {
  token: string;
  personId: string;
  questionId: string;
  method: 'totp' | 'passphrase';
  expiresAt: number;
}

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const TOTP_STEP_SECONDS = 30;
const UNLOCK_TTL_MS = 15 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MS = 60 * 1000;

const unlockSessions = new Map<string, UnlockSession>();
const failedAttempts = new Map<string, { count: number; lockedUntil: number }>();

export function sanitizeCode(raw: unknown): string {
  return String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '').toUpperCase();
}

export function resolveConfinedPath(baseDir: string, filename: string): string {
  const safeBase = path.resolve(baseDir);
  const resolved = path.resolve(safeBase, filename);
  if (!resolved.startsWith(safeBase + path.sep)) {
    throw new Error('Invalid file path.');
  }
  return resolved;
}

function getOrCreateMasterKey(securityDir: string): Buffer {
  const envKey = (process.env.VAULT_MASTER_KEY || '').trim();
  if (envKey.length >= 16) {
    return crypto.createHash('sha256').update(envKey, 'utf8').digest();
  }
  if (!fs.existsSync(securityDir)) {
    fs.mkdirSync(securityDir, { recursive: true });
  }
  const keyPath = resolveConfinedPath(securityDir, '.master_key');
  if (fs.existsSync(keyPath)) {
    const raw = fs.readFileSync(keyPath, 'utf8').trim();
    const buf = Buffer.from(raw, 'hex');
    if (buf.length === 32) return buf;
  }
  const generated = crypto.randomBytes(32);
  fs.writeFileSync(keyPath, generated.toString('hex'), { encoding: 'utf8', mode: 0o600 });
  return generated;
}

export function encryptBuffer(plain: Buffer, key: Buffer): EncryptedBlob {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    v: 1,
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ct: ct.toString('base64')
  };
}

export function decryptBuffer(blob: EncryptedBlob, key: Buffer): Buffer {
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(blob.iv, 'base64')
  );
  decipher.setAuthTag(Buffer.from(blob.tag, 'base64'));
  return Buffer.concat([
    decipher.update(Buffer.from(blob.ct, 'base64')),
    decipher.final()
  ]);
}

export function encryptJson(data: unknown, key: Buffer): EncryptedBlob {
  return encryptBuffer(Buffer.from(JSON.stringify(data), 'utf8'), key);
}

export function decryptJson<T = any>(blob: EncryptedBlob, key: Buffer): T {
  const plain = decryptBuffer(blob, key).toString('utf8');
  return JSON.parse(plain) as T;
}

function hashPassphrase(passphrase: string, saltHex?: string): { saltHex: string; combined: string; derivedKey: Buffer } {
  const salt = saltHex ? Buffer.from(saltHex, 'hex') : crypto.randomBytes(16);
  const derived = crypto.scryptSync(passphrase, salt, 32);
  return {
    saltHex: salt.toString('hex'),
    combined: `${salt.toString('hex')}:${derived.toString('hex')}`,
    derivedKey: derived
  };
}

export function verifyPassphrase(passphrase: string, storedCombined: string): boolean {
  const parts = String(storedCombined || '').split(':');
  if (parts.length !== 2) return false;
  const [saltHex, expectedHex] = parts;
  if (!saltHex || !expectedHex) return false;
  const salt = Buffer.from(saltHex, 'hex');
  const expected = Buffer.from(expectedHex, 'hex');
  const actual = crypto.scryptSync(passphrase, salt, expected.length);
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

function encodeBase32(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (let i = 0; i < buf.length; i++) {
    value = (value << 8) | buf[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function decodeBase32(str: string): Buffer {
  const cleaned = String(str || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (let i = 0; i < cleaned.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

function generateTotpForCounter(secretBase32: string, counter: number): string {
  const key = decodeBase32(secretBase32);
  const counterBuf = Buffer.alloc(8);
  let c = counter;
  for (let i = 7; i >= 0; i--) {
    counterBuf[i] = c & 0xff;
    c = Math.floor(c / 256);
  }
  const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, '0');
}

export function verifyTotpCode(
  secretBase32: string,
  tokenInput: string,
  lastUsedStep?: number
): { valid: boolean; matchedStep?: number } {
  const clean = String(tokenInput || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(clean)) return { valid: false };
  const nowStep = Math.floor(Date.now() / 1000 / TOTP_STEP_SECONDS);
  for (let delta = -1; delta <= 1; delta++) {
    const step = nowStep + delta;
    if (lastUsedStep !== undefined && step <= lastUsedStep) continue;
    const expected = generateTotpForCounter(secretBase32, step);
    const a = Buffer.from(clean, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return { valid: true, matchedStep: step };
    }
  }
  return { valid: false };
}

export function checkRateLimit(bucketKey: string): { allowed: boolean; retryAfterSec?: number } {
  const entry = failedAttempts.get(bucketKey);
  if (!entry) return { allowed: true };
  const now = Date.now();
  if (entry.lockedUntil > now) {
    return { allowed: false, retryAfterSec: Math.ceil((entry.lockedUntil - now) / 1000) };
  }
  if (entry.lockedUntil > 0 && entry.lockedUntil <= now) {
    failedAttempts.delete(bucketKey);
  }
  return { allowed: true };
}

export function recordAuthFailure(bucketKey: string): void {
  const now = Date.now();
  const prev = failedAttempts.get(bucketKey) || { count: 0, lockedUntil: 0 };
  const nextCount = prev.count + 1;
  failedAttempts.set(bucketKey, {
    count: nextCount,
    lockedUntil: nextCount >= MAX_FAILED_ATTEMPTS ? now + LOCKOUT_MS : 0
  });
}

export function clearAuthFailures(bucketKey: string): void {
  failedAttempts.delete(bucketKey);
}

export function getSecurityDir(rootDir: string): string {
  return path.resolve(rootDir, 'data', 'profile_security');
}

export function loadProfileVault(rootDir: string, personId: string): ProfileVaultRecord | null {
  const code = sanitizeCode(personId);
  if (!code) return null;
  const dir = getSecurityDir(rootDir);
  const filePath = resolveConfinedPath(dir, `${code}.json`);
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as ProfileVaultRecord;
  } catch {
    return null;
  }
}

export function saveProfileVault(rootDir: string, record: ProfileVaultRecord): void {
  const dir = getSecurityDir(rootDir);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const filePath = resolveConfinedPath(dir, `${sanitizeCode(record.personId)}.json`);
  fs.writeFileSync(filePath, JSON.stringify(record, null, 2), { encoding: 'utf8', mode: 0o600 });
}

export function unwrapProfileDek(rootDir: string, vault: ProfileVaultRecord): Buffer {
  const masterKey = getOrCreateMasterKey(getSecurityDir(rootDir));
  return decryptBuffer(vault.dekWrappedServer, masterKey);
}

export async function beginProfileVaultSetup(params: {
  rootDir: string;
  personId: string;
  label?: string;
  passphrase: string;
  replaceExistingWithPassphrase?: string;
}): Promise<{
  secretBase32: string;
  otpauthUrl: string;
  qrDataUrl: string;
  isRePair: boolean;
}> {
  const code = sanitizeCode(params.personId);
  if (!code) throw new Error('Invalid profile ID.');
  const passphrase = String(params.passphrase || '');
  if (passphrase.length < 8) {
    throw new Error('Recovery passphrase must be at least 8 characters long.');
  }

  const securityDir = getSecurityDir(params.rootDir);
  const masterKey = getOrCreateMasterKey(securityDir);
  const existing = loadProfileVault(params.rootDir, code);

  let dek: Buffer;
  let isRePair = false;
  let finalPassphrase = passphrase;

  if (existing && existing.enabled) {
    const checkPass = String(params.replaceExistingWithPassphrase || '');
    if (!checkPass || !verifyPassphrase(checkPass, existing.passphraseHash)) {
      throw new Error('Existing recovery passphrase is required to re-pair this profile authenticator.');
    }
    dek = decryptBuffer(existing.dekWrappedServer, masterKey);
    isRePair = true;
    finalPassphrase = passphrase.length >= 8 ? passphrase : checkPass;
  } else if (existing && !existing.enabled) {
    dek = decryptBuffer(existing.dekWrappedServer, masterKey);
  } else {
    dek = crypto.randomBytes(32);
  }

  const secretBytes = crypto.randomBytes(20);
  const secretBase32 = encodeBase32(secretBytes);
  const { saltHex, combined, derivedKey } = hashPassphrase(finalPassphrase);

  const nowIso = new Date().toISOString();
  const nextVault: ProfileVaultRecord = existing && existing.enabled
    ? {
        ...existing,
        pendingTotpSecretEnc: encryptBuffer(Buffer.from(secretBase32, 'utf8'), dek),
        updatedAt: nowIso
      }
    : {
        personId: code,
        enabled: false,
        totpSecretEnc: encryptBuffer(Buffer.from(secretBase32, 'utf8'), dek),
        passphraseHash: combined,
        dekWrappedServer: encryptBuffer(dek, masterKey),
        dekWrappedPassphrase: encryptBuffer(dek, derivedKey),
        passphraseSalt: saltHex,
        createdAt: existing?.createdAt || nowIso,
        updatedAt: nowIso
      };

  saveProfileVault(params.rootDir, nextVault);

  const issuer = 'AstroVault';
  const accountLabel = params.label ? `${code} (${params.label})` : code;
  const otpauthUrl = `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(accountLabel)}?secret=${secretBase32}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
  const qrDataUrl = await QRCode.toDataURL(otpauthUrl, {
    width: 220,
    margin: 2,
    errorCorrectionLevel: 'M'
  });

  return { secretBase32, otpauthUrl, qrDataUrl, isRePair };
}

export function confirmProfileVaultSetup(params: {
  rootDir: string;
  personId: string;
  totpCode: string;
}): { success: boolean; error?: string } {
  const code = sanitizeCode(params.personId);
  const bucket = `vault-confirm:${code}`;
  const rl = checkRateLimit(bucket);
  if (!rl.allowed) {
    return { success: false, error: `Too many attempts. Try again in ${rl.retryAfterSec}s.` };
  }

  const vault = loadProfileVault(params.rootDir, code);
  if (!vault) return { success: false, error: 'Start Authenticator setup first.' };

  const dek = unwrapProfileDek(params.rootDir, vault);
  const secretBlob = vault.pendingTotpSecretEnc || vault.totpSecretEnc;
  const secretBase32 = decryptBuffer(secretBlob, dek).toString('utf8');

  const check = verifyTotpCode(secretBase32, params.totpCode);
  if (!check.valid) {
    recordAuthFailure(bucket);
    return { success: false, error: 'That 6-digit code did not match. Check your device clock and try again.' };
  }

  clearAuthFailures(bucket);
  const nextVault: ProfileVaultRecord = {
    ...vault,
    enabled: true,
    totpSecretEnc: secretBlob,
    lastTotpStep: check.matchedStep,
    updatedAt: new Date().toISOString()
  };
  delete nextVault.pendingTotpSecretEnc;
  saveProfileVault(params.rootDir, nextVault);
  return { success: true };
}

export function verifyProfileVaultCredential(params: {
  rootDir: string;
  personId: string;
  method: 'totp' | 'passphrase';
  credential: string;
}): { valid: boolean; error?: string; vault?: ProfileVaultRecord } {
  const code = sanitizeCode(params.personId);
  const bucket = `vault-verify:${code}`;
  const rl = checkRateLimit(bucket);
  if (!rl.allowed) {
    return { valid: false, error: `Temporarily locked due to failed attempts. Retry in ${rl.retryAfterSec}s.` };
  }

  const vault = loadProfileVault(params.rootDir, code);
  if (!vault || !vault.enabled) {
    return { valid: false, error: 'Authenticator protection is not set up for this profile yet.' };
  }

  if (params.method === 'passphrase') {
    if (!verifyPassphrase(String(params.credential || ''), vault.passphraseHash)) {
      recordAuthFailure(bucket);
      return { valid: false, error: 'Incorrect recovery passphrase.' };
    }
    clearAuthFailures(bucket);
    return { valid: true, vault };
  }

  const dek = unwrapProfileDek(params.rootDir, vault);
  const secretBase32 = decryptBuffer(vault.totpSecretEnc, dek).toString('utf8');
  const check = verifyTotpCode(secretBase32, params.credential, vault.lastTotpStep);
  if (!check.valid) {
    recordAuthFailure(bucket);
    return { valid: false, error: 'Invalid or already-used 6-digit Authenticator code.' };
  }

  clearAuthFailures(bucket);
  const updated: ProfileVaultRecord = {
    ...vault,
    lastTotpStep: check.matchedStep,
    updatedAt: new Date().toISOString()
  };
  saveProfileVault(params.rootDir, updated);
  return { valid: true, vault: updated };
}

export function createUnlockSession(
  personId: string,
  questionId: string,
  method: 'totp' | 'passphrase'
): UnlockSession {
  pruneExpiredSessions();
  const token = crypto.randomBytes(32).toString('base64url');
  const session: UnlockSession = {
    token,
    personId: sanitizeCode(personId),
    questionId: String(questionId),
    method,
    expiresAt: Date.now() + UNLOCK_TTL_MS
  };
  unlockSessions.set(token, session);
  return session;
}

export function validateUnlockSession(
  bearerToken: string,
  personId: string,
  questionId: string
): UnlockSession | null {
  pruneExpiredSessions();
  const clean = String(bearerToken || '').trim();
  if (!clean) return null;
  const session = unlockSessions.get(clean);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    unlockSessions.delete(clean);
    return null;
  }
  if (session.personId !== sanitizeCode(personId) || session.questionId !== String(questionId)) {
    return null;
  }
  return session;
}

export function revokeUnlockSession(bearerToken: string): void {
  if (bearerToken) unlockSessions.delete(bearerToken);
}

export function revokeAllProfileSessions(personId: string): void {
  const code = sanitizeCode(personId);
  for (const [k, s] of unlockSessions.entries()) {
    if (s.personId === code) unlockSessions.delete(k);
  }
}

function pruneExpiredSessions(): void {
  const now = Date.now();
  for (const [k, s] of unlockSessions.entries()) {
    if (s.expiresAt <= now) unlockSessions.delete(k);
  }
}

export function listProtectedProfileIds(rootDir: string): string[] {
  const dir = getSecurityDir(rootDir);
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir)) {
    if (!entry.endsWith('.json')) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(resolveConfinedPath(dir, entry), 'utf8'));
      if (parsed?.enabled && parsed?.personId) out.push(String(parsed.personId));
    } catch {}
  }
  return out.sort();
}
