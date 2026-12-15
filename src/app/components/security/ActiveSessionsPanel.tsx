import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Globe,
  Laptop,
  Loader2,
  LogOut,
  Monitor,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../../lib/supabaseClient';
import { useAuth } from '../../../context/AuthContext';
import { useAccentTheme } from '../../../lib/useAccentTheme';
import { recordAuditLog } from '../../../lib/auditLogger';

const TRUSTED_DEVICE_STORAGE_KEY = 'pf_trusted_device';

function detectDeviceSummary(): { label: string; isMobile: boolean; isDesktopApp: boolean } {
  if (typeof window === 'undefined') {
    return { label: 'Unknown Environment', isMobile: false, isDesktopApp: false };
  }

  const isDesktopApp = Boolean(
    (window as Window & { projectFlowDesktop?: { isDesktop?: boolean } }).projectFlowDesktop
      ?.isDesktop
  );
  const ua = navigator.userAgent;

  let browser = 'Browser';
  if (isDesktopApp) browser = 'ProjectFlow Desktop';
  else if (ua.includes('Edg/')) browser = 'Microsoft Edge';
  else if (ua.includes('Chrome/')) browser = 'Google Chrome';
  else if (ua.includes('Firefox/')) browser = 'Mozilla Firefox';
  else if (ua.includes('Safari/') && !ua.includes('Chrome/')) browser = 'Safari';

  let os = 'Unknown OS';
  let isMobile = false;
  if (ua.includes('Windows')) os = 'Windows';
  else if (ua.includes('Mac OS X')) os = 'macOS';
  else if (ua.includes('Android')) {
    os = 'Android';
    isMobile = true;
  } else if (ua.includes('iPhone') || ua.includes('iPad')) {
    os = 'iOS';
    isMobile = true;
  } else if (ua.includes('Linux')) os = 'Linux';

  return {
    label: `${browser} on ${os}`,
    isMobile,
    isDesktopApp,
  };
}

export default function ActiveSessionsPanel() {
  const theme = useAccentTheme();
  const { user, session } = useAuth();

  const [aalLevel, setAalLevel] = useState<'aal1' | 'aal2' | null>(null);
  const [isTrustedBrowser, setIsTrustedBrowser] = useState(false);
  const [revokingOthers, setRevokingOthers] = useState(false);

  const deviceInfo = detectDeviceSummary();

  const refreshSessionMetadata = useCallback(async () => {
    if (typeof window !== 'undefined') {
      setIsTrustedBrowser(localStorage.getItem(TRUSTED_DEVICE_STORAGE_KEY) === 'true');
    }

    try {
      const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (!error && data?.currentLevel) {
        setAalLevel(data.currentLevel === 'aal2' ? 'aal2' : 'aal1');
      }
    } catch {
      // Non-critical if MFA AAL check is unavailable
    }
  }, []);

  useEffect(() => {
    void refreshSessionMetadata();
  }, [refreshSessionMetadata, session]);

  const handleRevokeDeviceTrust = async () => {
    if (typeof window === 'undefined') return;
    localStorage.removeItem(TRUSTED_DEVICE_STORAGE_KEY);
    setIsTrustedBrowser(false);
    await recordAuditLog('Revoked trusted browser status on current device', 'security');
    toast.success('This browser is no longer remembered as a trusted 2FA device.');
  };

  const handleSignOutOtherSessions = async () => {
    setRevokingOthers(true);
    try {
      const { error } = await supabase.auth.signOut({ scope: 'others' });
      if (error) throw error;

      await recordAuditLog('Signed out all other active sessions', 'security');
      toast.success('All other signed-in browsers and devices have been signed out.');
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : 'Could not sign out other active sessions.'
      );
    } finally {
      setRevokingOthers(false);
    }
  };

  const expiresAtFormatted = session?.expires_at
    ? new Date(session.expires_at * 1000).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  return (
    <section className="space-y-5 rounded-3xl border border-gray-200/90 bg-white p-6 shadow-sm dark:border-gray-800 dark:bg-[#161b22] dark:shadow-xl md:p-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-100 pb-5 dark:border-gray-800/80">
        <div className="flex items-start gap-3.5">
          <div
            className={`mt-0.5 rounded-2xl border p-2.5 ${theme.bgSubtle} ${theme.textAccent} ${theme.borderAccent}/30`}
          >
            <Monitor size={20} />
          </div>
          <div>
            <h3 className="text-base font-bold tracking-tight text-gray-900 dark:text-white">
              Active Sessions &amp; Device Trust
            </h3>
            <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
              Inspect your current session assurance level, revoke browser trust, or sign out all other devices.
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={revokingOthers}
          onClick={() => void handleSignOutOtherSessions()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs font-bold text-rose-600 transition hover:bg-rose-500/20 disabled:opacity-50 dark:text-rose-400"
        >
          {revokingOthers ? (
            <Loader2 size={14} className="animate-spin" />
          ) : (
            <LogOut size={14} />
          )}
          <span>Sign Out Other Devices</span>
        </button>
      </div>

      {/* Current Device Card */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-gray-200/80 bg-gray-50/80 p-4 dark:border-gray-800 dark:bg-[#0d1117] sm:flex-row sm:items-center">
        <div className="flex items-start gap-3.5">
          <div className="mt-0.5 rounded-xl border border-gray-200 bg-white p-2.5 text-gray-700 dark:border-gray-800 dark:bg-[#161b22] dark:text-gray-300">
            {deviceInfo.isMobile ? (
              <Smartphone size={18} />
            ) : deviceInfo.isDesktopApp ? (
              <Laptop size={18} />
            ) : (
              <Globe size={18} />
            )}
          </div>

          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-bold text-gray-900 dark:text-white">
                {deviceInfo.label}
              </p>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 size={10} />
                Current Session
              </span>
              {aalLevel && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                    aalLevel === 'aal2'
                      ? 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300'
                      : 'bg-gray-200/80 text-gray-600 dark:bg-gray-800 dark:text-gray-400'
                  }`}
                >
                  <ShieldCheck size={10} />
                  {aalLevel}
                </span>
              )}
            </div>

            <p className="text-[11px] text-gray-500 dark:text-gray-400">
              Signed in as <span className="font-mono">{user?.email || 'Workspace User'}</span>
              {expiresAtFormatted ? ` • Token refreshes around ${expiresAtFormatted}` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {isTrustedBrowser ? (
            <button
              type="button"
              onClick={() => void handleRevokeDeviceTrust()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-700 transition hover:bg-amber-500/20 dark:text-amber-300"
            >
              <ShieldAlert size={13} />
              <span>Forget Trusted Browser</span>
            </button>
          ) : (
            <span className="rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-[11px] font-medium text-gray-500 dark:border-gray-800 dark:bg-[#161b22] dark:text-gray-400">
              Not marked trusted
            </span>
          )}
        </div>
      </div>
    </section>
  );
}