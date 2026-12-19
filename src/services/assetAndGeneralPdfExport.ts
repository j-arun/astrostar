import { createReportFilenameTimestamp } from './reportFilename';
import { COLORS, PdfLayoutWriter, pdfSafe as basePdfSafe } from './natalDashaPdfExport';
import {
  AssetCapabilityComputedContext,
  AssetReportsBySlot,
  AssetStorageSlotId,
  StoredAssetCapabilityReport
} from './assetCapabilityService';
import {
  GeneralQuestionSlotId,
  SavedGeneralQuestionItem
} from './generalQuestionMeshService';
import { PersonMaster } from '../data/horoscopeData';

function cleanAscii(raw: unknown): string {
  return basePdfSafe(raw)
    .replace(/\(\s*\)/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function renderBanner(
  writer: PdfLayoutWriter,
  title: string,
  subtitle: string,
  badge: string
): void {
  writer.doc.setFillColor(...COLORS.slate50);
  writer.doc.setDrawColor(...COLORS.amber500);
  writer.doc.setLineWidth(0.45);
  writer.doc.roundedRect(writer.margin, writer.y, writer.contentWidth, 22, 2, 2, 'FD');

  writer.doc.setFillColor(...COLORS.amber500);
  writer.doc.rect(writer.margin, writer.y, 3.2, 22, 'F');

  writer.doc.setFont('helvetica', 'bold');
  writer.doc.setFontSize(12);
  writer.doc.setTextColor(...COLORS.slate950);
  writer.doc.text(cleanAscii(title), writer.margin + 6, writer.y + 9.5);

  writer.doc.setFont('helvetica', 'normal');
  writer.doc.setFontSize(7.6);
  writer.doc.setTextColor(...COLORS.slate600);
  writer.doc.text(cleanAscii(subtitle), writer.margin + 6, writer.y + 15.8);

  writer.doc.setFont('helvetica', 'bold');
  writer.doc.setFontSize(7.2);
  writer.doc.setTextColor(...COLORS.amber700);
  writer.doc.text(cleanAscii(badge), writer.pageWidth - writer.margin - 4, writer.y + 6.2, {
    align: 'right'
  });

  writer.y += 26.5;
}

export function downloadAssetCapabilityPdf(params: {
  profile: Partial<PersonMaster> & { person_id: string };
  symbolicLabel?: string;
  context: AssetCapabilityComputedContext;
  slotId: AssetStorageSlotId;
  reports: AssetReportsBySlot;
}): void {
  const { profile, symbolicLabel, context, slotId, reports } = params;
  const writer = new PdfLayoutWriter();
  const report: StoredAssetCapabilityReport | undefined = reports[slotId];

  const isKp = slotId.startsWith('kp_');
  const providerLabel = slotId.endsWith('claude_fable') ? 'Fable' : 'Gemini';
  const systemLabel = isKp ? 'KP System' : 'Parashara & Jaimini';
  const displayName = symbolicLabel ? `${profile.person_id} (${symbolicLabel})` : profile.person_id;

  renderBanner(
    writer,
    `Asset Capability Report - ${displayName}`,
    `${systemLabel} | ${providerLabel} | Expand / Maintain / Shrink Assessment`,
    new Date().toISOString().slice(0, 10)
  );

  writer.renderSectionHeading('Chart Asset Anchors', cleanAscii(context.anchors.headline));
  if (context.currentAssetsNote) {
    writer.renderRichParagraph(
      `**Optional Current Assets Context:** ${cleanAscii(context.currentAssetsNote)}`,
      writer.margin,
      writer.contentWidth,
      { fontSize: 8.2, lineHeight: 3.9, baseColor: COLORS.slate800 }
    );
  }

  if (report?.success && report.answerMarkdown) {
    writer.renderSectionHeading(`${systemLabel} Analysis (${providerLabel})`);
    writer.renderMarkdown(report.answerMarkdown, COLORS.amber700);

    if (report.followUps?.length) {
      writer.renderSectionHeading(`Follow-Up Asset Q&A (${report.followUps.length})`);
      for (const turn of report.followUps) {
        writer.renderRichParagraph(
          `**Q:** ${cleanAscii(turn.question)}`,
          writer.margin,
          writer.contentWidth,
          { fontSize: 8.4, lineHeight: 4.0, baseColor: COLORS.slate950 }
        );
        writer.renderMarkdown(turn.answerMarkdown, COLORS.amber700);
      }
    }
  } else {
    writer.renderRichParagraph(
      'No generated asset capability report found for the selected system & model.',
      writer.margin,
      writer.contentWidth,
      { fontSize: 8.2, lineHeight: 3.9, baseColor: COLORS.slate600 }
    );
  }

  const ts = createReportFilenameTimestamp();
  writer.doc.save(`Asset_Capability_${profile.person_id}_${slotId}_${ts}.pdf`);
}

export function downloadGeneralQuestionPdf(params: {
  profile: Partial<PersonMaster> & { person_id: string };
  symbolicLabel?: string;
  questionItem: SavedGeneralQuestionItem;
  slotId: GeneralQuestionSlotId;
}): void {
  const { profile, symbolicLabel, questionItem, slotId } = params;
  const writer = new PdfLayoutWriter();
  const slot = questionItem.slots[slotId];
  const isContextual = questionItem.questionMode === 'contextual';

  const isKp = slotId.startsWith('kp_');
  const providerLabel = slotId.endsWith('claude_fable') ? 'Fable' : 'Gemini';
  const systemLabel = isKp ? 'KP System' : 'Parashara & Jaimini';
  const displayName = symbolicLabel ? `${profile.person_id} (${symbolicLabel})` : profile.person_id;

  renderBanner(
    writer,
    isContextual
      ? `Contextual Questioning Report - ${displayName}`
      : `General Questioning Report - ${displayName}`,
    isContextual
      ? `${systemLabel} | ${providerLabel} | 2-Year Active Dasha + 8-Graha Stack (No Moon)`
      : `${systemLabel} | ${providerLabel} | Natal Promise & Delivery Capability Report`,
    new Date().toISOString().slice(0, 10)
  );

  writer.renderSectionHeading('Question');
  writer.renderRichParagraph(
    `**${cleanAscii(questionItem.question)}**`,
    writer.margin,
    writer.contentWidth,
    { fontSize: 9.0, lineHeight: 4.2, baseColor: COLORS.slate950 }
  );

  if (slot?.success) {
    if (isContextual && slot.contextualSummary) {
      const ctx = slot.contextualSummary;
      writer.renderSectionHeading(
        `Contextual Verdict: ${ctx.decision} (${ctx.probabilityPct}%)`,
        `Weightage ${ctx.earnedWeightage} / ${ctx.totalWeightageMax} | ${ctx.askedDate} to ${ctx.horizonEndDate}`
      );
      writer.renderRichParagraph(
        `**Decision:** ${ctx.decision} (${ctx.probabilityPct}% possibility) | **Weightage:** ${cleanAscii(ctx.weightageStatusLabel)} | **Running Dasha:** ${cleanAscii(ctx.currentDashaLabel)}${ctx.peakTriggerWindow ? ` | **Peak 2-Yr Window:** ${cleanAscii(ctx.peakTriggerWindow)}` : ''}`,
        writer.margin,
        writer.contentWidth,
        { fontSize: 8.5, lineHeight: 4.0, baseColor: COLORS.slate950 }
      );
      if (ctx.factors.length > 0) {
        writer.renderSectionHeading('Weightage Breakdown');
        for (const f of ctx.factors) {
          writer.renderRichParagraph(
            `**${cleanAscii(f.label)}** (${cleanAscii(f.category)}): **${f.earnedWeight} / ${f.maxWeight}** [${f.satisfied ? 'Met' : 'Not Met'}]${f.note ? ` - ${cleanAscii(f.note)}` : ''}`,
            writer.margin,
            writer.contentWidth,
            { fontSize: 8.1, lineHeight: 3.9, baseColor: COLORS.slate800 }
          );
        }
      }
      writer.renderSectionHeading('2-Year Dasha & 8-Graha Analysis (Moon Excluded)');
      writer.renderMarkdown(slot.displayMarkdown || slot.answerMarkdown, COLORS.amber700);
    } else {
      if (slot.finalVerdict) {
        writer.renderSectionHeading('Final Verdict');
        writer.renderRichParagraph(
          cleanAscii(slot.finalVerdict.replace(/\n+/g, ' ')),
          writer.margin,
          writer.contentWidth,
          { fontSize: 8.6, lineHeight: 4.1, baseColor: COLORS.slate950 }
        );
      }
      writer.renderSectionHeading('Stage 1 - Natal Promise (Zero Transit Data)');
      writer.renderMarkdown(slot.displayMarkdown || slot.answerMarkdown, COLORS.amber700);

      const validations = Object.values(slot.validationsByWindowId || {});
      if (validations.length > 0) {
        writer.renderSectionHeading(`Stage 2 - Delivery Capability Audits (${validations.length})`);
        for (const v of validations) {
          const deltaStr =
            v.adjustedPct !== null
              ? `Ideal ${v.idealPct}% -> Reality ${v.adjustedPct}% (${v.verdict})`
              : `Ideal ${v.idealPct}% (${v.verdict})`;
          writer.renderRichParagraph(
            `**${v.mdLord} MD > ${v.adLord} AD (${v.startDate} to ${v.endDate})** - ${cleanAscii(deltaStr)}`,
            writer.margin,
            writer.contentWidth,
            { fontSize: 8.5, lineHeight: 4.0, baseColor: COLORS.slate950 }
          );
          if (v.peakSubWindow) {
            writer.renderRichParagraph(
              `Peak Alignment Sub-Window: ${cleanAscii(v.peakSubWindow)}`,
              writer.margin,
              writer.contentWidth,
              { fontSize: 8.0, lineHeight: 3.8, baseColor: COLORS.slate600 }
            );
          }
          writer.renderMarkdown(v.answerMarkdown, COLORS.amber700);
        }
      }
    }
  } else {
    writer.renderRichParagraph(
      'No analysis generated yet for the selected system & model.',
      writer.margin,
      writer.contentWidth,
      { fontSize: 8.2, lineHeight: 3.9, baseColor: COLORS.slate600 }
    );
  }

  const ts = createReportFilenameTimestamp();
  const prefix = isContextual ? 'Contextual_Questioning' : 'General_Questioning';
  writer.doc.save(`${prefix}_${profile.person_id}_${slotId}_${ts}.pdf`);
}
