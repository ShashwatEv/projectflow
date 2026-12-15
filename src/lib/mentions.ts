import { supabase } from './supabaseClient';

export interface MentionableUser {
  id: string;
  handle: string;
  displayName: string;
  email?: string;
}

export function deriveUserHandle(params: {
  username?: string | null;
  fullName?: string | null;
  email?: string | null;
  id: string;
}): string {
  const raw =
    params.username ||
    params.email?.split('@')[0] ||
    params.fullName?.toLowerCase().replace(/[^a-z0-9]+/g, '') ||
    params.id.slice(0, 8);

  return raw.replace(/^@+/, '').replace(/[^a-zA-Z0-9._-]/g, '').toLowerCase();
}

export function extractMentionedHandles(text: string): string[] {
  const matches = text.match(/(?:^|\s)@([a-zA-Z0-9._-]{2,32})/g);
  if (!matches) return [];

  const unique = new Set<string>();
  for (const rawMatch of matches) {
    const clean = rawMatch.trim().replace(/^@/, '').toLowerCase();
    if (clean) unique.add(clean);
  }
  return Array.from(unique);
}

export function resolveMentionedUsers(
  text: string,
  members: MentionableUser[]
): MentionableUser[] {
  const handles = new Set(extractMentionedHandles(text));
  if (handles.size === 0) return [];
  return members.filter((m) => handles.has(m.handle.toLowerCase()));
}

export async function dispatchMentionNotifications(params: {
  mentionedUsers: MentionableUser[];
  actorId: string;
  actorName: string;
  contextTitle: string;
  snippet: string;
  link?: string;
}): Promise<void> {
  const recipients = params.mentionedUsers.filter((u) => u.id !== params.actorId);
  if (recipients.length === 0) return;

  const trimmedSnippet =
    params.snippet.length > 120 ? `${params.snippet.slice(0, 117)}...` : params.snippet;

  const rows = recipients.map((recipient) => ({
    user_id: recipient.id,
    actor_id: params.actorId,
    type: 'mention',
    title: `${params.actorName} mentioned you`,
    message: `In "${params.contextTitle}": ${trimmedSnippet}`,
    link: params.link || null,
    is_read: false,
  }));

  const { error } = await (supabase as any).from('notifications').insert(rows);
  if (error) {
    console.warn('Could not insert mention notifications:', error.message);
  }
}