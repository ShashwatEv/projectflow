import { useNavigate } from 'react-router-dom';
import { useState } from 'react';
import {
  User,
  Bell,
  Lock,
  CreditCard,
  Save,
  LogOut,
  Mail,
  Smartphone,
  Bell as BellIcon,
  MessageSquare,
  Clock,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../../context/AuthContext';
import { useAccentTheme } from '../../lib/useAccentTheme';
import { ThreeDSwitch, type ThreeDSwitchColor } from '../components/ui/ThreeDSwitch';

type NotificationKey = 'email' | 'push' | 'sms' | 'weeklyDigest' | 'marketing';

interface NotificationsState {
  email: boolean;
  push: boolean;
  sms: boolean;
  weeklyDigest: boolean;
  marketing: boolean;
}

interface SecurityState {
  twoFactor: boolean;
  sessionAlerts: boolean;
  loginAlerts: boolean;
}

interface BillingPrefsState {
  autoRenewal: boolean;
  invoiceEmails: boolean;
}

export default function Settings() {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const theme = useAccentTheme();

  const [activeTab, setActiveTab] = useState<'profile' | 'notifications' | 'security' | 'billing'>('profile');

  const [notifications, setNotifications] = useState<NotificationsState>({
    email: true,
    push: true,
    sms: false,
    weeklyDigest: true,
    marketing: false,
  });

  const handleLogout = async () => {
    await signOut();
    navigate('/login');
  };

  const handleNotificationChange = (key: NotificationKey, value: boolean) => {
    setNotifications((prev) => ({ ...prev, [key]: value }));
  };

  const displayName = user?.name?.trim() || 'Workspace Member';
  const initials = displayName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('') || 'PF';

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-5 text-gray-900 dark:text-gray-100 sm:p-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-gray-900 dark:text-white sm:text-3xl">
          Account Settings
        </h1>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          Manage your profile details, alerts, security controls, and subscription preferences.
        </p>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-gray-200 pb-3 dark:border-gray-800">
        <TabButton
          icon={<User size={16} />}
          label="Profile"
          active={activeTab === 'profile'}
          onClick={() => setActiveTab('profile')}
          activeClass={`${theme.bgSubtle} ${theme.textAccent} border ${theme.borderAccent}/30`}
        />
        <TabButton
          icon={<Bell size={16} />}
          label="Notifications"
          active={activeTab === 'notifications'}
          onClick={() => setActiveTab('notifications')}
          activeClass={`${theme.bgSubtle} ${theme.textAccent} border ${theme.borderAccent}/30`}
        />
        <TabButton
          icon={<Lock size={16} />}
          label="Security"
          active={activeTab === 'security'}
          onClick={() => setActiveTab('security')}
          activeClass={`${theme.bgSubtle} ${theme.textAccent} border ${theme.borderAccent}/30`}
        />
        <TabButton
          icon={<CreditCard size={16} />}
          label="Billing"
          active={activeTab === 'billing'}
          onClick={() => setActiveTab('billing')}
          activeClass={`${theme.bgSubtle} ${theme.textAccent} border ${theme.borderAccent}/30`}
        />
      </div>

      <div className="space-y-6">
        {activeTab === 'profile' && (
          <ProfileTab
            initials={initials}
            defaultName={displayName}
            defaultEmail={user?.email || ''}
            defaultRole={user?.role || 'Member'}
            btnPrimaryClass={theme.btnPrimary}
          />
        )}

        {activeTab === 'notifications' && (
          <NotificationsTab
            notifications={notifications}
            onChange={handleNotificationChange}
            btnPrimaryClass={theme.btnPrimary}
          />
        )}

        {activeTab === 'security' && <SecurityTab />}

        {activeTab === 'billing' && <BillingTab onManagePlan={() => navigate('/settings')} />}

        <div className="rounded-2xl border border-rose-200/80 bg-white p-6 shadow-sm dark:border-rose-900/40 dark:bg-[#161b22]">
          <h3 className="text-base font-bold text-gray-900 dark:text-white">
            Session Management
          </h3>
          <p className="mt-1 mb-4 text-sm text-gray-500 dark:text-gray-400">
            Log out of your account on this device. You will need to sign in again to access your workspace.
          </p>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-sm font-semibold text-rose-600 transition-colors hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-400 dark:hover:bg-rose-950/50"
          >
            <LogOut size={16} />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    </div>
  );
}

