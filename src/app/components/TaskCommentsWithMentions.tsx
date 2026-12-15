import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { AtSign, Loader2, MessageSquare, Send, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useAccentTheme } from '../../lib/useAccentTheme';
import { recordAuditLog } from '../../lib/auditLogger';
import {
  deriveUserHandle,
  dispatchMentionNotifications,
  resolveMentionedUsers,
  type MentionableUser,
} from '../../lib/mentions';

interface TaskCommentItem {
  id: string;
  task_id: string;
  user_id: string;
  author_name: string;
  author_email?: string | null;
  body: string;
  created_at: string;
}

interface TaskCommentsWithMentionsProps {
  taskId: string;
  taskTitle?: string;
  projectId?: string;
  linkPath?: string;
}

function detectLiquidGlassTheme(themeMode?: string): { isGlass: boolean; isDark: boolean } {
  const mode = (themeMode || '').toLowerCase();
  let isDark = typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
  if (mode.includes('dark')) isDark = true;
  if (mode.includes('light')) isDark = false;

  if (mode.includes('aqua') || mode.includes('glass') || mode.includes('liquid')) {
    return { isGlass: true, isDark };
  }

  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    const dataTheme = (root.getAttribute('data-theme') || '').toLowerCase();
    if (
      dataTheme.includes('aqua') ||
      dataTheme.includes('glass') ||
      dataTheme.includes('liquid') ||
      root.classList.contains('aqua-light') ||
      root.classList.contains('aqua-dark') ||
      root.classList.contains('liquid-glass') ||
      Boolean(document.querySelector('.aqua-glass-page, .aqua-pond-page'))
    ) {
      return { isGlass: true, isDark };
    }
  }

  return { isGlass: false, isDark };
}

