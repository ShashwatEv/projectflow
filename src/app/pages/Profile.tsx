import { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  Save,
  Loader2,
  Camera,
  MessageSquare,
  CheckCircle2,
} from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { useAccentTheme } from '../../lib/useAccentTheme';
import { useDoNotDisturb, isDndCurrentlyActive } from '../../lib/dnd';
import { toast } from 'sonner';
import { getGoogleProfilePhoto } from '../../lib/profileAvatar';
import { isSuperAdmin } from '../../lib/constants';
import AvatarWithFrame, {
  AVATAR_FRAMES,
  type AvatarFrameId,
} from '../components/AvatarWithFrame';
import ProfileLanyard from '../components/profile/ProfileLanyard';
import { useTheme } from '../../context/ThemeContext';
import Counter from '../components/ui/Counter';
import SpotlightCard from '../components/ui/SpotlightCard';

const FRAME_STORAGE_KEY = 'pf_user_avatar_frame';

function normalizeFrameId(value: unknown): AvatarFrameId | null {
  if (typeof value !== 'string') return null;
  return AVATAR_FRAMES.some((frame) => frame.id === value) ? (value as AvatarFrameId) : null;
}

interface UserProfile {
  id: string;
  name: string;
  email: string;
  role?: string;
  bio?: string;
  location?: string;
  website?: string;
  phone?: string;
  avatar?: string;
  avatar_frame?: AvatarFrameId;
  is_verified?: boolean;
  do_not_disturb?: boolean;
  dnd_until?: string | null;
  created_at?: string;
}

