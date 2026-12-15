import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users,
  Plus,
  ThumbsUp,
  MessageSquare,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Send,
  Trash2,
  Target,
  BarChart3,
  RefreshCw,
  Lock,
  ArrowRight,
  GitBranch,
  CheckSquare,
  Sparkles,
} from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { useAccentTheme } from '../../lib/useAccentTheme';
import { useAuth } from '../../context/AuthContext';
import { toast } from 'sonner';
import { isUserVerified, isSuperAdmin } from '../../lib/constants';

interface RetroItem {
  id: string;
  retrospective_id?: string;
  user_id: string;
  column_type: 'went_well' | 'to_improve' | 'action_item';
  content: string;
  upvotes: number;
  created_at: string;
  user?: {
    name: string;
    avatar: string;
  };
}

interface ProductivityStats {
  completedTasks: number;
  totalHoursLogged: number;
  highPriorityCleared: number;
  velocityScore: number;
}

export default function Retrospectives() {
  const navigate = useNavigate();
  const theme = useAccentTheme();
  const { user, session } = useAuth();

  const isAdmin = isSuperAdmin(user?.email, user?.role);
  const isVerified = isUserVerified(user, session);
  const is2FaEnabled = Boolean(user?.is_2fa_enabled || isAdmin);
  const canAccessVelocity = isVerified && is2FaEnabled;

  const [items, setItems] = useState<RetroItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [stats, setStats] = useState<ProductivityStats>({
    completedTasks: 0,
    totalHoursLogged: 0,
    highPriorityCleared: 0,
    velocityScore: 0,
  });

  const [activeColumn, setActiveColumn] = useState<
    'went_well' | 'to_improve' | 'action_item' | null
  >(null);
  const [newContent, setNewContent] = useState('');
  const [submittingCard, setSubmittingCard] = useState(false);
  const [promotingId, setPromotingId] = useState<string | null>(null);

  const fetchRetroData = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) setRefreshing(true);
    try {
      const { data: retroData } = await supabase
        .from('retrospective_items')
        .select('*, user:users(name, avatar)')
        .order('upvotes', { ascending: false });

      if (retroData) {
        setItems(retroData as RetroItem[]);
      }

      const [tasksRes, timesheetsRes] = await Promise.all([
        supabase.from('tasks').select('*'),
        supabase.from('timesheets').select('*'),
      ]);

      const tasks = tasksRes.data || [];
      const timesheets = timesheetsRes.data || [];

      const doneTasks = tasks.filter((t: Record<string, unknown>) => t.status === 'done');
      const urgentDone = doneTasks.filter(
        (t: Record<string, unknown>) => t.priority === 'high' || t.priority === 'urgent'
      );
      const totalHours = timesheets.reduce(
        (acc: number, curr: Record<string, unknown>) => acc + (Number(curr.hours) || 0),
        0
      );
      const velocity =
        tasks.length > 0 ? Math.round((doneTasks.length / tasks.length) * 100) : 0;

      setStats({
        completedTasks: doneTasks.length,
        totalHoursLogged: Math.round(totalHours * 10) / 10,
        highPriorityCleared: urgentDone.length,
        velocityScore: velocity,
      });
    } catch (err) {
      console.error('Error fetching retrospective board:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void fetchRetroData();

    const channel = supabase
      .channel('retro_board_realtime_stream')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'retrospective_items' },
        () => {
          void fetchRetroData();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'timesheets' },
        () => {
          void fetchRetroData();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'tasks' },
        () => {
          void fetchRetroData();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [fetchRetroData]);

  const handleAddItem = async (col: 'went_well' | 'to_improve' | 'action_item') => {
    if (!newContent.trim() || !user) return;
    setSubmittingCard(true);

    try {
      const { error } = await supabase.from('retrospective_items').insert({
        column_type: col,
        content: newContent.trim(),
        user_id: user.id,
        upvotes: 0,
      });

      if (error) throw error;

      setNewContent('');
      setActiveColumn(null);
      toast.success('Retrospective note shared with team!');
      void fetchRetroData();
    } catch {
      toast.error('Failed to publish note');
    } finally {
      setSubmittingCard(false);
    }
  };

  const handleUpvote = async (item: RetroItem) => {
    const nextVotes = item.upvotes + 1;
    setItems((prev) =>
      prev.map((i) => (i.id === item.id ? { ...i, upvotes: nextVotes } : i))
    );

    try {
      const { error } = await supabase
        .from('retrospective_items')
        .update({ upvotes: nextVotes })
        .eq('id', item.id);

      if (error) throw error;
    } catch {
      void fetchRetroData();
    }
  };

  const handleDeleteItem = async (id: string) => {
    try {
      const { error } = await supabase.from('retrospective_items').delete().eq('id', id);
      if (error) throw error;
      setItems((prev) => prev.filter((i) => i.id !== id));
      toast.success('Retrospective note removed');
    } catch {
      toast.error('Failed to remove item');
    }
  };

  const handlePromoteToTask = async (item: RetroItem) => {
    if (!user?.id || promotingId) return;
    setPromotingId(item.id);
    try {
      const { error } = await supabase.from('tasks').insert({
        title: item.content,
        description: 'Created from Team Retrospective action item',
        status: 'todo',
        priority: 'medium',
        assigned_to: user.id,
        created_by: user.id,
      });
      if (error) throw error;
      toast.success('Action item added to your tasks!');
    } catch {
      toast.error('Could not create task from action item');
    } finally {
      setPromotingId(null);
    }
  };

  const columns = [
    {
      key: 'went_well',
      title: 'What Went Well',
      tag: 'Wins & Velocity',
      accentBar: 'from-emerald-500/80 to-teal-500/40',
      iconBox:
        'border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
      badge:
        'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
      icon: Sparkles,
    },
    {
      key: 'to_improve',
      title: 'What Could Be Improved',
      tag: 'Friction & Blockers',
      accentBar: 'from-amber-500/80 to-orange-500/40',
      iconBox:
        'border-amber-500/25 bg-amber-500/10 text-amber-600 dark:text-amber-400',
      badge:
        'border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300',
      icon: AlertTriangle,
    },
    {
      key: 'action_item',
      title: 'Action Items & Next Steps',
      tag: 'Commitments',
      accentBar: 'from-indigo-500/80 to-violet-500/40',
      iconBox:
        'border-indigo-500/25 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400',
      badge:
        'border-indigo-500/25 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300',
      icon: CheckSquare,
    },
  ] as const;

  const kpiCards = [
    {
      label: 'Tasks Completed',
      value: `${stats.completedTasks} items`,
      icon: CheckCircle2,
      iconClass: 'bg-emerald-500/10 border-emerald-500/20 text-emerald-500',
    },
    {
      label: 'Hours Logged',
      value: `${stats.totalHoursLogged} hrs`,
      icon: Clock,
      iconClass: 'bg-purple-500/10 border-purple-500/20 text-purple-400',
    },
    {
      label: 'Sprint Throughput',
      value: `${stats.velocityScore}%`,
      icon: Target,
      iconClass: 'bg-blue-500/10 border-blue-500/20 text-blue-500',
    },
    {
      label: 'High-Priority Cleared',
      value: `${stats.highPriorityCleared} resolved`,
      icon: AlertTriangle,
      iconClass: 'bg-rose-500/10 border-rose-500/20 text-rose-500',
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-7 p-6 text-gray-900 dark:text-gray-100 md:p-8 animate-in fade-in duration-300">
      {/* Top Header */}
      <div className="flex flex-col justify-between gap-4 rounded-3xl border border-gray-200/90 bg-white/90 p-6 shadow-xs backdrop-blur-xs dark:border-gray-800 dark:bg-[#161b22]/90 lg:flex-row lg:items-center">
        <div className="flex items-start gap-3.5">
          <div
            className={`mt-0.5 rounded-2xl border p-3 shadow-xs ${theme.bgSubtle} ${theme.textAccent} ${theme.borderAccent}/30`}
          >
            <Users size={24} />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-gray-900 dark:text-white md:text-3xl">
                Team Retrospectives
              </h1>
              <span className="rounded-full border border-gray-200 bg-gray-100 px-2.5 py-0.5 text-[11px] font-semibold text-gray-600 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300">
                {items.length} {items.length === 1 ? 'note' : 'notes'}
              </span>
            </div>
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400 md:text-sm">
              Reflect on sprint outcomes, vote on blockers, and turn action items into tasks.
            </p>
          </div>
        </div>

        {/* Actions: GitHub Retro & README Studio + Velocity Suite + Refresh */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => navigate('/retrospectives/github')}
            className="inline-flex items-center gap-2 rounded-2xl border border-gray-200 bg-gray-50 px-4 py-2.5 text-xs font-bold text-gray-800 shadow-2xs transition hover:border-gray-300 hover:bg-gray-100 active:scale-95 dark:border-gray-700 dark:bg-[#0d1117] dark:text-gray-100 dark:hover:border-gray-600 dark:hover:bg-gray-800"
          >
            <GitBranch size={15} className={theme.textAccent} />
            <span>GitHub &amp; README Studio</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (canAccessVelocity) {
                navigate('/retrospectives/velocity');
              } else {
                toast.error('Identity Verification & 2FA Required', {
                  description:
                    'Detailed code cadence and GitHub telemetry require a verified account and active 2FA.',
                  action: {
                    label: 'Settings',
                    onClick: () => navigate('/settings'),
                  },
                });
              }
            }}
            className={`inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-bold transition-all active:scale-95 ${
              canAccessVelocity
                ? `${theme.btnPrimary} text-white shadow-md`
                : 'border border-gray-200 bg-gray-100 text-gray-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-400'
            }`}
          >
            {canAccessVelocity ? <BarChart3 size={15} /> : <Lock size={14} />}
            <span>Velocity Telemetry</span>
            <ArrowRight size={13} />
          </button>

          <button
            type="button"
            onClick={() => void fetchRetroData(true)}
            disabled={refreshing}
            title="Refresh retrospectives"
            aria-label="Refresh retrospectives"
            className="inline-flex h-10 w-10 items-center justify-center rounded-2xl border border-gray-200 bg-gray-50 text-gray-600 shadow-2xs transition hover:bg-gray-100 disabled:opacity-50 dark:border-gray-800 dark:bg-[#0d1117] dark:text-gray-300 dark:hover:bg-gray-800"
          >
            <RefreshCw size={15} className={refreshing ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* Overview KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="flex items-center gap-3.5 rounded-3xl border border-gray-200/90 bg-white p-5 shadow-xs transition hover:border-gray-300 dark:border-gray-800 dark:bg-[#161b22] dark:hover:border-gray-700"
            >
              <div className={`rounded-2xl border p-3 ${card.iconClass}`}>
                <Icon size={22} />
              </div>
              <div>
                <p className="text-xs font-medium text-gray-500 dark:text-gray-400">
                  {card.label}
                </p>
                <p className="mt-0.5 text-xl font-bold tabular-nums text-gray-900 dark:text-white">
                  {card.value}
                </p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Retrospective 3-Column Board */}
      {loading ? (
        <div className="flex flex-col items-center justify-center space-y-3 rounded-3xl border border-gray-200 bg-white p-24 dark:border-gray-800 dark:bg-[#161b22]">
          <Loader2 className={`animate-spin ${theme.textAccent}`} size={32} />
          <p className="text-xs text-gray-400">Loading team retrospective board...</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {columns.map((col) => {
            const colItems = items.filter((i) => i.column_type === col.key);
            const ColumnIcon = col.icon;

            return (
              <div
                key={col.key}
                className="flex flex-col justify-between overflow-hidden rounded-3xl border border-gray-200/90 bg-white shadow-xs dark:border-gray-800 dark:bg-[#161b22]"
              >
                <div className={`h-1.5 w-full bg-gradient-to-r ${col.accentBar}`} />

                <div className="flex-1 p-5">
                  <div className="mb-4 flex items-center justify-between border-b border-gray-100 pb-4 dark:border-gray-800/80">
                    <div className="flex items-center gap-2.5">
                      <div className={`rounded-xl border p-2 ${col.iconBox}`}>
                        <ColumnIcon size={15} />
                      </div>
                      <div>
                        <h2 className="text-sm font-bold leading-tight text-gray-900 dark:text-white">
                          {col.title}
                        </h2>
                        <p className="text-[11px] text-gray-500 dark:text-gray-400">
                          {col.tag}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 font-mono text-xs font-bold ${col.badge}`}
                    >
                      {colItems.length}
                    </span>
                  </div>

                  {activeColumn === col.key ? (
                    <div className="mb-4 space-y-2.5 rounded-2xl border border-indigo-500/30 bg-gray-50 p-3.5 shadow-2xs dark:bg-[#0d1117] animate-in fade-in duration-150">
                      <textarea
                        autoFocus
                        rows={2}
                        value={newContent}
                        onChange={(e) => setNewContent(e.target.value)}
                        placeholder={`Add ${col.title.toLowerCase()} note...`}
                        className="w-full resize-none bg-transparent text-xs text-gray-900 placeholder-gray-400 outline-none dark:text-white"
                      />
                      <div className="flex items-center justify-end gap-2 border-t border-gray-200 pt-2 dark:border-gray-800">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveColumn(null);
                            setNewContent('');
                          }}
                          className="rounded-xl px-3 py-1 text-[11px] font-semibold text-gray-500 transition hover:bg-gray-200/70 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-white"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={submittingCard || !newContent.trim()}
                          onClick={() => void handleAddItem(col.key)}
                          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-[11px] font-bold text-white shadow-2xs transition active:scale-95 disabled:opacity-50 ${theme.btnPrimary}`}
                        >
                          {submittingCard ? (
                            <Loader2 size={12} className="animate-spin" />
                          ) : (
                            <Send size={12} />
                          )}
                          <span>Share</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveColumn(col.key);
                        setNewContent('');
                      }}
                      className="mb-4 flex w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-gray-200 bg-gray-50/50 px-3 py-2.5 text-xs font-semibold text-gray-600 transition hover:border-gray-300 hover:bg-gray-100/70 hover:text-gray-900 dark:border-gray-800 dark:bg-[#0d1117]/60 dark:text-gray-400 dark:hover:border-gray-700 dark:hover:bg-gray-800/60 dark:hover:text-white"
                    >
                      <Plus size={14} />
                      <span>Add Note</span>
                    </button>
                  )}

                  <div className="space-y-3">
                    {colItems.length === 0 ? (
                      <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-gray-200/80 py-10 text-center text-xs text-gray-400 dark:border-gray-800/80">
                        <MessageSquare size={18} className="mb-1.5 opacity-50" />
                        <span>No notes posted in this section yet.</span>
                      </div>
                    ) : (
                      colItems.map((item) => (
                        <div
                          key={item.id}
                          className="group space-y-3 rounded-2xl border border-gray-200/90 bg-gray-50/80 p-4 transition-all hover:-translate-y-0.5 hover:border-gray-300 hover:shadow-2xs dark:border-gray-800/90 dark:bg-[#0d1117] dark:hover:border-gray-700"
                        >
                          <p className="font-sans text-xs leading-relaxed text-gray-800 dark:text-gray-200">
                            {item.content}
                          </p>

                          <div className="flex items-center justify-between gap-2 border-t border-gray-200/60 pt-2.5 dark:border-gray-800/60">
                            <div className="flex min-w-0 items-center gap-2">
                              <img
                                src={item.user?.avatar || '/pfp.jpg'}
                                alt=""
                                className="h-5 w-5 shrink-0 rounded-full border border-gray-300 object-cover dark:border-gray-700"
                              />
                              <span className="max-w-[105px] truncate text-[11px] font-medium text-gray-500 dark:text-gray-400">
                                {item.user?.name || 'Teammate'}
                              </span>
                            </div>

                            <div className="flex items-center gap-1.5">
                              {col.key === 'action_item' && user?.id && (
                                <button
                                  type="button"
                                  disabled={promotingId === item.id}
                                  onClick={() => void handlePromoteToTask(item)}
                                  title="Convert action item into a task"
                                  className="inline-flex items-center gap-1 rounded-xl border border-indigo-500/25 bg-indigo-500/10 px-2 py-1 text-[10px] font-bold text-indigo-600 transition hover:bg-indigo-500/20 disabled:opacity-50 dark:text-indigo-300"
                                >
                                  {promotingId === item.id ? (
                                    <Loader2 size={11} className="animate-spin" />
                                  ) : (
                                    <CheckSquare size={11} />
                                  )}
                                  <span>Task</span>
                                </button>
                              )}

                              {user?.id === item.user_id && (
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteItem(item.id)}
                                  className="rounded-lg p-1 text-gray-400 opacity-70 transition hover:bg-rose-500/10 hover:text-rose-500 group-hover:opacity-100"
                                  title="Delete note"
                                  aria-label="Delete note"
                                >
                                  <Trash2 size={13} />
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => void handleUpvote(item)}
                                className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-2.5 py-1 text-xs font-bold text-gray-700 shadow-2xs transition hover:border-gray-300 active:scale-95 dark:border-gray-800 dark:bg-[#161b22] dark:text-gray-300 dark:hover:border-gray-700"
                                title="Upvote note"
                              >
                                <ThumbsUp size={12} className={theme.textAccent} />
                                <span>{item.upvotes}</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}