import { EphemerisBodyPosition, EphemerisSnapshotV1, VargaChartV1, VargaPlacementV1 } from './types';
import { RASHI_NAMES_V1, formatDms } from './ephemerisEngine';

export interface VargaSpecV1 {
  code: string;
  name: string;
  div: number;
}

export const VARGA_SPECS_V1: VargaSpecV1[] = [
  { code: 'D1', name: 'Rashi', div: 1 },
  { code: 'D2', name: 'Hora', div: 2 },
  { code: 'D3', name: 'Drekkana', div: 3 },
  { code: 'D4', name: 'Chaturthamsa', div: 4 },
  { code: 'D5', name: 'Panchamsa', div: 5 },
  { code: 'D6', name: 'Shashtamsa', div: 6 },
  { code: 'D7', name: 'Saptamsa', div: 7 },
  { code: 'D8', name: 'Ashtamsa', div: 8 },
  { code: 'D9', name: 'Navamsa', div: 9 },
  { code: 'D10', name: 'Dasamsa', div: 10 },
  { code: 'D11', name: 'Ekadasamsa', div: 11 },
  { code: 'D12', name: 'Dwadasamsa', div: 12 },
  { code: 'D16', name: 'Shodasamsa', div: 16 },
  { code: 'D20', name: 'Vimsamsa', div: 20 },
  { code: 'D24', name: 'Chaturvimsamsa', div: 24 },
  { code: 'D27', name: 'Nakshatramsa', div: 27 },
  { code: 'D30', name: 'Trimsamsa', div: 30 },
  { code: 'D40', name: 'Khavedamsa', div: 40 },
  { code: 'D45', name: 'Akshavedamsa', div: 45 },
  { code: 'D60', name: 'Shashtiamsa', div: 60 },
  { code: 'D81', name: 'Nava-Navamsa', div: 81 },
  { code: 'D108', name: 'Ashtottaramsa', div: 108 },
  { code: 'D144', name: 'Dwadasa-Dwadasamsa', div: 144 }
];

function wrapSign(idxZeroBased: number): number {
  return ((idxZeroBased % 12) + 12) % 12 + 1;
}

function getModalityStart(signIndex: number, movableStart: number, fixedStart: number, dualStart: number): number {
  const m = (signIndex - 1) % 3; // 0=Movable, 1=Fixed, 2=Dual
  if (m === 0) return movableStart;
  if (m === 1) return fixedStart;
  return dualStart;
}

