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

function getLabelsPath(rootDir: string): string {
  return path.resolve(rootDir, 'data', 'natal_v1_labels.json');
}

function getRunGatesPath(rootDir: string): string {
  return path.resolve(rootDir, 'data', 'natal_v1_run_gates.json');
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

export function cleanupPersonReportArtifacts(rootDir: string, personId: string): void {
  const code = sanitizeProfileCode(personId);
  const dirs = [
    path.resolve(rootDir, 'data', 'life_histories'),
    path.resolve(rootDir, 'data', 'romance_compatibility'),
    path.resolve(rootDir, 'data', 'career_intelligence')
  ];
  for (const baseDir of dirs) {
    const targetPath = path.resolve(baseDir, `${code}.json`);
    if (targetPath.startsWith(baseDir + path.sep) && fs.existsSync(targetPath)) {
      try {
        fs.unlinkSync(targetPath);
      } catch {}
    }
  }
}

export function deleteNatalV1Record(rootDir: string, profileCode: string): boolean {
  const code = sanitizeProfileCode(profileCode);
  let deletedAnything = false;

  const dumpsDir = getDumpsDir(rootDir);
  const absPath = path.resolve(dumpsDir, `${code}.txt`);
  if (absPath.startsWith(dumpsDir + path.sep) && fs.existsSync(absPath)) {
    fs.unlinkSync(absPath);
    deletedAnything = true;
  }

  const labels = readLabelsFile(rootDir);
  if (labels[code]) {
    delete labels[code];
    writeLabelsFile(rootDir, labels);
    deletedAnything = true;
  }

  const reg = readPrivateLinkRegistry(rootDir);
  if (reg[code]) {
    delete reg[code];
    ensureStorageDirs(rootDir);
    fs.writeFileSync(getRegistryPath(rootDir), JSON.stringify(reg, null, 2), 'utf-8');
    deletedAnything = true;
  }

  const gates = readAllSectionRunGates(rootDir);
  if (gates[code]) {
    delete gates[code];
    writeRunGatesFile(rootDir, gates);
    deletedAnything = true;
  }

  cleanupPersonReportArtifacts(rootDir, code);
  return deletedAnything;
}

function readLabelsFile(rootDir: string): Record<string, string> {
  const labelsPath = getLabelsPath(rootDir);
  if (!fs.existsSync(labelsPath)) return {};
  try {
    const raw = fs.readFileSync(labelsPath, 'utf-8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeLabelsFile(rootDir: string, labels: Record<string, string>): void {
  ensureStorageDirs(rootDir);
  fs.writeFileSync(getLabelsPath(rootDir), JSON.stringify(labels, null, 2), 'utf-8');
}

export function readAllSymbolicLabels(rootDir: string): Record<string, string> {
  const merged: Record<string, string> = {
    '001ME': 'ME'
  };
  const reg = readPrivateLinkRegistry(rootDir);
  for (const [code, rec] of Object.entries(reg)) {
    const lbl = String(rec?.referenceLabel || '').trim();
    if (lbl && lbl !== code) {
      merged[code] = lbl;
    }
  }
  const fileLabels = readLabelsFile(rootDir);
  for (const [id, lbl] of Object.entries(fileLabels)) {
    const clean = String(lbl || '').trim();
    if (clean) {
      merged[id] = clean;
    } else {
      delete merged[id];
    }
  }
  return merged;
}

export function setSymbolicLabel(
  rootDir: string,
  personId: string,
  label: string
): { personId: string; label: string; labels: Record<string, string> } {
  const code = sanitizeProfileCode(personId);
  const cleanLabel = String(label || '').trim().slice(0, 80);

  // 1. Update Natal v1 private registry if matching profile exists
  const reg = readPrivateLinkRegistry(rootDir);
  if (reg[code]) {
    reg[code] = {
      ...reg[code],
      referenceLabel: cleanLabel || code
    };
    ensureStorageDirs(rootDir);
    fs.writeFileSync(getRegistryPath(rootDir), JSON.stringify(reg, null, 2), 'utf-8');
  }

  // 2. Update generic UI labels store (supports 001ME and NV1-* alike; never written to .txt dumps)
  const labels = readLabelsFile(rootDir);
  if (cleanLabel) {
    labels[code] = cleanLabel;
  } else {
    delete labels[code];
  }
  writeLabelsFile(rootDir, labels);

  return {
    personId: code,
    label: cleanLabel,
    labels: readAllSymbolicLabels(rootDir)
  };
}

export type GatedSectionKey = 'love' | 'career' | 'asset';

export interface SectionRunGateState {
  love: boolean;
  career: boolean;
  asset: boolean;
  updatedAt?: string;
}

export function createDefaultRunGateState(): SectionRunGateState {
  return {
    love: false,
    career: false,
    asset: false
  };
}

function writeRunGatesFile(rootDir: string, gates: Record<string, SectionRunGateState>): void {
  ensureStorageDirs(rootDir);
  fs.writeFileSync(getRunGatesPath(rootDir), JSON.stringify(gates, null, 2), 'utf-8');
}

export function readAllSectionRunGates(rootDir: string): Record<string, SectionRunGateState> {
  const gatesPath = getRunGatesPath(rootDir);
  if (!fs.existsSync(gatesPath)) return {};
  try {
    const raw = fs.readFileSync(gatesPath, 'utf-8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const normalized: Record<string, SectionRunGateState> = {};
    for (const [key, val] of Object.entries(parsed)) {
      if (!val || typeof val !== 'object') continue;
      const entry = val as Partial<SectionRunGateState>;
      const safeKey = String(key).replace(/[^a-zA-Z0-9_-]/g, '').toUpperCase();
      if (!safeKey) continue;
      normalized[safeKey] = {
        love: entry.love === true,
        career: entry.career === true,
        asset: entry.asset === true,
        updatedAt: typeof entry.updatedAt === 'string' ? entry.updatedAt : undefined
      };
    }
    return normalized;
  } catch {
    return {};
  }
}

export function setSectionRunGate(
  rootDir: string,
  personId: string,
  patch: Partial<Pick<SectionRunGateState, GatedSectionKey>>
): { personId: string; gate: SectionRunGateState; gates: Record<string, SectionRunGateState> } {
  const code = sanitizeProfileCode(personId);
  const gates = readAllSectionRunGates(rootDir);
  const prev = gates[code] || createDefaultRunGateState();
  const next: SectionRunGateState = {
    love: typeof patch.love === 'boolean' ? patch.love : prev.love,
    career: typeof patch.career === 'boolean' ? patch.career : prev.career,
    asset: typeof patch.asset === 'boolean' ? patch.asset : prev.asset,
    updatedAt: new Date().toISOString()
  };
  gates[code] = next;
  writeRunGatesFile(rootDir, gates);
  return {
    personId: code,
    gate: next,
    gates
  };
}
