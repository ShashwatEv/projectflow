import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle, Eye, EyeOff, Loader2, Lock } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../lib/supabaseClient';
import { useAccentTheme } from '../../lib/useAccentTheme';
import AuthPageFrame from '../components/AuthPageFrame';

export default function ResetPassword() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const theme = useAccentTheme();

  const targetEmail = searchParams.get('email') || '';
  const via2FaCode = searchParams.get('via') === '2fa-code';

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [updated, setUpdated] = useState(false);

  const handleResetPassword = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (password.length < 8) {
      setError('New password must be at least 8 characters long.');
      return;
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({
        password,
      });

      if (updateError) {
        throw updateError;
      }

      if (typeof window !== 'undefined') {
        sessionStorage.removeItem('pf_2fa_reset_verified');
      }

      setUpdated(true);
      toast.success('Your password has been replaced.');
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not overwrite password. Open the reset link from your email or verify via 2FA first.'
      );
    } finally {
      setLoading(false);
    }
  };

  if (updated) {
    return (
      <AuthPageFrame showKoi className="text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-emerald-200 bg-emerald-50 text-emerald-500 shadow-sm dark:border-emerald-500/20 dark:bg-emerald-950/30">
          <CheckCircle size={32} />
        </div>

        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-gray-900 dark:text-white">
            Password Updated
          </h1>
          <p className="text-xs leading-relaxed text-gray-500 dark:text-gray-400">
            Your new password is now active{targetEmail ? ` for ${targetEmail}` : ''}.
          </p>
        </div>

        <button
          type="button"
          onClick={() => navigate('/login')}
          className={`auth-motion flex w-full items-center justify-center gap-2 rounded-xl py-3.5 text-sm font-bold shadow-md transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${theme.ringAccent} dark:focus-visible:ring-offset-[#161b22] ${theme.btnPrimary}`}
        >
          Back to Sign In
        </button>
      </AuthPageFrame>
    );
  }

  return (
    <AuthPageFrame showKoi>
      <Link
        to="/forgot-password"
        className={`auth-motion group inline-flex items-center rounded-sm text-xs font-semibold text-gray-500 focus-visible:outline-none focus-visible:ring-2 ${theme.ringAccent} dark:text-gray-400 ${theme.textHover}`}
      >
        <ArrowLeft size={14} className="mr-1.5" /> Back to Forgot Password
      </Link>

      <div className="flex flex-col items-center space-y-2 text-center">
        <div className="mb-1 flex h-14 w-14 items-center justify-center rounded-2xl border border-gray-200 bg-white p-2 shadow-lg shadow-black/10 dark:border-gray-700/60">
          <Lock size={24} className={theme.textAccent} />
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-gray-900 dark:text-white">
          Reset Password
        </h1>
        <p className="text-xs leading-relaxed text-gray-500 dark:text-gray-400">
          {via2FaCode
            ? '2FA one-time code verified. Enter a new password to replace your current password.'
            : 'Enter a new password below to replace your current password.'}
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-600 dark:border-red-900/30 dark:bg-red-950/30"
        >
          {error}
        </div>
      )}

      <form onSubmit={(e) => void handleResetPassword(e)} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="new-password" className="text-xs font-semibold text-gray-700 dark:text-gray-300">
            New Password
          </label>
          <div className="relative">
            <input
              id="new-password"
              type={showPassword ? 'text' : 'password'}
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter new password"
              className={`w-full rounded-xl border border-gray-200 bg-gray-50/70 py-3 pl-4 pr-11 font-mono text-sm text-gray-900 outline-none transition-colors dark:border-gray-800 dark:bg-[#0d1117] dark:text-white ${theme.ringAccent}`}
            />
            <button
              type="button"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              onClick={() => setShowPassword((prev) => !prev)}
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
            >
              {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="confirm-new-password" className="text-xs font-semibold text-gray-700 dark:text-gray-300">
            Confirm New Password
          </label>
          <input
            id="confirm-new-password"
            type="password"
            required
            minLength={8}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Re-enter new password"
            className={`w-full rounded-xl border border-gray-200 bg-gray-50/70 px-4 py-3 font-mono text-sm text-gray-900 outline-none transition-colors dark:border-gray-800 dark:bg-[#0d1117] dark:text-white ${theme.ringAccent}`}
          />
        </div>

        <button
          type="submit"
          disabled={loading || !password || password !== confirmPassword}
          className={`auth-motion flex w-full items-center justify-center gap-2 rounded-xl py-3.5 text-sm font-bold shadow-md transition-all disabled:cursor-not-allowed disabled:opacity-50 ${theme.btnPrimary}`}
        >
          {loading ? (
            <>
              <Loader2 size={16} className="animate-spin" />
              <span>Overwriting Password...</span>
            </>
          ) : (
            'Set New Password'
          )}
        </button>
      </form>
    </AuthPageFrame>
  );
}