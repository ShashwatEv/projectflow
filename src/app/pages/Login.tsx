import { useEffect, useState } from 'react';
import { useNavigate, Link, useLocation } from 'react-router-dom';
import { Eye, EyeOff, Loader2, QrCode, X } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { recordAuditLog } from '../../lib/auditLogger';
import { useAccentTheme } from '../../lib/useAccentTheme';
import { toast } from 'sonner';
import { getSafeReturnPath } from '../../lib/authRedirect';
import AuthPageFrame from '../components/AuthPageFrame';
import GoogleSignInButton from '../components/GoogleSignInButton';
import { DesktopQrLoginBox } from '../components/auth/DesktopQrLoginBox';

interface ApprovedQrSession {
  session_token: string;
  auth_handoff?: string | null;
}

async function consumeQrLoginSession(sessionToken: string) {
  try {
    const { error } = await (
      supabase.rpc as unknown as (
        fn: string,
        args?: Record<string, unknown>
      ) => Promise<{ error: { message?: string } | null }>
    )('consume_qr_login_session', {
      p_session_token: sessionToken,
    });

    if (error) {
      console.warn('Could not mark QR session as consumed:', error.message);
    }
  } catch (err) {
    console.warn('Failed to call consume_qr_login_session:', err);
  }
}

async function completeDesktopQrAuth(qrSession: ApprovedQrSession, fallbackPath: string) {
  const handoff = qrSession.auth_handoff?.trim();

  if (handoff) {
    // Support full action/magic link URLs returned by a server handoff function
    if (/^https?:\/\//i.test(handoff)) {
      await consumeQrLoginSession(qrSession.session_token);
      window.location.assign(handoff);
      return;
    }

    // Support JSON or "email|token_hash" one-time OTP handoff payloads
    try {
      const parsed = JSON.parse(handoff) as {
        email?: string;
        token_hash?: string;
        token?: string;
        type?: 'magiclink' | 'email';
      };
      if (parsed.token_hash) {
        const { error } = await supabase.auth.verifyOtp({
          token_hash: parsed.token_hash,
          type: parsed.type || 'magiclink',
        });
        if (error) throw error;
      } else if (parsed.email && parsed.token) {
        const { error } = await supabase.auth.verifyOtp({
          email: parsed.email,
          token: parsed.token,
          type: 'email',
        });
        if (error) throw error;
      }
    } catch (err) {
      console.warn('QR auth handoff verification failed:', err);
    }
  }

  await consumeQrLoginSession(qrSession.session_token);

  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (session) {
    return fallbackPath;
  }

  return null;
}

