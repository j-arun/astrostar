import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  Copy,
  Download,
  Eye,
  HelpCircle,
  KeyRound,
  Loader2,
  Lock,
  LockOpen,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  X,
  XCircle
} from 'lucide-react';
import { DashaIntervalItem } from '../data/apiService';
import { NatalPlacement, PersonMaster } from '../data/horoscopeData';
import { NatalV1EnrichmentInput } from '../services/natalDashaPromiseEngine';
import { fetchPersonFullLifelineBundle } from '../services/lifeHistoryService';
import {
  buildContextualTwoYearContext,
  buildGeneralQuestionStage1Context,
  extractFinalVerdict,
  formatGeneralPromptForCopy,
  GeneralQuestionProviderId,
  GeneralQuestionSlotId,
  GeneralQuestionSystemId,
  getProfileVaultStatus,
  lockProtectedGeneralQuestion,
  ProfileVaultStatus,
  protectExistingGeneralQuestion,
  QuestioningMode,
  resolveGeneralQuestionSlot,
  runContextualQuestionAnalysis,
  runGeneralQuestionStage1,
  runStage2ValidateWindow,
  SavedGeneralQuestionItem,
  saveProfileGeneralQuestion,
  Stage1BlueprintWindow,
  unlockProtectedGeneralQuestion,
  unprotectGeneralQuestion,
  VerdictChatTurn
} from '../services/generalQuestionMeshService';
import { downloadGeneralQuestionPdf } from '../services/assetAndGeneralPdfExport';
import { renderEditorialMarkdown } from './ChartLifeHistorySection';
import { QuestionVerdictChat } from './QuestionVerdictChat';
import { V2AskQuestionBubbleModal, V2CosmicOrbLoader } from '../v2/V2QuestionExperience';

interface GeneralQuestionPageProps {
  appVersion?: 'v1' | 'v2';
  personId: string;
  profile: Partial<PersonMaster> & { person_id: string; person_name?: string };
  symbolicLabel?: string;
  placements: NatalPlacement[];
  enrichment?: NatalV1EnrichmentInput;
  questions: SavedGeneralQuestionItem[];
  isLoadingQuestions?: boolean;
  defaultProvider?: GeneralQuestionProviderId;
  onReplaceQuestions: (items: SavedGeneralQuestionItem[]) => void;
  onDeleteQuestion: (questionId: string, unlockToken?: string) => Promise<void> | void;
  onDeleteAllQuestions?: () => Promise<void> | void;
  onNavigateToSettings?: () => void;
}

type ReadingViewMode = 'all' | 'delivery' | 'promise';
type PageMode = 'ledger' | 'ask';

interface LensOption {
  slotId: GeneralQuestionSlotId;
  systemId: GeneralQuestionSystemId;
  providerId: GeneralQuestionProviderId;
  systemLabel: string;
  providerLabel: string;
  shortHeader: string;
  accentActive: string;
}

const LENS_OPTIONS: LensOption[] = [
  {
    slotId: 'gemini_pro',
    systemId: 'parashara_jaimini',
    providerId: 'gemini_pro',
    systemLabel: 'Parashara',
    providerLabel: 'Gemini',
    shortHeader: 'P · Gemini',
    accentActive: 'bg-amber-600 text-white border-amber-500 shadow-sm'
  },
  {
    slotId: 'claude_fable',
    systemId: 'parashara_jaimini',
    providerId: 'claude_fable',
    systemLabel: 'Parashara',
    providerLabel: 'Fable',
    shortHeader: 'P · Fable',
    accentActive: 'bg-purple-600 text-white border-purple-500 shadow-sm'
  },
  {
    slotId: 'kp_gemini_pro',
    systemId: 'kp_system',
    providerId: 'gemini_pro',
    systemLabel: 'KP',
    providerLabel: 'Gemini',
    shortHeader: 'KP · Gemini',
    accentActive: 'bg-sky-600 text-white border-sky-500 shadow-sm'
  },
  {
    slotId: 'kp_claude_fable',
    systemId: 'kp_system',
    providerId: 'claude_fable',
    systemLabel: 'KP',
    providerLabel: 'Fable',
    shortHeader: 'KP · Fable',
    accentActive: 'bg-indigo-600 text-white border-indigo-500 shadow-sm'
  }
];

const STARTER_GENERAL_QUESTIONS = [
  'Do I have the capability of buying a house?',
  'Do I have a strong chance of foreign settlement?',
  'When and how can marriage materialize?',
  'Is a major career transition or business launch supported?'
];

const STARTER_CONTEXTUAL_QUESTIONS = [
  'Can a job switch or promotion happen in the next 2 years?',
  'Is marriage or serious relationship commitment likely in this 2-year stack?',
  'Can a property purchase or major asset move materialize within 2 years?',
  'Will financial growth outweigh obstacles over the next 2 years?'
];

function getResolvedSlotSet(item: SavedGeneralQuestionItem): Set<GeneralQuestionSlotId> {
  if (Array.isArray(item.resolvedSlots) && item.resolvedSlots.length > 0) {
    return new Set(item.resolvedSlots);
  }
  if (item.isProtected) {
    return new Set(item.resolvedSlots || []);
  }
  const set = new Set<GeneralQuestionSlotId>();
  const slots = item.slots || {};
  (Object.keys(slots) as GeneralQuestionSlotId[]).forEach(k => {
    if (slots[k]?.success) set.add(k);
  });
  return set;
}

