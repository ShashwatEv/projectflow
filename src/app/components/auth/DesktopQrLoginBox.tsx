import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { supabase } from '../../../lib/supabaseClient';
import { useAccentTheme } from '../../../lib/useAccentTheme';
import { useTheme } from '../../../context/ThemeContext';
import { QrCodeCanvas } from './QrAuthWidgets';

interface QrSessionRow {
  id: string;
  session_token: string;
  challenge_code: string;
  status: 'pending' | 'approved' | 'consumed' | 'expired';
  approved_by: string | null;
  expires_at: string;
}

interface DesktopQrLoginBoxProps {
  onApproved?: (session: QrSessionRow) => void;
  className?: string;
}

const SESSION_TTL_SECONDS = 180;

function generateToken(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function generateChallengeCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]!).join('');
}

export function DesktopQrLoginBox({
  onApproved,
  className = '',
}: DesktopQrLoginBoxProps) {
  const theme = useAccentTheme();
  const { themeMode } = useTheme();
  const isGlassTheme = themeMode === 'aqua-dark' || themeMode === 'sky-light';
  const [sessionRow, setSessionRow] = useState<QrSessionRow | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(SESSION_TTL_SECONDS);
  const [codeCopied, setCodeCopied] = useState(false);

  const createChallenge = useCallback(async () => {
    setCreating(true);
    setError(null);
    setCodeCopied(false);
    try {
      const token = generateToken();
      const challengeCode = generateChallengeCode();
      const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000).toISOString();

      const { data, error: insertError } = await supabase
        .from('qr_login_sessions')
        .insert({
          session_token: token,
          challenge_code: challengeCode,
          status: 'pending',
          expires_at: expiresAt,
        })
        .select('id, session_token, challenge_code, status, approved_by, expires_at')
        .single();

      if (insertError) throw insertError;
      setSessionRow(data as QrSessionRow);
      setSecondsLeft(SESSION_TTL_SECONDS);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate QR login code.');
    } finally {
      setCreating(false);
    }
  }, []);

  useEffect(() => {
    void createChallenge();
  }, [createChallenge]);

  // Countdown timer for QR validity
  useEffect(() => {
    if (!sessionRow || sessionRow.status !== 'pending') return;

    const updateRemaining = () => {
      const remaining = Math.max(
        0,
        Math.ceil((new Date(sessionRow.expires_at).getTime() - Date.now()) / 1000)
      );
      setSecondsLeft(remaining);
    };

    updateRemaining();
    const interval = window.setInterval(updateRemaining, 1000);
    return () => window.clearInterval(interval);
  }, [sessionRow]);

  // Real-time listener for mobile Authenticator approval
  useEffect(() => {
    if (!sessionRow?.session_token) return;

    const channel = supabase
      .channel(`qr_login_${sessionRow.session_token}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'qr_login_sessions',
          filter: `session_token=eq.${sessionRow.session_token}`,
        },
        (payload: { new?: Record<string, unknown> }) => {
          const next = payload.new as unknown as QrSessionRow | undefined;
          if (!next) return;
          setSessionRow(next);
          if (next.status === 'approved') {
            onApproved?.(next);
          }
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [onApproved, sessionRow?.session_token]);

  const isExpired = sessionRow?.status === 'pending' && secondsLeft === 0;
  const formattedTimer = `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, '0')}`;
  const progressPercent = Math.min(100, Math.max(0, Math.round((secondsLeft / SESSION_TTL_SECONDS) * 100)));

  const qrPayload = sessionRow
    ? `${window.location.origin}/authenticator?token=${encodeURIComponent(
        sessionRow.session_token
      )}&code=${encodeURIComponent(sessionRow.challenge_code)}`
    : '';

  const handleCopyCode = () => {
    if (!sessionRow?.challenge_code) return;
    void navigator.clipboard.writeText(sessionRow.challenge_code);
    setCodeCopied(true);
    window.setTimeout(() => setCodeCopied(false), 1600);
  };

  return (
    <div
      data-aqua-surface={isGlassTheme ? 'auth-qr-panel' : undefined}
      className={`auth-qr-panel hidden md:flex flex-col items-center justify-between rounded-3xl border border-gray-200 bg-gray-50/80 p-6 text-center dark:border-gray-800 dark:bg-[#0d1117]/80 ${className}`}
    >
      {/* Top Header */}
      <div className="space-y-1.5 pt-1">
        <div
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold ${theme.bgSubtle} ${theme.textAccent} ${theme.borderAccent}/30`}
        >
          <ShieldCheck size={13} />
          <span>Desktop QR Sign-In</span>
        </div>
        <h2 className="text-lg font-extrabold tracking-tight text-gray-900 dark:text-white">
          Scan with Authenticator
        </h2>
        <p className="mx-auto max-w-[260px] text-xs leading-relaxed text-gray-500 dark:text-gray-400">
          Open <span className="font-semibold text-gray-700 dark:text-gray-200">Authenticator</span> on your mobile bottom bar and point your camera here.
        </p>
      </div>

      {/* Framed QR Viewport */}
      <div className="my-5 flex min-h-[224px] w-full items-center justify-center">
        {creating || !sessionRow ? (
          <div className="flex flex-col items-center gap-2.5 text-gray-400">
            <Loader2 size={28} className={`animate-spin ${theme.textAccent}`} />
            <span className="text-[11px] font-medium">Generating secure session...</span>
          </div>
        ) : error ? (
          <div className="space-y-3 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-5 text-center">
            <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{error}</p>
            <button
              type="button"
              onClick={() => void createChallenge()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-rose-700"
            >
              <RefreshCw size={12} />
              <span>Try Again</span>
            </button>
          </div>
        ) : sessionRow.status === 'approved' ? (
          <div className="flex w-full flex-col items-center gap-2.5 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-6 py-9 text-emerald-600 dark:text-emerald-400">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/20">
              <CheckCircle2 size={28} />
            </div>
            <p className="text-sm font-bold">Approved on Mobile!</p>
            <p className="text-xs opacity-85">Completing your desktop sign-in...</p>
          </div>
        ) : (
          <div className="relative p-3">
            {/* Corner Viewfinder Brackets */}
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute left-0 top-0 h-5 w-5 rounded-tl-xl border-l-2 border-t-2 ${theme.borderAccent}`}
            />
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute right-0 top-0 h-5 w-5 rounded-tr-xl border-r-2 border-t-2 ${theme.borderAccent}`}
            />
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute bottom-0 left-0 h-5 w-5 rounded-bl-xl border-b-2 border-l-2 ${theme.borderAccent}`}
            />
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute bottom-0 right-0 h-5 w-5 rounded-br-xl border-b-2 border-r-2 ${theme.borderAccent}`}
            />

            <div className={`transition-opacity duration-200 ${isExpired ? 'opacity-25 blur-[2px]' : ''}`}>
              <QrCodeCanvas value={qrPayload} size={184} />
            </div>

            {isExpired && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-2xl bg-white/85 p-4 backdrop-blur-xs dark:bg-[#0d1117]/85">
                <p className="text-xs font-bold text-gray-900 dark:text-white">QR Code Expired</p>
                <button
                  type="button"
                  onClick={() => void createChallenge()}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white shadow-sm transition active:scale-95 ${theme.btnPrimary}`}
                >
                  <RefreshCw size={13} />
                  <span>Generate New QR</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Verification Code & Live Status */}
      {sessionRow && sessionRow.status === 'pending' && (
        <div className="w-full space-y-3">
          <div className="flex items-center justify-between rounded-2xl border border-gray-200/90 bg-gray-50/90 px-4 py-2.5 dark:border-gray-800 dark:bg-[#0d1117]">
            <div className="text-left">
              <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                Verification Code
              </p>
              <p className="mt-0.5 font-mono text-base font-black tracking-[0.22em] text-gray-900 dark:text-white">
                {sessionRow.challenge_code}
              </p>
            </div>

            <button
              type="button"
              onClick={handleCopyCode}
              title="Copy verification code"
              aria-label="Copy verification code"
              className="inline-flex items-center gap-1 rounded-xl border border-gray-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-gray-700 shadow-2xs transition hover:bg-gray-100 dark:border-gray-700 dark:bg-[#161b22] dark:text-gray-200 dark:hover:bg-gray-800"
            >
              {codeCopied ? (
                <>
                  <Check size={12} className="text-emerald-500" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy size={12} />
                  <span>Copy</span>
                </>
              )}
            </button>
          </div>

          {/* Expiration Progress Bar */}
          <div className="h-1 w-full overflow-hidden rounded-full bg-gray-200/80 dark:bg-gray-800">
            <div
              className={`h-full transition-all duration-1000 ease-linear ${theme.progressBar}`}
              style={{ width: `${progressPercent}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-[11px] text-gray-500 dark:text-gray-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
              </span>
              <Smartphone size={12} />
              <span>Listening for approval</span>
            </span>

            <div className="flex items-center gap-2.5">
              <span className="inline-flex items-center gap-1 font-mono tabular-nums text-gray-500 dark:text-gray-400">
                <Clock size={11} />
                {formattedTimer}
              </span>
              <button
                type="button"
                onClick={() => void createChallenge()}
                className={`inline-flex items-center gap-1 font-bold hover:underline ${theme.textAccent}`}
              >
                <RefreshCw size={11} />
                <span>Refresh</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}