export function computeVargaPositionForBody(
  siderealLon: number,
  vargaCode: string
): { signIndex: number; vargaDegInSign: number } {
  const sLon = ((siderealLon % 360) + 360) % 360;
  const signIndex = Math.floor(sLon / 30) + 1; // 1..12
  const deg = sLon % 30;
  const isOdd = signIndex % 2 === 1;

  const partAndRem = (div: number) => {
    const span = 30 / div;
    const idx = Math.min(div - 1, Math.floor(deg / span));
    const vargaDegInSign = ((deg - idx * span) / span) * 30;
    return { idx, vargaDegInSign };
  };

  switch (vargaCode) {
    case 'D1':
      return { signIndex, vargaDegInSign: deg };

    case 'D2': {
      const { idx, vargaDegInSign } = partAndRem(2);
      const outSign = isOdd ? (idx === 0 ? 5 : 4) : (idx === 0 ? 4 : 5);
      return { signIndex: outSign, vargaDegInSign };
    }

    case 'D3': {
      const { idx, vargaDegInSign } = partAndRem(3);
      return { signIndex: wrapSign(signIndex - 1 + idx * 4), vargaDegInSign };
    }

    case 'D4': {
      const { idx, vargaDegInSign } = partAndRem(4);
      return { signIndex: wrapSign(signIndex - 1 + idx * 3), vargaDegInSign };
    }

    case 'D5': {
      const { idx, vargaDegInSign } = partAndRem(5);
      const oddMap = [1, 11, 9, 3, 7];
      const evenMap = [2, 6, 12, 10, 8];
      return { signIndex: isOdd ? oddMap[idx] : evenMap[idx], vargaDegInSign };
    }

    case 'D6': {
      const { idx, vargaDegInSign } = partAndRem(6);
      const start = isOdd ? 1 : 7;
      return { signIndex: wrapSign(start - 1 + idx), vargaDegInSign };
    }

    case 'D7': {
      const { idx, vargaDegInSign } = partAndRem(7);
      const start = isOdd ? signIndex : wrapSign(signIndex - 1 + 6);
      return { signIndex: wrapSign(start - 1 + idx), vargaDegInSign };
    }

    case 'D8': {
      const { idx, vargaDegInSign } = partAndRem(8);
      const start = getModalityStart(signIndex, 1, 9, 5);
      return { signIndex: wrapSign(start - 1 + idx), vargaDegInSign };
    }

    case 'D9': {
      const span = 30 / 9;
      const totalIdx = Math.floor(sLon / span);
      const vargaDegInSign = ((sLon % span) / span) * 30;
      return { signIndex: wrapSign(totalIdx), vargaDegInSign };
    }

    case 'D10': {
      const { idx, vargaDegInSign } = partAndRem(10);
      const start = isOdd ? signIndex : wrapSign(signIndex - 1 + 8);
      return { signIndex: wrapSign(start - 1 + idx), vargaDegInSign };
    }

    case 'D11': {
      const { idx, vargaDegInSign } = partAndRem(11);
      // Parashara / Rudramsa: count signIndex anti-zodiacally from Aries for start, then zodiacally
      const start = wrapSign(-(signIndex - 1));
      return { signIndex: wrapSign(start - 1 + idx), vargaDegInSign };
    }

    case 'D12': {
      const { idx, vargaDegInSign } = partAndRem(12);
      return { signIndex: wrapSign(signIndex - 1 + idx), vargaDegInSign };
    }

    case 'D16': {
      const { idx, vargaDegInSign } = partAndRem(16);
      const start = getModalityStart(signIndex, 1, 5, 9);
      return { signIndex: wrapSign(start - 1 + idx), vargaDegInSign };
    }

    case 'D20': {
      const { idx, vargaDegInSign } = partAndRem(20);
      const start = getModalityStart(signIndex, 1, 9, 5);
      return { signIndex: wrapSign(start - 1 + idx), vargaDegInSign };
    }

    case 'D24': {
      const { idx, vargaDegInSign } = partAndRem(24);
      const start = isOdd ? 5 : 4;
      return { signIndex: wrapSign(start - 1 + idx), vargaDegInSign };
    }

    case 'D27': {
      const span = 30 / 27;
      const totalIdx = Math.floor(sLon / span);
      const vargaDegInSign = ((sLon % span) / span) * 30;
      return { signIndex: wrapSign(totalIdx), vargaDegInSign };
    }

    case 'D30': {
      // Parashara Trimsamsa uneven bands
      if (isOdd) {
        if (deg < 5) return { signIndex: 1, vargaDegInSign: (deg / 5) * 30 };
        if (deg < 10) return { signIndex: 11, vargaDegInSign: ((deg - 5) / 5) * 30 };
        if (deg < 18) return { signIndex: 9, vargaDegInSign: ((deg - 10) / 8) * 30 };
        if (deg < 25) return { signIndex: 3, vargaDegInSign: ((deg - 18) / 7) * 30 };
        return { signIndex: 7, vargaDegInSign: ((deg - 25) / 5) * 30 };
      } else {
        if (deg < 5) return { signIndex: 2, vargaDegInSign: (deg / 5) * 30 };
        if (deg < 12) return { signIndex: 6, vargaDegInSign: ((deg - 5) / 7) * 30 };
        if (deg < 20) return { signIndex: 12, vargaDegInSign: ((deg - 12) / 8) * 30 };
        if (deg < 25) return { signIndex: 10, vargaDegInSign: ((deg - 20) / 5) * 30 };
        return { signIndex: 8, vargaDegInSign: ((deg - 25) / 5) * 30 };
      }
    }

    case 'D40': {
      const { idx, vargaDegInSign } = partAndRem(40);
      const start = isOdd ? 1 : 7;
      return { signIndex: wrapSign(start - 1 + idx), vargaDegInSign };
    }

    case 'D45': {
      const { idx, vargaDegInSign } = partAndRem(45);
      const start = getModalityStart(signIndex, 1, 5, 9);
      return { signIndex: wrapSign(start - 1 + idx), vargaDegInSign };
    }

    case 'D60': {
      const { idx, vargaDegInSign } = partAndRem(60);
      return { signIndex: wrapSign(signIndex - 1 + idx), vargaDegInSign };
    }

    case 'D81': {
      const span = 30 / 81;
      const totalIdx = Math.floor(sLon / span);
      const vargaDegInSign = ((sLon % span) / span) * 30;
      return { signIndex: wrapSign(totalIdx), vargaDegInSign };
    }

    case 'D108': {
      const span = 30 / 108;
      const totalIdx = Math.floor(sLon / span);
      const vargaDegInSign = ((sLon % span) / span) * 30;
      return { signIndex: wrapSign(totalIdx), vargaDegInSign };
    }

    case 'D144': {
      // D12 of D12
      const { idx, vargaDegInSign } = partAndRem(144);
      const d12Idx = Math.floor(idx / 12);
      const innerD12Idx = idx % 12;
      const d12Sign = wrapSign(signIndex - 1 + d12Idx);
      return { signIndex: wrapSign(d12Sign - 1 + innerD12Idx), vargaDegInSign };
    }

    default:
      return { signIndex, vargaDegInSign: deg };
  }
}

