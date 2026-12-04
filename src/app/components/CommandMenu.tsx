import { useState, useEffect, useMemo, useRef, useCallback, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  LayoutGrid,
  FolderKanban,
  CheckSquare,
  Users,
  Calendar,
  BarChart2,
  MessageSquare,
  Clock,
  Zap,
  Settings,
  Sun,
  Moon,
  Plus,
  Search,
  Code2,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { useTheme } from '../../context/ThemeContext';
import AnimatedList, { type AnimatedListEntry } from './ui/AnimatedList';
import AvatarWithFrame, {
  AVATAR_FRAMES,
  type AvatarFrameId,
} from './AvatarWithFrame';

const SHORTCUT_ROUTES: Record<string, string> = {
  n: '/tasks',
  p: '/projects',
  i: '/mobile/inbox',
  u: '/mobile/people',
  'shift+d': '/dashboard',
  'shift+n': '/capture',
};

interface CommandUser {
  id: string;
  name: string;
  role: string;
  avatar: string;
  frame: AvatarFrameId;
}

interface CommandSearchResult extends AnimatedListEntry {
  id: string;
  title: string;
  description: string;
  meta: string;
  searchText: string;
  action: () => void;
}

function normalizeFrameId(value: unknown): AvatarFrameId {
  if (typeof value === 'string' && AVATAR_FRAMES.some((item) => item.id === value)) {
    return value as AvatarFrameId;
  }
  return 'blue-sparkles';
}

export default function CommandMenu() {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const { theme, setTheme } = useTheme();
  const [searchQuery, setSearchQuery] = useState('');
  const listboxRef = useRef<HTMLDivElement | null>(null);
  const setListboxRef = useCallback((element: HTMLDivElement | null) => {
    listboxRef.current = element;
  }, []);

  const [projects, setProjects] = useState<{ id: string; name: string; status: string }[]>([]);
  const [users, setUsers] = useState<CommandUser[]>([]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        return;
      }

      if (e.key === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((prev) => !prev);
        return;
      }

      const target = e.target;
      const isEditingText =
        target instanceof HTMLElement &&
        (target.isContentEditable || target.matches('input, textarea, select, [role="textbox"]'));
      if (isEditingText || !e.altKey || e.ctrlKey || e.metaKey || e.repeat) {
        return;
      }

      const shortcutKey = `${e.shiftKey ? 'shift+' : ''}${e.key.toLowerCase()}`;
      const shortcutPath = SHORTCUT_ROUTES[shortcutKey];

      if (shortcutPath) {
        e.preventDefault();
        setOpen(false);
        navigate(
          shortcutPath,
          shortcutPath === '/tasks' ? { state: { focusNewTask: true } } : undefined
        );
      }
    };

    const handleOpenTrigger = () => setOpen(true);
    window.addEventListener('open-command-palette', handleOpenTrigger);
    document.addEventListener('keydown', down);

    return () => {
      document.removeEventListener('keydown', down);
      window.removeEventListener('open-command-palette', handleOpenTrigger);
    };
  }, [navigate]);

  useEffect(() => {
    if (!open) return;

    async function fetchData() {
      const { data: projData } = await supabase.from('projects').select('id, name, status').limit(8);
      if (projData) {
        setProjects(
          projData.map((p) => ({
            id: p.id,
            name: p.name,
            status: p.status || 'active',
          }))
        );
      }

      const { data: userData } = await supabase.from('user_profiles').select('*').limit(8);
      if (userData) {
        setUsers(
          userData.map((u) => {
            const row = u as Record<string, unknown>;
            return {
              id: String(row.id || ''),
              name: typeof row.name === 'string' && row.name ? row.name : 'User',
              role: typeof row.role === 'string' && row.role ? row.role : 'Member',
              avatar: typeof row.avatar === 'string' && row.avatar ? row.avatar : '/pfp.jpg',
              frame: normalizeFrameId(row.avatar_frame),
            };
          })
        );
      }
    }
    void fetchData();
  }, [open]);

  useEffect(() => {
    if (!open) setSearchQuery('');
  }, [open]);

  const runCommand = useCallback((action: () => void) => {
    setOpen(false);
    setSearchQuery('');
    action();
  }, []);

  const searchCommands = useMemo<CommandSearchResult[]>(() => [
    {
      id: 'recent-code-studio',
      title: 'Resume In-Browser Code Studio',
      description: 'Recent jump · Active Buffer',
      meta: 'Code',
      icon: <Code2 size={16} className="text-purple-400" />,
      searchText: 'recent jump resume editor',
      action: () => navigate('/code'),
    },
    {
      id: 'recent-sprint-triage',
      title: 'Open Sprint Kanban Triage',
      description: 'Recent jump · Space to peek',
      meta: 'Tasks',
      icon: <CheckSquare size={16} className="text-emerald-400" />,
      searchText: 'recent jump sprint kanban triage task',
      action: () => navigate('/tasks'),
    },
    {
      id: 'recent-api-console',
      title: 'API Console & Webhook Tester',
      description: 'Recent jump · cURL generator',
      meta: 'API',
      icon: <Terminal size={16} className="text-indigo-400" />,
      searchText: 'recent jump api console webhook curl',
      action: () => navigate('/api-playground'),
    },
    {
      id: 'action-toggle-theme',
      title: 'Toggle Theme Mode',
      description: 'Quick action',
      meta: theme === 'dark' ? 'Light mode' : 'Dark mode',
      icon: theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />,
      searchText: 'quick action theme dark light mode',
      action: () => setTheme(theme === 'dark' ? 'light' : 'dark'),
    },
    {
      id: 'action-create-task',
      title: 'Create New Task',
      description: 'Quick action',
      meta: 'Tasks',
      icon: <Plus size={16} />,
      searchText: 'quick action new task create',
      action: () => navigate('/tasks'),
    },
    {
      id: 'nav-dashboard',
      title: 'Dashboard Overview',
      description: 'Navigation',
      meta: 'Dashboard',
      icon: <LayoutGrid size={16} />,
      searchText: 'dashboard overview home',
      action: () => navigate('/dashboard'),
    },
    {
      id: 'nav-sprint-planner',
      title: 'Sprint Planner',
      description: 'Navigation',
      meta: 'Planning',
      icon: <Sparkles size={16} />,
      searchText: 'sprint planner',
      action: () => navigate('/sprint-planner'),
    },
    {
      id: 'nav-projects',
      title: 'Projects',
      description: 'Navigation',
      meta: 'Projects',
      icon: <FolderKanban size={16} />,
      searchText: 'projects',
      action: () => navigate('/projects'),
    },
    {
      id: 'nav-team-chat',
      title: 'Team Chat',
      description: 'Navigation',
      meta: 'Messages',
      icon: <MessageSquare size={16} />,
      searchText: 'team chat messages',
      action: () => navigate('/messages/room_1'),
    },
    {
      id: 'nav-team-directory',
      title: 'Team Directory',
      description: 'Navigation',
      meta: 'People',
      icon: <Users size={16} />,
      searchText: 'team directory members people',
      action: () => navigate('/team'),
    },
    {
      id: 'nav-calendar',
      title: 'Calendar',
      description: 'Navigation',
      meta: 'Calendar',
      icon: <Calendar size={16} />,
      searchText: 'calendar events',
      action: () => navigate('/calendar'),
    },
    {
      id: 'nav-analytics',
      title: 'Analytics',
      description: 'Navigation',
      meta: 'Reports',
      icon: <BarChart2 size={16} />,
      searchText: 'analytics reports',
      action: () => navigate('/analytics'),
    },
    {
      id: 'nav-timesheets',
      title: 'Timesheets',
      description: 'Navigation',
      meta: 'Time tracking',
      icon: <Clock size={16} />,
      searchText: 'timesheets time tracking',
      action: () => navigate('/timesheets'),
    },
    {
      id: 'nav-automations',
      title: 'Automations',
      description: 'Navigation',
      meta: 'Workflows',
      icon: <Zap size={16} />,
      searchText: 'automations workflows',
      action: () => navigate('/automations'),
    },
    {
      id: 'nav-settings',
      title: 'Settings',
      description: 'Navigation',
      meta: 'Preferences',
      icon: <Settings size={16} />,
      searchText: 'settings preferences',
      action: () => navigate('/settings'),
    },
    ...projects.map((project) => ({
      id: `project-${project.id}`,
      title: project.name,
      description: `Project · ${project.status}`,
      meta: 'Project',
      icon: <FolderKanban size={16} className="text-indigo-500" />,
      searchText: `project ${project.name} ${project.status} ${project.id}`,
      action: () => navigate(`/projects/${project.id}`),
    })),
    ...users.map((person) => ({
      id: `person-${person.id}`,
      title: person.name,
      description: `Team member · ${person.role}`,
      meta: 'People',
      icon: (
        <AvatarWithFrame
          src={person.avatar || '/pfp.jpg'}
          alt=""
          shape="circle"
          frame={person.frame}
          size={36}
        />
      ),
      searchText: `person team member ${person.name} ${person.role}`,
      action: () => navigate(`/profile/${person.id}`),
    })),
  ], [navigate, projects, setTheme, theme, users]);

  const filteredCommands = useMemo(() => {
    const terms = searchQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return searchCommands;
    return searchCommands.filter((command) => {
      const searchable = `${command.title} ${command.description} ${command.meta} ${command.searchText}`.toLowerCase();
      return terms.every((term) => searchable.includes(term));
    });
  }, [searchCommands, searchQuery]);

  const handleSearchKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' && filteredCommands.length > 0) {
      event.preventDefault();
      listboxRef.current?.focus();
    } else if (event.key === 'Enter' && filteredCommands[0]) {
      event.preventDefault();
      runCommand(filteredCommands[0].action);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-150">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Global search"
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl dark:border-gray-700 dark:bg-gray-800"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-gray-200 px-4 dark:border-gray-700">
          <Search className="shrink-0 text-gray-400" size={18} />
          <input
            autoFocus
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            onKeyDown={handleSearchKeyDown}
            aria-label="Search projects, people, and pages"
            aria-autocomplete="list"
            placeholder="Type a command or jump to projects, people, views..."
            className="w-full bg-transparent py-4 text-sm text-gray-900 outline-none placeholder:text-gray-400 dark:text-white"
          />
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close search"
            title="Close search"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-gray-200 bg-gray-100 text-gray-500 transition-colors hover:bg-gray-200 hover:text-gray-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-300 dark:hover:bg-gray-600 dark:hover:text-white"
          >
            <X size={15} />
          </button>
        </div>

        <div className="p-3">
          {filteredCommands.length ? (
            <AnimatedList
              items={filteredCommands}
              onItemSelect={(_, index) => {
                const result = filteredCommands[index];
                if (result) runCommand(result.action);
              }}
              initialSelectedIndex={filteredCommands.length ? 0 : -1}
              selectOnHover
              enableArrowNavigation
              animation="slide"
              stagger={0.025}
              showGradients
              displayScrollbar
              frame
              theme={theme === 'dark' ? 'dark' : 'light'}
              accentColor="var(--app-accent)"
              width="100%"
              maxHeight="min(52vh, 360px)"
              listboxRef={setListboxRef}
              label="Search results"
            />
          ) : (
            <p className="py-10 text-center text-sm text-gray-400">
              No matching commands or results found.
            </p>
          )}
        </div>

        <div className="space-y-2 border-t border-gray-100 bg-gray-50/50 p-3 text-[11px] text-gray-400 dark:border-gray-700/60 dark:bg-gray-900/50">
          <div className="flex items-center justify-between">
            <span>Use arrow keys to navigate</span>
            <span>Enter to select</span>
          </div>
          <p className="leading-relaxed">
            Shortcuts: Alt+N new task · Alt+P projects · Alt+I inbox · Alt+U people · Alt+Shift+D dashboard · Alt+Shift+N capture
          </p>
        </div>
      </div>
    </div>
  );
}