import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  ChevronRight,
  LogOut,
  Menu,
  Search,
  Settings,
  User,
  Download,
} from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useAccentTheme } from '../../lib/useAccentTheme';
import { supabase } from '../../lib/supabaseClient';
import { useDoNotDisturb, shouldSuppressDndNotification } from '../../lib/dnd';
import AvatarWithFrame, {
  AVATAR_FRAMES,
  type AvatarFrameId,
} from './AvatarWithFrame';
import { DayNightThemeSwitch } from './ui/DayNightThemeSwitch';
import HeaderTaskTimer from './HeaderTaskTimer';
import TeamSwitcher from './TeamSwitcher';

interface ModernHeaderProps {
  onMenuClick?: () => void;
  isSidebarOpen?: boolean;
  isMobileMenuOpen?: boolean;
  onToggleSidebar?: () => void;
}

interface HeaderNotification {
  id: string;
  title: string;
  message: string;
  type?: string | null;
  is_read?: boolean | null;
  created_at?: string | null;
}

interface RoomUnreadRow {
  unread_count?: number | string | null;
}

const FRAME_STORAGE_KEY = 'pf_user_avatar_frame';

function normalizeFrameId(value: unknown): AvatarFrameId | null {
  if (typeof value !== 'string') return null;
  return AVATAR_FRAMES.some((item) => item.id === value) ? (value as AvatarFrameId) : null;
}

function readSavedFrame(): AvatarFrameId {
  if (typeof window === 'undefined') return 'blue-sparkles';
  return normalizeFrameId(localStorage.getItem(FRAME_STORAGE_KEY)) ?? 'blue-sparkles';
}

