import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  Smartphone
} from 'lucide-react';
import {
  beginProfileVaultEnrollment,
  confirmProfileVaultEnrollment,
  getProfileVaultStatus,
  ProfileVaultStatus
} from '../services/generalQuestionMeshService';

interface ProfileAuthenticatorSettingsProps {
  activePersonId: string;
}

export const ProfileAuthenticatorSettings: React.FC<ProfileAuthenticatorSettingsProps> = ({
  activePersonId
}) => {
  const [status, setStatus] = useState<ProfileVaultStatus | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Enrollment state
  const [passphrase, setPassphrase] = useState<string>('');
  const [confirmPassphrase, setConfirmPassphrase] = useState<string>('');
  const [existingPassphrase, setExistingPassphrase] = useState<string>('');
  const [showRePairForm, setShowRePairForm] = useState<boolean>(false);

  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [manualKey, setManualKey] = useState<string | null>(null);
  const [verifyCode, setVerifyCode] = useState<string>('');
  const [isWorking, setIsWorking] = useState<boolean>(false);
  const [copiedKey, setCopiedKey] = useState<boolean>(false);

  const loadStatus = async () => {
    setLoading(true);
    setError(null);
    try {
      const s = await getProfileVaultStatus(activePersonId);
      setStatus(s);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setQrDataUrl(null);
    setManualKey(null);
    setVerifyCode('');
    setPassphrase('');
    setConfirmPassphrase('');
    setExistingPassphrase('');
    setShowRePairForm(false);
    setSuccessMsg(null);
    void loadStatus();
  }, [activePersonId]);

  const handleStartSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (status?.enabled && !existingPassphrase.trim()) {
      setError('Enter your current recovery passphrase to re-pair a new Authenticator.');
      return;
    }
    const nextPass = status?.enabled ? (passphrase.trim() || existingPassphrase.trim()) : passphrase.trim();
    if (nextPass.length < 8) {
      setError('Recovery passphrase must be at least 8 characters long.');
      return;
    }
    if (!status?.enabled && passphrase !== confirmPassphrase) {
      setError('Recovery passphrase entries do not match.');
      return;
    }

    setIsWorking(true);
    try {
      const res = await beginProfileVaultEnrollment({
        personId: activePersonId,
        passphrase: nextPass,
        existingPassphrase: status?.enabled ? existingPassphrase : undefined
      });
      if (!res.success || !res.qrDataUrl) {
        setError(res.error || 'Could not start Authenticator registration.');
        return;
      }
      setQrDataUrl(res.qrDataUrl);
      setManualKey(res.secretBase32 || null);
      setVerifyCode('');
    } finally {
      setIsWorking(false);
    }
  };

  const handleConfirmSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    const cleanCode = verifyCode.replace(/\s+/g, '');
    if (!/^\d{6}$/.test(cleanCode)) {
      setError('Enter the 6-digit code shown in your Authenticator app.');
      return;
    }

    setIsWorking(true);
    try {
      const res = await confirmProfileVaultEnrollment(activePersonId, cleanCode);
      if (!res.success) {
        setError(res.error || 'Verification failed.');
        return;
      }
      setQrDataUrl(null);
      setManualKey(null);
      setVerifyCode('');
      setPassphrase('');
      setConfirmPassphrase('');
      setExistingPassphrase('');
      setShowRePairForm(false);
      setSuccessMsg(
        `Authenticator protection is now active for profile ${activePersonId}. Protected questions are encrypted on disk and require a 6-digit code each time you open one.`
      );
      await loadStatus();
    } finally {
      setIsWorking(false);
    }
  };

  const handleCopyManualKey = async () => {
    if (!manualKey) return;
    try {
      await navigator.clipboard.writeText(manualKey);
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 2000);
    } catch {}
  };

  return (
    <div className="glass-panel rounded-2xl overflow-hidden">
      <div className="glass-header-slab p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl glass-control text-sky-700 dark:text-sky-300 shrink-0">
            <Lock className="w-5 h-5" />
          </div>
          <div className="space-y-0.5">
            <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
              Profile Authenticator Protection
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 max-w-2xl leading-relaxed">
              Pair Microsoft Authenticator (or any 6-digit TOTP app) and a break-glass recovery passphrase specifically for profile <span className="font-mono font-semibold">{activePersonId}</span>. Protected General Questions are encrypted individually on the server.
            </p>
          </div>
        </div>

        <div className="text-xs font-medium text-slate-600 dark:text-slate-300 shrink-0">
          {loading ? (
            <span className="inline-flex items-center gap-1.5">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Checking...
            </span>
          ) : status?.enabled ? (
            <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300 font-semibold">
              <CheckCircle2 className="w-4 h-4" />
              Active for {activePersonId}
            </span>
          ) : (
            <span className="text-slate-500 dark:text-slate-400">
              Not paired for {activePersonId}
            </span>
          )}
        </div>
      </div>

      <div className="p-5 sm:p-6 space-y-6">
        {error && (
          <div className="px-4 py-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-800 dark:text-rose-200 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {successMsg && (
          <div className="px-4 py-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-800 dark:text-emerald-200 text-xs flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* List of Protected Profiles */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-300 pb-4 border-b border-slate-200/80 dark:border-white/10">
          <span className="font-semibold text-slate-900 dark:text-white">
            Protected Profiles:
          </span>
          {status && status.protectedProfiles.length > 0 ? (
            <span className="font-mono">
              {status.protectedProfiles.join(' · ')}
            </span>
          ) : (
            <span className="text-slate-500 dark:text-slate-400">
              None paired yet
            </span>
          )}
        </div>

        {/* Enrollment or Active View */}
        {qrDataUrl ? (
          <div className="grid grid-cols-1 md:grid-cols-[240px_1fr] gap-6 items-start">
            <div className="p-3 rounded-2xl bg-white border border-slate-200 flex flex-col items-center gap-2 w-fit">
              <img
                src={qrDataUrl}
                alt={`Microsoft Authenticator QR code for profile ${activePersonId}`}
                className="w-[210px] h-[210px] rounded-lg"
              />
              <span className="text-[11px] font-medium text-slate-600">
                Scan in Microsoft Authenticator
              </span>
            </div>

            <div className="space-y-4 max-w-lg">
              <div className="space-y-1">
                <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Smartphone className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                  <span>Step 2: Confirm your 6-digit code</span>
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Scan the QR code in Microsoft Authenticator (or enter the setup key below manually). Then type the live 6-digit code to activate protection for <span className="font-mono font-semibold">{activePersonId}</span>.
                </p>
              </div>

              {manualKey && (
                <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border border-slate-300/80 dark:border-white/15 bg-slate-50/70 dark:bg-slate-950/50">
                  <span className="font-mono text-xs text-slate-800 dark:text-slate-200 break-all select-all">
                    {manualKey}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyManualKey}
                    className="p-1.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-white/10 text-slate-600 dark:text-slate-300 cursor-pointer shrink-0"
                    title="Copy manual setup key"
                  >
                    {copiedKey ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              )}

              <form onSubmit={handleConfirmSetup} className="flex flex-wrap items-center gap-2.5">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={verifyCode}
                  onChange={e => setVerifyCode(e.target.value.replace(/[^\d]/g, '').slice(0, 6))}
                  placeholder="6-digit code"
                  className="w-40 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-white/20 bg-white dark:bg-slate-950/60 font-mono text-sm tracking-[0.2em] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                />
                <button
                  type="submit"
                  disabled={isWorking || verifyCode.length !== 6}
                  className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                >
                  {isWorking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
                  <span>Verify &amp; Activate</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQrDataUrl(null);
                    setManualKey(null);
                    setVerifyCode('');
                  }}
                  className="px-3 py-2 rounded-xl border border-slate-300/80 dark:border-white/15 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Cancel
                </button>
              </form>
            </div>
          </div>
        ) : status?.enabled && !showRePairForm ? (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1 max-w-xl">
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                Microsoft Authenticator &amp; Recovery Passphrase are active
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Every protected question for <span className="font-mono font-semibold">{activePersonId}</span> is encrypted on disk with zero text hints in the question list. If you ever lose your phone, use your recovery passphrase to unlock questions or pair a new device without losing data.
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                setShowRePairForm(true);
                setError(null);
                setSuccessMsg(null);
              }}
              className="px-4 py-2 rounded-xl border border-slate-300/80 dark:border-white/20 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Re-pair New Authenticator</span>
            </button>
          </div>
        ) : (
          <form onSubmit={handleStartSetup} className="space-y-4 max-w-xl">
            <div className="space-y-1">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <span>
                  {status?.enabled
                    ? `Re-pair Authenticator for ${activePersonId} (Break-Glass)`
                    : `Step 1: Set Recovery Passphrase for ${activePersonId}`}
                </span>
              </h4>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {status?.enabled
                  ? 'Enter your saved recovery passphrase to generate a fresh QR code for your new phone. All previously encrypted questions remain readable.'
                  : 'Create a strong break-glass passphrase (at least 8 characters) and save it securely in your email or password manager. It serves as your emergency fallback if you ever lose your Authenticator phone.'}
              </p>
            </div>

            {status?.enabled ? (
              <input
                type="password"
                value={existingPassphrase}
                onChange={e => setExistingPassphrase(e.target.value)}
                placeholder="Current recovery passphrase"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-white/20 bg-white dark:bg-slate-950/60 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="password"
                  value={passphrase}
                  onChange={e => setPassphrase(e.target.value)}
                  placeholder="Recovery passphrase (8+ chars)"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-white/20 bg-white dark:bg-slate-950/60 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                />
                <input
                  type="password"
                  value={confirmPassphrase}
                  onChange={e => setConfirmPassphrase(e.target.value)}
                  placeholder="Confirm recovery passphrase"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-white/20 bg-white dark:bg-slate-950/60 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                />
              </div>
            )}

            <div className="flex items-center gap-2.5">
              <button
                type="submit"
                disabled={isWorking}
                className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
              >
                {isWorking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Smartphone className="w-3.5 h-3.5" />}
                <span>Generate Authenticator QR</span>
              </button>
              {status?.enabled && showRePairForm && (
                <button
                  type="button"
                  onClick={() => setShowRePairForm(false)}
                  className="px-3 py-2 rounded-xl border border-slate-300/80 dark:border-white/15 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