export default function Profile() {
  const { theme: resolvedTheme } = useTheme();
  const { id: paramUserId } = useParams();
  const navigate = useNavigate();
  const theme = useAccentTheme();

  const [currentAuthId, setCurrentAuthId] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Activity stats from Supabase
  const [stats, setStats] = useState({
    completedTasks: 0,
    activeTasks: 0,
  });

  // Editable Form Fields
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState('');
  const [location, setLocation] = useState('');
  const [website, setWebsite] = useState('');
  const [phone, setPhone] = useState('');
  const [bio, setBio] = useState('');
  const [selectedAvatar, setSelectedAvatar] = useState('/pfp.jpg');
  const [selectedFrame, setSelectedFrame] = useState<AvatarFrameId>('blue-sparkles');
  const [googleAvatar, setGoogleAvatar] = useState<string | null>(null);

  const isOwnProfile = !paramUserId || paramUserId === currentAuthId;
  const targetProfileId = paramUserId || currentAuthId;

  const {
    isDndActive: ownDndActive,
    remainingLabel: ownDndRemaining,
    saving: togglingDnd,
    setDnd: setOwnDnd,
  } = useDoNotDisturb(isOwnProfile ? currentAuthId : null);

  const viewedUserDndActive = isOwnProfile
    ? ownDndActive
    : isDndCurrentlyActive({
        enabled: Boolean(profile?.do_not_disturb),
        until: profile?.dnd_until ?? null,
      });

  const avatarOptions = [
    { id: 'male', src: '/male.jpg', label: 'Male' },
    { id: 'female', src: '/female.jpg', label: 'Female' },
    { id: 'default', src: '/pfp.jpg', label: 'Default' },
    ...(googleAvatar ? [{ id: 'google', src: googleAvatar, label: 'Google photo' }] : []),
  ];

  // 1. Fetch user data & task metrics from Supabase
  const loadProfile = useCallback(async () => {
    try {
      const { data: authData } = await supabase.auth.getUser();
      const authUser = authData?.user;
      if (!authUser && !paramUserId) return;

      const currentId = authUser?.id || '';
      setCurrentAuthId(currentId);

      const targetUserId = paramUserId || currentId;
      setGoogleAvatar(targetUserId === currentId ? getGoogleProfilePhoto(authUser) : null);

      const isSelf = targetUserId === currentId;
      let rawData: Record<string, unknown> | null = null;

      if (isSelf) {
        const res = await supabase.from('users').select('*').eq('id', targetUserId).maybeSingle();
        if (res.error && res.error.code !== 'PGRST116') throw res.error;
        rawData = res.data as Record<string, unknown> | null;
      } else {
        const res = await supabase
          .from('user_profiles')
          .select('*')
          .eq('id', targetUserId)
          .maybeSingle();
        if (res.error && res.error.code !== 'PGRST116') throw res.error;
        rawData = res.data as Record<string, unknown> | null;
      }

      const dbEmail = typeof rawData?.email === 'string' ? rawData.email : '';
      const dbRole = typeof rawData?.role === 'string' ? rawData.role : null;
      const email = dbEmail || (targetUserId === currentId ? authUser?.email : '') || '';
      const isSuperAdminAccount = isSuperAdmin(email, dbRole);

      const localFrame = normalizeFrameId(
        typeof window !== 'undefined' ? localStorage.getItem(FRAME_STORAGE_KEY) : null
      );
      const dbFrame = normalizeFrameId(rawData?.avatar_frame);
      const resolvedFrame: AvatarFrameId =
        dbFrame ?? (isSelf && localFrame ? localFrame : 'blue-sparkles');

      const metadataName =
        typeof authUser?.user_metadata?.full_name === 'string'
          ? authUser.user_metadata.full_name
          : 'Member';
      const metadataAvatar =
        typeof authUser?.user_metadata?.avatar_url === 'string'
          ? authUser.user_metadata.avatar_url
          : '/pfp.jpg';

      const loadedProfile: UserProfile = {
        id: targetUserId,
        name:
          (typeof rawData?.name === 'string' && rawData.name) ||
          (targetUserId === currentId ? metadataName : 'Member'),
        email,
        role: isSuperAdminAccount ? 'Admin' : dbRole || 'Member',
        bio: typeof rawData?.bio === 'string' ? rawData.bio : '',
        location: typeof rawData?.location === 'string' ? rawData.location : '',
        website: typeof rawData?.website === 'string' ? rawData.website : '',
        phone: typeof rawData?.phone === 'string' ? rawData.phone : '',
        avatar:
          (typeof rawData?.avatar === 'string' && rawData.avatar) ||
          (targetUserId === currentId ? metadataAvatar : '/pfp.jpg'),
        avatar_frame: resolvedFrame,
        is_verified: Boolean(rawData?.is_verified || isSuperAdminAccount),
        do_not_disturb: Boolean(rawData?.do_not_disturb),
        dnd_until: typeof rawData?.dnd_until === 'string' ? rawData.dnd_until : null,
        created_at:
          typeof rawData?.created_at === 'string' ? rawData.created_at : undefined,
      };

      setProfile(loadedProfile);
      setFullName(loadedProfile.name);
      setRole(loadedProfile.role || 'Member');
      setLocation(loadedProfile.location || '');
      setWebsite(loadedProfile.website || '');
      setPhone(loadedProfile.phone || '');
      setBio(loadedProfile.bio || '');
      setSelectedAvatar(loadedProfile.avatar || '/pfp.jpg');
      setSelectedFrame(resolvedFrame);

      // Fetch actual task stats for this user
      const { count: completedCount } = await supabase
        .from('tasks')
        .select('*', { count: 'exact', head: true })
        .eq('assigned_to', targetUserId)
        .eq('status', 'done');

      const { count: activeCount } = await supabase
        .from('tasks')
        .select('*', { count: 'exact', head: true })
        .eq('assigned_to', targetUserId)
        .neq('status', 'done');

      setStats({
        completedTasks: completedCount || 0,
        activeTasks: activeCount || 0,
      });
    } catch (err: unknown) {
      console.error('Error fetching profile:', err);
      toast.error('Failed to load profile details');
    } finally {
      setLoading(false);
    }
  }, [paramUserId]);

  useEffect(() => {
    void loadProfile();

    // Subscribe to realtime updates for this user's profile
    const channel = supabase
      .channel(`profile_realtime_${paramUserId || 'me'}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'users' },
        () => {
          void loadProfile();
        }
      )
      .subscribe();

    const handleFrameSync = (event: Event) => {
      const customEvent = event as CustomEvent<AvatarFrameId>;
      if (customEvent.detail && normalizeFrameId(customEvent.detail)) {
        setSelectedFrame(customEvent.detail);
      } else {
        void loadProfile();
      }
    };

    const handleDndSync = () => {
      void loadProfile();
    };

    window.addEventListener('avatar-frame-updated', handleFrameSync);
    window.addEventListener('pf-dnd-updated', handleDndSync);
    return () => {
      void supabase.removeChannel(channel);
      window.removeEventListener('avatar-frame-updated', handleFrameSync);
      window.removeEventListener('pf-dnd-updated', handleDndSync);
    };
  }, [paramUserId, loadProfile]);

  const isSuperAdminAccount = isSuperAdmin(profile?.email, profile?.role);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !isOwnProfile) return;

    setSaving(true);
    try {
      const updates = {
        name: fullName.trim(),
        role: isSuperAdminAccount ? 'Admin' : role.trim(),
        location: location.trim(),
        website: website.trim(),
        phone: phone.trim(),
        bio: bio.trim(),
        avatar: selectedAvatar,
        avatar_frame: selectedFrame,
      };

      const { error } = await supabase
        .from('users')
        .update(updates as Record<string, unknown>)
        .eq('id', profile.id);

      if (error) throw error;

      // Keep local session storage aligned for global header sync
      localStorage.setItem('pf_user_name', fullName.trim());
      localStorage.setItem('pf_user_avatar', selectedAvatar);
      localStorage.setItem(FRAME_STORAGE_KEY, selectedFrame);
      window.dispatchEvent(new Event('storage'));
      window.dispatchEvent(new Event('user-profile-updated'));
      window.dispatchEvent(new CustomEvent('avatar-frame-updated', { detail: selectedFrame }));

      setProfile((prev) => (prev ? { ...prev, ...updates } : null));
      toast.success('Profile credentials synchronized!');
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to update profile';
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleDnd = async () => {
    if (!profile || !isOwnProfile || !targetProfileId || togglingDnd) return;
    const nextValue = !ownDndActive;
    const ok = await setOwnDnd(nextValue, 'indefinite');
    if (ok) {
      setProfile((prev) =>
        prev ? { ...prev, do_not_disturb: nextValue, dnd_until: null } : null
      );
      window.dispatchEvent(new Event('user-profile-updated'));
      toast.success(nextValue ? 'Do Not Disturb enabled' : 'Do Not Disturb turned off');
    } else {
      toast.error('Failed to update Do Not Disturb');
    }
  };

  const startDM = () => {
    if (!currentAuthId || !profile) return;
    const ids = [currentAuthId, profile.id].sort();
    navigate(`/messages/dm_${ids[0]}_${ids[1]}`);
  };

  if (loading) {
    return (
      <div className="py-24 flex flex-col items-center justify-center text-gray-400 space-y-3">
        <Loader2 size={30} className={`animate-spin ${theme.textAccent}`} />
        <p className="text-xs tracking-wide">Syncing workspace profile...</p>
      </div>
    );
  }

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto space-y-8 text-gray-900 dark:text-gray-200 animate-in fade-in duration-300">
      {/* Title Header */}
      <div className="relative hidden border-b border-gray-200 pb-6 text-center dark:border-gray-800 lg:block">
        <div className="space-y-1">
          <h1 className="text-2xl font-black tracking-tight text-gray-900 dark:text-white">
            {isOwnProfile ? 'My Profile' : 'Team Member Profile'}
          </h1>
          <p className="mx-auto max-w-3xl text-xs text-gray-500 dark:text-gray-400">
            {isOwnProfile
              ? 'Manage your personal workspace persona, contact channels, and system credentials.'
              : `Review profile details, assignments, and contact channels for ${profile?.name}.`}
          </p>
        </div>

        {!isOwnProfile && (
          <button
            type="button"
            onClick={startDM}
            className={`absolute right-0 top-0 flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold shadow-md transition-all active:scale-95 ${theme.btnPrimary}`}
          >
            <MessageSquare size={14} />
            <span>Send Direct Message</span>
          </button>
        )}
        </div>
      </SpotlightCard>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Profile details are printed on the interactive card. */}
        <div className="lg:col-span-5 overflow-hidden">
          <ProfileLanyard
            name={isOwnProfile ? fullName || 'Workspace Member' : profile?.name || 'Workspace Member'}
            role={isOwnProfile ? role || 'Member' : profile?.role || 'Member'}
            email={profile?.email || ''}
            phone={isOwnProfile ? phone : profile?.phone || ''}
            location={isOwnProfile ? location : profile?.location || ''}
            website={isOwnProfile ? website : profile?.website || ''}
            bio={isOwnProfile ? bio : profile?.bio || ''}
            avatar={isOwnProfile ? selectedAvatar : profile?.avatar || '/pfp.jpg'}
            isVerified={Boolean(profile?.is_verified)}
            isSuperAdmin={isSuperAdminAccount}
            completedTasks={stats.completedTasks}
            activeTasks={stats.activeTasks}
          />
        </div>

        {/* Right Side: Edit Form Canvas or Read-Only Directory Summary */}
        <SpotlightCard
          theme={resolvedTheme}
          spotlightColor="#6366f1"
          intensity={0.12}
          spotlightSize={260}
          borderGlow={0.5}
          ambient
          className="hidden lg:block lg:col-span-7 border border-gray-200 dark:border-gray-800 shadow-xl"
          style={{ padding: 'clamp(1.5rem, 2vw, 2rem)' }}
        >
          <div className="space-y-6">
          {isOwnProfile ? (
            <>
              <div>
                <h3 className="text-base font-bold text-gray-900 dark:text-white tracking-tight">
                  Edit Identity Details
                </h3>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Update how your profile appears across project tasks, code commits, and team channels.
                </p>
                </div>
              </SpotlightCard>

              <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-6">
                {/* Avatar Selector Tray */}
                <div className="p-4 bg-gray-50 dark:bg-[#0d1117] border border-gray-200 dark:border-gray-800 rounded-2xl flex flex-col sm:flex-row items-center gap-4">
                  <div className="relative shrink-0">
                    <AvatarWithFrame
                      src={selectedAvatar}
                      alt="Selected"
                      shape="square"
                      frame={selectedFrame}
                      size={64}
                    />
                    {ownDndActive && (
                      <span
                        title="Do not disturb"
                        aria-label="Do not disturb"
                        className="absolute -bottom-1 -right-1 z-10 h-3.5 w-3.5 rounded-full border-2 border-white bg-rose-500 dark:border-[#0d1117]"
                      />
                    )}
                  </div>
                  <div className="space-y-2 flex-1 text-center sm:text-left">
                    <div className="flex flex-wrap items-center justify-center sm:justify-between gap-2">
                      <div className="text-xs font-semibold text-gray-900 dark:text-white flex items-center gap-1.5">
                        <Camera size={14} className={theme.textAccent} />
                        <span>Workspace Avatar</span>
                      </div>
                      <Link
                        to="/avatar-studio"
                        className={`text-[11px] font-semibold hover:underline ${theme.textAccent}`}
                      >
                        Customize Frame in Studio →
                      </Link>
                    </div>
                    <p className="text-[11px] text-gray-500 dark:text-gray-400">
                      Choose your active display portrait:
                    </p>
                    <div className="flex flex-wrap justify-center sm:justify-start gap-2 pt-0.5">
                      {avatarOptions.map((av) => {
                        const isSelected = selectedAvatar === av.src;
                        return (
                          <button
                            type="button"
                            key={av.id}
                            onClick={() => setSelectedAvatar(av.src)}
                            className={`text-xs px-3 py-1.5 rounded-xl font-semibold border flex items-center gap-1.5 transition-all ${
                              isSelected
                                ? `${theme.borderAccent} ${theme.textAccent} ${theme.bgSubtle} shadow-xs`
                                : 'border-gray-200 dark:border-gray-800 text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white bg-white dark:bg-[#161b22]'
                            }`}
                          >
                            {isSelected && <CheckCircle2 size={12} />}
                            <span>{av.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Inputs Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {/* Full Name */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                      Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className={`w-full bg-gray-50 dark:bg-[#0d1117] border border-gray-200 dark:border-gray-800 rounded-xl px-4 py-2.5 text-xs text-gray-900 dark:text-white outline-none ${theme.ringAccent} transition-colors`}
                    />
                  </div>

                  {/* Role Field */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                      Job Title / Role
                    </label>
                    <input
                      type="text"
                      disabled={isSuperAdminAccount}
                      value={isSuperAdminAccount ? 'Admin (Root Owner)' : role}
                      onChange={(e) => setRole(e.target.value)}
                      className={`w-full bg-gray-50 dark:bg-[#0d1117] border border-gray-200 dark:border-gray-800 rounded-xl px-4 py-2.5 text-xs text-gray-900 dark:text-white outline-none ${theme.ringAccent} transition-colors ${
                        isSuperAdminAccount ? 'cursor-not-allowed text-amber-500 font-bold' : ''
                      }`}
                    />
                  </div>

                  {/* Location */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                      Location
                    </label>
                    <input
                      type="text"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      placeholder="e.g. Jabalpur, India"
                      className={`w-full bg-gray-50 dark:bg-[#0d1117] border border-gray-200 dark:border-gray-800 rounded-xl px-4 py-2.5 text-xs text-gray-900 dark:text-white outline-none ${theme.ringAccent} transition-colors`}
                    />
                  </div>

                  {/* Optional Phone Number */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                      Phone Number
                    </label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98765 43210"
                      className={`w-full bg-gray-50 dark:bg-[#0d1117] border border-gray-200 dark:border-gray-800 rounded-xl px-4 py-2.5 text-xs text-gray-900 dark:text-white outline-none ${theme.ringAccent} transition-colors`}
                    />
                  </div>

                  {/* Website / Portfolio */}
                  <div className="space-y-1.5 md:col-span-2">
                    <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                      Portfolio URL
                    </label>
                    <input
                      type="url"
                      value={website}
                      onChange={(e) => setWebsite(e.target.value)}
                      placeholder="https://threed-portfolio-2rae.onrender.com/"
                      className={`w-full bg-gray-50 dark:bg-[#0d1117] border border-gray-200 dark:border-gray-800 rounded-xl px-4 py-2.5 text-xs text-gray-900 dark:text-white outline-none ${theme.ringAccent} transition-colors`}
                    />
                  </div>

                  {/* Bio Field */}
                  <div className="space-y-1.5 md:col-span-2">
                    <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                      Workspace Tagline / Bio
                    </label>
                    <textarea
                      rows={2}
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      placeholder="Brief note about your engineering domain..."
                      className={`w-full bg-gray-50 dark:bg-[#0d1117] border border-gray-200 dark:border-gray-800 rounded-xl px-4 py-2.5 text-xs text-gray-900 dark:text-white outline-none ${theme.ringAccent} transition-colors`}
                    />
                  </div>

                  {/* Do Not Disturb Toggle */}
                  <div className="md:col-span-2 flex items-center justify-between gap-4 rounded-2xl border border-gray-200 bg-gray-50/90 p-4 dark:border-gray-800 dark:bg-[#0d1117]">
                    <div className="flex items-start gap-3">
                      {ownDndActive && (
                        <span
                          title="Do not disturb"
                          aria-label="Do not disturb"
                          className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-rose-500 shadow-[0_0_0_4px_rgba(244,63,94,0.2)]"
                        />
                      )}
                      <div>
                        <p className="text-xs font-bold text-gray-900 dark:text-white">
                          Do Not Disturb Mode
                        </p>
                        <p className="text-[11px] text-gray-500 dark:text-gray-400">
                          {ownDndActive
                            ? `Active${ownDndRemaining ? ` · ${ownDndRemaining}` : ''} — showing a red Do not disturb indicator and muting non-urgent popups.`
                            : 'Pause non-urgent notification popups and show a red Do not disturb dot when enabled.'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={ownDndActive}
                      aria-label="Toggle Do Not Disturb mode"
                      disabled={togglingDnd}
                      onClick={() => void handleToggleDnd()}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full p-1 transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 disabled:opacity-60 ${
                        theme.ringAccent
                      } ${ownDndActive ? 'bg-rose-500' : 'bg-gray-300 dark:bg-gray-700'}`}
                    >
                      <span
                        className={`h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200 ${
                          ownDndActive ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {/* Bottom Actions */}
                <div className="flex justify-end pt-2 border-t border-gray-100 dark:border-gray-800">
                  <button
                    type="submit"
                    disabled={saving}
                    className={`flex items-center gap-2 px-6 py-2.5 rounded-xl ${theme.btnPrimary} font-bold text-xs shadow-md transition-all active:scale-95 disabled:opacity-50`}
                  >
                    {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                    <span>Save Profile</span>
                  </button>
                </div>
              </form>
            </>
          ) : (
            <div className="space-y-6">
              <div>
                <h3 className="text-base font-bold text-gray-900 dark:text-white">
                  Workspace Activity Overview
                </h3>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Collaboration history and assignments for {profile?.name}.
                </p>
              </div>

              <div className="space-y-4 text-xs">
                {viewedUserDndActive && (
                  <div className="p-4 bg-rose-500/10 border border-rose-500/30 rounded-2xl flex items-center gap-2.5 text-rose-700 dark:text-rose-300">
                    <span
                      title="Do not disturb"
                      aria-label="Do not disturb"
                      className="h-2.5 w-2.5 shrink-0 rounded-full bg-rose-500"
                    />
                    <span className="font-semibold">Do not disturb</span>
                  </div>
                )}

                <div className="p-4 bg-gray-50 dark:bg-[#0d1117] border border-gray-200 dark:border-gray-800 rounded-2xl flex items-center justify-between">
                  <div>
                    <span className="font-semibold text-gray-700 dark:text-gray-300">
                      Assigned Tasks In-Flight
                    </span>
                    <p className="text-[11px] text-gray-500">Currently active on project boards</p>
                  </div>
                  <span className="text-lg font-bold font-mono text-gray-900 dark:text-white">
                    <Counter
                      value={stats.activeTasks}
                      duration={0.55}
                      direction="up"
                      motionBlur
                      intro
                      fontSize="inherit"
                      fontWeight="inherit"
                      textColor="currentColor"
                      tabular
                      className="inline-flex"
                    />
                  </span>
                </div>

                <div className="p-4 bg-gray-50 dark:bg-[#0d1117] border border-gray-200 dark:border-gray-800 rounded-2xl flex items-center justify-between">
                  <div>
                    <span className="font-semibold text-gray-700 dark:text-gray-300">
                      Completed Deliverables
                    </span>
                    <p className="text-[11px] text-gray-500">
                      Total closed issues & user stories
                    </p>
                  </div>
                  <span className="text-lg font-bold font-mono text-emerald-500">
                    <Counter
                      value={stats.completedTasks}
                      duration={0.55}
                      direction="up"
                      motionBlur
                      intro
                      fontSize="inherit"
                      fontWeight="inherit"
                      textColor="currentColor"
                      tabular
                      className="inline-flex"
                    />
                  </span>
                </div>

                {profile?.created_at && (
                  <div className="p-4 bg-gray-50 dark:bg-[#0d1117] border border-gray-200 dark:border-gray-800 rounded-2xl flex items-center justify-between">
                    <div>
                      <span className="font-semibold text-gray-700 dark:text-gray-300">
                        Member Since
                      </span>
                      <p className="text-[11px] text-gray-500">First joined workspace</p>
                    </div>
                    <span className="text-xs font-mono text-gray-500 dark:text-gray-400">
                      {new Date(profile.created_at).toLocaleDateString()}
                    </span>
                  </div>
                )}
              </div>

              <div className="pt-4 border-t border-gray-100 dark:border-gray-800 flex justify-end">
                <button
                  type="button"
                  onClick={() => navigate('/team')}
                  className="px-5 py-2.5 rounded-xl bg-gray-100 dark:bg-gray-800 text-xs font-bold text-gray-700 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
                >
                  ← Back to Team Directory
                </button>
              </div>
            </div>
          )}
          </div>
        </SpotlightCard>
      </div>
    </div>
  );
}