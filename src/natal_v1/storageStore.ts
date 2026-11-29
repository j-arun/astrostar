import fs from 'fs';
import path from 'path';
import { NatalV1PrivateLinkRecord } from './types';

/**
 * Strictly separates:
 *  1) PII-free LLM text dump files: <rootDir>/data/natal_v1_dumps/<profileCode>.txt
 *  2) Private app-only link registry: <rootDir>/data/natal_v1_registry.json (NEVER sent to LLM)
 */

function getDumpsDir(rootDir: string): string {
  return path.resolve(rootDir, 'data', 'natal_v1_dumps');
}

function getRegistryPath(rootDir: string): string {
  return path.resolve(rootDir, 'data', 'natal_v1_registry.json');
}

function ensureStorageDirs(rootDir: string): void {
  const dumpsDir = getDumpsDir(rootDir);
  if (!fs.existsSync(dumpsDir)) {
    fs.mkdirSync(dumpsDir, { recursive: true });
  }
  const regDir = path.dirname(getRegistryPath(rootDir));
  if (!fs.existsSync(regDir)) {
    fs.mkdirSync(regDir, { recursive: true });
  }
}

export function sanitizeProfileCode(profileCode: string): string {
  const clean = String(profileCode || '').replace(/[^a-zA-Z0-9_-]/g, '').toUpperCase();
  if (!clean) throw new Error('Invalid profileCode');
  return clean;
}

export function readPrivateLinkRegistry(rootDir: string): Record<string, NatalV1PrivateLinkRecord> {
  const regPath = getRegistryPath(rootDir);
  if (!fs.existsSync(regPath)) return {};
  try {
    const raw = fs.readFileSync(regPath, 'utf-8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveNatalV1Artifacts(params: {
  rootDir: string;
  profileCode: string;
  dumpText: string;
  privateLink: NatalV1PrivateLinkRecord;
}): { dumpFileRelativePath: string; dumpFileAbsolutePath: string } {
  const { rootDir, dumpText, privateLink } = params;
  const code = sanitizeProfileCode(params.profileCode);
  ensureStorageDirs(rootDir);

  const relPath = `data/natal_v1_dumps/${code}.txt`;
  const absPath = path.resolve(rootDir, relPath);

  // 1. Write strictly PII-free plain text file to filesystem
  fs.writeFileSync(absPath, dumpText, 'utf-8');

  // 2. Write separate internal link record (kept inside app only, never in .txt or LLM dump endpoint)
  const reg = readPrivateLinkRegistry(rootDir);
  reg[code] = {
    ...privateLink,
    profileCode: code,
    dumpFileRelativePath: relPath
  };
  fs.writeFileSync(getRegistryPath(rootDir), JSON.stringify(reg, null, 2), 'utf-8');

  return { dumpFileRelativePath: relPath, dumpFileAbsolutePath: absPath };
}

export function readNatalV1DumpFile(rootDir: string, profileCode: string): string | null {
  const code = sanitizeProfileCode(profileCode);
  const absPath = path.resolve(getDumpsDir(rootDir), `${code}.txt`);
  if (!fs.existsSync(absPath)) return null;
  return fs.readFileSync(absPath, 'utf-8');
}

export function listNatalV1PrivateLinks(rootDir: string): NatalV1PrivateLinkRecord[] {
  const reg = readPrivateLinkRegistry(rootDir);
  return Object.values(reg).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}

export function deleteNatalV1Record(rootDir: string, profileCode: string): boolean {
  const code = sanitizeProfileCode(profileCode);
  const absPath = path.resolve(getDumpsDir(rootDir), `${code}.txt`);
  if (fs.existsSync(absPath)) {
    fs.unlinkSync(absPath);
  }
  const reg = readPrivateLinkRegistry(rootDir);
  if (reg[code]) {
    delete reg[code];
    ensureStorageDirs(rootDir);
    fs.writeFileSync(getRegistryPath(rootDir), JSON.stringify(reg, null, 2), 'utf-8');
    return true;
  }
  return false;
}
