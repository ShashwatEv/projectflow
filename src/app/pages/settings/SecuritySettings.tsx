import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  Copy,
  Download,
  Eye,
  EyeOff,
  Key,
  KeyRound,
  Loader2,
  Mail,
  RefreshCw,
  Shield,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../../lib/supabaseClient';
import { useAuth } from '../../../context/AuthContext';
import { recordAuditLog } from '../../../lib/auditLogger';
import { useAccentTheme } from '../../../lib/useAccentTheme';
import {
  PASSCODE_STORAGE_PREFIX,
  type StoredPasscodeRecord,
  generateFormattedBackupCode,
  generateSalt,
  hashWithSalt,
  normalizeBackupCode,
} from '../../../lib/SecurityCrypto';
import TotpAuthenticatorPanel from '../../components/security/TotpAuthenticatorPanel';
import ActiveSessionsPanel from '../../components/security/ActiveSessionsPanel';

const BACKUP_CODE_COUNT = 8;

export default function SecuritySettings() {
  const theme = useAccentTheme();
  const { user } = useAuth();

  // Password change state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  // 2FA configuration state
  const [is2FaEnabled, setIs2FaEnabled] = useState(false);
  const [twoFactorChannel, setTwoFactorChannel] = useState<'email' | 'phone'>('email');
  const [twoFactorTarget, setTwoFactorTarget] = useState('');
  const [twoFactorStepUpPassword, setTwoFactorStepUpPassword] = useState('');
  const [show2FaPassword, setShow2FaPassword] = useState(false);
  const [saving2Fa, setSaving2Fa] = useState(false);

  // Local device passcode state (salted SHA-256 per user)
  const [hasDevicePasscode, setHasDevicePasscode] = useState(false);
  const [devicePasscodeInput, setDevicePasscodeInput] = useState('');
  const [confirmDevicePasscode, setConfirmDevicePasscode] = useState('');
  const [savingPasscode, setSavingPasscode] = useState(false);

  // Single-use backup recovery codes state (persisted in Supabase)
  const [remainingBackupCodes, setRemainingBackupCodes] = useState<number>(0);
  const [freshBackupCodes, setFreshBackupCodes] = useState<string[]>([]);
  const [backupStepUpPassword, setBackupStepUpPassword] = useState('');
  const [loadingBackupCount, setLoadingBackupCount] = useState(false);
  const [generatingCodes, setGeneratingCodes] = useState(false);

  const inputClass = `w-full rounded-xl border border-gray-200 bg-gray-50/80 px-4 py-2.5 text-xs text-gray-900 placeholder:text-gray-400 outline-none transition-colors focus:bg-white focus-visible:ring-2 dark:border-gray-800 dark:bg-[#0d1117] dark:text-white dark:placeholder:text-gray-500 dark:focus:bg-[#0d1117] ${theme.ringAccent}`;

  const refreshBackupCodeCount = useCallback(async () => {
    if (!user?.id) {
      setRemainingBackupCodes(0);
      return;
    }

    setLoadingBackupCount(true);
    try {
      const { count, error } = await (supabase as any)
        .from('two_factor_backup_codes')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .is('used_at', null);

      if (error) {
        console.warn('Could not fetch backup code count:', error.message);
        return;
      }

      setRemainingBackupCodes(typeof count === 'number' ? count : 0);
    } finally {
      setLoadingBackupCount(false);
    }
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id || typeof window === 'undefined') return;
    const savedPasscode = localStorage.getItem(`${PASSCODE_STORAGE_PREFIX}${user.id}`);
    setHasDevicePasscode(Boolean(savedPasscode));
    void refreshBackupCodeCount();
  }, [refreshBackupCodeCount, user?.id]);

  useEffect(() => {
    let active = true;

    async function loadSecurityConfig() {
      if (!user?.id) return;
      try {
        const { data, error } = await supabase
          .from('users')
          .select('is_2fa_enabled, two_factor_channel, two_factor_target')
          .eq('id', user.id)
          .maybeSingle();

        if (!active || error || !data) return;
        setIs2FaEnabled(Boolean(data.is_2fa_enabled));
        setTwoFactorChannel(data.two_factor_channel === 'phone' ? 'phone' : 'email');
        setTwoFactorTarget(data.two_factor_target || user.email || '');
      } catch (err) {
        console.error('Failed to load security preferences:', err);
      }
    }

    void loadSecurityConfig();
    return () => {
      active = false;
    };
  }, [user?.email, user?.id]);

  const verifyAccountPassword = async (passwordToCheck: string): Promise<boolean> => {
    if (!user?.email) {
      toast.error('No account email available to verify password.');
      return false;
    }

    const was2FaVerified =
      typeof window !== 'undefined' && sessionStorage.getItem('pf_2fa_verified') === 'true';

    const { error } = await supabase.auth.signInWithPassword({
      email: user.email,
      password: passwordToCheck,
    });

    // Preserve verified 2FA state across step-up password checks so route guards don't bounce to /2fa
    if (was2FaVerified && typeof window !== 'undefined') {
      sessionStorage.setItem('pf_2fa_verified', 'true');
    }

    if (error) {
      toast.error('Account password is incorrect.');
      return false;
    }

    return true;
  };

  const checks = {
    length: newPassword.length >= 8,
    uppercase: /[A-Z]/.test(newPassword),
    number: /[0-9]/.test(newPassword),
    special: /[^A-Za-z0-9]/.test(newPassword),
    matches: newPassword.length > 0 && newPassword === confirmPassword,
  };

  const isPasswordFormValid =
    checks.length &&
    checks.uppercase &&
    checks.number &&
    checks.special &&
    checks.matches;

  const handleUpdatePassword = async (e: FormEvent) => {
    e.preventDefault();

    if (!currentPassword) {
      toast.error('Please enter your current password to confirm authorization.');
      return;
    }

    if (!isPasswordFormValid) {
      toast.error('Please ensure all password requirements are satisfied.');
      return;
    }

    setSavingPassword(true);
    try {
      const passwordValid = await verifyAccountPassword(currentPassword);
      if (!passwordValid) return;

      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });
      if (error) throw error;

      await recordAuditLog('Password changed successfully', 'security');
      toast.success('Password updated successfully!');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to update password');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleSave2FaConfig = async (e: FormEvent) => {
    e.preventDefault();
    if (!user?.id) return;

    if (!twoFactorStepUpPassword.trim()) {
      toast.error('Enter your account password to confirm 2FA changes.');
      return;
    }

    if (is2FaEnabled && twoFactorChannel === 'email' && !twoFactorTarget.trim()) {
      toast.error('Please provide a verification email address for 2FA links.');
      return;
    }

    setSaving2Fa(true);
    try {
      const passwordValid = await verifyAccountPassword(twoFactorStepUpPassword);
      if (!passwordValid) return;

      const payload = {
        is_2fa_enabled: is2FaEnabled,
        two_factor_channel: twoFactorChannel,
        two_factor_target: twoFactorTarget.trim(),
      };

      const { error } = await supabase
        .from('users')
        .update(payload)
        .eq('id', user.id);

      if (error) throw error;

      if (is2FaEnabled && typeof window !== 'undefined') {
        sessionStorage.setItem('pf_2fa_verified', 'true');
      }

      await recordAuditLog(
        is2FaEnabled
          ? 'Enabled Two-Factor Authentication'
          : 'Disabled Two-Factor Authentication',
        'security',
        { channel: twoFactorChannel, target: twoFactorTarget.trim() }
      );

      setTwoFactorStepUpPassword('');
      toast.success(
        is2FaEnabled
          ? `2FA enabled! Verification links will be sent to ${twoFactorTarget.trim() || user.email || 'your account'}.`
          : 'Two-Factor Authentication disabled.'
      );
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to update 2FA configuration');
    } finally {
      setSaving2Fa(false);
    }
  };

  const handleGenerateBackupCodes = async (e: FormEvent) => {
    e.preventDefault();
    if (!user?.id) return;

    if (!backupStepUpPassword.trim()) {
      toast.error('Enter your account password to generate backup codes.');
      return;
    }

    setGeneratingCodes(true);
    try {
      const passwordValid = await verifyAccountPassword(backupStepUpPassword);
      if (!passwordValid) return;

      const generated = Array.from({ length: BACKUP_CODE_COUNT }, () =>
        generateFormattedBackupCode()
      );

      const rows = await Promise.all(
        generated.map(async (code) => {
          const salt = generateSalt();
          const codeHash = await hashWithSalt(normalizeBackupCode(code), salt);
          return {
            user_id: user.id,
            salt,
            code_hash: codeHash,
            used_at: null,
          };
        })
      );

      const { error: deleteError } = await (supabase as any)
        .from('two_factor_backup_codes')
        .delete()
        .eq('user_id', user.id);

      if (deleteError) throw deleteError;

      const { error: insertError } = await (supabase as any)
        .from('two_factor_backup_codes')
        .insert(rows);

      if (insertError) throw insertError;

      setFreshBackupCodes(generated);
      setRemainingBackupCodes(generated.length);
      setBackupStepUpPassword('');
      await recordAuditLog('Generated single-use 2FA backup recovery codes', 'security', {
        count: generated.length,
      });
      toast.success(
        `Generated ${generated.length} single-use recovery codes. Save them now—they will not be shown again.`
      );
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to generate backup recovery codes');
    } finally {
      setGeneratingCodes(false);
    }
  };

  const handleCopyBackupCodes = async () => {
    if (freshBackupCodes.length === 0) return;
    try {
      await navigator.clipboard.writeText(freshBackupCodes.join('\n'));
      toast.success('Backup recovery codes copied to clipboard.');
    } catch {
      toast.error('Could not copy backup codes.');
    }
  };

  const handleDownloadBackupCodes = () => {
    if (freshBackupCodes.length === 0) return;
    const content = [
      'ProjectFlow Single-Use 2FA Recovery Codes',
      `Account: ${user?.email || user?.id || 'Workspace User'}`,
      `Generated: ${new Date().toISOString()}`,
      'Each code can only be used once.',
      '',
      ...freshBackupCodes,
    ].join('\n');

    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'projectflow-recovery-codes.txt';
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveDevicePasscode = async (e: FormEvent) => {
    e.preventDefault();
    if (!user?.id || typeof window === 'undefined') return;

    const cleanPin = devicePasscodeInput.trim();
    if (cleanPin.length < 4 || cleanPin.length > 12) {
      toast.error('Choose a device passcode between 4 and 12 characters.');
      return;
    }

    if (cleanPin !== confirmDevicePasscode.trim()) {
      toast.error('Device passcodes do not match.');
      return;
    }

    setSavingPasscode(true);
    try {
      const salt = generateSalt();
      const hash = await hashWithSalt(cleanPin, salt);
      const record: StoredPasscodeRecord = { salt, hash };

      localStorage.setItem(`${PASSCODE_STORAGE_PREFIX}${user.id}`, JSON.stringify(record));
      setHasDevicePasscode(true);
      setDevicePasscodeInput('');
      setConfirmDevicePasscode('');
      await recordAuditLog('Configured local device passcode', 'security');
      toast.success('Local device passcode saved for fast session unlock.');
    } catch {
      toast.error('Could not save local device passcode.');
    } finally {
      setSavingPasscode(false);
    }
  };

  const handleClearDevicePasscode = async () => {
    if (!user?.id || typeof window === 'undefined') return;
    localStorage.removeItem(`${PASSCODE_STORAGE_PREFIX}${user.id}`);
    setHasDevicePasscode(false);
    await recordAuditLog('Removed local device passcode', 'security');
    toast.success('Local device passcode removed.');
  };

  const passwordRules = [
    { met: checks.length, label: 'Minimum 8 characters long' },
    { met: checks.uppercase, label: 'At least one uppercase letter' },
    { met: checks.number, label: 'At least one number' },
    { met: checks.special, label: 'At least one special character' },
  ];

  return (
    <div className="max-w-4xl space-y-8 animate-in fade-in duration-200">
      {/* 1. Change Password Card */}
      <section className="space-y-6 rounded-3xl border border-gray-200/90 bg-white p-6 shadow-sm dark:border-gray-800 dark:bg-[#161b22] dark:shadow-xl md:p-8">
        <div className="flex items-start gap-3.5 border-b border-gray-100 pb-5 dark:border-gray-800/80">
          <div
            className={`mt-0.5 rounded-2xl border p-2.5 ${theme.bgSubtle} ${theme.textAccent} ${theme.borderAccent}/30`}
          >
            <Key size={20} />
          </div>
          <div>
            <h2 className="text-base font-bold tracking-tight text-gray-900 dark:text-white">
              Change Password
            </h2>
            <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
              Confirm your current password before setting a new account password.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
          <form onSubmit={(e) => void handleUpdatePassword(e)} className="space-y-4 lg:col-span-7">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                Current Password
              </label>
              <div className="relative">
                <input
                  type={showCurrentPassword ? 'text' : 'password'}
                  placeholder="Enter current password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className={`${inputClass} pr-11 font-mono`}
                />
                <button
                  type="button"
                  aria-label={showCurrentPassword ? 'Hide current password' : 'Show current password'}
                  onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-gray-400 transition-colors hover:text-gray-700 dark:text-gray-500 dark:hover:text-gray-300"
                >
                  {showCurrentPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                New Password
              </label>
              <div className="relative">
                <input
                  type={showNewPassword ? 'text' : 'password'}
                  placeholder="Enter new password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className={`${inputClass} pr-11 font-mono`}
                />
                <button
                  type="button"
                  aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                  onClick={() => setShowNewPassword(!showNewPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-gray-400 transition-colors hover:text-gray-700 dark:text-gray-500 dark:hover:text-gray-300"
                >
                  {showNewPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                Confirm New Password
              </label>
              <input
                type="password"
                placeholder="Confirm new password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className={`${inputClass} font-mono`}
              />
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={savingPassword || !isPasswordFormValid || !currentPassword}
                className={`flex items-center gap-2 rounded-xl px-6 py-2.5 text-xs font-bold text-white shadow-md transition-all active:scale-95 disabled:opacity-50 ${theme.btnPrimary}`}
              >
                {savingPassword ? <Loader2 size={14} className="animate-spin" /> : <Key size={14} />}
                <span>Update Password</span>
              </button>
            </div>
          </form>

          <div className="space-y-3 rounded-2xl border border-gray-200/80 bg-gray-50/80 p-5 dark:border-gray-800/80 dark:bg-[#0d1117] lg:col-span-5">
            <h4 className="text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
              Password Requirements
            </h4>

            <div className="space-y-2 text-xs">
              {passwordRules.map((rule) => (
                <div key={rule.label} className="flex items-center gap-2">
                  {rule.met ? (
                    <CheckCircle2 size={14} className={theme.textAccent} />
                  ) : (
                    <Circle size={14} className="text-gray-300 dark:text-gray-600" />
                  )}
                  <span
                    className={
                      rule.met
                        ? 'font-medium text-gray-800 dark:text-gray-200'
                        : 'text-gray-500'
                    }
                  >
                    {rule.label}
                  </span>
                </div>
              ))}
              <div className="flex items-center gap-2 border-t border-gray-200 pt-2 dark:border-gray-800">
                {checks.matches ? (
                  <CheckCircle2 size={14} className={theme.textAccent} />
                ) : (
                  <Circle size={14} className="text-gray-300 dark:text-gray-600" />
                )}
                <span
                  className={
                    checks.matches
                      ? 'font-medium text-gray-800 dark:text-gray-200'
                      : 'text-gray-500'
                  }
                >
                  Passwords match
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Two-Factor Authentication with Password Step-Up */}
      <section className="space-y-6 rounded-3xl border border-gray-200/90 bg-white p-6 shadow-sm dark:border-gray-800 dark:bg-[#161b22] dark:shadow-xl md:p-8">
        <div className="flex items-center justify-between gap-4 border-b border-gray-100 pb-5 dark:border-gray-800/80">
          <div className="flex items-start gap-3.5">
            <div
              className={`mt-0.5 rounded-2xl border p-2.5 ${theme.bgSubtle} ${theme.textAccent} ${theme.borderAccent}/30`}
            >
              <Shield size={20} />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-bold tracking-tight text-gray-900 dark:text-white">
                  Two-Factor Authentication (2FA)
                </h3>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                    is2FaEnabled
                      ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                      : 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400'
                  }`}
                >
                  {is2FaEnabled ? 'Active' : 'Off'}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                Requires your account password to update 2FA preferences and enforces a verification challenge on sign-in.
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={is2FaEnabled}
            aria-label="Enable Two-Factor Authentication"
            onClick={() => {
              const nextEnabled = !is2FaEnabled;
              setIs2FaEnabled(nextEnabled);
              if (nextEnabled && twoFactorChannel === 'phone') {
                setTwoFactorChannel('email');
              }
            }}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-[#161b22] ${
              is2FaEnabled
                ? theme.toggleActive
                : 'bg-gray-200 hover:bg-gray-300 dark:bg-gray-700/70 dark:hover:bg-gray-700'
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                is2FaEnabled ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        <form onSubmit={(e) => void handleSave2FaConfig(e)} className="space-y-5">
          {is2FaEnabled && (
            <div className="space-y-4">
              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300">
                Verification Delivery Channel
              </label>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label
                  className={`flex cursor-pointer items-center gap-3 rounded-2xl border p-3.5 transition-all ${
                    twoFactorChannel === 'email'
                      ? `${theme.bgSubtle} ${theme.textAccent} ${theme.borderAccent}/50 shadow-xs`
                      : 'border-gray-200 bg-gray-50/70 text-gray-600 hover:border-gray-300 dark:border-gray-800 dark:bg-[#0d1117] dark:text-gray-400'
                  }`}
                >
                  <input
                    type="radio"
                    name="2fa-channel"
                    value="email"
                    checked={twoFactorChannel === 'email'}
                    onChange={() => {
                      setTwoFactorChannel('email');
                      if (!twoFactorTarget.trim() && user?.email) {
                        setTwoFactorTarget(user.email);
                      }
                    }}
                    className="hidden"
                  />
                  <Mail size={18} className="shrink-0" />
                  <div>
                    <p className="text-xs font-bold text-gray-900 dark:text-white">
                      Email Magic Link
                    </p>
                    <p className="text-[10px] text-gray-500 dark:text-gray-400">
                      Free sign-in link sent to your inbox
                    </p>
                  </div>
                </label>

                <label
                  className={`flex cursor-pointer items-center gap-3 rounded-2xl border p-3.5 transition-all ${
                    twoFactorChannel === 'phone'
                      ? `${theme.bgSubtle} ${theme.textAccent} ${theme.borderAccent}/50 shadow-xs`
                      : 'border-gray-200 bg-gray-50/70 text-gray-600 hover:border-gray-300 dark:border-gray-800 dark:bg-[#0d1117] dark:text-gray-400'
                  }`}
                >
                  <input
                    type="radio"
                    name="2fa-channel"
                    value="phone"
                    checked={twoFactorChannel === 'phone'}
                    onChange={() => setTwoFactorChannel('phone')}
                    className="hidden"
                  />
                  <Smartphone size={18} className="shrink-0" />
                  <div>
                    <div className="flex items-center gap-1.5">
                      <p className="text-xs font-bold text-gray-900 dark:text-white">
                        Phone / SMS
                      </p>
                      <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-600 dark:text-amber-400">
                        No Gateway
                      </span>
                    </div>
                    <p className="text-[10px] text-gray-500 dark:text-gray-400">
                      Saved as contact note; use Email or TOTP app below
                    </p>
                  </div>
                </label>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                  {twoFactorChannel === 'email'
                    ? 'Verification Email Address *'
                    : 'Recovery Phone Reference (Optional)'}
                </label>
                <input
                  type={twoFactorChannel === 'email' ? 'email' : 'tel'}
                  required={is2FaEnabled && twoFactorChannel === 'email'}
                  placeholder={
                    twoFactorChannel === 'email'
                      ? 'security@company.com'
                      : '+91 98765 43210'
                  }
                  value={twoFactorTarget}
                  onChange={(e) => setTwoFactorTarget(e.target.value)}
                  className={`${inputClass} font-mono`}
                />
              </div>
            </div>
          )}

          <div className="space-y-1.5 rounded-2xl border border-gray-200/80 bg-gray-50/70 p-4 dark:border-gray-800 dark:bg-[#0d1117]">
            <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
              Confirm Account Password to Save 2FA Changes *
            </label>
            <div className="relative">
              <input
                type={show2FaPassword ? 'text' : 'password'}
                required
                placeholder="Enter your account password"
                value={twoFactorStepUpPassword}
                onChange={(e) => setTwoFactorStepUpPassword(e.target.value)}
                className={`${inputClass} pr-11 font-mono`}
              />
              <button
                type="button"
                aria-label={show2FaPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShow2FaPassword(!show2FaPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-gray-400 transition-colors hover:text-gray-700 dark:text-gray-500 dark:hover:text-gray-300"
              >
                {show2FaPassword ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={
                saving2Fa ||
                !twoFactorStepUpPassword.trim() ||
                (is2FaEnabled && twoFactorChannel === 'email' && !twoFactorTarget.trim())
              }
              className={`flex items-center gap-2 rounded-xl px-6 py-2.5 text-xs font-bold text-white shadow-md transition-all active:scale-95 disabled:opacity-50 ${theme.btnPrimary}`}
            >
              {saving2Fa ? <Loader2 size={14} className="animate-spin" /> : <Shield size={14} />}
              <span>Save 2FA Preferences</span>
            </button>
          </div>
        </form>
      </section>

      {/* 2b. TOTP Authenticator App MFA */}
      <TotpAuthenticatorPanel />

      {/* 3. Cross-Device Single-Use Backup Recovery Codes Card */}
      <section className="space-y-5 rounded-3xl border border-gray-200/90 bg-white p-6 shadow-sm dark:border-gray-800 dark:bg-[#161b22] dark:shadow-xl md:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-100 pb-5 dark:border-gray-800/80">
          <div className="flex items-start gap-3.5">
            <div
              className={`mt-0.5 rounded-2xl border p-2.5 ${theme.bgSubtle} ${theme.textAccent} ${theme.borderAccent}/30`}
            >
              <Shield size={20} />
            </div>
            <div>
              <h3 className="text-base font-bold tracking-tight text-gray-900 dark:text-white">
                Single-Use Backup Recovery Codes
              </h3>
              <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                Synced to your account as salted SHA-256 hashes so each code works once across any device if you cannot access email.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {loadingBackupCount ? (
              <Loader2 size={15} className="animate-spin text-gray-400" />
            ) : (
              <span
                className={`rounded-full border px-3 py-1 font-mono text-[11px] font-bold ${
                  remainingBackupCodes === 0
                    ? 'border-gray-200 bg-gray-100 text-gray-600 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300'
                    : remainingBackupCodes <= 2
                      ? 'border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-300'
                      : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                }`}
              >
                {remainingBackupCodes} unused code{remainingBackupCodes === 1 ? '' : 's'}
              </span>
            )}
          </div>
        </div>

        {!loadingBackupCount && remainingBackupCodes > 0 && remainingBackupCodes <= 2 && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-800 dark:text-amber-200">
            <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-500" />
            <p>
              You have only <strong>{remainingBackupCodes}</strong> backup code{remainingBackupCodes === 1 ? '' : 's'} remaining. Regenerate a fresh set of {BACKUP_CODE_COUNT} codes so you aren&apos;t locked out.
            </p>
          </div>
        )}

        <form onSubmit={(e) => void handleGenerateBackupCodes(e)} className="grid grid-cols-1 gap-4 sm:grid-cols-12 sm:items-end">
          <div className="space-y-1.5 sm:col-span-8">
            <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
              Confirm Account Password to {remainingBackupCodes > 0 ? 'Regenerate' : 'Generate'} Codes *
            </label>
            <input
              type="password"
              required
              placeholder="Enter your account password"
              value={backupStepUpPassword}
              onChange={(e) => setBackupStepUpPassword(e.target.value)}
              className={`${inputClass} font-mono`}
            />
          </div>

          <div className="sm:col-span-4">
            <button
              type="submit"
              disabled={generatingCodes || !backupStepUpPassword.trim()}
              className={`flex w-full items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold text-white shadow-md transition-all active:scale-95 disabled:opacity-50 ${theme.btnPrimary}`}
            >
              {generatingCodes ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <RefreshCw size={14} />
              )}
              <span>{remainingBackupCodes > 0 ? 'Regenerate Codes' : 'Generate Codes'}</span>
            </button>
          </div>
        </form>

        {freshBackupCodes.length > 0 && (
          <div className="space-y-3 rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4">
            <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
              Save these {freshBackupCodes.length} single-use codes now—plaintext codes are shown only once after generation.
            </p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {freshBackupCodes.map((code) => (
                <code
                  key={code}
                  className="rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-center font-mono text-xs font-bold text-gray-900 dark:border-gray-800 dark:bg-[#0d1117] dark:text-white"
                >
                  {code}
                </code>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyBackupCodes()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-800 hover:bg-gray-50 dark:border-gray-700 dark:bg-[#161b22] dark:text-gray-200"
              >
                <Copy size={12} />
                <span>Copy All</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadBackupCodes}
                className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-800 hover:bg-gray-50 dark:border-gray-700 dark:bg-[#161b22] dark:text-gray-200"
              >
                <Download size={12} />
                <span>Download .txt</span>
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 4. Local Device Passcode Card */}
      <section className="space-y-5 rounded-3xl border border-gray-200/90 bg-white p-6 shadow-sm dark:border-gray-800 dark:bg-[#161b22] dark:shadow-xl md:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-100 pb-5 dark:border-gray-800/80">
          <div className="flex items-start gap-3.5">
            <div
              className={`mt-0.5 rounded-2xl border p-2.5 ${theme.bgSubtle} ${theme.textAccent} ${theme.borderAccent}/30`}
            >
              <KeyRound size={20} />
            </div>
            <div>
              <h3 className="text-base font-bold tracking-tight text-gray-900 dark:text-white">
                Local Device Passcode
              </h3>
              <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                Optional PIN/passcode stored locally on this device as a salted SHA-256 hash for quick unlock.
              </p>
            </div>
          </div>

          {hasDevicePasscode && (
            <button
              type="button"
              onClick={() => void handleClearDevicePasscode()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-600 transition hover:bg-rose-500/20 dark:text-rose-400"
            >
              <Trash2 size={13} />
              <span>Remove Passcode</span>
            </button>
          )}
        </div>

        <form onSubmit={(e) => void handleSaveDevicePasscode(e)} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
              {hasDevicePasscode ? 'New Device Passcode' : 'Device Passcode (4–12 chars)'}
            </label>
            <input
              type="password"
              inputMode="numeric"
              maxLength={12}
              placeholder="Enter 4–12 digit passcode"
              value={devicePasscodeInput}
              onChange={(e) => setDevicePasscodeInput(e.target.value)}
              className={`${inputClass} font-mono tracking-widest`}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
              Confirm Device Passcode
            </label>
            <input
              type="password"
              inputMode="numeric"
              maxLength={12}
              placeholder="Re-enter passcode"
              value={confirmDevicePasscode}
              onChange={(e) => setConfirmDevicePasscode(e.target.value)}
              className={`${inputClass} font-mono tracking-widest`}
            />
          </div>

          <div className="flex justify-end sm:col-span-2">
            <button
              type="submit"
              disabled={
                savingPasscode ||
                devicePasscodeInput.trim().length < 4 ||
                devicePasscodeInput.trim() !== confirmDevicePasscode.trim()
              }
              className={`flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold text-white shadow-md transition-all active:scale-95 disabled:opacity-50 ${theme.btnPrimary}`}
            >
              {savingPasscode ? <Loader2 size={14} className="animate-spin" /> : <KeyRound size={14} />}
              <span>{hasDevicePasscode ? 'Update Device Passcode' : 'Save Device Passcode'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* 5. Active Sessions & Device Trust */}
      <ActiveSessionsPanel />
    </div>
  );
}