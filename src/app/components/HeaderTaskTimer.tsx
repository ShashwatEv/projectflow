import { useState, useEffect } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../../context/AuthContext';
import { toast } from 'sonner';

interface TaskTimerData {
  id: string;
  title: string;
  startedAt: string;
}

export default function HeaderTaskTimer() {
  const { user } = useAuth();

  const [activeTask, setActiveTask] = useState<TaskTimerData | null>(null);
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const loadActiveTimer = async () => {
    if (!user?.id) return;
    try {
      const { data, error } = await supabase
        .from('active_timers')
        .select('*, tasks(id, title)')
        .eq('user_id', user.id)
        .maybeSingle();

      if (!error && data && data.tasks) {
        setActiveTask({
          id: data.task_id,
          title: data.tasks.title,
          startedAt: data.started_at,
        });
        const diff = Math.floor(
          (new Date().getTime() - new Date(data.started_at).getTime()) / 1000
        );
        setElapsedSec(diff > 0 ? diff : 0);
      } else {
        setActiveTask(null);
        setElapsedSec(0);
      }
    } catch {
      // Table or entry not found; fail silently
    }
  };

  useEffect(() => {
    loadActiveTimer();

    // 1. Listen for local window event triggers when tasks start
    window.addEventListener('active-timer-started', loadActiveTimer);

    // 2. Real-time subscription to active_timers table
    const channel = supabase
      .channel(`active_timers_realtime_${user?.id || 'guest'}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'active_timers' },
        () => {
          loadActiveTimer();
        }
      )
      .subscribe();

    return () => {
      window.removeEventListener('active-timer-started', loadActiveTimer);
      supabase.removeChannel(channel);
    };
  }, [user?.id]);

  // Clock increment interval
  useEffect(() => {
    if (!activeTask) return;
    const interval = setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [activeTask]);

  const stopAndLogTime = async () => {
    if (!user?.id || !activeTask || isSubmitting) return;

    setIsSubmitting(true);
    try {
      const hoursLogged = parseFloat((elapsedSec / 3600).toFixed(2));

      // Remove active session
      await supabase.from('active_timers').delete().eq('user_id', user.id);

      // Save to timesheets
      if (hoursLogged > 0.005) {
        const { error } = await supabase.from('timesheets').insert({
          user_id: user.id,
          task_id: activeTask.id,
          hours: Math.max(0.1, hoursLogged),
          duration_minutes: Math.max(1, Math.round(elapsedSec / 60)),
          description: `Logged via Live Header Timer on "${activeTask.title}"`,
          date: new Date().toISOString().split('T')[0],
          status: 'approved',
        });
        if (error) throw error;
        toast.success(`Logged ${Math.max(0.1, hoursLogged)} hrs to Timesheets!`);
      } else {
        toast.info('Session stopped (under 30s, discarded).');
      }

      setActiveTask(null);
      setElapsedSec(0);
    } catch {
      toast.error('Failed to save timesheet entry');
    } finally {
      setIsSubmitting(false);
    }
  };

  const formatTime = (totalSec: number) => {
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  // Only render in the header when a timer is actively running
  if (!activeTask) return null;

  return (
    <div className="flex items-center gap-2.5 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-1.5 font-mono text-xs text-emerald-700 shadow-xs animate-in fade-in duration-200 dark:border-emerald-500/20 dark:text-emerald-400">
      <div className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-emerald-500" />
      <span className="max-w-[130px] truncate font-sans font-semibold text-emerald-950 dark:text-white">
        {activeTask.title}
      </span>
      <span className="shrink-0 font-bold tabular-nums">{formatTime(elapsedSec)}</span>
      <button
        type="button"
        disabled={isSubmitting}
        onClick={stopAndLogTime}
        aria-label="Stop and log time to Timesheets"
        className="rounded p-1 text-emerald-700 transition-colors hover:bg-emerald-500/20 disabled:opacity-50 dark:text-emerald-300"
        title="Stop & Log to Timesheets"
      >
        <CheckCircle2 size={15} />
      </button>
    </div>
  );
}