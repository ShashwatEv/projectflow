import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Copy,
  KeyRound,
  Loader2,
  QrCode,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../../lib/supabaseClient';
import { useAccentTheme } from '../../../lib/useAccentTheme';
import { recordAuditLog } from '../../../lib/auditLogger';

interface TotpFactorItem {
  id: string;
  friendly_name?: string;
  status?: string;
}

interface PendingEnrollment {
  factorId: string;
  qrCodeSrc: string;
  secret: string;
}

function buildQrImageSrc(rawQrCode: string): string {
  const trimmed = rawQrCode.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('data:image/')) return trimmed;
  if (trimmed.startsWith('<svg')) {
    return `data:image/svg+xml;utf8,${encodeURIComponent(trimmed)}`;
  }
  return `data:image/svg+xml;base64,${trimmed}`;
}

export default function TotpAuthenticatorPanel() {
  const theme = useAccentTheme();

  const [factors, setFactors] = useState<TotpFactorItem[]>([]);
  const [loadingFactors, setLoadingFactors] = useState(true);
  const [friendlyName, setFriendlyName] = useState('ProjectFlow Authenticator');
  const [enrolling, setEnrolling] = useState(false);
  const [pending, setPending] = useState<PendingEnrollment | null>(null);
  const [verifyCode, setVerifyCode] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [removingFactorId, setRemovingFactorId] = useState<string | null>(null);

  const loadFactors = useCallback(async () => {
    setLoadingFactors(true);
    try {
      const { data, error } = await supabase.auth.mfa.listFactors();
      if (error) {
        console.warn('Could not load TOTP factors:', error.message);
        return;
      }
      const totpList = Array.isArray(data?.totp) ? (data.totp as TotpFactorItem[]) : [];
      setFactors(totpList);
    } catch (err) {
      console.error('Failed to fetch MFA factors:', err);
    } finally {
      setLoadingFactors(false);
    }
  }, []);

  useEffect(() => {
    void loadFactors();
  }, [loadFactors]);

  const handleStartEnrollment = async () => {
    setEnrolling(true);
    try {
      const label = friendlyName.trim() || 'ProjectFlow Authenticator';
      const { data, error } = await supabase.auth.mfa.enroll({
        factorType: 'totp',
        friendlyName: label,
      });

      if (error) throw error;
      if (!data?.id || !data.totp?.qr_code || !data.totp?.secret) {
        throw new Error('Incomplete TOTP enrollment data returned by Supabase.');
      }

      setPending({
        factorId: data.id,
        qrCodeSrc: buildQrImageSrc(data.totp.qr_code),
        secret: data.totp.secret,
      });
      setVerifyCode('');
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to start authenticator setup');
    } finally {
      setEnrolling(false);
    }
  };

  const handleConfirmEnrollment = async (e: FormEvent) => {
    e.preventDefault();
    if (!pending) return;

    const cleanCode = verifyCode.replace(/\s+/g, '');
    if (cleanCode.length !== 6) {
      toast.error('Enter the 6-digit code from your authenticator app.');
      return;
    }

    setVerifying(true);
    try {
      const { data: challengeData, error: challengeError } = await supabase.auth.mfa.challenge({
        factorId: pending.factorId,
      });
      if (challengeError) throw challengeError;

      const { error: verifyError } = await supabase.auth.mfa.verify({
        factorId: pending.factorId,
        challengeId: challengeData.id,
        code: cleanCode,
      });
      if (verifyError) throw verifyError;

      await recordAuditLog('Enrolled TOTP authenticator app for MFA', 'security', {
        factorId: pending.factorId,
      });

      setPending(null);
      setVerifyCode('');
      await loadFactors();
      toast.success('Authenticator app enabled! Future sign-ins can use 6-digit TOTP codes.');
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Invalid authenticator code. Try again.');
    } finally {
      setVerifying(false);
    }
  };

  const handleCancelEnrollment = async () => {
    if (pending?.factorId) {
      try {
        await supabase.auth.mfa.unenroll({ factorId: pending.factorId });
      } catch {
        // Ignore cleanup error on unverified factor
      }
    }
    setPending(null);
    setVerifyCode('');
  };

  const handleUnenrollFactor = async (factorId: string) => {
    setRemovingFactorId(factorId);
    try {
      const { error } = await supabase.auth.mfa.unenroll({ factorId });
      if (error) {
        toast.error(
          error.message ||
            'Sign in with your authenticator code first (AAL2) before removing a verified factor.'
        );
        return;
      }

      await recordAuditLog('Removed TOTP authenticator factor', 'security', { factorId });
      await loadFactors();
      toast.success('Authenticator factor removed.');
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Could not remove authenticator factor');
    } finally {
      setRemovingFactorId(null);
    }
  };

  const handleCopySecret = async () => {
    if (!pending?.secret) return;
    try {
      await navigator.clipboard.writeText(pending.secret);
      toast.success('Setup key copied to clipboard.');
    } catch {
      toast.error('Could not copy setup key.');
    }
  };

  const verifiedFactors = factors.filter((f) => f.status === 'verified' || !f.status);

  return (
    <section className="space-y-5 rounded-3xl border border-gray-200/90 bg-white p-6 shadow-sm dark:border-gray-800 dark:bg-[#161b22] dark:shadow-xl md:p-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-100 pb-5 dark:border-gray-800/80">
        <div className="flex items-start gap-3.5">
          <div
            className={`mt-0.5 rounded-2xl border p-2.5 ${theme.bgSubtle} ${theme.textAccent} ${theme.borderAccent}/30`}
          >
            <QrCode size={20} />
          </div>
          <div>
            <h3 className="text-base font-bold tracking-tight text-gray-900 dark:text-white">
              Authenticator App (TOTP)
            </h3>
            <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
              Use Google Authenticator, Authy, or 1Password for offline 6-digit time-based codes.
            </p>
          </div>
        </div>

        <span className="rounded-full border border-gray-200 bg-gray-100 px-3 py-1 font-mono text-[11px] font-bold text-gray-700 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200">
          {loadingFactors ? '...' : `${verifiedFactors.length} active`}
        </span>
      </div>

      {/* Existing Factors */}
      {!loadingFactors && verifiedFactors.length > 0 && (
        <div className="space-y-2.5">
          {verifiedFactors.map((factor) => (
            <div
              key={factor.id}
              className="flex items-center justify-between gap-3 rounded-2xl border border-gray-200/80 bg-gray-50/80 px-4 py-3 dark:border-gray-800 dark:bg-[#0d1117]"
            >
              <div className="flex items-center gap-3">
                <CheckCircle2 size={16} className="shrink-0 text-emerald-500" />
                <div>
                  <p className="text-xs font-bold text-gray-900 dark:text-white">
                    {factor.friendly_name || 'Authenticator App'}
                  </p>
                  <p className="font-mono text-[11px] text-gray-500 dark:text-gray-400">
                    ID: {factor.id.slice(0, 8)}...
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={removingFactorId === factor.id}
                onClick={() => void handleUnenrollFactor(factor.id)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-600 transition hover:bg-rose-500/20 disabled:opacity-50 dark:text-rose-400"
              >
                {removingFactorId === factor.id ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <Trash2 size={13} />
                )}
                <span>Remove</span>
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Pending QR Enrollment Flow */}
      {pending ? (
        <div className="space-y-5 rounded-2xl border border-indigo-500/30 bg-gray-50/70 p-5 dark:border-indigo-500/25 dark:bg-[#0d1117]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h4 className="text-sm font-bold text-gray-900 dark:text-white">
                Scan QR Code in Your Authenticator App
              </h4>
              <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                Or copy the manual setup key below, then enter the 6-digit code to activate.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleCancelEnrollment()}
              aria-label="Cancel authenticator setup"
              className="rounded-lg p-1 text-gray-400 hover:bg-gray-200 hover:text-gray-700 dark:hover:bg-gray-800 dark:hover:text-white"
            >
              <X size={16} />
            </button>
          </div>

          <div className="grid grid-cols-1 items-center gap-5 sm:grid-cols-12">
            <div className="flex justify-center sm:col-span-5">
              {pending.qrCodeSrc && (
                <img
                  src={pending.qrCodeSrc}
                  alt="Authenticator TOTP QR code"
                  className="h-40 w-40 rounded-2xl border border-gray-200 bg-white p-2 shadow-xs"
                />
              )}
            </div>

            <form onSubmit={(e) => void handleConfirmEnrollment(e)} className="space-y-4 sm:col-span-7">
              <div className="space-y-1">
                <span className="block text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                  Manual Setup Key
                </span>
                <div className="flex items-center gap-2">
                  <code className="flex-1 truncate rounded-xl border border-gray-200 bg-white px-3 py-2 font-mono text-xs font-semibold text-gray-800 dark:border-gray-800 dark:bg-[#161b22] dark:text-indigo-300">
                    {pending.secret}
                  </code>
                  <button
                    type="button"
                    onClick={() => void handleCopySecret()}
                    className="inline-flex items-center gap-1 rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100 dark:border-gray-700 dark:bg-[#161b22] dark:text-gray-200"
                  >
                    <Copy size={13} />
                    <span>Copy</span>
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="totp-verify-code"
                  className="block text-xs font-semibold text-gray-700 dark:text-gray-300"
                >
                  6-Digit Verification Code
                </label>
                <input
                  id="totp-verify-code"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  autoFocus
                  placeholder="000000"
                  value={verifyCode}
                  onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, ''))}
                  className="w-full rounded-xl border border-gray-200 bg-white px-4 py-2.5 font-mono text-base font-bold tracking-[0.35em] text-gray-900 outline-none focus:border-indigo-500 dark:border-gray-800 dark:bg-[#161b22] dark:text-white"
                />
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => void handleCancelEnrollment()}
                  className="rounded-xl px-4 py-2 text-xs font-semibold text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={verifying || verifyCode.length !== 6}
                  className={`flex items-center gap-1.5 rounded-xl px-5 py-2 text-xs font-bold text-white shadow-md transition-all active:scale-95 disabled:opacity-50 ${theme.btnPrimary}`}
                >
                  {verifying ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <ShieldCheck size={14} />
                  )}
                  <span>Activate Authenticator</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end">
          <div className="space-y-1.5 sm:col-span-8">
            <label
              htmlFor="totp-friendly-name"
              className="text-xs font-semibold text-gray-700 dark:text-gray-300"
            >
              Authenticator Label
            </label>
            <input
              id="totp-friendly-name"
              type="text"
              value={friendlyName}
              onChange={(e) => setFriendlyName(e.target.value)}
              placeholder="e.g., Personal Phone - Google Authenticator"
              className="w-full rounded-xl border border-gray-200 bg-gray-50/80 px-4 py-2.5 text-xs text-gray-900 outline-none focus:bg-white focus:border-indigo-500 dark:border-gray-800 dark:bg-[#0d1117] dark:text-white"
            />
          </div>

          <div className="sm:col-span-4">
            <button
              type="button"
              disabled={enrolling}
              onClick={() => void handleStartEnrollment()}
              className={`flex w-full items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold text-white shadow-md transition-all active:scale-95 disabled:opacity-50 ${theme.btnPrimary}`}
            >
              {enrolling ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <KeyRound size={14} />
              )}
              <span>Add Authenticator</span>
            </button>
          </div>
        </div>
      )}
    </section>
  );
}