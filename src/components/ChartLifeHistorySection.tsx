import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  Download,
  Heart,
  Briefcase,
  Activity,
  Users,
  Wallet,
  Sparkles,
  ScrollText,
  Loader2,
  XCircle,
  AlertCircle,
  CheckCircle2,
  Clock,
  HardDrive,
  Eye,
  Copy,
  Check,
  MessageSquarePlus,
  Send
} from 'lucide-react';
import { NatalPlacement, PersonMaster } from '../data/horoscopeData';
import { DashaIntervalItem } from '../data/apiService';
import { NatalAspectId, NatalV1EnrichmentInput } from '../services/natalDashaPromiseEngine';
import {
  buildCompleteLifeHistoryContext,
  buildLifeHistoryFollowUpPrompt,
  fetchPersonFullLifelineBundle,
  formatLifeHistoryPromptForCopy,
  LifeHistoryComputedContext,
  LifeHistoryFollowUpTurn,
  LifeHistoryProviderId,
  MAX_LIFE_HISTORY_FOLLOW_UPS,
  runLifeHistoryFollowUpQuestion,
  runSingleProviderLifeHistory,
  StoredLifeHistoryReport
} from '../services/lifeHistoryService';
import { downloadLifeHistoryPdf } from '../services/lifeHistoryPdfExport';

interface ChartLifeHistorySectionProps {
  personId: string;
  profile: Partial<PersonMaster> & { person_id: string; person_name?: string };
  symbolicLabel?: string;
  placements: NatalPlacement[];
  enrichment?: NatalV1EnrichmentInput;
  expanded: boolean;
  onToggleExpand: () => void;
  reports: Partial<Record<LifeHistoryProviderId, StoredLifeHistoryReport>>;
  isLoadingSavedReports?: boolean;
  onReportGenerated: (providerId: LifeHistoryProviderId, result: StoredLifeHistoryReport) => void;
  onFollowUpGenerated?: (providerId: LifeHistoryProviderId, turn: LifeHistoryFollowUpTurn) => void;
  onContextReady?: (ctx: LifeHistoryComputedContext) => void;
}

function normalizeLifeHistoryMarkdown(raw: string): string {
  let text = (raw || '').replace(/\r\n/g, '\n').trim();
  const outerFenceMatch = text.match(/^```(?:markdown|md)?\s*\n([\s\S]*?)\n```$/i);
  if (outerFenceMatch) {
    text = outerFenceMatch[1].trim();
  }
  return text;
}

function renderInlineMarkdown(text: string): React.ReactNode {
  const segments = text.split(/(<br\s*\/?>)/gi);
  if (segments.length > 1) {
    return (
      <>
        {segments.map((seg, idx) =>
          /^<br\s*\/?>$/i.test(seg) ? (
            <br key={`br-${idx}`} />
          ) : (
            <React.Fragment key={`seg-${idx}`}>{renderInlineTokens(seg)}</React.Fragment>
          )
        )}
      </>
    );
  }
  return renderInlineTokens(text);
}

function renderInlineTokens(text: string): React.ReactNode[] {
  const tokenRegex =
    /(\*\*\*[^*\n]+\*\*\*|\*\*[^*\n]+\*\*|`[^`\n]+`|\[[^\]\n]+\]\(https?:\/\/[^)\s]+\)|\*[^*\n]+\*|(?<![\w])_[^_\n]+_(?![\w]))/g;
  const parts = text.split(tokenRegex);
  return parts.map((part, idx) => {
    if (!part) return <React.Fragment key={idx} />;
    if (part.startsWith('***') && part.endsWith('***') && part.length > 6) {
      return (
        <strong key={idx} className="font-semibold italic text-slate-950 dark:text-white">
          {part.slice(3, -3)}
        </strong>
      );
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-950 dark:text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-white/10 text-amber-900 dark:text-amber-300 text-[0.86em] font-mono"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('[') && part.includes('](') && part.endsWith(')')) {
      const m = part.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
      if (m) {
        return (
          <a
            key={idx}
            href={m[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="underline decoration-amber-600/50 underline-offset-2 text-amber-800 dark:text-amber-300 hover:opacity-80 transition"
          >
            {m[1]}
          </a>
        );
      }
    }
    if (
      ((part.startsWith('*') && part.endsWith('*')) || (part.startsWith('_') && part.endsWith('_'))) &&
      part.length > 2
    ) {
      return (
        <em key={idx} className="italic text-slate-800 dark:text-slate-100">
          {part.slice(1, -1)}
        </em>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function splitMarkdownTableRow(row: string): string[] {
  let clean = row.trim();
  if (clean.startsWith('|')) clean = clean.slice(1);
  if (clean.endsWith('|')) clean = clean.slice(0, -1);
  const cells: string[] = [];
  let current = '';
  for (let idx = 0; idx < clean.length; idx++) {
    if (clean[idx] === '\\' && clean[idx + 1] === '|') {
      current += '|';
      idx++;
    } else if (clean[idx] === '|') {
      cells.push(current.trim());
      current = '';
    } else {
      current += clean[idx];
    }
  }
  cells.push(current.trim());
  return cells;
}

function isTableSeparatorRow(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('-')) return false;
  const stripped = trimmed.replace(/\|/g, '').trim();
  return stripped.length > 0 && /^[\s:-]+$/.test(stripped);
}

function parseTableAlignments(sepLine: string): Array<'left' | 'center' | 'right'> {
  return splitMarkdownTableRow(sepLine).map(cell => {
    const c = cell.trim();
    if (c.startsWith(':') && c.endsWith(':')) return 'center';
    if (c.endsWith(':')) return 'right';
    return 'left';
  });
}

interface ParsedListItem {
  text: string;
  children: ParsedListBlock | null;
}

interface ParsedListBlock {
  ordered: boolean;
  items: ParsedListItem[];
}

function matchListLine(rawLine: string): { indent: number; ordered: boolean; content: string } | null {
  const m = rawLine.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
  if (!m) return null;
  const indent = m[1].replace(/\t/g, '  ').length;
  const ordered = /^\d/.test(m[2]);
  return { indent, ordered, content: m[3] };
}

function parseNestedList(
  lines: string[],
  startIdx: number,
  baseIndent: number,
  ordered: boolean
): { block: ParsedListBlock; nextIdx: number } {
  const items: ParsedListItem[] = [];
  let i = startIdx;

  while (i < lines.length) {
    const raw = lines[i];
    if (!raw.trim()) {
      // Peek ahead: keep list alive only if next non-empty line continues same list level
      let peek = i + 1;
      while (peek < lines.length && !lines[peek].trim()) peek++;
      const nextMatch = peek < lines.length ? matchListLine(lines[peek]) : null;
      if (nextMatch && nextMatch.indent >= baseIndent) {
        i = peek;
        continue;
      }
      break;
    }

    const m = matchListLine(raw);
    if (!m) break;
    if (m.indent < baseIndent) break;
    if (m.indent === baseIndent && m.ordered !== ordered) break;

    if (m.indent > baseIndent) {
      if (items.length > 0) {
        const sub = parseNestedList(lines, i, m.indent, m.ordered);
        items[items.length - 1].children = sub.block;
        i = sub.nextIdx;
        continue;
      }
    }

    let text = m.content.trim();
    i++;

    // Consume soft continuation lines indented under this list item
    while (i < lines.length) {
      const contRaw = lines[i];
      const contTrimmed = contRaw.trim();
      if (!contTrimmed) break;
      if (matchListLine(contRaw)) break;
      if (/^(#{1,6}\s|>|```|[-*_]{3,}$|\|)/.test(contTrimmed)) break;
      const contIndent = contRaw.replace(/\t/g, '  ').match(/^(\s*)/)?.[1].length || 0;
      if (contIndent > baseIndent) {
        text += ' ' + contTrimmed;
        i++;
      } else {
        break;
      }
    }

    // Consume immediate nested sub-list if present
    if (i < lines.length) {
      const subMatch = matchListLine(lines[i]);
      if (subMatch && subMatch.indent > baseIndent) {
        const sub = parseNestedList(lines, i, subMatch.indent, subMatch.ordered);
        items.push({ text, children: sub.block });
        i = sub.nextIdx;
        continue;
      }
    }

    items.push({ text, children: null });
  }

  return { block: { ordered, items }, nextIdx: i };
}

