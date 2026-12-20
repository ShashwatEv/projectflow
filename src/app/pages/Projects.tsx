import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FolderKanban,
  Plus,
  ArrowRight,
  MoreVertical,
  Trash2,
  Loader2,
  Search,
  Code2,
  Sparkles,
  Github,
  CheckCircle2,
  PauseCircle,
  PlayCircle,
  Lock,
  LayoutGrid,
  List,
  Columns3,
  CalendarDays,
  Milestone,
  Target,
} from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { useAccentTheme } from '../../lib/useAccentTheme';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { ALL_TEAMS_SCOPE, useWorkspace } from '../../context/WorkspaceContext';
import { isRecordInTeamScope } from '../../lib/teamScope';
import { toast } from 'sonner';
import { recordAuditLog } from '../../lib/auditLogger';
import { isUserVerified } from '../../lib/constants';
import Folder from '../components/ui/Folder';
import AnimatedContent from '../components/ui/AnimatedContent';
import SpotlightCard from '../components/ui/SpotlightCard';
import ElectricBorder from '../components/ui/ElectricBorder';

interface Project {
  id: string;
  name: string;
  description?: string;
  status: 'active' | 'completed' | 'on_hold';
  progress?: number;
  created_at: string;
  due_date?: string | null;
  owner_id?: string;
  team_id?: string | null;
  organization_id?: string | null;
  github_repo?: string;
  owner?: {
    name?: string;
    avatar?: string;
  };
}

interface ProjectMilestone {
  id: string;
  project_id: string;
  title: string;
  due_date: string | null;
  status: 'planned' | 'in_progress' | 'complete';
}

interface SprintGoal {
  id: string;
  project_id: string;
  title: string;
  goal: string | null;
  target_date: string | null;
}

interface RawProjectRow {
  id: string;
  name: string;
  description?: string | null;
  status?: string | null;
  progress?: number | null;
  created_at?: string | null;
  due_date?: string | null;
  owner_id?: string | null;
  team_id?: string | null;
  organization_id?: string | null;
  github_repo?: string | null;
}

