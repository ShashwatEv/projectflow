import { useState, useEffect, useCallback } from 'react';
import { supabase } from './supabaseClient';

export type DndDurationPreset = '30m' | '1h' | '4h' | 'until_tomorrow' | 'indefinite';

export interface DndState {
  enabled: boolean;
  until: string | null; // ISO timestamp or null
}

export const DND_EVENT_NAME = 'pf-dnd-updated';

function getDndStorageKey(userId?: string | null): string {
  return `pf_dnd_state_${userId || 'guest'}`;
}

export function isDndCurrentlyActive(state: DndState | null | undefined, nowMs = Date.now()): boolean {
  if (!state || !state.enabled) return false;
  if (!state.until) return true;
  const untilMs = new Date(state.until).getTime();
  if (Number.isNaN(untilMs)) return true;
  return untilMs > nowMs;
}

export function computeDndUntil(preset: DndDurationPreset, fromDate = new Date()): string | null {
  const baseMs = fromDate.getTime();
  switch (preset) {
    case '30m':
      return new Date(baseMs + 30 * 60 * 1000).toISOString();
    case '1h':
      return new Date(baseMs + 60 * 60 * 1000).toISOString();
    case '4h':
      return new Date(baseMs + 4 * 60 * 60 * 1000).toISOString();
    case 'until_tomorrow': {
      const tomorrowMorning = new Date(fromDate);
      tomorrowMorning.setDate(tomorrowMorning.getDate() + 1);
      tomorrowMorning.setHours(8, 0, 0, 0);
      return tomorrowMorning.toISOString();
    }
    case 'indefinite':
    default:
      return null;
  }
}

export function formatDndRemaining(until: string | null | undefined, nowMs = Date.now()): string | null {
  if (!until) return null;
  const untilMs = new Date(until).getTime();
  if (Number.isNaN(untilMs) || untilMs <= nowMs) return null;

  const diffMin = Math.ceil((untilMs - nowMs) / 60000);
  if (diffMin < 60) return `${diffMin}m left`;

  const hours = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  if (hours < 24) {
    return mins > 0 ? `${hours}h ${mins}m left` : `${hours}h left`;
  }

  return new Date(untilMs).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function readStoredDndState(userId?: string | null): DndState {
  if (typeof window === 'undefined') return { enabled: false, until: null };
  try {
    const raw = localStorage.getItem(getDndStorageKey(userId));
    if (!raw) return { enabled: false, until: null };
    const parsed = JSON.parse(raw) as Partial<DndState>;
    const normalized: DndState = {
      enabled: Boolean(parsed.enabled),
      until: typeof parsed.until === 'string' && parsed.until.trim() ? parsed.until : null,
    };
    if (!isDndCurrentlyActive(normalized)) {
      return { enabled: false, until: null };
    }
    return normalized;
  } catch {
    return { enabled: false, until: null };
  }
}

export function writeStoredDndState(userId: string | null | undefined, state: DndState): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(getDndStorageKey(userId), JSON.stringify(state));
    window.dispatchEvent(new CustomEvent<DndState>(DND_EVENT_NAME, { detail: state }));
  } catch {
    // Ignore storage quota errors
  }
}

export function shouldSuppressDndNotification(
  state: DndState | null | undefined,
  options?: { isUrgent?: boolean; isDirectMention?: boolean }
): boolean {
  if (!isDndCurrentlyActive(state)) return false;
  if (options?.isUrgent || options?.isDirectMention) return false;
  return true;
}

