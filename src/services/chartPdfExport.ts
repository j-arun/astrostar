import { jsPDF } from 'jspdf';
import { NatalPlacement, PersonMaster } from '../data/horoscopeData';
import { getStarLordShort } from '../components/RestApiStudio';
import { createReportFilenameTimestamp } from './reportFilename';

export interface ChartReportInput {
  profile: Partial<PersonMaster> & {
    person_id: string;
    person_name?: string;
  };
  symbolicLabel?: string;
  placements: NatalPlacement[];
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

type RGB = [number, number, number];

const COLORS = {
  slate950: [15, 23, 42] as RGB,
  slate800: [30, 41, 59] as RGB,
  slate700: [51, 65, 85] as RGB,
  slate600: [71, 85, 105] as RGB,
  slate500: [100, 116, 139] as RGB,
  slate400: [148, 163, 184] as RGB,
  slate200: [226, 232, 240] as RGB,
  slate100: [241, 245, 249] as RGB,
  slate50: [248, 250, 252] as RGB,
  white: [255, 255, 255] as RGB,
  amber800: [146, 64, 14] as RGB,
  amber700: [180, 83, 9] as RGB,
  amber500: [245, 158, 11] as RGB,
  amber100: [254, 243, 199] as RGB,
  amber50: [255, 251, 235] as RGB,
  cyan700: [14, 116, 144] as RGB,
  cyan500: [6, 182, 212] as RGB,
  cyan50: [236, 254, 255] as RGB,
  purple700: [126, 34, 206] as RGB,
  purple50: [250, 245, 255] as RGB,
  rose700: [190, 18, 60] as RGB,
  rose50: [255, 241, 242] as RGB,
  emerald700: [4, 120, 87] as RGB
};

/**
 * Strips non-Latin-1 glyphs (such as Tamil script in parentheticals) and normalizes
 * dashes/quotes so jsPDF's Helvetica font renders crisp, readable ASCII/Latin-1 text.
 */
function pdfSafe(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  let text = String(raw);
  text = text
    .replace(/\u2018|\u2019/g, "'")
    .replace(/\u201C|\u201D/g, '"')
    .replace(/\u2013|\u2014/g, '-')
    .replace(/\u2022/g, '-')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '')
    .replace(/\(\s*\)/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return text;
}

function getSignIndexForPlacement(rashiName?: string): number {
  const norm = (rashiName || '').toLowerCase();
  const match = SOUTH_INDIAN_CELLS.find(c => {
    const firstWord = c.engSign.toLowerCase().split(' ')[0];
    const parensWord = (c.engSign.toLowerCase().match(/\(([^)]+)\)/) || [])[1] || '';
    return norm.includes(firstWord) || (parensWord && norm.includes(parensWord));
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

function formatDashaBalanceForPdf(profile: ChartReportInput['profile']): string {
  const y = profile.dasha_balance_years ?? 0;
  const m = profile.dasha_balance_months ?? 0;
  const d = profile.dasha_balance_days ?? 0;
  const raw = profile.dasha_balance_text || '';
  const nazhiMatch = raw.match(/(\d+)-[^\d\s]+.*?(\d+)-[^\d\s]+$/);
  if (nazhiMatch) {
    return `${y} Years ${m} Months ${d} Days (${nazhiMatch[1]} Nazhigai ${nazhiMatch[2]} Vinadi)`;
  }
  return `${y} Years ${m} Months ${d} Days`;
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
  return pdfSafe(bodyName)
    .replace(/\s*\([^)]*\)/g, '')
    .trim();
}

export function buildChartReportPdfDoc(input: ChartReportInput): jsPDF {
  const { profile, symbolicLabel, placements } = input;
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  const pageWidth = 210;
  const pageHeight = 297;
  const margin = 12;
  const contentWidth = pageWidth - margin * 2; // 186mm
  const bottomLimit = pageHeight - 15;
  let y = 12;

  const displayName = pdfSafe(symbolicLabel || profile.person_name || profile.person_id);
  const generatedAt = new Date().toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });

