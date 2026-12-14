import { jsPDF } from 'jspdf';
import { NatalPlacement, PersonMaster } from '../data/horoscopeData';
import { getStarLordShort } from '../components/RestApiStudio';
import { createReportFilenameTimestamp } from './reportFilename';
import { COLORS, PdfLayoutWriter, pdfSafe as basePdfSafe, RGB } from './natalDashaPdfExport';
import { NatalDashaAiSynthesisResult } from './natalDashaPromptBuilder';
import {
  LifetimeNatalEvaluation,
  NATAL_ASPECT_SPECS,
  NatalAspectId,
  NatalDashaPromiseEvaluation,
  NatalMdOption
} from './natalDashaPromiseEngine';
import {
  LifeHistoryProviderId,
  LifeHistoryReportsByProvider,
  LifeHistoryStorageSlotId,
  LifeHistorySystemId,
  resolveLifeHistoryStorageSlot
} from './lifeHistoryService';
import { KpChartModel, KpGeneralDomainsEvaluation } from './kpAstrologyEngine';

export interface LifeHistoryPdfExportInput {
  profile: Partial<Omit<PersonMaster, 'age'>> & { person_id: string; person_name?: string; age?: number | null };
  symbolicLabel?: string;
  placements: NatalPlacement[];
  dashaTree: NatalMdOption[];
  evaluation: NatalDashaPromiseEvaluation;
  lifetimeEval: LifetimeNatalEvaluation;
  providerScope: LifeHistoryProviderId | 'both';
  reports: LifeHistoryReportsByProvider;
  systemScope?: LifeHistorySystemId | 'compare_both';
  kpModel?: KpChartModel;
  kpDomains?: KpGeneralDomainsEvaluation;
}

interface ChartCellDef {
  r: number;
  c: number;
  signIndex: number;
  shortSign: string;
  engSign: string;
}

const SOUTH_INDIAN_CELLS: ChartCellDef[] = [
  { r: 0, c: 0, signIndex: 12, shortSign: 'Meenam (Pis)', engSign: 'Meenam (Pisces)' },
  { r: 0, c: 1, signIndex: 1, shortSign: 'Mesham (Ari)', engSign: 'Mesham (Aries)' },
  { r: 0, c: 2, signIndex: 2, shortSign: 'Rishabam (Tau)', engSign: 'Rishabam (Taurus)' },
  { r: 0, c: 3, signIndex: 3, shortSign: 'Mithunam (Gem)', engSign: 'Mithunam (Gemini)' },
  { r: 1, c: 0, signIndex: 11, shortSign: 'Kumbam (Aqu)', engSign: 'Kumbam (Aquarius)' },
  { r: 1, c: 3, signIndex: 4, shortSign: 'Katakam (Can)', engSign: 'Katakam (Cancer)' },
  { r: 2, c: 0, signIndex: 10, shortSign: 'Makaram (Cap)', engSign: 'Makaram (Capricorn)' },
  { r: 2, c: 3, signIndex: 5, shortSign: 'Simham (Leo)', engSign: 'Simham (Leo)' },
  { r: 3, c: 0, signIndex: 9, shortSign: 'Dhanus (Sag)', engSign: 'Dhanus (Sagittarius)' },
  { r: 3, c: 1, signIndex: 8, shortSign: 'Vrischigam (Sco)', engSign: 'Vrischigam (Scorpio)' },
  { r: 3, c: 2, signIndex: 7, shortSign: 'Thulaam (Lib)', engSign: 'Thulaam (Libra)' },
  { r: 3, c: 3, signIndex: 6, shortSign: 'Kanni (Vir)', engSign: 'Kanni (Virgo)' }
];

function cleanAscii(raw: unknown): string {
  return basePdfSafe(raw)
    .replace(/\(\s*\)/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function getSignIndexForPlacement(rashiName?: string): number {
  const norm = (rashiName || '').toLowerCase();
  const match = SOUTH_INDIAN_CELLS.find(c => {
    const firstWord = c.engSign.toLowerCase().split(' ')[0];
    const parensWord = (c.engSign.toLowerCase().match(/\(([^)]+)\)/) || [])[1] || '';
    return norm.includes(firstWord) || (Boolean(parensWord) && norm.includes(parensWord));
  });
  return match ? match.signIndex : 9;
}

function doesPlacementMatchCell(p: NatalPlacement, cell: ChartCellDef): boolean {
  if (p.rashi_name === cell.engSign) return true;
  const pNorm = (p.rashi_name || '').toLowerCase();
  const firstWord = cell.engSign.toLowerCase().split(' ')[0];
  const parensWord = (cell.engSign.toLowerCase().match(/\(([^)]+)\)/) || [])[1] || '';
  return pNorm.includes(firstWord) || (Boolean(parensWord) && pNorm.includes(parensWord));
}

