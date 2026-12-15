import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Laptop,
  Loader2,
  Mail,
  QrCode,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../../context/AuthContext';
import { useAccentTheme } from '../../lib/useAccentTheme';
import { getSafeReturnPath } from '../../lib/authRedirect';
import { recordAuditLog } from '../../lib/auditLogger';
import {
  TRUSTED_DEVICE_STORAGE_KEY,
  hashWithSalt,
  normalizeBackupCode,
  readStoredPasscode,
} from '../../lib/SecurityCrypto';

interface BackupCodeRow {
  id: string;
  salt: string;
  code_hash: string;
}

const LINK_COOLDOWN_SECONDS = 60;
const MAX_BACKUP_ATTEMPTS = 5;
const BACKUP_LOCKOUT_SECONDS = 120;

function getRedirectUrl(returnTo: string): string {
  if (typeof window === 'undefined') return '/2fa';
  const isDesktop =
    (window as Window & { projectFlowDesktop?: { isDesktop?: boolean } }).projectFlowDesktop
      ?.isDesktop ?? false;
  if (isDesktop) {
    return import.meta.env.VITE_DESKTOP_AUTH_REDIRECT_URL || 'projectflow://auth/callback';
  }
  const base = `${window.location.origin}/2fa`;
  const params = new URLSearchParams({ returnTo });
  return `${base}?${params.toString()}`;
}