function renderCommentWithHighlightedMentions(body: string, accentClass: string) {
  const parts = body.split(/(@[a-zA-Z0-9._-]{2,32})/g);
  return parts.map((part, idx) => {
    if (part.startsWith('@') && part.length > 2) {
      return (
        <span
          key={idx}
          className={`rounded px-1 py-0.5 font-mono text-[11px] font-bold ${accentClass} bg-white/25 dark:bg-white/10`}
        >
          {part}
        </span>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export default function TaskCommentsWithMentions({
  taskId,
  taskTitle = 'Task',
  projectId,
  linkPath,
}: TaskCommentsWithMentionsProps) {
  const theme = useAccentTheme();
  const { themeMode } = useTheme();
  const { user, session } = useAuth();

  const [glassState, setGlassState] = useState(() => detectLiquidGlassTheme(themeMode));

  useEffect(() => {
    setGlassState(detectLiquidGlassTheme(themeMode));
    if (typeof document === 'undefined') return;

    const observer = new MutationObserver(() => {
      setGlassState(detectLiquidGlassTheme(themeMode));
    });

    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'data-theme'],
    });

    return () => observer.disconnect();
  }, [themeMode]);

  const { isGlass: isGlassTheme, isDark: isGlassDark } = glassState;

  const panelGlassStyle: CSSProperties | undefined = isGlassTheme
    ? {
        backgroundColor: isGlassDark
          ? 'rgba(15, 23, 42, 0.32)'
          : 'rgba(255, 255, 255, 0.18)',
        backdropFilter: 'blur(24px) saturate(165%)',
        WebkitBackdropFilter: 'blur(24px) saturate(165%)',
        borderColor: isGlassDark
          ? 'rgba(255, 255, 255, 0.16)'
          : 'rgba(255, 255, 255, 0.55)',
      }
    : undefined;

  const itemGlassStyle: CSSProperties | undefined = isGlassTheme
    ? {
        backgroundColor: isGlassDark
          ? 'rgba(255, 255, 255, 0.06)'
          : 'rgba(255, 255, 255, 0.24)',
        backdropFilter: 'blur(14px)',
        WebkitBackdropFilter: 'blur(14px)',
        borderColor: isGlassDark
          ? 'rgba(255, 255, 255, 0.12)'
          : 'rgba(255, 255, 255, 0.45)',
      }
    : undefined;

  const [comments, setComments] = useState<TaskCommentItem[]>([]);
  const [members, setMembers] = useState<MentionableUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [draft, setDraft] = useState('');
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionStartIdx, setMentionStartIdx] = useState<number>(-1);
  const [selectedSuggestionIdx, setSelectedSuggestionIdx] = useState(0);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const currentAuthorName = useMemo(() => {
    const authMeta = session?.user?.user_metadata as Record<string, unknown> | undefined;
    const profileRecord = (user ?? {}) as Record<string, unknown>;
    return (
      (typeof profileRecord.full_name === 'string' && profileRecord.full_name) ||
      (typeof profileRecord.name === 'string' && profileRecord.name) ||
      (typeof authMeta?.full_name === 'string' && authMeta.full_name) ||
      (typeof authMeta?.name === 'string' && authMeta.name) ||
      user?.email?.split('@')[0] ||
      'Teammate'
    );
  }, [session?.user?.user_metadata, user]);

  const loadCommentsAndMembers = useCallback(async () => {
    if (!taskId) return;
    setLoading(true);
    try {
      const [{ data: commentRows }, { data: userRows }] = await Promise.all([
        (supabase as any)
          .from('task_comments')
          .select('*')
          .eq('task_id', taskId)
          .order('created_at', { ascending: true }),
        supabase.from('users').select('*').limit(50),
      ]);

      if (Array.isArray(commentRows)) {
        setComments(commentRows as unknown as TaskCommentItem[]);
      }

      if (Array.isArray(userRows)) {
        const mapped: MentionableUser[] = (userRows as unknown as Record<string, unknown>[]).map(
          (row) => {
            const id = String(row.id || '');
            const email = typeof row.email === 'string' ? row.email : undefined;
            const fullName =
              (typeof row.full_name === 'string' && row.full_name) ||
              (typeof row.name === 'string' && row.name) ||
              email?.split('@')[0] ||
              'Member';
            const username = typeof row.username === 'string' ? row.username : null;

            return {
              id,
              handle: deriveUserHandle({ username, fullName, email, id }),
              displayName: fullName,
              email,
            };
          }
        );
        setMembers(mapped.filter((m) => Boolean(m.id)));
      }
    } catch (err) {
      console.error('Failed to load comments or team members:', err);
    } finally {
      setLoading(false);
    }
  }, [taskId]);

  useEffect(() => {
    void loadCommentsAndMembers();
  }, [loadCommentsAndMembers]);

  useEffect(() => {
    if (!taskId) return;
    const channel = supabase
      .channel(`task-comments:${taskId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'task_comments',
          filter: `task_id=eq.${taskId}`,
        },
        () => {
          void loadCommentsAndMembers();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [loadCommentsAndMembers, taskId]);

  const matchingSuggestions = useMemo(() => {
    if (mentionQuery === null) return [];
    const q = mentionQuery.toLowerCase();
    return members
      .filter(
        (m) =>
          m.handle.includes(q) ||
          m.displayName.toLowerCase().includes(q) ||
          (m.email && m.email.toLowerCase().includes(q))
      )
      .slice(0, 6);
  }, [members, mentionQuery]);

  const handleDraftChange = (nextValue: string, cursorPos: number) => {
    setDraft(nextValue);
    const beforeCursor = nextValue.slice(0, cursorPos);
    const match = beforeCursor.match(/(?:^|\s)@([a-zA-Z0-9._-]*)$/);

    if (match) {
      const typed = match[1] ?? '';
      const atPosition = beforeCursor.lastIndexOf('@');
      setMentionQuery(typed);
      setMentionStartIdx(atPosition);
      setSelectedSuggestionIdx(0);
    } else {
      setMentionQuery(null);
      setMentionStartIdx(-1);
    }
  };

  const applyMentionSuggestion = (member: MentionableUser) => {
    if (mentionStartIdx < 0) return;
    const textarea = textareaRef.current;
    const cursorPos = textarea?.selectionStart ?? draft.length;

    const before = draft.slice(0, mentionStartIdx);
    const after = draft.slice(cursorPos);
    const inserted = `@${member.handle} `;
    const nextText = `${before}${inserted}${after}`;

    setDraft(nextText);
    setMentionQuery(null);
    setMentionStartIdx(-1);

    window.requestAnimationFrame(() => {
      if (textarea) {
        const nextCursor = before.length + inserted.length;
        textarea.focus();
        textarea.setSelectionRange(nextCursor, nextCursor);
      }
    });
  };

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (mentionQuery !== null && matchingSuggestions.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedSuggestionIdx((prev) => (prev + 1) % matchingSuggestions.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedSuggestionIdx(
          (prev) => (prev - 1 + matchingSuggestions.length) % matchingSuggestions.length
        );
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        const chosen = matchingSuggestions[selectedSuggestionIdx];
        if (chosen) {
          applyMentionSuggestion(chosen);
        }
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setMentionQuery(null);
        return;
      }
    }

    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      void submitComment();
    }
  };

  const submitComment = async () => {
    const cleanBody = draft.trim();
    if (!cleanBody || !user?.id) return;

    setSubmitting(true);
    try {
      const mentionedUsers = resolveMentionedUsers(cleanBody, members);
      const mentionedIds = mentionedUsers.map((m) => m.id);

      const { data, error } = await (supabase as any)
        .from('task_comments')
        .insert({
          task_id: taskId,
          project_id: projectId || null,
          user_id: user.id,
          author_name: currentAuthorName,
          author_email: user.email || null,
          body: cleanBody,
          mentioned_user_ids: mentionedIds,
        })
        .select('*')
        .single();

      if (error) throw error;

      if (data) {
        setComments((prev) =>
          prev.some((c) => c.id === data.id) ? prev : [...prev, data as TaskCommentItem]
        );
      }

      if (mentionedUsers.length > 0) {
        await dispatchMentionNotifications({
          mentionedUsers,
          actorId: user.id,
          actorName: currentAuthorName,
          contextTitle: taskTitle,
          snippet: cleanBody,
          link: linkPath,
        });
      }

      await recordAuditLog(`Commented on task "${taskTitle}"`, 'tasks', {
        taskId,
        mentions: mentionedUsers.length,
      });

      setDraft('');
      setMentionQuery(null);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to post comment.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitComment();
  };

  const handleDeleteComment = async (commentId: string) => {
    try {
      const { error } = await (supabase as any)
        .from('task_comments')
        .delete()
        .eq('id', commentId);

      if (error) throw error;
      setComments((prev) => prev.filter((c) => c.id !== commentId));
      toast.success('Comment deleted.');
    } catch {
      toast.error('Could not delete comment.');
    }
  };

  return (
    <div
      data-aqua-surface={isGlassTheme ? '' : undefined}
      style={panelGlassStyle}
      className={`space-y-4 rounded-2xl border p-4 transition-colors ${
        isGlassTheme
          ? 'shadow-xl'
          : 'border-gray-200/90 bg-white dark:border-gray-800 dark:bg-[#161b22]'
      }`}
    >
      <div
        className={`flex items-center justify-between border-b pb-3 ${
          isGlassTheme
            ? 'border-white/30 dark:border-white/10'
            : 'border-gray-100 dark:border-gray-800'
        }`}
      >
        <div className="flex items-center gap-2">
          <MessageSquare size={15} className={theme.textAccent} />
          <h4 className="text-xs font-bold text-gray-900 dark:text-white">
            Activity &amp; Comments
          </h4>
          <span
            style={itemGlassStyle}
            className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
              isGlassTheme
                ? 'border text-gray-800 dark:text-gray-200'
                : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300'
            }`}
          >
            {comments.length}
          </span>
        </div>

        <span className="inline-flex items-center gap-1 text-[11px] text-gray-600 dark:text-gray-400">
          <AtSign size={11} />
          <span>Type @ to mention</span>
        </span>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-6 text-xs text-gray-500 dark:text-gray-400">
          <Loader2 size={15} className={`mr-2 animate-spin ${theme.textAccent}`} />
          <span>Loading activity...</span>
        </div>
      ) : comments.length === 0 ? (
        <p className="py-4 text-center text-xs text-gray-600 dark:text-gray-400">
          No comments yet. Mention a teammate with <code className="font-mono">@username</code> to notify them.
        </p>
      ) : (
        <div className="max-h-64 space-y-2.5 overflow-y-auto pr-1">
          {comments.map((comment) => (
            <div
              key={comment.id}
              style={itemGlassStyle}
              className={`rounded-xl border p-3 text-xs ${
                isGlassTheme
                  ? ''
                  : 'border-gray-100 bg-gray-50/80 dark:border-gray-800/80 dark:bg-[#0d1117]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-gray-900 dark:text-white">
                    {comment.author_name}
                  </span>
                  <span className="text-[10px] text-gray-500 dark:text-gray-400">
                    {new Date(comment.created_at).toLocaleString([], {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>

                {comment.user_id === user?.id && (
                  <button
                    type="button"
                    onClick={() => void handleDeleteComment(comment.id)}
                    aria-label="Delete comment"
                    className="rounded p-1 text-gray-500 transition hover:text-rose-500 dark:text-gray-400"
                  >
                    <Trash2 size={12} />
                  </button>
                )}
              </div>

              <p className="mt-1.5 whitespace-pre-wrap leading-relaxed text-gray-800 dark:text-gray-200">
                {renderCommentWithHighlightedMentions(comment.body, theme.textAccent)}
              </p>
            </div>
          ))}
        </div>
      )}

      <form onSubmit={handleFormSubmit} className="relative space-y-2">
        {mentionQuery !== null && matchingSuggestions.length > 0 && (
          <div
            style={panelGlassStyle}
            className={`absolute bottom-full left-0 z-20 mb-1.5 w-64 overflow-hidden rounded-xl border shadow-xl ${
              isGlassTheme ? '' : 'border-gray-200 bg-white dark:border-gray-700 dark:bg-[#161b22]'
            }`}
          >
            {matchingSuggestions.map((member, idx) => (
              <button
                key={member.id}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  applyMentionSuggestion(member);
                }}
                className={`flex w-full items-center justify-between px-3 py-2 text-left text-xs transition ${
                  idx === selectedSuggestionIdx
                    ? `${theme.bgSubtle} ${theme.textAccent}`
                    : 'text-gray-800 hover:bg-white/30 dark:text-gray-200 dark:hover:bg-white/10'
                }`}
              >
                <span className="truncate font-semibold">{member.displayName}</span>
                <span className="ml-2 font-mono text-[10px] text-gray-500 dark:text-gray-400">
                  @{member.handle}
                </span>
              </button>
            ))}
          </div>
        )}

        <textarea
          ref={textareaRef}
          rows={2}
          value={draft}
          onChange={(e) => handleDraftChange(e.target.value, e.target.selectionStart ?? e.target.value.length)}
          onKeyDown={handleTextareaKeyDown}
          style={itemGlassStyle}
          placeholder="Write an update or @mention a teammate... (Ctrl+Enter to send)"
          className={`w-full resize-none rounded-xl border px-3.5 py-2.5 text-xs text-gray-900 placeholder:text-gray-500 outline-none transition focus-visible:ring-2 dark:text-white dark:placeholder:text-gray-400 ${
            isGlassTheme ? '' : 'border-gray-200 bg-gray-50/80 focus:bg-white dark:border-gray-800 dark:bg-[#0d1117]'
          } ${theme.ringAccent}`}
        />

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={submitting || !draft.trim()}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white shadow-sm transition active:scale-95 disabled:opacity-45 ${theme.btnPrimary}`}
          >
            {submitting ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
            <span>Comment</span>
          </button>
        </div>
      </form>
    </div>
  );
}