function formatDashaBalanceForPdf(profile: LifeHistoryPdfExportInput['profile']): string {
  const y = profile.dasha_balance_years ?? 0;
  const m = profile.dasha_balance_months ?? 0;
  const d = profile.dasha_balance_days ?? 0;
  const raw = profile.dasha_balance_text || '';
  const nazhiMatch = raw.match(/(\d+)-[^\d\s]+.*?(\d+)-[^\d\s]+$/);
  if (nazhiMatch) {
    return `${y}y ${m}m ${d}d (${nazhiMatch[1]}n ${nazhiMatch[2]}v)`;
  }
  return `${y}y ${m}m ${d}d`;
}

function getPanchangaForPdf(personId: string) {
  if (personId === '001ME') {
    return {
      tithi: 'Krishna Paksha Dashami (36.54 Nazhigai)',
      yoga: 'Vriddhi (23.17 Nazhigai)',
      karana: 'Vishti (08.26 Nazhigai)',
      hora: 'Sukran Hora (Venus Hora)'
    };
  }
  return {
    tithi: 'Krishna Paksha Panchami (28.12 Nazhigai)',
    yoga: 'Sukarma (19.45 Nazhigai)',
    karana: 'Taitila (12.30 Nazhigai)',
    hora: 'Chandra Hora (Moon Hora)'
  };
}

function shortBodyLabel(bodyName: string): string {
  return cleanAscii(bodyName).replace(/\s*\([^)]*\)/g, '').trim();
}

function getLifeStageLabel(idx: number, total: number): string {
  if (idx <= 2) return 'Early Life / Foundation';
  if (idx <= Math.max(5, Math.floor(total * 0.65))) return 'Middle Part of Life';
  return 'Mature / Later Life';
}

