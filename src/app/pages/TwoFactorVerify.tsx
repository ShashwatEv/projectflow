import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Laptop,
  Loader2,
  Mail,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../../context/AuthContext';
import { useAccentTheme } from '../../lib/useAccentTheme';
import { getSafeReturnPath } from '../../lib/authRedirect';

interface StoredPasscodeRecord {
  salt: string;
  hash: string;
}

const PASSCODE_STORAGE_PREFIX = 'pf_device_passcode_';
const BACKUP_CODES_STORAGE_PREFIX = 'pf_2fa_backup_hashes_';
const TRUSTED_DEVICE_STORAGE_KEY = 'pf_trusted_device';
const LINK_COOLDOWN_SECONDS = 60;

async function sha256Hex(raw: string): Promise<string> {
  const bytes = new TextEncoder().encode(raw);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

function readStoredPasscode(userId?: string): StoredPasscodeRecord | null {
  if (!userId || typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(`${PASSCODE_STORAGE_PREFIX}${userId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredPasscodeRecord>;
    if (typeof parsed.salt === 'string' && typeof parsed.hash === 'string') {
      return { salt: parsed.salt, hash: parsed.hash };
    }
  } catch {
    // Ignore malformed local storage entry
  }
  return null;
}

function getRedirectUrl(returnTo: string): string {
  if (typeof window === 'undefined') return '/2fa';
  const isDesktop = window.projectFlowDesktop?.isDesktop ?? false;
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

  const [authMode, setAuthMode] = useState<'link' | 'passcode' | 'backup'>(() =>
    readStoredPasscode(state?.userId || user?.id) ? 'passcode' : 'link'
  );
  const [linkSent, setLinkSent] = useState(Boolean(state?.otpDispatched));
  const [localPasscode, setLocalPasscode] = useState('');
  const [backupCode, setBackupCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [sendingLink, setSendingLink] = useState(false);
  const [cooldown, setCooldown] = useState(state?.otpDispatched ? LINK_COOLDOWN_SECONDS : 0);
  const [rateLimited, setRateLimited] = useState(false);
  const [rememberDevice, setRememberDevice] = useState(true);

  useEffect(() => {
    setAuthMode(storedPasscode ? 'passcode' : 'link');
  }, [storedPasscode]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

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
            toast.warning('Email rate limit reached. Please wait before requesting another link.');
          } else {
            toast.error(error.message || 'Could not send verification link.');
          }
          return;
        }

        setRateLimited(false);
        setLinkSent(true);
        setCooldown(LINK_COOLDOWN_SECONDS);
        toast.success(`Magic sign-in link sent to ${targetEmail}`);
      } catch {
        toast.error('Network error while requesting magic link.');
      } finally {
        setSendingLink(false);
      }
    },
    [cooldown, returnTo, targetEmail]
  );

  // Handle incoming PKCE code or implicit hash tokens when returning from the magic link
  useEffect(() => {
    let active = true;

    const completeLinkFromUrl = async () => {
      if (typeof window === 'undefined') return;
      const currentUrl = new URL(window.location.href);
      const authCode = currentUrl.searchParams.get('code');
      const hashParams = new URLSearchParams(currentUrl.hash.replace(/^#/, ''));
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

        // Clean auth query/hash params from URL before navigating
        const cleanUrl = `${window.location.pathname}${
          returnTo !== '/dashboard' ? `?returnTo=${encodeURIComponent(returnTo)}` : ''
        }`;
        window.history.replaceState({}, document.title, cleanUrl);
        finalizeVerification();
      } catch (err: unknown) {
        if (!active) return;
        toast.error(
          err instanceof Error ? err.message : 'Magic link could not be verified. Request a new one.'
        );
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
  }, [finalizeVerification, returnTo]);

  useEffect(() => {
    if (authMode === 'link' && targetEmail && !state?.otpDispatched && !linkSent) {
      void sendMagicLink(true);
    }
  }, [authMode, linkSent, sendMagicLink, state?.otpDispatched, targetEmail]);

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
      setAuthMode('link');
      return;
    }

    const cleanPin = localPasscode.trim();
    if (cleanPin.length < 4) {
      toast.error('Enter your local device passcode.');
      return;
    }

    setLoading(true);
    try {
      const computedHash = await sha256Hex(`${storedPasscode.salt}:${cleanPin}`);
      if (computedHash !== storedPasscode.hash) {
        toast.error('Incorrect local device passcode.');
        return;
      }

      if (!session && !user?.id) {
        toast.info('Session expired. Send a magic link to sign back in.');
        setAuthMode('link');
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

  const handleBackupCodeUnlock = async (e: FormEvent) => {
    e.preventDefault();
    if (!targetUserId || typeof window === 'undefined') {
      toast.error('Account context missing for backup code verification.');
      return;
    }

    const normalized = backupCode.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (normalized.length < 6) {
      toast.error('Enter a valid single-use backup recovery code.');
      return;
    }

    setLoading(true);
    try {
      const raw = localStorage.getItem(`${BACKUP_CODES_STORAGE_PREFIX}${targetUserId}`);
      const storedHashes: string[] = raw ? (JSON.parse(raw) as string[]) : [];
      const candidateHash = await sha256Hex(normalized);
      const matchIndex = storedHashes.indexOf(candidateHash);

      if (matchIndex === -1) {
        toast.error('Invalid or already-used backup recovery code.');
        return;
      }

      const remainingHashes = storedHashes.filter((_, idx) => idx !== matchIndex);
      localStorage.setItem(
        `${BACKUP_CODES_STORAGE_PREFIX}${targetUserId}`,
        JSON.stringify(remainingHashes)
      );
      setBackupCode('');
      finalizeVerification();
    } catch {
      toast.error('Could not verify backup recovery code.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#0b0e14] p-4">
      <div className="w-full max-w-md space-y-6 rounded-3xl border border-gray-800 bg-[#121721] p-6 text-gray-200 shadow-2xl sm:p-8 animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="space-y-2 text-center">
          <div
            className={`mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border shadow-inner ${theme.bgSubtle} ${theme.textAccent} ${theme.borderAccent}/25`}
          >
            {authMode === 'passcode' ? (
              <KeyRound size={26} />
            ) : authMode === 'link' ? (
              <Mail size={26} />
            ) : (
              <ShieldCheck size={28} />
            )}
          </div>
          <h1 className="text-xl font-bold tracking-tight text-white">
            {authMode === 'passcode'
              ? 'Device Passcode Unlock'
              : authMode === 'backup'
                ? 'Backup Recovery Code'
                : 'Magic Link Verification'}
          </h1>
          <p className="text-xs text-gray-400">
            {authMode === 'passcode'
              ? 'Enter your local device passcode to unlock this session quickly.'
              : authMode === 'backup'
                ? 'Enter one of your single-use recovery codes to verify this sign-in.'
                : 'Open the magic sign-in link sent to your email to complete two-factor verification:'}
          </p>
          {targetEmail && (
            <div className="inline-block rounded-lg border border-gray-800 bg-[#0b0e14] px-3 py-1 font-mono text-xs font-semibold text-indigo-300">
              {targetEmail}
            </div>
          )}
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-3 gap-1 rounded-2xl border border-gray-800 bg-[#0b0e14] p-1 text-[11px] font-semibold">
          <button
            type="button"
            onClick={() => setAuthMode('link')}
            className={`rounded-xl py-2 transition ${
              authMode === 'link'
                ? 'bg-gray-800 text-white shadow-2xs'
                : 'text-gray-400 hover:text-white'
            }`}
          >
            Magic Link
          </button>
          <button
            type="button"
            disabled={!storedPasscode}
            onClick={() => setAuthMode('passcode')}
            className={`rounded-xl py-2 transition disabled:cursor-not-allowed disabled:opacity-40 ${
              authMode === 'passcode'
                ? 'bg-gray-800 text-white shadow-2xs'
                : 'text-gray-400 hover:text-white'
            }`}
          >
            Passcode
          </button>
          <button
            type="button"
            onClick={() => setAuthMode('backup')}
            className={`rounded-xl py-2 transition ${
              authMode === 'backup'
                ? 'bg-gray-800 text-white shadow-2xs'
                : 'text-gray-400 hover:text-white'
            }`}
          >
            Backup Code
          </button>
        </div>

        {authMode === 'passcode' && storedPasscode ? (
          <form onSubmit={(e) => void handlePasscodeUnlock(e)} className="space-y-5">
            <div className="space-y-1.5">
              <label
                htmlFor="local-device-passcode"
                className="block text-xs font-semibold text-gray-400"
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
                className="w-full rounded-xl border border-gray-800 bg-[#0b0e14] px-4 py-3 font-mono text-sm tracking-widest text-white outline-none transition focus:border-indigo-500"
              />
            </div>

            <button
              type="submit"
              disabled={loading || localPasscode.trim().length < 4}
              className={`flex w-full items-center justify-center gap-2 rounded-xl py-3.5 text-xs font-bold text-white shadow-lg transition-all active:scale-95 disabled:opacity-40 ${theme.btnPrimary}`}
            >
              {loading ? <Loader2 size={16} className="animate-spin" /> : <KeyRound size={16} />}
              <span>Unlock Session</span>
            </button>
          </form>
        ) : authMode === 'backup' ? (
          <form onSubmit={(e) => void handleBackupCodeUnlock(e)} className="space-y-5">
            <div className="space-y-1.5">
              <label
                htmlFor="backup-recovery-code"
                className="block text-xs font-semibold text-gray-400"
              >
                Single-Use Backup Code
              </label>
              <input
                id="backup-recovery-code"
                type="text"
                autoFocus
                value={backupCode}
                onChange={(e) => setBackupCode(e.target.value.toUpperCase())}
                placeholder="XXXX-XXXX"
                className="w-full rounded-xl border border-gray-800 bg-[#0b0e14] px-4 py-3 font-mono text-sm uppercase tracking-[0.2em] text-white outline-none transition focus:border-indigo-500"
              />
            </div>

            <button
              type="submit"
              disabled={loading || backupCode.trim().length < 6}
              className={`flex w-full items-center justify-center gap-2 rounded-xl py-3.5 text-xs font-bold text-white shadow-lg transition-all active:scale-95 disabled:opacity-40 ${theme.btnPrimary}`}
            >
              {loading ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />}
              <span>Verify Backup Code</span>
            </button>
          </form>
        ) : (
          <div className="space-y-5">
            {rateLimited && (
              <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/20 bg-amber-500/10 p-3 text-xs text-amber-300">
                <AlertCircle size={16} className="mt-0.5 shrink-0" />
                <div>
                  <p className="font-semibold">Email Rate Limit Reached</p>
                  <p className="mt-0.5 text-[11px] opacity-85">
                    Please wait for the cooldown timer before requesting another magic link.
                  </p>
                </div>
              </div>
            )}

            <div className="space-y-3 rounded-2xl border border-gray-800 bg-[#0b0e14]/80 p-4 text-xs">
              <div className="flex items-start gap-2.5">
                <CheckCircle2
                  size={16}
                  className={`mt-0.5 shrink-0 ${linkSent ? 'text-emerald-400' : 'text-gray-500'}`}
                />
                <div className="space-y-1">
                  <p className="font-semibold text-white">
                    {linkSent ? 'Magic link dispatched to your inbox' : 'Ready to send magic link'}
                  </p>
                  <p className="text-[11px] leading-relaxed text-gray-400">
                    Click the sign-in link in your email to return here automatically, or confirm below if you already opened it in another tab.
                  </p>
                </div>
              </div>
            </div>

            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-gray-800 bg-[#0b0e14]/60 p-3 transition-colors hover:border-gray-700">
              <div className="flex items-center gap-2.5">
                <Laptop size={16} className={theme.textAccent} />
                <div>
                  <p className="text-xs font-medium text-white">Trust this device</p>
                  <p className="text-[11px] text-gray-500">
                    Remember this browser for 30 days
                  </p>
                </div>
              </div>
              <input
                type="checkbox"
                checked={rememberDevice}
                onChange={(e) => setRememberDevice(e.target.checked)}
                className="h-4 w-4 cursor-pointer rounded border-gray-700 bg-gray-900 text-indigo-600 focus:ring-0"
              />
            </label>

            <button
              type="button"
              disabled={loading}
              onClick={() => void handleConfirmActiveSession()}
              className={`flex w-full items-center justify-center gap-2 rounded-xl py-3.5 text-xs font-bold text-white shadow-lg transition-all active:scale-95 disabled:opacity-40 ${theme.btnPrimary}`}
            >
              {loading ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <ExternalLink size={15} />
              )}
              <span>Continue After Clicking Link</span>
            </button>
          </div>
        )}

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-gray-800/80 pt-3 text-xs text-gray-400">
          <button
            type="button"
            onClick={() => navigate('/login')}
            className="flex items-center gap-1 transition-colors hover:text-white"
          >
            <ArrowLeft size={13} />
            <span>Back to Login</span>
          </button>

          {authMode === 'link' && (
            <button
              type="button"
              disabled={sendingLink || cooldown > 0 || !targetEmail}
              onClick={() => void sendMagicLink(false)}
              className={`flex items-center gap-1.5 font-medium transition-colors disabled:opacity-40 ${theme.textAccent} hover:underline`}
            >
              <RefreshCw size={12} className={sendingLink ? 'animate-spin' : ''} />
              <span>{cooldown > 0 ? `Resend in ${cooldown}s` : 'Send Magic Link'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}