function ProfileTab({
  initials,
  defaultName,
  defaultEmail,
  defaultRole,
  btnPrimaryClass,
}: {
  initials: string;
  defaultName: string;
  defaultEmail: string;
  defaultRole: string;
  btnPrimaryClass: string;
}) {
  const [name, setName] = useState(defaultName);
  const [email, setEmail] = useState(defaultEmail);
  const [role, setRole] = useState(defaultRole);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    toast.success('Profile changes saved');
  };

  return (
    <form
      onSubmit={handleSave}
      className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm dark:border-gray-800 dark:bg-[#161b22]"
    >
      <div className="flex flex-col items-start gap-6 sm:flex-row sm:gap-8">
        <div className="flex shrink-0 flex-col items-center gap-3">
          <div className="flex h-24 w-24 items-center justify-center rounded-full border-4 border-white bg-gradient-to-tr from-purple-500 to-indigo-500 text-3xl font-bold text-white shadow-md dark:border-[#161b22]">
            {initials}
          </div>
          <button
            type="button"
            onClick={() => toast.info('Use Avatar Studio or My Profile to customize your avatar')}
            className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
          >
            Change Photo
          </button>
        </div>

        <div className="w-full flex-1 space-y-4">
          <InputField
            label="Full Name"
            value={name}
            onChange={setName}
            placeholder="Your full name"
          />
          <InputField
            label="Email Address"
            type="email"
            value={email}
            onChange={setEmail}
            placeholder="you@example.com"
          />
          <InputField
            label="Role"
            value={role}
            onChange={setRole}
            placeholder="Software Engineer"
          />

          <div className="flex justify-end gap-3 pt-3">
            <button
              type="button"
              onClick={() => {
                setName(defaultName);
                setEmail(defaultEmail);
                setRole(defaultRole);
              }}
              className="rounded-xl px-4 py-2 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
            >
              Reset
            </button>
            <button
              type="submit"
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors ${btnPrimaryClass}`}
            >
              <Save size={16} />
              <span>Save Changes</span>
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}

function NotificationsTab({
  notifications,
  onChange,
  btnPrimaryClass,
}: {
  notifications: NotificationsState;
  onChange: (key: NotificationKey, value: boolean) => void;
  btnPrimaryClass: string;
}) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm dark:border-gray-800 dark:bg-[#161b22]">
      <div className="mb-6">
        <h2 className="text-lg font-bold text-gray-900 dark:text-white">
          Notification Preferences
        </h2>
        <p className="mt-0.5 text-sm text-gray-500 dark:text-gray-400">
          Choose how you want to stay informed about your projects and team activity.
        </p>
      </div>

      <div className="space-y-3.5">
        <NotificationToggle
          icon={<Mail size={18} />}
          iconColor="bg-blue-100 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400"
          title="Email Notifications"
          description="Receive email updates for mentions, assignments, and project activity"
          checked={notifications.email}
          onChange={(v) => onChange('email', v)}
          color="blue"
        />

        <NotificationToggle
          icon={<Smartphone size={18} />}
          iconColor="bg-emerald-100 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400"
          title="Push Notifications"
          description="Get real-time notifications on your devices"
          checked={notifications.push}
          onChange={(v) => onChange('push', v)}
          color="green"
        />

        <NotificationToggle
          icon={<MessageSquare size={18} />}
          iconColor="bg-purple-100 text-purple-600 dark:bg-purple-950/60 dark:text-purple-400"
          title="SMS Alerts"
          description="Critical alerts via text message for high-priority updates"
          checked={notifications.sms}
          onChange={(v) => onChange('sms', v)}
          color="purple"
        />

        <NotificationToggle
          icon={<Clock size={18} />}
          iconColor="bg-orange-100 text-orange-600 dark:bg-orange-950/60 dark:text-orange-400"
          title="Weekly Digest"
          description="Summary of your week's activity every Monday morning"
          checked={notifications.weeklyDigest}
          onChange={(v) => onChange('weeklyDigest', v)}
          color="orange"
        />

        <NotificationToggle
          icon={<BellIcon size={18} />}
          iconColor="bg-rose-100 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400"
          title="Product Updates"
          description="Occasional product news and feature announcements"
          checked={notifications.marketing}
          onChange={(v) => onChange('marketing', v)}
          color="red"
        />
      </div>

      <div className="mt-6 flex justify-end border-t border-gray-100 pt-4 dark:border-gray-800">
        <button
          type="button"
          onClick={() => toast.success('Notification preferences saved')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors ${btnPrimaryClass}`}
        >
          <Save size={16} />
          <span>Save Notification Preferences</span>
        </button>
      </div>
    </div>
  );
}

function SecurityTab() {
  const [security, setSecurity] = useState<SecurityState>({
    twoFactor: false,
    sessionAlerts: true,
    loginAlerts: true,
  });

  const toggleKey = (key: keyof SecurityState, next: boolean) => {
    setSecurity((prev) => ({ ...prev, [key]: next }));
    toast.success('Security preference updated');
  };

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm dark:border-gray-800 dark:bg-[#161b22]">
      <h2 className="text-lg font-bold text-gray-900 dark:text-white">
        Security Settings
      </h2>
      <p className="mt-0.5 mb-6 text-sm text-gray-500 dark:text-gray-400">
        Manage your account security and access settings.
      </p>
      <div className="space-y-3.5">
        <SecurityToggle
          title="Two-Factor Authentication"
          description="Add an extra layer of verification when signing in"
          checked={security.twoFactor}
          onChange={(v) => toggleKey('twoFactor', v)}
          color="blue"
        />
        <SecurityToggle
          title="Session Management"
          description="Keep active sessions monitored across devices"
          checked={security.sessionAlerts}
          onChange={(v) => toggleKey('sessionAlerts', v)}
          color="green"
        />
        <SecurityToggle
          title="Login Alerts"
          description="Get notified of new sign-ins from unrecognized devices"
          checked={security.loginAlerts}
          onChange={(v) => toggleKey('loginAlerts', v)}
          color="orange"
        />
      </div>
    </div>
  );
}

