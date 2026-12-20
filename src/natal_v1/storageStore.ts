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
    path.resolve(rootDir, 'data', 'career_intelligence'),
    path.resolve(rootDir, 'data', 'asset_capability')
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

export interface SectionReportLockState {
  love: boolean;
  career: boolean;
  asset: boolean;
}

const REPORT_DIR_BY_SECTION: Record<GatedSectionKey, string> = {
  love: 'romance_compatibility',
  career: 'career_intelligence',
  asset: 'asset_capability'
};

function fileHasSuccessfulSavedReport(filePath: string): boolean {
  if (!fs.existsSync(filePath)) return false;
  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    const parsed = JSON.parse(raw || '{}');
    const reports = parsed?.reports;
    if (!reports || typeof reports !== 'object') return false;
    return Object.values(reports).some(
      entry => Boolean(entry && typeof entry === 'object' && (entry as any).success === true)
    );
  } catch {
    return false;
  }
}

export function readSectionReportLocksForPerson(
  rootDir: string,
  personId: string
): SectionReportLockState {
  const code = sanitizeProfileCode(personId);
  const locks: SectionReportLockState = { love: false, career: false, asset: false };
  (['love', 'career', 'asset'] as GatedSectionKey[]).forEach(section => {
    const baseDir = path.resolve(rootDir, 'data', REPORT_DIR_BY_SECTION[section]);
    const filePath = path.resolve(baseDir, `${code}.json`);
    if (filePath.startsWith(baseDir + path.sep) && fileHasSuccessfulSavedReport(filePath)) {
      locks[section] = true;
    }
  });
  return locks;
}

export function readAllSectionReportLocks(rootDir: string): Record<string, SectionReportLockState> {
  const result: Record<string, SectionReportLockState> = {};
  (['love', 'career', 'asset'] as GatedSectionKey[]).forEach(section => {
    const baseDir = path.resolve(rootDir, 'data', REPORT_DIR_BY_SECTION[section]);
    if (!fs.existsSync(baseDir)) return;
    let files: string[] = [];
    try {
      files = fs.readdirSync(baseDir);
    } catch {
      return;
    }
    for (const file of files) {
      if (!file.toLowerCase().endsWith('.json')) continue;
      const code = file.slice(0, -5).replace(/[^a-zA-Z0-9_-]/g, '').toUpperCase();
      if (!code) continue;
      const filePath = path.resolve(baseDir, file);
      if (filePath.startsWith(baseDir + path.sep) && fileHasSuccessfulSavedReport(filePath)) {
        if (!result[code]) {
          result[code] = { love: false, career: false, asset: false };
        }
        result[code][section] = true;
      }
    }
  });
  return result;
}

export function readEffectiveSectionRunGates(rootDir: string): {
  gates: Record<string, SectionRunGateState>;
  locks: Record<string, SectionReportLockState>;
} {
  const rawGates = readAllSectionRunGates(rootDir);
  const locks = readAllSectionReportLocks(rootDir);
  const gates: Record<string, SectionRunGateState> = {};
  for (const [code, entry] of Object.entries(rawGates)) {
    const lock = locks[code];
    gates[code] = {
      love: lock?.love ? false : entry.love === true,
      career: lock?.career ? false : entry.career === true,
      asset: lock?.asset ? false : entry.asset === true,
      updatedAt: entry.updatedAt
    };
  }
  return { gates, locks };
}

export class SectionReportLockedError extends Error {
  public readonly statusCode = 409;
  public readonly section: GatedSectionKey;
  public readonly personId: string;

  constructor(personId: string, section: GatedSectionKey) {
    const label = section === 'love' ? 'Love' : section === 'career' ? 'Career' : 'Asset';
    super(`A saved ${label} report already exists for ${personId}. Delete the saved report first to re-enable generation.`);
    this.name = 'SectionReportLockedError';
    this.personId = personId;
    this.section = section;
  }
}

export function setSectionRunGate(
  rootDir: string,
  personId: string,
  patch: Partial<Pick<SectionRunGateState, GatedSectionKey>>
): {
  personId: string;
  gate: SectionRunGateState;
  gates: Record<string, SectionRunGateState>;
  locks: Record<string, SectionReportLockState>;
} {
  const code = sanitizeProfileCode(personId);
  const personLocks = readSectionReportLocksForPerson(rootDir, code);
  for (const section of ['love', 'career', 'asset'] as GatedSectionKey[]) {
    if (patch[section] === true && personLocks[section]) {
      throw new SectionReportLockedError(code, section);
    }
  }

  const gates = readAllSectionRunGates(rootDir);
  const prev = gates[code] || createDefaultRunGateState();
  const next: SectionRunGateState = {
    love: personLocks.love ? false : typeof patch.love === 'boolean' ? patch.love : prev.love,
    career: personLocks.career ? false : typeof patch.career === 'boolean' ? patch.career : prev.career,
    asset: personLocks.asset ? false : typeof patch.asset === 'boolean' ? patch.asset : prev.asset,
    updatedAt: new Date().toISOString()
  };
  gates[code] = next;
  writeRunGatesFile(rootDir, gates);
  const effective = readEffectiveSectionRunGates(rootDir);
  return {
    personId: code,
    gate: effective.gates[code] || next,
    gates: effective.gates,
    locks: effective.locks
  };
}