export function useDoNotDisturb(userId?: string | null) {
  const [dndState, setDndState] = useState<DndState>(() => readStoredDndState(userId));
  const [saving, setSaving] = useState(false);

  const syncFromStorageAndDb = useCallback(async () => {
    const localState = readStoredDndState(userId);
    setDndState(localState);

    if (!userId) return;

    try {
      const { data, error } = await (supabase as unknown as {
        from: (table: string) => {
          select: (cols: string) => {
            eq: (col: string, val: string) => {
              maybeSingle: () => Promise<{
                data: Record<string, unknown> | null;
                error: unknown;
              }>;
            };
          };
        };
      })
        .from('users')
        .select('do_not_disturb, dnd_until')
        .eq('id', userId)
        .maybeSingle();

      if (error || !data) return;

      const remoteState: DndState = {
        enabled: Boolean(data.do_not_disturb),
        until: typeof data.dnd_until === 'string' && data.dnd_until.trim() ? data.dnd_until : null,
      };

      const active = isDndCurrentlyActive(remoteState);
      const effective: DndState = active ? remoteState : { enabled: false, until: null };
      setDndState(effective);
      try {
        localStorage.setItem(getDndStorageKey(userId), JSON.stringify(effective));
      } catch {
        // Ignore storage errors
      }
    } catch {
      // Keep local fallback when offline or before column exists
    }
  }, [userId]);

  useEffect(() => {
    void syncFromStorageAndDb();
  }, [syncFromStorageAndDb]);

  useEffect(() => {
    const handleCustomEvent = (event: Event) => {
      const customEvent = event as CustomEvent<DndState>;
      if (customEvent.detail) {
        const active = isDndCurrentlyActive(customEvent.detail);
        setDndState(active ? customEvent.detail : { enabled: false, until: null });
      } else {
        setDndState(readStoredDndState(userId));
      }
    };

    const handleStorage = (event: StorageEvent) => {
      if (!event.key || event.key === getDndStorageKey(userId)) {
        setDndState(readStoredDndState(userId));
      }
    };

    window.addEventListener(DND_EVENT_NAME, handleCustomEvent);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(DND_EVENT_NAME, handleCustomEvent);
      window.removeEventListener('storage', handleStorage);
    };
  }, [userId]);

  // Auto-expire when `dnd_until` passes
  useEffect(() => {
    if (!dndState.enabled || !dndState.until) return;
    const untilMs = new Date(dndState.until).getTime();
    if (Number.isNaN(untilMs)) return;

    const remainingMs = untilMs - Date.now();
    if (remainingMs <= 0) {
      const expired: DndState = { enabled: false, until: null };
      setDndState(expired);
      writeStoredDndState(userId, expired);
      return;
    }

    const timer = window.setTimeout(() => {
      const expired: DndState = { enabled: false, until: null };
      setDndState(expired);
      writeStoredDndState(userId, expired);
    }, Math.min(remainingMs, 2_147_483_647));

    return () => window.clearTimeout(timer);
  }, [dndState.enabled, dndState.until, userId]);

  const setDnd = useCallback(
    async (enabled: boolean, preset: DndDurationPreset = 'indefinite'): Promise<boolean> => {
      setSaving(true);
      const nextState: DndState = enabled
        ? { enabled: true, until: computeDndUntil(preset) }
        : { enabled: false, until: null };

      setDndState(nextState);
      writeStoredDndState(userId, nextState);

      if (!userId) {
        setSaving(false);
        return true;
      }

      try {
        const dbClient = supabase as unknown as {
          from: (table: string) => {
            update: (values: Record<string, unknown>) => {
              eq: (col: string, val: string) => Promise<{ error: unknown }>;
            };
          };
        };

        const { error } = await dbClient
          .from('users')
          .update({
            do_not_disturb: nextState.enabled,
            dnd_until: nextState.until,
          })
          .eq('id', userId);

        if (error) {
          console.warn('Could not persist DND state to users table:', error);
        }
        return true;
      } catch {
        return true;
      } finally {
        setSaving(false);
      }
    },
    [userId]
  );

  const isDndActive = isDndCurrentlyActive(dndState);
  const remainingLabel = isDndActive ? formatDndRemaining(dndState.until) : null;

  return {
    dndState,
    isDndActive,
    remainingLabel,
    saving,
    setDnd,
    refreshDnd: syncFromStorageAndDb,
  };
}