export function computeAllVargaCharts(ephemeris: EphemerisSnapshotV1): {
  vargas: Record<string, VargaChartV1>;
  vargaOrder: string[];
} {
  const allBodies: EphemerisBodyPosition[] = [
    ephemeris.lagna,
    ephemeris.planets['Sun'],
    ephemeris.planets['Moon'],
    ephemeris.planets['Mars'],
    ephemeris.planets['Mercury'],
    ephemeris.planets['Jupiter'],
    ephemeris.planets['Venus'],
    ephemeris.planets['Saturn'],
    ephemeris.planets['Rahu'],
    ephemeris.planets['Ketu'],
    ephemeris.mandi
  ];

  const vargas: Record<string, VargaChartV1> = {};
  const vargaOrder: string[] = [];

  for (const spec of VARGA_SPECS_V1) {
    vargaOrder.push(spec.code);
    const lagnaRes = computeVargaPositionForBody(ephemeris.lagna.siderealLon, spec.code);
    const lagnaSignIndex = lagnaRes.signIndex;

    const placements: Record<string, VargaPlacementV1> = {};
    const houseBuckets: Record<number, Array<{ body: string; degStr: string; isRetrograde: boolean }>> = {};
    for (let h = 1; h <= 12; h++) houseBuckets[h] = [];

    for (const b of allBodies) {
      const pos = computeVargaPositionForBody(b.siderealLon, spec.code);
      const houseNum = ((pos.signIndex - lagnaSignIndex + 12) % 12) + 1;
      const degStr = formatDms(pos.vargaDegInSign);
      placements[b.body] = {
        body: b.body,
        signIndex: pos.signIndex,
        signName: RASHI_NAMES_V1[pos.signIndex - 1],
        houseFromVargaLagna: houseNum,
        vargaDegInSign: pos.vargaDegInSign,
        vargaDegStr: degStr
      };
      if (b.body !== 'Lagna') {
        houseBuckets[houseNum].push({
          body: b.body,
          degStr,
          isRetrograde: b.isRetrograde
        });
      }
    }

    const houses = [];
    for (let h = 1; h <= 12; h++) {
      const sIdx = ((lagnaSignIndex + h - 2) % 12) + 1;
      houses.push({
        house: h,
        signIndex: sIdx,
        signName: RASHI_NAMES_V1[sIdx - 1],
        bodies: houseBuckets[h]
      });
    }

    vargas[spec.code] = {
      code: spec.code,
      name: spec.name,
      lagnaSignIndex,
      lagnaSign: RASHI_NAMES_V1[lagnaSignIndex - 1],
      lagnaDegStr: formatDms(lagnaRes.vargaDegInSign),
      houses,
      placements
    };
  }

  return { vargas, vargaOrder };
}
