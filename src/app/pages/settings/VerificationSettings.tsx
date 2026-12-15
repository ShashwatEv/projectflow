import { useCallback, useEffect, useState } from 'react';
import {
  BadgeCheck,
  CheckCircle2,
  Loader2,
  Mail,
  Phone,
  Send,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../../lib/supabaseClient';
import { useAuth } from '../../../context/AuthContext';
import { useAccentTheme } from '../../../lib/useAccentTheme';
import { recordAuditLog } from '../../../lib/auditLogger';
import { isSuperAdmin as checkIsSuperAdmin } from '../../../lib/constants';

const LINK_COOLDOWN_SECONDS = 60;

function getVerificationRedirectUrl(): string {
  if (typeof window === 'undefined') return '/settings';
  const isDesktop = window.projectFlowDesktop?.isDesktop ?? false;
  if (isDesktop) {
    return import.meta.env.VITE_DESKTOP_AUTH_REDIRECT_URL || 'projectflow://auth/callback';
  }
  return `${window.location.origin}/settings`;
}

export default function VerificationSettings() {
  const { user, session } = useAuth();
  const theme = useAccentTheme();

  const isSuperAdmin = checkIsSuperAdmin(user?.email, user?.role);

  const [loading, setLoading] = useState(true);
  const [emailVerified, setEmailVerified] = useState(false);
  const [phoneVerified, setPhoneVerified] = useState(false);
  const [isFullyVerified, setIsFullyVerified] = useState(false);
  const [phoneNumber, setPhoneNumber] = useState('');

  const [linkSent, setLinkSent] = useState(false);
  const [sendingLink, setSendingLink] = useState(false);
  const [countdown, setCountdown] = useState(0);

  const accountEmail = (user?.email || '').trim();

  const markEmailAsVerified = useCallback(
    async (userId?: string, emailForLog?: string) => {
      const resolvedUserId = userId || user?.id;
      const resolvedEmail = emailForLog || accountEmail;

      if (resolvedUserId) {
        const { error: dbError } = await supabase
          .from('users')
          .update({
            email_verified: true,
            is_verified: true,
          })
          .eq('id', resolvedUserId);

        if (dbError) {
          console.warn('Could not update verification flags on users table:', dbError.message);
        }
      }

      if (resolvedEmail) {
        await recordAuditLog(`User identity email verified: ${resolvedEmail}`, 'security');
      }

      setEmailVerified(true);
      setIsFullyVerified(true);
      setLinkSent(false);

      window.dispatchEvent(new CustomEvent('user-profile-updated'));
      window.dispatchEvent(new Event('storage'));
    },
    [accountEmail, user?.id]
  );

  useEffect(() => {
    let active = true;

    async function loadVerificationStatus() {
      if (!user?.id) {
        setLoading(false);
        return;
      }

      try {
        const [{ data: authData }, { data: profileData, error }] = await Promise.all([
          supabase.auth.getUser(),
          supabase
            .from('users')
            .select('email_verified, phone_verified, is_verified, phone')
            .eq('id', user.id)
            .maybeSingle(),
        ]);

        if (!active) return;

        const authUser = authData?.user;
        const emailConfirmed = Boolean(
          authUser?.email_confirmed_at ||
            session?.user?.email_confirmed_at ||
            profileData?.email_verified ||
            isSuperAdmin
        );

        setEmailVerified(emailConfirmed);
        setPhoneVerified(Boolean(profileData?.phone_verified));
        setIsFullyVerified(Boolean(profileData?.is_verified || emailConfirmed || isSuperAdmin));
        setPhoneNumber(profileData?.phone || '');

        if (error) {
          console.warn('Could not read verification fields from users table:', error.message);
        }
      } catch (err) {
        console.error('Failed to load verification status:', err);
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadVerificationStatus();
    return () => {
      active = false;
    };
  }, [isSuperAdmin, session?.user?.email_confirmed_at, user?.id]);

  // Complete verification if user lands back on /settings with a magic-link code or tokens
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const currentUrl = new URL(window.location.href);
    const authCode = currentUrl.searchParams.get('code');
    const hashParams = new URLSearchParams(currentUrl.hash.replace(/^#/, ''));
    const accessToken = hashParams.get('access_token');
    const refreshToken = hashParams.get('refresh_token');

    if (!authCode && !(accessToken && refreshToken)) return;

    let active = true;
    const handleCallback = async () => {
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
        window.history.replaceState({}, document.title, window.location.pathname);
        await markEmailAsVerified(user?.id, accountEmail);
        toast.success('Email verified via magic link! Verified badge awarded.');
      } catch (err: unknown) {
        if (!active) return;
        toast.error(err instanceof Error ? err.message : 'Could not complete verification link.');
      }
    };

    void handleCallback();
    return () => {
      active = false;
    };
  }, [accountEmail, markEmailAsVerified, user?.id]);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = window.setTimeout(() => {
      setCountdown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [countdown]);

  const handleSendVerificationLink = async () => {
    if (!accountEmail) {
      toast.error('No email address is associated with this account.');
      return;
    }

    setSendingLink(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: accountEmail,
        options: {
          shouldCreateUser: false,
          emailRedirectTo: getVerificationRedirectUrl(),
        },
      });

      if (error) throw error;

      setLinkSent(true);
      setCountdown(LINK_COOLDOWN_SECONDS);
      toast.success(`Verification link sent to ${accountEmail}. Click it to verify your account.`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to send verification link');
    } finally {
      setSendingLink(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center space-y-3 py-20 text-gray-400">
        <Loader2 size={26} className={`animate-spin ${theme.textAccent}`} />
        <p className="text-xs">Checking verification status...</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-8 animate-in fade-in duration-200">
      {/* Top Banner Status */}
      <div className="flex flex-col justify-between gap-6 rounded-3xl border border-gray-200/90 bg-white p-6 shadow-sm dark:border-gray-800 dark:bg-[#161b22] sm:flex-row sm:items-center md:p-8">
        <div className="flex items-start gap-4">
          <div
            className={`rounded-2xl border p-3.5 ${
              isFullyVerified
                ? 'border-blue-200 bg-blue-50 text-blue-500 dark:border-blue-800/40 dark:bg-blue-950/40'
                : 'border-gray-200 bg-gray-100 text-gray-400 dark:border-gray-700 dark:bg-gray-800'
            }`}
          >
            <BadgeCheck size={30} />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-bold text-gray-900 dark:text-white">
                Workspace Identity Verification
              </h2>
              {isFullyVerified && (
                <span className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[10px] font-bold text-blue-600 dark:border-blue-800/60 dark:bg-blue-950/50 dark:text-blue-400">
                  Verified Member
                </span>
              )}
            </div>
            <p className="mt-1 max-w-md text-xs leading-relaxed text-gray-500 dark:text-gray-400">
              Confirm your email address using a magic verification link to earn your verified badge and unlock live workspace features.
            </p>
          </div>
        </div>
      </div>

      {/* Verification Channels */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {/* Email Verification Card */}
        <div className="flex flex-col justify-between space-y-4 rounded-3xl border border-gray-200/90 bg-white p-6 shadow-sm dark:border-gray-800 dark:bg-[#161b22]">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="rounded-xl border border-blue-200 bg-blue-50 p-2.5 text-blue-500 dark:border-blue-800/40 dark:bg-blue-950/40">
                <Mail size={20} />
              </div>
              <span
                className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                  emailVerified
                    ? 'border border-emerald-200 bg-emerald-50 text-emerald-600 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-400'
                    : 'border border-amber-200 bg-amber-50 text-amber-600 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-400'
                }`}
              >
                {emailVerified ? 'Verified' : 'Unverified'}
              </span>
            </div>

            <div>
              <h3 className="text-sm font-bold text-gray-900 dark:text-white">Email Address</h3>
              <p className="mt-0.5 truncate text-xs text-gray-500 dark:text-gray-400">
                {accountEmail || 'No email on account'}
              </p>
              {linkSent && !emailVerified && (
                <p className="mt-2 text-[11px] font-medium text-indigo-400">
                  Link sent—open your email and click the sign-in link to verify.
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            disabled={emailVerified || sendingLink || countdown > 0 || !accountEmail}
            onClick={() => void handleSendVerificationLink()}
            className={`flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition-all active:scale-95 ${
              emailVerified
                ? 'cursor-default bg-gray-100 text-gray-400 dark:bg-gray-800'
                : `${theme.btnPrimary} text-white shadow-md disabled:opacity-50`
            }`}
          >
            {sendingLink ? (
              <>
                <Loader2 size={14} className="animate-spin" />
                <span>Sending Link...</span>
              </>
            ) : emailVerified ? (
              <>
                <CheckCircle2 size={14} className="text-emerald-500" />
                <span>Email Confirmed</span>
              </>
            ) : (
              <>
                <Send size={14} />
                <span>
                  {countdown > 0 ? `Resend Link (${countdown}s)` : 'Send Verification Link'}
                </span>
              </>
            )}
          </button>
        </div>

        {/* Phone Verification Card */}
        <div className="flex flex-col justify-between space-y-4 rounded-3xl border border-gray-200/90 bg-white p-6 shadow-sm dark:border-gray-800 dark:bg-[#161b22]">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="rounded-xl border border-purple-200 bg-purple-50 p-2.5 text-purple-500 dark:border-purple-800/40 dark:bg-purple-950/40">
                <Phone size={20} />
              </div>
              <span
                className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                  phoneVerified
                    ? 'border border-emerald-200 bg-emerald-50 text-emerald-600 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-400'
                    : 'border border-gray-200 bg-gray-100 text-gray-400 dark:border-gray-700 dark:bg-gray-800'
                }`}
              >
                {phoneVerified ? 'Verified' : 'Optional'}
              </span>
            </div>

            <div>
              <h3 className="text-sm font-bold text-gray-900 dark:text-white">Phone Channel</h3>
              <p className="mt-0.5 truncate text-xs text-gray-500 dark:text-gray-400">
                {phoneNumber || 'No mobile number configured'}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled
            className="flex w-full cursor-not-allowed items-center justify-center gap-1.5 rounded-xl bg-gray-100 py-2.5 text-xs font-bold text-gray-400 dark:bg-gray-800"
          >
            <Mail size={14} />
            <span>SMS Gateway Not Configured</span>
          </button>
        </div>
      </div>
    </div>
  );
}