export function ModernHeader({
  onMenuClick,
  isSidebarOpen = true,
  isMobileMenuOpen = false,
  onToggleSidebar,
}: ModernHeaderProps) {
  const { user, signOut } = useAuth();
  const { theme, setTheme } = useTheme();
  const accentTheme = useAccentTheme();
  const navigate = useNavigate();
  const location = useLocation();

  const { dndState, isDndActive } = useDoNotDisturb(user?.id);

  const [isProfileOpen, setIsProfileOpen] = useState(false);

  const [currentAvatar, setCurrentAvatar] = useState<string>(user?.avatar || '/pfp.jpg');
  const [currentFrame, setCurrentFrame] = useState<AvatarFrameId>(() => readSavedFrame());
  const [currentName, setCurrentName] = useState<string>(user?.name || 'Guest');
  const [currentRole, setCurrentRole] = useState<string>(user?.role || 'Viewer');

  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const [recentNotifs, setRecentNotifs] = useState<HeaderNotification[]>([]);

  const dropdownRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const notifDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dndRef = useRef(dndState);

  useEffect(() => {
    dndRef.current = dndState;
  }, [dndState]);

  const accentHoverClasses =
    'hover:border-[var(--app-accent)]/40 hover:bg-[var(--app-accent-light)] hover:text-[var(--app-accent)]';
  const accentTextHoverClasses = 'hover:text-[var(--app-accent)]';

  useEffect(() => {
    if (user) {
      setCurrentAvatar(user.avatar || '/pfp.jpg');
      setCurrentName(user.name || 'Guest');
      setCurrentRole(user.role || 'Viewer');
    }
  }, [user]);

  useEffect(() => {
    const activeUserId = user?.id;
    if (!activeUserId) {
      setRecentNotifs([]);
      setUnreadCount(0);
      return;
    }

    const fetchNotifications = async () => {
      try {
        const [{ data }, { count: notifCount }, { data: roomUnreads }] = await Promise.all([
          supabase
            .from('notifications')
            .select('id, title, message, type, is_read, created_at')
            .eq('user_id', activeUserId)
            .order('created_at', { ascending: false })
            .limit(5),
          supabase
            .from('notifications')
            .select('*', { count: 'exact', head: true })
            .eq('user_id', activeUserId)
            .eq('is_read', false),
          supabase.rpc('workspace_unread_counts'),
        ]);

        if (data) {
          setRecentNotifs(data as HeaderNotification[]);
        }

        const unreadNotifications = typeof notifCount === 'number' ? notifCount : 0;
        const unreadMessages = Array.isArray(roomUnreads)
          ? (roomUnreads as RoomUnreadRow[]).reduce(
              (sum, row) => sum + (Number(row.unread_count) || 0),
              0
            )
          : 0;

        setUnreadCount(unreadNotifications + unreadMessages);
      } catch {
        // notification / unread RPC fallback
      }
    };

    void fetchNotifications();

    const scheduleNotifRefresh = () => {
      if (notifDebounceRef.current) clearTimeout(notifDebounceRef.current);
      notifDebounceRef.current = setTimeout(() => {
        void fetchNotifications();
      }, 200);
    };

    const channel = supabase
      .channel(`header_notifs_count_${activeUserId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${activeUserId}` },
        (payload: { eventType?: string; new?: Record<string, unknown> }) => {
          scheduleNotifRefresh();
          if (payload.eventType === 'INSERT' && payload.new) {
            const row = payload.new;
            const title = typeof row.title === 'string' && row.title ? row.title : 'New Notification';
            const message = typeof row.message === 'string' ? row.message : '';
            const priority = typeof row.priority === 'string' ? row.priority.toLowerCase() : '';
            const type = typeof row.type === 'string' ? row.type.toLowerCase() : '';
            const isUrgent = priority === 'urgent' || type === 'urgent' || type === 'mention';

            if (!shouldSuppressDndNotification(dndRef.current, { isUrgent })) {
              toast(title, { description: message || undefined });
            }
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages' },
        scheduleNotifRefresh
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'workspace_channel_reads', filter: `user_id=eq.${activeUserId}` },
        scheduleNotifRefresh
      )
      .subscribe();

    return () => {
      if (notifDebounceRef.current) clearTimeout(notifDebounceRef.current);
      void supabase.removeChannel(channel);
    };
  }, [user?.id]);

  useEffect(() => {
    const activeUserId = user?.id;
    let cancelled = false;

    const syncProfile = async () => {
      const localFrame = readSavedFrame();
      if (!cancelled) setCurrentFrame(localFrame);
      const cachedAvatar = localStorage.getItem('pf_user_avatar');
      if (cachedAvatar && !cancelled) {
        setCurrentAvatar(cachedAvatar);
      }

      if (!activeUserId) return;
      const { data } = await supabase
        .from('users')
        .select('*')
        .eq('id', activeUserId)
        .single();

      if (data && !cancelled) {
        const userRow = data as Record<string, unknown>;
        setCurrentAvatar((userRow.avatar as string) || '/pfp.jpg');
        setCurrentName((userRow.name as string) || 'Guest');
        setCurrentRole((userRow.role as string) || 'Viewer');
        const dbFrame = normalizeFrameId(userRow.avatar_frame);
        if (dbFrame) {
          setCurrentFrame(dbFrame);
          localStorage.setItem(FRAME_STORAGE_KEY, dbFrame);
        }
      }
    };

    const handleFrameUpdated = (event: Event) => {
      const customEvent = event as CustomEvent<AvatarFrameId>;
      const nextFrame = normalizeFrameId(customEvent.detail) ?? readSavedFrame();
      setCurrentFrame(nextFrame);
    };

    void syncProfile();
    window.addEventListener('storage', syncProfile);
    window.addEventListener('user-profile-updated', syncProfile);
    window.addEventListener('avatar-frame-updated', handleFrameUpdated);
    return () => {
      cancelled = true;
      window.removeEventListener('storage', syncProfile);
      window.removeEventListener('user-profile-updated', syncProfile);
      window.removeEventListener('avatar-frame-updated', handleFrameUpdated);
    };
  }, [user?.id]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsProfileOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setIsNotifOpen(false);
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleLogout = async () => {
    await signOut();
    setIsProfileOpen(false);
    navigate('/login');
  };

  const getPageTitle = () => {
    const path = location.pathname.split('/')[1];
    if (!path) return 'Dashboard';
    if (path === 'code') return 'Code Studio';
    return path.charAt(0).toUpperCase() + path.slice(1);
  };

  return (
    <header className={`app-header relative ${isMobileMenuOpen ? 'z-0 lg:z-30' : 'z-30'} flex h-16 items-center justify-between border-b border-gray-200/90 bg-white/95 px-4 text-gray-900 backdrop-blur-md transition-colors duration-200 dark:border-gray-800/90 dark:bg-gray-900/95 dark:text-white sm:px-6`}>
      {/* Left Block: Hamburger button, breadcrumb, team switcher, clickable mobile logo */}
      <div className="flex items-center gap-2 sm:gap-3">
        <button
          type="button"
          onClick={onMenuClick}
          aria-label={isMobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={isMobileMenuOpen}
          aria-controls="mobile-navigation-drawer"
          className={`lq-glass flex h-11 w-11 items-center justify-center rounded-full text-gray-600 transition-all hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 ${accentTheme.ringAccent} dark:text-gray-300 lg:hidden`}
        >
          <Menu size={20} />
        </button>

        {/* Clickable Mobile Brand Logo */}
        <Link
          to="/about"
          aria-label="About ProjectFlow"
          className="flex select-none items-center transition-opacity hover:opacity-85 md:hidden"
        >
          <div className="lq-glass mr-2 flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-xl p-0.5 shadow-2xs">
            <img src="/favicon.ico" alt="Logo" className="h-full w-full object-contain" />
          </div>
          <span className="text-sm font-bold tracking-tight text-gray-900 dark:text-white">
            ProjectFlow
          </span>
        </Link>

        {/* Desktop breadcrumb trail */}
        <div className="hidden items-center text-sm md:flex">
          <button
            type="button"
            onClick={onToggleSidebar}
            title={isSidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
            className={`lq-glass flex cursor-pointer select-none items-center gap-1 rounded-full px-3 py-1 font-bold tracking-tight text-gray-900 transition-all ${accentTextHoverClasses} focus-visible:outline-none focus-visible:ring-2 ${accentTheme.ringAccent} dark:text-white`}
          >
            Workspace
          </button>
          <ChevronRight size={14} className="mx-2 text-gray-400 opacity-60" />
          <Link
            to={location.pathname}
            className={`rounded-full px-2.5 py-0.5 text-xs font-medium text-gray-600 transition-colors ${accentTextHoverClasses} dark:text-gray-300`}
          >
            {getPageTitle()}
          </Link>
        </div>

        <TeamSwitcher compact className="hidden xl:inline-block" />
      </div>

      {/* Clickable Desktop Centered Brand Logo */}
      <Link
        to="/about"
        aria-label="About ProjectFlow"
        className="absolute left-1/2 top-1/2 hidden -translate-x-1/2 -translate-y-1/2 cursor-pointer select-none items-center transition-opacity hover:opacity-85 md:flex"
      >
        <div className="lq-glass mr-2.5 flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-xl p-0.5 shadow-2xs">
          <img src="/favicon.ico" alt="Logo" className="h-full w-full object-contain" />
        </div>
        <span className="text-base font-bold tracking-tight text-gray-900 dark:text-white">
          ProjectFlow
        </span>
      </Link>

      {/* Right Area: Search, Downloads, Timer, Theme toggle, Notifications, Profile */}
      <div className="flex items-center gap-1.5 sm:gap-3">
        <TeamSwitcher compact className="xl:hidden" />

        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent('open-command-palette'))}
          aria-label="Open search"
          className={`lq-glass rounded-full p-2 text-gray-600 transition-all hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 ${accentTheme.ringAccent} dark:text-gray-300 sm:hidden`}
        >
          <Search size={18} />
        </button>

        {/* Search opens in the command palette so it never pushes into the brand. */}
        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent('open-command-palette'))}
          aria-label="Search projects, people, and pages"
          title="Search projects, people, and pages (Ctrl+K)"
          className={`lq-glass hidden h-9 w-9 items-center justify-center rounded-full text-gray-600 transition-all ${accentHoverClasses} focus-visible:outline-none focus-visible:ring-2 ${accentTheme.ringAccent} dark:text-gray-300 sm:inline-flex`}
        >
          <Search size={17} />
        </button>

        <Link
          to="/downloads"
          aria-label="Download ProjectFlow apps"
          className={`lq-glass hidden h-9 w-9 items-center justify-center rounded-full text-gray-600 transition-all ${accentHoverClasses} focus-visible:outline-none focus-visible:ring-2 ${accentTheme.ringAccent} dark:text-gray-300 sm:inline-flex`}
          title="Download ProjectFlow apps"
        >
          <Download size={17} aria-hidden="true" />
        </Link>

        {/* Task Timer: hidden on mobile to avoid overcrowding */}
        <div className="hidden sm:block">
          <HeaderTaskTimer />
        </div>

        {/* Day / Night Theme Toggle Switch */}
        <DayNightThemeSwitch
          checked={theme === 'dark'}
          onCheckedChange={(isDark) => setTheme(isDark ? 'dark' : 'light')}
          ariaLabel={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
        />

        {/* Notifications Popover */}
        <div className="relative" ref={notifRef}>
          <button
            type="button"
            onClick={() => setIsNotifOpen((prev) => !prev)}
            aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
            aria-expanded={isNotifOpen}
            className={`lq-glass relative inline-flex h-9 w-9 items-center justify-center rounded-full text-gray-600 transition-all dark:text-gray-300 ${accentHoverClasses} focus-visible:outline-none focus-visible:ring-2 ${accentTheme.ringAccent}`}
            title="Notifications"
          >
            <Bell size={18} />
            {unreadCount > 0 && (
              <span
                data-testid="header-unread-badge"
                className={`absolute -top-0.5 -right-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full border-2 border-white px-1 text-[10px] font-bold text-white shadow-xs dark:border-gray-900 ${accentTheme.toggleActive}`}
              >
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>

          {isNotifOpen && (
            <div className="lq-glass animate-in fade-in zoom-in-95 absolute right-0 top-full z-50 mt-2 w-72 rounded-3xl p-3 shadow-2xl duration-150 sm:w-80">
              <div className="flex items-center justify-between border-b border-gray-200/60 px-1 pb-2.5 dark:border-gray-700/60">
                <span className="text-xs font-bold text-gray-900 dark:text-white">
                  Notifications
                </span>
                <Link
                  to="/notifications"
                  onClick={() => setIsNotifOpen(false)}
                  className={`text-xs font-medium ${accentTheme.textAccent} hover:underline`}
                >
                  View All
                </Link>
              </div>

              <div className="custom-scrollbar max-h-64 divide-y divide-gray-200/50 overflow-y-auto py-2 dark:divide-gray-700/50">
                {recentNotifs.length === 0 ? (
                  <div className="py-6 text-center text-xs text-gray-500 dark:text-gray-400">
                    No new notifications right now.
                  </div>
                ) : (
                  recentNotifs.map((item) => (
                    <div
                      key={item.id}
                      onClick={() => {
                        setIsNotifOpen(false);
                        navigate('/notifications');
                      }}
                      className="cursor-pointer rounded-2xl p-2 transition-colors hover:bg-white/35 dark:hover:bg-white/10"
                    >
                      <p className="truncate text-xs font-semibold text-gray-900 dark:text-gray-100">
                        {item.title}
                      </p>
                      <p className="mt-0.5 line-clamp-1 text-[11px] text-gray-600 dark:text-gray-400">
                        {item.message}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        <div className="mx-0.5 h-6 w-px bg-gray-200/80 dark:bg-gray-700/80" />

        {/* User Profile Avatar (Square Frame in Top Nav) */}
        <div className="relative" ref={dropdownRef}>
          <button
            type="button"
            onClick={() => setIsProfileOpen((current) => !current)}
            aria-label="Open account menu"
            aria-expanded={isProfileOpen}
            className={`lq-glass flex items-center gap-2 rounded-full p-1 pr-2.5 transition-all hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 ${accentTheme.ringAccent}`}
          >
            <div className="hidden text-right md:block">
              <p className="text-xs font-bold leading-none text-gray-900 dark:text-white">
                {currentName}
              </p>
              <p className="mt-1 text-[10px] text-gray-500 dark:text-gray-400">{currentRole}</p>
            </div>

            <div className="relative">
              <AvatarWithFrame
                src={currentAvatar}
                alt={currentName}
                shape="square"
                frame={currentFrame}
                size={32}
              />
              {isDndActive && (
                <span
                  title="Do not disturb"
                  aria-label="Do not disturb"
                  className="absolute -bottom-0.5 -right-0.5 z-10 h-2.5 w-2.5 rounded-full border-2 border-white bg-rose-500 dark:border-gray-900"
                />
              )}
            </div>
          </button>

          {isProfileOpen && (
            <div
              data-aqua-surface="profile-menu"
              className="lq-glass animate-in fade-in zoom-in-95 absolute right-0 top-full z-40 mt-2 w-56 overflow-hidden rounded-3xl shadow-xl duration-150"
            >
              <div className="border-b border-gray-200/60 p-3 dark:border-gray-700/60 md:hidden">
                <p className="text-xs font-bold text-gray-900 dark:text-white">{currentName}</p>
                <p className="truncate text-[11px] text-gray-500 dark:text-gray-400">
                  {user?.email}
                </p>
              </div>
              <div className="space-y-1 p-1.5 text-xs">
                <button
                  type="button"
                  data-aqua-profile-action=""
                  onClick={() => {
                    navigate(`/profile/${user?.id}`);
                    setIsProfileOpen(false);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-2xl px-3 py-2 text-left text-gray-700 transition-colors hover:bg-white/40 dark:text-gray-200 dark:hover:bg-white/10"
                >
                  <User size={15} />
                  <span>My Profile</span>
                </button>
                <button
                  type="button"
                  data-aqua-profile-action=""
                  onClick={() => {
                    navigate('/settings');
                    setIsProfileOpen(false);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-2xl px-3 py-2 text-left text-gray-700 transition-colors hover:bg-white/40 dark:text-gray-200 dark:hover:bg-white/10"
                >
                  <Settings size={15} />
                  <span>Settings</span>
                </button>
              </div>

              <div className="border-t border-gray-200/60 p-1.5 dark:border-gray-700/60">
                <button
                  type="button"
                  data-aqua-profile-logout=""
                  onClick={() => void handleLogout()}
                  className="flex w-full items-center gap-2.5 rounded-2xl px-3 py-2 text-left text-xs text-red-600 transition-colors hover:bg-red-500/10 dark:text-red-400"
                >
                  <LogOut size={15} />
                  <span>Log Out</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