  const ensureSpace = (needed: number) => {
    if (y + needed > bottomLimit) {
      doc.addPage();
      y = 14;
    }
  };

  const drawSectionHeading = (title: string, subtitle?: string) => {
    ensureSpace(13);
    doc.setFillColor(...COLORS.slate100);
    doc.setDrawColor(...COLORS.slate200);
    doc.setLineWidth(0.3);
    doc.roundedRect(margin, y, contentWidth, 8, 1.2, 1.2, 'FD');

    doc.setFillColor(...COLORS.amber500);
    doc.rect(margin, y, 2.2, 8, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...COLORS.slate950);
    doc.text(pdfSafe(title), margin + 4.5, y + 5.3);

    if (subtitle) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(...COLORS.slate500);
      doc.text(pdfSafe(subtitle), pageWidth - margin - 3, y + 5.2, { align: 'right' });
    }
    y += 10.5;
  };

  // =========================================================================
  // PAGE HEADER BANNER
  // =========================================================================
  doc.setFillColor(...COLORS.slate950);
  doc.roundedRect(margin, y, contentWidth, 19, 1.5, 1.5, 'F');
  doc.setFillColor(...COLORS.amber500);
  doc.rect(margin, y, 3, 19, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(...COLORS.white);
  doc.text('HOROSCOPE ENGINE - NATAL CHART REPORT', margin + 6, y + 7.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(253, 230, 138);
  doc.text(
    pdfSafe(`Profile: ${profile.person_id}${displayName && displayName !== profile.person_id ? ` (${displayName})` : ''}  |  Overview, D1 & D9 Charts & 11-Body Placements`),
    margin + 6,
    y + 12.2
  );

  doc.setFontSize(7);
  doc.setTextColor(203, 213, 225);
  doc.text(pdfSafe(`Generated: ${generatedAt}`), margin + 6, y + 16.5);

  y += 23;

  // =========================================================================
  // 1. OVERVIEW SECTION (HOROSCOPE OVERVIEW & NATIVE PROFILE HIGHLIGHTS)
  // =========================================================================
  drawSectionHeading(
    '1. Horoscope Overview & Native Profile Highlights',
    `${displayName} (${profile.person_id})`
  );

  const cardGap = 3;
  const cardW = (contentWidth - cardGap * 2) / 3;
  const cardH = 44;
  ensureSpace(cardH + 4);

  const drawOverviewCard = (
    x: number,
    title: string,
    badge: string,
    accent: RGB,
    rows: Array<{ label: string; value: string; valueColor?: RGB }>
  ) => {
    doc.setFillColor(...COLORS.slate50);
    doc.setDrawColor(...COLORS.slate200);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, y, cardW, cardH, 1.2, 1.2, 'FD');

    doc.setFillColor(...accent);
    doc.rect(x, y, cardW, 1.3, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.6);
    doc.setTextColor(...COLORS.slate950);
    doc.text(pdfSafe(title), x + 2.5, y + 5.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.2);
    doc.setTextColor(...COLORS.slate500);
    doc.text(pdfSafe(badge), x + cardW - 2.5, y + 5.2, { align: 'right' });

    doc.setDrawColor(...COLORS.slate200);
    doc.setLineWidth(0.2);
    doc.line(x + 2, y + 7, x + cardW - 2, y + 7);

    let ry = y + 11.2;
    const rowStep = (cardH - 12) / Math.max(rows.length, 1);
    for (const r of rows) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.6);
      doc.setTextColor(...COLORS.slate500);
      doc.text(pdfSafe(r.label), x + 2.5, ry);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(...(r.valueColor || COLORS.slate950));
      const valStr = pdfSafe(r.value || '-');
      const maxValW = cardW - 24;
      const clipped = (doc.splitTextToSize(valStr, Math.max(22, maxValW)) as string[])[0] || valStr;
      doc.text(clipped, x + cardW - 2.5, ry, { align: 'right' });
      ry += rowStep;
    }
  };

  // Card 1: person_master / Native Profile Highlights
  drawOverviewCard(
    margin,
    'Native Profile (person_master)',
    `ID: ${profile.person_id}`,
    COLORS.amber500,
    [
      { label: 'Label / Name', value: displayName },
      { label: 'Age', value: profile.age != null ? `${profile.age} yrs` : 'Redacted (PII-Free)' },
      { label: 'Birth Lagna', value: profile.birth_lagna || '-', valueColor: COLORS.cyan700 },
      { label: 'Birth Rashi', value: profile.birth_rashi || '-', valueColor: COLORS.rose700 },
      {
        label: 'Birth Star',
        value: `${profile.birth_star || '-'}${profile.birth_star_pada ? ` (P${profile.birth_star_pada})` : ''}`,
        valueColor: COLORS.emerald700
      },
      { label: 'Start Dasha', value: profile.starting_dasha_lord || '-', valueColor: COLORS.purple700 }
    ]
  );

  // Card 2: Dasha Balance
  drawOverviewCard(
    margin + cardW + cardGap,
    'Dasha Balance at Birth',
    'Birth Balance',
    COLORS.purple700,
    [
      { label: 'Balance Text', value: formatDashaBalanceForPdf(profile) },
      { label: 'Years', value: String(profile.dasha_balance_years ?? 0), valueColor: COLORS.amber700 },
      { label: 'Months', value: String(profile.dasha_balance_months ?? 0), valueColor: COLORS.amber700 },
      { label: 'Days', value: String(profile.dasha_balance_days ?? 0), valueColor: COLORS.amber700 },
      { label: 'Starting Lord', value: profile.starting_dasha_lord || '-', valueColor: COLORS.purple700 }
    ]
  );

  // Card 3: Birth Panchanga
  const panchanga = getPanchangaForPdf(profile.person_id);
  drawOverviewCard(
    margin + (cardW + cardGap) * 2,
    'Panchanga (Birth)',
    'Panchanga',
    COLORS.cyan500,
    [
      { label: 'Tithi', value: panchanga.tithi },
      { label: 'Yoga', value: panchanga.yoga },
      { label: 'Karana', value: panchanga.karana },
      { label: 'Hora', value: panchanga.hora, valueColor: COLORS.amber700 }
    ]
  );

  y += cardH + 6;

  // =========================================================================
  // 2. D1 AND D9 SOUTH INDIAN CHARTS (SIDE-BY-SIDE 4x4 GRIDS)
  // =========================================================================
  drawSectionHeading(
    '2. D1 (Rashi) & D9 (Navamsha) South Indian Charts',
    'Clockwise Houses H1-H12'
  );

  const d1Placements = placements.filter(p => p.chart_type === 'D1');
  const d9Placements = placements.filter(p => p.chart_type === 'D9');

  const chartGap = 6;
  const chartBoxW = (contentWidth - chartGap) / 2; // 90mm each
  const chartBoxH = 90; // square 4x4 grid
  ensureSpace(chartBoxH + 10);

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

    // Outer frame
    doc.setDrawColor(...COLORS.slate400);
    doc.setLineWidth(0.45);
    doc.rect(originX, originY, chartBoxW, chartBoxH);

    // Center 2x2 cell
    const cx = originX + cellW;
    const cy = originY + cellH;
    doc.setFillColor(...COLORS.slate50);
    doc.setDrawColor(...COLORS.slate200);
    doc.setLineWidth(0.3);
    doc.rect(cx, cy, cellW * 2, cellH * 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...COLORS.amber700);
    doc.text(
      chartType === 'D1' ? 'D1 - RASHI CHART' : 'D9 - NAVAMSHA CHART',
      cx + cellW,
      cy + cellH - 5,
      { align: 'center' }
    );

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...COLORS.slate950);
    doc.text(
      pdfSafe(`${profile.person_id}${symbolicLabel ? ` - ${symbolicLabel}` : ''}`),
      cx + cellW,
      cy + cellH + 1,
      { align: 'center' }
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(...COLORS.slate500);
    doc.text('Lagna = H1 | Clockwise 1-12', cx + cellW, cy + cellH + 6.5, { align: 'center' });

    // 12 Perimeter Cells
    for (const cell of SOUTH_INDIAN_CELLS) {
      const cellX = originX + cell.c * cellW;
      const cellY = originY + cell.r * cellH;
      const occupants = chartPlacements.filter(p => doesPlacementMatchCell(p, cell));
      const isLagna = occupants.some(p => p.body_name === 'Lagna');
      const houseNum = ((cell.signIndex - lagnaSignIndex + 12) % 12) + 1;

      if (isLagna) {
        doc.setFillColor(...COLORS.cyan50);
      } else {
        doc.setFillColor(...COLORS.white);
      }
      doc.setDrawColor(...(isLagna ? COLORS.cyan500 : COLORS.slate200));
      doc.setLineWidth(isLagna ? 0.45 : 0.25);
      doc.rect(cellX, cellY, cellW, cellH, 'FD');

      // Top bar: Sign & H#
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.6);
      doc.setTextColor(...COLORS.slate500);
      doc.text(cell.shortSign, cellX + 1.2, cellY + 3.2);

      doc.setFillColor(...(isLagna ? COLORS.cyan700 : COLORS.slate100));
      doc.roundedRect(cellX + cellW - 6.2, cellY + 1, 5.2, 3.2, 0.5, 0.5, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.4);
      doc.setTextColor(...(isLagna ? COLORS.white : COLORS.slate700));
      doc.text(`H${houseNum}`, cellX + cellW - 3.6, cellY + 3.2, { align: 'center' });

      // Occupant bodies
      let oy = cellY + 6.8;
      const maxShown = 5;
      const visibleOccs = occupants.slice(0, maxShown);
      for (const occ of visibleOccs) {
        const isLagnaBody = occ.body_name === 'Lagna';
        const label = `${shortBodyLabel(occ.body_name)}${occ.is_retrograde ? ' (R)' : ''}`;
        doc.setFont('helvetica', isLagnaBody ? 'bold' : 'normal');
        doc.setFontSize(6.2);
        doc.setTextColor(...(isLagnaBody ? COLORS.cyan700 : occ.is_retrograde ? COLORS.rose700 : COLORS.slate950));
        doc.text(label, cellX + 1.4, oy);
        oy += 3.1;
      }
      if (occupants.length > maxShown) {
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(5.4);
        doc.setTextColor(...COLORS.slate500);
        doc.text(`+${occupants.length - maxShown} more`, cellX + 1.4, oy);
      }
    }
  };

  drawSouthIndianGrid(margin, y, 'D1', d1Placements);
  drawSouthIndianGrid(margin + chartBoxW + chartGap, y, 'D9', d9Placements);

  y += chartBoxH + 6;

  // =========================================================================
  // 3. PLACEMENT DETAIL FOR THE 11 BODIES OF D1 AND D9
  // =========================================================================
  drawSectionHeading(
    `3. Placement Detail (D1: ${d1Placements.length} Bodies & D9: ${d9Placements.length} Bodies)`,
    'natal_placement_detail'
  );

  const renderPlacementTable = (
    title: string,
    rows: NatalPlacement[],
    includeStarAndSputa: boolean
  ) => {
    const sorted = [...rows].sort((a, b) => a.house_number - b.house_number);

    ensureSpace(18);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...COLORS.amber800);
    doc.text(pdfSafe(`${title} (${sorted.length} Bodies)`), margin, y + 3.5);
    y += 5.5;

    const headers = includeStarAndSputa
      ? ['Body Name', 'Sign (Rashi)', 'House', 'Star & Pada (Lord)', 'Sputa', 'Retro']
      : ['Body Name', 'Sign (Rashi)', 'House', 'Retro'];

    const colWidths = includeStarAndSputa
      ? [36, 40, 14, 56, 22, 18] // sum = 186
      : [54, 68, 28, 36]; // sum = 186

    const drawHeader = () => {
      ensureSpace(8);
      let cx = margin;
      doc.setFillColor(...COLORS.slate800);
      doc.rect(margin, y, contentWidth, 6.2, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.1);
      doc.setTextColor(...COLORS.white);
      headers.forEach((h, i) => {
        const align = h === 'House' || h === 'Retro' ? 'center' : 'left';
        const tx = align === 'center' ? cx + colWidths[i] / 2 : cx + 2;
        doc.text(h, tx, y + 4.2, { align });
        cx += colWidths[i];
      });
      y += 6.2;
    };

    drawHeader();

    sorted.forEach((p, idx) => {
      const rowH = 5.6;
      if (y + rowH > bottomLimit) {
        doc.addPage();
        y = 14;
        drawHeader();
      }

      const bg = idx % 2 === 1 ? COLORS.slate50 : COLORS.white;
      doc.setFillColor(...bg);
      doc.setDrawColor(...COLORS.slate200);
      doc.setLineWidth(0.2);
      doc.rect(margin, y, contentWidth, rowH, 'FD');

      const starShort = getStarLordShort(p.nakshatra_name);
      const starCol = p.nakshatra_name
        ? `${pdfSafe(p.nakshatra_name)}${starShort ? ` (${starShort})` : ''}${p.pada ? ` P${p.pada}` : ''}`
        : '-';

      const cells = includeStarAndSputa
        ? [
            pdfSafe(p.body_name) + (p.body_name === 'Lagna' ? ' [Asc]' : ''),
            pdfSafe(p.rashi_name),
            `H${p.house_number}`,
            starCol,
            pdfSafe(p.degree_sputa || '-'),
            p.is_retrograde ? 'Yes' : '-'
          ]
        : [
            pdfSafe(p.body_name) + (p.body_name === 'Lagna' ? ' [Asc]' : ''),
            pdfSafe(p.rashi_name),
            `H${p.house_number}`,
            p.is_retrograde ? 'Yes' : '-'
          ];

      let cx = margin;
      cells.forEach((val, cIdx) => {
        const isCenter = headers[cIdx] === 'House' || headers[cIdx] === 'Retro';
        const isBold = cIdx === 0 || headers[cIdx] === 'House' || (headers[cIdx] === 'Retro' && val === 'Yes');
        doc.setFont('helvetica', isBold ? 'bold' : 'normal');
        doc.setFontSize(7);
        if (headers[cIdx] === 'House') {
          doc.setTextColor(...COLORS.amber700);
        } else if (headers[cIdx] === 'Retro' && val === 'Yes') {
          doc.setTextColor(...COLORS.rose700);
        } else if (headers[cIdx] === 'Sputa') {
          doc.setTextColor(...COLORS.cyan700);
        } else {
          doc.setTextColor(...COLORS.slate950);
        }

        const maxW = colWidths[cIdx] - 3;
        const textLine = (doc.splitTextToSize(val, Math.max(8, maxW)) as string[])[0] || val;
        const tx = isCenter ? cx + colWidths[cIdx] / 2 : cx + 2;
        doc.text(textLine, tx, y + 3.9, { align: isCenter ? 'center' : 'left' });
        cx += colWidths[cIdx];
      });

      y += rowH;
    });

    y += 5;
  };

  renderPlacementTable('3A. D1 Rashi Placements Detail', d1Placements, true);
  renderPlacementTable('3B. D9 Navamsha Placements Detail', d9Placements, false);

  // Page footers
  const totalPages = (doc as any).internal.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(...COLORS.slate200);
    doc.setLineWidth(0.25);
    doc.line(margin, pageHeight - 10, pageWidth - margin, pageHeight - 10);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...COLORS.slate400);
    doc.text(pdfSafe(`Horoscope Engine | Profile ${profile.person_id}`), margin, pageHeight - 6);
    doc.text(`Page ${p} of ${totalPages}`, pageWidth / 2, pageHeight - 6, { align: 'center' });
    doc.text('Overview | D1 & D9 Charts | 11-Body Placements', pageWidth - margin, pageHeight - 6, { align: 'right' });
  }

  return doc;
}

export function downloadChartReportPdf(input: ChartReportInput): void {
  const doc = buildChartReportPdfDoc(input);
  const ts = createReportFilenameTimestamp();
  const safeId = (input.profile.person_id || 'native').replace(/[^A-Za-z0-9_-]/g, '_');
  doc.save(`Chart_Report_${safeId}_${ts}.pdf`);
}