export default function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  const theme = useAccentTheme();
  const returnTo = getSafeReturnPath(location.state?.from);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [isQrModalOpen, setIsQrModalOpen] = useState(false);

  useEffect(() => {
    if (!isQrModalOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsQrModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isQrModalOpen]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    sessionStorage.removeItem('pf_web_auth_return_to');
    sessionStorage.removeItem('pf_desktop_auth_return_to');
    setLoading(true);

    try {
      const cleanEmail = email.trim();

      const { data, error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      if (error) throw error;

      if (data.user) {
        const { data: userProfile } = await supabase
          .from('users')
          .select('id, is_2fa_enabled, two_factor_channel, two_factor_target')
          .eq('id', data.user.id)
          .maybeSingle();

        if (userProfile?.is_2fa_enabled) {
          const generatedOtp = Math.floor(100000 + Math.random() * 900000).toString();
          const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

          await supabase
            .from('users')
            .update({
              two_factor_otp: generatedOtp,
              two_factor_otp_expires_at: expiresAt,
            })
            .eq('id', data.user.id);

          await supabase.auth.signInWithOtp({
            email: cleanEmail,
          });

          await recordAuditLog('2FA challenge initiated on sign-in', 'security', {
            target: userProfile.two_factor_target || cleanEmail,
          });

          const channel = userProfile.two_factor_channel || 'email';
          const target = userProfile.two_factor_target || cleanEmail;
          const masked =
            channel === 'phone'
              ? target.slice(0, 3) + '••••' + target.slice(-3)
              : target.replace(/(.{2})(.*)(?=@)/, (_: string, a: string, b: string) => a + '•'.repeat(b.length));

          toast.info(`Two-Factor Authentication required. Code sent to your ${channel}.`);

          navigate('/2fa', {
            state: {
              userId: data.user.id,
              email: cleanEmail,
              channel,
              maskedTarget: masked,
              otpDispatched: true,
              returnTo,
            },
            replace: true,
          });
          return;
        }

        await recordAuditLog('User signed in', 'security');
        toast.success('Welcome back!');
        navigate(returnTo, { replace: true });
      }
    } catch (err: any) {
      toast.error(err.message || 'Failed to sign in. Please verify your credentials.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <AuthPageFrame showKoi>
        <div className="flex flex-col items-center space-y-2 text-center">
          <div className="mb-1 flex h-14 w-14 items-center justify-center overflow-hidden rounded-2xl border border-gray-200 bg-white p-2 shadow-lg shadow-black/10 dark:border-gray-700/60">
            <img
              src="/favicon.ico"
              alt="ProjectFlow Logo"
              className="h-full w-full object-contain"
            />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900 dark:text-white">
            Welcome Back
          </h1>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Sign in to continue to ProjectFlow
          </p>
        </div>

        <form onSubmit={handleLogin} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="login-email" className="text-xs font-semibold text-gray-700 dark:text-gray-300">
              Email Address
            </label>
            <input
              id="login-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
              placeholder="name@company.com"
              className={`w-full rounded-xl border border-gray-200 bg-gray-50/70 px-4 py-3 text-sm text-gray-900 outline-none dark:border-gray-800 dark:bg-[#0d1117] dark:text-white ${theme.ringAccent} transition-colors`}
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="login-password" className="font-semibold text-gray-700 dark:text-gray-300">
                Password
              </label>
              <Link
                to="/forgot-password"
                className={`${theme.textAccent} ${theme.textHover} font-medium transition-colors`}
              >
                Forgot password?
              </Link>
            </div>

            <div className="relative">
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete="current-password"
                placeholder="••••••••••••"
                className={`w-full rounded-xl border border-gray-200 bg-gray-50/70 px-4 py-3 pr-11 text-sm text-gray-900 outline-none dark:border-gray-800 dark:bg-[#0d1117] dark:text-white ${theme.ringAccent} font-mono transition-colors`}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className={`auth-motion absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1 text-gray-400 hover:text-gray-600 focus-visible:outline-none focus-visible:ring-2 ${theme.ringAccent} dark:hover:text-gray-200`}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className={`auth-motion flex w-full items-center justify-center gap-2 rounded-xl py-3.5 text-sm font-bold shadow-md transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${theme.ringAccent} dark:focus-visible:ring-offset-[#161b22] ${theme.btnPrimary}`}
          >
            {loading ? <Loader2 size={18} className="animate-spin" /> : 'Sign In'}
          </button>
        </form>

        <div className="relative py-1">
          <div className="absolute inset-0 flex items-center" aria-hidden="true">
            <div className="w-full border-t border-gray-200 dark:border-gray-800" />
          </div>
          <div className="relative flex justify-center">
            <span className="bg-white px-3 text-xs text-gray-500 dark:bg-[#161b22] dark:text-gray-400">
              or
            </span>
          </div>
        </div>

        <div className="space-y-2.5">
          <GoogleSignInButton />

          <button
            type="button"
            onClick={() => setIsQrModalOpen(true)}
            className="hidden md:flex w-full items-center justify-center gap-2.5 rounded-xl border border-gray-300 bg-white/80 px-4 py-3 text-sm font-semibold text-gray-800 transition-colors hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-gray-700 dark:bg-[#0d1117]/90 dark:text-gray-100 dark:hover:bg-gray-800"
          >
            <QrCode size={18} className={theme.textAccent} />
            <span>Sign in with QR Code</span>
          </button>
        </div>

        <div className="border-t border-gray-100 pt-2 text-center dark:border-gray-800/80">
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Don't have an account?{' '}
            <Link
              to="/signup"
              state={{ returnTo }}
              className={`font-bold ${theme.textAccent} ${theme.textHover} transition-colors`}
            >
              Create one
            </Link>
          </p>
        </div>
      </AuthPageFrame>

      {isQrModalOpen && (
        <div
          className="fixed inset-0 z-50 hidden md:flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-md animate-in fade-in duration-150"
          onClick={() => setIsQrModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Desktop QR Code Sign-In"
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-[400px] overflow-hidden rounded-3xl border border-white/80 bg-white/95 shadow-2xl shadow-black/30 ring-1 ring-black/5 dark:border-gray-800 dark:bg-[#161b22]/95 dark:ring-white/5 animate-in zoom-in-95 duration-200"
          >
            <div className={`h-1.5 w-full ${theme.progressBar}`} />

            <button
              type="button"
              onClick={() => setIsQrModalOpen(false)}
              aria-label="Close QR sign-in pop-up"
              className="absolute right-4 top-4 z-10 rounded-full border border-gray-200/80 bg-gray-100/90 p-2 text-gray-600 transition hover:bg-gray-200 hover:text-gray-900 dark:border-gray-700 dark:bg-gray-800/90 dark:text-gray-300 dark:hover:bg-gray-700 dark:hover:text-white"
            >
              <X size={15} />
            </button>

            <DesktopQrLoginBox
              className="!flex !border-0 !bg-transparent !p-6 dark:!bg-transparent"
              onApproved={async (qrSession) => {
                const targetPath = await completeDesktopQrAuth(
                  qrSession as ApprovedQrSession,
                  returnTo
                );
                await recordAuditLog('Desktop QR login approved via mobile Authenticator', 'security');
                setIsQrModalOpen(false);
                if (targetPath) {
                  toast.success('Signed in via Mobile Authenticator!');
                  navigate(targetPath, { replace: true });
                } else {
                  toast.info(
                    'Approved on mobile. Connect a server OTP/magic-link handoff to open a desktop session automatically.'
                  );
                }
              }}
            />
          </div>
        </div>
      )}
    </>
  );
}