function renderListBlock(block: ParsedListBlock, keyPrefix: string, depth = 0): React.ReactNode {
  const isTop = depth === 0;
  if (block.ordered) {
    return (
      <ol
        key={keyPrefix}
        className={`list-decimal pl-5 sm:pl-6 font-serif text-[14.5px] sm:text-[15px] leading-[1.78] text-slate-800 dark:text-slate-200/95 marker:font-sans marker:text-xs marker:font-semibold marker:text-amber-700 dark:marker:text-amber-300 ${
          isTop ? 'my-3.5 space-y-2 max-w-[78ch]' : 'mt-1.5 mb-1 space-y-1.5'
        }`}
      >
        {block.items.map((item, idx) => (
          <li key={`${keyPrefix}-oi-${idx}`} className="pl-1">
            <span>{renderInlineMarkdown(item.text)}</span>
            {item.children && renderListBlock(item.children, `${keyPrefix}-sub-${idx}`, depth + 1)}
          </li>
        ))}
      </ol>
    );
  }

  return (
    <ul
      key={keyPrefix}
      className={`pl-5 font-serif text-[14.5px] sm:text-[15px] leading-[1.78] text-slate-800 dark:text-slate-200/95 ${
        isTop ? 'list-disc my-3.5 space-y-2 max-w-[78ch]' : 'list-[circle] mt-1.5 mb-1 space-y-1.5'
      } marker:text-amber-700/75 dark:marker:text-amber-300/75`}
    >
      {block.items.map((item, idx) => (
        <li key={`${keyPrefix}-ui-${idx}`} className="pl-1">
          <span>{renderInlineMarkdown(item.text)}</span>
          {item.children && renderListBlock(item.children, `${keyPrefix}-sub-${idx}`, depth + 1)}
        </li>
      ))}
    </ul>
  );
}

