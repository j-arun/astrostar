import {
  isChartSignature001ME,
  VARGA_CHARTS_001ME,
  type VargaChartDef
} from '../data/vargaAndStrengthData';
import type { NatalPersonProfileInput, NatalPlacementRow, NatalV1EnrichmentInput } from '../services/natalDashaPromiseEngine';
import { cleanNatalPlanetName, cleanNatalSignName, getSignIdxFromAny } from '../services/natalDashaPromiseEngine';

export interface V2PlanetEntry {
  key: string;
  name: string;
  shortCode: string;
  signIndex: number;
  signName: string;
  house: number;
  degree: string;
  nakshatra: string;
  pada: number | null;
  isRetrograde: boolean;
  isLagna: boolean;
}

export interface V2DivisionalChartModel {
  code: string;
  orderNum: number;
  name: string;
  focusLabel: string;
  lagnaSignIndex: number;
  lagnaSignName: string;
  lagnaDegree: string;
  entries: V2PlanetEntry[];
  /** Sign index (1..12) -> entries occupying that sign */
  bySign: Record<number, V2PlanetEntry[]>;
}

export const SOUTH_INDIAN_GRID_CELLS: ReadonlyArray<{
  r: number;
  c: number;
  signIndex: number;
  shortSign: string;
  fullSign: string;
}> = [
  { r: 0, c: 0, signIndex: 12, shortSign: 'Pis', fullSign: 'Pisces' },
  { r: 0, c: 1, signIndex: 1, shortSign: 'Ari', fullSign: 'Aries' },
  { r: 0, c: 2, signIndex: 2, shortSign: 'Tau', fullSign: 'Taurus' },
  { r: 0, c: 3, signIndex: 3, shortSign: 'Gem', fullSign: 'Gemini' },
  { r: 1, c: 0, signIndex: 11, shortSign: 'Aqu', fullSign: 'Aquarius' },
  { r: 1, c: 3, signIndex: 4, shortSign: 'Can', fullSign: 'Cancer' },
  { r: 2, c: 0, signIndex: 10, shortSign: 'Cap', fullSign: 'Capricorn' },
  { r: 2, c: 3, signIndex: 5, shortSign: 'Leo', fullSign: 'Leo' },
  { r: 3, c: 0, signIndex: 9, shortSign: 'Sag', fullSign: 'Sagittarius' },
  { r: 3, c: 1, signIndex: 8, shortSign: 'Sco', fullSign: 'Scorpio' },
  { r: 3, c: 2, signIndex: 7, shortSign: 'Lib', fullSign: 'Libra' },
  { r: 3, c: 3, signIndex: 6, shortSign: 'Vir', fullSign: 'Virgo' }
];

const VARGA_META: Record<string, { name: string; focus: string }> = {
  D1: { name: 'Rashi', focus: 'Life Blueprint' },
  D2: { name: 'Hora', focus: 'Wealth & Resources' },
  D3: { name: 'Drekkana', focus: 'Courage & Siblings' },
  D4: { name: 'Chaturthamsa', focus: 'Home & Property' },
  D5: { name: 'Panchamsa', focus: 'Fame & Authority' },
  D6: { name: 'Shashtamsa', focus: 'Health & Obstacles' },
  D7: { name: 'Saptamsa', focus: 'Progeny & Creativity' },
  D8: { name: 'Ashtamsa', focus: 'Longevity & Change' },
  D9: { name: 'Navamsa', focus: 'Marriage & Dharma' },
  D10: { name: 'Dasamsa', focus: 'Career & Status' },
  D11: { name: 'Ekadasamsa', focus: 'Gains & Networks' },
  D12: { name: 'Dwadasamsa', focus: 'Parents & Lineage' },
  D16: { name: 'Shodasamsa', focus: 'Comforts & Vehicles' },
  D20: { name: 'Vimsamsa', focus: 'Spiritual Practice' },
  D24: { name: 'Chaturvimsamsa', focus: 'Education & Wisdom' },
  D27: { name: 'Saptavimsamsa', focus: 'Strength & Stamina' },
  D30: { name: 'Trimsamsa', focus: 'Challenges & Karma' },
  D40: { name: 'Khavedamsa', focus: 'Maternal Legacy' },
  D45: { name: 'Akshavedamsa', focus: 'Paternal Legacy' },
  D60: { name: 'Shashtiamsa', focus: 'Past Karma Root' },
  D81: { name: 'Navanavamsa', focus: 'Subtle Dharma' },
  D108: { name: 'Ashtottaramsa', focus: 'Higher Alignment' },
  D144: { name: 'Dwadasamsa-12', focus: 'Deep Ancestry' }
};