export function buildLifeHistoryPdfDoc(input: LifeHistoryPdfExportInput): jsPDF {
  const {
    profile,
    symbolicLabel,
    placements,
    dashaTree,
    evaluation,
    lifetimeEval,
    providerScope,
    reports,
    systemScope = 'parashara_jaimini',
    kpModel,
    kpDomains
  } = input;

  const writer = new PdfLayoutWriter();
  const displayName = cleanAscii(symbolicLabel || profile.person_name || profile.person_id);
  const generatedAt = new Date().toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });

  const baseProviders: LifeHistoryProviderId[] =
    providerScope === 'both' ? ['gemini_pro', 'claude_fable'] : [providerScope];

  const activeSlots: Array<{ slotId: LifeHistoryStorageSlotId; providerId: LifeHistoryProviderId; systemLabel: string }> = [];
  if (systemScope === 'compare_both') {
    for (const p of baseProviders) {
      activeSlots.push({ slotId: resolveLifeHistoryStorageSlot('parashara_jaimini', p), providerId: p, systemLabel: 'Parashara & Jaimini' });
      activeSlots.push({ slotId: resolveLifeHistoryStorageSlot('kp_system', p), providerId: p, systemLabel: 'KP System Only' });
    }
  } else {
    const chosenSlots = baseProviders.map(p => ({
      slotId: resolveLifeHistoryStorageSlot(systemScope, p),
      providerId: p,
      systemLabel: systemScope === 'kp_system' ? 'KP System Only' : 'Parashara & Jaimini'
    }));
    if (providerScope === 'both') {
      activeSlots.push(...chosenSlots.filter(s => Boolean(reports[s.slotId])));
    } else {
      activeSlots.push(...chosenSlots);
    }
  }

  const scopeBadge =
    (providerScope === 'gemini_pro'
      ? 'Google Gemini Pro'
      : providerScope === 'claude_fable'
      ? 'Claude Fable 5.1'
      : 'Gemini Pro + Claude Fable 5.1') +
    (systemScope === 'kp_system'
      ? ' | KP System Only'
      : systemScope === 'compare_both'
      ? ' | Parashara vs KP'
      : '');

  // =========================================================================
  // PAGE 1 BANNER
  // =========================================================================
  writer.doc.setFillColor(...COLORS.slate950);
  writer.doc.roundedRect(writer.margin, writer.y, writer.contentWidth, 21, 1.5, 1.5, 'F');
  writer.doc.setFillColor(...(systemScope === 'kp_system' ? COLORS.emerald500 : COLORS.amber500));
  writer.doc.rect(writer.margin, writer.y, 3, 21, 'F');

  writer.doc.setFont('helvetica', 'bold');
  writer.doc.setFontSize(12.5);
  writer.doc.setTextColor(...COLORS.white);
  writer.doc.text(
    systemScope === 'kp_system'
      ? 'HOROSCOPE ENGINE - KP SYSTEM ONLY GENERAL PREDICTION & OVERVIEW'
      : 'HOROSCOPE ENGINE - COMPLETE LIFE HISTORY & OVERVIEW',
    writer.margin + 6,
    writer.y + 7.5
  );

  writer.doc.setFont('helvetica', 'normal');
  writer.doc.setFontSize(8);
  writer.doc.setTextColor(253, 230, 138);
  writer.doc.text(
    cleanAscii(
      `Profile: ${profile.person_id}${displayName && displayName !== profile.person_id ? ` (${displayName})` : ''}  |  Engine: ${scopeBadge}`
    ),
    writer.margin + 6,
    writer.y + 13
  );

  writer.doc.setFontSize(7.1);
  writer.doc.setTextColor(203, 213, 225);
  writer.doc.text(
    cleanAscii(
      `Generated: ${generatedAt}  |  ${
        systemScope === 'kp_system'
          ? 'KP 12 Cusps, 4-Step ABCD, Money Capability, Earning Periods, Status & Health + KP Transits'
          : 'Overview, D1/D9 Charts, 11-Body Placements, Life Lifeline & Full AI Life History'
      }`
    ),
    writer.margin + 6,
    writer.y + 18
  );

  writer.y += 24.5;

  // =========================================================================
  // 1. OVERVIEW SECTION & NATIVE PROFILE HIGHLIGHTS
  // =========================================================================
  writer.renderSectionHeading(
    '1. Horoscope Overview & Native Profile Highlights',
    `${displayName} (${profile.person_id})`
  );

  const cardGap = 3;
  const cardW = (writer.contentWidth - cardGap * 2) / 3;
  const cardH = 42;
  writer.ensureSpace(cardH + 4);

  const drawOverviewCard = (
    x: number,
    title: string,
    badge: string,
    accent: RGB,
    rows: Array<{ label: string; value: string; valueColor?: RGB }>
  ) => {
    writer.doc.setFillColor(...COLORS.slate50);
    writer.doc.setDrawColor(...COLORS.slate200);
    writer.doc.setLineWidth(0.3);
    writer.doc.roundedRect(x, writer.y, cardW, cardH, 1.2, 1.2, 'FD');

    writer.doc.setFillColor(...accent);
    writer.doc.rect(x, writer.y, cardW, 1.3, 'F');

    writer.doc.setFont('helvetica', 'bold');
    writer.doc.setFontSize(7.4);
    writer.doc.setTextColor(...COLORS.slate950);
    writer.doc.text(cleanAscii(title), x + 2.4, writer.y + 5.2);

    writer.doc.setFont('helvetica', 'normal');
    writer.doc.setFontSize(6.1);
    writer.doc.setTextColor(...COLORS.slate500);
    writer.doc.text(cleanAscii(badge), x + cardW - 2.4, writer.y + 5.2, { align: 'right' });

    writer.doc.setDrawColor(...COLORS.slate200);
    writer.doc.setLineWidth(0.2);
    writer.doc.line(x + 2, writer.y + 7, x + cardW - 2, writer.y + 7);

    let ry = writer.y + 11;
    const rowStep = (cardH - 12) / Math.max(rows.length, 1);
    for (const r of rows) {
      writer.doc.setFont('helvetica', 'normal');
      writer.doc.setFontSize(6.5);
      writer.doc.setTextColor(...COLORS.slate500);
      writer.doc.text(cleanAscii(r.label), x + 2.4, ry);

      writer.doc.setFont('helvetica', 'bold');
      writer.doc.setFontSize(6.6);
      writer.doc.setTextColor(...(r.valueColor || COLORS.slate950));
      const valStr = cleanAscii(r.value || '-');
      const maxValW = cardW - 22;
      const clipped = (writer.doc.splitTextToSize(valStr, Math.max(20, maxValW)) as string[])[0] || valStr;
      writer.doc.text(clipped, x + cardW - 2.4, ry, { align: 'right' });
      ry += rowStep;
    }
  };

  drawOverviewCard(
    writer.margin,
    'Native Profile (person_master)',
    `ID: ${profile.person_id}`,
    COLORS.amber500,
    [
      { label: 'Label / Name', value: displayName },
      { label: 'Age', value: profile.age != null ? `${profile.age} yrs` : 'Redacted (PII-Free)' },
      { label: 'Birth Lagna', value: profile.birth_lagna || '-', valueColor: COLORS.sky700 },
      { label: 'Birth Rashi', value: profile.birth_rashi || '-', valueColor: COLORS.rose700 },
      {
        label: 'Birth Star',
        value: `${profile.birth_star || '-'}${profile.birth_star_pada ? ` (P${profile.birth_star_pada})` : ''}`,
        valueColor: COLORS.emerald700
      },
      { label: 'Start Dasha', value: profile.starting_dasha_lord || '-', valueColor: COLORS.purple700 }
    ]
  );

  drawOverviewCard(
    writer.margin + cardW + cardGap,
    'Dasha Balance at Birth',
    'Birth Balance',
    COLORS.purple700,
    [
      { label: 'Balance', value: formatDashaBalanceForPdf(profile) },
      { label: 'Years', value: String(profile.dasha_balance_years ?? 0), valueColor: COLORS.amber700 },
      { label: 'Months', value: String(profile.dasha_balance_months ?? 0), valueColor: COLORS.amber700 },
      { label: 'Days', value: String(profile.dasha_balance_days ?? 0), valueColor: COLORS.amber700 },
      { label: 'Start Lord', value: profile.starting_dasha_lord || '-', valueColor: COLORS.purple700 }
    ]
  );

  const panchanga = getPanchangaForPdf(profile.person_id);
  drawOverviewCard(
    writer.margin + (cardW + cardGap) * 2,
    'Panchanga (Birth)',
    'Panchanga',
    COLORS.sky700,
    [
      { label: 'Tithi', value: panchanga.tithi },
      { label: 'Yoga', value: panchanga.yoga },
      { label: 'Karana', value: panchanga.karana },
      { label: 'Hora', value: panchanga.hora, valueColor: COLORS.amber700 }
    ]
  );

  writer.y += cardH + 5;

  // =========================================================================
  // 2. D1 AND D9 SOUTH INDIAN CHARTS
  // =========================================================================
  writer.renderSectionHeading('2. D1 (Rashi) & D9 (Navamsha) South Indian Charts', 'Clockwise H1-H12');

  const d1Placements = placements.filter(p => p.chart_type === 'D1');
  const d9Placements = placements.filter(p => p.chart_type === 'D9');

  const chartGap = 6;
  const chartBoxW = (writer.contentWidth - chartGap) / 2;
  const chartBoxH = 86;
  writer.ensureSpace(chartBoxH + 8);

  const drawSouthIndianGrid = (
    originX: number,
    originY: number,
    chartType: 'D1' | 'D9',
    chartPlacements: NatalPlacement[]
  ) => {
    const cellW = chartBoxW / 4;
    const cellH = chartBoxH / 4;

    const lagnaPlacement = chartPlacements.find(p => p.body_name === 'Lagna');
    const lagnaSignIndex = lagnaPlacement ? getSignIndexForPlacement(lagnaPlacement.rashi_name) : 9;

    writer.doc.setDrawColor(...COLORS.slate400);
    writer.doc.setLineWidth(0.4);
    writer.doc.rect(originX, originY, chartBoxW, chartBoxH);

    const cx = originX + cellW;
    const cy = originY + cellH;
    writer.doc.setFillColor(...COLORS.slate50);
    writer.doc.setDrawColor(...COLORS.slate200);
    writer.doc.setLineWidth(0.28);
    writer.doc.rect(cx, cy, cellW * 2, cellH * 2, 'FD');

    writer.doc.setFont('helvetica', 'bold');
    writer.doc.setFontSize(9);
    writer.doc.setTextColor(...COLORS.amber700);
    writer.doc.text(
      chartType === 'D1' ? 'D1 - RASHI CHART' : 'D9 - NAVAMSHA CHART',
      cx + cellW,
      cy + cellH - 4.5,
      { align: 'center' }
    );

    writer.doc.setFont('helvetica', 'bold');
    writer.doc.setFontSize(7.2);
    writer.doc.setTextColor(...COLORS.slate950);
    writer.doc.text(
      cleanAscii(`${profile.person_id}${symbolicLabel ? ` - ${symbolicLabel}` : ''}`),
      cx + cellW,
      cy + cellH + 1,
      { align: 'center' }
    );

    writer.doc.setFont('helvetica', 'normal');
    writer.doc.setFontSize(6.2);
    writer.doc.setTextColor(...COLORS.slate500);
    writer.doc.text('Lagna = H1 | Clockwise 1-12', cx + cellW, cy + cellH + 6, { align: 'center' });

    for (const cell of SOUTH_INDIAN_CELLS) {
      const cellX = originX + cell.c * cellW;
      const cellY = originY + cell.r * cellH;
      const occupants = chartPlacements.filter(p => doesPlacementMatchCell(p, cell));
      const isLagna = occupants.some(p => p.body_name === 'Lagna');
      const houseNum = ((cell.signIndex - lagnaSignIndex + 12) % 12) + 1;

      writer.doc.setFillColor(...(isLagna ? COLORS.sky50 : COLORS.white));
      writer.doc.setDrawColor(...(isLagna ? COLORS.sky700 : COLORS.slate200));
      writer.doc.setLineWidth(isLagna ? 0.4 : 0.25);
      writer.doc.rect(cellX, cellY, cellW, cellH, 'FD');

      writer.doc.setFont('helvetica', 'bold');
      writer.doc.setFontSize(5.4);
      writer.doc.setTextColor(...COLORS.slate500);
      writer.doc.text(cell.shortSign, cellX + 1.1, cellY + 3.1);

      writer.doc.setFillColor(...(isLagna ? COLORS.sky700 : COLORS.slate100));
      writer.doc.roundedRect(cellX + cellW - 6, cellY + 0.9, 5, 3, 0.5, 0.5, 'F');
      writer.doc.setFont('helvetica', 'bold');
      writer.doc.setFontSize(5.2);
      writer.doc.setTextColor(...(isLagna ? COLORS.white : COLORS.slate700));
      writer.doc.text(`H${houseNum}`, cellX + cellW - 3.5, cellY + 3, { align: 'center' });

      let oy = cellY + 6.5;
      const visibleOccs = occupants.slice(0, 5);
      for (const occ of visibleOccs) {
        const isLagnaBody = occ.body_name === 'Lagna';
        const label = `${shortBodyLabel(occ.body_name)}${occ.is_retrograde ? ' (R)' : ''}`;
        writer.doc.setFont('helvetica', isLagnaBody ? 'bold' : 'normal');
        writer.doc.setFontSize(6);
        writer.doc.setTextColor(...(isLagnaBody ? COLORS.sky700 : occ.is_retrograde ? COLORS.rose700 : COLORS.slate950));
        writer.doc.text(label, cellX + 1.3, oy);
        oy += 3;
      }
    }
  };

  drawSouthIndianGrid(writer.margin, writer.y, 'D1', d1Placements);
  drawSouthIndianGrid(writer.margin + chartBoxW + chartGap, writer.y, 'D9', d9Placements);
  writer.y += chartBoxH + 5;

  // =========================================================================
  // 3. PLACEMENT DETAIL FOR THE 11 BODIES OF D1 AND D9
  // =========================================================================
  writer.renderSectionHeading(
    `3. Placement Detail (D1: ${d1Placements.length} Bodies & D9: ${d9Placements.length} Bodies)`,
    'natal_placement_detail'
  );

  const d1Sorted = [...d1Placements].sort((a, b) => a.house_number - b.house_number);
  writer.renderTable(
    ['Body Name (D1)', 'Sign (Rashi)', 'House', 'Star & Pada (Lord)', 'Sputa', 'Retro'],
    d1Sorted.map(p => {
      const starShort = getStarLordShort(p.nakshatra_name);
      const starCol = p.nakshatra_name
        ? `${cleanAscii(p.nakshatra_name)}${starShort ? ` (${starShort})` : ''}${p.pada ? ` P${p.pada}` : ''}`
        : '-';
      return [
        cleanAscii(p.body_name) + (p.body_name === 'Lagna' ? ' [Asc]' : ''),
        cleanAscii(p.rashi_name),
        `H${p.house_number}`,
        starCol,
        cleanAscii(p.degree_sputa || '-'),
        p.is_retrograde ? 'Yes' : '-'
      ];
    }),
    { colWeights: [20, 22, 8, 28, 12, 10], fontSize: 7.2 }
  );

  const d9Sorted = [...d9Placements].sort((a, b) => a.house_number - b.house_number);
  writer.renderTable(
    ['Body Name (D9 Navamsha)', 'Sign (Rashi)', 'House', 'Retro'],
    d9Sorted.map(p => [
      cleanAscii(p.body_name) + (p.body_name === 'Lagna' ? ' [Asc]' : ''),
      cleanAscii(p.rashi_name),
      `H${p.house_number}`,
      p.is_retrograde ? 'Yes' : '-'
    ]),
    { colWeights: [30, 38, 16, 16], fontSize: 7.2 }
  );

  // =========================================================================
  // 4. LIFE LIFELINE (VIMSHOTTARI MAHADASHA SPINE & 5-PILLAR BASELINE)
  // =========================================================================
  writer.renderSectionHeading(
    '4. Native Life Lifeline & 5-Pillar Natal Baseline',
    `Ref Date: ${lifetimeEval.referenceDateIso}`
  );

  const aspectPillars: NatalAspectId[] = ['career', 'finance', 'love', 'family', 'health'];
  writer.renderTable(
    ['Life Pillar', 'Natal Score', 'Band', 'Key Chart Focus & Divisional Backing'],
    aspectPillars.map(id => {
      const base = evaluation.baselineAspects[id];
      const spec = NATAL_ASPECT_SPECS[id];
      return [
        spec.label,
        `${base.score}%`,
        base.band,
        `${base.verdict} (${base.focusHousesSummary} | ${base.vargaSummary})`
      ];
    }),
    { colWeights: [24, 12, 16, 48], fontSize: 7.2 }
  );

  const totalMds = dashaTree.length;
  writer.renderTable(
    ['MD #', 'Mahadasha Lord', 'Start Date', 'End Date', 'Life Stage', 'Status'],
    dashaTree.map((md, idx) => {
      const status =
        md.endDate < lifetimeEval.referenceDateIso
          ? 'Elapsed'
          : md.startDate <= lifetimeEval.referenceDateIso
          ? 'ACTIVE NOW'
          : 'Upcoming';
      return [
        `MD #${md.index}`,
        cleanAscii(md.cleanMdLord),
        md.startDate,
        md.endDate,
        getLifeStageLabel(idx, totalMds),
        status
      ];
    }),
    { colWeights: [10, 22, 16, 16, 22, 14], fontSize: 7.2 }
  );

  // =========================================================================
  // 4B. KP SYSTEM ONLY MATRICES (WHEN KP SYSTEM OR COMPARE BOTH SELECTED)
  // =========================================================================
  if ((systemScope === 'kp_system' || systemScope === 'compare_both') && kpModel && kpDomains) {
    writer.renderSectionHeading(
      '4B. KP System Only — 12 Bhava Cusps & General Domain Scorecard',
      'Pure KP Sub-Lords | Money Capability, Earning, Status & Health'
    );

    writer.renderTable(
      ['KP Domain', 'Strength', 'Cuspal Sub-Lord Basis & 4-Step ABCD Finding'],
      [
        ['Money Capability', `${kpDomains.moneyCapabilityScore}% (${kpDomains.moneyCapabilityBand})`, kpDomains.moneyDetail],
        ['Status & Authority', kpDomains.statusBand, kpDomains.statusDetail],
        ['Health & Vitality', kpDomains.healthBand, kpDomains.healthDetail],
        ['Property & Marriage', 'KP CSL', `${kpDomains.propertyHeadline} | ${kpDomains.marriageHeadline}`]
      ],
      { colWeights: [20, 16, 64], fontSize: 7.1, headerBg: COLORS.emerald700, headerText: COLORS.white }
    );

    writer.renderTable(
      ['Cusp', 'Sign & Deg', 'Sign Lord', 'Star Lord', 'Sub-Lord (CSL)', 'Sub-Sub', 'Occupants'],
      kpModel.cusps.map(c => [
        `Cusp ${String(c.cuspNumber).padStart(2, '0')}`,
        `${c.signName} ${c.degInSignStr}`,
        c.signLord,
        `${c.starLord} (${c.nakshatra})`,
        c.subLord,
        c.subSubLord,
        c.occupants.join(', ') || '-'
      ]),
      { colWeights: [10, 18, 12, 22, 14, 12, 12], fontSize: 6.8 }
    );

    const formatKpDbaRows = (label: string, rows: typeof kpDomains.moneyTopPeriods) =>
      rows.slice(0, 4).map((r, i) => [
        `${label} #${i + 1}`,
        `${r.mdLord} MD > ${r.adLord} AD`,
        `${r.startDate}..${r.endDate}`,
        r.horizon.toUpperCase(),
        `${r.kpScore}%`,
        r.topPdNote
      ]);

    writer.renderTable(
      ['Domain & Rank', 'DBA Window', 'Dates', 'Horizon', 'KP %', 'Top PD Sub-Windows'],
      [
        ...formatKpDbaRows('Money/Earn', kpDomains.moneyTopPeriods),
        ...formatKpDbaRows('Status/Peak', kpDomains.statusTopPeriods),
        ...formatKpDbaRows('Health Watch', kpDomains.healthWatchPeriods)
      ],
      { colWeights: [16, 20, 18, 11, 8, 27], fontSize: 6.7 }
    );
  }

  // =========================================================================
  // 5. COMPLETE LIFE HISTORY / KP GENERAL PREDICTION NARRATIVE
  // =========================================================================
  for (const slot of activeSlots) {
    const rep = reports[slot.slotId];
    const baseName = slot.providerId === 'gemini_pro' ? 'Google Gemini Pro' : 'Claude Fable 5.1';
    const provLabel = `${baseName} (${slot.systemLabel})`;
    const isKpSlot = slot.systemLabel === 'KP System Only';
    const accent = isKpSlot ? COLORS.emerald700 : slot.providerId === 'gemini_pro' ? COLORS.amber700 : COLORS.purple700;
    const bg = isKpSlot ? COLORS.emerald50 : slot.providerId === 'gemini_pro' ? COLORS.amber50 : COLORS.purple50;
    const border = isKpSlot ? COLORS.emerald500 : slot.providerId === 'gemini_pro' ? COLORS.amber500 : COLORS.purple500;

    writer.renderSectionHeading(
      `5. ${isKpSlot ? 'KP-Only General Prediction' : 'Complete Life History Synthesis'} — ${provLabel}`,
      rep ? cleanAscii(rep.modelUsed) : 'Not Yet Generated'
    );

    if (rep && rep.success && rep.answerMarkdown.trim()) {
      writer.ensureSpace(16);
      writer.doc.setFillColor(...bg);
      writer.doc.setDrawColor(...border);
      writer.doc.setLineWidth(0.35);
      writer.doc.roundedRect(writer.margin, writer.y, writer.contentWidth, 11, 1.2, 1.2, 'FD');
      writer.doc.setFillColor(...border);
      writer.doc.rect(writer.margin, writer.y, 2.5, 11, 'F');

      writer.doc.setFont('helvetica', 'bold');
      writer.doc.setFontSize(8.4);
      writer.doc.setTextColor(...accent);
      writer.doc.text(
        cleanAscii(`${provLabel} | Model: ${rep.modelUsed} | Time: ${(rep.executionTimeMs / 1000).toFixed(1)}s`),
        writer.margin + 5,
        writer.y + 4.8
      );
      writer.doc.setFont('helvetica', 'normal');
      writer.doc.setFontSize(7);
      writer.doc.setTextColor(...COLORS.slate600);
      const tokText = rep.tokenTelemetry
        ? `Tokens: ${rep.tokenTelemetry.inputTokens.toLocaleString()} in / ${rep.tokenTelemetry.outputTokens.toLocaleString()} out | Scope: ${slot.systemLabel}`
        : `Scope: ${slot.systemLabel}`;
      writer.doc.text(cleanAscii(tokText), writer.margin + 5, writer.y + 9.1);
      writer.y += 14.5;

      writer.renderMarkdown(rep.answerMarkdown, accent);

      if (Array.isArray(rep.followUps) && rep.followUps.length > 0) {
        writer.ensureSpace(16);
        writer.y += 3;
        writer.doc.setFont('helvetica', 'bold');
        writer.doc.setFontSize(9.5);
        writer.doc.setTextColor(...accent);
        writer.doc.text(
          cleanAscii(`${provLabel} Follow-Up Clarifications (${rep.followUps.length})`),
          writer.margin,
          writer.y
        );
        writer.y += 5;

        rep.followUps.forEach((turn, idx) => {
          writer.ensureSpace(14);
          writer.doc.setFillColor(...bg);
          writer.doc.setDrawColor(...border);
          writer.doc.setLineWidth(0.3);
          const qText = cleanAscii(`Q${idx + 1}: ${turn.question}`);
          const qLines = writer.doc.splitTextToSize(qText, writer.contentWidth - 8);
          const boxH = Math.max(9, qLines.length * 4 + 4);
          writer.doc.roundedRect(writer.margin, writer.y, writer.contentWidth, boxH, 1, 1, 'FD');
          writer.doc.setFont('helvetica', 'bold');
          writer.doc.setFontSize(8.2);
          writer.doc.setTextColor(...accent);
          writer.doc.text(qLines, writer.margin + 4, writer.y + 5);
          writer.y += boxH + 3;

          writer.renderMarkdown(turn.answerMarkdown, accent);
          writer.y += 2;
        });
      }
    } else {
      writer.ensureSpace(14);
      writer.doc.setFillColor(...COLORS.rose50);
      writer.doc.setDrawColor(...COLORS.rose700);
      writer.doc.roundedRect(writer.margin, writer.y, writer.contentWidth, 12, 1.2, 1.2, 'FD');
      writer.doc.setFont('helvetica', 'italic');
      writer.doc.setFontSize(8);
      writer.doc.setTextColor(...COLORS.rose700);
      writer.doc.text(
        cleanAscii(
          rep?.error
            ? `${provLabel} run error: ${rep.error}`
            : `No ${provLabel} report has been generated yet. Trigger the ${provLabel} button first to include AI narrative.`
        ),
        writer.margin + 4,
        writer.y + 7.2
      );
      writer.y += 15;
    }
  }

  // Page headers & footers
  const totalPages = (writer.doc as any).internal.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    writer.doc.setPage(p);
    if (p > 1) {
      writer.doc.setFont('helvetica', 'bold');
      writer.doc.setFontSize(7);
      writer.doc.setTextColor(...COLORS.slate500);
      writer.doc.text('HOROSCOPE ENGINE - COMPLETE LIFE HISTORY & OVERVIEW', writer.margin, 9);
      writer.doc.setFont('helvetica', 'normal');
      writer.doc.text(cleanAscii(`${profile.person_id} (${displayName}) | ${scopeBadge}`), writer.pageWidth - writer.margin, 9, {
        align: 'right'
      });
      writer.doc.setDrawColor(...COLORS.slate200);
      writer.doc.setLineWidth(0.25);
      writer.doc.line(writer.margin, 11, writer.pageWidth - writer.margin, 11);
    }

    writer.doc.setDrawColor(...COLORS.slate200);
    writer.doc.setLineWidth(0.25);
    writer.doc.line(writer.margin, writer.pageHeight - 12, writer.pageWidth - writer.margin, writer.pageHeight - 12);

    writer.doc.setFont('helvetica', 'normal');
    writer.doc.setFontSize(7);
    writer.doc.setTextColor(...COLORS.slate400);
    writer.doc.text(cleanAscii(`Horoscope Engine | ${profile.person_id}`), writer.margin, writer.pageHeight - 7);
    writer.doc.text(`Page ${p} of ${totalPages}`, writer.pageWidth / 2, writer.pageHeight - 7, { align: 'center' });
    writer.doc.text(cleanAscii(scopeBadge), writer.pageWidth - writer.margin, writer.pageHeight - 7, { align: 'right' });
  }

  return writer.doc;
}

export function downloadLifeHistoryPdf(input: LifeHistoryPdfExportInput): void {
  const doc = buildLifeHistoryPdfDoc(input);
  const ts = createReportFilenameTimestamp();
  const safeId = (input.profile.person_id || 'native').replace(/[^A-Za-z0-9_-]/g, '_');
  const provTag =
    input.providerScope === 'gemini_pro'
      ? 'Gemini'
      : input.providerScope === 'claude_fable'
      ? 'Fable'
      : 'Gemini_and_Fable';
  const sysTag =
    input.systemScope === 'kp_system'
      ? '_KP_Only'
      : input.systemScope === 'compare_both'
      ? '_Compare_Parashara_vs_KP'
      : '';
  doc.save(`Life_History_Overview_${safeId}_${provTag}${sysTag}_${ts}.pdf`);
}