export default function TwoFactorVerify() {
  const navigate = useNavigate();
  const location = useLocation();
  const theme = useAccentTheme();
  const { user, session } = useAuth();

  const state =
    (location.state as {
      email?: string;
      userId?: string;
      otpDispatched?: boolean;
      returnTo?: string;
    } | null) ?? null;

  const targetUserId = state?.userId || user?.id;
  const targetEmail = (state?.email || user?.email || '').trim();

  const returnTo = useMemo(() => {
    const searchParams = new URLSearchParams(location.search);
    return getSafeReturnPath(searchParams.get('returnTo') || state?.returnTo);
  }, [location.search, state?.returnTo]);

  const storedPasscode = useMemo(() => readStoredPasscode(targetUserId), [targetUserId]);

  const hasInitializedModeRef = useRef(false);
  const [authMode, setAuthMode] = useState<'totp' | 'link' | 'passcode' | 'backup'>(() =>
    readStoredPasscode(state?.userId || user?.id) ? 'passcode' : 'link'
  );
  const [totpFactorId, setTotpFactorId] = useState<string | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [linkSent, setLinkSent] = useState(Boolean(state?.otpDispatched));
  const [linkErrorMessage, setLinkErrorMessage] = useState<string | null>(null);
  const [localPasscode, setLocalPasscode] = useState('');
  const [backupCode, setBackupCode] = useState('');
  const [backupAttempts, setBackupAttempts] = useState(0);
  const [backupLockoutSec, setBackupLockoutSec] = useState(0);
  const [loading, setLoading] = useState(false);
  const [sendingLink, setSendingLink] = useState(false);
  const [cooldown, setCooldown] = useState(state?.otpDispatched ? LINK_COOLDOWN_SECONDS : 0);
  const [rateLimited, setRateLimited] = useState(false);
  const [rememberDevice, setRememberDevice] = useState(true);

  const selectMode = useCallback((mode: 'totp' | 'link' | 'passcode' | 'backup') => {
    hasInitializedModeRef.current = true;
    setAuthMode(mode);
  }, []);

  // Set default mode only once before the user manually clicks a tab
  useEffect(() => {
    if (hasInitializedModeRef.current) return;
    if (storedPasscode) {
      hasInitializedModeRef.current = true;
      setAuthMode('passcode');
    } else if (totpFactorId) {
      hasInitializedModeRef.current = true;
      setAuthMode('totp');
    }
  }, [storedPasscode, totpFactorId]);

  useEffect(() => {
    let active = true;

    async function checkTotpFactors() {
      try {
        const { data, error } = await supabase.auth.mfa.listFactors();
        if (!active || error) return;
        const verified = (data?.totp ?? []).find((f) => f.status === 'verified');
        if (verified?.id) {
          setTotpFactorId(verified.id);
        }
      } catch {
        // Ignore if session isn't ready yet
      }
    }

    void checkTotpFactors();
    return () => {
      active = false;
    };
  }, [session, user?.id]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  useEffect(() => {
    if (backupLockoutSec <= 0) return;
    const timer = window.setInterval(() => {
      setBackupLockoutSec((prev) => {
        const next = Math.max(0, prev - 1);
        if (next === 0) setBackupAttempts(0);
        return next;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [backupLockoutSec]);

  const finalizeVerification = useCallback(() => {
    sessionStorage.setItem('pf_2fa_verified', 'true');
    if (rememberDevice && typeof window !== 'undefined') {
      localStorage.setItem(TRUSTED_DEVICE_STORAGE_KEY, 'true');
    }
    sessionStorage.removeItem('pf_web_auth_return_to');
    sessionStorage.removeItem('pf_desktop_auth_return_to');
    toast.success('Two-factor authentication verified!');
    navigate(returnTo, { replace: true });
  }, [navigate, rememberDevice, returnTo]);

  const sendMagicLink = useCallback(
    async (force = false) => {
      if (!targetEmail) {
        toast.error('No account email available to send the sign-in link.');
        return;
      }
      if (!force && cooldown > 0) return;

      setSendingLink(true);
      setLinkErrorMessage(null);
      try {
        const { error } = await supabase.auth.signInWithOtp({
          email: targetEmail,
          options: {
            shouldCreateUser: false,
            emailRedirectTo: getRedirectUrl(returnTo),
          },
        });

        if (error) {
          if (error.status === 429 || error.message.toLowerCase().includes('rate limit')) {
            setRateLimited(true);
            toast.warning('Email rate limit reached. Wait a moment before requesting another link.');
          } else {
            toast.error(error.message || 'Could not send verification link.');
          }
          return;
        }

        setRateLimited(false);
        setLinkSent(true);
        setCooldown(LINK_COOLDOWN_SECONDS);
        toast.success(`Magic link sent to ${targetEmail}`);
      } catch {
        toast.error('Network error while requesting magic link.');
      } finally {
        setSendingLink(false);
      }
    },
    [cooldown, returnTo, targetEmail]
  );

  // Handle incoming PKCE code, implicit tokens, or link errors when returning from email
  useEffect(() => {
    let active = true;

    const completeLinkFromUrl = async () => {
      if (typeof window === 'undefined') return;
      const currentUrl = new URL(window.location.href);
      const hashParams = new URLSearchParams(currentUrl.hash.replace(/^#/, ''));

      const urlError =
        currentUrl.searchParams.get('error_description') ||
        hashParams.get('error_description') ||
        currentUrl.searchParams.get('error') ||
        hashParams.get('error');

      if (urlError) {
        const readable = decodeURIComponent(urlError.replace(/\+/g, ' '));
        setLinkErrorMessage(readable);
        selectMode('link');
        const cleanUrl = `${window.location.pathname}${
          returnTo !== '/dashboard' ? `?returnTo=${encodeURIComponent(returnTo)}` : ''
        }`;
        window.history.replaceState({}, document.title, cleanUrl);
        return;
      }

      const authCode = currentUrl.searchParams.get('code');
      const accessToken = hashParams.get('access_token');
      const refreshToken = hashParams.get('refresh_token');

      if (!authCode && !(accessToken && refreshToken)) return;

      setLoading(true);
      try {
        if (authCode) {
          const { error } = await supabase.auth.exchangeCodeForSession(authCode);
          if (error) throw error;
        } else if (accessToken && refreshToken) {
          const { error } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
          if (error) throw error;
        }

        if (!active) return;

        const cleanUrl = `${window.location.pathname}${
          returnTo !== '/dashboard' ? `?returnTo=${encodeURIComponent(returnTo)}` : ''
        }`;
        window.history.replaceState({}, document.title, cleanUrl);
        finalizeVerification();
      } catch (err: unknown) {
        if (!active) return;
        const msg =
          err instanceof Error ? err.message : 'Magic link could not be verified. Request a new one.';
        setLinkErrorMessage(msg);
        selectMode('link');
        toast.error(msg);
      } finally {
        if (active) setLoading(false);
      }
    };

    void completeLinkFromUrl();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return;
      if ((event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') && nextSession?.user) {
        const hasAuthParams =
          window.location.search.includes('code=') ||
          window.location.hash.includes('access_token=');
        if (hasAuthParams) {
          finalizeVerification();
        }
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [finalizeVerification, returnTo, selectMode]);

  const handleTotpUnlock = async (e: FormEvent) => {
    e.preventDefault();
    if (!totpFactorId) {
      toast.error('No authenticator app factor found on this account.');
      return;
    }

    const cleanCode = totpCode.replace(/\D/g, '');
    if (cleanCode.length !== 6) {
      toast.error('Enter the 6-digit code from your authenticator app.');
      return;
    }

    setLoading(true);
    try {
      const { data: challengeData, error: challengeError } = await supabase.auth.mfa.challenge({
        factorId: totpFactorId,
      });
      if (challengeError) throw challengeError;

      const { error: verifyError } = await supabase.auth.mfa.verify({
        factorId: totpFactorId,
        challengeId: challengeData.id,
        code: cleanCode,
      });
      if (verifyError) throw verifyError;

      await recordAuditLog('Verified 2FA via TOTP authenticator app', 'security');
      finalizeVerification();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Invalid authenticator code.');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmActiveSession = async () => {
    setLoading(true);
    try {
      const {
        data: { session: freshSession },
      } = await supabase.auth.getSession();

      if (freshSession?.user || session?.user || user?.id) {
        finalizeVerification();
        return;
      }

      toast.info('Click the magic link in your email first, or send a fresh link.');
    } catch {
      toast.error('Could not check your session status.');
    } finally {
      setLoading(false);
    }
  };

  const handlePasscodeUnlock = async (e: FormEvent) => {
    e.preventDefault();
    if (!storedPasscode) {
      selectMode(totpFactorId ? 'totp' : 'link');
      return;
    }

    const cleanPin = localPasscode.trim();
    if (cleanPin.length < 4) {
      toast.error('Enter your local device passcode.');
      return;
    }

    setLoading(true);
    try {
      const computedHash = await hashWithSalt(cleanPin, storedPasscode.salt);
      if (computedHash !== storedPasscode.hash) {
        toast.error('Incorrect local device passcode.');
        return;
      }

      if (!session && !user?.id) {
        toast.info('Session expired. Send a magic link to sign back in.');
        selectMode('link');
        void sendMagicLink(true);
        return;
      }

      finalizeVerification();
    } catch {
      toast.error('Could not verify local device passcode.');
    } finally {
      setLoading(false);
    }
  };

  const registerFailedBackupAttempt = () => {
    const nextAttempts = backupAttempts + 1;
    setBackupAttempts(nextAttempts);
    if (nextAttempts >= MAX_BACKUP_ATTEMPTS) {
      setBackupLockoutSec(BACKUP_LOCKOUT_SECONDS);
      toast.error(
        `Too many failed backup code attempts. Try again in ${BACKUP_LOCKOUT_SECONDS}s.`
      );
    } else {
      toast.error(
        `Invalid or already-used backup code (${MAX_BACKUP_ATTEMPTS - nextAttempts} attempt${
          MAX_BACKUP_ATTEMPTS - nextAttempts === 1 ? '' : 's'
        } left).`
      );
    }
  };

  const handleBackupCodeUnlock = async (e: FormEvent) => {
    e.preventDefault();
    if (backupLockoutSec > 0) {
      toast.error(`Backup code entry is locked for ${backupLockoutSec}s.`);
      return;
    }

    const normalized = normalizeBackupCode(backupCode);
    if (normalized.length < 6) {
      toast.error('Enter a valid single-use backup recovery code.');
      return;
    }

    if (!targetUserId) {
      toast.error('Sign in to your account first or use a magic link to verify.');
      return;
    }

    setLoading(true);
    try {
      const { data, error } = await (supabase as any)
        .from('two_factor_backup_codes')
        .select('id, salt, code_hash')
        .eq('user_id', targetUserId)
        .is('used_at', null);

      if (error) {
        throw new Error(error.message || 'Could not look up recovery codes.');
      }

      const candidates = Array.isArray(data) ? (data as BackupCodeRow[]) : [];
      let matchedRow: BackupCodeRow | null = null;

      for (const row of candidates) {
        if (!row.salt || !row.code_hash) continue;
        const digest = await hashWithSalt(normalized, row.salt);
        if (digest === row.code_hash) {
          matchedRow = row;
          break;
        }
      }

      if (!matchedRow) {
        registerFailedBackupAttempt();
        return;
      }

      const usedTimestamp = new Date().toISOString();
      const { data: updatedRows, error: consumeError } = await (supabase as any)
        .from('two_factor_backup_codes')
        .update({ used_at: usedTimestamp })
        .eq('id', matchedRow.id)
        .eq('user_id', targetUserId)
        .is('used_at', null)
        .select('id');

      if (consumeError || !updatedRows || updatedRows.length === 0) {
        registerFailedBackupAttempt();
        return;
      }

      setBackupCode('');
      setBackupAttempts(0);
      setBackupLockoutSec(0);
      await recordAuditLog('Redeemed single-use 2FA backup recovery code', 'security', {
        codeId: matchedRow.id,
      });
      finalizeVerification();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Could not verify backup recovery code.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f6f7f9] p-4 dark:bg-[#0d1117]">
      <div className="w-full max-w-md space-y-5 rounded-3xl border border-gray-200/90 bg-white p-6 text-gray-800 shadow-lg dark:border-gray-800 dark:bg-[#161b22] dark:text-gray-200 dark:shadow-2xl sm:p-7 animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="space-y-1.5 text-center">
          <div
            className={`mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border ${theme.bgSubtle} ${theme.textAccent} ${theme.borderAccent}/30`}
          >
            {authMode === 'totp' ? (
              <QrCode size={22} />
            ) : authMode === 'passcode' ? (
              <KeyRound size={22} />
            ) : authMode === 'link' ? (
              <Mail size={22} />
            ) : (
              <ShieldCheck size={22} />
            )}
          </div>
          <h1 className="text-lg font-bold tracking-tight text-gray-900 dark:text-white">
            Two-Factor Verification
          </h1>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {authMode === 'totp'
              ? 'Enter the 6-digit code from your authenticator app.'
              : authMode === 'passcode'
                ? 'Enter your local device passcode to unlock this session.'
                : authMode === 'backup'
                  ? 'Enter one of your single-use backup recovery codes.'
                  : 'Verify your identity to finish signing in.'}
          </p>
          {targetEmail && (
            <p className="font-mono text-[11px] font-medium text-gray-600 dark:text-gray-300">
              {targetEmail}
            </p>
          )}
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-4 gap-1 rounded-xl border border-gray-200/80 bg-gray-100/80 p-1 text-[11px] font-semibold dark:border-gray-800 dark:bg-[#0d1117]">
          <button
            type="button"
            disabled={!totpFactorId}
            onClick={() => selectMode('totp')}
            className={`rounded-lg py-1.5 transition disabled:cursor-not-allowed disabled:opacity-40 ${
              authMode === 'totp'
                ? 'bg-white text-gray-900 shadow-2xs dark:bg-[#161b22] dark:text-white'
                : 'text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white'
            }`}
          >
            TOTP
          </button>
          <button
            type="button"
            onClick={() => selectMode('link')}
            className={`rounded-lg py-1.5 transition ${
              authMode === 'link'
                ? 'bg-white text-gray-900 shadow-2xs dark:bg-[#161b22] dark:text-white'
                : 'text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white'
            }`}
          >
            Magic Link
          </button>
          <button
            type="button"
            disabled={!storedPasscode}
            onClick={() => selectMode('passcode')}
            className={`rounded-lg py-1.5 transition disabled:cursor-not-allowed disabled:opacity-40 ${
              authMode === 'passcode'
                ? 'bg-white text-gray-900 shadow-2xs dark:bg-[#161b22] dark:text-white'
                : 'text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white'
            }`}
          >
            Passcode
          </button>
          <button
            type="button"
            onClick={() => selectMode('backup')}
            className={`rounded-lg py-1.5 transition ${
              authMode === 'backup'
                ? 'bg-white text-gray-900 shadow-2xs dark:bg-[#161b22] dark:text-white'
                : 'text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white'
            }`}
          >
            Backup
          </button>
        </div>

        {authMode === 'totp' && totpFactorId ? (
          <form onSubmit={(e) => void handleTotpUnlock(e)} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="totp-login-code"
                className="block text-xs font-semibold text-gray-700 dark:text-gray-300"
              >
                6-Digit Authenticator Code
              </label>
              <input
                id="totp-login-code"
                type="text"
                autoFocus
                inputMode="numeric"
                maxLength={6}
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ''))}
                placeholder="000000"
                className="w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-2.5 text-center font-mono text-base font-bold tracking-[0.35em] text-gray-900 outline-none transition focus:border-indigo-500 dark:border-gray-800 dark:bg-[#0d1117] dark:text-white"
              />
            </div>

            <button
              type="submit"
              disabled={loading || totpCode.length !== 6}
              className={`flex w-full items-center justify-center gap-2 rounded-xl py-3 text-xs font-bold text-white shadow-sm transition-all active:scale-95 disabled:opacity-40 ${theme.btnPrimary}`}
            >
              {loading ? <Loader2 size={15} className="animate-spin" /> : <QrCode size={15} />}
              <span>Verify Authenticator Code</span>
            </button>
          </form>
        ) : authMode === 'passcode' && storedPasscode ? (
          <form onSubmit={(e) => void handlePasscodeUnlock(e)} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="local-device-passcode"
                className="block text-xs font-semibold text-gray-700 dark:text-gray-300"
              >
                Local Device Passcode
              </label>
              <input
                id="local-device-passcode"
                type="password"
                autoFocus
                inputMode="numeric"
                value={localPasscode}
                onChange={(e) => setLocalPasscode(e.target.value)}
                placeholder="Enter your device passcode"
                className="w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-2.5 font-mono text-sm tracking-widest text-gray-900 outline-none transition focus:border-indigo-500 dark:border-gray-800 dark:bg-[#0d1117] dark:text-white"
              />
            </div>

            <button
              type="submit"
              disabled={loading || localPasscode.trim().length < 4}
              className={`flex w-full items-center justify-center gap-2 rounded-xl py-3 text-xs font-bold text-white shadow-sm transition-all active:scale-95 disabled:opacity-40 ${theme.btnPrimary}`}
            >
              {loading ? <Loader2 size={15} className="animate-spin" /> : <KeyRound size={15} />}
              <span>Unlock Session</span>
            </button>
          </form>
        ) : authMode === 'backup' ? (
          <form onSubmit={(e) => void handleBackupCodeUnlock(e)} className="space-y-4">
            {backupLockoutSec > 0 && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300">
                <AlertCircle size={15} className="mt-0.5 shrink-0" />
                <p>
                  Too many invalid attempts. Wait <strong>{backupLockoutSec}s</strong> before trying again.
                </p>
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="backup-recovery-code"
                className="block text-xs font-semibold text-gray-700 dark:text-gray-300"
              >
                Single-Use Backup Code
              </label>
              <input
                id="backup-recovery-code"
                type="text"
                autoFocus
                disabled={backupLockoutSec > 0}
                value={backupCode}
                onChange={(e) => setBackupCode(e.target.value.toUpperCase())}
                placeholder="XXXX-XXXX"
                className="w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-2.5 font-mono text-sm uppercase tracking-[0.2em] text-gray-900 outline-none transition focus:border-indigo-500 disabled:opacity-50 dark:border-gray-800 dark:bg-[#0d1117] dark:text-white"
              />
            </div>

            <button
              type="submit"
              disabled={loading || backupLockoutSec > 0 || normalizeBackupCode(backupCode).length < 6}
              className={`flex w-full items-center justify-center gap-2 rounded-xl py-3 text-xs font-bold text-white shadow-sm transition-all active:scale-95 disabled:opacity-40 ${theme.btnPrimary}`}
            >
              {loading ? <Loader2 size={15} className="animate-spin" /> : <ShieldCheck size={15} />}
              <span>
                {backupLockoutSec > 0 ? `Locked (${backupLockoutSec}s)` : 'Verify Backup Code'}
              </span>
            </button>
          </form>
        ) : (
          <div className="space-y-4">
            {linkErrorMessage && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300">
                <AlertCircle size={15} className="mt-0.5 shrink-0" />
                <p>{linkErrorMessage}</p>
              </div>
            )}

            {rateLimited && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
                <AlertCircle size={15} className="mt-0.5 shrink-0" />
                <p>Email rate limit reached. Wait for the cooldown before sending another link.</p>
              </div>
            )}

            <div className="flex items-start gap-2.5 rounded-2xl border border-gray-200/80 bg-gray-50/80 p-3.5 text-xs dark:border-gray-800 dark:bg-[#0d1117]">
              <CheckCircle2
                size={16}
                className={`mt-0.5 shrink-0 ${
                  linkSent ? 'text-emerald-500' : 'text-gray-400 dark:text-gray-500'
                }`}
              />
              <p className="leading-relaxed text-gray-600 dark:text-gray-400">
                {linkSent
                  ? 'Magic link sent. Click the link in your inbox, then continue below.'
                  : 'Click "Send Magic Link" to email a one-click sign-in link to your inbox.'}
              </p>
            </div>

            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-gray-200/80 bg-gray-50/60 px-3.5 py-2.5 transition hover:border-gray-300 dark:border-gray-800 dark:bg-[#0d1117]/70 dark:hover:border-gray-700">
              <span className="flex items-center gap-2 text-xs font-medium text-gray-700 dark:text-gray-300">
                <Laptop size={15} className={theme.textAccent} />
                Trust this browser for 30 days
              </span>
              <input
                type="checkbox"
                checked={rememberDevice}
                onChange={(e) => setRememberDevice(e.target.checked)}
                className="h-4 w-4 cursor-pointer rounded border-gray-300 text-indigo-600 focus:ring-0 dark:border-gray-700 dark:bg-gray-900"
              />
            </label>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={sendingLink || cooldown > 0 || !targetEmail}
                onClick={() => void sendMagicLink(false)}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-gray-200 bg-white py-2.5 text-xs font-semibold text-gray-800 transition hover:bg-gray-50 disabled:opacity-45 dark:border-gray-700 dark:bg-[#0d1117] dark:text-gray-200 dark:hover:bg-gray-800"
              >
                <RefreshCw size={13} className={sendingLink ? 'animate-spin' : ''} />
                <span>{cooldown > 0 ? `Resend (${cooldown}s)` : 'Send Magic Link'}</span>
              </button>

              <button
                type="button"
                disabled={loading}
                onClick={() => void handleConfirmActiveSession()}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold text-white shadow-sm transition active:scale-95 disabled:opacity-45 ${theme.btnPrimary}`}
              >
                {loading && <Loader2 size={13} className="animate-spin" />}
                <span>Continue</span>
              </button>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="border-t border-gray-100 pt-3 text-xs text-gray-500 dark:border-gray-800 dark:text-gray-400">
          <button
            type="button"
            onClick={() => navigate('/login')}
            className="inline-flex items-center gap-1 transition hover:text-gray-900 dark:hover:text-white"
          >
            <ArrowLeft size={13} />
            <span>Back to Login</span>
          </button>
        </div>
      </div>
    </div>
  );
}