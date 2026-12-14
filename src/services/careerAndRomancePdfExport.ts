import { jsPDF } from 'jspdf';
import { PersonMaster } from '../data/horoscopeData';
import { createReportFilenameTimestamp } from './reportFilename';
import { COLORS, PdfLayoutWriter, pdfSafe as basePdfSafe, RGB } from './natalDashaPdfExport';
import { KpChartModel } from './kpAstrologyEngine';
import {
  CareerIntelligenceComputedContext,
  CareerProviderId,
  CareerReportsByProvider,
  CareerSystemId,
  resolveCareerStorageSlot,
  StoredCareerIntelligenceReport
} from './careerIntelligenceService';
import {
  resolveRomanceStorageSlot,
  RomanceCompatibilityComputedContext,
  RomanceCompatibilityProviderId,
  RomanceReportsByProvider,
  RomanceSystemId,
  StoredRomanceCompatibilityReport
} from './romanceCompatibilityService';

export type PdfExportSystemScope = 'parashara_jaimini' | 'kp_system' | 'compare_both';

function cleanAscii(raw: unknown): string {
  return basePdfSafe(raw)
    .replace(/\(\s*\)/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function renderBanner(
  writer: PdfLayoutWriter,
  options: {
    superTitle: string;
    title: string;
    subtitle: string;
    badge: string;
    accentColor: RGB;
    bgColor: RGB;
    borderColor: RGB;
  }
): void {
  writer.doc.setFillColor(...options.bgColor);
  writer.doc.setDrawColor(...options.borderColor);
  writer.doc.setLineWidth(0.45);
  writer.doc.roundedRect(writer.margin, writer.y, writer.contentWidth, 23, 2, 2, 'FD');

  writer.doc.setFillColor(...options.accentColor);
  writer.doc.rect(writer.margin, writer.y, 3.2, 23, 'F');

  writer.doc.setFont('helvetica', 'bold');
  writer.doc.setFontSize(7.4);
  writer.doc.setTextColor(...options.accentColor);
  writer.doc.text(cleanAscii(options.superTitle), writer.margin + 6, writer.y + 5.6);

  writer.doc.setFont('helvetica', 'bold');
  writer.doc.setFontSize(12.2);
  writer.doc.setTextColor(...COLORS.slate950);
  writer.doc.text(cleanAscii(options.title), writer.margin + 6, writer.y + 11.8);

  writer.doc.setFont('helvetica', 'normal');
  writer.doc.setFontSize(7.6);
  writer.doc.setTextColor(...COLORS.slate600);
  writer.doc.text(cleanAscii(options.subtitle), writer.margin + 6, writer.y + 17.5);

  writer.doc.setFont('helvetica', 'bold');
  writer.doc.setFontSize(7.4);
  writer.doc.setTextColor(...options.accentColor);
  writer.doc.text(cleanAscii(options.badge), writer.pageWidth - writer.margin - 4, writer.y + 6.2, {
    align: 'right'
  });

  writer.y += 27.5;
}

function renderKpCuspsTable(writer: PdfLayoutWriter, kpModel: KpChartModel, titlePrefix: string): void {
  writer.renderSectionHeading(
    `${titlePrefix} KP Cuspal Sub-Lords & 4-Step ABCD Matrix`,
    cleanAscii(kpModel.cuspBasisNote)
  );

  writer.renderTable(
    ['Cusp', 'Sign (Deg)', 'Star Lord (Nakshatra)', 'Sub-Lord (CSL)', 'CSL Signifies (S1-S4)', 'Occupants'],
    kpModel.cusps.map(c => {
      const cslSig = kpModel.planets[c.subLord];
      const sigStr = cslSig
        ? `[${cslSig.allSignifiedHouses.join(',')}]${cslSig.untenanted ? ' (Unten)' : ''}`
        : '-';
      return [
        `H${c.cuspNumber}`,
        `${c.signName} ${c.degInSignStr}`,
        `${c.starLord} (${c.nakshatra})`,
        `${c.subLord} (SS:${c.subSubLord})`,
        sigStr,
        c.occupants.length ? c.occupants.join(', ') : '-'
      ];
    }),
    { colWeights: [8, 22, 24, 18, 16, 12], fontSize: 7.0 }
  );
}

function renderReportBlock(
  writer: PdfLayoutWriter,
  params: {
    heading: string;
    providerLabel: string;
    systemLabel: string;
    report: StoredCareerIntelligenceReport | StoredRomanceCompatibilityReport | undefined;
    accent: RGB;
    bg: RGB;
    border: RGB;
    emptyNotice: string;
  }
): void {
  const { heading, providerLabel, systemLabel, report, accent, bg, border, emptyNotice } = params;
  writer.renderSectionHeading(heading, report ? cleanAscii(report.modelUsed) : 'Not Yet Generated');

  if (report && report.success && report.answerMarkdown.trim()) {
    writer.ensureSpace(16);
    writer.doc.setFillColor(...bg);
    writer.doc.setDrawColor(...border);
    writer.doc.setLineWidth(0.35);
    writer.doc.roundedRect(writer.margin, writer.y, writer.contentWidth, 11.5, 1.2, 1.2, 'FD');
    writer.doc.setFillColor(...border);
    writer.doc.rect(writer.margin, writer.y, 2.5, 11.5, 'F');

    writer.doc.setFont('helvetica', 'bold');
    writer.doc.setFontSize(8.3);
    writer.doc.setTextColor(...accent);
    writer.doc.text(
      cleanAscii(`${systemLabel} | ${providerLabel} | Model: ${report.modelUsed} | Time: ${(report.executionTimeMs / 1000).toFixed(1)}s`),
      writer.margin + 5,
      writer.y + 4.8
    );
    writer.doc.setFont('helvetica', 'normal');
    writer.doc.setFontSize(7.0);
    writer.doc.setTextColor(...COLORS.slate600);
    const tokText = report.tokenTelemetry
      ? `Tokens: ${report.tokenTelemetry.inputTokens.toLocaleString()} in / ${report.tokenTelemetry.outputTokens.toLocaleString()} out | Saved: ${report.savedAt ? report.savedAt.slice(0, 16).replace('T', ' ') : 'Live'}`
      : `Saved: ${report.savedAt ? report.savedAt.slice(0, 16).replace('T', ' ') : 'Live'}`;
    writer.doc.text(cleanAscii(tokText), writer.margin + 5, writer.y + 9.2);
    writer.y += 14.5;

    writer.renderMarkdown(report.answerMarkdown, accent);

    if (Array.isArray(report.followUps) && report.followUps.length > 0) {
      writer.ensureSpace(16);
      writer.y += 3;
      writer.doc.setFont('helvetica', 'bold');
      writer.doc.setFontSize(9.2);
      writer.doc.setTextColor(...accent);
      writer.doc.text(
        cleanAscii(`${systemLabel} Follow-Up Questions (${report.followUps.length})`),
        writer.margin,
        writer.y
      );
      writer.y += 5;

      report.followUps.forEach((turn, idx) => {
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
      cleanAscii(report?.error ? `${systemLabel} error: ${report.error}` : emptyNotice),
      writer.margin + 4,
      writer.y + 7.2
    );
    writer.y += 15;
  }
}

function applyPageHeadersFooters(
  writer: PdfLayoutWriter,
  headerTitle: string,
  rightHeader: string,
  footerLeft: string,
  footerRight: string
): void {
  const totalPages = (writer.doc as any).internal.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    writer.doc.setPage(p);
    if (p > 1) {
      writer.doc.setFont('helvetica', 'bold');
      writer.doc.setFontSize(7);
      writer.doc.setTextColor(...COLORS.slate500);
      writer.doc.text(cleanAscii(headerTitle), writer.margin, 9);
      writer.doc.setFont('helvetica', 'normal');
      writer.doc.text(cleanAscii(rightHeader), writer.pageWidth - writer.margin, 9, { align: 'right' });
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
    writer.doc.text(cleanAscii(footerLeft), writer.margin, writer.pageHeight - 7);
    writer.doc.text(`Page ${p} of ${totalPages}`, writer.pageWidth / 2, writer.pageHeight - 7, { align: 'center' });
    writer.doc.text(cleanAscii(footerRight), writer.pageWidth - writer.margin, writer.pageHeight - 7, { align: 'right' });
  }
}

// ============================================================================
// 1. CAREER INTELLIGENCE PDF EXPORTER (PARASHARA+JAIMINI / KP / COMPARISON)
// ============================================================================

export interface CareerPdfExportInput {
  profile: Partial<Omit<PersonMaster, 'age'>> & { person_id: string; person_name?: string };
  symbolicLabel?: string;
  context: CareerIntelligenceComputedContext;
  providerId: CareerProviderId;
  systemScope: PdfExportSystemScope;
  reports: CareerReportsByProvider;
}

export function buildCareerPdfDoc(input: CareerPdfExportInput): jsPDF {
  const { profile, symbolicLabel, context, providerId, systemScope, reports } = input;
  const writer = new PdfLayoutWriter();
  const displayName = cleanAscii(symbolicLabel || profile.person_name || profile.person_id);
  const provLabel = providerId === 'gemini_pro' ? 'Google Gemini' : 'Claude Fable';
  const generatedAt = new Date().toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });

  const scopeBadge =
    systemScope === 'compare_both'
      ? `Parashara+Jaimini vs KP Comparison | ${provLabel}`
      : systemScope === 'kp_system'
      ? `KP System | ${provLabel}`
      : `Parashara & Jaimini | ${provLabel}`;

  renderBanner(writer, {
    superTitle: 'CAREER, JOB-SWITCH & CELESTIAL GOCHARA INTELLIGENCE REPORT',
    title:
      systemScope === 'compare_both'
        ? `${displayName} (${profile.person_id}) — Parashara & Jaimini vs KP Comparison`
        : systemScope === 'kp_system'
        ? `${displayName} (${profile.person_id}) — KP System Career Intelligence`
        : `${displayName} (${profile.person_id}) — Parashara & Jaimini Career Intelligence`,
    subtitle: `${context.anchors.birthLine} | Generated: ${generatedAt}`,
    badge: scopeBadge,
    accentColor: systemScope === 'kp_system' ? COLORS.purple700 : COLORS.amber700,
    bgColor: systemScope === 'kp_system' ? COLORS.purple50 : COLORS.amber50,
    borderColor: systemScope === 'kp_system' ? COLORS.purple500 : COLORS.amber500
  });

  // Anchors Table
  const a = context.anchors;
  writer.renderSectionHeading(
    '1. Deterministic Career Significators (Parashara, Jaimini & KP Anchors)',
    `${context.evaluation.lagnaSign} Lagna`
  );
  writer.renderTable(
    ['Framework', 'Primary Anchor', 'Details', 'Dual / House / CSL Signification'],
    [
      [
        'Parashara D1/D10',
        `10th Lord: ${a.tenthLord}`,
        a.tenthLordSummary
          ? `${a.tenthLordSummary.signName} L${a.tenthLordSummary.hLagna} (${a.tenthLordSummary.nakshatra} P${a.tenthLordSummary.pada})`
          : a.tenthSign,
        `Rules ${a.tenthLordRuledHouses.map(h => `H${h}`).join(' & ')} | L6:${a.sixthLord}, L11:${a.eleventhLord}, L2:${a.secondLord} | D10: ${a.d10LagnaSign} (10L ${a.d10TenthLord})`
      ],
      [
        'Jaimini & Vargas',
        `AmK: ${a.amkPlanet}`,
        `A10: ${a.a10Sign} (L${a.a10HouseL}) | A11: ${a.a11Sign} (L${a.a11HouseL})`,
        `Vargottama: ${a.vargottamaPlanets.length ? a.vargottamaPlanets.join(', ') : 'None'}`
      ],
      [
        'KP System (CSLs)',
        `10CSL: ${a.kp10Csl}`,
        `6th CSL: ${a.kp6Csl} | 11th CSL: ${a.kp11Csl}`,
        a.kpPromiseHeadline
      ],
      [
        'Celestial Gochara',
        '36-Month Triggers',
        a.upcomingGocharaHeadline,
        'Includes Jupiter Star/Vakra (Unemployed Placement) + Saturn Shifts (Career Switch)'
      ]
    ],
    { colWeights: [16, 18, 32, 34], fontSize: 7.2 }
  );

  if (systemScope === 'compare_both') {
    writer.renderSectionHeading(
      '2. Methodology Comparison Overview: Parashara & Jaimini vs. KP System',
      'Side-by-Side Comparison Key'
    );
    writer.renderTable(
      ['Dimension', 'Parashara & Jaimini Method', 'KP System (Krishnamurti Paddhati)'],
      [
        ['Core Career Promise', '10th/6th/11th/2nd Lords, Dual-Lordships, AmK, A10/A11, D10 & Shadbala', '10th, 6th, 11th & 2nd Cuspal Sub-Lords (CSLs) + [2,6,10,11] vs [5,8,12]'],
        ['Event Strength', 'Dignity, Neecha Bhanga, Vargottama, SAV Bhinnashtakavarga points', '4-Step ABCD Hierarchy (S1 Star Occ > S2 Occ > S3 Star Own > S4 Own) + Untenanted'],
        ['Unemployed Placement', 'Jupiter transiting 10L/11L Nakshatra or Vakra over career houses', 'Jupiter Transit Sign-Star-Sub agreeing with [2,6,10,11] Significators + DBA'],
        ['Job Switch / Exit', 'Saturn Gochara shifts + Guru-Shani Double Transit + Dasha switches', 'DBA activating [3,5,9,10,12] + Saturn/Rahu Star-Sub agreement on [3,5,9,10]']
      ],
      { colWeights: [20, 40, 40], fontSize: 7.1 }
    );
  }

  if (systemScope === 'kp_system' || systemScope === 'compare_both') {
    renderKpCuspsTable(writer, context.kpModel, systemScope === 'compare_both' ? '3.' : '2.');
  }

  const systemsToPrint: CareerSystemId[] =
    systemScope === 'compare_both' ? ['parashara_jaimini', 'kp_system'] : [systemScope];

  let nextSectionNum = systemScope === 'compare_both' ? 4 : systemScope === 'kp_system' ? 3 : 2;
  for (const sys of systemsToPrint) {
    const slotId = resolveCareerStorageSlot(sys, providerId);
    const rep = reports[slotId];
    const isKp = sys === 'kp_system';
    const sysLabel = isKp ? 'KP System (Krishnamurti Paddhati)' : 'Parashara & Jaimini + Gochara';
    renderReportBlock(writer, {
      heading: `${nextSectionNum}. ${sysLabel} Career Report — ${provLabel}`,
      providerLabel: provLabel,
      systemLabel: sysLabel,
      report: rep,
      accent: isKp ? COLORS.purple700 : COLORS.amber700,
      bg: isKp ? COLORS.purple50 : COLORS.amber50,
      border: isKp ? COLORS.purple500 : COLORS.amber500,
      emptyNotice: `No ${sysLabel} report has been generated yet for ${provLabel}. Switch to ${sysLabel} and run it to include this comparison.`
    });
    nextSectionNum++;
  }

  applyPageHeadersFooters(
    writer,
    'HOROSCOPE ENGINE - CAREER & GOCHARA INTELLIGENCE',
    `${profile.person_id} (${displayName}) | ${scopeBadge}`,
    `Career Report | ${profile.person_id}`,
    scopeBadge
  );

  return writer.doc;
}

export function downloadCareerPdf(input: CareerPdfExportInput): void {
  const doc = buildCareerPdfDoc(input);
  const ts = createReportFilenameTimestamp();
  const safeId = (input.profile.person_id || 'native').replace(/[^A-Za-z0-9_-]/g, '_');
  const sysTag =
    input.systemScope === 'compare_both'
      ? 'Compare_Parashara_vs_KP'
      : input.systemScope === 'kp_system'
      ? 'KP_System'
      : 'Parashara_Jaimini';
  const provTag = input.providerId === 'gemini_pro' ? 'Gemini' : 'Fable';
  doc.save(`Career_Intelligence_${safeId}_${sysTag}_${provTag}_${ts}.pdf`);
}

// ============================================================================
// 2. ROMANCE / LOVE & MARRIAGE PDF EXPORTER (PARASHARA+JAIMINI / KP / COMPARISON)
// ============================================================================

export interface RomancePdfExportInput {
  profile: Partial<Omit<PersonMaster, 'age'>> & { person_id: string; person_name?: string };
  symbolicLabel?: string;
  context: RomanceCompatibilityComputedContext;
  providerId: RomanceCompatibilityProviderId;
  systemScope: PdfExportSystemScope;
  reports: RomanceReportsByProvider;
}

export function buildRomancePdfDoc(input: RomancePdfExportInput): jsPDF {
  const { profile, symbolicLabel, context, providerId, systemScope, reports } = input;
  const writer = new PdfLayoutWriter();
  const displayName = cleanAscii(symbolicLabel || profile.person_name || profile.person_id);
  const provLabel = providerId === 'gemini_pro' ? 'Google Gemini' : 'Claude Fable';
  const generatedAt = new Date().toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });

  const scopeBadge =
    systemScope === 'compare_both'
      ? `Parashara+Jaimini vs KP Comparison | ${provLabel}`
      : systemScope === 'kp_system'
      ? `KP System | ${provLabel}`
      : `Parashara & Jaimini | ${provLabel}`;

  renderBanner(writer, {
    superTitle: 'LOVE, PARTNER PROFILE, LONGEVITY & CELESTIAL GOCHARA REPORT',
    title:
      systemScope === 'compare_both'
        ? `${displayName} (${profile.person_id}) — Parashara & Jaimini vs KP Love Comparison`
        : systemScope === 'kp_system'
        ? `${displayName} (${profile.person_id}) — KP System Love & Marriage Report`
        : `${displayName} (${profile.person_id}) — Parashara & Jaimini Love & Marriage Report`,
    subtitle: `${context.anchors.birthLine} | Generated: ${generatedAt}`,
    badge: scopeBadge,
    accentColor: systemScope === 'kp_system' ? COLORS.purple700 : COLORS.rose700,
    bgColor: systemScope === 'kp_system' ? COLORS.purple50 : COLORS.rose50,
    borderColor: systemScope === 'kp_system' ? COLORS.purple500 : COLORS.rose700
  });

  const a = context.anchors;
  writer.renderSectionHeading(
    '1. Deterministic Relationship Significators (Parashara, Jaimini & KP Anchors)',
    `${context.evaluation.lagnaSign} Lagna`
  );
  writer.renderTable(
    ['Framework', 'Primary Anchor', 'Details', 'Marriage & Longevity Context'],
    [
      [
        'Parashara D1/D9',
        `7th Lord: ${a.seventhLord}`,
        a.seventhLordSummary
          ? `${a.seventhLordSummary.signName} L${a.seventhLordSummary.hLagna} (${a.seventhLordSummary.nakshatra} P${a.seventhLordSummary.pada}) | D9 H${a.seventhLordSummary.d9House}`
          : a.seventhSign,
        `7th Sign: ${a.seventhSign} | Vargottama: ${a.vargottamaPlanets.length ? a.vargottamaPlanets.join(', ') : 'None'}`
      ],
      [
        'Jaimini (DK & UL)',
        `DK: ${a.dkPlanet} | UL: ${a.ulSign}`,
        a.dkSummary
          ? `DK ${a.dkSummary.signName} L${a.dkSummary.hLagna} (${a.dkSummary.nakshatra} P${a.dkSummary.pada})`
          : a.dkPlanet,
        `UL Lord: ${a.ulLord} (L${a.ulHouseL}) | D7/D30/D2 + SAV/BAV/Shadbala included`
      ],
      [
        'KP System (CSLs)',
        `7th CSL: ${a.kp7Csl}`,
        `5th CSL: ${a.kp5Csl} | 11th CSL: ${a.kp11Csl}`,
        a.kpLovePromiseHeadline
      ],
      [
        'Celestial Gochara',
        '36-Month Triggers',
        a.upcomingLoveGocharaHeadline,
        'Includes Jupiter in 7L/Venus/DK Star & Vakra + Saturn Shifts + Double Transit'
      ]
    ],
    { colWeights: [16, 20, 32, 32], fontSize: 7.2 }
  );

  if (systemScope === 'compare_both') {
    writer.renderSectionHeading(
      '2. Methodology Comparison Overview: Parashara & Jaimini vs. KP System',
      'Side-by-Side Comparison Key'
    );
    writer.renderTable(
      ['Dimension', 'Parashara & Jaimini Method', 'KP System (Krishnamurti Paddhati)'],
      [
        ['Marriage Promise', '7th house/lord, Venus, DK, UL (A12), D9 & D30 harmony checks', '7th, 5th, 2nd & 11th CSLs signifying [2,5,7,11] vs [1,6,10,12]'],
        ['Long-Term vs Short-Term', 'UL continuity, Jupiter/Saturn D9 strength, 6/8 & 2/12 Sambandha breaks', 'Consecutive DBA connectivity to [2,7,11] vs negation [1,6,10,12]'],
        ['Regions & Syllables', '7L D1/D9 directions + 7L/DK/UL-lord Nakshatra Pada Aksharas', '7th CSL & Star-Lord directions + 7th CSL / 7L / DK Nakshatra Aksharas'],
        ['Celestial Gochara', 'Jupiter in 7L/Venus Star/Vakra + Saturn shifts + Guru-Shani Double Transit', 'Jupiter/Saturn/Venus Transit Sign-Star-Sub agreement on [2,5,7,11]']
      ],
      { colWeights: [20, 40, 40], fontSize: 7.1 }
    );
  }

  if (systemScope === 'kp_system' || systemScope === 'compare_both') {
    renderKpCuspsTable(writer, context.kpModel, systemScope === 'compare_both' ? '3.' : '2.');
  }

  const systemsToPrint: RomanceSystemId[] =
    systemScope === 'compare_both' ? ['parashara_jaimini', 'kp_system'] : [systemScope];

  let nextSectionNum = systemScope === 'compare_both' ? 4 : systemScope === 'kp_system' ? 3 : 2;
  for (const sys of systemsToPrint) {
    const slotId = resolveRomanceStorageSlot(sys, providerId);
    const rep = reports[slotId];
    const isKp = sys === 'kp_system';
    const sysLabel = isKp ? 'KP System (Krishnamurti Paddhati)' : 'Parashara & Jaimini + Gochara';
    renderReportBlock(writer, {
      heading: `${nextSectionNum}. ${sysLabel} Love & Marriage Report — ${provLabel}`,
      providerLabel: provLabel,
      systemLabel: sysLabel,
      report: rep,
      accent: isKp ? COLORS.purple700 : COLORS.rose700,
      bg: isKp ? COLORS.purple50 : COLORS.rose50,
      border: isKp ? COLORS.purple500 : COLORS.rose700,
      emptyNotice: `No ${sysLabel} Love/Romance report has been generated yet for ${provLabel}. Switch to ${sysLabel} and run it to include this comparison.`
    });
    nextSectionNum++;
  }

  applyPageHeadersFooters(
    writer,
    'HOROSCOPE ENGINE - LOVE, LONGEVITY & GOCHARA COMPATIBILITY',
    `${profile.person_id} (${displayName}) | ${scopeBadge}`,
    `Love & Marriage Report | ${profile.person_id}`,
    scopeBadge
  );

  return writer.doc;
}

export function downloadRomancePdf(input: RomancePdfExportInput): void {
  const doc = buildRomancePdfDoc(input);
  const ts = createReportFilenameTimestamp();
  const safeId = (input.profile.person_id || 'native').replace(/[^A-Za-z0-9_-]/g, '_');
  const sysTag =
    input.systemScope === 'compare_both'
      ? 'Compare_Parashara_vs_KP'
      : input.systemScope === 'kp_system'
      ? 'KP_System'
      : 'Parashara_Jaimini';
  const provTag = input.providerId === 'gemini_pro' ? 'Gemini' : 'Fable';
  doc.save(`Love_Marriage_Compatibility_${safeId}_${sysTag}_${provTag}_${ts}.pdf`);
}
