import {
  useCallback,
  useEffect,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import {
  Users, FolderKanban, CheckSquare, Activity,
  ArrowUpRight, ArrowDownRight, UserPlus, Camera
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { supabase } from '../../lib/supabaseClient';
import { useTheme } from '../../context/ThemeContext';
import { useOnlineUsers } from '../../hooks/useOnlineUsers';
import CreateProjectModal from '../components/CreateProjectModal';
import ProjectInviteModal from '../components/ProjectInviteModal';
import Counter from '../components/ui/Counter';
import SpotlightCard from '../components/ui/SpotlightCard';
import StatusMark from '../components/ui/StatusMark';
import GradientWaves from '../components/ui/GradientWaves';

interface ActivityItem {
  id: string;
  title: string;
  status: string;
  created_at: string;
}

export default function Dashboard() {
  const { reduceMotion, theme, themeMode } = useTheme();
  const isAquaTheme = themeMode === 'aqua-dark';
  const onlineUserIds = useOnlineUsers();

  const [stats, setStats] = useState({
    totalProjects: 0,
    activeProjects: 0,
    newProjectsInWindow: 0,
    totalUsers: 0,
    totalTasks: 0,
    completedTasks: 0,
    completionRate: 0,
  });

  const [recentActivity, setRecentActivity] = useState<ActivityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isProjectModalOpen, setIsProjectModalOpen] = useState(false);
  const [isAddMemberModalOpen, setIsAddMemberModalOpen] = useState(false);
  const [activityWindowDays, setActivityWindowDays] = useState(7);

  const fetchData = useCallback(async (windowDays: number) => {
    try {
      const windowStart = new Date();
      windowStart.setDate(windowStart.getDate() - windowDays);

      const { data: projects, error: projectsError } = await supabase
        .from('projects')
        .select('id, created_at, status');
      if (projectsError) throw projectsError;

      const activeProjects = projects?.filter(p => p.status === 'active').length || 0;
      const newProjectsInWindow = projects?.filter(p => p.created_at && new Date(p.created_at) >= windowStart).length || 0;

      const { data: users, error: usersError } = await supabase
        .from('user_profiles')
        .select('id');
      if (usersError) throw usersError;

      const totalUsers = users?.length || 0;

      const { data: tasks, error: tasksError } = await supabase
        .from('tasks')
        .select('id, status, created_at');
      if (tasksError) throw tasksError;

      const tasksInWindow = tasks?.filter(t => t.created_at && new Date(t.created_at) >= windowStart) || [];
      const totalTasks = tasksInWindow.length;
      const completedTasks = tasksInWindow.filter(t => t.status === 'done').length;
      const completionRate = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

      setStats({
        totalProjects: projects?.length || 0,
        activeProjects,
        newProjectsInWindow,
        totalUsers,
        totalTasks,
        completedTasks,
        completionRate,
      });

      const { data: recentTasks, error: recentTasksError } = await supabase
        .from('tasks')
        .select('id, title, status, created_at')
        .gte('created_at', windowStart.toISOString())
        .order('created_at', { ascending: false })
        .limit(5);
      if (recentTasksError) throw recentTasksError;

      if (recentTasks) {
        setRecentActivity(
          recentTasks.map(t => ({
            id: t.id,
            title: t.title,
            status: t.status || 'todo',
            created_at: t.created_at || new Date().toISOString(),
          }))
        );
      }
      setLoadError(null);
    } catch (error) {
      console.error('Error fetching dashboard data:', error);
      setLoadError('Dashboard data could not be refreshed. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchData(activityWindowDays);

    // Listen to real-time changes on tasks and projects to keep counts live
    const channel = supabase
      .channel('dashboard_realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks' }, () => {
        void fetchData(activityWindowDays);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'projects' }, () => {
        void fetchData(activityWindowDays);
      })
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [activityWindowDays, fetchData]);

  const onlineUsersCount = onlineUserIds.size;

  return (
    <div className={`dashboard-overview relative p-6 md:p-8 space-y-6 max-w-7xl mx-auto ${isAquaTheme ? 'aqua-glass-page' : ''}`}>
      <GradientWaves
        horizonColor={theme === 'dark' ? '#0b1220' : '#dbeafe'}
        waveColor={theme === 'dark' ? '#334155' : '#93c5fd'}
        crestColor={theme === 'dark' ? '#4f46e5' : '#2563eb'}
        backgroundColor={theme === 'dark' ? '#070b14' : '#f8fafc'}
        lightMode={theme === 'light'}
        speed={0.18}
        amplitude={0.22}
        waveScale={1.1}
        swell={0.18}
        turbulence={0.12}
        tilt={0.08}
        zoom={1.05}
        height={0.42}
        fogDepth={0.24}
        relief={0.2}
        sheen={0.32}
        brightness={0.82}
        opacity={0.16}
        grain={0.08}
        quality="medium"
        intro
        mouseInteraction={!reduceMotion}
        paused={reduceMotion}
        className="pointer-events-none absolute inset-x-0 top-0 h-80 -z-10"
      />
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold text-gray-900 dark:text-white tracking-tight">
            Dashboard Overview
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            Welcome back! Here's what's happening across your workspace.
          </p>
        </div>
        <label className="flex items-center gap-2 text-xs font-medium text-gray-600 dark:text-gray-300">
          Activity window
          <select
            aria-label="Activity date range"
            value={activityWindowDays}
            onChange={(event) => setActivityWindowDays(Number(event.target.value))}
            className="min-h-10 rounded-xl border border-gray-200 bg-white px-3 text-sm text-gray-900 shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
          >
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
          </select>
        </label>
      </div>

      {loadError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50/80 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-300"
        >
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => void fetchData(activityWindowDays)}
            className="rounded-lg px-3 py-1.5 font-semibold hover:bg-rose-100 dark:hover:bg-rose-900/40"
          >
            Retry
          </button>
        </div>
      )}

      {/* Real Dynamic Stats Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Active Projects"
          value={loading ? '...' : stats.activeProjects}
          to="/projects"
          icon={<FolderKanban className="text-indigo-600 dark:text-indigo-400" size={22} />}
          trend={stats.newProjectsInWindow > 0 ? `+${stats.newProjectsInWindow} / ${activityWindowDays}d` : `No new / ${activityWindowDays}d`}
          trendUp={stats.newProjectsInWindow > 0}
          reduceMotion={reduceMotion}
          theme={theme}
        />

        <StatCard
          title="Team Members"
          value={loading ? '...' : stats.totalUsers}
          to="/team"
          icon={<Users className="text-emerald-600 dark:text-emerald-400" size={22} />}
          trend={`${onlineUsersCount} online`}
          trendUp={onlineUsersCount > 0}
          reduceMotion={reduceMotion}
          theme={theme}
        />

        <StatCard
          title={`Tasks · ${activityWindowDays}d`}
          value={loading ? '...' : stats.totalTasks}
          to="/tasks"
          icon={<CheckSquare className="text-blue-600 dark:text-blue-400" size={22} />}
          trend={`Created in ${activityWindowDays}d`}
          trendUp={stats.totalTasks > 0}
          reduceMotion={reduceMotion}
          theme={theme}
        />

        <StatCard
          title="Completion Rate"
          value={loading ? '...' : `${stats.completionRate}%`}
          to="/tasks"
          icon={<Activity className="text-purple-600 dark:text-purple-400" size={22} />}
          trend={`${stats.completedTasks}/${stats.totalTasks} done`}
          trendUp={stats.completionRate >= 50}
          reduceMotion={reduceMotion}
          theme={theme}
        />
      </div>

      {!loading && stats.totalProjects === 0 && stats.totalTasks === 0 && (
        <section className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50 to-white p-5 dark:border-indigo-900/60 dark:from-indigo-950/30 dark:to-gray-900 sm:p-6" aria-labelledby="workspace-setup-heading">
          <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="mb-1 text-[11px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-300">A quick start</p>
              <h2 id="workspace-setup-heading" className="text-lg font-bold text-gray-900 dark:text-white">Set up your workspace</h2>
              <p className="mt-1 max-w-2xl text-sm text-gray-600 dark:text-gray-300">
                Create a project, add your first task, then start a conversation with your team. Nothing is added until you choose an action.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setIsProjectModalOpen(true)}
                className="min-h-10 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition-colors hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
              >
                Create a project
              </button>
              <Link
                to="/tasks"
                className="inline-flex min-h-10 items-center rounded-xl border border-gray-200 bg-white px-4 py-2 text-xs font-bold text-gray-700 transition-colors hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700"
              >
                Add a task
              </Link>
              <Link
                to="/messages"
                className="inline-flex min-h-10 items-center rounded-xl border border-gray-200 bg-white px-4 py-2 text-xs font-bold text-gray-700 transition-colors hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700"
              >
                Open team chat
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* Activity & Quick Actions */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        {/* Real Activity Stream */}
        <div
          role="region"
          aria-label="Recent task activity"
          data-aqua-surface
          className="dashboard-panel max-h-[min(32rem,calc(100dvh-12rem))] min-h-0 w-full min-w-0 overflow-y-auto overscroll-contain bg-white dark:bg-gray-800 p-6 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-sm"
        >
          <div>
            <h3 className="font-bold text-gray-900 dark:text-white mb-4">Recently Created Tasks</h3>

            {loading ? (
              <div className="space-y-4">
                {[1, 2, 3].map(i => (
                  <div key={i} className="h-12 bg-gray-100 dark:bg-gray-700/60 rounded-xl animate-pulse" />
                ))}
              </div>
            ) : recentActivity.length === 0 ? (
              <div className="text-center py-8 text-gray-500 dark:text-gray-400 text-sm">
                <p>No tasks yet. Create your first task to get started.</p>
                <Link
                  to="/tasks"
                  className="mt-3 inline-flex min-h-10 items-center rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2 text-xs font-semibold text-indigo-700 transition-colors hover:bg-indigo-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300 dark:hover:bg-indigo-900/50"
                >
                  Open My Tasks
                </Link>
              </div>
            ) : (
              <div className="space-y-3.5">
                {recentActivity.map(item => (
                  <Link
                    key={item.id}
                    to={`/tasks?taskId=${encodeURIComponent(item.id)}`}
                    aria-label={`Open task: ${item.title}`}
                    className="flex items-center gap-3.5 rounded-xl text-sm group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-gray-800"
                  >
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted">
                      <StatusMark
                        status={item.status === 'done' ? 'done' : 'running'}
                        label={item.status === 'done' ? 'Completed' : 'In progress'}
                        size={22}
                        color="var(--app-accent)"
                        doneColor="#10b981"
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-gray-900 dark:text-white font-medium truncate">
                        Task created:{' '}
                        <span className="text-gray-600 dark:text-gray-300 font-normal">{item.title}</span>
                      </p>
                      <p className="text-[11px] text-gray-400 capitalize">
                        Current status: {item.status} • Created {item.created_at ? new Date(item.created_at).toLocaleDateString() : 'Unknown date'}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Action Panel */}
        <div className="dashboard-spotlight h-fit w-full min-w-0 self-start bg-gradient-to-br from-indigo-600 to-purple-700 p-6 rounded-2xl text-white shadow-lg">
          <div>
            <h3 className="font-bold text-xl mb-2">Ready to ship?</h3>
            <p className="text-indigo-100 text-sm mb-6 leading-relaxed">
              Create a new project workspace or allocate tasks to streamline delivery across your team.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              to="/capture"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white lg:hidden"
            >
              <Camera size={14} />
              Quick Capture
            </Link>
            <button
              type="button"
              onClick={() => setIsProjectModalOpen(true)}
              className="bg-white text-indigo-600 px-4 py-2.5 rounded-xl text-xs font-bold shadow-sm hover:bg-gray-50 transition-colors"
            >
              + New Project
            </button>
            <button
              type="button"
              onClick={() => setIsAddMemberModalOpen(true)}
              className="bg-indigo-500/50 hover:bg-indigo-500/70 border border-white/20 text-white px-4 py-2.5 rounded-xl text-xs font-bold backdrop-blur-sm transition-colors flex items-center gap-1.5"
            >
              <UserPlus size={14} />
              <span>Invite Team</span>
            </button>
          </div>
        </div>
      </div>

      <CreateProjectModal
        isOpen={isProjectModalOpen}
        onClose={() => setIsProjectModalOpen(false)}
        onProjectCreated={() => {
          void fetchData(activityWindowDays);
        }}
      />

      <ProjectInviteModal
        isOpen={isAddMemberModalOpen}
        onClose={() => setIsAddMemberModalOpen(false)}
        onAccessGranted={() => {
          void fetchData(activityWindowDays);
        }}
      />
    </div>
  );
}

interface StatCardProps {
  title: string;
  value: string | number;
  icon: ReactNode;
  trend: string;
  trendUp: boolean;
  to: string;
  reduceMotion: boolean;
  theme: 'light' | 'dark';
}

function StatCard({
  title,
  value,
  icon,
  trend,
  trendUp,
  to,
  reduceMotion,
  theme,
}: StatCardProps) {
  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (
      reduceMotion ||
      event.pointerType !== 'mouse' ||
      document.documentElement.classList.contains('reduce-motion') ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    const bounds = event.currentTarget.getBoundingClientRect();
    const horizontalOffset = (event.clientX - bounds.left) / bounds.width - 0.5;
    const verticalOffset = (event.clientY - bounds.top) / bounds.height - 0.5;
    event.currentTarget.style.setProperty('--card-tilt-x', `${-verticalOffset * 5}deg`);
    event.currentTarget.style.setProperty('--card-tilt-y', `${horizontalOffset * 5}deg`);
  };

  const resetTilt = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.currentTarget.style.setProperty('--card-tilt-x', '0deg');
    event.currentTarget.style.setProperty('--card-tilt-y', '0deg');
  };

  return (
    <Link
      to={to}
      aria-label={`${title}: ${value}. Open related page`}
      className="block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-gray-900"
    >
    <SpotlightCard
      data-aqua-surface
      onPointerMove={handlePointerMove}
      onPointerLeave={resetTilt}
      theme={theme}
      spotlightColor={theme === 'dark' ? '#4f46e5' : '#2563eb'}
      intensity={0.16}
      spotlightSize={220}
      borderGlow={0.65}
      ambient
      className="dashboard-stat-card h-full p-5 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-sm transition-all hover:shadow-md"
    >
      <div className="flex justify-between items-start mb-4">
        <div className="p-2.5 bg-gray-50 dark:bg-gray-700/50 rounded-xl">
          {icon}
        </div>
        <div
          className={`flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full border ${
            trendUp
              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800'
              : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-600'
          }`}
        >
          {trendUp ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
          <span>{trend}</span>
        </div>
      </div>
      <h3 className="text-gray-500 dark:text-gray-400 text-xs font-semibold uppercase tracking-wider">{title}</h3>
      <p className="text-2xl font-bold tabular-nums text-gray-900 dark:text-white mt-1">
        <AnimatedMetric value={value} reduceMotion={reduceMotion} />
      </p>
    </SpotlightCard>
    </Link>
  );
}

function AnimatedMetric({ value, reduceMotion }: { value: string | number; reduceMotion: boolean }) {
  const rawValue = String(value);
  const match = /^(-?\d+)(.*)$/.exec(rawValue);
  const target = match ? Number(match[1]) : null;
  const suffix = match?.[2] ?? '';
  if (target === null) return <>{value}</>;
  return (
    <Counter
      value={target}
      duration={reduceMotion ? 0 : 0.56}
      suffix={suffix}
      direction="up"
      motionBlur={!reduceMotion}
      intro={!reduceMotion}
      fontSize="inherit"
      fontWeight="inherit"
      textColor="currentColor"
      tabular
      className="inline-flex"
    />
  );
}