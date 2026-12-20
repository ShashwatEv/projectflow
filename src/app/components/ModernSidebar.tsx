
import { useState, useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  LayoutGrid,
  CheckSquare,
  FolderKanban,
  Users,
  Calendar,
  BarChart2,
  Settings,
  MessageSquare,
  Zap,
  Clock,
  X,
  Code2,
  Sparkles,
  ShieldCheck,
  Terminal,
  BookOpen,
  MessageSquareCode,
  Layers,
  Film,
  Camera,
  Video,
  ChevronDown,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../../context/AuthContext';
import { useAccentTheme, type AccentThemeClasses } from '../../lib/useAccentTheme';
import GettingStartedWidget from './GettingStartedWidget';

interface SidebarProps {
  isOpen?: boolean;
  isMobileMenuOpen?: boolean;
  onClose?: () => void;
}

type SidebarSectionKey = 'overview' | 'mobileActions' | 'work' | 'team';

export function ModernSidebar({ isOpen = true, isMobileMenuOpen = false, onClose }: SidebarProps) {
  const location = useLocation();
  const { user } = useAuth();
  const theme = useAccentTheme();
  const [pendingTaskCount, setPendingTaskCount] = useState<number>(0);
  const [isRailCollapsed, setIsRailCollapsed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem('pf_sidebar_rail_collapsed') === 'true';
  });
  const [collapsedSections, setCollapsedSections] = useState<Record<SidebarSectionKey, boolean>>({
    overview: false,
    mobileActions: false,
    work: false,
    team: false,
  });
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!isMobileMenuOpen || !onClose) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isMobileMenuOpen, onClose]);

  useEffect(() => {
    const activeUserId = user?.id;
    if (!activeUserId) {
      setPendingTaskCount(0);
      return;
    }

    async function fetchTaskBadge() {
      try {
        const { count, error } = await supabase
          .from('tasks')
          .select('*', { count: 'exact', head: true })
          .eq('assigned_to', activeUserId!)
          .neq('status', 'done');

        if (!error && count !== null) {
          setPendingTaskCount(count);
        }
      } catch (err) {
        console.error('Error fetching task count badge:', err);
      }
    }

    void fetchTaskBadge();

    const scheduleBadgeRefresh = () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => {
        void fetchTaskBadge();
      }, 200);
    };

    const channel = supabase
      .channel(`sidebar_tasks_${activeUserId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'tasks', filter: `assigned_to=eq.${activeUserId}` },
        scheduleBadgeRefresh
      )
      .subscribe();

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      void supabase.removeChannel(channel);
    };
  }, [user?.id]);

  const handleNavClick = () => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024 && onClose) {
      onClose();
    }
  };

  const toggleRailCollapse = () => {
    setIsRailCollapsed((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        localStorage.setItem('pf_sidebar_rail_collapsed', String(next));
      }
      return next;
    });
  };

  const toggleSection = (key: SidebarSectionKey) => {
    setCollapsedSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const sidebarClasses = `
    fixed inset-y-0 left-0 z-40 flex flex-col overflow-hidden shrink-0
    bg-white/95 dark:bg-[#161b22]/95 backdrop-blur-xl
    border-r border-gray-200/80 dark:border-gray-800/90
    shadow-xl lg:shadow-none
    transition-all duration-300 ease-in-out lg:static lg:h-full
    ${
      isOpen
        ? `${isRailCollapsed ? 'w-64 lg:w-[72px]' : 'w-64'} translate-x-0 opacity-100`
        : 'w-0 -translate-x-full lg:w-0 lg:translate-x-0 opacity-0 pointer-events-none border-none'
    }
  `;

  return (
    <>
      {isOpen && onClose && (
        <div
          className="fixed inset-0 z-30 bg-black/50 backdrop-blur-xs transition-opacity lg:hidden"
          onClick={onClose}
        />
      )}

      <aside id="mobile-navigation-drawer" className={`app-sidebar ${sidebarClasses}`}>
        {onClose && (
          <div className="flex h-12 flex-shrink-0 items-center justify-between border-b border-gray-200/80 px-4 dark:border-gray-800 lg:hidden">
            <span className="text-[10px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
              Navigation
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close navigation menu"
              className={`lq-glass rounded-full p-1.5 text-gray-600 transition-all hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 dark:text-gray-300 ${theme.ringAccent}`}
            >
              <X size={16} />
            </button>
          </div>
        )}

        {/* Desktop Rail Collapse Toggle */}
        <div
          className={`hidden h-10 shrink-0 items-center border-b border-gray-200/70 px-3 dark:border-gray-800/70 lg:flex ${
            isRailCollapsed ? 'justify-center' : 'justify-between'
          }`}
        >
          {!isRailCollapsed && (
            <span className="px-1 text-[10px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
              Navigation
            </span>
          )}
          <button
            type="button"
            onClick={toggleRailCollapse}
            aria-label={isRailCollapsed ? 'Expand sidebar rail' : 'Collapse sidebar rail'}
            title={isRailCollapsed ? 'Expand sidebar' : 'Collapse to icon rail'}
            className={`lq-glass rounded-full p-1.5 text-gray-600 transition-all hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 dark:text-gray-300 ${theme.ringAccent}`}
          >
            {isRailCollapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
          </button>
        </div>

        <nav
          aria-label="Main navigation"
          className={`custom-scrollbar flex-1 space-y-1 overflow-y-auto py-3 ${
            isRailCollapsed ? 'px-3.5 lg:px-2' : 'px-3.5'
          }`}
        >
          <SectionHeader
            label="Overview"
            collapsed={collapsedSections.overview}
            railCollapsed={isRailCollapsed}
            onToggle={() => toggleSection('overview')}
          />
          {(!collapsedSections.overview || isRailCollapsed) && (
            <div className="space-y-0.5">
              <NavItem
                to="/dashboard"
                icon={<LayoutGrid size={17} />}
                label="Overview"
                isActive={location.pathname === '/dashboard'}
                theme={theme}
                collapsed={isRailCollapsed}
                onClick={handleNavClick}
              />
              <NavItem
                to="/analytics"
                icon={<BarChart2 size={17} />}
                label="Analytics"
                isActive={location.pathname === '/analytics'}
                theme={theme}
                collapsed={isRailCollapsed}
                onClick={handleNavClick}
              />
            </div>
          )}

          {/* Mobile Actions: visible strictly on mobile drawers and hidden on desktop */}
          <div className="lg:hidden">
            <SectionHeader
              label="Mobile Actions"
              collapsed={collapsedSections.mobileActions}
              railCollapsed={false}
              onToggle={() => toggleSection('mobileActions')}
              className="mt-5"
            />
            {!collapsedSections.mobileActions && (
              <div className="space-y-0.5">
                <NavItem
                  to="/authenticator"
                  icon={<ShieldCheck size={17} />}
                  label="Authenticator"
                  isActive={location.pathname === '/authenticator'}
                  theme={theme}
                  onClick={handleNavClick}
                />
                <NavItem
                  to="/triage"
                  icon={<Layers size={17} />}
                  label="Triage Deck"
                  isActive={location.pathname === '/triage'}
                  theme={theme}
                  onClick={handleNavClick}
                />
                <NavItem
                  to="/standup"
                  icon={<Film size={17} />}
                  label="Daily Standup"
                  isActive={location.pathname === '/standup'}
                  theme={theme}
                  onClick={handleNavClick}
                />
                <NavItem
                  to="/capture"
                  icon={<Camera size={17} />}
                  label="Quick Capture"
                  isActive={location.pathname === '/capture'}
                  theme={theme}
                  onClick={handleNavClick}
                />
              </div>
            )}
          </div>

          <SectionHeader
            label="Work"
            collapsed={collapsedSections.work}
            railCollapsed={isRailCollapsed}
            onToggle={() => toggleSection('work')}
            className="mt-4"
          />
          {(!collapsedSections.work || isRailCollapsed) && (
            <div className="space-y-0.5">
              <NavItem
                to="/projects"
                icon={<FolderKanban size={17} />}
                label="Projects"
                isActive={location.pathname.startsWith('/projects')}
                theme={theme}
                collapsed={isRailCollapsed}
                onClick={handleNavClick}
              />
              <NavItem
                to="/meetings"
                icon={<Video size={17} />}
                label="Meetings"
                isActive={location.pathname === '/meetings'}
                theme={theme}
                collapsed={isRailCollapsed}
                onClick={handleNavClick}
              />
              <NavItem
                to="/tasks"
                icon={<CheckSquare size={17} />}
                label="My Tasks"
                badge={pendingTaskCount > 0 ? String(pendingTaskCount) : undefined}
                isActive={location.pathname === '/tasks'}
                theme={theme}
                collapsed={isRailCollapsed}
                onClick={handleNavClick}
              />

              {/* Desktop utilities */}
              <NavItem
                to="/sprint-planner"
                icon={<Sparkles size={17} />}
                label="Sprint Planner"
                isActive={location.pathname === '/sprint-planner'}
                theme={theme}
                collapsed={isRailCollapsed}
                onClick={handleNavClick}
                desktopOnly
              />
              <NavItem
                to="/code"
                icon={<Code2 size={17} />}
                label="Code Studio"
                isActive={location.pathname === '/code'}
                theme={theme}
                collapsed={isRailCollapsed}
                onClick={handleNavClick}
                desktopOnly
              />
              <NavItem
                to="/api-playground"
                icon={<Terminal size={17} />}
                label="API Console"
                isActive={location.pathname === '/api-playground'}
                theme={theme}
                collapsed={isRailCollapsed}
                onClick={handleNavClick}
                desktopOnly
              />
              <NavItem
                to="/docs"
                icon={<BookOpen size={17} />}
                label="API Docs"
                isActive={location.pathname === '/docs'}
                theme={theme}
                collapsed={isRailCollapsed}
                onClick={handleNavClick}
              />
              <NavItem
                to="/timesheets"
                icon={<Clock size={17} />}
                label="Timesheets"
                isActive={location.pathname === '/timesheets'}
                theme={theme}
                collapsed={isRailCollapsed}
                onClick={handleNavClick}
              />
              <NavItem
                to="/automations"
                icon={<Zap size={17} />}
                label="Automations"
                isActive={location.pathname === '/automations'}
                theme={theme}
                collapsed={isRailCollapsed}
                onClick={handleNavClick}
              />
            </div>
          )}

          <SectionHeader
            label="Team"
            collapsed={collapsedSections.team}
            railCollapsed={isRailCollapsed}
            onToggle={() => toggleSection('team')}
            className="mt-4"
          />
          {(!collapsedSections.team || isRailCollapsed) && (
            <div className="space-y-0.5">
              <NavItem
                to="/messages/room_1"
                icon={<MessageSquare size={17} />}
                label="Team Chat"
                isActive={location.pathname.startsWith('/messages')}
                theme={theme}
                collapsed={isRailCollapsed}
                onClick={handleNavClick}
              />
              <NavItem
                to="/team"
                icon={<Users size={17} />}
                label="Team"
                isActive={location.pathname === '/team'}
                theme={theme}
                collapsed={isRailCollapsed}
                onClick={handleNavClick}
              />
              <NavItem
                to="/retrospectives"
                icon={<MessageSquareCode size={17} />}
                label="Retrospectives"
                isActive={location.pathname.startsWith('/retrospectives')}
                theme={theme}
                collapsed={isRailCollapsed}
                onClick={handleNavClick}
                desktopOnly
              />
              <NavItem
                to="/calendar"
                icon={<Calendar size={17} />}
                label="Calendar"
                isActive={location.pathname === '/calendar'}
                theme={theme}
                collapsed={isRailCollapsed}
                onClick={handleNavClick}
              />
            </div>
          )}
        </nav>

        {/* Sandbox widget only shown on expanded desktop */}
        {!isRailCollapsed && (
          <div className="hidden px-3 pb-2.5 lg:block">
            <GettingStartedWidget />
          </div>
        )}

        <div
          className={`lq-glass border-t border-gray-200/80 dark:border-gray-800/80 ${
            isRailCollapsed ? 'p-3 lg:p-2' : 'p-3'
          }`}
        >
          <NavItem
            to="/settings"
            icon={<Settings size={17} />}
            label="Settings"
            isActive={location.pathname.startsWith('/settings')}
            theme={theme}
            collapsed={isRailCollapsed}
            onClick={handleNavClick}
          />
        </div>
      </aside>
    </>
  );
}

interface SectionHeaderProps {
  label: string;
  collapsed: boolean;
  railCollapsed: boolean;
  onToggle: () => void;
  className?: string;
}

function SectionHeader({
  label,
  collapsed,
  railCollapsed,
  onToggle,
  className = '',
}: SectionHeaderProps) {
  if (railCollapsed) {
    return (
      <div
        aria-hidden="true"
        className={`hidden border-t border-gray-200/70 dark:border-gray-800/70 lg:block ${
          className ? 'my-2' : 'mb-1'
        }`}
      />
    );
  }

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={!collapsed}
      className={`mb-1.5 flex w-full items-center justify-between rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-gray-500 transition-colors hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 ${className}`}
    >
      <span>{label}</span>
      <ChevronDown
        size={12}
        className={`transition-transform duration-200 ${collapsed ? '-rotate-90' : ''}`}
      />
    </button>
  );
}

interface NavItemProps {
  icon: React.ReactNode;
  label: string;
  to: string;
  isActive: boolean;
  badge?: string;
  theme: AccentThemeClasses;
  collapsed?: boolean;
  onClick?: () => void;
  desktopOnly?: boolean;
}

function NavItem({
  icon,
  label,
  to,
  isActive,
  badge,
  theme,
  collapsed = false,
  onClick,
  desktopOnly,
}: NavItemProps) {
  return (
    <Link
      to={to}
      onClick={onClick}
      title={collapsed ? label : undefined}
      aria-label={collapsed ? label : undefined}
      aria-current={isActive ? 'page' : undefined}
      className={`app-nav-link group relative min-h-11 items-center rounded-full py-2 text-xs font-medium transition-all focus-visible:outline-none focus-visible:ring-2 lg:min-h-10 ${
        theme.ringAccent
      } focus-visible:ring-offset-1 dark:focus-visible:ring-offset-gray-900 ${
        collapsed ? 'px-3 lg:justify-center lg:px-0' : 'px-3'
      } ${desktopOnly ? 'hidden lg:flex' : 'flex'} ${
        isActive
          ? `lq-glass ${theme.bgSubtle} ${theme.textAccent} font-semibold shadow-2xs`
          : 'text-gray-600 hover:bg-white/40 hover:text-gray-900 dark:text-gray-300 dark:hover:bg-white/10 dark:hover:text-white'
      }`}
    >
      {isActive && (
        <span
          aria-hidden="true"
          className={`absolute left-1.5 top-1/2 h-4 w-1 -translate-y-1/2 rounded-full ${theme.toggleActive}`}
        />
      )}
      <span
        className={`shrink-0 transition-colors ${collapsed ? 'mr-3 lg:mr-0' : 'mr-3'} ${
          isActive
            ? theme.textAccent
            : 'text-gray-500 group-hover:text-gray-700 dark:text-gray-400 dark:group-hover:text-gray-200'
        }`}
      >
        {icon}
      </span>
      <span className={`truncate ${collapsed ? 'lg:hidden' : ''}`}>{label}</span>
      {badge && (
        <span
          className={`ml-auto rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold leading-none tabular-nums ${
            collapsed ? 'lg:hidden' : ''
          } ${
            isActive
              ? `${theme.bgSubtle} ${theme.textAccent} ${theme.borderAccent}/30`
              : 'border-gray-200/80 bg-white/60 text-gray-700 dark:border-gray-700/80 dark:bg-gray-800/70 dark:text-gray-200'
          }`}
        >
          {badge}
        </span>
      )}
      {badge && collapsed && (
        <span
          aria-hidden="true"
          className={`hidden lg:block absolute right-2.5 top-2 h-1.5 w-1.5 rounded-full ${theme.toggleActive}`}
        />
      )}
    </Link>
  );
}