const SHORT_CODE_MAP: Record<string, string> = {
  Lagna: 'Asc',
  Sun: 'Su',
  Moon: 'Mo',
  Mars: 'Ma',
  Mercury: 'Me',
  Jupiter: 'Ju',
  Venus: 'Ve',
  Saturn: 'Sa',
  Rahu: 'Ra',
  Ketu: 'Ke'
};

function parseVargaOrder(code: string): number {
  const m = code.match(/\d+/);
  return m ? parseInt(m[0], 10) : 999;
}

function emptyBySign(): Record<number, V2PlanetEntry[]> {
  const map: Record<number, V2PlanetEntry[]> = {};
  for (let i = 1; i <= 12; i++) map[i] = [];
  return map;
}

function buildFromPlacements(
  code: 'D1' | 'D9',
  rows: NatalPlacementRow[],
  fallbackLagna: string
): V2DivisionalChartModel {
  const filtered = rows.filter(r => r.chart_type === code);
  const lagnaRow = filtered.find(r => cleanNatalPlanetName(r.body_name) === 'Lagna');
  const lagnaSignIndex = getSignIdxFromAny(lagnaRow?.rashi_name || fallbackLagna, 9);
  const lagnaSignName = cleanNatalSignName(lagnaRow?.rashi_name || fallbackLagna) || 'Sagittarius';
  const meta = VARGA_META[code];

  const bySign = emptyBySign();
  const entries: V2PlanetEntry[] = filtered.map((row, idx) => {
    const cleanName = cleanNatalPlanetName(row.body_name) || row.body_name;
    const isLagna = cleanName === 'Lagna';
    const signIndex = getSignIdxFromAny(row.rashi_name, lagnaSignIndex);
    const signName = cleanNatalSignName(row.rashi_name) || row.rashi_name;
    const house = ((signIndex - lagnaSignIndex + 12) % 12) + 1;
    const entry: V2PlanetEntry = {
      key: `${code}-${cleanName}-${idx}`,
      name: cleanName,
      shortCode: SHORT_CODE_MAP[cleanName] || cleanName.slice(0, 2),
      signIndex,
      signName,
      house,
      degree: row.degree_sputa || '',
      nakshatra: row.nakshatra_name ? row.nakshatra_name.split(' (')[0].trim() : '',
      pada: row.pada ?? null,
      isRetrograde: Boolean(row.is_retrograde),
      isLagna
    };
    bySign[signIndex].push(entry);
    return entry;
  });

  // Sort entries cleanly: Lagna first, then house 1..12
  entries.sort((a, b) => (a.isLagna ? -1 : b.isLagna ? 1 : a.house - b.house));

  return {
    code,
    orderNum: parseVargaOrder(code),
    name: meta.name,
    focusLabel: meta.focus,
    lagnaSignIndex,
    lagnaSignName,
    lagnaDegree: lagnaRow?.degree_sputa || '',
    entries,
    bySign
  };
}