export function renderEditorialMarkdown(md: string): React.ReactNode {
  const cleanMd = normalizeLifeHistoryMarkdown(md);
  if (!cleanMd) return null;

  const lines = cleanMd.split('\n');
  const elements: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code blocks
    if (trimmed.startsWith('```')) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      elements.push(
        <pre
          key={`code-${i}`}
          className="my-4 p-4 rounded-xl bg-slate-100/90 dark:bg-slate-900/75 border border-slate-200/90 dark:border-white/10 font-mono text-xs leading-relaxed text-slate-800 dark:text-slate-200 overflow-x-auto"
        >
          <code>{codeLines.join('\n')}</code>
        </pre>
      );
      continue;
    }

    // Horizontal rules
    if (/^([-*_])(?:\s*\1){2,}\s*$/.test(trimmed)) {
      elements.push(
        <hr
          key={`hr-${i}`}
          className="my-7 border-0 h-px bg-gradient-to-r from-transparent via-slate-300 dark:via-white/15 to-transparent"
        />
      );
      i++;
      continue;
    }

    // Markdown pipe tables (header row + separator row + body rows)
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      isTableSeparatorRow(lines[i + 1])
    ) {
      const header = splitMarkdownTableRow(lines[i]);
      const alignments = parseTableAlignments(lines[i + 1]);
      i += 2;
      const bodyRows: string[][] = [];
      while (i < lines.length) {
        const rTrim = lines[i].trim();
        if (!rTrim || !rTrim.includes('|')) break;
        if (!isTableSeparatorRow(rTrim)) {
          bodyRows.push(splitMarkdownTableRow(lines[i]));
        }
        i++;
      }

      elements.push(
        <div key={`tbl-${i}`} className="glass-table-wrap overflow-x-auto my-6 rounded-xl">
          <table className="w-full text-xs font-sans text-left border-collapse">
            <thead className="glass-thead text-amber-900 dark:text-amber-300">
              <tr>
                {header.map((h, cIdx) => {
                  const align = alignments[cIdx] || 'left';
                  const alignCls =
                    align === 'center' ? 'text-center' : align === 'right' ? 'text-right' : 'text-left';
                  return (
                    <th
                      key={cIdx}
                      className={`px-4 py-3 font-bold tracking-wide text-[11px] uppercase whitespace-nowrap ${alignCls}`}
                    >
                      {renderInlineMarkdown(h)}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="glass-tbody">
              {bodyRows.map((row, rIdx) => (
                <tr key={rIdx}>
                  {header.map((_, cIdx) => {
                    const cell = row[cIdx] ?? '';
                    const align = alignments[cIdx] || 'left';
                    const alignCls =
                      align === 'center' ? 'text-center' : align === 'right' ? 'text-right' : 'text-left';
                    return (
                      <td
                        key={cIdx}
                        className={`px-4 py-3 text-slate-700 dark:text-slate-200 align-top leading-relaxed tabular-nums ${alignCls}`}
                      >
                        {renderInlineMarkdown(cell)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Headings (# to ######)
    const headingMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const headingText = headingMatch[2].replace(/\s+#+\s*$/, '').trim();
      if (level === 1) {
        elements.push(
          <h2
            key={`h1-${i}`}
            className="font-serif text-xl sm:text-2xl font-semibold tracking-tight text-slate-950 dark:text-white mt-2 mb-4 pb-3 border-b border-slate-200/90 dark:border-white/10 max-w-[78ch]"
          >
            {renderInlineMarkdown(headingText)}
          </h2>
        );
      } else if (level === 2) {
        elements.push(
          <h3
            key={`h2-${i}`}
            className="font-sans text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white mt-8 mb-3 pt-4 border-t border-slate-200/80 dark:border-white/10 max-w-[78ch]"
          >
            {renderInlineMarkdown(headingText)}
          </h3>
        );
      } else if (level === 3) {
        elements.push(
          <h4
            key={`h3-${i}`}
            className="font-sans text-[15px] sm:text-base font-bold text-amber-800 dark:text-amber-300 mt-7 mb-2.5 pb-1.5 border-b border-amber-700/15 dark:border-amber-300/15 max-w-[78ch]"
          >
            {renderInlineMarkdown(headingText)}
          </h4>
        );
      } else {
        elements.push(
          <h5
            key={`h4-${i}`}
            className="font-sans text-xs sm:text-[13px] font-bold uppercase tracking-wider text-slate-700 dark:text-sky-300 mt-5 mb-2 max-w-[78ch]"
          >
            {renderInlineMarkdown(headingText)}
          </h5>
        );
      }
      i++;
      continue;
    }

    // Blockquotes (> ...)
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      elements.push(
        <blockquote
          key={`bq-${i}`}
          className="my-5 px-5 py-3.5 rounded-xl bg-amber-50/75 dark:bg-sky-950/35 border border-amber-200/75 dark:border-sky-400/20 font-serif italic text-[14.5px] leading-[1.78] text-slate-700 dark:text-slate-200 max-w-[76ch]"
        >
          {renderInlineMarkdown(quoteLines.join(' '))}
        </blockquote>
      );
      continue;
    }

    // Ordered or Unordered Lists (with nested indent support)
    const listMatch = matchListLine(rawLine);
    if (listMatch) {
      const { block, nextIdx } = parseNestedList(lines, i, listMatch.indent, listMatch.ordered);
      elements.push(renderListBlock(block, `list-${i}`, 0));
      i = nextIdx;
      continue;
    }

    // Paragraph (combine consecutive non-block lines)
    const paraLines: string[] = [trimmed];
    i++;
    while (i < lines.length) {
      const nextRaw = lines[i];
      const nextTrim = nextRaw.trim();
      if (!nextTrim) break;
      if (
        nextTrim.startsWith('```') ||
        /^([-*_])(?:\s*\1){2,}\s*$/.test(nextTrim) ||
        /^#{1,6}\s+/.test(nextTrim) ||
        nextTrim.startsWith('>') ||
        matchListLine(nextRaw) ||
        (nextTrim.includes('|') && i + 1 < lines.length && isTableSeparatorRow(lines[i + 1]))
      ) {
        break;
      }
      paraLines.push(nextTrim);
      i++;
    }

    const paraText = paraLines.join(' ');
    elements.push(
      <p
        key={`p-${i}`}
        className="font-serif text-[15px] sm:text-[15.5px] leading-[1.82] text-slate-800 dark:text-slate-200/95 my-3 max-w-[78ch] antialiased"
      >
        {renderInlineMarkdown(paraText)}
      </p>
    );
  }

  return <div className="space-y-0.5">{elements}</div>;
}

function getLifeStageTag(idx: number, total: number): string {
  if (idx <= 2) return 'Early Life';
  if (idx <= Math.max(5, Math.floor(total * 0.65))) return 'Middle Life';
  return 'Later Life';
}

export const ChartLifeHistorySection: React.FC<ChartLifeHistorySectionProps> = ({
  personId,
  profile,
  symbolicLabel,
  placements,
  enrichment,
  expanded,
  onToggleExpand,
  reports,
  isLoadingSavedReports = false,
  onReportGenerated,
  onFollowUpGenerated,
  onContextReady
}) => {
  const [loadedIntervals, setLoadedIntervals] = useState<DashaIntervalItem[] | undefined>(undefined);
  const [loadedEnrichment, setLoadedEnrichment] = useState<NatalV1EnrichmentInput | undefined>(enrichment);
  const [customFocusNote, setCustomFocusNote] = useState<string>('');
  const [activeProviderTab, setActiveProviderTab] = useState<LifeHistoryProviderId>(() =>
    reports.claude_fable?.success && !reports.gemini_pro?.success ? 'claude_fable' : 'gemini_pro'
  );
  const userPickedTabRef = useRef(false);
  const [runningProvider, setRunningProvider] = useState<LifeHistoryProviderId | null>(null);
  const [copiedPrompt, setCopiedPrompt] = useState<boolean>(false);

  const [askComposerOpenByProvider, setAskComposerOpenByProvider] = useState<Partial<Record<LifeHistoryProviderId, boolean>>>({});
  const [followUpDraftByProvider, setFollowUpDraftByProvider] = useState<Partial<Record<LifeHistoryProviderId, string>>>({});
  const [runningFollowUpProvider, setRunningFollowUpProvider] = useState<LifeHistoryProviderId | null>(null);
  const [followUpErrorByProvider, setFollowUpErrorByProvider] = useState<Partial<Record<LifeHistoryProviderId, string>>>({});
  const [copiedFollowUpKey, setCopiedFollowUpKey] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const followUpAbortRef = useRef<AbortController | null>(null);
  const followUpTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoadedIntervals(undefined);
    setLoadedEnrichment(enrichment);
    setAskComposerOpenByProvider({});
    setFollowUpDraftByProvider({});
    setFollowUpErrorByProvider({});

    fetchPersonFullLifelineBundle(personId, profile, placements).then(bundle => {
      if (cancelled) return;
      if (bundle.apiIntervals?.length) setLoadedIntervals(bundle.apiIntervals);
      if (bundle.enrichment) setLoadedEnrichment(bundle.enrichment);
    });

    return () => {
      cancelled = true;
      abortRef.current?.abort();
      followUpAbortRef.current?.abort();
    };
  }, [personId]);

  const computedContext = useMemo(() => {
    return buildCompleteLifeHistoryContext({
      personId,
      profile,
      placements,
      apiIntervals: loadedIntervals,
      enrichment: loadedEnrichment || enrichment,
      customFocusNote
    });
  }, [personId, profile, placements, loadedIntervals, loadedEnrichment, enrichment, customFocusNote]);

  useEffect(() => {
    onContextReady?.(computedContext);
  }, [computedContext]);

  useEffect(() => {
    if (!userPickedTabRef.current && !reports.gemini_pro?.success && reports.claude_fable?.success) {
      setActiveProviderTab('claude_fable');
    }
  }, [reports.gemini_pro?.success, reports.claude_fable?.success]);

  const geminiReport = reports.gemini_pro;
  const fableReport = reports.claude_fable;
  const isGeminiGenerated = Boolean(geminiReport?.success);
  const isFableGenerated = Boolean(fableReport?.success);

  const handleRunProvider = async (providerId: LifeHistoryProviderId) => {
    if (runningProvider !== null || isLoadingSavedReports) return;
    if (providerId === 'gemini_pro' && isGeminiGenerated) return;
    if (providerId === 'claude_fable' && isFableGenerated) return;

    userPickedTabRef.current = true;
    setActiveProviderTab(providerId);
    setRunningProvider(providerId);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      let ctxToRun = computedContext;
      if (!loadedIntervals) {
        const bundle = await fetchPersonFullLifelineBundle(personId, profile, placements);
        if (bundle.apiIntervals?.length || bundle.enrichment) {
          if (bundle.apiIntervals?.length) setLoadedIntervals(bundle.apiIntervals);
          if (bundle.enrichment) setLoadedEnrichment(bundle.enrichment);
          ctxToRun = buildCompleteLifeHistoryContext({
            personId,
            profile: bundle.profile,
            placements: bundle.placements,
            apiIntervals: bundle.apiIntervals,
            enrichment: bundle.enrichment || loadedEnrichment || enrichment,
            customFocusNote
          });
        }
      }

      const result = await runSingleProviderLifeHistory({
        providerId,
        context: ctxToRun,
        abortSignal: controller.signal
      });
      onReportGenerated(providerId, result);
    } finally {
      abortRef.current = null;
      setRunningProvider(null);
    }
  };

  const handleCancelRun = () => {
    abortRef.current?.abort();
  };

  const activeReport = reports[activeProviderTab];

  const copyPlainText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } catch {}
      document.body.removeChild(ta);
    }
  };

  const handleCopyGenerationPrompt = async () => {
    const sys =
      activeReport?.success && activeReport.systemInstructionUsed
        ? activeReport.systemInstructionUsed
        : computedContext.promptResult.systemInstruction;
    const usr =
      activeReport?.success && activeReport.promptUsed
        ? activeReport.promptUsed
        : computedContext.promptResult.prompt;
    const fullPromptText = formatLifeHistoryPromptForCopy(sys, usr);
    await copyPlainText(fullPromptText);
    setCopiedPrompt(true);
    setTimeout(() => setCopiedPrompt(false), 2000);
  };

  const handleOpenAskComposer = (providerId: LifeHistoryProviderId) => {
    setFollowUpErrorByProvider(prev => ({ ...prev, [providerId]: undefined }));
    setAskComposerOpenByProvider(prev => ({ ...prev, [providerId]: true }));
    requestAnimationFrame(() => {
      followUpTextareaRef.current?.focus();
    });
  };

  const handleCopyFollowUpDraftPrompt = async (providerId: LifeHistoryProviderId) => {
    const targetReport = reports[providerId];
    if (!targetReport?.success) return;
    const draft = (followUpDraftByProvider[providerId] || '').trim();
    const { prompt, systemInstruction } = buildLifeHistoryFollowUpPrompt({
      providerId,
      context: computedContext,
      priorReport: targetReport,
      followUpQuestion: draft || '(Write your specific follow-up question here)'
    });
    await copyPlainText(formatLifeHistoryPromptForCopy(systemInstruction, prompt));
    const key = `draft-${providerId}`;
    setCopiedFollowUpKey(key);
    setTimeout(() => setCopiedFollowUpKey(prev => (prev === key ? null : prev)), 2000);
  };

  const handleCopySavedFollowUpPrompt = async (
    turn: LifeHistoryFollowUpTurn,
    providerId: LifeHistoryProviderId
  ) => {
    const targetReport = reports[providerId];
    let sys = turn.systemInstructionUsed || '';
    let usr = turn.promptUsed || '';
    if (!usr && targetReport?.success) {
      const rebuilt = buildLifeHistoryFollowUpPrompt({
        providerId,
        context: computedContext,
        priorReport: targetReport,
        followUpQuestion: turn.question
      });
      sys = rebuilt.systemInstruction;
      usr = rebuilt.prompt;
    }
    await copyPlainText(formatLifeHistoryPromptForCopy(sys, usr));
    setCopiedFollowUpKey(turn.id);
    setTimeout(() => setCopiedFollowUpKey(prev => (prev === turn.id ? null : prev)), 2000);
  };

  const handleSubmitFollowUpQuestion = async (providerId: LifeHistoryProviderId) => {
    const targetReport = reports[providerId];
    const questionText = (followUpDraftByProvider[providerId] || '').trim();
    const existingFollowUps = Array.isArray(targetReport?.followUps) ? targetReport.followUps : [];

    if (!targetReport?.success || !questionText) return;
    if (existingFollowUps.length >= MAX_LIFE_HISTORY_FOLLOW_UPS) return;
    if (runningFollowUpProvider !== null || runningProvider !== null || isLoadingSavedReports) return;

    setFollowUpErrorByProvider(prev => ({ ...prev, [providerId]: undefined }));
    setRunningFollowUpProvider(providerId);
    const controller = new AbortController();
    followUpAbortRef.current = controller;

    try {
      let ctxToRun = computedContext;
      if (!loadedIntervals) {
        const bundle = await fetchPersonFullLifelineBundle(personId, profile, placements);
        if (bundle.apiIntervals?.length || bundle.enrichment) {
          if (bundle.apiIntervals?.length) setLoadedIntervals(bundle.apiIntervals);
          if (bundle.enrichment) setLoadedEnrichment(bundle.enrichment);
          ctxToRun = buildCompleteLifeHistoryContext({
            personId,
            profile: bundle.profile,
            placements: bundle.placements,
            apiIntervals: bundle.apiIntervals,
            enrichment: bundle.enrichment || loadedEnrichment || enrichment,
            customFocusNote
          });
        }
      }

      const result = await runLifeHistoryFollowUpQuestion({
        providerId,
        context: ctxToRun,
        priorReport: targetReport,
        followUpQuestion: questionText,
        abortSignal: controller.signal
      });

      if (result.success && result.turn) {
        onFollowUpGenerated?.(providerId, result.turn);
        setFollowUpDraftByProvider(prev => ({ ...prev, [providerId]: '' }));
        setAskComposerOpenByProvider(prev => ({ ...prev, [providerId]: false }));
      } else if (!result.cancelled) {
        setFollowUpErrorByProvider(prev => ({
          ...prev,
          [providerId]: result.error || 'Failed to get clarification for this question.'
        }));
      }
    } finally {
      followUpAbortRef.current = null;
      setRunningFollowUpProvider(null);
    }
  };

  const handleCancelFollowUpRun = () => {
    followUpAbortRef.current?.abort();
  };

  const handleDownloadActivePdf = () => {
    downloadLifeHistoryPdf({
      profile: computedContext.profile,
      symbolicLabel,
      placements: computedContext.placements,
      dashaTree: computedContext.dashaTree,
      evaluation: computedContext.evaluation,
      lifetimeEval: computedContext.lifetimeEval,
      providerScope: activeProviderTab,
      reports
    });
  };

  const activePdfTitle =
    activeProviderTab === 'gemini_pro' ? 'Download Gemini Overview PDF' : 'Download Fable Overview PDF';

  const pillars: Array<{ id: NatalAspectId; title: string; icon: React.ComponentType<{ className?: string }>; color: string }> = [
    { id: 'family', title: 'Family Life', icon: Users, color: 'text-purple-700 dark:text-purple-300' },
    { id: 'career', title: 'Career', icon: Briefcase, color: 'text-cyan-700 dark:text-cyan-300' },
    { id: 'health', title: 'Health', icon: Activity, color: 'text-emerald-700 dark:text-emerald-300' },
    { id: 'love', title: 'Love & Romance', icon: Heart, color: 'text-rose-700 dark:text-rose-300' },
    { id: 'finance', title: 'Income & Finance', icon: Wallet, color: 'text-amber-700 dark:text-amber-300' }
  ];

  return (
    <div className="glass-panel rounded-2xl overflow-hidden transition-all">
      {/* Header */}
      <div
        onClick={onToggleExpand}
        className="glass-header-slab p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-2 cursor-pointer select-none"
      >
        <div className="flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-amber-700 dark:text-amber-300" />
          <h4 className="text-sm font-bold text-slate-900 dark:text-white">
            5. Complete Life History &amp; Life Overview
          </h4>
        </div>
        <div className="flex items-center gap-3">
          {(isGeminiGenerated || isFableGenerated) && (
            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
              {[isGeminiGenerated ? 'Gemini Ready' : null, isFableGenerated ? 'Fable Ready' : null]
                .filter(Boolean)
                .join(' · ')}
            </span>
          )}
          <button
            type="button"
            className="glass-control p-1.5 rounded-lg text-slate-700 dark:text-slate-300 transition cursor-pointer"
            title={expanded ? 'Minimize Life History' : 'Expand Life History'}
          >
            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="p-4 sm:p-5 space-y-5">
          {/* 5-Pillar Natal Summary + Life Lifeline Preview */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 glass-subpanel rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-300/60 dark:border-white/10 pb-2">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  5 Core Life History Pillars (Chart Baseline)
                </span>
                <span className="text-[11px] font-mono text-slate-600 dark:text-slate-400">
                  D1 + D9 + Vargas + SAV + Shadbala
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {pillars.map(p => {
                  const Icon = p.icon;
                  const base = computedContext.evaluation.baselineAspects[p.id];
                  return (
                    <div
                      key={p.id}
                      className="glass-control rounded-xl p-2.5 flex items-start justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                          <Icon className={`w-3.5 h-3.5 shrink-0 ${p.color}`} />
                          <span>{p.title}</span>
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 truncate" title={base.verdict}>
                          {base.verdict}
                        </div>
                      </div>
                      <span className="text-xs font-mono font-bold text-amber-800 dark:text-amber-300 tabular-nums shrink-0">
                        {base.score}%
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-5 glass-subpanel rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-300/60 dark:border-white/10 pb-2">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  Life Lifeline (Vimshottari Spine)
                </span>
                <span className="text-[11px] font-mono text-amber-700 dark:text-amber-300 tabular-nums">
                  {computedContext.dashaTree.length} Mahadashas
                </span>
              </div>
              <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
                {computedContext.dashaTree.map((md, idx) => {
                  const refIso = computedContext.lifetimeEval.referenceDateIso;
                  const isActive = md.startDate <= refIso && md.endDate >= refIso;
                  const isPast = md.endDate < refIso;
                  return (
                    <div
                      key={md.index}
                      className={`px-2.5 py-1.5 rounded-lg border text-[11px] flex items-center justify-between gap-2 ${
                        isActive
                          ? 'bg-amber-500/15 border-amber-500/50 text-amber-900 dark:text-amber-200'
                          : isPast
                          ? 'bg-black/5 dark:bg-white/5 border-slate-300/40 dark:border-white/10 text-slate-500 dark:text-slate-400'
                          : 'glass-control text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono font-bold text-amber-700 dark:text-amber-400 shrink-0 tabular-nums">MD{md.index}</span>
                        <span className="font-semibold truncate">{md.cleanMdLord}</span>
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 shrink-0">
                          · {getLifeStageTag(idx, computedContext.dashaTree.length)}
                        </span>
                      </div>
                      <span className="font-mono text-[10px] shrink-0 tabular-nums">
                        {md.startDate.slice(0, 4)}–{md.endDate.slice(0, 4)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Unified Complete Life History Workspace */}
          <div className="glass-subpanel rounded-2xl overflow-hidden">
            {/* Toolbar: State-Transitioning Provider Controls + Icon-Only PDF Download */}
            <div className="glass-header-slab px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {/* Gemini control: Generate before creation -> Gemini Life History once generated */}
                {isGeminiGenerated ? (
                  <button
                    type="button"
                    onClick={() => {
                      userPickedTabRef.current = true;
                      setActiveProviderTab('gemini_pro');
                    }}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                      activeProviderTab === 'gemini_pro'
                        ? 'glass-nav-active text-white dark:text-amber-100'
                        : 'glass-control text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                    }`}
                  >
                    <span>Gemini Life History</span>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={runningProvider !== null || isLoadingSavedReports}
                    onClick={() => handleRunProvider('gemini_pro')}
                    title="Generate Complete Life History using Google Gemini"
                    className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap shrink-0 ${
                      runningProvider !== null || isLoadingSavedReports
                        ? 'glass-control text-slate-400 cursor-not-allowed'
                        : 'glass-btn-primary text-slate-950 cursor-pointer'
                    }`}
                  >
                    {runningProvider === 'gemini_pro' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {runningProvider === 'gemini_pro' ? 'Generating Gemini...' : 'Gemini Generate'}
                    </span>
                  </button>
                )}

                {/* Fable control: Generate before creation -> Fable Life History once generated */}
                {isFableGenerated ? (
                  <button
                    type="button"
                    onClick={() => {
                      userPickedTabRef.current = true;
                      setActiveProviderTab('claude_fable');
                    }}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                      activeProviderTab === 'claude_fable'
                        ? 'bg-purple-600 text-white shadow'
                        : 'glass-control text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                    }`}
                  >
                    <span>Fable Life History</span>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={runningProvider !== null || isLoadingSavedReports}
                    onClick={() => handleRunProvider('claude_fable')}
                    title="Generate Complete Life History using Fable"
                    className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap shrink-0 ${
                      runningProvider !== null || isLoadingSavedReports
                        ? 'glass-control text-slate-400 cursor-not-allowed'
                        : 'bg-purple-600 hover:bg-purple-500 text-white cursor-pointer border-t border-purple-300/40 shadow'
                    }`}
                  >
                    {runningProvider === 'claude_fable' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ScrollText className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {runningProvider === 'claude_fable' ? 'Generating Fable...' : 'Fable Generate'}
                    </span>
                  </button>
                )}

                {runningProvider !== null && (
                  <button
                    type="button"
                    onClick={handleCancelRun}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-800 dark:text-rose-200 border border-rose-500/40 text-xs font-semibold cursor-pointer transition whitespace-nowrap shrink-0"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Cancel</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleCopyGenerationPrompt}
                  className={`h-9 px-2.5 rounded-xl flex items-center justify-center gap-1 cursor-pointer transition shrink-0 ${
                    copiedPrompt
                      ? 'bg-emerald-500/20 border border-emerald-500/50 text-emerald-700 dark:text-emerald-300'
                      : 'glass-control text-slate-700 dark:text-slate-200 hover:text-amber-700 dark:hover:text-amber-300'
                  }`}
                  title={
                    copiedPrompt
                      ? 'Generation prompt copied to clipboard!'
                      : 'Copy the exact prompt used to generate this Life History'
                  }
                  aria-label="Copy generation prompt to clipboard"
                >
                  {copiedPrompt ? (
                    <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <>
                      <Eye className="w-4 h-4" />
                      <Copy className="w-3 h-3 opacity-75" />
                    </>
                  )}
                </button>
              </div>

              {/* Icon-only Contextual Download Button (Gemini or Fable Overview PDF based on selection) */}
              <button
                type="button"
                onClick={handleDownloadActivePdf}
                className="glass-btn-primary w-9 h-9 rounded-xl flex items-center justify-center text-slate-950 cursor-pointer transition shrink-0"
                title={activePdfTitle}
                aria-label={activePdfTitle}
              >
                <Download className="w-4 h-4" />
              </button>
            </div>

            {/* Optional focus note shown only while at least one engine has not yet generated */}
            {(!isGeminiGenerated || !isFableGenerated) && (
              <div className="px-4 sm:px-5 pt-3.5">
                <input
                  type="text"
                  value={customFocusNote}
                  onChange={e => setCustomFocusNote(e.target.value)}
                  placeholder="Optional focus note before generating (e.g., Emphasize middle-life revenue streams or marriage timing)..."
                  className="glass-control w-full rounded-xl px-3.5 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500/60"
                />
              </div>
            )}

            {/* Narrative Content Area */}
            <div className="p-4 sm:p-5">
              {runningProvider === activeProviderTab ? (
                <div className="py-12 flex flex-col items-center justify-center text-center space-y-3">
                  <Loader2 className="w-7 h-7 text-amber-600 dark:text-amber-400 animate-spin" />
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    Generating Complete Life History via{' '}
                    {activeProviderTab === 'gemini_pro' ? 'Gemini' : 'Fable'}...
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 max-w-lg leading-relaxed">
                    Synthesizing D1, D9, Divisional Vargas, SAV/BAV, Shadbala, Yogas, and the full Vimshottari Mahadasha spine across early, middle, and later life.
                  </p>
                </div>
              ) : activeReport ? (
                activeReport.success ? (
                  <article className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white/80 dark:bg-slate-950/45 shadow-sm overflow-hidden">
                    {/* Classy Editorial Masthead */}
                    <div className="px-6 py-4 sm:px-10 border-b border-slate-200/80 dark:border-white/10 bg-slate-50/75 dark:bg-white/[0.02] flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-[11px] font-sans font-semibold uppercase tracking-[0.14em] text-amber-800 dark:text-amber-300">
                        <span>
                          {activeProviderTab === 'gemini_pro'
                            ? 'Gemini Life History'
                            : 'Fable Life History'}
                        </span>
                        <span className="text-slate-400 dark:text-slate-500">·</span>
                        <span className="font-mono text-slate-700 dark:text-slate-300">{personId}</span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-sans text-slate-600 dark:text-slate-400 tabular-nums">
                        {activeReport.savedAt && (
                          <span
                            className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300 font-medium"
                            title={`Saved to profile ${personId}`}
                          >
                            <HardDrive className="w-3 h-3" />
                            <span>
                              {new Date(activeReport.savedAt).toLocaleString('en-US', {
                                month: 'short',
                                day: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit'
                              })}
                            </span>
                          </span>
                        )}
                        <span className="text-slate-400 dark:text-slate-600">·</span>
                        <span className="font-mono text-slate-700 dark:text-slate-300">{activeReport.modelUsed}</span>
                        <span className="text-slate-400 dark:text-slate-600">·</span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {(activeReport.executionTimeMs / 1000).toFixed(1)}s
                        </span>
                        {activeReport.tokenTelemetry && (
                          <>
                            <span className="text-slate-400 dark:text-slate-600">·</span>
                            <span className="font-mono">
                              {activeReport.tokenTelemetry.inputTokens.toLocaleString()} in /{' '}
                              {activeReport.tokenTelemetry.outputTokens.toLocaleString()} out
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Classy Long-Form Editorial Body */}
                    <div className="max-h-[760px] overflow-y-auto px-6 py-7 sm:px-10 sm:py-9">
                      <div className="mx-auto max-w-[82ch]">
                        {renderEditorialMarkdown(activeReport.answerMarkdown)}
                      </div>
                    </div>

                    {/* Follow-Up Clarifications & Ask Question Section (Up to 3 per Life History report) */}
                    {(() => {
                      const followUps = Array.isArray(activeReport.followUps) ? activeReport.followUps : [];
                      const remaining = Math.max(0, MAX_LIFE_HISTORY_FOLLOW_UPS - followUps.length);
                      const isAskOpen = Boolean(askComposerOpenByProvider[activeProviderTab]);
                      const followUpDraft = followUpDraftByProvider[activeProviderTab] || '';
                      const followUpError = followUpErrorByProvider[activeProviderTab];
                      const isAskingThis = runningFollowUpProvider === activeProviderTab;
                      const providerName = activeProviderTab === 'gemini_pro' ? 'Gemini' : 'Fable';
                      const starterQuestions = [
                        'Clarify marriage timing, spouse nature, and what married life will look like from this report.',
                        'Break down the middle-life revenue streams, income shape, and exact MD > AD > PD windows.',
                        'Explain the key career transitions and health watch-out corridors mentioned in this Life History.'
                      ];

                      return (
                        <div className="border-t border-slate-200/85 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.025] px-6 py-5 sm:px-10 sm:py-6 space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <MessageSquarePlus
                                className={`w-4 h-4 ${
                                  activeProviderTab === 'gemini_pro'
                                    ? 'text-amber-700 dark:text-amber-300'
                                    : 'text-purple-700 dark:text-purple-300'
                                }`}
                              />
                              <h5 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                                Follow-Up Questions on {providerName} Life History
                              </h5>
                            </div>
                            <span className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
                              {followUps.length} / {MAX_LIFE_HISTORY_FOLLOW_UPS} Questions Used
                            </span>
                          </div>

                          {/* Saved Follow-Up Q&A Turns */}
                          {followUps.length > 0 && (
                            <div className="space-y-4">
                              {followUps.map((turn, qIdx) => {
                                const isCopied = copiedFollowUpKey === turn.id;
                                return (
                                  <div
                                    key={turn.id}
                                    className="glass-panel rounded-xl border border-slate-200/90 dark:border-white/10 overflow-hidden"
                                  >
                                    <div className="glass-header-slab px-4 py-3 flex flex-wrap items-start justify-between gap-2">
                                      <div className="space-y-1 min-w-0 flex-1">
                                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-sans uppercase tracking-wider font-bold text-amber-800 dark:text-amber-300">
                                          <span>Question {qIdx + 1}</span>
                                          <span className="text-slate-400 dark:text-slate-600">·</span>
                                          <span className="font-mono text-slate-600 dark:text-slate-300 normal-case tracking-normal font-medium tabular-nums">
                                            {turn.modelUsed} · {(turn.executionTimeMs / 1000).toFixed(1)}s
                                            {turn.tokenTelemetry
                                              ? ` · ${turn.tokenTelemetry.inputTokens.toLocaleString()} in / ${turn.tokenTelemetry.outputTokens.toLocaleString()} out`
                                              : ''}
                                          </span>
                                        </div>
                                        <div className="text-xs sm:text-[13px] font-semibold text-slate-900 dark:text-white leading-snug">
                                          {turn.question}
                                        </div>
                                      </div>

                                      <button
                                        type="button"
                                        onClick={() => handleCopySavedFollowUpPrompt(turn, activeProviderTab)}
                                        className={`h-8 px-2.5 rounded-lg flex items-center gap-1 text-[11px] font-semibold cursor-pointer transition shrink-0 ${
                                          isCopied
                                            ? 'bg-emerald-500/20 border border-emerald-500/50 text-emerald-700 dark:text-emerald-300'
                                            : 'glass-control text-slate-700 dark:text-slate-200 hover:text-amber-700 dark:hover:text-amber-300'
                                        }`}
                                        title={
                                          isCopied
                                            ? 'Follow-up prompt copied!'
                                            : 'Copy the exact Life History + Follow-Up prompt sent for this question'
                                        }
                                      >
                                        {isCopied ? (
                                          <>
                                            <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                            <span>Copied</span>
                                          </>
                                        ) : (
                                          <>
                                            <Eye className="w-3.5 h-3.5" />
                                            <Copy className="w-3 h-3 opacity-75" />
                                          </>
                                        )}
                                      </button>
                                    </div>

                                    <div className="px-5 py-4 sm:px-7 sm:py-5">
                                      <div className="mx-auto max-w-[80ch]">
                                        {renderEditorialMarkdown(turn.answerMarkdown)}
                                      </div>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {/* Running Follow-Up Progress */}
                          {isAskingThis && (
                            <div className="glass-subpanel rounded-xl p-5 flex flex-col sm:flex-row items-center justify-between gap-3">
                              <div className="flex items-center gap-3">
                                <Loader2 className="w-5 h-5 text-amber-600 dark:text-amber-400 animate-spin shrink-0" />
                                <div>
                                  <div className="text-xs font-bold text-slate-900 dark:text-white">
                                    Asking {providerName} using Life History Prompt &amp; Report...
                                  </div>
                                  <div className="text-[11px] text-slate-600 dark:text-slate-400">
                                    Sending your specific question along with the complete natal prompt and {providerName} Life History report.
                                  </div>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={handleCancelFollowUpRun}
                                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-800 dark:text-rose-200 border border-rose-500/40 text-xs font-semibold cursor-pointer transition shrink-0"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                <span>Cancel</span>
                              </button>
                            </div>
                          )}

                          {/* Ask Question Composer or Trigger Button */}
                          {!isAskingThis && (
                            <>
                              {remaining > 0 ? (
                                isAskOpen ? (
                                  <div className="glass-subpanel rounded-xl p-4 space-y-3 border border-slate-300/70 dark:border-white/15">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                                        Ask a specific question about {providerName}&apos;s Life History ({remaining} left)
                                      </span>
                                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                        Includes original Life History prompt + generated report
                                      </span>
                                    </div>

                                    <div className="flex flex-wrap gap-1.5">
                                      {starterQuestions.map((preset, pIdx) => (
                                        <button
                                          key={pIdx}
                                          type="button"
                                          onClick={() =>
                                            setFollowUpDraftByProvider(prev => ({
                                              ...prev,
                                              [activeProviderTab]: preset
                                            }))
                                          }
                                          className="glass-control px-2.5 py-1 rounded-lg text-[11px] text-slate-700 dark:text-slate-200 hover:text-amber-800 dark:hover:text-amber-300 cursor-pointer transition text-left"
                                        >
                                          {preset}
                                        </button>
                                      ))}
                                    </div>

                                    <textarea
                                      ref={followUpTextareaRef}
                                      rows={3}
                                      value={followUpDraft}
                                      onChange={e =>
                                        setFollowUpDraftByProvider(prev => ({
                                          ...prev,
                                          [activeProviderTab]: e.target.value
                                        }))
                                      }
                                      onKeyDown={e => {
                                        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && followUpDraft.trim()) {
                                          e.preventDefault();
                                          handleSubmitFollowUpQuestion(activeProviderTab);
                                        }
                                      }}
                                      placeholder={`Ask a specific question on what ${providerName} wrote (e.g., timing of a career shift, spouse traits, property window, or a specific MD/AD date range)...`}
                                      className="glass-control w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-[13px] text-slate-900 dark:text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500/60"
                                    />

                                    {followUpError && (
                                      <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-800 dark:text-rose-200 text-xs flex items-start gap-2">
                                        <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                                        <span>{followUpError}</span>
                                      </div>
                                    )}

                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <button
                                          type="button"
                                          disabled={!followUpDraft.trim() || runningFollowUpProvider !== null || runningProvider !== null}
                                          onClick={() => handleSubmitFollowUpQuestion(activeProviderTab)}
                                          className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition ${
                                            !followUpDraft.trim() || runningFollowUpProvider !== null || runningProvider !== null
                                              ? 'glass-control text-slate-400 cursor-not-allowed'
                                              : activeProviderTab === 'gemini_pro'
                                              ? 'glass-btn-primary text-slate-950 cursor-pointer'
                                              : 'bg-purple-600 hover:bg-purple-500 text-white cursor-pointer border-t border-purple-300/40 shadow'
                                          }`}
                                        >
                                          <Send className="w-3.5 h-3.5" />
                                          <span>Ask Question</span>
                                        </button>

                                        <button
                                          type="button"
                                          onClick={() => handleCopyFollowUpDraftPrompt(activeProviderTab)}
                                          className={`h-9 px-3 rounded-xl flex items-center gap-1.5 text-xs font-semibold cursor-pointer transition ${
                                            copiedFollowUpKey === `draft-${activeProviderTab}`
                                              ? 'bg-emerald-500/20 border border-emerald-500/50 text-emerald-700 dark:text-emerald-300'
                                              : 'glass-control text-slate-700 dark:text-slate-200 hover:text-amber-700 dark:hover:text-amber-300'
                                          }`}
                                          title="Copy the full Life History + Follow-Up prompt to clipboard"
                                        >
                                          {copiedFollowUpKey === `draft-${activeProviderTab}` ? (
                                            <>
                                              <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                              <span>Prompt Copied</span>
                                            </>
                                          ) : (
                                            <>
                                              <Copy className="w-3.5 h-3.5" />
                                              <span>Copy Prompt</span>
                                            </>
                                          )}
                                        </button>
                                      </div>

                                      <button
                                        type="button"
                                        onClick={() =>
                                          setAskComposerOpenByProvider(prev => ({
                                            ...prev,
                                            [activeProviderTab]: false
                                          }))
                                        }
                                        className="glass-control px-3 py-1.5 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer transition"
                                      >
                                        Close
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                                    <p className="text-xs text-slate-600 dark:text-slate-400">
                                      Want clarification on anything in this {providerName} Life History? You can ask{' '}
                                      <span className="font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
                                        {remaining} more {remaining === 1 ? 'question' : 'questions'}
                                      </span>
                                      .
                                    </p>
                                    <button
                                      type="button"
                                      disabled={runningFollowUpProvider !== null || runningProvider !== null}
                                      onClick={() => handleOpenAskComposer(activeProviderTab)}
                                      className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition shrink-0 ${
                                        runningFollowUpProvider !== null || runningProvider !== null
                                          ? 'glass-control text-slate-400 cursor-not-allowed'
                                          : activeProviderTab === 'gemini_pro'
                                          ? 'glass-btn-primary text-slate-950 cursor-pointer'
                                          : 'bg-purple-600 hover:bg-purple-500 text-white cursor-pointer border-t border-purple-300/40 shadow'
                                      }`}
                                    >
                                      <MessageSquarePlus className="w-3.5 h-3.5" />
                                      <span>Ask Question</span>
                                    </button>
                                  </div>
                                )
                              ) : (
                                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                  <span className="text-xs text-slate-600 dark:text-slate-400">
                                    All {MAX_LIFE_HISTORY_FOLLOW_UPS} follow-up questions have been answered and saved to this profile for{' '}
                                    {providerName} Life History.
                                  </span>
                                  <button
                                    type="button"
                                    disabled
                                    className="glass-control px-3.5 py-1.5 rounded-xl text-xs font-bold text-slate-400 dark:text-slate-500 cursor-not-allowed flex items-center gap-1.5"
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    <span>Ask Question ({MAX_LIFE_HISTORY_FOLLOW_UPS}/{MAX_LIFE_HISTORY_FOLLOW_UPS} Used)</span>
                                  </button>
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      );
                    })()}
                  </article>
                ) : (
                  <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-800 dark:text-rose-200 text-xs flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <div className="font-bold">
                        {activeProviderTab === 'gemini_pro' ? 'Gemini' : 'Fable'} Generation Failed
                      </div>
                      <div className="text-rose-700 dark:text-rose-300/90">{activeReport.error || 'Unknown error occurred.'}</div>
                    </div>
                  </div>
                )
              ) : (
                <div className="py-10 text-center space-y-2 text-slate-600 dark:text-slate-400">
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    No Life History generated yet for{' '}
                    <span className="text-amber-700 dark:text-amber-300 font-mono">{personId}</span>.
                  </div>
                  <p className="text-[11px] max-w-xl mx-auto leading-relaxed">
                    Click <strong className="text-slate-900 dark:text-slate-100">Gemini Generate</strong> or{' '}
                    <strong className="text-slate-900 dark:text-slate-100">Fable Generate</strong> above to generate the complete natal life history. You can also click the download icon anytime for the chart overview PDF.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