function formatShortDate(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatWindowSpan(start: string, end: string): string {
  const fmt = (raw: string) => {
    const m = /^(\d{4})-(\d{2})/.exec(raw || '');
    if (!m) return raw;
    const d = new Date(Number(m[1]), Number(m[2]) - 1, 1);
    return d.toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
  };
  return `${fmt(start)} – ${fmt(end)}`;
}

// Compact editorial typography strictly for Natal Promise & Delivery Audit reading panels
const COMPACT_REPORT_CLASS =
  'text-[13px] leading-[1.66] ' +
  '[&_h1]:!text-[19px] [&_h1]:!leading-snug ' +
  '[&_h2]:!text-[16.5px] [&_h2]:!leading-snug [&_h2]:!mt-5 ' +
  '[&_h3]:!text-[14.5px] [&_h3]:!mt-4 ' +
  '[&_h4]:!text-[13.5px] [&_h4]:!mt-3 ' +
  '[&_p]:!text-[13px] [&_p]:!leading-[1.68] ' +
  '[&_li]:!text-[12.5px] [&_li]:!leading-[1.6] ' +
  '[&_table]:!text-[11.5px] [&_th]:!text-[11px] [&_td]:!py-1.5';

export const GeneralQuestionPage: React.FC<GeneralQuestionPageProps> = ({
  appVersion = 'v1',
  personId,
  profile,
  symbolicLabel,
  placements,
  enrichment,
  questions,
  isLoadingQuestions = false,
  defaultProvider = 'gemini_pro',
  onReplaceQuestions,
  onDeleteQuestion,
  onDeleteAllQuestions,
  onNavigateToSettings
}) => {
  const isV2 = appVersion === 'v2';
  const visibleLensOptions = useMemo(
    () => (isV2 ? LENS_OPTIONS.filter(l => l.systemId === 'parashara_jaimini') : LENS_OPTIONS),
    [isV2]
  );
  const [loadedIntervals, setLoadedIntervals] = useState<DashaIntervalItem[] | undefined>(undefined);
  const [loadedEnrichment, setLoadedEnrichment] = useState<NatalV1EnrichmentInput | undefined>(enrichment);
  const [vaultStatus, setVaultStatus] = useState<ProfileVaultStatus | null>(null);

  const [pageMode, setPageMode] = useState<PageMode>('ledger');
  const [selectedQuestionId, setSelectedQuestionId] = useState<string | null>(null);

  // Strictly IN-MEMORY ONLY unlocked state for ONE single protected question at a time.
  const [unlockedState, setUnlockedState] = useState<{
    questionId: string;
    token: string;
    item: SavedGeneralQuestionItem;
    method: 'totp' | 'passphrase';
  } | null>(null);

  // Unlock form state
  const [unlockMethod, setUnlockMethod] = useState<'totp' | 'passphrase'>('totp');
  const [unlockCredential, setUnlockCredential] = useState<string>('');
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [isUnlocking, setIsUnlocking] = useState<boolean>(false);

  // Fresh question composer state
  const [newQuestionDraft, setNewQuestionDraft] = useState<string>('');
  const [newQuestionMode, setNewQuestionMode] = useState<QuestioningMode>(() => (isV2 ? 'contextual' : 'general'));
  const [newQuestionProtect, setNewQuestionProtect] = useState<boolean>(false);
  const [checkedNewLenses, setCheckedNewLenses] = useState<Set<GeneralQuestionSlotId>>(
    () => new Set<GeneralQuestionSlotId>(['gemini_pro'])
  );

  // V2 Bubble Popup, Sub-View & Evolving Orb State (Parashara-only, default Contextual, Gemini, Normal open padlock)
  const [v2SubView, setV2SubView] = useState<'home' | 'saved' | 'answer'>('home');
  const [showV2AskModal, setShowV2AskModal] = useState<boolean>(false);
  const [showV2AskWhyModal, setShowV2AskWhyModal] = useState<boolean>(false);
  const [v2Provider, setV2Provider] = useState<GeneralQuestionProviderId>('gemini_pro');
  const [v2ActiveQuery, setV2ActiveQuery] = useState<{
    text: string;
    mode: QuestioningMode;
    providerId: GeneralQuestionProviderId;
    isProtected: boolean;
  } | null>(null);
  const [v2ElapsedSeconds, setV2ElapsedSeconds] = useState<number>(0);

  // Active report lens & reading focus
  const [activeSystem, setActiveSystem] = useState<GeneralQuestionSystemId>('parashara_jaimini');
  const [selectedProvider, setSelectedProvider] = useState<GeneralQuestionProviderId>(() =>
    defaultProvider === 'claude_fable' ? 'claude_fable' : 'gemini_pro'
  );
  const [readingView, setReadingView] = useState<ReadingViewMode>('all');

  // Filtering & running state
  const [modeFilter, setModeFilter] = useState<'all' | QuestioningMode>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [runningStage1Slot, setRunningStage1Slot] = useState<string | null>(null);
  const [batchProgress, setBatchProgress] = useState<{ done: number; total: number; label: string } | null>(null);
  const [validatingWindowId, setValidatingWindowId] = useState<string | null>(null);
  const [validatingAllProgress, setValidatingAllProgress] = useState<{ done: number; total: number } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [expandedValidationId, setExpandedValidationId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Confirmation states (inline — no window.confirm)
  const [confirmDeleteQuestionId, setConfirmDeleteQuestionId] = useState<string | null>(null);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState<boolean>(false);
  const [confirmUnprotect, setConfirmUnprotect] = useState<boolean>(false);
  const [isWorkingMutation, setIsWorkingMutation] = useState<boolean>(false);

  const abortRef = useRef<AbortController | null>(null);
  const cancelAllRef = useRef<boolean>(false);
  const auditPanelRef = useRef<HTMLDivElement | null>(null);
  const reportAreaRef = useRef<HTMLDivElement | null>(null);
  const chatSectionRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const unlockedTokenRef = useRef<string>('');
  const [chatFocusSignal, setChatFocusSignal] = useState<number>(0);

  useEffect(() => {
    unlockedTokenRef.current = unlockedState?.token || '';
  }, [unlockedState]);

  const clearCurrentUnlock = () => {
    const prevToken = unlockedTokenRef.current;
    if (prevToken) void lockProtectedGeneralQuestion(prevToken);
    setUnlockedState(null);
    setUnlockCredential('');
    setUnlockError(null);
    setConfirmUnprotect(false);
    setShowV2AskWhyModal(false);
  };

  useEffect(() => {
    let cancelled = false;
    clearCurrentUnlock();
    setSelectedQuestionId(null);
    setExpandedValidationId(null);
    setLoadedIntervals(undefined);
    setLoadedEnrichment(enrichment);

    fetchPersonFullLifelineBundle(personId, profile, placements).then(bundle => {
      if (cancelled) return;
      if (bundle.apiIntervals?.length) setLoadedIntervals(bundle.apiIntervals);
      if (bundle.enrichment) setLoadedEnrichment(bundle.enrichment);
    });
    getProfileVaultStatus(personId).then(status => {
      if (!cancelled) setVaultStatus(status);
    });

    return () => {
      cancelled = true;
      cancelAllRef.current = true;
      abortRef.current?.abort();
      if (unlockedTokenRef.current) {
        void lockProtectedGeneralQuestion(unlockedTokenRef.current);
      }
    };
  }, [personId]);

  useEffect(() => {
    if (selectedQuestionId && !questions.some(q => q.id === selectedQuestionId)) {
      clearCurrentUnlock();
      setSelectedQuestionId(null);
      setExpandedValidationId(null);
    }
  }, [questions, selectedQuestionId]);

  useEffect(() => {
    setShowV2AskWhyModal(false);
  }, [selectedQuestionId, v2SubView]);

  useEffect(() => {
    if (!showV2AskWhyModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowV2AskWhyModal(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showV2AskWhyModal]);

  const selectedLedgerRow = useMemo(
    () => questions.find(q => q.id === selectedQuestionId) || null,
    [questions, selectedQuestionId]
  );

  // If the selected question is protected, ONLY expose its real content while unlocked in memory.
  const isSelectedProtected = Boolean(selectedLedgerRow?.isProtected);
  const isSelectedUnlocked = Boolean(
    selectedLedgerRow && isSelectedProtected && unlockedState?.questionId === selectedLedgerRow.id
  );
  const activeQuestionItem: SavedGeneralQuestionItem | null = useMemo(() => {
    if (!selectedLedgerRow) return null;
    if (selectedLedgerRow.isProtected) {
      return isSelectedUnlocked && unlockedState ? unlockedState.item : null;
    }
    return selectedLedgerRow;
  }, [selectedLedgerRow, isSelectedUnlocked, unlockedState]);

  const activeSlotId = resolveGeneralQuestionSlot(activeSystem, selectedProvider);
  const activeSlotData = activeQuestionItem?.slots?.[activeSlotId];
  const isBusy = runningStage1Slot !== null || validatingWindowId !== null || batchProgress !== null;

  const parsedWindows = activeSlotData?.parsedWindows || [];
  const validationsMap = activeSlotData?.validationsByWindowId || {};

  const summaryMetrics = useMemo(() => {
    if (parsedWindows.length === 0) return null;
    const bestPromise = parsedWindows.reduce(
      (best, w) => (!best || w.idealPct > best.idealPct ? w : best),
      null as Stage1BlueprintWindow | null
    );
    const validatedEntries = parsedWindows
      .map(w => ({ win: w, val: validationsMap[w.id] }))
      .filter(e => Boolean(e.val) && e.val.adjustedPct !== null);
    const bestDelivery = validatedEntries.reduce(
      (best, cur) =>
        !best || (cur.val.adjustedPct ?? -1) > (best.val.adjustedPct ?? -1) ? cur : best,
      null as { win: Stage1BlueprintWindow; val: any } | null
    );
    return {
      totalWindows: parsedWindows.length,
      auditedCount: Object.keys(validationsMap).length,
      bestPromise,
      bestDelivery
    };
  }, [parsedWindows, validationsMap]);

  const auditedWindowIds = useMemo(
    () => parsedWindows.filter(w => Boolean(validationsMap[w.id])).map(w => w.id),
    [parsedWindows, validationsMap]
  );

  const expandedWindow = useMemo(
    () => parsedWindows.find(w => w.id === expandedValidationId) || null,
    [parsedWindows, expandedValidationId]
  );
  const expandedValidation = expandedWindow ? validationsMap[expandedWindow.id] || null : null;

  const isContextualActive = activeQuestionItem?.questionMode === 'contextual';
  const contextualSummary = isContextualActive ? activeSlotData?.contextualSummary : undefined;

  const filteredQuestions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return questions.filter(item => {
      const isUnlockedMem = unlockedState?.questionId === item.id;
      const effectiveItem = item.isProtected && isUnlockedMem && unlockedState ? unlockedState.item : item;
      const isHiddenLocked = Boolean(item.isProtected && !isUnlockedMem);

      if (modeFilter !== 'all') {
        if (isHiddenLocked) return false;
        const rowMode: QuestioningMode = effectiveItem.questionMode === 'contextual' ? 'contextual' : 'general';
        if (rowMode !== modeFilter) return false;
      }

      if (!q) return true;
      if (isHiddenLocked) return false;
      return (effectiveItem.question || '').toLowerCase().includes(q);
    });
  }, [questions, searchQuery, modeFilter, unlockedState]);

  const copyText = async (txt: string, key: string) => {
    try {
      await navigator.clipboard.writeText(txt);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = txt;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } catch {}
      document.body.removeChild(ta);
    }
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(prev => (prev === key ? null : prev)), 2000);
  };

  const handleSelectRow = (row: SavedGeneralQuestionItem) => {
    if (selectedQuestionId !== row.id) {
      // Strictly re-lock any previously unlocked protected question when switching rows!
      clearCurrentUnlock();
      setExpandedValidationId(null);
      setActionError(null);
      setConfirmDeleteQuestionId(null);
      setConfirmUnprotect(false);
    }
    setPageMode('ledger');
    setSelectedQuestionId(row.id);

    // Auto-select the first available resolved lens on open questions
    if (!row.isProtected) {
      const resolved = getResolvedSlotSet(row);
      const firstReady = LENS_OPTIONS.find(l => resolved.has(l.slotId));
      if (firstReady) {
        setActiveSystem(firstReady.systemId);
        setSelectedProvider(firstReady.providerId);
      }
    }

    setTimeout(() => {
      reportAreaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const handleUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLedgerRow || !selectedLedgerRow.isProtected || isUnlocking) return;
    setUnlockError(null);
    setIsUnlocking(true);
    try {
      const res = await unlockProtectedGeneralQuestion({
        personId,
        questionId: selectedLedgerRow.id,
        method: unlockMethod,
        credential: unlockCredential
      });
      if (!res.success || !res.questionItem || !res.unlockToken) {
        setUnlockError(res.error || 'Verification failed.');
        return;
      }
      setUnlockedState({
        questionId: selectedLedgerRow.id,
        token: res.unlockToken,
        item: res.questionItem,
        method: res.method || unlockMethod
      });
      setUnlockCredential('');
      setUnlockError(null);

      const resolved = getResolvedSlotSet(res.questionItem);
      const firstReady = LENS_OPTIONS.find(l => resolved.has(l.slotId));
      if (firstReady) {
        setActiveSystem(firstReady.systemId);
        setSelectedProvider(firstReady.providerId);
      }
    } finally {
      setIsUnlocking(false);
    }
  };

  const handleProtectRow = async (questionId: string) => {
    if (!vaultStatus?.enabled) {
      setActionError('Pair Microsoft Authenticator for this profile in Settings before protecting a question.');
      return;
    }
    setIsWorkingMutation(true);
    setActionError(null);
    try {
      const res = await protectExistingGeneralQuestion(personId, questionId);
      if (!res.success || !res.questions) {
        setActionError(res.error || 'Could not protect question.');
        return;
      }
      onReplaceQuestions(res.questions);
      clearCurrentUnlock();
      setExpandedValidationId(null);
    } finally {
      setIsWorkingMutation(false);
    }
  };

  const handleUnprotectSelected = async () => {
    if (!selectedLedgerRow || !isSelectedUnlocked || !unlockedState) return;
    setIsWorkingMutation(true);
    setActionError(null);
    try {
      const res = await unprotectGeneralQuestion({
        personId,
        questionId: selectedLedgerRow.id,
        unlockToken: unlockedState.token
      });
      if (!res.success || !res.questions) {
        setActionError(res.error || 'Could not remove protection.');
        return;
      }
      onReplaceQuestions(res.questions);
      setUnlockedState(null);
      setConfirmUnprotect(false);
    } finally {
      setIsWorkingMutation(false);
    }
  };

  const handleDeleteRow = async (questionId: string) => {
    if (isWorkingMutation) return;
    setIsWorkingMutation(true);
    try {
      cancelAllRef.current = true;
      abortRef.current?.abort();
      const tokenForDelete = unlockedState?.questionId === questionId ? unlockedState.token : undefined;
      await onDeleteQuestion(questionId, tokenForDelete);
      if (selectedQuestionId === questionId) {
        clearCurrentUnlock();
        setSelectedQuestionId(null);
      }
      setConfirmDeleteQuestionId(null);
      setExpandedValidationId(null);
      setActionError(null);
    } finally {
      setIsWorkingMutation(false);
    }
  };

  const handleDeleteAll = async () => {
    if (isWorkingMutation) return;
    setIsWorkingMutation(true);
    try {
      cancelAllRef.current = true;
      abortRef.current?.abort();
      clearCurrentUnlock();
      if (onDeleteAllQuestions) {
        await onDeleteAllQuestions();
      } else {
        for (const q of questions) {
          await onDeleteQuestion(q.id);
        }
      }
      setConfirmDeleteAll(false);
      setConfirmDeleteQuestionId(null);
      setSelectedQuestionId(null);
      setExpandedValidationId(null);
      setActionError(null);
    } finally {
      setIsWorkingMutation(false);
    }
  };

  const toggleNewLensCheckbox = (slotId: GeneralQuestionSlotId) => {
    setCheckedNewLenses(prev => {
      const next = new Set(prev);
      if (next.has(slotId)) {
        if (next.size > 1) next.delete(slotId);
      } else {
        next.add(slotId);
      }
      return next;
    });
  };

  const ensureLifelineBundle = async () => {
    if (loadedIntervals) {
      return {
        intervals: loadedIntervals,
        enrich: loadedEnrichment || enrichment,
        prof: profile,
        plac: placements
      };
    }
    const bundle = await fetchPersonFullLifelineBundle(personId, profile, placements);
    if (bundle.apiIntervals?.length) setLoadedIntervals(bundle.apiIntervals);
    if (bundle.enrichment) setLoadedEnrichment(bundle.enrichment);
    return {
      intervals: bundle.apiIntervals,
      enrich: bundle.enrichment || enrichment,
      prof: bundle.profile,
      plac: bundle.placements
    };
  };

  // Force Parashara-only when switching into V2
  useEffect(() => {
    if (isV2 && activeSystem !== 'parashara_jaimini') {
      setActiveSystem('parashara_jaimini');
    }
  }, [isV2, activeSystem]);

  // Elapsed timer for V2 cosmic orb loader
  useEffect(() => {
    if (!v2ActiveQuery) {
      setV2ElapsedSeconds(0);
      return;
    }
    const startMs = Date.now();
    const id = setInterval(() => {
      setV2ElapsedSeconds(Math.floor((Date.now() - startMs) / 1000));
    }, 1000);
    return () => clearInterval(id);
  }, [v2ActiveQuery]);

  const executeFreshQuestion = async (
    targetQueue: LensOption[],
    options?: { isV2Run?: boolean }
  ) => {
    const qText = newQuestionDraft.trim();
    if (!qText || isBusy || isLoadingQuestions || targetQueue.length === 0) return;
    if (newQuestionProtect && !vaultStatus?.enabled) {
      setActionError('Pair Microsoft Authenticator for this profile in Settings before creating a Protected Question.');
      return;
    }

    const queue = targetQueue;
    cancelAllRef.current = false;
    setActionError(null);
    setBatchProgress({ done: 0, total: queue.length, label: `${queue[0].systemLabel} · ${queue[0].providerLabel}` });
    if (options?.isV2Run) {
      setShowV2AskModal(false);
      setV2ActiveQuery({
        text: qText,
        mode: newQuestionMode,
        providerId: queue[0].providerId,
        isProtected: newQuestionProtect
      });
    }

    const newId = `gq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const nowIso = new Date().toISOString();
    const askedDate = nowIso.slice(0, 10);
    const horizonDt = new Date(`${askedDate}T12:00:00Z`);
    horizonDt.setUTCFullYear(horizonDt.getUTCFullYear() + 2);
    const horizonEndDate = horizonDt.toISOString().slice(0, 10);

    let workingItem: SavedGeneralQuestionItem = {
      id: newId,
      question: qText,
      questionMode: newQuestionMode,
      ...(newQuestionMode === 'contextual' ? { askedDate, horizonEndDate } : {}),
      isProtected: newQuestionProtect,
      createdAt: nowIso,
      updatedAt: nowIso,
      slots: {}
    };
    let activeToken = '';

    try {
      const { intervals, enrich, prof, plac } = await ensureLifelineBundle();
      for (let i = 0; i < queue.length; i++) {
        if (cancelAllRef.current) break;
        const lens = queue[i];
        setRunningStage1Slot(lens.slotId);
        setBatchProgress({
          done: i,
          total: queue.length,
          label: `${lens.systemLabel} · ${lens.providerLabel}`
        });

        const controller = new AbortController();
        abortRef.current = controller;

        const slotResult =
          newQuestionMode === 'contextual'
            ? await runContextualQuestionAnalysis({
                providerId: lens.providerId,
                context: buildContextualTwoYearContext({
                  personId,
                  systemId: lens.systemId,
                  question: qText,
                  askedDate,
                  profile: prof,
                  placements: plac,
                  apiIntervals: intervals,
                  enrichment: enrich
                }),
                abortSignal: controller.signal
              })
            : await runGeneralQuestionStage1({
                providerId: lens.providerId,
                context: buildGeneralQuestionStage1Context({
                  personId,
                  systemId: lens.systemId,
                  question: qText,
                  profile: prof,
                  placements: plac,
                  apiIntervals: intervals,
                  enrichment: enrich
                }),
                abortSignal: controller.signal
              });

        if (slotResult.cancelled || cancelAllRef.current) break;

        workingItem = {
          ...workingItem,
          updatedAt: new Date().toISOString(),
          slots: {
            ...workingItem.slots,
            [lens.slotId]: slotResult
          }
        };

        const saveRes = await saveProfileGeneralQuestion(personId, workingItem, {
          protect: newQuestionProtect,
          unlockToken: activeToken || undefined
        });

        if (saveRes.error) {
          setActionError(saveRes.error);
          break;
        }
        if (saveRes.unlockToken) activeToken = saveRes.unlockToken;
        onReplaceQuestions(saveRes.questions);

        setBatchProgress({
          done: i + 1,
          total: queue.length,
          label: `${lens.systemLabel} · ${lens.providerLabel}`
        });
      }

      if (Object.keys(workingItem.slots).length > 0) {
        const firstLens = queue[0];
        setActiveSystem(firstLens.systemId);
        setSelectedProvider(firstLens.providerId);
        setSelectedQuestionId(workingItem.id);
        setPageMode('ledger');
        if (options?.isV2Run) {
          setV2SubView('answer');
        }
        setNewQuestionDraft('');
        setCheckedNewLenses(new Set<GeneralQuestionSlotId>(['gemini_pro']));
        if (workingItem.isProtected && activeToken) {
          setUnlockedState({
            questionId: workingItem.id,
            token: activeToken,
            item: workingItem,
            method: 'totp'
          });
        }
      }
    } finally {
      abortRef.current = null;
      setRunningStage1Slot(null);
      setBatchProgress(null);
      if (options?.isV2Run) {
        setV2ActiveQuery(null);
      }
    }
  };

  const handleAskFreshQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    const queue = visibleLensOptions.filter(l => checkedNewLenses.has(l.slotId));
    await executeFreshQuestion(queue, { isV2Run: false });
  };

  const handleSubmitV2Bubble = async (e: React.FormEvent) => {
    e.preventDefault();
    const chosenSlot: GeneralQuestionSlotId = v2Provider === 'claude_fable' ? 'claude_fable' : 'gemini_pro';
    const queue = visibleLensOptions.filter(l => l.slotId === chosenSlot);
    if (queue.length === 0) return;
    await executeFreshQuestion(queue, { isV2Run: true });
  };

  const openV2AskBubble = () => {
    setActionError(null);
    setNewQuestionMode('contextual');
    setNewQuestionProtect(false);
    setV2Provider('gemini_pro');
    setShowV2AskModal(true);
  };

  const handleRunMissingLensOnActive = async (lens: LensOption) => {
    if (!activeQuestionItem || isBusy) return;
    setActiveSystem(lens.systemId);
    setSelectedProvider(lens.providerId);
    setRunningStage1Slot(lens.slotId);
    setActionError(null);
    setExpandedValidationId(null);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const { intervals, enrich, prof, plac } = await ensureLifelineBundle();
      const isCtx = activeQuestionItem.questionMode === 'contextual';
      const slotResult = isCtx
        ? await runContextualQuestionAnalysis({
            providerId: lens.providerId,
            context: buildContextualTwoYearContext({
              personId,
              systemId: lens.systemId,
              question: activeQuestionItem.question,
              askedDate: activeQuestionItem.askedDate || activeQuestionItem.createdAt?.slice(0, 10),
              profile: prof,
              placements: plac,
              apiIntervals: intervals,
              enrichment: enrich
            }),
            abortSignal: controller.signal
          })
        : await runGeneralQuestionStage1({
            providerId: lens.providerId,
            context: buildGeneralQuestionStage1Context({
              personId,
              systemId: lens.systemId,
              question: activeQuestionItem.question,
              profile: prof,
              placements: plac,
              apiIntervals: intervals,
              enrichment: enrich
            }),
            abortSignal: controller.signal
          });
      if (slotResult.cancelled) return;

      const updatedItem: SavedGeneralQuestionItem = {
        ...activeQuestionItem,
        updatedAt: new Date().toISOString(),
        slots: {
          ...activeQuestionItem.slots,
          [lens.slotId]: slotResult
        }
      };

      const saveRes = await saveProfileGeneralQuestion(personId, updatedItem, {
        protect: Boolean(updatedItem.isProtected),
        unlockToken: unlockedState?.questionId === updatedItem.id ? unlockedState.token : undefined
      });
      if (saveRes.error) {
        setActionError(saveRes.error);
        return;
      }
      onReplaceQuestions(saveRes.questions);
      if (updatedItem.isProtected && unlockedState?.questionId === updatedItem.id) {
        setUnlockedState({ ...unlockedState, item: updatedItem });
      }
    } finally {
      abortRef.current = null;
      setRunningStage1Slot(null);
    }
  };

  const handleRevisitContextualScore = async () => {
    if (!activeQuestionItem || activeQuestionItem.questionMode !== 'contextual' || !activeSlotData?.success || isBusy) {
      return;
    }
    const prevSummary = activeSlotData.contextualSummary;
    // One-time revisit only: block recalculation once revisited or already on v2
    if (prevSummary?.revisitedAt || prevSummary?.modelVersion === 'v2_two_stage') {
      return;
    }
    const prevThread = activeSlotData.chatThread;
    setRunningStage1Slot(activeSlotId);
    setActionError(null);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const { intervals, enrich, prof, plac } = await ensureLifelineBundle();
      const askedDate =
        prevSummary?.askedDate ||
        activeQuestionItem.askedDate ||
        activeQuestionItem.createdAt?.slice(0, 10) ||
        new Date().toISOString().slice(0, 10);

      const newSlot = await runContextualQuestionAnalysis({
        providerId: selectedProvider,
        context: buildContextualTwoYearContext({
          personId,
          systemId: activeSystem,
          question: activeQuestionItem.question,
          askedDate,
          profile: prof,
          placements: plac,
          apiIntervals: intervals,
          enrichment: enrich
        }),
        abortSignal: controller.signal
      });
      if (newSlot.cancelled) return;
      if (!newSlot.success || !newSlot.contextualSummary) {
        setActionError(newSlot.error || 'Failed to revisit score for this contextual question.');
        return;
      }

      const revisitedAt = new Date().toISOString();
      const prevPct = prevSummary?.probabilityPct;
      const prevDecision = prevSummary?.decision;
      const prevHistory = prevSummary?.revisitHistory || [];
      const nextHistory =
        prevPct !== undefined && prevDecision !== undefined
          ? [
              ...prevHistory,
              {
                revisitedAt,
                previousPct: prevPct,
                previousDecision: prevDecision,
                newPct: newSlot.contextualSummary.probabilityPct,
                newDecision: newSlot.contextualSummary.decision,
                modelVersion: prevSummary?.modelVersion || 'v1_flat'
              }
            ]
          : prevHistory;

      const mergedSlot = {
        ...newSlot,
        chatThread: prevThread,
        contextualSummary: {
          ...newSlot.contextualSummary,
          revisitedAt,
          ...(prevPct !== undefined ? { revisitedFromPct: prevPct } : {}),
          ...(prevDecision !== undefined ? { revisitedFromDecision: prevDecision } : {}),
          ...(nextHistory.length > 0 ? { revisitHistory: nextHistory } : {})
        }
      };

      const updatedItem: SavedGeneralQuestionItem = {
        ...activeQuestionItem,
        updatedAt: revisitedAt,
        slots: {
          ...activeQuestionItem.slots,
          [activeSlotId]: mergedSlot
        }
      };

      const saveRes = await saveProfileGeneralQuestion(personId, updatedItem, {
        protect: Boolean(updatedItem.isProtected),
        unlockToken: unlockedState?.questionId === updatedItem.id ? unlockedState.token : undefined
      });
      if (saveRes.error) {
        setActionError(saveRes.error);
        return;
      }
      onReplaceQuestions(saveRes.questions);
      if (updatedItem.isProtected && unlockedState?.questionId === updatedItem.id) {
        setUnlockedState({ ...unlockedState, item: updatedItem });
      }
    } finally {
      abortRef.current = null;
      setRunningStage1Slot(null);
    }
  };

  const openAuditPanel = (winId: string) => {
    setExpandedValidationId(winId);
    if (readingView === 'promise') setReadingView('all');
    setTimeout(() => {
      auditPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);
  };

  const stepAuditWindow = (direction: -1 | 1) => {
    if (!expandedValidationId || auditedWindowIds.length < 2) return;
    const idx = auditedWindowIds.indexOf(expandedValidationId);
    if (idx === -1) return;
    const nextIdx = (idx + direction + auditedWindowIds.length) % auditedWindowIds.length;
    setExpandedValidationId(auditedWindowIds[nextIdx]);
  };

  const handleValidateSingleWindow = async (win: Stage1BlueprintWindow) => {
    if (!activeQuestionItem || !activeSlotData?.success || isBusy) return;
    setValidatingWindowId(win.id);
    setActionError(null);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const { intervals, enrich, prof, plac } = await ensureLifelineBundle();
      const ctx = buildGeneralQuestionStage1Context({
        personId,
        systemId: activeSystem,
        question: activeQuestionItem.question,
        profile: prof,
        placements: plac,
        apiIntervals: intervals,
        enrichment: enrich
      });
      const res = await runStage2ValidateWindow({
        providerId: selectedProvider,
        systemId: activeSystem,
        question: activeQuestionItem.question,
        window: win,
        context: ctx,
        abortSignal: controller.signal
      });
      if (res.cancelled) return;
      if (!res.validation) {
        setActionError(res.error || 'Delivery capability audit failed.');
        return;
      }
      const updatedItem: SavedGeneralQuestionItem = {
        ...activeQuestionItem,
        updatedAt: new Date().toISOString(),
        slots: {
          ...activeQuestionItem.slots,
          [activeSlotId]: {
            ...activeSlotData,
            validationsByWindowId: {
              ...(activeSlotData.validationsByWindowId || {}),
              [win.id]: res.validation
            }
          }
        }
      };
      const saveRes = await saveProfileGeneralQuestion(personId, updatedItem, {
        protect: Boolean(updatedItem.isProtected),
        unlockToken: unlockedState?.questionId === updatedItem.id ? unlockedState.token : undefined
      });
      if (saveRes.error) {
        setActionError(saveRes.error);
        return;
      }
      onReplaceQuestions(saveRes.questions);
      if (updatedItem.isProtected && unlockedState?.questionId === updatedItem.id) {
        setUnlockedState({ ...unlockedState, item: updatedItem });
      }
      openAuditPanel(win.id);
    } finally {
      abortRef.current = null;
      setValidatingWindowId(null);
    }
  };

  const handleValidateAllSequentially = async () => {
    if (!activeQuestionItem || !activeSlotData?.success || isBusy) return;
    const pending = parsedWindows.filter(w => !validationsMap[w.id]);
    const queue = pending.length > 0 ? pending : parsedWindows;
    if (queue.length === 0) return;

    cancelAllRef.current = false;
    setActionError(null);
    setValidatingAllProgress({ done: 0, total: queue.length });
    let workingItem: SavedGeneralQuestionItem = activeQuestionItem;
    const workingValidations = { ...validationsMap };

    try {
      const { intervals, enrich, prof, plac } = await ensureLifelineBundle();
      const ctx = buildGeneralQuestionStage1Context({
        personId,
        systemId: activeSystem,
        question: activeQuestionItem.question,
        profile: prof,
        placements: plac,
        apiIntervals: intervals,
        enrichment: enrich
      });
      for (let i = 0; i < queue.length; i++) {
        if (cancelAllRef.current) break;
        const win = queue[i];
        setValidatingWindowId(win.id);
        const controller = new AbortController();
        abortRef.current = controller;

        const res = await runStage2ValidateWindow({
          providerId: selectedProvider,
          systemId: activeSystem,
          question: activeQuestionItem.question,
          window: win,
          context: ctx,
          abortSignal: controller.signal
        });
        if (res.cancelled || cancelAllRef.current) break;
        if (res.validation) {
          workingValidations[win.id] = res.validation;
          workingItem = {
            ...workingItem,
            updatedAt: new Date().toISOString(),
            slots: {
              ...workingItem.slots,
              [activeSlotId]: {
                ...activeSlotData,
                validationsByWindowId: { ...workingValidations }
              }
            }
          };
          const saveRes = await saveProfileGeneralQuestion(personId, workingItem, {
            protect: Boolean(workingItem.isProtected),
            unlockToken: unlockedState?.questionId === workingItem.id ? unlockedState.token : undefined
          });
          if (!saveRes.error) {
            onReplaceQuestions(saveRes.questions);
            if (workingItem.isProtected && unlockedState?.questionId === workingItem.id) {
              setUnlockedState({ ...unlockedState, item: workingItem });
            }
          }
          setExpandedValidationId(win.id);
        } else {
          setActionError(`${win.mdLord}–${win.adLord}: ${res.error || 'Audit failed.'}`);
        }
        setValidatingAllProgress({ done: i + 1, total: queue.length });
      }
    } finally {
      abortRef.current = null;
      setValidatingWindowId(null);
      setValidatingAllProgress(null);
    }
  };

  const handleCancelAny = () => {
    cancelAllRef.current = true;
    abortRef.current?.abort();
  };

  const chatTurnCount = Math.floor((activeSlotData?.chatThread?.length || 0) / 2);

  const scrollToVerdictChat = () => {
    setChatFocusSignal(prev => prev + 1);
    window.setTimeout(() => {
      chatSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 30);
  };

  const handleSaveChatThread = async (nextThread: VerdictChatTurn[]) => {
    if (!activeQuestionItem || !activeSlotData?.success) return;
    const updatedItem: SavedGeneralQuestionItem = {
      ...activeQuestionItem,
      updatedAt: new Date().toISOString(),
      slots: {
        ...activeQuestionItem.slots,
        [activeSlotId]: {
          ...activeSlotData,
          chatThread: nextThread
        }
      }
    };
    const saveRes = await saveProfileGeneralQuestion(personId, updatedItem, {
      protect: Boolean(updatedItem.isProtected),
      unlockToken: unlockedState?.questionId === updatedItem.id ? unlockedState.token : undefined
    });
    if (saveRes.error) {
      setActionError(saveRes.error);
      throw new Error(saveRes.error);
    }
    onReplaceQuestions(saveRes.questions);
    if (updatedItem.isProtected && unlockedState?.questionId === updatedItem.id) {
      setUnlockedState({ ...unlockedState, item: updatedItem });
    }
  };

  const stage1CopyText = () => {
    if (!activeQuestionItem) return '';
    if (activeSlotData?.promptUsed) {
      return formatGeneralPromptForCopy(activeSlotData.systemInstructionUsed || '', activeSlotData.promptUsed);
    }
    if (activeQuestionItem.questionMode === 'contextual') {
      const ctx = buildContextualTwoYearContext({
        personId,
        systemId: activeSystem,
        question: activeQuestionItem.question,
        askedDate: activeQuestionItem.askedDate || activeQuestionItem.createdAt?.slice(0, 10),
        profile,
        placements,
        apiIntervals: loadedIntervals,
        enrichment: loadedEnrichment || enrichment
      });
      return formatGeneralPromptForCopy(ctx.systemInstruction, ctx.prompt);
    }
    const ctx = buildGeneralQuestionStage1Context({
      personId,
      systemId: activeSystem,
      question: activeQuestionItem.question,
      profile,
      placements,
      apiIntervals: loadedIntervals,
      enrichment: loadedEnrichment || enrichment
    });
    return formatGeneralPromptForCopy(ctx.systemInstruction, ctx.prompt);
  };

  const profileDescriptor = symbolicLabel ? `${personId} · ${symbolicLabel}` : personId;

  return (
    <div className={isV2 ? 'w-full max-w-[1180px] mx-auto space-y-5 pb-12' : 'w-full max-w-[1440px] mx-auto space-y-6 pb-16'}>
      {/* V1 Masthead (Unchanged) */}
      {!isV2 && (
        <header className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-slate-300/60 dark:border-white/10">
          <div className="space-y-1.5 min-w-0">
            <div className="text-xs font-medium text-sky-700 dark:text-sky-300 tracking-wide">
              {profileDescriptor}
              <span className="mx-2 text-slate-400 dark:text-slate-500" aria-hidden="true">·</span>
              <span>General &amp; Contextual</span>
              <span className="mx-2 text-slate-400 dark:text-slate-500" aria-hidden="true">·</span>
              <span className={vaultStatus?.enabled ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-500 dark:text-slate-400'}>
                {vaultStatus?.enabled ? 'Authenticator paired' : 'Authenticator not paired'}
              </span>
            </div>
            <h2 className="font-serif text-3xl sm:text-[2.2rem] font-semibold tracking-tight text-slate-900 dark:text-white leading-tight [text-wrap:balance]">
              Questioning
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 max-w-2xl leading-relaxed">
              Ask lifetime General questions or immediate 2-year Contextual Yes/No checks, with per-question Microsoft Authenticator protection and break-glass recovery passphrase.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="p-1 rounded-xl bg-slate-200/75 dark:bg-slate-950/60 flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => setPageMode('ledger')}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                  pageMode === 'ledger'
                    ? 'bg-white dark:bg-slate-800 text-slate-950 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                Saved Questions ({questions.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setPageMode('ask');
                  setActionError(null);
                  setCheckedNewLenses(new Set<GeneralQuestionSlotId>(['gemini_pro']));
                  setTimeout(() => composerRef.current?.focus(), 40);
                }}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                  pageMode === 'ask'
                    ? 'bg-sky-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Ask Fresh Question</span>
              </button>
            </div>
          </div>
        </header>
      )}

      {actionError && !showV2AskModal && (
        <div className="px-4 py-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-800 dark:text-rose-200 text-sm flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{actionError}</span>
          </div>
          {actionError.includes('Settings') && onNavigateToSettings && (
            <button
              type="button"
              onClick={onNavigateToSettings}
              className="px-3 py-1 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              Open Settings
            </button>
          )}
        </div>
      )}

      {/* V2 Evolving Cosmic Geodesic Orb Loader (while answering a question) */}
      {isV2 && v2ActiveQuery && (
        <V2CosmicOrbLoader
          questionText={v2ActiveQuery.text}
          questionMode={v2ActiveQuery.mode}
          providerId={v2ActiveQuery.providerId}
          isProtected={v2ActiveQuery.isProtected}
          elapsedSeconds={v2ElapsedSeconds}
          onCancel={() => {
            handleCancelAny();
            setV2ActiveQuery(null);
          }}
        />
      )}

      {/* V2 Minimal Default Landing Screen (matches V2 Chart twilight canvas, only Ask a Question centered + Saved Questions top-right) */}
      {isV2 && !v2ActiveQuery && v2SubView === 'home' && (
        <div className="v2-twilight-canvas relative rounded-3xl overflow-hidden min-h-[540px] flex flex-col p-5 sm:p-6">
          <div className="flex items-center justify-end">
            <button
              type="button"
              onClick={() => setV2SubView('saved')}
              className="px-4 py-2 rounded-xl bg-white/[0.10] hover:bg-white/[0.18] border border-white/[0.16] text-xs font-semibold text-white transition cursor-pointer whitespace-nowrap flex items-center gap-2 backdrop-blur-md"
            >
              <MessageSquare className="w-3.5 h-3.5 text-[#9ce0ff]" />
              <span>Saved Questions ({questions.length})</span>
            </button>
          </div>

          <div className="flex-1 flex flex-col items-center justify-center gap-6 -mt-8">
            <div className="v2-solar-orb w-16 h-16 rounded-full flex items-center justify-center shadow-[0_0_50px_rgba(255,224,130,0.35)]">
              <Sparkles className="w-7 h-7 text-[#1e2d5c]" />
            </div>

            <button
              type="button"
              onClick={openV2AskBubble}
              className="px-8 py-4 rounded-2xl bg-gradient-to-r from-sky-500 to-blue-500 hover:from-sky-400 hover:to-blue-400 text-white text-base font-bold flex items-center gap-2.5 shadow-[0_16px_44px_-10px_rgba(56,189,248,0.65)] border border-sky-200/35 transition cursor-pointer active:scale-95"
            >
              <Plus className="w-5 h-5" />
              <span>Ask a Question</span>
            </button>
          </div>
        </div>
      )}

      {/* V2 Same-Pane Sub-View Header Bar (when viewing Saved Questions or an Answer) */}
      {isV2 && !v2ActiveQuery && (v2SubView === 'saved' || v2SubView === 'answer') && (
        <div className="v2-twilight-canvas rounded-2xl px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setV2SubView(v2SubView === 'answer' ? 'saved' : 'home')}
              className="px-3 py-1.5 rounded-xl bg-white/[0.10] hover:bg-white/[0.18] border border-white/[0.15] text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer transition"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>{v2SubView === 'answer' ? 'Saved Questions' : 'Back'}</span>
            </button>
            <h2 className="text-sm sm:text-base font-bold text-white tracking-tight ml-1">
              {v2SubView === 'saved' ? `Saved Questions (${questions.length})` : 'Answer'}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            {v2SubView === 'answer' && (
              <button
                type="button"
                onClick={() => setV2SubView('saved')}
                className="px-3.5 py-1.5 rounded-xl bg-white/[0.10] hover:bg-white/[0.18] border border-white/[0.15] text-xs font-semibold text-white cursor-pointer transition whitespace-nowrap"
              >
                Saved Questions ({questions.length})
              </button>
            )}
            <button
              type="button"
              onClick={openV2AskBubble}
              className="px-3.5 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Ask a Question</span>
            </button>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODE A: ASK FRESH QUESTION (V1 Inline Composer Only)
         ===================================================================== */}
      {!isV2 && pageMode === 'ask' && (
        <section className="rounded-2xl border border-slate-300/70 dark:border-white/12 bg-white/82 dark:bg-slate-900/55 backdrop-blur-xl p-6 sm:p-9 max-w-4xl space-y-7">
          <div className="space-y-1.5">
            <h3 className="font-serif text-2xl sm:text-3xl font-semibold text-slate-900 dark:text-white [text-wrap:balance]">
              Ask a fresh question
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Pick General (lifetime Dasha-Bhukti windows) or Contextual (2-year immediate Yes/No &amp; weightage from today), choose Normal or Protected encryption, and run across your selected lenses.
            </p>
          </div>

          <form onSubmit={handleAskFreshQuestion} className="space-y-7">
            {/* Questioning Type: General vs Contextual */}
            <div className="space-y-2.5">
              <div className="text-xs font-bold text-slate-900 dark:text-white">
                Questioning Mode
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setNewQuestionMode('general')}
                  className={`p-4 rounded-xl border text-left transition cursor-pointer space-y-1 ${
                    newQuestionMode === 'general'
                      ? 'border-sky-600 dark:border-sky-400 bg-sky-500/10'
                      : 'border-slate-300/70 dark:border-white/12 hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                    <Compass className="w-4 h-4 text-sky-700 dark:text-sky-300" />
                    <span>General</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    Stage 1 evaluates lifetime Dasha-Bhukti promise with zero transits, then Stage 2 validates each window with real transits.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setNewQuestionMode('contextual')}
                  className={`p-4 rounded-xl border text-left transition cursor-pointer space-y-1 ${
                    newQuestionMode === 'contextual'
                      ? 'border-amber-600 dark:border-amber-400 bg-amber-500/10'
                      : 'border-slate-300/70 dark:border-white/12 hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                    <Clock className="w-4 h-4 text-amber-700 dark:text-amber-300" />
                    <span>Contextual (Current 2-Year Stack)</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    Evaluates current Dasha-Bhukti + 2 years from today across Saturn, Jupiter, Rahu, Ketu, Mars, Mercury, Venus &amp; Sun (no Moon) for a Yes/No (&gt;50%), %, and weightage score.
                  </p>
                </button>
              </div>
            </div>

            <div className="space-y-2.5">
              <textarea
                ref={composerRef}
                rows={4}
                value={newQuestionDraft}
                onChange={e => setNewQuestionDraft(e.target.value)}
                placeholder={
                  newQuestionMode === 'contextual'
                    ? 'Ask about immediate likelihood in the current Dasha-Bhukti and next 2 years...'
                    : 'Type your confidential or general question here...'
                }
                className="w-full rounded-xl border border-slate-300 dark:border-white/20 bg-white/95 dark:bg-slate-950/60 px-4 py-3.5 text-sm sm:text-base text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500/60 resize-y leading-relaxed"
              />
              <div className="flex flex-wrap gap-2">
                {(newQuestionMode === 'contextual' ? STARTER_CONTEXTUAL_QUESTIONS : STARTER_GENERAL_QUESTIONS).map(sample => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => setNewQuestionDraft(sample)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300/70 dark:border-white/12 bg-slate-50/70 dark:bg-white/[0.03] hover:border-sky-400/55 text-xs text-slate-700 dark:text-slate-200 transition cursor-pointer"
                  >
                    {sample}
                  </button>
                ))}
              </div>
            </div>

            {/* Privacy Selection: Normal vs Protected Question */}
            <div className="space-y-2.5 pt-5 border-t border-slate-200/80 dark:border-white/10">
              <div className="text-xs font-bold text-slate-900 dark:text-white">
                Protection Level
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setNewQuestionProtect(false)}
                  className={`p-4 rounded-xl border text-left transition cursor-pointer space-y-1 ${
                    !newQuestionProtect
                      ? 'border-slate-900 dark:border-white bg-slate-900/5 dark:bg-white/10'
                      : 'border-slate-300/70 dark:border-white/12 hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                    <LockOpen className="w-4 h-4 text-slate-500 dark:text-slate-300" />
                    <span>Normal Question</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    Visible directly in your Saved Questions ledger for quick access.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setNewQuestionProtect(true)}
                  className={`p-4 rounded-xl border text-left transition cursor-pointer space-y-1 ${
                    newQuestionProtect
                      ? 'border-emerald-600 dark:border-emerald-400 bg-emerald-500/10'
                      : 'border-slate-300/70 dark:border-white/12 hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                    <Lock className="w-4 h-4 text-emerald-700 dark:text-emerald-300" />
                    <span>Protected Question</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    Encrypted on disk with zero text hints. Requires your 6-digit Authenticator code each time you open it.
                  </p>
                </button>
              </div>

              {newQuestionProtect && !vaultStatus?.enabled && (
                <div className="px-4 py-3 rounded-xl bg-amber-500/10 border border-amber-500/35 text-amber-900 dark:text-amber-200 text-xs flex flex-wrap items-center justify-between gap-3">
                  <span>
                    Microsoft Authenticator is not paired for profile <strong className="font-mono">{personId}</strong> yet.
                  </span>
                  {onNavigateToSettings && (
                    <button
                      type="button"
                      onClick={onNavigateToSettings}
                      className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Settings className="w-3.5 h-3.5" />
                      <span>Set up in Settings</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* 4-Lens Checkboxes */}
            <div className="space-y-2.5 pt-5 border-t border-slate-200/80 dark:border-white/10">
              <div className="flex items-baseline justify-between gap-2">
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  Run Against (select one or more)
                </div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Selected lenses run one-by-one for full depth
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {LENS_OPTIONS.map(lens => {
                  const checked = checkedNewLenses.has(lens.slotId);
                  return (
                    <label
                      key={lens.slotId}
                      className={`px-3.5 py-3 rounded-xl border flex items-center gap-2.5 cursor-pointer transition select-none ${
                        checked
                          ? 'border-sky-500/70 bg-sky-500/10 text-slate-950 dark:text-white'
                          : 'border-slate-300/75 dark:border-white/12 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleNewLensCheckbox(lens.slotId)}
                        className="w-4 h-4 accent-sky-600 rounded cursor-pointer"
                      />
                      <span className="text-xs font-semibold whitespace-nowrap">
                        {lens.systemLabel} · {lens.providerLabel}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Submit Row */}
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="submit"
                disabled={
                  isBusy ||
                  !newQuestionDraft.trim() ||
                  (newQuestionProtect && !vaultStatus?.enabled)
                }
                className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold flex items-center gap-2 cursor-pointer disabled:opacity-45 shadow-sm transition"
              >
                {batchProgress ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span className="tabular-nums">
                      Running {batchProgress.done + 1}/{batchProgress.total}: {batchProgress.label}
                    </span>
                  </>
                ) : (
                  <>
                    {newQuestionProtect ? <Lock className="w-4 h-4" /> : <Sparkles className="w-4 h-4" />}
                    <span>
                      {newQuestionProtect ? 'Save Protected & Analyze' : 'Ask & Analyze'} ({checkedNewLenses.size})
                    </span>
                  </>
                )}
              </button>

              {isBusy && (
                <button
                  type="button"
                  onClick={handleCancelAny}
                  className="px-3.5 py-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-700 dark:text-rose-200 border border-rose-500/35 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <XCircle className="w-4 h-4" />
                  <span>Cancel</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setPageMode('ledger')}
                className="px-4 py-2.5 rounded-xl border border-slate-300/80 dark:border-white/15 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
              >
                Back to Saved Questions
              </button>
            </div>
          </form>
        </section>
      )}

      {/* =====================================================================
          MODE B: TOP SAVED QUESTIONS LEDGER + SELECTED REPORT READER
         ===================================================================== */}
      {(isV2 ? !v2ActiveQuery && (v2SubView === 'saved' || v2SubView === 'answer') : pageMode === 'ledger') && (
        <div className={isV2 ? 'dark space-y-6 text-slate-100' : 'space-y-6'}>
          {/* Top Section: Question Ledger Table (Hidden in V2 'answer' view so only the answer is shown) */}
          {(!isV2 || v2SubView === 'saved') && (
          <section className={isV2 ? 'v2-twilight-canvas rounded-3xl overflow-hidden text-slate-100' : 'rounded-2xl border border-slate-300/70 dark:border-white/12 bg-white/82 dark:bg-slate-900/55 backdrop-blur-xl overflow-hidden'}>
            <div className="px-5 sm:px-6 py-4 border-b border-slate-200/80 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-baseline gap-2.5">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Saved Questions Ledger
                </h3>
                <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                  {questions.length} total
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {questions.length > 0 && (
                  <div className="p-0.5 rounded-lg bg-slate-200/70 dark:bg-slate-950/60 flex items-center gap-0.5">
                    {(
                      [
                        { id: 'all', label: 'All' },
                        { id: 'general', label: 'General' },
                        { id: 'contextual', label: 'Contextual' }
                      ] as const
                    ).map(tab => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setModeFilter(tab.id)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer whitespace-nowrap ${
                          modeFilter === tab.id
                            ? 'bg-white dark:bg-slate-800 text-slate-950 dark:text-white shadow-sm'
                            : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                )}

                {questions.length >= 3 && (
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={e => setSearchQuery(e.target.value)}
                      placeholder="Filter open questions..."
                      className="w-48 pl-8 pr-3 py-1.5 rounded-lg border border-slate-300/70 dark:border-white/12 bg-white/80 dark:bg-slate-950/50 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-sky-500/60"
                    />
                  </div>
                )}

                {questions.length > 1 && (
                  confirmDeleteAll ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isWorkingMutation}
                        onClick={handleDeleteAll}
                        className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {isWorkingMutation ? 'Deleting...' : `Delete All (${questions.length})`}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteAll(false)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-white/15 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteAll(true)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-500/30 bg-rose-500/8 hover:bg-rose-500/18 text-rose-700 dark:text-rose-300 text-xs font-semibold transition cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete All</span>
                    </button>
                  )
                )}
              </div>
            </div>

            {isLoadingQuestions ? (
              <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Loading questions...</span>
              </div>
            ) : filteredQuestions.length === 0 ? (
              <div className="py-14 px-6 text-center space-y-3">
                <p className="font-serif text-lg font-semibold text-slate-900 dark:text-white">
                  {questions.length === 0 ? 'No questions asked yet' : 'No matching open questions'}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 max-w-md mx-auto leading-relaxed">
                  {isV2
                    ? 'Ask a General or Contextual Parashara question with Gemini or Fable.'
                    : 'Start a General or Contextual question to evaluate probability across any of the four lenses.'}
                </p>
                {questions.length === 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      if (isV2) {
                        openV2AskBubble();
                        return;
                      }
                      setCheckedNewLenses(new Set<GeneralQuestionSlotId>(['gemini_pro']));
                      setPageMode('ask');
                    }}
                    className="mt-1 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isV2 ? 'Ask a Question' : 'Ask Fresh Question'}</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className={`w-full text-left border-collapse ${isV2 ? 'min-w-[680px]' : 'min-w-[840px]'}`}>
                  <thead>
                    <tr className="border-b border-slate-200/80 dark:border-white/10 text-[11px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-50/60 dark:bg-white/[0.02]">
                      <th className="py-3 pl-5 sm:pl-6 pr-4">Question</th>
                      <th className="py-3 px-3 whitespace-nowrap">Mode</th>
                      {visibleLensOptions.map(lens => (
                        <th key={lens.slotId} className="py-3 px-2.5 text-center whitespace-nowrap">
                          {lens.shortHeader}
                        </th>
                      ))}
                      <th className="py-3 px-3 whitespace-nowrap">Status</th>
                      <th className="py-3 pl-3 pr-5 sm:pr-6 text-right whitespace-nowrap">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60 dark:divide-white/8 text-xs">
                    {filteredQuestions.map(row => {
                      const isRowSelected = row.id === selectedQuestionId;
                      const isRowProtected = Boolean(row.isProtected);
                      const isRowUnlocked = isRowProtected && unlockedState?.questionId === row.id;
                      const resolvedSet = getResolvedSlotSet(row);
                      const isConfirmingDel = confirmDeleteQuestionId === row.id;
                      const visibleRowItem = isRowUnlocked && unlockedState ? unlockedState.item : row;
                      const rowModeLabel =
                        isRowProtected && !isRowUnlocked
                          ? '—'
                          : visibleRowItem.questionMode === 'contextual'
                          ? 'Contextual'
                          : 'General';

                      return (
                        <tr
                          key={row.id}
                          onClick={() => {
                            handleSelectRow(row);
                            if (isV2) setV2SubView('answer');
                          }}
                          className={`transition-colors cursor-pointer ${
                            isRowSelected
                              ? 'bg-sky-500/10 dark:bg-sky-400/12'
                              : 'hover:bg-slate-100/70 dark:hover:bg-white/[0.04]'
                          }`}
                        >
                          <td className="py-3.5 pl-5 sm:pl-6 pr-4 max-w-[380px]">
                            <div className="flex items-center gap-2 min-w-0">
                              {isRowProtected && !isRowUnlocked ? (
                                <>
                                  <Lock className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-300 shrink-0" />
                                  <span className="font-semibold text-slate-900 dark:text-white">
                                    Protected Question
                                  </span>
                                </>
                              ) : (
                                <span
                                  className={`truncate ${
                                    isRowSelected
                                      ? 'font-semibold text-slate-950 dark:text-white'
                                      : 'font-medium text-slate-800 dark:text-slate-100'
                                  }`}
                                >
                                  {visibleRowItem.question}
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Questioning Mode (Plain text metadata — hidden while locked) */}
                          <td className="py-3.5 px-3 whitespace-nowrap">
                            {rowModeLabel === 'Contextual' ? (
                              <span className="font-semibold text-amber-700 dark:text-amber-300">
                                Contextual · 2-Yr
                              </span>
                            ) : rowModeLabel === 'General' ? (
                              <span className="font-medium text-sky-700 dark:text-sky-300">
                                General
                              </span>
                            ) : (
                              <span className="text-slate-400 dark:text-slate-500">—</span>
                            )}
                          </td>

                          {/* Lens Tick-Box Columns (Parashara-only in V2) */}
                          {visibleLensOptions.map(lens => {
                            const hasIt = resolvedSet.has(lens.slotId);
                            return (
                              <td key={lens.slotId} className="py-3.5 px-2.5 text-center">
                                {hasIt ? (
                                  <CheckCircle2
                                    className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mx-auto"
                                    aria-label={`${lens.systemLabel} ${lens.providerLabel} resolved`}
                                  />
                                ) : (
                                  <span className="text-slate-300 dark:text-slate-600">—</span>
                                )}
                              </td>
                            );
                          })}

                          {/* Protection Status */}
                          <td className="py-3.5 px-3 whitespace-nowrap">
                            {isRowProtected ? (
                              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300 font-semibold">
                                <Lock className="w-3 h-3" />
                                {isRowUnlocked ? 'Unlocked' : 'Protected'}
                              </span>
                            ) : (
                              <span className="text-slate-500 dark:text-slate-400">Normal</span>
                            )}
                          </td>

                          {/* Row Actions */}
                          <td
                            className="py-3.5 pl-3 pr-5 sm:pr-6 text-right whitespace-nowrap"
                            onClick={e => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center gap-1.5">
                              {isConfirmingDel ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={isWorkingMutation}
                                    onClick={() => handleDeleteRow(row.id)}
                                    className="px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                                  >
                                    Delete
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteQuestionId(null)}
                                    className="px-2 py-1 rounded-md border border-slate-300 dark:border-white/15 text-[11px] cursor-pointer"
                                  >
                                    No
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      handleSelectRow(row);
                                      if (isV2) setV2SubView('answer');
                                    }}
                                    className="px-2.5 py-1 rounded-lg border border-slate-300/80 dark:border-white/15 text-[11px] font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-200/60 dark:hover:bg-white/10 cursor-pointer"
                                  >
                                    {isRowProtected && !isRowUnlocked ? 'Unlock' : 'Open'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteQuestionId(row.id)}
                                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                                    title="Delete question permanently"
                                    aria-label="Delete question"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          )}

          {/* Bottom Area: Unlock Gate OR Full Report Reader (Hidden in V2 'saved' list until user clicks a question) */}
          {(!isV2 || v2SubView === 'answer') && (
          <div ref={reportAreaRef} className="scroll-mt-20">
            {selectedLedgerRow && isSelectedProtected && !isSelectedUnlocked ? (
              /* Per-Question Authenticator Unlock Gate */
              <section className={isV2 ? 'v2-twilight-canvas rounded-3xl p-8 sm:p-12 text-center space-y-6 text-slate-100' : 'rounded-2xl border border-emerald-500/35 bg-white/85 dark:bg-slate-900/65 backdrop-blur-xl p-8 sm:p-12 text-center space-y-6'}>
                <div className="mx-auto w-12 h-12 rounded-2xl bg-emerald-500/12 border border-emerald-500/30 flex items-center justify-center text-emerald-700 dark:text-emerald-300">
                  <Lock className="w-5 h-5" />
                </div>

                <div className="space-y-1.5 max-w-md mx-auto">
                  <h3 className="font-serif text-2xl font-semibold text-slate-900 dark:text-white">
                    Protected Question
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {unlockMethod === 'totp'
                      ? `Enter the live 6-digit Microsoft Authenticator code for profile ${personId} to decrypt and view this question.`
                      : `Enter your break-glass recovery passphrase for profile ${personId} to unlock this question.`}
                  </p>
                </div>

                {unlockError && (
                  <div className="max-w-sm mx-auto px-4 py-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-800 dark:text-rose-200 text-xs flex items-center justify-center gap-2">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{unlockError}</span>
                  </div>
                )}

                <form onSubmit={handleUnlockSubmit} className="max-w-sm mx-auto space-y-4">
                  {unlockMethod === 'totp' ? (
                    <input
                      type="text"
                      inputMode="numeric"
                      autoFocus
                      maxLength={6}
                      value={unlockCredential}
                      onChange={e => setUnlockCredential(e.target.value.replace(/[^\d]/g, '').slice(0, 6))}
                      placeholder="000000"
                      className="w-full px-4 py-3 rounded-xl border border-slate-300 dark:border-white/20 bg-white dark:bg-slate-950/70 text-center font-mono text-xl tracking-[0.35em] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500"
                    />
                  ) : (
                    <input
                      type="password"
                      autoFocus
                      value={unlockCredential}
                      onChange={e => setUnlockCredential(e.target.value)}
                      placeholder="Recovery passphrase"
                      className="w-full px-4 py-3 rounded-xl border border-slate-300 dark:border-white/20 bg-white dark:bg-slate-950/70 text-center text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500"
                    />
                  )}

                  <button
                    type="submit"
                    disabled={
                      isUnlocking ||
                      (unlockMethod === 'totp' ? unlockCredential.length !== 6 : !unlockCredential.trim())
                    }
                    className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45 transition"
                  >
                    {isUnlocking ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : unlockMethod === 'totp' ? (
                      <Smartphone className="w-4 h-4" />
                    ) : (
                      <KeyRound className="w-4 h-4" />
                    )}
                    <span>{isUnlocking ? 'Verifying...' : 'Unlock Question'}</span>
                  </button>
                </form>

                <button
                  type="button"
                  onClick={() => {
                    setUnlockMethod(m => (m === 'totp' ? 'passphrase' : 'totp'));
                    setUnlockCredential('');
                    setUnlockError(null);
                  }}
                  className="text-xs font-medium text-sky-700 dark:text-sky-300 hover:underline cursor-pointer"
                >
                  {unlockMethod === 'totp'
                    ? 'Lost phone? Use break-glass recovery passphrase'
                    : 'Use 6-digit Microsoft Authenticator code instead'}
                </button>
              </section>
            ) : activeQuestionItem ? (
              /* Active Open / Unlocked Question Report Workspace */
              <section className={isV2 ? 'v2-twilight-canvas rounded-3xl overflow-hidden text-slate-100' : 'rounded-2xl border border-slate-300/70 dark:border-white/12 bg-white/82 dark:bg-slate-900/55 backdrop-blur-xl overflow-hidden'}>
                {/* Lens Switcher (Parashara-only in V2) + Protection/Export Actions */}
                <div className="px-5 sm:px-7 py-4 border-b border-slate-200/80 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {visibleLensOptions.map(lens => {
                      const isSelected = activeSlotId === lens.slotId;
                      const isReady = Boolean(activeQuestionItem.slots?.[lens.slotId]?.success);
                      const isRunningThis = runningStage1Slot === lens.slotId;
                      return (
                        <button
                          key={lens.slotId}
                          type="button"
                          disabled={isBusy && !isRunningThis}
                          onClick={() => {
                            setActiveSystem(lens.systemId);
                            setSelectedProvider(lens.providerId);
                            setExpandedValidationId(null);
                          }}
                          className={`h-9 px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-45 ${
                            isSelected
                              ? lens.accentActive
                              : isReady
                              ? 'border-slate-300/85 dark:border-white/20 bg-white/85 dark:bg-white/[0.06] text-slate-900 dark:text-white hover:border-slate-400'
                              : 'border-slate-300/70 dark:border-white/12 bg-slate-50/70 dark:bg-white/[0.02] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.07]'
                          }`}
                        >
                          {isRunningThis ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : isReady ? (
                            <CheckCircle2 className="w-3.5 h-3.5 opacity-90" />
                          ) : lens.providerId === 'gemini_pro' ? (
                            <Sparkles className="w-3.5 h-3.5 opacity-75" />
                          ) : (
                            <Compass className="w-3.5 h-3.5 opacity-75" />
                          )}
                          <span>
                            {lens.systemLabel} · {lens.providerLabel}
                          </span>
                        </button>
                      );
                    })}

                    {isBusy && (
                      <button
                        type="button"
                        onClick={handleCancelAny}
                        className="h-9 flex items-center gap-1.5 px-3 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-700 dark:text-rose-200 border border-rose-500/35 text-xs font-semibold cursor-pointer whitespace-nowrap"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Cancel</span>
                      </button>
                    )}
                  </div>

                  {/* Right Actions */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {activeQuestionItem.isProtected ? (
                      <>
                        <button
                          type="button"
                          onClick={clearCurrentUnlock}
                          className="h-9 px-3 rounded-xl border border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                          title="Lock this question immediately and clear it from memory"
                        >
                          <Lock className="w-3.5 h-3.5" />
                          <span>Lock Now</span>
                        </button>

                        {confirmUnprotect ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={isWorkingMutation}
                              onClick={handleUnprotectSelected}
                              className="h-9 px-2.5 rounded-xl bg-amber-600 text-white text-xs font-semibold cursor-pointer"
                            >
                              Make Normal
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmUnprotect(false)}
                              className="h-9 px-2 rounded-xl border border-slate-300 dark:border-white/15 text-xs cursor-pointer"
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmUnprotect(true)}
                            className="h-9 px-3 rounded-xl border border-slate-300/80 dark:border-white/15 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                            title="Remove protection and convert to a normal question"
                          >
                            <LockOpen className="w-3.5 h-3.5" />
                            <span>Unprotect</span>
                          </button>
                        )}
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={isWorkingMutation}
                        onClick={() => handleProtectRow(activeQuestionItem.id)}
                        className="h-9 px-3 rounded-xl border border-emerald-500/35 bg-emerald-500/8 hover:bg-emerald-500/18 text-emerald-800 dark:text-emerald-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        title="Encrypt this question behind your profile Authenticator"
                      >
                        <Lock className="w-3.5 h-3.5" />
                        <span>Protect</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => copyText(stage1CopyText(), 'stage1')}
                      className={`h-9 px-3 rounded-xl flex items-center gap-1.5 text-xs font-medium transition cursor-pointer ${
                        copiedKey === 'stage1'
                          ? 'bg-emerald-500/15 border border-emerald-500/45 text-emerald-700 dark:text-emerald-300'
                          : 'border border-slate-300/80 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10'
                      }`}
                      title={
                        isContextualActive
                          ? 'Copy 2-Year Contextual Prompt (Active Dasha + 8 Grahas, No Moon)'
                          : 'Copy Stage 1 Natal Promise prompt (zero transits)'
                      }
                    >
                      {copiedKey === 'stage1' ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5" />
                          <Copy className="w-3 h-3 opacity-75" />
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        downloadGeneralQuestionPdf({
                          profile,
                          symbolicLabel,
                          questionItem: activeQuestionItem,
                          slotId: activeSlotId
                        })
                      }
                      className="h-9 w-9 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 flex items-center justify-center cursor-pointer transition shadow-sm"
                      title={isContextualActive ? 'Download Contextual 2-Year Report PDF' : 'Download Natal Promise & Delivery Capability PDF'}
                      aria-label="Download PDF"
                    >
                      <Download className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Body */}
                <div className={isV2 ? 'p-5 sm:p-8 space-y-6' : 'p-5 sm:p-8 space-y-8'}>
                  <div className={isV2 && activeSlotData?.success && runningStage1Slot !== activeSlotId ? 'space-y-6' : 'space-y-6 pb-6 border-b border-slate-200/80 dark:border-white/10'}>
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        <span className={activeQuestionItem.isProtected ? 'font-semibold text-emerald-700 dark:text-emerald-300' : 'font-semibold text-sky-700 dark:text-sky-300'}>
                          {activeQuestionItem.isProtected ? 'Protected · Unlocked in memory' : 'Active Question'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className={isContextualActive ? 'font-semibold text-amber-700 dark:text-amber-300' : ''}>
                          {isV2
                            ? isContextualActive
                              ? `Contextual · 2-Yr (${contextualSummary?.askedDate || activeQuestionItem.askedDate || activeQuestionItem.createdAt.slice(0, 10)} → ${contextualSummary?.horizonEndDate || activeQuestionItem.horizonEndDate || '2 yrs'})`
                              : 'General'
                            : isContextualActive
                            ? `Contextual · 2-Yr Stack (${contextualSummary?.askedDate || activeQuestionItem.askedDate || activeQuestionItem.createdAt.slice(0, 10)} → ${contextualSummary?.horizonEndDate || activeQuestionItem.horizonEndDate || '2 yrs'}) · 8 Grahas (No Moon)`
                            : 'General · Zero transits in Stage 1'}
                        </span>
                        {activeQuestionItem.createdAt && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Saved {formatShortDate(activeQuestionItem.createdAt)}</span>
                          </>
                        )}
                      </div>
                      <h3 className="font-serif text-2xl sm:text-[1.7rem] font-semibold text-slate-900 dark:text-white leading-snug max-w-4xl [text-wrap:balance]">
                        {activeQuestionItem.question}
                      </h3>
                    </div>

                    {isContextualActive && activeSlotData?.success && contextualSummary ? (
                      <div className="space-y-5">
                        {/* Action Bar with Revisit Score, Ask Why (V2) & Continue in Chat */}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          {isV2 ? (
                            <div className="text-[11px] font-medium text-slate-300">
                              Direct Answer &amp; Verdicts
                            </div>
                          ) : (
                            <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                              {contextualSummary.modelVersion === 'v2_two_stage' ? (
                                <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                                  Two-Stage Gate + Drishti Model (v2)
                                </span>
                              ) : (
                                <span className="font-semibold text-amber-700 dark:text-amber-300">
                                  Legacy v1 Flat Score · Revisit to apply Two-Stage Gate &amp; Drishti
                                </span>
                              )}
                              {contextualSummary.revisitedFromPct !== undefined && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono tabular-nums text-sky-700 dark:text-sky-300">
                                    Revisited (final): {contextualSummary.revisitedFromPct}% ({contextualSummary.revisitedFromDecision}) → {contextualSummary.probabilityPct}% ({contextualSummary.decision})
                                  </span>
                                </>
                              )}
                            </div>
                          )}
                          <div className="flex flex-wrap items-center gap-2">
                            {contextualSummary.modelVersion !== 'v2_two_stage' && !contextualSummary.revisitedAt && (
                              <button
                                type="button"
                                onClick={handleRevisitContextualScore}
                                disabled={isBusy}
                                className="px-3 py-1.5 rounded-lg border border-amber-500/45 bg-amber-50/80 dark:bg-amber-950/35 text-[11px] font-semibold text-amber-800 dark:text-amber-200 hover:bg-amber-100/80 dark:hover:bg-amber-900/45 disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                {runningStage1Slot === activeSlotId ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <RefreshCw className="w-3.5 h-3.5" />
                                )}
                                <span>
                                  {runningStage1Slot === activeSlotId ? 'Revisiting...' : 'Revisit Score'}
                                </span>
                              </button>
                            )}
                            {isV2 && (
                              <button
                                type="button"
                                onClick={() => setShowV2AskWhyModal(true)}
                                className="px-3 py-1.5 rounded-lg border border-white/20 bg-white/10 hover:bg-white/16 text-[11px] font-semibold text-slate-100 inline-flex items-center gap-1.5 cursor-pointer transition"
                              >
                                <HelpCircle className="w-3.5 h-3.5 text-sky-300" />
                                <span>Ask Why</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={scrollToVerdictChat}
                              className="px-2.5 py-1.5 rounded-lg border border-sky-500/35 bg-white/85 dark:bg-slate-900/70 text-[11px] font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/50 inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <MessageSquare className="w-3 h-3" />
                              <span>
                                {chatTurnCount > 0 ? `Chat (${chatTurnCount})` : 'Continue in Chat'}
                              </span>
                            </button>
                          </div>
                        </div>

                        {contextualSummary.stage1 && contextualSummary.stage2 ? (
                          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-0 sm:divide-x divide-slate-200/80 dark:divide-white/10 pt-1">
                            {/* Final Verdict */}
                            <div className="sm:pr-6 space-y-1.5">
                              <div className="text-xs text-slate-500 dark:text-slate-400">
                                Final Verdict (≥ 50% Rule)
                              </div>
                              <div className="flex items-center gap-2.5">
                                {contextualSummary.decision === 'YES' ? (
                                  <CheckCircle2 className="w-6 h-6 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                ) : (
                                  <XCircle className="w-6 h-6 text-rose-600 dark:text-rose-400 shrink-0" />
                                )}
                                <span
                                  className={`text-2xl font-bold tracking-tight ${
                                    contextualSummary.decision === 'YES'
                                      ? 'text-emerald-700 dark:text-emerald-300'
                                      : 'text-rose-700 dark:text-rose-300'
                                  }`}
                                >
                                  {contextualSummary.decision}
                                </span>
                                <span className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                                  {contextualSummary.probabilityPct}%
                                </span>
                              </div>
                              {!isV2 && (
                                <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                                  {contextualSummary.currentDashaLabel}
                                </div>
                              )}
                              {contextualSummary.peakTriggerWindow && (
                                <div className="text-[11px] text-amber-700 dark:text-amber-300 font-mono tabular-nums">
                                  Peak Window: {contextualSummary.peakTriggerWindow}
                                </div>
                              )}
                            </div>

                            {/* Stage 1 Core Possibility Gate */}
                            <div className="sm:px-6 space-y-1.5">
                              <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                                <span>Stage 1 · Core Gate (≥50% each)</span>
                                <span
                                  className={`font-bold ${
                                    contextualSummary.stage1.gatePassed
                                      ? 'text-emerald-700 dark:text-emerald-300'
                                      : 'text-rose-700 dark:text-rose-300'
                                  }`}
                                >
                                  {contextualSummary.stage1.gatePassed ? 'PASS' : 'FAIL'}
                                </span>
                              </div>
                              <div className="flex flex-col gap-1 text-xs font-mono tabular-nums">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-sans text-slate-700 dark:text-slate-200">Natal Promise</span>
                                  <span className={contextualSummary.stage1.natalPassed ? 'font-bold text-emerald-700 dark:text-emerald-300' : 'font-bold text-rose-700 dark:text-rose-300'}>
                                    {contextualSummary.stage1.natalPromisePct}% · {contextualSummary.stage1.natalPassed ? 'PASS' : 'FAIL'}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-sans text-slate-700 dark:text-slate-200">Dasha-Bhukti (AD 50%)</span>
                                  <span className={contextualSummary.stage1.dashaPassed ? 'font-bold text-emerald-700 dark:text-emerald-300' : 'font-bold text-rose-700 dark:text-rose-300'}>
                                    {contextualSummary.stage1.dashaBhuktiPct}% · {contextualSummary.stage1.dashaPassed ? 'PASS' : 'FAIL'}
                                  </span>
                                </div>
                              </div>
                              {!isV2 && (contextualSummary.stage1.aspectedByJupiterOnActive || contextualSummary.stage1.aspectedByLagnaLordOnActive) && (
                                <div className="text-[11px] font-medium text-sky-700 dark:text-sky-300">
                                  {[
                                    contextualSummary.stage1.aspectedByJupiterOnActive ? 'Guru-Drishti/Link' : '',
                                    contextualSummary.stage1.aspectedByLagnaLordOnActive ? 'Lagna Lord Link' : ''
                                  ].filter(Boolean).join(' · ')}
                                </div>
                              )}
                            </div>

                            {/* Stage 2 Transit Delivery Weather */}
                            <div className="sm:pl-6 space-y-1.5">
                              <div className="text-xs text-slate-500 dark:text-slate-400">
                                Stage 2 · Transit Delivery Weather
                              </div>
                              <div className="flex items-baseline gap-2 flex-wrap">
                                <span
                                  className={`text-2xl font-bold font-mono tabular-nums ${
                                    contextualSummary.stage2.deliveryBand === 'CLEAR'
                                      ? 'text-emerald-700 dark:text-emerald-300'
                                      : contextualSummary.stage2.deliveryBand === 'FLUCTUATING'
                                      ? 'text-amber-700 dark:text-amber-300'
                                      : 'text-rose-700 dark:text-rose-300'
                                  }`}
                                >
                                  {contextualSummary.stage2.transitDeliveryPct}%
                                </span>
                                <span
                                  className={`text-xs font-semibold ${
                                    contextualSummary.stage2.deliveryBand === 'CLEAR'
                                      ? 'text-emerald-700 dark:text-emerald-300'
                                      : contextualSummary.stage2.deliveryBand === 'FLUCTUATING'
                                      ? 'text-amber-700 dark:text-amber-300'
                                      : 'text-rose-700 dark:text-rose-300'
                                  }`}
                                >
                                  {contextualSummary.stage2.deliveryLabel}
                                </span>
                              </div>
                              {!isV2 && (
                                <>
                                  <div className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
                                    Slow (65%): {contextualSummary.stage2.slowGrahasPct}% · Inner (35%): {contextualSummary.stage2.innerGrahasPct}%
                                  </div>
                                  {contextualSummary.stage2.doubleLockActive && (
                                    <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                                      +{contextualSummary.stage2.doubleLockBonusPts} Jupiter Double-Lock Bonus
                                    </div>
                                  )}
                                  {!contextualSummary.stage2.doubleLockActive && contextualSummary.stage2.jupiterGocharaScorePct !== undefined && (
                                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                      Jupiter Gochara: {contextualSummary.stage2.jupiterGocharaScorePct}%
                                    </div>
                                  )}
                                </>
                              )}
                            </div>
                          </div>
                        ) : (
                          /* Legacy v1 Decision, Percentage & Weightage Strip */
                          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-0 sm:divide-x divide-slate-200/80 dark:divide-white/10 pt-2">
                            <div className="sm:pr-6 space-y-1">
                              <div className="text-xs text-slate-500 dark:text-slate-400">
                                Legacy Decision (v1)
                              </div>
                              <div className="flex items-center gap-2.5">
                                {contextualSummary.decision === 'YES' ? (
                                  <CheckCircle2 className="w-6 h-6 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                ) : (
                                  <XCircle className="w-6 h-6 text-rose-600 dark:text-rose-400 shrink-0" />
                                )}
                                <span
                                  className={`text-2xl font-bold tracking-tight ${
                                    contextualSummary.decision === 'YES'
                                      ? 'text-emerald-700 dark:text-emerald-300'
                                      : 'text-rose-700 dark:text-rose-300'
                                  }`}
                                >
                                  {contextualSummary.decision}
                                </span>
                                <span className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                                  {contextualSummary.probabilityPct}%
                                </span>
                              </div>
                            </div>

                            <div className="sm:px-6 space-y-1">
                              <div className="text-xs text-slate-500 dark:text-slate-400">
                                Weightage Satisfied
                              </div>
                              <div className="flex items-baseline gap-2 flex-wrap">
                                <span
                                  className={`text-2xl font-bold font-mono tabular-nums ${
                                    contextualSummary.satisfiedHalfWeightage
                                      ? 'text-emerald-700 dark:text-emerald-300'
                                      : 'text-rose-700 dark:text-rose-300'
                                  }`}
                                >
                                  {contextualSummary.earnedWeightage} / {contextualSummary.totalWeightageMax}
                                </span>
                                <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                                  {contextualSummary.weightageStatusLabel}
                                </span>
                              </div>
                            </div>

                            <div className="sm:pl-6 space-y-1">
                              <div className="text-xs text-slate-500 dark:text-slate-400">
                                {isV2 ? 'Peak 2-Yr Window' : 'Running Dasha-Bhukti'}
                              </div>
                              {!isV2 && (
                                <div className="text-sm font-semibold text-slate-900 dark:text-white">
                                  {contextualSummary.currentDashaLabel}
                                </div>
                              )}
                              {contextualSummary.peakTriggerWindow ? (
                                <div className="text-xs text-amber-700 dark:text-amber-300 font-mono tabular-nums">
                                  {isV2 ? contextualSummary.peakTriggerWindow : `Peak 2-Yr Window: ${contextualSummary.peakTriggerWindow}`}
                                </div>
                              ) : isV2 ? (
                                <div className="text-xs text-slate-400">See Ask Why for details</div>
                              ) : null}
                            </div>
                          </div>
                        )}

                        {contextualSummary.stage1?.failedReason && (
                          <div className="rounded-lg border border-rose-500/30 bg-rose-50/60 dark:bg-rose-950/25 px-3.5 py-2 text-xs text-rose-800 dark:text-rose-200">
                            <span className="font-semibold">Stage 1 Gate Failed:</span> {contextualSummary.stage1.failedReason}
                          </div>
                        )}

                        {isV2 && (() => {
                          const directText = String(activeSlotData.finalVerdict || '').trim();
                          const bottomLineText = String(contextualSummary.summaryLine || '').trim();
                          const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
                          const showSeparateDirect =
                            Boolean(directText) &&
                            Boolean(bottomLineText) &&
                            norm(directText) !== norm(bottomLineText) &&
                            !directText.includes('|');
                          if (!showSeparateDirect) return null;
                          return (
                            <div className="rounded-xl border border-white/15 bg-white/[0.06] px-4 py-3.5 space-y-1.5">
                              <div className="text-[11px] font-bold tracking-wide text-sky-300">
                                Direct Answer
                              </div>
                              <p className="text-[13.5px] leading-[1.65] text-slate-100 whitespace-pre-line">
                                {directText}
                              </p>
                            </div>
                          );
                        })()}

                        {(contextualSummary.summaryLine || (isV2 && activeSlotData.finalVerdict)) && (
                          <div
                            className={`rounded-xl border px-4 py-3.5 space-y-2 ${
                              contextualSummary.decision === 'YES'
                                ? 'border-emerald-500/35 bg-emerald-50/70 dark:bg-emerald-950/30'
                                : 'border-rose-500/35 bg-rose-50/70 dark:bg-rose-950/30'
                            }`}
                          >
                            <div className="text-[11px] font-bold tracking-wide text-slate-700 dark:text-slate-200">
                              2-Year Contextual Bottom Line ({contextualSummary.askedDate} → {contextualSummary.horizonEndDate})
                            </div>
                            <p className="text-[13px] leading-[1.6] text-slate-900 dark:text-slate-100">
                              {contextualSummary.summaryLine || activeSlotData.finalVerdict}
                            </p>
                          </div>
                        )}
                      </div>
                    ) : (
                      <>
                        {activeSlotData?.success && (() => {
                          const verdictText =
                            activeSlotData.finalVerdict ||
                            extractFinalVerdict(activeSlotData.displayMarkdown || activeSlotData.answerMarkdown);
                          if (!verdictText) return null;
                          return (
                            <div className="rounded-xl border border-sky-500/30 bg-sky-50/75 dark:bg-sky-950/35 px-4 py-3.5 space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="text-[11px] font-bold tracking-wide text-sky-800 dark:text-sky-300">
                                  {isV2 ? 'Direct Answer · Final Verdict' : 'Final Verdict'}
                                </div>
                                <div className="flex items-center gap-2">
                                  {isV2 && (
                                    <button
                                      type="button"
                                      onClick={() => setShowV2AskWhyModal(true)}
                                      className="px-2.5 py-1 rounded-lg border border-white/20 bg-white/10 hover:bg-white/16 text-[11px] font-semibold text-slate-100 inline-flex items-center gap-1.5 cursor-pointer transition"
                                    >
                                      <HelpCircle className="w-3.5 h-3.5 text-sky-300" />
                                      <span>Ask Why</span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={scrollToVerdictChat}
                                    className="px-2.5 py-1 rounded-lg border border-sky-500/35 bg-white/85 dark:bg-slate-900/70 text-[11px] font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/50 inline-flex items-center gap-1.5 cursor-pointer"
                                  >
                                    <MessageSquare className="w-3 h-3" />
                                    <span>
                                      {chatTurnCount > 0 ? `Continue in Chat (${chatTurnCount})` : 'Continue in Chat'}
                                    </span>
                                  </button>
                                </div>
                              </div>
                              <p className={`text-[13px] leading-[1.6] text-slate-900 dark:text-slate-100 whitespace-pre-line ${isV2 ? '' : 'line-clamp-5'}`}>
                                {verdictText}
                              </p>
                            </div>
                          );
                        })()}

                        {summaryMetrics && (
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-0 sm:divide-x divide-slate-200/80 dark:divide-white/10 pt-2">
                            <div className="sm:pr-6 space-y-1">
                              <div className="text-xs text-slate-500 dark:text-slate-400">Candidate Windows</div>
                              <div className="text-xl font-bold text-slate-900 dark:text-white font-mono tabular-nums">
                                {summaryMetrics.auditedCount} / {summaryMetrics.totalWindows}
                                <span className="ml-2 text-xs font-sans font-normal text-slate-500 dark:text-slate-400">
                                  audited
                                </span>
                              </div>
                            </div>

                            <div className="sm:px-6 space-y-1">
                              <div className="text-xs text-slate-500 dark:text-slate-400">Highest Natal Promise</div>
                              {summaryMetrics.bestPromise ? (
                                <div className="flex items-baseline gap-2 flex-wrap">
                                  <span className="text-xl font-bold text-amber-700 dark:text-amber-300 font-mono tabular-nums">
                                    {summaryMetrics.bestPromise.idealPct}%
                                  </span>
                                  <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                                    {summaryMetrics.bestPromise.mdLord} &rsaquo; {summaryMetrics.bestPromise.adLord}
                                  </span>
                                </div>
                              ) : (
                                <div className="text-sm text-slate-500">—</div>
                              )}
                            </div>

                            <div className="sm:pl-6 space-y-1">
                              <div className="text-xs text-slate-500 dark:text-slate-400">Top Verified Delivery</div>
                              {summaryMetrics.bestDelivery ? (
                                <div className="flex items-baseline gap-2 flex-wrap">
                                  <span
                                    className={`text-xl font-bold font-mono tabular-nums ${
                                      (summaryMetrics.bestDelivery.val.adjustedPct ?? 0) >= 70
                                        ? 'text-emerald-700 dark:text-emerald-300'
                                        : (summaryMetrics.bestDelivery.val.adjustedPct ?? 0) >= 45
                                        ? 'text-amber-700 dark:text-amber-300'
                                        : 'text-rose-700 dark:text-rose-300'
                                    }`}
                                  >
                                    {summaryMetrics.bestDelivery.val.adjustedPct}%
                                  </span>
                                  <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                                    {summaryMetrics.bestDelivery.win.mdLord} &rsaquo; {summaryMetrics.bestDelivery.win.adLord}
                                  </span>
                                </div>
                              ) : (
                                <div className="text-sm font-medium text-slate-500 dark:text-slate-400">
                                  Pending real-sky audit
                                </div>
                              )}
                            </div>
                          </div>
                        )}

                        {!isV2 && activeSlotData?.success && (
                          <div className="flex items-center gap-6 pt-2 -mb-6 overflow-x-auto">
                            {(
                              [
                                { id: 'all', label: 'Combined View' },
                                { id: 'delivery', label: `Delivery Capability (${parsedWindows.length})` },
                                { id: 'promise', label: 'Natal Promise' }
                              ] as Array<{ id: ReadingViewMode; label: string }>
                            ).map(tab => (
                              <button
                                key={tab.id}
                                type="button"
                                onClick={() => setReadingView(tab.id)}
                                className={`pb-3 text-xs font-semibold border-b-2 transition cursor-pointer whitespace-nowrap shrink-0 ${
                                  readingView === tab.id
                                    ? 'border-sky-600 dark:border-sky-400 text-slate-950 dark:text-white'
                                    : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                                }`}
                              >
                                {tab.label}
                              </button>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  {/* Active Slot Body */}
                  {runningStage1Slot === activeSlotId ? (
                    <div className="py-16 flex flex-col items-center justify-center text-center space-y-3">
                      <Loader2 className="w-7 h-7 text-sky-600 dark:text-sky-400 animate-spin" />
                      <div className="font-serif text-lg font-semibold text-slate-900 dark:text-white">
                        {isContextualActive ? 'Evaluating 2-Year Contextual Stack' : 'Evaluating Natal Promise'}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 max-w-md leading-relaxed">
                        {isContextualActive
                          ? 'Scoring active Dasha-Bhukti & 8-Graha transits (Saturn, Jupiter, Rahu, Ketu, Mars, Mercury, Venus, Sun — excluding Moon) for Yes/No percentage and weightage.'
                          : 'Computing pure natal promise and up to 6 nearest high-possibility windows with zero live transits.'}
                      </p>
                    </div>
                  ) : isV2 && activeSlotData?.success ? null : activeSlotData?.success && isContextualActive ? (
                    <div className="space-y-8">
                      {/* Weightage Breakdown Table */}
                      {contextualSummary && contextualSummary.factors.length > 0 && (
                        <div className="space-y-3">
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <h4 className="font-serif text-xl font-semibold text-slate-900 dark:text-white">
                              {contextualSummary.modelVersion === 'v2_two_stage'
                                ? 'Two-Stage Gate & Delivery Breakdown'
                                : 'Weightage Breakdown (Legacy v1)'}
                            </h4>
                            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                              {contextualSummary.stage1 && contextualSummary.stage2
                                ? `Stage 1: ${contextualSummary.stage1.gatePassed ? 'PASS' : 'FAIL'} · Transit Delivery: ${contextualSummary.stage2.transitDeliveryPct}% (${contextualSummary.stage2.deliveryLabel})`
                                : `Total Earned: ${contextualSummary.earnedWeightage} / ${contextualSummary.totalWeightageMax} (${contextualSummary.probabilityPct}%)`}
                            </span>
                          </div>
                          <div className="overflow-x-auto rounded-xl border border-slate-200/85 dark:border-white/10">
                            <table className="w-full text-left border-collapse min-w-[680px]">
                              <thead>
                                <tr className="border-b border-slate-200/80 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.03] text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                  <th className="py-2.5 pl-4 pr-3">Pillar</th>
                                  <th className="py-2.5 px-3 whitespace-nowrap">
                                    {contextualSummary.modelVersion === 'v2_two_stage' ? 'Stage / Weight' : 'Scope'}
                                  </th>
                                  <th className="py-2.5 px-3 whitespace-nowrap">
                                    {contextualSummary.modelVersion === 'v2_two_stage' ? 'Score' : 'Weightage Score'}
                                  </th>
                                  <th className="py-2.5 px-3 whitespace-nowrap">Status</th>
                                  <th className="py-2.5 pl-3 pr-4">Astrological Basis</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200/60 dark:divide-white/8 text-xs">
                                {contextualSummary.factors.map((f, idx) => {
                                  const ratio = f.maxWeight > 0 ? Math.round((f.earnedWeight / f.maxWeight) * 100) : 0;
                                  return (
                                    <tr key={`${f.label}-${idx}`} className="bg-white/60 dark:bg-slate-950/30">
                                      <td className="py-3 pl-4 pr-3 font-semibold text-slate-900 dark:text-white">
                                        {f.label}
                                      </td>
                                      <td className="py-3 px-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                                        {f.category}
                                      </td>
                                      <td className="py-3 px-3 whitespace-nowrap">
                                        <div className="flex items-center gap-2.5">
                                          <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-white w-14">
                                            {f.earnedWeight} / {f.maxWeight}
                                          </span>
                                          <div className="w-20 h-1.5 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                                            <div
                                              className={`h-full rounded-full ${
                                                f.satisfied ? 'bg-emerald-500' : ratio >= 35 ? 'bg-amber-500' : 'bg-rose-500'
                                              }`}
                                              style={{ width: `${Math.min(100, Math.max(0, ratio))}%` }}
                                            />
                                          </div>
                                        </div>
                                      </td>
                                      <td className="py-3 px-3 whitespace-nowrap">
                                        {f.satisfied ? (
                                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-300">
                                            <CheckCircle2 className="w-3.5 h-3.5" />
                                            Satisfied
                                          </span>
                                        ) : (
                                          <span className="inline-flex items-center gap-1 font-semibold text-rose-700 dark:text-rose-300">
                                            <XCircle className="w-3.5 h-3.5" />
                                            Below Half
                                          </span>
                                        )}
                                      </td>
                                      <td className="py-3 pl-3 pr-4 text-slate-700 dark:text-slate-200 leading-relaxed">
                                        {f.note || '—'}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}

                      {/* Full Contextual Editorial Report */}
                      <article className="space-y-4">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <h4 className="font-serif text-xl font-semibold text-slate-900 dark:text-white">
                            2-Year Dasha &amp; 8-Graha Analysis (Moon Excluded)
                          </h4>
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                            <span>{activeSystem === 'kp_system' ? 'KP System' : 'Parashara / Jaimini'}</span>
                            <span aria-hidden="true">·</span>
                            <span>Saturn..Sun (No Moon)</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">{activeSlotData.modelUsed}</span>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {(activeSlotData.executionTimeMs / 1000).toFixed(1)}s
                            </span>
                          </div>
                        </div>

                        <div className="rounded-2xl border border-slate-200/85 dark:border-white/10 bg-white/92 dark:bg-slate-950/50 px-6 sm:px-9 py-6">
                          <div className={`mx-auto max-w-[82ch] ${COMPACT_REPORT_CLASS}`}>
                            {renderEditorialMarkdown(activeSlotData.displayMarkdown || activeSlotData.answerMarkdown)}
                          </div>
                        </div>
                      </article>
                    </div>
                  ) : activeSlotData?.success ? (
                    <div className="space-y-10">
                      {/* Delivery Capability Cards */}
                      {readingView !== 'promise' && parsedWindows.length > 0 && (
                        <div className="space-y-5">
                          <div className="flex flex-wrap items-end justify-between gap-4">
                            <div className="space-y-1">
                              <h4 className="font-serif text-xl font-semibold text-slate-900 dark:text-white">
                                Delivery Capability Windows
                              </h4>
                              <p className="text-xs text-slate-600 dark:text-slate-300">
                                Audit one focused window at a time for precision, or run all {parsedWindows.length} sequentially (one call per window).
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={handleValidateAllSequentially}
                              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold flex items-center gap-2 cursor-pointer disabled:opacity-45 whitespace-nowrap shadow-sm"
                            >
                              {validatingAllProgress ? (
                                <>
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  <span className="tabular-nums">
                                    Auditing {validatingAllProgress.done}/{validatingAllProgress.total}
                                  </span>
                                </>
                              ) : (
                                <>
                                  <RefreshCw className="w-3.5 h-3.5" />
                                  <span>Audit All {parsedWindows.length} (One-by-One)</span>
                                </>
                              )}
                            </button>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-4 items-stretch">
                            {parsedWindows.map(win => {
                              const val = validationsMap[win.id];
                              const isRunningThis = validatingWindowId === win.id;
                              const isAuditOpen = expandedValidationId === win.id;
                              const realPct = val?.adjustedPct ?? null;
                              const alignmentTone =
                                realPct === null
                                  ? ''
                                  : realPct >= 70
                                  ? 'text-emerald-700 dark:text-emerald-300'
                                  : realPct >= 45
                                  ? 'text-amber-700 dark:text-amber-300'
                                  : 'text-rose-700 dark:text-rose-300';
                              const barColor =
                                realPct === null
                                  ? 'bg-sky-500'
                                  : realPct >= 70
                                  ? 'bg-emerald-500'
                                  : realPct >= 45
                                  ? 'bg-amber-500'
                                  : 'bg-rose-500';

                              return (
                                <div
                                  key={win.id}
                                  className={`rounded-2xl border p-5 flex flex-col justify-between gap-4 transition-colors ${
                                    isAuditOpen
                                      ? 'border-sky-500/70 bg-sky-50/60 dark:bg-sky-950/35'
                                      : 'border-slate-300/75 dark:border-white/12 bg-slate-50/55 dark:bg-slate-950/35'
                                  }`}
                                >
                                  <div className="space-y-3">
                                    <div className="flex items-start justify-between gap-3">
                                      <div className="min-w-0">
                                        <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                                          Window 0{win.rank}
                                          <span className="mx-1.5" aria-hidden="true">·</span>
                                          {formatWindowSpan(win.startDate, win.endDate)}
                                        </div>
                                        <div className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                                          {win.mdLord} MD &rsaquo; {win.adLord} AD
                                        </div>
                                      </div>

                                      <div className="text-right shrink-0 tabular-nums font-mono">
                                        <div className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                                          Promise {win.idealPct}%
                                        </div>
                                        {realPct !== null && (
                                          <div className={`text-sm font-bold ${alignmentTone}`}>
                                            Delivery {realPct}%
                                          </div>
                                        )}
                                      </div>
                                    </div>

                                    <div className="space-y-1">
                                      <div className="h-1.5 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden relative">
                                        <div
                                          className="absolute inset-y-0 left-0 bg-amber-400/40 dark:bg-amber-300/30 rounded-full"
                                          style={{ width: `${Math.min(100, Math.max(0, win.idealPct))}%` }}
                                        />
                                        {realPct !== null && (
                                          <div
                                            className={`absolute inset-y-0 left-0 ${barColor} rounded-full`}
                                            style={{ width: `${Math.min(100, Math.max(0, realPct))}%` }}
                                          />
                                        )}
                                      </div>
                                      {val?.verdict && (
                                        <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate">
                                          {val.verdict}
                                        </div>
                                      )}
                                    </div>

                                    <div className="space-y-1.5 text-[12.5px] text-slate-700 dark:text-slate-200 leading-relaxed">
                                      <p>
                                        <span className="font-semibold text-slate-900 dark:text-white">Transit Mesh: </span>
                                        {win.requiredSlowPlanets || win.recipeSummary}
                                      </p>
                                      {win.retroVsDirectNote && (
                                        <p className="text-slate-600 dark:text-slate-300">
                                          <span className="font-semibold text-slate-900 dark:text-white">Direct / Retro: </span>
                                          {win.retroVsDirectNote}
                                        </p>
                                      )}
                                      {win.starLordCondition && (
                                        <p className="text-slate-600 dark:text-slate-300">
                                          <span className="font-semibold text-slate-900 dark:text-white">Star-Lord: </span>
                                          {win.starLordCondition}
                                        </p>
                                      )}
                                    </div>
                                  </div>

                                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200/80 dark:border-white/10">
                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => handleValidateSingleWindow(win)}
                                        className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                                      >
                                        {isRunningThis ? (
                                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                        ) : (
                                          <ShieldCheck className="w-3.5 h-3.5" />
                                        )}
                                        <span>{isRunningThis ? 'Auditing...' : val ? 'Re-Audit' : 'Check Delivery'}</span>
                                      </button>
                                      {val && (
                                        <button
                                          type="button"
                                          onClick={() => (isAuditOpen ? setExpandedValidationId(null) : openAuditPanel(win.id))}
                                          className="px-3 py-1.5 rounded-lg border border-slate-300/80 dark:border-white/15 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer"
                                        >
                                          {isAuditOpen ? 'Close Audit' : 'Read Audit'}
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>

                          {/* Full-Width Compact Audit Reader */}
                          {expandedWindow && expandedValidation && (
                            <div
                              ref={auditPanelRef}
                              className="rounded-2xl border border-sky-500/45 bg-white/95 dark:bg-slate-950/75 overflow-hidden"
                            >
                              <div className="px-6 py-3.5 border-b border-slate-200/80 dark:border-white/10 bg-sky-50/70 dark:bg-sky-950/30 flex flex-wrap items-center justify-between gap-3">
                                <div>
                                  <div className="text-[11px] font-mono text-sky-700 dark:text-sky-300 tabular-nums">
                                    Delivery Audit · Window 0{expandedWindow.rank} · {formatWindowSpan(expandedWindow.startDate, expandedWindow.endDate)}
                                  </div>
                                  <h5 className="font-serif text-base font-semibold text-slate-900 dark:text-white">
                                    {expandedWindow.mdLord} MD &rsaquo; {expandedWindow.adLord} AD — Promise {expandedWindow.idealPct}%
                                    {expandedValidation.adjustedPct !== null ? ` → Delivery ${expandedValidation.adjustedPct}%` : ''}
                                  </h5>
                                </div>
                                <div className="flex items-center gap-1.5">
                                  {auditedWindowIds.length > 1 && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => stepAuditWindow(-1)}
                                        className="p-1.5 rounded-lg border border-slate-300/70 dark:border-white/15 cursor-pointer"
                                        aria-label="Previous audit"
                                      >
                                        <ChevronLeft className="w-4 h-4" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => stepAuditWindow(1)}
                                        className="p-1.5 rounded-lg border border-slate-300/70 dark:border-white/15 cursor-pointer"
                                        aria-label="Next audit"
                                      >
                                        <ChevronRight className="w-4 h-4" />
                                      </button>
                                    </>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => setExpandedValidationId(null)}
                                    className="p-1.5 rounded-lg hover:bg-slate-200/60 dark:hover:bg-white/10 cursor-pointer"
                                    aria-label="Close audit"
                                  >
                                    <X className="w-4 h-4" />
                                  </button>
                                </div>
                              </div>
                              <div className="px-6 sm:px-9 py-6">
                                <div className={`mx-auto max-w-[82ch] space-y-3 ${COMPACT_REPORT_CLASS}`}>
                                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-300 pb-2.5 border-b border-slate-200/70 dark:border-white/10 tabular-nums">
                                    <span className="font-semibold text-slate-900 dark:text-white">
                                      {expandedValidation.verdict}
                                    </span>
                                    {expandedValidation.peakSubWindow && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span>Peak window: {expandedValidation.peakSubWindow}</span>
                                      </>
                                    )}
                                  </div>
                                  {renderEditorialMarkdown(expandedValidation.answerMarkdown)}
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Compact Natal Promise Editorial Essay */}
                      {readingView !== 'delivery' && (
                        <article className={`${readingView === 'all' ? 'pt-6 border-t border-slate-200/80 dark:border-white/10' : ''} space-y-4`}>
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <h4 className="font-serif text-xl font-semibold text-slate-900 dark:text-white">
                              Natal Promise
                            </h4>
                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                              <span>{activeSystem === 'kp_system' ? 'KP System' : 'Parashara / Jaimini'}</span>
                              <span aria-hidden="true">·</span>
                              <span>Zero transits</span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono">{activeSlotData.modelUsed}</span>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1">
                                <Clock className="w-3 h-3" />
                                {(activeSlotData.executionTimeMs / 1000).toFixed(1)}s
                              </span>
                            </div>
                          </div>

                          <div className="rounded-2xl border border-slate-200/85 dark:border-white/10 bg-white/92 dark:bg-slate-950/50 px-6 sm:px-9 py-6">
                            <div className={`mx-auto max-w-[82ch] ${COMPACT_REPORT_CLASS}`}>
                              {renderEditorialMarkdown(activeSlotData.displayMarkdown || activeSlotData.answerMarkdown)}
                            </div>
                          </div>
                        </article>
                      )}
                    </div>
                  ) : (
                    <div className="py-12 text-center space-y-3 max-w-lg mx-auto">
                      <div className="font-serif text-lg font-semibold text-slate-900 dark:text-white">
                        Not generated yet for {activeSystem === 'kp_system' ? 'KP' : 'Parashara'} ·{' '}
                        {selectedProvider === 'claude_fable' ? 'Fable' : 'Gemini'}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {isContextualActive
                          ? 'Generate this lens to evaluate the 2-year Contextual Yes/No possibility, percentage, and weightage breakdown.'
                          : 'Generate this lens to add another check mark to your ledger and inspect up to 6 delivery capability windows.'}
                      </p>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          const lens = LENS_OPTIONS.find(l => l.slotId === activeSlotId);
                          if (lens) void handleRunMissingLensOnActive(lens);
                        }}
                        className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-45"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>
                          Generate {activeSystem === 'kp_system' ? 'KP' : 'Parashara'} ·{' '}
                          {selectedProvider === 'claude_fable' ? 'Fable' : 'Gemini'}
                        </span>
                      </button>
                    </div>
                  )}

                  {/* Interactive Continuing Verdict Chat (applies to both Contextual & General questions) */}
                  {activeQuestionItem && activeSlotData?.success && runningStage1Slot !== activeSlotId && (
                    <div ref={chatSectionRef} className="scroll-mt-20 pt-6 border-t border-slate-200/80 dark:border-white/10">
                      <QuestionVerdictChat
                        personId={personId}
                        profile={profile}
                        placements={placements}
                        apiIntervals={loadedIntervals}
                        enrichment={loadedEnrichment || enrichment}
                        ensureLifelineBundle={ensureLifelineBundle}
                        systemId={activeSystem}
                        providerId={selectedProvider}
                        questionItem={activeQuestionItem}
                        slotData={activeSlotData}
                        compactReportClass={COMPACT_REPORT_CLASS}
                        disabled={isBusy}
                        onThreadUpdated={handleSaveChatThread}
                        focusSignal={chatFocusSignal}
                      />
                    </div>
                  )}
                </div>
              </section>
            ) : null}
          </div>
          )}
        </div>
      )}

      {/* V2 "Ask Why" Popup Modal: Astrological Breakdown, Active MD, Tables & Full Analysis */}
      {isV2 && showV2AskWhyModal && activeQuestionItem && activeSlotData?.success && (
        <div
          className="dark fixed inset-0 z-[90] flex items-center justify-center p-4 sm:p-6 bg-slate-950/75 backdrop-blur-md"
          onClick={() => setShowV2AskWhyModal(false)}
        >
          <div
            className="v2-twilight-canvas rounded-3xl w-full max-w-5xl max-h-[88vh] flex flex-col overflow-hidden text-slate-100 shadow-2xl"
            onClick={e => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-5 sm:px-7 py-4 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-[11px] font-semibold text-sky-300 tracking-wide">
                  <HelpCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {isContextualActive
                      ? 'Why This Verdict · Gate Breakdown & Full Analysis'
                      : 'Why This Verdict · Delivery Windows & Natal Promise'}
                  </span>
                </div>
                <h4 className="font-serif text-base sm:text-lg font-semibold text-white truncate mt-0.5">
                  {activeQuestionItem.question}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setShowV2AskWhyModal(false)}
                className="w-9 h-9 rounded-full border border-white/15 bg-white/8 hover:bg-white/16 flex items-center justify-center text-slate-200 cursor-pointer shrink-0 transition"
                aria-label="Close Ask Why details"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Scrollable Body */}
            <div className="overflow-y-auto px-5 sm:px-7 py-6 space-y-8">
              {isContextualActive && contextualSummary ? (
                <>
                  {/* Active MD, Model & Drishti / Gochara Details */}
                  <div className="rounded-2xl border border-white/12 bg-white/[0.04] p-4 sm:p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="font-semibold text-white">
                        Active Dasha-Bhukti: <span className="text-sky-300">{contextualSummary.currentDashaLabel}</span>
                      </div>
                      <span
                        className={`font-semibold text-[11px] ${
                          contextualSummary.modelVersion === 'v2_two_stage'
                            ? 'text-emerald-300'
                            : 'text-amber-300'
                        }`}
                      >
                        {contextualSummary.modelVersion === 'v2_two_stage'
                          ? 'Two-Stage Gate + Drishti Model (v2)'
                          : 'Legacy v1 Flat Score'}
                      </span>
                    </div>

                    {contextualSummary.revisitedFromPct !== undefined && (
                      <div className="text-[11px] font-mono tabular-nums text-sky-300">
                        Revisited (final): {contextualSummary.revisitedFromPct}% ({contextualSummary.revisitedFromDecision}) → {contextualSummary.probabilityPct}% ({contextualSummary.decision})
                      </div>
                    )}

                    {contextualSummary.stage1 && contextualSummary.stage2 && (
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-300 font-mono tabular-nums">
                        <span>
                          Slow (65%): <strong className="text-white">{contextualSummary.stage2.slowGrahasPct}%</strong>
                        </span>
                        <span>
                          Inner (35%): <strong className="text-white">{contextualSummary.stage2.innerGrahasPct}%</strong>
                        </span>
                        {contextualSummary.stage1.aspectedByJupiterOnActive && (
                          <span className="font-sans font-semibold text-sky-300">Guru-Drishti/Link</span>
                        )}
                        {contextualSummary.stage1.aspectedByLagnaLordOnActive && (
                          <span className="font-sans font-semibold text-sky-300">Lagna Lord Link</span>
                        )}
                        {contextualSummary.stage2.doubleLockActive && (
                          <span className="font-sans font-semibold text-emerald-300">
                            +{contextualSummary.stage2.doubleLockBonusPts} Jupiter Double-Lock Bonus
                          </span>
                        )}
                        {!contextualSummary.stage2.doubleLockActive && contextualSummary.stage2.jupiterGocharaScorePct !== undefined && (
                          <span>Jupiter Gochara: {contextualSummary.stage2.jupiterGocharaScorePct}%</span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Two-Stage Gate & Delivery Breakdown Table */}
                  {contextualSummary.factors.length > 0 && (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h4 className="font-serif text-xl font-semibold text-white">
                          {contextualSummary.modelVersion === 'v2_two_stage'
                            ? 'Two-Stage Gate & Delivery Breakdown'
                            : 'Weightage Breakdown (Legacy v1)'}
                        </h4>
                        <span className="text-xs font-mono tabular-nums text-slate-400">
                          {contextualSummary.stage1 && contextualSummary.stage2
                            ? `Stage 1: ${contextualSummary.stage1.gatePassed ? 'PASS' : 'FAIL'} · Transit Delivery: ${contextualSummary.stage2.transitDeliveryPct}% (${contextualSummary.stage2.deliveryLabel})`
                            : `Total Earned: ${contextualSummary.earnedWeightage} / ${contextualSummary.totalWeightageMax} (${contextualSummary.probabilityPct}%)`}
                        </span>
                      </div>
                      <div className="overflow-x-auto rounded-xl border border-white/10">
                        <table className="w-full text-left border-collapse min-w-[680px]">
                          <thead>
                            <tr className="border-b border-white/10 bg-white/[0.03] text-[11px] font-semibold text-slate-400">
                              <th className="py-2.5 pl-4 pr-3">Pillar</th>
                              <th className="py-2.5 px-3 whitespace-nowrap">
                                {contextualSummary.modelVersion === 'v2_two_stage' ? 'Stage / Weight' : 'Scope'}
                              </th>
                              <th className="py-2.5 px-3 whitespace-nowrap">
                                {contextualSummary.modelVersion === 'v2_two_stage' ? 'Score' : 'Weightage Score'}
                              </th>
                              <th className="py-2.5 px-3 whitespace-nowrap">Status</th>
                              <th className="py-2.5 pl-3 pr-4">Astrological Basis</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/8 text-xs">
                            {contextualSummary.factors.map((f, idx) => {
                              const ratio = f.maxWeight > 0 ? Math.round((f.earnedWeight / f.maxWeight) * 100) : 0;
                              return (
                                <tr key={`${f.label}-${idx}`} className="bg-slate-950/30">
                                  <td className="py-3 pl-4 pr-3 font-semibold text-white">
                                    {f.label}
                                  </td>
                                  <td className="py-3 px-3 text-slate-300 whitespace-nowrap">
                                    {f.category}
                                  </td>
                                  <td className="py-3 px-3 whitespace-nowrap">
                                    <div className="flex items-center gap-2.5">
                                      <span className="font-mono font-bold tabular-nums text-white w-14">
                                        {f.earnedWeight} / {f.maxWeight}
                                      </span>
                                      <div className="w-20 h-1.5 rounded-full bg-white/10 overflow-hidden">
                                        <div
                                          className={`h-full rounded-full ${
                                            f.satisfied ? 'bg-emerald-500' : ratio >= 35 ? 'bg-amber-500' : 'bg-rose-500'
                                          }`}
                                          style={{ width: `${Math.min(100, Math.max(0, ratio))}%` }}
                                        />
                                      </div>
                                    </div>
                                  </td>
                                  <td className="py-3 px-3 whitespace-nowrap">
                                    {f.satisfied ? (
                                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-300">
                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                        Satisfied
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1 font-semibold text-rose-300">
                                        <XCircle className="w-3.5 h-3.5" />
                                        Below Half
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-3 pl-3 pr-4 text-slate-200 leading-relaxed">
                                    {f.note || '—'}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* Full 2-Year Dasha & 8-Graha Editorial Report */}
                  <article className="space-y-4">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h4 className="font-serif text-xl font-semibold text-white">
                        2-Year Dasha &amp; 8-Graha Analysis (Moon Excluded)
                      </h4>
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-400 tabular-nums">
                        <span>Parashara / Jaimini</span>
                        <span aria-hidden="true">·</span>
                        <span>Saturn..Sun (No Moon)</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{activeSlotData.modelUsed}</span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {(activeSlotData.executionTimeMs / 1000).toFixed(1)}s
                        </span>
                      </div>
                    </div>
                    <div className="rounded-2xl border border-white/10 bg-slate-950/50 px-6 sm:px-9 py-6">
                      <div className={`mx-auto max-w-[82ch] ${COMPACT_REPORT_CLASS}`}>
                        {renderEditorialMarkdown(activeSlotData.displayMarkdown || activeSlotData.answerMarkdown)}
                      </div>
                    </div>
                  </article>
                </>
              ) : (
                /* General Question Full Details Inside Ask Why Modal */
                <div className="space-y-8">
                  <div className="flex items-center gap-6 border-b border-white/10 overflow-x-auto">
                    {(
                      [
                        { id: 'all', label: 'Combined View' },
                        { id: 'delivery', label: `Delivery Capability (${parsedWindows.length})` },
                        { id: 'promise', label: 'Natal Promise' }
                      ] as Array<{ id: ReadingViewMode; label: string }>
                    ).map(tab => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setReadingView(tab.id)}
                        className={`pb-3 text-xs font-semibold border-b-2 transition cursor-pointer whitespace-nowrap shrink-0 ${
                          readingView === tab.id
                            ? 'border-sky-400 text-white'
                            : 'border-transparent text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  {readingView !== 'promise' && parsedWindows.length > 0 && (
                    <div className="space-y-5">
                      <div className="flex flex-wrap items-end justify-between gap-4">
                        <div className="space-y-1">
                          <h4 className="font-serif text-xl font-semibold text-white">
                            Delivery Capability Windows
                          </h4>
                          <p className="text-xs text-slate-300">
                            Audit one focused window at a time for precision, or run all {parsedWindows.length} sequentially (one call per window).
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={handleValidateAllSequentially}
                          className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold flex items-center gap-2 cursor-pointer disabled:opacity-45 whitespace-nowrap shadow-sm"
                        >
                          {validatingAllProgress ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span className="tabular-nums">
                                Auditing {validatingAllProgress.done}/{validatingAllProgress.total}
                              </span>
                            </>
                          ) : (
                            <>
                              <RefreshCw className="w-3.5 h-3.5" />
                              <span>Audit All {parsedWindows.length} (One-by-One)</span>
                            </>
                          )}
                        </button>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
                        {parsedWindows.map(win => {
                          const val = validationsMap[win.id];
                          const isRunningThis = validatingWindowId === win.id;
                          const isAuditOpen = expandedValidationId === win.id;
                          const realPct = val?.adjustedPct ?? null;
                          const alignmentTone =
                            realPct === null
                              ? ''
                              : realPct >= 70
                              ? 'text-emerald-300'
                              : realPct >= 45
                              ? 'text-amber-300'
                              : 'text-rose-300';
                          const barColor =
                            realPct === null
                              ? 'bg-sky-500'
                              : realPct >= 70
                              ? 'bg-emerald-500'
                              : realPct >= 45
                              ? 'bg-amber-500'
                              : 'bg-rose-500';
                          return (
                            <div
                              key={win.id}
                              className={`rounded-2xl border p-5 flex flex-col justify-between gap-4 transition-colors ${
                                isAuditOpen
                                  ? 'border-sky-500/70 bg-sky-950/35'
                                  : 'border-white/12 bg-slate-950/35'
                              }`}
                            >
                              <div className="space-y-3">
                                <div className="flex items-start justify-between gap-3">
                                  <div className="min-w-0">
                                    <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                                      Window 0{win.rank} · {formatWindowSpan(win.startDate, win.endDate)}
                                    </div>
                                    <div className="text-base font-bold text-white mt-0.5">
                                      {win.mdLord} MD &rsaquo; {win.adLord} AD
                                    </div>
                                  </div>
                                  <div className="text-right shrink-0 tabular-nums font-mono">
                                    <div className="text-xs font-semibold text-amber-300">
                                      Promise {win.idealPct}%
                                    </div>
                                    {realPct !== null && (
                                      <div className={`text-sm font-bold ${alignmentTone}`}>
                                        Delivery {realPct}%
                                      </div>
                                    )}
                                  </div>
                                </div>
                                <div className="h-1.5 rounded-full bg-white/10 overflow-hidden relative">
                                  <div
                                    className="absolute inset-y-0 left-0 bg-amber-300/30 rounded-full"
                                    style={{ width: `${Math.min(100, Math.max(0, win.idealPct))}%` }}
                                  />
                                  {realPct !== null && (
                                    <div
                                      className={`absolute inset-y-0 left-0 ${barColor} rounded-full`}
                                      style={{ width: `${Math.min(100, Math.max(0, realPct))}%` }}
                                    />
                                  )}
                                </div>
                                <div className="space-y-1.5 text-[12.5px] text-slate-200 leading-relaxed">
                                  <p>
                                    <span className="font-semibold text-white">Transit Mesh: </span>
                                    {win.requiredSlowPlanets || win.recipeSummary}
                                  </p>
                                  {win.retroVsDirectNote && (
                                    <p className="text-slate-300">
                                      <span className="font-semibold text-white">Direct / Retro: </span>
                                      {win.retroVsDirectNote}
                                    </p>
                                  )}
                                  {win.starLordCondition && (
                                    <p className="text-slate-300">
                                      <span className="font-semibold text-white">Star-Lord: </span>
                                      {win.starLordCondition}
                                    </p>
                                  )}
                                </div>
                              </div>
                              <div className="flex items-center gap-2 pt-3 border-t border-white/10">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleValidateSingleWindow(win)}
                                  className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                                >
                                  {isRunningThis ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <ShieldCheck className="w-3.5 h-3.5" />
                                  )}
                                  <span>{isRunningThis ? 'Auditing...' : val ? 'Re-Audit' : 'Check Delivery'}</span>
                                </button>
                                {val && (
                                  <button
                                    type="button"
                                    onClick={() => (isAuditOpen ? setExpandedValidationId(null) : openAuditPanel(win.id))}
                                    className="px-3 py-1.5 rounded-lg border border-white/15 text-xs font-semibold text-slate-200 cursor-pointer"
                                  >
                                    {isAuditOpen ? 'Close Audit' : 'Read Audit'}
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {expandedWindow && expandedValidation && (
                        <div className="rounded-2xl border border-sky-500/45 bg-slate-950/75 overflow-hidden">
                          <div className="px-6 py-3.5 border-b border-white/10 bg-sky-950/30 flex items-center justify-between gap-3">
                            <div>
                              <div className="text-[11px] font-mono text-sky-300 tabular-nums">
                                Delivery Audit · Window 0{expandedWindow.rank} · {formatWindowSpan(expandedWindow.startDate, expandedWindow.endDate)}
                              </div>
                              <h5 className="font-serif text-base font-semibold text-white">
                                {expandedWindow.mdLord} MD &rsaquo; {expandedWindow.adLord} AD — Promise {expandedWindow.idealPct}%
                                {expandedValidation.adjustedPct !== null ? ` → Delivery ${expandedValidation.adjustedPct}%` : ''}
                              </h5>
                            </div>
                            <button
                              type="button"
                              onClick={() => setExpandedValidationId(null)}
                              className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
                              aria-label="Close audit"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                          <div className="px-6 sm:px-9 py-6">
                            <div className={`mx-auto max-w-[82ch] space-y-3 ${COMPACT_REPORT_CLASS}`}>
                              {renderEditorialMarkdown(expandedValidation.answerMarkdown)}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {readingView !== 'delivery' && (
                    <article className={`${readingView === 'all' ? 'pt-6 border-t border-white/10' : ''} space-y-4`}>
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h4 className="font-serif text-xl font-semibold text-white">
                          Natal Promise
                        </h4>
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-400 tabular-nums">
                          <span>Parashara / Jaimini</span>
                          <span aria-hidden="true">·</span>
                          <span>Zero transits</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{activeSlotData.modelUsed}</span>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {(activeSlotData.executionTimeMs / 1000).toFixed(1)}s
                          </span>
                        </div>
                      </div>
                      <div className="rounded-2xl border border-white/10 bg-slate-950/50 px-6 sm:px-9 py-6">
                        <div className={`mx-auto max-w-[82ch] ${COMPACT_REPORT_CLASS}`}>
                          {renderEditorialMarkdown(activeSlotData.displayMarkdown || activeSlotData.answerMarkdown)}
                        </div>
                      </div>
                    </article>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* V2 Frosted Glass Bubble Popup for Asking a New Question (Parashara-only) */}
      {isV2 && (
        <V2AskQuestionBubbleModal
          isOpen={showV2AskModal}
          questionDraft={newQuestionDraft}
          questionMode={newQuestionMode}
          providerId={v2Provider}
          isProtected={newQuestionProtect}
          vaultEnabled={Boolean(vaultStatus?.enabled)}
          errorMessage={actionError}
          onChangeDraft={setNewQuestionDraft}
          onChangeMode={setNewQuestionMode}
          onChangeProvider={setV2Provider}
          onToggleProtected={() => setNewQuestionProtect(p => !p)}
          onClose={() => setShowV2AskModal(false)}
          onSubmit={handleSubmitV2Bubble}
          onNavigateToSettings={onNavigateToSettings}
        />
      )}
    </div>
  );
};