function parseProjectDate(value: string) {
  return new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00` : value);
}

function formatProjectDate(value: string) {
  return parseProjectDate(value).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

const FOLDER_COLORS = {
  indigo: '#6366f1',
  rose: '#f43f5e',
  orange: '#f97316',
  emerald: '#10b981',
  blue: '#3b82f6',
  purple: '#a855f7',
} as const;

export default function Projects() {
  const navigate = useNavigate();
  const theme = useAccentTheme();
  const { themeMode, theme: resolvedTheme } = useTheme();
  const isAquaTheme = themeMode === 'aqua-dark';
  const folderTheme = themeMode === 'light' ? 'light' : 'dark';
  const folderColor = FOLDER_COLORS[theme.accent];
  const { user: currentUser, session } = useAuth();
  const {
    selectedTeamId,
    canViewAllTeams,
    activeTeam,
    activeOrganization,
    teams,
  } = useWorkspace();

  const isVerified = isUserVerified(currentUser, session);

  const [projects, setProjects] = useState<Project[]>([]);
  const [milestones, setMilestones] = useState<ProjectMilestone[]>([]);
  const [sprintGoals, setSprintGoals] = useState<SprintGoal[]>([]);
  const [roadmapError, setRoadmapError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'completed' | 'on_hold'>('all');
  const [ownerFilter, setOwnerFilter] = useState('');
  const [dueDateFilter, setDueDateFilter] = useState<'all' | 'overdue' | 'upcoming' | 'unscheduled'>('all');
  const [viewMode, setViewMode] = useState<'grid' | 'board' | 'list' | 'roadmap'>(() => {
    if (typeof window === 'undefined') return 'grid';
    const savedView = localStorage.getItem('pf_projects_view');
    return savedView === 'board' || savedView === 'list' || savedView === 'roadmap'
      ? savedView
      : 'grid';
  });

  // Creation Modal State
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [newProjectDesc, setNewProjectDesc] = useState('');
  const [newProjectRepo, setNewProjectRepo] = useState('');
  const [creating, setCreating] = useState(false);

  // Active Context Menu State
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);
  const projectsDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const roadmapDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchProjects = useCallback(async () => {
    try {
      const { data: projectData, error: projectError } = await supabase
        .from('projects')
        .select('*')
        .order('created_at', { ascending: false });

      if (projectError) throw projectError;

      const { data: userData } = await supabase
        .from('user_profiles')
        .select('id, name, avatar');

      const userMap = new Map((userData || []).map((u) => [u.id, u]));

      const merged: Project[] = ((projectData || []) as RawProjectRow[]).map((p) => {
        const ownerUser = p.owner_id ? userMap.get(p.owner_id) : undefined;
        return {
          id: p.id,
          name: p.name,
          description: p.description ?? undefined,
          status: (['active', 'completed', 'on_hold'].includes(p.status || '')
            ? p.status
            : 'active') as Project['status'],
          progress: p.progress ?? 0,
          created_at: p.created_at || new Date().toISOString(),
          due_date: p.due_date,
          owner_id: p.owner_id ?? undefined,
          team_id: p.team_id ?? null,
          organization_id: p.organization_id ?? null,
          github_repo: p.github_repo ?? undefined,
          owner: ownerUser
            ? { name: ownerUser.name ?? undefined, avatar: ownerUser.avatar ?? undefined }
            : undefined,
        };
      });

      setProjects(merged);
    } catch (err: unknown) {
      console.error('Error fetching projects:', err);
      toast.error('Failed to load projects');
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchRoadmap = useCallback(async () => {
    const [milestonesResult, sprintsResult] = await Promise.all([
      supabase
        .from('project_milestones')
        .select('id, project_id, title, due_date, status')
        .order('due_date', { ascending: true }),
      supabase
        .from('sprints')
        .select('id, project_id, title, goal, target_date')
        .order('target_date', { ascending: true }),
    ]);
    setRoadmapError(Boolean(milestonesResult.error || sprintsResult.error));

    if (milestonesResult.error) {
      console.error('Could not load roadmap milestones:', milestonesResult.error);
      setMilestones([]);
    } else {
      setMilestones((milestonesResult.data || []) as ProjectMilestone[]);
    }

    if (sprintsResult.error) {
      console.error('Could not load sprint goals for roadmap:', sprintsResult.error);
      setSprintGoals([]);
    } else {
      setSprintGoals((sprintsResult.data || []) as SprintGoal[]);
    }
  }, []);

  useEffect(() => {
    void fetchProjects();
    void fetchRoadmap();

    const scheduleProjectsRefresh = () => {
      if (projectsDebounceRef.current) clearTimeout(projectsDebounceRef.current);
      projectsDebounceRef.current = setTimeout(() => {
        void fetchProjects();
      }, 200);
    };

    const scheduleRoadmapRefresh = () => {
      if (roadmapDebounceRef.current) clearTimeout(roadmapDebounceRef.current);
      roadmapDebounceRef.current = setTimeout(() => {
        void fetchRoadmap();
      }, 200);
    };

    const projectsChannel = supabase
      .channel('projects_live')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'projects' },
        scheduleProjectsRefresh
      )
      .subscribe();

    const roadmapChannel = supabase
      .channel('project_roadmap_live')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'project_milestones' },
        scheduleRoadmapRefresh
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'sprints' },
        scheduleRoadmapRefresh
      )
      .subscribe();

    return () => {
      if (projectsDebounceRef.current) clearTimeout(projectsDebounceRef.current);
      if (roadmapDebounceRef.current) clearTimeout(roadmapDebounceRef.current);
      void supabase.removeChannel(projectsChannel);
      void supabase.removeChannel(roadmapChannel);
    };
  }, [fetchProjects, fetchRoadmap]);

  useEffect(() => {
    localStorage.setItem('pf_projects_view', viewMode);
  }, [viewMode]);

  useEffect(() => {
    if (!activeMenuId) return;
    const handleOutsideClick = () => setActiveMenuId(null);
    window.addEventListener('click', handleOutsideClick);
    return () => window.removeEventListener('click', handleOutsideClick);
  }, [activeMenuId]);

  const teamScopedProjects = projects.filter((p) => {
    if (canViewAllTeams && selectedTeamId === ALL_TEAMS_SCOPE) {
      return true;
    }
    if (teams.length === 0) {
      return true;
    }
    return isRecordInTeamScope(
      { team_id: p.team_id, organization_id: p.organization_id },
      {
        selectedTeamId,
        canViewAllTeams,
        includeUnassigned: !p.team_id && p.owner_id === currentUser?.id,
      }
    );
  });

  const handleOpenCreateModal = () => {
    if (!isVerified) {
      const ownedProjects = teamScopedProjects.filter((p) => p.owner_id === currentUser?.id);
      if (ownedProjects.length >= 1) {
        toast.error('Verification Required', {
          description:
            'Unverified accounts are limited to 1 project container. Please verify your email to unlock unlimited projects.',
          action: {
            label: 'Verify Now',
            onClick: () => navigate('/settings'),
          },
        });
        return;
      }
    }

    setIsCreateModalOpen(true);
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjectName.trim()) return;

    setCreating(true);
    try {
      const { data: authData } = await supabase.auth.getUser();
      const currentUserId = authData?.user?.id;
      const targetTeamId =
        selectedTeamId !== ALL_TEAMS_SCOPE ? selectedTeamId : activeTeam?.id || null;

      const insertPayload: Record<string, unknown> = {
        name: newProjectName.trim(),
        description: newProjectDesc.trim(),
        github_repo: newProjectRepo.trim() || null,
        status: 'active',
        progress: 0,
        owner_id: currentUserId,
      };
      if (targetTeamId) insertPayload.team_id = targetTeamId;
      if (activeOrganization?.id) insertPayload.organization_id = activeOrganization.id;

      const { data, error } = await supabase
        .from('projects')
        .insert(insertPayload as never)
        .select()
        .single();

      if (error) throw error;

      await recordAuditLog(`Created project "${newProjectName.trim()}"`, 'projects', {
        repo: newProjectRepo.trim() || null,
        projectId: data?.id,
        teamId: targetTeamId,
      });

      toast.success('Project created successfully!');
      setIsCreateModalOpen(false);
      setNewProjectName('');
      setNewProjectDesc('');
      setNewProjectRepo('');
      void fetchProjects();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to create project');
    } finally {
      setCreating(false);
    }
  };

  const handleStatusChange = async (projectId: string, newStatus: Project['status']) => {
    try {
      const { error } = await supabase
        .from('projects')
        .update({ status: newStatus })
        .eq('id', projectId);

      if (error) throw error;
      toast.success(`Project marked as ${newStatus.replace('_', ' ')}`);
      void fetchProjects();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to update status');
    } finally {
      setActiveMenuId(null);
    }
  };

  const handleDeleteProject = async (projectId: string) => {
    if (!isVerified) {
      toast.error('Verification Required', {
        description: 'You must verify your email address before deleting projects.',
        action: {
          label: 'Verify Now',
          onClick: () => navigate('/settings'),
        },
      });
      return;
    }

    if (!confirm('Are you sure you want to delete this project? All associated tasks will be removed.')) {
      return;
    }

    try {
      const { error } = await supabase.from('projects').delete().eq('id', projectId);

      if (error) throw error;
      toast.success('Project deleted successfully');
      setProjects((prev) => prev.filter((p) => p.id !== projectId));
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete project');
    } finally {
      setActiveMenuId(null);
    }
  };

  const filteredProjects = teamScopedProjects.filter((p) => {
    const matchesSearch =
      p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (p.description && p.description.toLowerCase().includes(searchQuery.toLowerCase())) ||
      (p.github_repo && p.github_repo.toLowerCase().includes(searchQuery.toLowerCase()));
    const matchesFilter = statusFilter === 'all' || p.status === statusFilter;
    const matchesOwner =
      !ownerFilter || (ownerFilter === 'unassigned' ? !p.owner_id : p.owner_id === ownerFilter);
    const dueDate = p.due_date ? parseProjectDate(p.due_date) : null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const matchesDueDate =
      dueDateFilter === 'all' ||
      (dueDateFilter === 'unscheduled' && !dueDate) ||
      (dueDateFilter === 'overdue' && dueDate && dueDate < today && p.status !== 'completed') ||
      (dueDateFilter === 'upcoming' &&
        dueDate &&
        dueDate >= today &&
        dueDate.getTime() <= today.getTime() + 14 * 86_400_000);
    return matchesSearch && matchesFilter && matchesOwner && matchesDueDate;
  });

  const ownerOptions = Array.from(
    teamScopedProjects.reduce((owners, project) => {
      if (project.owner_id) owners.set(project.owner_id, project.owner?.name || 'Workspace');
      return owners;
    }, new Map<string, string>())
  );
  const projectStatuses: Project['status'][] = ['active', 'on_hold', 'completed'];
  const activeCount = teamScopedProjects.filter((p) => p.status === 'active').length;
  const completedCount = teamScopedProjects.filter((p) => p.status === 'completed').length;
  const filteredProjectIds = new Set(filteredProjects.map((project) => project.id));
  const roadmapItems = [
    ...filteredProjects
      .filter((project) => project.due_date)
      .map((project) => ({
        id: `project-${project.id}`,
        projectId: project.id,
        projectName: project.name,
        title: 'Project deadline',
        details: project.description || '',
        date: project.due_date || null,
        status: project.status === 'completed' ? 'complete' : 'planned',
        kind: 'deadline' as const,
      })),
    ...milestones
      .filter((milestone) => filteredProjectIds.has(milestone.project_id))
      .map((milestone) => ({
        id: `milestone-${milestone.id}`,
        projectId: milestone.project_id,
        projectName:
          filteredProjects.find((project) => project.id === milestone.project_id)?.name || 'Project',
        title: milestone.title,
        details: '',
        date: milestone.due_date,
        status: milestone.status,
        kind: 'milestone' as const,
      })),
    ...sprintGoals
      .filter((sprint) => filteredProjectIds.has(sprint.project_id) && sprint.goal?.trim())
      .map((sprint) => ({
        id: `sprint-${sprint.id}`,
        projectId: sprint.project_id,
        projectName:
          filteredProjects.find((project) => project.id === sprint.project_id)?.name || 'Project',
        title: sprint.title,
        details: sprint.goal || '',
        date: sprint.target_date,
        status: 'planned',
        kind: 'goal' as const,
      })),
  ].sort((a, b) => {
    if (!a.date) return b.date ? 1 : 0;
    if (!b.date) return -1;
    return parseProjectDate(a.date).getTime() - parseProjectDate(b.date).getTime();
  });
  const avgProgress =
    teamScopedProjects.length > 0
      ? Math.round(
          teamScopedProjects.reduce((acc, curr) => acc + (curr.progress || 0), 0) /
            teamScopedProjects.length
        )
      : 0;

  return (
    <div className={`mx-auto max-w-7xl space-y-8 p-6 text-gray-900 animate-in fade-in duration-300 dark:text-gray-200 md:p-8 ${isAquaTheme ? 'aqua-glass-page' : ''}`}>
      {/* Top Header */}
      <AnimatedContent
        trigger="mount"
        distance={24}
        duration={0.55}
        blur={4}
        className="block"
      >
      <div className="flex flex-col justify-between gap-4 border-b border-gray-200 pb-6 dark:border-gray-800 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <div
            className={`rounded-2xl border p-3 shadow-sm ${theme.bgSubtle} ${theme.textAccent} ${theme.borderAccent}/30`}
          >
            <FolderKanban size={26} />
          </SpotlightCard>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-extrabold tracking-tight text-gray-900 dark:text-white">
                Projects Workspace
              </h1>
              {(activeTeam || (canViewAllTeams && selectedTeamId === ALL_TEAMS_SCOPE)) && (
                <span className="rounded-full border border-gray-200 bg-gray-100 px-2.5 py-0.5 text-xs font-semibold text-gray-700 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300">
                  {selectedTeamId === ALL_TEAMS_SCOPE && canViewAllTeams
                    ? 'All Teams'
                    : activeTeam?.name}
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
              {canViewAllTeams && selectedTeamId === ALL_TEAMS_SCOPE
                ? 'Manage branches, automate sprints, and track milestones across all teams.'
                : activeTeam
                ? `Manage branches, automate sprints, and track milestones for ${activeTeam.name}.`
                : 'Manage branches, automate sprints, and track milestones across your software portfolio.'}
            </p>
          </div>
        </div>

        <ElectricBorder
          color={folderColor}
          glowColor={folderColor}
          speed={0.45}
          chaos={0.18}
          spread={0.65}
          thickness={1.1}
          strands={3}
          glow={0.28}
          intensity={0.65}
          arcs={2}
          flicker={0.06}
          borderRadius={12}
          active
          intro
          interactive
          cursorRadius={90}
          theme={resolvedTheme}
          className="rounded-xl"
        >
          <button
            type="button"
            onClick={handleOpenCreateModal}
            className={`flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold shadow-md transition-all active:scale-95 ${theme.btnPrimary}`}
          >
            <Plus size={16} />
            <span>New Project</span>
            {!isVerified && <Lock size={12} className="ml-0.5 opacity-75" />}
          </button>
        </ElectricBorder>
      </div>
      </AnimatedContent>

      {/* KPI Metrics Ribbon */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div data-aqua-surface className="flex items-center justify-between rounded-2xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-800 dark:bg-[#161b22]">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
              Active Projects
            </span>
            <h3 className="mt-1 text-2xl font-black text-gray-900 dark:text-white">{activeCount}</h3>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-2.5 text-emerald-500 dark:border-emerald-800/40 dark:bg-emerald-950/40">
            <PlayCircle size={20} />
          </div>
        </div>

        <div data-aqua-surface className="flex items-center justify-between rounded-2xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-800 dark:bg-[#161b22]">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
              Completed
            </span>
            <h3 className="mt-1 text-2xl font-black text-gray-900 dark:text-white">
              {completedCount}
            </h3>
          </div>
          <div className="rounded-xl border border-blue-200 bg-blue-50 p-2.5 text-blue-500 dark:border-blue-800/40 dark:bg-blue-950/40">
            <CheckCircle2 size={20} />
          </div>
        </div>

        <div data-aqua-surface className="flex items-center justify-between rounded-2xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-800 dark:bg-[#161b22]">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
              Avg Progress
            </span>
            <h3 className="mt-1 text-2xl font-black text-gray-900 dark:text-white">
              {avgProgress}%
            </h3>
          </div>
          <div
            className={`rounded-xl border p-2.5 ${theme.bgSubtle} ${theme.textAccent} ${theme.borderAccent}/30`}
          >
            <Sparkles size={20} />
          </div>
        </div>
      </SpotlightCard>

      {/* Search & Filter Controls */}
      <div className="flex flex-col gap-3">
        <div className="relative w-full max-w-md">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            aria-label="Search projects"
            placeholder="Search projects by name, repo, or description..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className={`w-full rounded-xl border border-gray-200 bg-white py-2.5 pl-10 pr-4 text-xs text-gray-900 placeholder-gray-400 shadow-sm outline-none transition-all dark:border-gray-800 dark:bg-[#161b22] dark:text-white dark:placeholder-gray-500 ${theme.ringAccent}`}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div data-aqua-surface className="flex flex-wrap items-center gap-1.5 rounded-xl border border-gray-200 bg-white p-1 dark:border-gray-800 dark:bg-[#161b22]">
            {(['all', 'active', 'completed', 'on_hold'] as const).map((filterKey) => {
              const isActive = statusFilter === filterKey;
              return (
                <button
                  key={filterKey}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => setStatusFilter(filterKey)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold uppercase tracking-wider transition-all ${
                    isActive
                      ? `${theme.btnPrimary} shadow-sm`
                      : 'text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white'
                  }`}
                >
                  {filterKey.replace('_', ' ')}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="sr-only" htmlFor="project-owner-filter">
              Filter by owner
            </label>
            <select
              id="project-owner-filter"
              value={ownerFilter}
              onChange={(event) => setOwnerFilter(event.target.value)}
              className="min-h-10 rounded-xl border border-gray-200 bg-white px-3 text-xs font-semibold text-gray-700 outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-gray-800 dark:bg-[#161b22] dark:text-gray-200"
            >
              <option value="">All owners</option>
              {teamScopedProjects.some((project) => !project.owner_id) && (
                <option value="unassigned">Unassigned</option>
              )}
              {ownerOptions.map(([ownerId, ownerName]) => (
                <option key={ownerId} value={ownerId}>
                  {ownerName}
                </option>
              ))}
            </select>
            <label className="sr-only" htmlFor="project-due-filter">
              Filter by due date
            </label>
            <select
              id="project-due-filter"
              value={dueDateFilter}
              onChange={(event) => setDueDateFilter(event.target.value as typeof dueDateFilter)}
              className="min-h-10 rounded-xl border border-gray-200 bg-white px-3 text-xs font-semibold text-gray-700 outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-gray-800 dark:bg-[#161b22] dark:text-gray-200"
            >
              <option value="all">Any due date</option>
              <option value="overdue">Overdue</option>
              <option value="upcoming">Due in 14 days</option>
              <option value="unscheduled">No due date</option>
            </select>
            <div
              data-aqua-surface
              className="flex items-center gap-1 rounded-xl border border-gray-200 bg-white p-1 dark:border-gray-800 dark:bg-[#161b22]"
              role="group"
              aria-label="Project view"
            >
              {(
                [
                  ['grid', 'Card grid', <LayoutGrid size={15} />],
                  ['board', 'Board view', <Columns3 size={15} />],
                  ['list', 'List view', <List size={15} />],
                  ['roadmap', 'Roadmap and goals', <Milestone size={15} />],
                ] as const
              ).map(([view, label, icon]) => (
                <button
                  key={view}
                  type="button"
                  aria-label={label}
                  aria-pressed={viewMode === view}
                  onClick={() => setViewMode(view)}
                  className={`flex min-h-9 min-w-9 items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                    viewMode === view
                      ? `${theme.bgSubtle} ${theme.textAccent}`
                      : 'text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800'
                  }`}
                >
                  {icon}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Projects Grid */}
      {loading ? (
        <div className="flex flex-col items-center justify-center space-y-3 py-24 text-gray-400">
          <Loader2 size={30} className={`animate-spin ${theme.textAccent}`} />
          <p className="text-xs">Syncing workspace projects...</p>
        </div>
      ) : filteredProjects.length === 0 ? (
        <div data-aqua-surface className="space-y-3 rounded-3xl border border-dashed border-gray-200 bg-white p-8 py-20 text-center shadow-sm dark:border-gray-800 dark:bg-[#161b22]">
          <FolderKanban size={40} className="mx-auto text-gray-400 dark:text-gray-600" />
          <h3 className="text-base font-bold text-gray-900 dark:text-white">No projects found</h3>
          <p className="mx-auto max-w-sm text-xs text-gray-500 dark:text-gray-400">
            {searchQuery
              ? 'No projects match your search keywords.'
              : 'Create your first project to start organizing tasks, code, and sprints.'}
          </p>
        </div>
      ) : viewMode === 'roadmap' ? (
        <section aria-label="Project roadmap" className="space-y-3">
          {roadmapError && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200"
            >
              <span>Some roadmap data could not be loaded.</span>
              <button
                type="button"
                onClick={() => void fetchRoadmap()}
                className="font-semibold underline underline-offset-2"
              >
                Try again
              </button>
            </div>
          )}
          {roadmapItems.length ? (
            roadmapItems.map((item) => (
              <article
                key={item.id}
                data-aqua-surface
                className="flex items-start gap-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-800 dark:bg-[#161b22] sm:items-center"
              >
                <span
                  className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                    item.kind === 'goal'
                      ? 'bg-violet-50 text-violet-600 dark:bg-violet-950/40 dark:text-violet-300'
                      : item.kind === 'milestone'
                      ? `${theme.bgSubtle} ${theme.textAccent}`
                      : 'bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-300'
                  }`}
                >
                  {item.kind === 'goal' ? (
                    <Target size={18} />
                  ) : item.kind === 'milestone' ? (
                    <Milestone size={18} />
                  ) : (
                    <CalendarDays size={18} />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-semibold text-gray-900 dark:text-white">
                      {item.title}
                    </h2>
                    <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-semibold capitalize text-gray-600 dark:bg-gray-800 dark:text-gray-300">
                      {item.kind === 'goal'
                        ? 'Sprint goal'
                        : item.kind === 'milestone'
                        ? item.status.replace('_', ' ')
                        : item.status === 'complete'
                        ? 'Complete'
                        : 'Project deadline'}
                    </span>
                  </div>
                  {item.details && (
                    <p className="mt-1 line-clamp-2 text-xs text-gray-500 dark:text-gray-400">
                      {item.details}
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => navigate(`/projects/${item.projectId}`)}
                    className={`mt-1 inline-flex min-h-8 items-center gap-1 text-xs font-medium ${theme.textAccent} hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500`}
                  >
                    {item.projectName} <ArrowRight size={12} aria-hidden="true" />
                  </button>
                </div>
                <time className="ml-auto shrink-0 text-right text-xs font-medium text-gray-500 dark:text-gray-400">
                  {item.date ? formatProjectDate(item.date) : 'No date'}
                </time>
              </article>
            ))
          ) : roadmapError ? null : (
            <div data-aqua-surface className="rounded-2xl border border-dashed border-gray-300 bg-white px-5 py-12 text-center dark:border-gray-700 dark:bg-[#161b22]">
              <Milestone size={28} className="mx-auto text-gray-400" />
              <h2 className="mt-3 text-sm font-semibold text-gray-900 dark:text-white">
                No roadmap items yet
              </h2>
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                Add milestones or sprint goals to a project to plan the next checkpoints.
              </p>
            </div>
          )}
        </section>
      ) : viewMode === 'board' ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {projectStatuses.map((status) => {
            const columnProjects = filteredProjects.filter((project) => project.status === status);
            return (
              <section
                key={status}
                aria-labelledby={`project-column-${status}`}
                onDragOver={(event) => {
                  event.preventDefault();
                  event.dataTransfer.dropEffect = 'move';
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  const projectId = event.dataTransfer.getData('text/plain');
                  if (projectId) void handleStatusChange(projectId, status);
                }}
                className="min-w-0 rounded-2xl border border-gray-200 bg-gray-50/80 p-3 dark:border-gray-800 dark:bg-gray-900/50"
              >
                <div className="mb-3 flex items-center justify-between px-1">
                  <h2
                    id={`project-column-${status}`}
                    className="text-xs font-bold uppercase tracking-wide text-gray-700 dark:text-gray-200"
                  >
                    {status.replace('_', ' ')}
                  </h2>
                  <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-gray-500 dark:bg-gray-800 dark:text-gray-400">
                    {columnProjects.length}
                  </span>
                </div>
                <div className="space-y-3">
                  {columnProjects.map((project) => (
                    <article
                      key={project.id}
                      draggable
                      onDragStart={(event) => {
                        event.dataTransfer.setData('text/plain', project.id);
                        event.dataTransfer.effectAllowed = 'move';
                      }}
                      data-aqua-surface
                      className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm transition-shadow hover:shadow-md dark:border-gray-800 dark:bg-[#161b22]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="min-w-0 text-sm font-semibold text-gray-900 dark:text-white">
                          {project.name}
                        </h3>
                        <FolderKanban className={theme.textAccent} size={16} aria-hidden="true" />
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs text-gray-500 dark:text-gray-400">
                        {project.description || 'No description provided.'}
                      </p>
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-gray-500 dark:text-gray-400">
                        <span className="inline-flex items-center gap-1">
                          <img
                            src={project.owner?.avatar || '/pfp.jpg'}
                            alt=""
                            className="h-5 w-5 rounded-full object-cover"
                          />
                          {project.owner?.name || 'Workspace'}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <CalendarDays size={12} aria-hidden="true" />
                          {project.due_date ? formatProjectDate(project.due_date) : 'No due date'}
                        </span>
                      </div>
                      <div className="mt-3 flex items-center gap-2">
                        <div
                          className="h-1.5 flex-1 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800"
                          role="progressbar"
                          aria-label={`${project.name} progress`}
                          aria-valuenow={project.progress || 0}
                          aria-valuemin={0}
                          aria-valuemax={100}
                        >
                          <div
                            className={`h-full ${theme.progressBar}`}
                            style={{ width: `${project.progress || 0}%` }}
                          />
                        </div>
                        <span className="text-[10px] font-medium text-gray-500 dark:text-gray-400">
                          {project.progress || 0}%
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => navigate(`/projects/${project.id}`)}
                        className={`mt-3 inline-flex min-h-9 items-center gap-1 text-xs font-semibold ${theme.textAccent} hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500`}
                      >
                        Open project <ArrowRight size={13} aria-hidden="true" />
                      </button>
                      <label className="sr-only" htmlFor={`board-status-${project.id}`}>
                        Project status for {project.name}
                      </label>
                      <select
                        id={`board-status-${project.id}`}
                        value={project.status}
                        onChange={(event) =>
                          void handleStatusChange(
                            project.id,
                            event.target.value as Project['status']
                          )
                        }
                        className="ml-3 max-w-36 rounded-lg border border-gray-200 bg-white px-2 py-1 text-[11px] capitalize text-gray-700 outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
                      >
                        <option value="active">Active</option>
                        <option value="on_hold">On hold</option>
                        <option value="completed">Completed</option>
                      </select>
                    </article>
                  ))}
                  {columnProjects.length === 0 && (
                    <p className="rounded-xl border border-dashed border-gray-300 px-3 py-6 text-center text-xs text-gray-400 dark:border-gray-700">
                      No projects in this group.
                    </p>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      ) : viewMode === 'list' ? (
        <div data-aqua-surface className="overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm dark:border-gray-800 dark:bg-[#161b22]">
          <table className="w-full min-w-[640px] border-collapse text-left text-xs">
            <thead className="border-b border-gray-200 bg-gray-50 text-[10px] uppercase tracking-wide text-gray-500 dark:border-gray-800 dark:bg-gray-900/60 dark:text-gray-400">
              <tr>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Project
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Owner
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Status
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Due date
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Progress
                </th>
                <th scope="col" className="px-4 py-3">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {filteredProjects.map((project) => (
                <tr
                  key={project.id}
                  className="text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800/50"
                >
                  <th
                    scope="row"
                    className="max-w-[260px] px-4 py-3 font-semibold text-gray-900 dark:text-white"
                  >
                    <span className="block truncate">{project.name}</span>
                    <span className="mt-0.5 block truncate text-[11px] font-normal text-gray-500 dark:text-gray-400">
                      {project.description || 'No description'}
                    </span>
                  </th>
                  <td className="px-4 py-3">{project.owner?.name || 'Workspace'}</td>
                  <td className="px-4 py-3 capitalize">{project.status.replace('_', ' ')}</td>
                  <td className="px-4 py-3">
                    {project.due_date ? formatProjectDate(project.due_date) : '—'}
                  </td>
                  <td className="px-4 py-3">{project.progress || 0}%</td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => navigate(`/projects/${project.id}`)}
                      className={`font-semibold ${theme.textAccent} hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500`}
                    >
                      Open
                    </button>
                  </td>
                </tr>
              ))}
              {filteredProjects.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-gray-500 dark:text-gray-400">
                    No projects match these filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {filteredProjects.map((p) => {
            const progressVal = p.progress || 0;
            const isMenuOpen = activeMenuId === p.id;

            return (
              <SpotlightCard
                key={p.id}
                data-aqua-surface
                theme={resolvedTheme}
                spotlightColor={folderColor}
                intensity={0.14}
                spotlightSize={220}
                borderGlow={0.55}
                ambient
                className="group relative flex flex-col justify-between rounded-3xl border border-gray-200 shadow-sm transition-all duration-300 hover:border-gray-300 hover:shadow-xl dark:border-gray-800/80 dark:hover:border-gray-700/80"
                style={{ padding: '1.5rem' }}
              >
                <div className="space-y-4">
                  {/* Top Bar */}
                  <div className="flex items-start justify-between">
                    <Folder
                      label={p.name}
                      items={[
                        {
                          title: 'Project overview',
                          description: p.description || 'No project description provided.',
                        },
                        ...(p.github_repo
                          ? [{ title: 'Repository', description: p.github_repo }]
                          : []),
                        { title: 'Status', description: p.status.replace('_', ' ') },
                        { title: 'Progress', description: `${progressVal}% complete` },
                        {
                          title: 'Due date',
                          description: p.due_date ? formatProjectDate(p.due_date) : 'No due date',
                        },
                      ]}
                      onItemClick={() => navigate(`/projects/${p.id}`)}
                      mode="flap"
                      variant="glass"
                      color={folderColor}
                      theme={folderTheme}
                      size={0.72}
                      openOn="click"
                      draggable={false}
                      className="shrink-0"
                    />

                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                          p.status === 'active'
                            ? 'border border-emerald-200 bg-emerald-50 text-emerald-600 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-400'
                            : p.status === 'completed'
                            ? 'border border-blue-200 bg-blue-50 text-blue-600 dark:border-blue-800/60 dark:bg-blue-950/40 dark:text-blue-400'
                            : 'border border-amber-200 bg-amber-50 text-amber-600 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-400'
                        }`}
                      >
                        {p.status.replace('_', ' ')}
                      </span>

                      {/* Dropdown Options */}
                      <div className="relative" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => setActiveMenuId(isMenuOpen ? null : p.id)}
                          aria-label={`Project options for ${p.name}`}
                          aria-expanded={isMenuOpen}
                          className="rounded-lg p-1.5 text-gray-400 transition-colors hover:text-gray-600 dark:hover:text-white"
                        >
                          <MoreVertical size={16} />
                        </button>

                        {isMenuOpen && (
                          <div className="animate-in fade-in zoom-in-95 absolute right-0 top-7 z-20 w-40 rounded-xl border border-gray-200 bg-white py-1.5 text-xs shadow-xl dark:border-gray-800 dark:bg-[#0d1117]">
                            <button
                              type="button"
                              onClick={() => void handleStatusChange(p.id, 'active')}
                              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-gray-700 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-gray-800"
                            >
                              <PlayCircle size={13} className="text-emerald-500" /> Mark Active
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleStatusChange(p.id, 'completed')}
                              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-gray-700 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-gray-800"
                            >
                              <CheckCircle2 size={13} className="text-blue-500" /> Mark Complete
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleStatusChange(p.id, 'on_hold')}
                              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-gray-700 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-gray-800"
                            >
                              <PauseCircle size={13} className="text-amber-500" /> Put on Hold
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteProject(p.id)}
                              className="mt-1 flex w-full items-center gap-2 border-t border-gray-100 px-3 py-1.5 pt-1.5 text-left text-rose-600 hover:bg-rose-50 dark:border-gray-800 dark:hover:bg-rose-950/30"
                            >
                              <Trash2 size={13} /> Delete Project
                            </button>
                          </SpotlightCard>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Title & Description */}
                  <div>
                    <h3 className="text-base font-bold text-gray-900 transition-colors group-hover:text-indigo-500 dark:text-white dark:group-hover:text-indigo-400">
                      {p.name}
                    </h3>
                    <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
                      {p.description || 'No description provided for this project.'}
                    </p>
                  </div>

                  {/* Connected GitHub Repository Badge */}
                  {p.github_repo && (
                    <div className="flex items-center gap-2 rounded-xl border border-gray-100 bg-gray-50 p-2 font-mono text-xs text-gray-500 dark:border-gray-800 dark:bg-[#0d1117] dark:text-gray-400">
                      <Github size={13} className="shrink-0 text-gray-700 dark:text-gray-300" />
                      <span className="truncate">{p.github_repo}</span>
                    </div>
                  )}

                  {/* Progress Meter */}
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between font-mono text-[11px] text-gray-500 dark:text-gray-400">
                      <span>Velocity</span>
                      <span>{progressVal}%</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-gray-100 dark:bg-[#0d1117]">
                      <div
                        className={`h-full ${theme.progressBar} transition-all duration-500`}
                        style={{ width: `${progressVal}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* Card Footer: Quick Actions + Deep Links */}
                <div className="mt-5 space-y-3 border-t border-gray-100 pt-5 dark:border-gray-800/80">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <img
                        src={p.owner?.avatar || '/pfp.jpg'}
                        alt={p.owner?.name || 'Owner'}
                        className="h-6 w-6 rounded-full border border-gray-200 object-cover dark:border-gray-700"
                      />
                      <span className="max-w-[90px] truncate text-xs font-medium text-gray-500 dark:text-gray-400">
                        {p.owner?.name || 'Workspace'}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (p.github_repo) localStorage.setItem('pf_active_repo', p.github_repo);
                          localStorage.setItem('pf_selected_project_id', p.id);
                          navigate('/code');
                        }}
                        aria-label={`Open ${p.name} in Code Studio`}
                        className="rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-gray-100 hover:text-indigo-500 dark:hover:bg-gray-800 dark:hover:text-indigo-400"
                        title="Open in Code Studio"
                      >
                        <Code2 size={15} />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          localStorage.setItem('pf_selected_project_id', p.id);
                          navigate('/sprint-planner');
                        }}
                        aria-label={`Architect sprint for ${p.name}`}
                        className="rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-gray-100 hover:text-purple-500 dark:hover:bg-gray-800 dark:hover:text-purple-400"
                        title="Architect Sprint"
                      >
                        <Sparkles size={15} />
                      </button>

                      <button
                        type="button"
                        onClick={() => navigate(`/projects/${p.id}`)}
                        className={`ml-1 flex items-center gap-1 text-xs font-bold ${theme.textAccent} ${theme.textHover} transition-colors`}
                      >
                        <span>Board</span>
                        <ArrowRight size={13} />
                      </button>
                    </div>
                  </div>
                </div>
              </SpotlightCard>
            );
          })}
        </div>
      )}

      {/* New Project Modal */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="animate-in fade-in zoom-in-95 w-full max-w-md space-y-5 rounded-3xl border border-gray-200 bg-white p-6 shadow-2xl dark:border-gray-800 dark:bg-[#161b22] md:p-8">
            <div>
              <h2 className="text-xl font-bold text-gray-900 dark:text-white">
                Create Workspace Project
              </h2>
              <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                {activeTeam
                  ? `Initialize a milestone container for ${activeTeam.name} with tasks and GitHub linkage.`
                  : 'Initialize a milestone container with tasks and GitHub linkage.'}
              </p>
            </div>

            <form onSubmit={(event) => void handleCreateProject(event)} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                  Project Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. NextGen Web Platform"
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                  className={`w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-2.5 text-xs text-gray-900 outline-none dark:border-gray-700 dark:bg-[#0d1117] dark:text-white ${theme.ringAccent}`}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                  Description
                </label>
                <textarea
                  rows={3}
                  placeholder="What is the objective of this project milestone?"
                  value={newProjectDesc}
                  onChange={(e) => setNewProjectDesc(e.target.value)}
                  className={`w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-2.5 text-xs text-gray-900 outline-none dark:border-gray-700 dark:bg-[#0d1117] dark:text-white ${theme.ringAccent}`}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                  GitHub Repository (owner/repo)
                </label>
                <input
                  type="text"
                  placeholder="e.g. octocat/Hello-World"
                  value={newProjectRepo}
                  onChange={(e) => setNewProjectRepo(e.target.value)}
                  className={`w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-2.5 font-mono text-xs text-gray-900 outline-none dark:border-gray-700 dark:bg-[#0d1117] dark:text-white ${theme.ringAccent}`}
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-gray-100 pt-3 dark:border-gray-800">
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="rounded-xl px-4 py-2.5 text-xs font-semibold text-gray-500 transition-colors hover:text-gray-700 dark:text-gray-400 dark:hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating || !newProjectName.trim()}
                  className={`flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-xs font-bold shadow-md transition-all active:scale-95 disabled:opacity-50 ${theme.btnPrimary}`}
                >
                  {creating && <Loader2 size={13} className="animate-spin" />}
                  <span>Create Project</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}