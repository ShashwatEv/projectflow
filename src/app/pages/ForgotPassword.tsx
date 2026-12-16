import { useState, useEffect, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Mail,
  ArrowLeft,
  CheckCircle,
  Loader2,
  Link2,
  KeyRound,
  ShieldCheck,
  LifeBuoy,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../lib/supabaseClient';
import { useAccentTheme } from '../../lib/useAccentTheme';
import AuthPageFrame from '../components/AuthPageFrame';

type RecoveryMode = 'link' | 'stored_code';
type FlowStep = 'email_entry' | 'link_sent' | 'code_entry';

interface AccountLookupResult {
  exists: boolean;
  twoFactorEnabled: boolean;
  hasBackupCodes: boolean;
}

export default function ForgotPassword() {
  const navigate = useNavigate();
  const theme = useAccentTheme();

  const [email, setEmail] = useState('');
  const [mode, setMode] = useState<RecoveryMode>('link');
  const [step, setStep] = useState<FlowStep>('email_entry');

  const [enteredCode, setEnteredCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [countdown, setCountdown] = useState(0);

  useEffect(() => {
    if (countdown > 0) {
      const timer = window.setTimeout(() => setCountdown((c) => c - 1), 1000);
      return () => window.clearTimeout(timer);
    }
  }, [countdown]);

  const lookupAccountByEmail = async (targetEmail: string): Promise<AccountLookupResult> => {
    const cleanEmail = targetEmail.trim().toLowerCase();

    const { data: rpcData, error: rpcError } = await (supabase as any).rpc(
      'check_password_recovery_account',
      { p_email: cleanEmail }
    );

    if (!rpcError && rpcData) {
      const row = Array.isArray(rpcData) ? rpcData[0] : rpcData;
      if (row && typeof row === 'object') {
        const record = row as Record<string, unknown>;
        return {
          exists: Boolean(record.account_exists),
          twoFactorEnabled: Boolean(record.two_factor_enabled),
          hasBackupCodes: Boolean(record.has_backup_codes ?? record.two_factor_enabled),
        };
      }
    }

    const { data: userRow, error: userErr } = await (supabase as any)
      .from('users')
      .select('id, email, is_2fa_enabled')
      .ilike('email', cleanEmail)
      .maybeSingle();

    if (!userErr && userRow) {
      return {
        exists: true,
        twoFactorEnabled: Boolean(userRow.is_2fa_enabled),
        hasBackupCodes: Boolean(userRow.is_2fa_enabled),
      };
    }

    return { exists: false, twoFactorEnabled: false, hasBackupCodes: false };
  };

  const sendResetLink = async (targetEmail: string) => {
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(targetEmail.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (resetError) throw resetError;
  };

  const handleRequestSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim();
    if (!cleanEmail) return;

    setError('');
    setLoading(true);
    try {
      const account = await lookupAccountByEmail(cleanEmail);

      if (!account.exists) {
        setError('No account found matching that email address.');
        return;
      }

      if (mode === 'stored_code') {
        if (!account.twoFactorEnabled || !account.hasBackupCodes) {
          setMode('link');
          setError(
            'No 2FA recovery codes are stored for this account. Use the Reset Password Link instead.'
          );
          return;
        }

        setEnteredCode('');
        setStep('code_entry');
        return;
      }

      await sendResetLink(cleanEmail);
      setStep('link_sent');
      setCountdown(60);
      toast.success('Password reset link sent to your email.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to process password recovery.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendLink = async () => {
    if (countdown > 0 || loading) return;
    setError('');
    setLoading(true);
    try {
      await sendResetLink(email);
      setCountdown(60);
      toast.success('Reset link resent.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to resend reset link.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyStoredCodeAndRedirect = async (e: FormEvent) => {
    e.preventDefault();
    const cleanCode = enteredCode.trim();
    if (!cleanCode) return;

    setError('');
    setLoading(true);
    try {
      const { data: isValid, error: verifyErr } = await (supabase as any).rpc(
        'verify_recovery_backup_code',
        {
          p_email: email.trim(),
          p_code: cleanCode,
        }
      );

      if (verifyErr) throw verifyErr;

      if (!isValid) {
        setError('Invalid or already used recovery code. Check your saved authenticator backup codes or use the reset email link.');
        return;
      }

      if (typeof window !== 'undefined') {
        sessionStorage.setItem(
          'pf_2fa_reset_verified',
          JSON.stringify({ email: email.trim(), verifiedAt: Date.now() })
        );
      }

      toast.success('Recovery code verified! Redirecting to reset password...');
      navigate(`/reset-password?email=${encodeURIComponent(email.trim())}&via=2fa-code`);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not verify your saved recovery code. Try using the email reset link instead.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleFallbackToEmailLink = async () => {
    setError('');
    setLoading(true);
    try {
      await sendResetLink(email);
      setMode('link');
      setStep('link_sent');
      setCountdown(60);
      toast.success('Password reset link sent to your email.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to send reset link.');
    } finally {
      setLoading(false);
    }
  };

  // Step: Reset link sent
  if (step === 'link_sent') {
    return (
      <AuthPageFrame showKoi className="text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-emerald-200 bg-emerald-50 text-emerald-500 shadow-sm dark:border-emerald-500/20 dark:bg-emerald-950/30">
          <CheckCircle size={32} />
        </div>

        <div className="space-y-1">
          <h2 className="text-2xl font-bold tracking-tight text-gray-900 dark:text-white">
            Check your email
          </h2>
          <p className="text-xs leading-relaxed text-gray-500 dark:text-gray-400">
            We sent a password reset link to{' '}
            <span className="font-semibold text-gray-900 dark:text-white">{email}</span>. Open the link to set your new password.
          </p>
        </div>

        <div className="flex items-center justify-center gap-2 pt-2 text-xs text-gray-500 dark:text-gray-400">
          <span>Didn&apos;t receive it?</span>
          <button
            type="button"
            onClick={() => void handleResendLink()}
            disabled={countdown > 0 || loading}
            className={`auth-motion rounded-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 ${theme.ringAccent} ${
              countdown > 0
                ? 'cursor-not-allowed text-gray-400'
                : `${theme.textAccent} ${theme.textHover} hover:underline`
            }`}
          >
            {countdown > 0 ? `Resend in ${countdown}s` : 'Click to resend'}
          </button>
        </div>

        <div className="space-y-2 border-t border-gray-100 pt-4 dark:border-gray-800/80">
          <Link
            to={`/account-recovery-support?email=${encodeURIComponent(email.trim())}`}
            className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-amber-600 hover:underline dark:text-amber-400"
          >
            <LifeBuoy size={14} /> Lost access to this email? Contact Support
          </Link>
          <div>
            <button
              type="button"
              onClick={() => {
                setStep('email_entry');
                setError('');
              }}
              className={`auth-motion inline-flex items-center justify-center gap-2 rounded-sm text-xs font-semibold text-gray-600 focus-visible:outline-none focus-visible:ring-2 ${theme.ringAccent} dark:text-gray-400 ${theme.textHover}`}
            >
              <ArrowLeft size={15} /> Back to Recovery Options
            </button>
          </div>
        </div>
      </AuthPageFrame>
    );
  }

  // Step: Ask for stored 2FA recovery code (never displays codes on screen)
  if (step === 'code_entry') {
    return (
      <AuthPageFrame showKoi>
        <button
          type="button"
          onClick={() => {
            setStep('email_entry');
            setEnteredCode('');
            setError('');
          }}
          className={`auth-motion inline-flex items-center rounded-sm text-xs font-semibold text-gray-500 focus-visible:outline-none focus-visible:ring-2 ${theme.ringAccent} dark:text-gray-400 ${theme.textHover}`}
        >
          <ArrowLeft size={14} className="mr-1.5" /> Change Email or Method
        </button>

        <div className="flex flex-col items-center space-y-2 text-center">
          <div className="mb-1 flex h-14 w-14 items-center justify-center rounded-2xl border border-emerald-200 bg-emerald-50 text-emerald-600 shadow-sm dark:border-emerald-500/20 dark:bg-emerald-950/30 dark:text-emerald-400">
            <ShieldCheck size={26} />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-gray-900 dark:text-white">
            Enter Saved 2FA Recovery Code
          </h1>
          <p className="text-xs leading-relaxed text-gray-500 dark:text-gray-400">
            Enter one of the recovery codes you saved when setting up your authenticator for{' '}
            <span className="font-semibold text-gray-900 dark:text-white">{email}</span>.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-600 dark:border-red-900/30 dark:bg-red-950/30"
          >
            <KeyRound size={15} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={(e) => void handleVerifyStoredCodeAndRedirect(e)} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="stored-2fa-code" className="text-xs font-semibold text-gray-700 dark:text-gray-300">
              Saved Backup / Recovery Code
            </label>
            <input
              id="stored-2fa-code"
              type="text"
              autoFocus
              required
              value={enteredCode}
              onChange={(e) => setEnteredCode(e.target.value.toUpperCase())}
              placeholder="e.g. ABCD-EFGH"
              className={`w-full rounded-xl border border-gray-200 bg-gray-50/70 px-4 py-3 text-center font-mono text-base font-bold tracking-[0.2em] text-gray-900 outline-none transition-colors dark:border-gray-800 dark:bg-[#0d1117] dark:text-white ${theme.ringAccent}`}
            />
          </div>

          <button
            type="submit"
            disabled={loading || enteredCode.trim().length < 6}
            className={`auth-motion flex w-full items-center justify-center gap-2 rounded-xl py-3.5 text-sm font-bold shadow-md transition-all disabled:cursor-not-allowed disabled:opacity-50 ${theme.btnPrimary}`}
          >
            {loading ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                <span>Verifying Code...</span>
              </>
            ) : (
              'Verify & Continue to Reset Password'
            )}
          </button>
        </form>

        <div className="space-y-2 border-t border-gray-100 pt-3 text-center dark:border-gray-800/80">
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleFallbackToEmailLink()}
            className={`text-xs font-semibold ${theme.textAccent} ${theme.textHover} hover:underline`}
          >
            Don&apos;t have your saved codes? Send reset link to email instead
          </button>
          <div>
            <Link
              to={`/account-recovery-support?email=${encodeURIComponent(email.trim())}`}
              className="inline-flex items-center gap-1 text-xs font-medium text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200"
            >
              <LifeBuoy size={13} /> Lost email &amp; 2FA access? Contact Support
            </Link>
          </div>
        </div>
      </AuthPageFrame>
    );
  }

  // Step 1: Enter email & pick Reset Link or Stored 2FA Code
  return (
    <AuthPageFrame showKoi>
      <Link
        to="/login"
        className={`auth-motion group inline-flex items-center rounded-sm text-xs font-semibold text-gray-500 focus-visible:outline-none focus-visible:ring-2 ${theme.ringAccent} dark:text-gray-400 ${theme.textHover}`}
      >
        <ArrowLeft size={14} className="mr-1.5" /> Back to Sign In
      </Link>

      <div className="flex flex-col items-center space-y-2 text-center">
        <div className="mb-1 flex h-14 w-14 items-center justify-center overflow-hidden rounded-2xl border border-gray-200 bg-white p-2 shadow-lg shadow-black/10 dark:border-gray-700/60">
          <img
            src="/favicon.ico"
            alt="ProjectFlow Logo"
            className="h-full w-full object-contain"
          />
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-gray-900 dark:text-white">
          Forgot Password?
        </h1>
        <p className="text-xs leading-relaxed text-gray-500 dark:text-gray-400">
          Verify your email to receive a reset link, or use your saved 2FA recovery code if you enabled Authenticator.
        </p>
      </div>

      {/* Choice Selector */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => {
            setMode('link');
            setError('');
          }}
          className={`flex flex-col items-center justify-center gap-1 rounded-xl border px-3 py-2.5 text-center transition-all ${
            mode === 'link'
              ? `${theme.bgSubtle} ${theme.textAccent} ${theme.borderAccent}/50 shadow-xs`
              : 'border-gray-200 bg-gray-50/70 text-gray-600 hover:border-gray-300 dark:border-gray-800 dark:bg-[#0d1117] dark:text-gray-400'
          }`}
        >
          <span className="inline-flex items-center gap-1.5 text-xs font-bold">
            <Link2 size={14} />
            <span>Reset Link</span>
          </span>
          <span className="text-[10px] opacity-75">Send via email</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setMode('stored_code');
            setError('');
          }}
          className={`flex flex-col items-center justify-center gap-1 rounded-xl border px-3 py-2.5 text-center transition-all ${
            mode === 'stored_code'
              ? `${theme.bgSubtle} ${theme.textAccent} ${theme.borderAccent}/50 shadow-xs`
              : 'border-gray-200 bg-gray-50/70 text-gray-600 hover:border-gray-300 dark:border-gray-800 dark:bg-[#0d1117] dark:text-gray-400'
          }`}
        >
          <span className="inline-flex items-center gap-1.5 text-xs font-bold">
            <KeyRound size={14} />
            <span>Saved 2FA Code</span>
          </span>
          <span className="text-[10px] opacity-75">If 2FA codes stored</span>
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-600 dark:border-red-900/30 dark:bg-red-950/30"
        >
          <Mail size={15} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={(e) => void handleRequestSubmit(e)} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="recovery-email" className="text-xs font-semibold text-gray-700 dark:text-gray-300">
            Account Email Address
          </label>
          <div className="relative">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-gray-400">
              <Mail size={16} />
            </div>
            <input
              id="recovery-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              className={`w-full rounded-xl border border-gray-200 bg-gray-50/70 py-3 pl-10 pr-4 text-sm text-gray-900 outline-none transition-colors dark:border-gray-800 dark:bg-[#0d1117] dark:text-white ${theme.ringAccent}`}
              placeholder="name@company.com"
              required
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className={`auth-motion flex w-full items-center justify-center gap-2 rounded-xl py-3.5 text-sm font-bold shadow-md transition-all disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${theme.ringAccent} dark:focus-visible:ring-offset-[#161b22] ${theme.btnPrimary}`}
        >
          {loading ? (
            <>
              <Loader2 size={16} className="animate-spin" />
              <span>Checking Account...</span>
            </>
          ) : mode === 'link' ? (
            'Verify Email & Send Reset Link'
          ) : (
            'Continue with Saved 2FA Code'
          )}
        </button>
      </form>

      <div className="space-y-2 border-t border-gray-100 pt-3 text-center dark:border-gray-800/80">
        <Link
          to={`/account-recovery-support${email.trim() ? `?email=${encodeURIComponent(email.trim())}` : ''}`}
          className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-amber-600 hover:underline dark:text-amber-400"
        >
          <LifeBuoy size={14} /> Don&apos;t have access to your email or email changed? Contact Support
        </Link>

        <p className="text-xs text-gray-500 dark:text-gray-400">
          Remembered your password?{' '}
          <Link
            to="/login"
            className={`font-bold ${theme.textAccent} ${theme.textHover} transition-colors`}
          >
            Sign In
          </Link>
        </p>
      </div>
    </AuthPageFrame>
  );
}