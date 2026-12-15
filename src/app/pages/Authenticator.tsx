import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  KeyRound,
  Loader2,
  Lock,
  Monitor,
  QrCode,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../../context/AuthContext';
import { useAccentTheme } from '../../lib/useAccentTheme';
import { MobileQrScanner } from '../components/auth/QrAuthWidgets';

function parseScannedPayload(raw: string): { token: string; code: string } {
  const trimmed = raw.trim();
  try {
    const url = new URL(trimmed);
    const token = url.searchParams.get('token') || '';
    const code = url.searchParams.get('code') || '';
    if (token) return { token, code };
  } catch {
    // Not a full URL; check query-string style or raw token
    const tokenMatch = /(?:^|[?&])token=([^&\s]+)/i.exec(trimmed);
    const codeMatch = /(?:^|[?&])code=([^&\s]+)/i.exec(trimmed);
    if (tokenMatch?.[1]) {
      return {
        token: decodeURIComponent(tokenMatch[1]),
        code: codeMatch?.[1] ? decodeURIComponent(codeMatch[1]) : '',
      };
    }
  }
  return { token: trimmed, code: '' };
}

export default function Authenticator() {
  const { user, session } = useAuth();
  const theme = useAccentTheme();
  const [searchParams] = useSearchParams();

  const [sessionToken, setSessionToken] = useState(() => searchParams.get('token') || '');
  const [challengeCode, setChallengeCode] = useState(() =>
    (searchParams.get('code') || '').toUpperCase()
  );
  const [showManualEntry, setShowManualEntry] = useState(() => !searchParams.get('token'));
  const [approving, setApproving] = useState(false);
  const [approvedSuccess, setApprovedSuccess] = useState(false);

  useEffect(() => {
    const urlToken = searchParams.get('token');
    const urlCode = searchParams.get('code');
    if (urlToken) {
      setSessionToken(urlToken);
      setShowManualEntry(false);
    }
    if (urlCode) {
      setChallengeCode(urlCode.toUpperCase());
    }
  }, [searchParams]);

  const handleDetectedQr = useCallback((rawValue: string) => {
    const parsed = parseScannedPayload(rawValue);
    if (!parsed.token) {
      toast.error('Could not read a valid session token from that QR code.');
      return;
    }
    setSessionToken(parsed.token);
    if (parsed.code) {
      setChallengeCode(parsed.code.toUpperCase());
    }
    setShowManualEntry(false);
    setApprovedSuccess(false);
    toast.success('Desktop QR detected! Tap Approve Desktop Login.');
  }, []);

  const handleApprove = async (e: FormEvent) => {
    e.preventDefault();

    const {
      data: { session: activeSession },
    } = await supabase.auth.getSession();

    const currentSession = activeSession ?? session;
    if (!currentSession?.access_token || !user?.id) {
      toast.error('Sign in to your account on this device first to approve desktop login.');
      return;
    }

    const cleanToken = sessionToken.trim();
    const cleanCode = challengeCode.trim().toUpperCase();

    if (!cleanToken) {
      toast.error('Scan the desktop QR code or enter a session token.');
      return;
    }

    setApproving(true);
    setApprovedSuccess(false);

    try {
      // Primary flow: Edge Function mints a one-time sign-in handoff & approves the QR row
      const { data: fnData, error: fnError } = await supabase.functions.invoke(
        'qr-login-handoff',
        {
          body: {
            sessionToken: cleanToken,
            challengeCode: cleanCode || undefined,
            redirectTo: `${window.location.origin}/dashboard`,
          },
        }
      );

      if (!fnError && fnData?.ok) {
        setApprovedSuccess(true);
        toast.success('Desktop login approved! Your desktop browser is signing in.');
        return;
      }

      // If Edge Function returned a domain validation error (expired/invalid code), surface it
      if (fnData && typeof fnData === 'object' && 'error' in fnData && fnData.error) {
        throw new Error(String(fnData.error));
      }

      // Fallback when Edge Function is not deployed yet: mark session approved via RPC
      const { data: rpcData, error: rpcError } = await supabase.rpc(
        'approve_qr_login_session',
        {
          p_session_token: cleanToken,
          p_challenge_code: cleanCode || null,
          p_auth_handoff: null,
        }
      );

      if (rpcError) throw rpcError;
      const updated = Array.isArray(rpcData) ? rpcData[0] : rpcData;
      if (!updated) {
        throw new Error('QR code is invalid, already used, or expired.');
      }

      setApprovedSuccess(true);
      toast.info(
        'QR approved! Deploy the qr-login-handoff Edge Function to open the desktop session automatically.'
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not approve desktop login.');
    } finally {
      setApproving(false);
    }
  };

  const handleReset = () => {
    setSessionToken('');
    setChallengeCode('');
    setApprovedSuccess(false);
    setShowManualEntry(true);
  };

  const accountEmail = user?.email || session?.user?.email || 'Signed-in member';
  const accountName =
    user?.name || (accountEmail.includes('@') ? accountEmail.split('@')[0] : 'Workspace User');
  const hasScannedToken = Boolean(sessionToken.trim());

  return (
    <div className="mx-auto max-w-lg space-y-5 p-4 pb-24 text-gray-900 dark:text-gray-100 sm:p-6 lg:hidden animate-in fade-in duration-300">
      {/* Header */}
      <header className="space-y-1.5">
        <div
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${theme.bgSubtle} ${theme.textAccent} ${theme.borderAccent}/30`}
        >
          <ShieldCheck size={14} />
          <span>Authenticator</span>
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-gray-900 dark:text-white">
          Desktop Sign-In Approval
        </h1>
        <p className="text-xs leading-relaxed text-gray-500 dark:text-gray-400">
          Point your camera at the QR code on your desktop login screen to authorize instant access.
        </p>
      </header>

      {/* Active Mobile Identity Pill */}
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-gray-200/90 bg-white/95 px-4 py-3 shadow-2xs dark:border-gray-800 dark:bg-[#161b22]">
        <div className="flex min-w-0 items-center gap-3">
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${theme.bgSubtle} ${theme.textAccent} ${theme.borderAccent}/30`}
          >
            <UserCheck size={17} />
          </div>
          <div className="min-w-0">
            <p className="truncate text-xs font-bold text-gray-900 dark:text-white">
              {accountName}
            </p>
            <p className="truncate text-[11px] text-gray-500 dark:text-gray-400">
              {accountEmail}
            </p>
          </div>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
          <Lock size={10} />
          <span>Ready</span>
        </span>
      </div>

      {/* Main Scanner & Approval Card */}
      <div className="overflow-hidden rounded-3xl border border-gray-200/90 bg-white shadow-sm dark:border-gray-800 dark:bg-[#161b22]">
        <div className={`h-1.5 w-full ${theme.progressBar}`} />

        <div className="space-y-5 p-5">
          {/* Live Camera Scanner */}
          <MobileQrScanner onDetected={handleDetectedQr} />

          {/* Detected Desktop Challenge Card */}
          {hasScannedToken && !approvedSuccess && (
            <div
              className={`space-y-3 rounded-2xl border p-4 animate-in fade-in duration-200 ${theme.bgSubtle} ${theme.borderAccent}/30`}
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-900 dark:text-white">
                  <Monitor size={14} className={theme.textAccent} />
                  <span>Desktop Login Request</span>
                </span>
                <button
                  type="button"
                  onClick={handleReset}
                  className="text-[11px] font-semibold text-gray-500 underline hover:text-gray-800 dark:text-gray-400 dark:hover:text-white"
                >
                  Clear
                </button>
              </div>

              {challengeCode && (
                <div className="flex items-center justify-between rounded-xl border border-gray-200/80 bg-white/90 px-3.5 py-2.5 dark:border-gray-800 dark:bg-[#0d1117]">
                  <span className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                    Match Desktop Code
                  </span>
                  <span className="font-mono text-sm font-black tracking-[0.2em] text-gray-900 dark:text-white">
                    {challengeCode}
                  </span>
                </div>
              )}

              <p className="font-mono text-[10px] text-gray-500 dark:text-gray-400">
                Token: {sessionToken.slice(0, 8)}••••{sessionToken.slice(-4)}
              </p>
            </div>
          )}

          {/* Approval Form */}
          <form onSubmit={(e) => void handleApprove(e)} className="space-y-4">
            {/* Collapsible Manual Token / Code Entry */}
            <div className="border-t border-gray-100 pt-3 dark:border-gray-800">
              <button
                type="button"
                onClick={() => setShowManualEntry((prev) => !prev)}
                className="flex w-full items-center justify-between py-1 text-left text-xs font-semibold text-gray-600 transition hover:text-gray-900 dark:text-gray-400 dark:hover:text-white"
              >
                <span className="inline-flex items-center gap-1.5">
                  <QrCode size={13} />
                  <span>Manual token &amp; verification code</span>
                </span>
                {showManualEntry ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
              </button>

              {showManualEntry && (
                <div className="mt-3 space-y-3 animate-in fade-in duration-150">
                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-gray-600 dark:text-gray-400">
                      Session Token or Scanned URL
                    </span>
                    <input
                      type="text"
                      value={sessionToken}
                      onChange={(e) => {
                        const parsed = parseScannedPayload(e.target.value);
                        setSessionToken(parsed.token);
                        if (parsed.code) setChallengeCode(parsed.code.toUpperCase());
                      }}
                      placeholder="Paste token or /authenticator?token=..."
                      className={`h-10 w-full rounded-xl border border-gray-200 bg-gray-50 px-3 font-mono text-xs text-gray-900 outline-none focus-visible:ring-2 dark:border-gray-700 dark:bg-[#0d1117] dark:text-white ${theme.ringAccent}`}
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-gray-600 dark:text-gray-400">
                      6-Character Verification Code
                    </span>
                    <input
                      type="text"
                      maxLength={8}
                      value={challengeCode}
                      onChange={(e) => setChallengeCode(e.target.value.toUpperCase())}
                      placeholder="e.g. PCJLVP"
                      className={`h-10 w-full rounded-xl border border-gray-200 bg-gray-50 px-3 font-mono text-xs font-bold tracking-[0.2em] text-gray-900 outline-none focus-visible:ring-2 dark:border-gray-700 dark:bg-[#0d1117] dark:text-white ${theme.ringAccent}`}
                    />
                  </label>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={approving || !hasScannedToken}
              className={`inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl px-4 text-xs font-bold text-white shadow-md transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 ${theme.btnPrimary}`}
            >
              {approving ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  <span>Authorizing Desktop...</span>
                </>
              ) : (
                <>
                  <KeyRound size={16} />
                  <span>Approve Desktop Login</span>
                </>
              )}
            </button>
          </form>

          {/* Approved Confirmation Banner */}
          {approvedSuccess && (
            <div className="space-y-2.5 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-emerald-700 dark:text-emerald-300 animate-in fade-in duration-200">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-emerald-500" />
                <div className="space-y-0.5">
                  <p className="text-xs font-bold">Desktop Session Authorized</p>
                  <p className="text-[11px] leading-relaxed opacity-90">
                    Your desktop browser has been unlocked as <span className="font-semibold">{accountEmail}</span>.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1 rounded-xl border border-emerald-500/30 bg-white/80 px-3 py-1.5 text-[11px] font-bold text-emerald-700 transition hover:bg-white dark:bg-[#0d1117] dark:text-emerald-300"
              >
                <Sparkles size={12} />
                <span>Scan Another Device</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}