import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CheckCircle2, KeyRound, Loader2, ShieldCheck } from 'lucide-react';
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
    // not a URL; treat as raw token
  }
  return { token: trimmed, code: '' };
}

export default function Authenticator() {
  const { user } = useAuth();
  const theme = useAccentTheme();
  const [searchParams] = useSearchParams();

  const [sessionToken, setSessionToken] = useState(() => searchParams.get('token') || '');
  const [challengeCode, setChallengeCode] = useState(() =>
    (searchParams.get('code') || '').toUpperCase()
  );
  const [approving, setApproving] = useState(false);
  const [approvedSuccess, setApprovedSuccess] = useState(false);

  useEffect(() => {
    const urlToken = searchParams.get('token');
    const urlCode = searchParams.get('code');
    if (urlToken) setSessionToken(urlToken);
    if (urlCode) setChallengeCode(urlCode.toUpperCase());
  }, [searchParams]);

  const handleDetectedQr = useCallback((rawValue: string) => {
    const parsed = parseScannedPayload(rawValue);
    setSessionToken(parsed.token);
    if (parsed.code) {
      setChallengeCode(parsed.code.toUpperCase());
    }
    toast.success('QR code scanned! Review and tap Approve Login.');
  }, []);

  const handleApprove = async (e: FormEvent) => {
    e.preventDefault();
    if (!user?.id) {
      toast.error('Sign in to your account on this device first to approve desktop login.');
      return;
    }
    if (!sessionToken.trim()) {
      toast.error('Scan a QR code or enter a session token.');
      return;
    }

    setApproving(true);
    setApprovedSuccess(false);
    try {
      const { data, error } = await supabase.rpc('approve_qr_login_session', {
        p_session_token: sessionToken.trim(),
        p_challenge_code: challengeCode.trim() || null,
        p_auth_handoff: null,
      });

      if (error) throw error;
      const updated = Array.isArray(data) ? data[0] : data;
      if (!updated) {
        throw new Error('QR code is invalid, already used, or expired.');
      }

      setApprovedSuccess(true);
      toast.success('Desktop sign-in approved!');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not approve login.');
    } finally {
      setApproving(false);
    }
  };

  return (
    <div className="mx-auto max-w-lg space-y-6 p-5 text-gray-900 dark:text-gray-100 md:hidden">
      <header className="space-y-1">
        <div
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${theme.bgSubtle} ${theme.textAccent} ${theme.borderAccent}/30`}
        >
          <ShieldCheck size={14} />
          <span>Authenticator</span>
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-gray-900 dark:text-white">
          Mobile Authenticator
        </h1>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          Scan the QR code on your desktop login screen to authorize access from your account.
        </p>
      </header>

      <div className="space-y-5 rounded-3xl border border-gray-200 bg-white p-5 shadow-xs dark:border-gray-800 dark:bg-[#161b22]">
        <MobileQrScanner onDetected={handleDetectedQr} />

        <form onSubmit={(e) => void handleApprove(e)} className="space-y-4 border-t border-gray-100 pt-4 dark:border-gray-800">
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-gray-700 dark:text-gray-300">
              Session Token
            </span>
            <input
              type="text"
              value={sessionToken}
              onChange={(e) => setSessionToken(e.target.value)}
              placeholder="Scanned token or /authenticator?token=..."
              className="h-10 w-full rounded-xl border border-gray-300 bg-gray-50 px-3 font-mono text-xs text-gray-900 outline-none dark:border-gray-700 dark:bg-[#0d1117] dark:text-white"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-gray-700 dark:text-gray-300">
              Verification Code (Optional)
            </span>
            <input
              type="text"
              maxLength={8}
              value={challengeCode}
              onChange={(e) => setChallengeCode(e.target.value.toUpperCase())}
              placeholder="6-CHAR CODE"
              className="h-10 w-full rounded-xl border border-gray-300 bg-gray-50 px-3 font-mono text-xs font-bold tracking-widest text-gray-900 outline-none dark:border-gray-700 dark:bg-[#0d1117] dark:text-white"
            />
          </label>

          <button
            type="submit"
            disabled={approving || !sessionToken.trim()}
            className={`inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-4 text-xs font-bold text-white shadow-sm transition active:scale-95 disabled:opacity-50 ${theme.btnPrimary}`}
          >
            {approving ? (
              <Loader2 size={15} className="animate-spin" />
            ) : (
              <KeyRound size={15} />
            )}
            <span>Approve Desktop Login</span>
          </button>
        </form>

        {approvedSuccess && (
          <div className="flex items-center gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 size={16} className="shrink-0" />
            <span>Authorized! Your desktop session has been notified.</span>
          </div>
        )}
      </div>
    </div>
  );
}