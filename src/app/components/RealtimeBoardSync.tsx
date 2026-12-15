import { useEffect, useMemo, useState } from 'react';
import { Radio, Users } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../../context/AuthContext';
import { useRealtimePresence } from '../../lib/useRealtimePresence';

interface RealtimeBoardSyncProps {
  projectId?: string;
  roomKey?: string;
  onTaskChange?: (payload: {
    eventType: 'INSERT' | 'UPDATE' | 'DELETE';
    newRow: Record<string, unknown> | null;
    oldRow: Record<string, unknown> | null;
  }) => void;
}

export default function RealtimeBoardSync({
  projectId,
  roomKey = 'board-default',
  onTaskChange,
}: RealtimeBoardSyncProps) {
  const { user } = useAuth();
  const [connected, setConnected] = useState(false);

  const presenceKey = useMemo(
    () => (projectId ? `project:${projectId}` : roomKey),
    [projectId, roomKey]
  );
  const viewers = useRealtimePresence(presenceKey);

  useEffect(() => {
    const channelName = projectId ? `tasks-live:${projectId}` : 'tasks-live:all';
    const filter = projectId ? `project_id=eq.${projectId}` : undefined;

    const channel = supabase.channel(channelName).on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'tasks',
        ...(filter ? { filter } : {}),
      },
      (payload) => {
        const eventType = payload.eventType as 'INSERT' | 'UPDATE' | 'DELETE';
        const newRow =
          payload.new && typeof payload.new === 'object'
            ? (payload.new as Record<string, unknown>)
            : null;
        const oldRow =
          payload.old && typeof payload.old === 'object'
            ? (payload.old as Record<string, unknown>)
            : null;

        onTaskChange?.({ eventType, newRow, oldRow });
        window.dispatchEvent(
          new CustomEvent('projectflow-tasks-realtime', {
            detail: { eventType, newRow, oldRow, projectId },
          })
        );
      }
    );

    channel.subscribe((status) => {
      setConnected(status === 'SUBSCRIBED');
    });

    return () => {
      setConnected(false);
      void supabase.removeChannel(channel);
    };
  }, [onTaskChange, projectId]);

  const otherViewers = viewers.filter((v) => v.userId !== user?.id);

  return (
    <div className="inline-flex flex-wrap items-center gap-2 text-xs">
      <span
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px] font-semibold ${
          connected
            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
            : 'border-gray-200 bg-gray-100 text-gray-500 dark:border-gray-800 dark:bg-gray-800 dark:text-gray-400'
        }`}
      >
        <Radio size={11} className={connected ? 'animate-pulse' : ''} />
        <span>{connected ? 'Live Sync' : 'Connecting...'}</span>
      </span>

      <span className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 bg-white px-2.5 py-1 text-[11px] font-medium text-gray-600 dark:border-gray-800 dark:bg-[#161b22] dark:text-gray-300">
        <Users size={12} className="text-indigo-500" />
        <span>
          {otherViewers.length === 0
            ? 'Just you viewing'
            : `${otherViewers.length + 1} viewing`}
        </span>
      </span>
    </div>
  );
}