function buildFromVargaDef(def: VargaChartDef): V2DivisionalChartModel {
  const code = def.code.toUpperCase();
  const lagnaSignIndex = getSignIdxFromAny(def.lagnaSign, 1);
  const lagnaSignName = cleanNatalSignName(def.lagnaSign) || def.lagnaSign;
  const meta = VARGA_META[code] || { name: def.name || code, focus: def.name || 'Divisional Chart' };
  const bySign = emptyBySign();

  const entries: V2PlanetEntry[] = [
    {
      key: `${code}-Lagna`,
      name: 'Lagna',
      shortCode: 'Asc',
      signIndex: lagnaSignIndex,
      signName: lagnaSignName,
      house: 1,
      degree: def.lagnaDeg || '',
      nakshatra: '',
      pada: null,
      isRetrograde: false,
      isLagna: true
    }
  ];
  bySign[lagnaSignIndex].push(entries[0]);

  for (const hObj of def.houses || []) {
    const signIndex = getSignIdxFromAny(hObj.sign, ((lagnaSignIndex - 1 + (hObj.house - 1)) % 12) + 1);
    const signName = cleanNatalSignName(hObj.sign) || hObj.sign;
    const house = ((signIndex - lagnaSignIndex + 12) % 12) + 1;

    for (const rawPlanet of hObj.planets || []) {
      const token = String(rawPlanet).trim();
      if (!token) continue;
      const degMatch = token.match(/(\d+°\s*\d+'(?:\s*\d+")?)/);
      const isRetro = /\(R\)|\bR\b|retro/i.test(token);
      const nameOnly = token
        .replace(/(\d+°\s*\d+'(?:\s*\d+")?)/g, '')
        .replace(/\(R\)|retro/gi, '')
        .trim();
      const cleanName = cleanNatalPlanetName(nameOnly) || nameOnly;
      if (!cleanName || cleanName === 'Lagna') continue;

      const entry: V2PlanetEntry = {
        key: `${code}-${cleanName}-${house}-${entries.length}`,
        name: cleanName,
        shortCode: SHORT_CODE_MAP[cleanName] || cleanName.slice(0, 2),
        signIndex,
        signName,
        house,
        degree: degMatch ? degMatch[1] : '',
        nakshatra: '',
        pada: null,
        isRetrograde: isRetro,
        isLagna: false
      };
      entries.push(entry);
      bySign[signIndex].push(entry);
    }
  }

  return {
    code,
    orderNum: parseVargaOrder(code),
    name: meta.name,
    focusLabel: meta.focus,
    lagnaSignIndex,
    lagnaSignName,
    lagnaDegree: def.lagnaDeg || '',
    entries,
    bySign
  };
}

/**
 * Builds the complete ordered list of divisional charts available for the active profile.
 * Never leaks 001ME's fallback vargas to a different profile.
 */
export function buildV2DivisionalCharts(params: {
  profile: NatalPersonProfileInput;
  placements: NatalPlacementRow[];
  enrichment?: NatalV1EnrichmentInput;
}): V2DivisionalChartModel[] {
  const { profile, placements, enrichment } = params;
  const chartMap = new Map<string, V2DivisionalChartModel>();

  // Always include D1 and D9 from placements
  const d1Rows = placements.filter(p => p.chart_type === 'D1');
  if (d1Rows.length > 0) {
    chartMap.set('D1', buildFromPlacements('D1', placements, profile.birth_lagna));
  }
  const d9Rows = placements.filter(p => p.chart_type === 'D9');
  if (d9Rows.length > 0) {
    chartMap.set('D9', buildFromPlacements('D9', placements, profile.birth_lagna));
  }

  // Pull divisional vargas from enrichment (or 001ME reference ONLY for 001ME's signature)
  const d1ForSig = d1Rows.map(p => ({ body_name: p.body_name, rashi_name: p.rashi_name }));
  const lagnaRow = d1Rows.find(r => cleanNatalPlanetName(r.body_name) === 'Lagna');
  const moonRow = d1Rows.find(r => cleanNatalPlanetName(r.body_name) === 'Moon');
  const lagnaIdx = getSignIdxFromAny(lagnaRow?.rashi_name || profile.birth_lagna, 9);
  const moonIdx = getSignIdxFromAny(moonRow?.rashi_name || profile.birth_rashi, 8);
  const sourceVargas: Record<string, VargaChartDef> | undefined =
    enrichment?.vargas && Object.keys(enrichment.vargas).length > 0
      ? enrichment.vargas
      : isChartSignature001ME(lagnaIdx, moonIdx, d1ForSig)
      ? VARGA_CHARTS_001ME
      : undefined;

  if (sourceVargas) {
    for (const [key, def] of Object.entries(sourceVargas)) {
      const code = (def?.code || key).toUpperCase();
      if (chartMap.has(code)) continue;
      chartMap.set(code, buildFromVargaDef({ ...def, code }));
    }
  }

  return Array.from(chartMap.values()).sort((a, b) => a.orderNum - b.orderNum);
}
