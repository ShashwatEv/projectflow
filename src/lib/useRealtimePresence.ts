import { useEffect, useState } from 'react';
import { supabase } from './supabaseClient';
import { useAuth } from '../context/AuthContext';

export interface ActiveViewer {
  userId: string;
  email?: string;
  name?: string;
  onlineAt: string;
}

export function useRealtimePresence(roomKey: string) {
  const { user, session } = useAuth();
  const [viewers, setViewers] = useState<ActiveViewer[]>([]);

  useEffect(() => {
    if (!roomKey || !user?.id) {
      setViewers([]);
      return;
    }

    const channel = supabase.channel(`presence:${roomKey}`, {
      config: {
        presence: {
          key: user.id,
        },
      },
    });

    const syncViewers = () => {
      const state = channel.presenceState<Record<string, unknown>>();
      const list: ActiveViewer[] = [];

      for (const [key, presences] of Object.entries(state)) {
        const latest =
          Array.isArray(presences) && presences.length > 0
            ? (presences[presences.length - 1] as Record<string, unknown>)
            : {};

        list.push({
          userId: key,
          email: typeof latest.email === 'string' ? latest.email : undefined,
          name: typeof latest.name === 'string' ? latest.name : undefined,
          onlineAt:
            typeof latest.onlineAt === 'string'
              ? latest.onlineAt
              : new Date().toISOString(),
        });
      }

      setViewers(list);
    };

    channel
      .on('presence', { event: 'sync' }, syncViewers)
      .on('presence', { event: 'join' }, syncViewers)
      .on('presence', { event: 'leave' }, syncViewers)
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          const authMeta = session?.user?.user_metadata as Record<string, unknown> | undefined;
          const profileRecord = user as unknown as Record<string, unknown>;
          const metaName =
            (typeof profileRecord.full_name === 'string' && profileRecord.full_name) ||
            (typeof profileRecord.name === 'string' && profileRecord.name) ||
            (typeof authMeta?.full_name === 'string' && authMeta.full_name) ||
            (typeof authMeta?.name === 'string' && authMeta.name) ||
            user.email?.split('@')[0] ||
            'Teammate';

          await channel.track({
            email: user.email,
            name: metaName,
            onlineAt: new Date().toISOString(),
          });
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [roomKey, session?.user?.user_metadata, user]);

  return viewers;
}