function BillingTab({ onManagePlan }: { onManagePlan: () => void }) {
  const [billingPrefs, setBillingPrefs] = useState<BillingPrefsState>({
    autoRenewal: true,
    invoiceEmails: true,
  });

  const toggleBilling = (key: keyof BillingPrefsState, next: boolean) => {
    setBillingPrefs((prev) => ({ ...prev, [key]: next }));
    toast.success('Billing preference updated');
  };

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm dark:border-gray-800 dark:bg-[#161b22]">
      <h2 className="text-lg font-bold text-gray-900 dark:text-white">
        Billing &amp; Subscription
      </h2>
      <p className="mt-0.5 mb-6 text-sm text-gray-500 dark:text-gray-400">
        Manage your plan, payment preferences, and invoice receipts.
      </p>
      <div className="space-y-4">
        <div className="rounded-xl border border-gray-200 bg-gray-50 p-4 dark:border-gray-800 dark:bg-[#0d1117]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-gray-900 dark:text-white">
                Current Plan: Pro
              </p>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Per-seat workspace billing • Monthly or yearly
              </p>
            </div>
            <button
              type="button"
              onClick={onManagePlan}
              className="rounded-xl border border-indigo-300 px-4 py-2 text-xs font-semibold text-indigo-600 transition-colors hover:bg-indigo-50 dark:border-indigo-700 dark:text-indigo-400 dark:hover:bg-indigo-950/40"
            >
              Manage Plan
            </button>
          </div>
        </div>
        <SecurityToggle
          title="Auto-renewal"
          description="Automatically renew your subscription each billing cycle"
          checked={billingPrefs.autoRenewal}
          onChange={(v) => toggleBilling('autoRenewal', v)}
          color="green"
        />
        <SecurityToggle
          title="Invoice Emails"
          description="Receive invoice receipts via email"
          checked={billingPrefs.invoiceEmails}
          onChange={(v) => toggleBilling('invoiceEmails', v)}
          color="blue"
        />
      </div>
    </div>
  );
}

function TabButton({
  icon,
  label,
  active,
  onClick,
  activeClass,
}: {
  icon: React.ReactNode;
  label: string;
  active: boolean;
  onClick: () => void;
  activeClass: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
        active
          ? activeClass
          : 'text-gray-500 hover:bg-gray-100 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-200'
      }`}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

function InputField({
  label,
  value,
  onChange,
  placeholder,
  type = 'text',
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  type?: string;
}) {
  return (
    <div>
      <label className="mb-1 block text-xs font-semibold text-gray-700 dark:text-gray-300">
        {label}
      </label>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-xl border border-gray-300 bg-white px-3.5 py-2 text-sm text-gray-900 outline-none transition-all focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-gray-700 dark:bg-[#0d1117] dark:text-white"
      />
    </div>
  );
}

interface NotificationToggleProps {
  icon: React.ReactNode;
  iconColor: string;
  title: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  color: ThreeDSwitchColor;
}

function NotificationToggle({
  icon,
  iconColor,
  title,
  description,
  checked,
  onChange,
  color,
}: NotificationToggleProps) {
  return (
    <div className="flex items-center gap-4 rounded-xl border border-gray-200/80 bg-gray-50/70 p-4 transition-colors hover:border-gray-300 dark:border-gray-800 dark:bg-[#0d1117] dark:hover:border-gray-700">
      <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${iconColor}`}>
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <h3 className="truncate text-sm font-semibold text-gray-900 dark:text-white">
          {title}
        </h3>
        <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{description}</p>
      </div>
      <ThreeDSwitch
        checked={checked}
        onChange={onChange}
        size="md"
        color={color}
      />
    </div>
  );
}

interface SecurityToggleProps {
  title: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  color: ThreeDSwitchColor;
}

function SecurityToggle({
  title,
  description,
  checked,
  onChange,
  color,
}: SecurityToggleProps) {
  return (
    <div className="flex items-center gap-4 rounded-xl border border-gray-200/80 bg-gray-50/70 p-4 transition-colors hover:border-gray-300 dark:border-gray-800 dark:bg-[#0d1117] dark:hover:border-gray-700">
      <div className="min-w-0 flex-1">
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white">{title}</h3>
        <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{description}</p>
      </div>
      <ThreeDSwitch
        checked={checked}
        onChange={onChange}
        size="md"
        color={color}
      />
    </div>
  );
}