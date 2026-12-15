import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  GitBranch,
  GitPullRequest,
  GitCommit,
  CircleDot,
  Users,
  Sparkles,
  AlertTriangle,
  CheckSquare,
  Plus,
  ExternalLink,
  RefreshCw,
  Loader2,
  FileCode2,
  Eye,
  Columns2,
  Save,
  Copy,
  Check,
  KeyRound,
  Video,
  Clock,
  Trash2,
  Edit2,
  ArrowUpDown,
  Filter,
  X,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useAccentTheme } from '../../lib/useAccentTheme';
import {
  createMeetingInviteUrl,
  formatMeetingCode,
  getMeetingInviteOrigin,
} from '../../lib/meetingConfig';
import { MeetingPassTicket } from '../components/ui/MeetingPassTicket';

type RetroTab = 'insights' | 'readme' | 'session';
type EditorViewMode = 'split' | 'write' | 'preview';
type RetroBucket = 'went_well' | 'friction' | 'action_item';

interface GitHubPullRequest {
  id: number;
  number: number;
  title: string;
  html_url: string;
  created_at: string;
  merged_at: string | null;
  state: string;
  additions?: number;
  deletions?: number;
  user: {
    login: string;
    avatar_url: string;
  } | null;
  labels: { name: string; color: string }[];
}

interface GitHubIssue {
  id: number;
  number: number;
  title: string;
  html_url: string;
  state: string;
  created_at: string;
  closed_at: string | null;
  pull_request?: unknown;
  user: {
    login: string;
  } | null;
  labels: { name: string }[];
}

interface GitHubCommitItem {
  sha: string;
  html_url: string;
  commit: {
    message: string;
    author: {
      name: string;
      date: string;
    } | null;
  };
  author: {
    login: string;
    avatar_url: string;
  } | null;
}

interface RetroNoteItem {
  id: string;
  bucket: RetroBucket;
  text: string;
  sourceUrl?: string;
  sourceLabel?: string;
  convertedTaskId?: string;
}

interface ProjectOption {
  id: string;
  name: string;
}

interface ActiveMeeting {
  id: string;
  project_id: string;
  title: string;
  created_at: string;
  invite_code: string;
}

const STORAGE_REPO_KEY = 'pf_github_retro_repo';
const STORAGE_TOKEN_KEY = 'pf_github_retro_token';
const STORAGE_NOTES_PREFIX = 'pf_github_retro_notes_';
const STORAGE_README_PREFIX = 'pf_github_retro_readme_';

function encodeBase64Utf8(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  return btoa(binary);
}

function decodeBase64Utf8(base64: string): string {
  const clean = base64.replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderMarkdownPreview(markdown: string): string {
  const escaped = escapeHtml(markdown);

  // Fenced code blocks
  const codeBlocks: string[] = [];
  let text = escaped.replace(/```([\w-]*)\n([\s\S]*?)```/g, (_match, lang: string, code: string) => {
    const idx = codeBlocks.length;
    codeBlocks.push(
      `<pre class="my-3 overflow-x-auto rounded-xl border border-gray-200 bg-gray-950 p-3.5 text-xs leading-relaxed text-gray-100 dark:border-gray-800"><code data-lang="${lang}">${code.trimEnd()}</code></pre>`
    );
    return `@@CODE_BLOCK_${idx}@@`;
  });

  // Inline formatting
  const formatInline = (line: string): string =>
    line
      .replace(
        /!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)/g,
        '<img src="$2" alt="$1" class="my-2 inline-block max-w-full rounded-lg" />'
      )
      .replace(
        /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
        '<a href="$2" target="_blank" rel="noreferrer" class="font-medium text-indigo-600 underline hover:text-indigo-500 dark:text-indigo-400">$1</a>'
      )
      .replace(
        /`([^`]+)`/g,
        '<code class="rounded bg-gray-100 px-1.5 py-0.5 font-mono text-[12px] text-rose-600 dark:bg-gray-800 dark:text-rose-300">$1</code>'
      )
      .replace(/\*\*([^*]+)\*\*/g, '<strong class="font-bold text-gray-900 dark:text-white">$1</strong>')
      .replace(/\*([^*]+)\*/g, '<em class="italic">$1</em>')
      .replace(/~~([^~]+)~~/g, '<del class="opacity-70">$1</del>');

  const lines = text.split('\n');
  const htmlParts: string[] = [];
  let inList = false;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    if (/^@@CODE_BLOCK_\d+@@$/.test(trimmed)) {
      if (inList) {
        htmlParts.push('</ul>');
        inList = false;
      }
      htmlParts.push(trimmed);
      continue;
    }

    if (!trimmed) {
      if (inList) {
        htmlParts.push('</ul>');
        inList = false;
      }
      continue;
    }

    if (/^---+$/.test(trimmed)) {
      if (inList) {
        htmlParts.push('</ul>');
        inList = false;
      }
      htmlParts.push('<hr class="my-4 border-gray-200 dark:border-gray-800" />');
      continue;
    }

    const headingMatch = /^(#{1,4})\s+(.*)$/.exec(trimmed);
    if (headingMatch) {
      if (inList) {
        htmlParts.push('</ul>');
        inList = false;
      }
      const level = headingMatch[1]?.length ?? 1;
      const content = formatInline(headingMatch[2] ?? '');
      const styles: Record<number, string> = {
        1: 'mt-2 mb-3 border-b border-gray-200 pb-2 text-2xl font-black tracking-tight text-gray-900 dark:border-gray-800 dark:text-white',
        2: 'mt-5 mb-2.5 border-b border-gray-100 pb-1.5 text-lg font-bold text-gray-900 dark:border-gray-800/80 dark:text-white',
        3: 'mt-4 mb-2 text-base font-bold text-gray-900 dark:text-white',
        4: 'mt-3 mb-1.5 text-sm font-bold uppercase tracking-wider text-gray-700 dark:text-gray-300',
      };
      htmlParts.push(`<h${level} class="${styles[level] ?? styles[3]}">${content}</h${level}>`);
      continue;
    }

    const blockquoteMatch = /^&gt;\s?(.*)$/.exec(trimmed);
    if (blockquoteMatch) {
      if (inList) {
        htmlParts.push('</ul>');
        inList = false;
      }
      htmlParts.push(
        `<blockquote class="my-2.5 border-l-4 border-indigo-500/60 bg-indigo-50/50 py-1.5 pl-3.5 text-xs italic text-gray-700 dark:bg-indigo-950/25 dark:text-gray-300">${formatInline(
          blockquoteMatch[1] ?? ''
        )}</blockquote>`
      );
      continue;
    }

    const taskMatch = /^[-*]\s+\[( |x|X)\]\s+(.*)$/.exec(trimmed);
    if (taskMatch) {
      if (!inList) {
        htmlParts.push('<ul class="my-2 space-y-1.5 pl-1">');
        inList = true;
      }
      const checked = (taskMatch[1] ?? '').toLowerCase() === 'x';
      htmlParts.push(
        `<li class="flex items-start gap-2 text-sm text-gray-700 dark:text-gray-300"><input type="checkbox" disabled ${
          checked ? 'checked' : ''
        } class="mt-1 rounded border-gray-300" /><span class="${
          checked ? 'line-through opacity-70' : ''
        }">${formatInline(taskMatch[2] ?? '')}</span></li>`
      );
      continue;
    }

    const listMatch = /^[-*+]\s+(.*)$/.exec(trimmed);
    if (listMatch) {
      if (!inList) {
        htmlParts.push('<ul class="my-2 list-disc space-y-1 pl-5 text-sm text-gray-700 dark:text-gray-300">');
        inList = true;
      }
      htmlParts.push(`<li>${formatInline(listMatch[1] ?? '')}</li>`);
      continue;
    }

    if (inList) {
      htmlParts.push('</ul>');
      inList = false;
    }
    htmlParts.push(`<p class="my-2 text-sm leading-relaxed text-gray-700 dark:text-gray-300">${formatInline(trimmed)}</p>`);
  }

  if (inList) {
    htmlParts.push('</ul>');
  }

  let rendered = htmlParts.join('\n');
  codeBlocks.forEach((block, idx) => {
    rendered = rendered.replace(`@@CODE_BLOCK_${idx}@@`, block);
  });

  return rendered;
}

const DEFAULT_README_TEMPLATE = `# ProjectFlow — Sprint Retrospective & Engineering Overview

Welcome to our workspace repository. Edit this \`README.md\` on the left and watch the live GitHub-flavored preview update on the right.

## Highlights This Sprint
- Shipped holographic **Meeting Pass** tickets with scannable Code 128 barcodes
- Upgraded workspace switches and real-time presence indicators
- Streamlined retrospective action items into trackable tasks

## Quick Start
\`\`\`bash
npm install
npm run dev
\`\`\`

## Retrospective Checklist
- [x] Review merged pull requests and release notes
- [x] Identify friction points and reverted commits
- [ ] Assign follow-up action items to sprint board
`;

export default function GitHubRetrospectives() {
  const { user } = useAuth();
  const { themeMode } = useTheme();
  const isAquaTheme = themeMode === 'aqua-light' || themeMode === 'aqua-dark';
  const theme = useAccentTheme();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState<RetroTab>('insights');
  const [repoSlug, setRepoSlug] = useState<string>(() => {
    if (typeof window === 'undefined') return 'ShashwatEv/ProjectFlow';
    return localStorage.getItem(STORAGE_REPO_KEY) || 'ShashwatEv/ProjectFlow';
  });
  const [repoInput, setRepoInput] = useState(repoSlug);
  const [githubToken, setGithubToken] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    return localStorage.getItem(STORAGE_TOKEN_KEY) || '';
  });
  const [showTokenInput, setShowTokenInput] = useState(false);
  const [windowDays, setWindowDays] = useState<number>(14);

  // GitHub Data State
  const [loadingGithub, setLoadingGithub] = useState(false);
  const [githubError, setGithubError] = useState<string | null>(null);
  const [pulls, setPulls] = useState<GitHubPullRequest[]>([]);
  const [issues, setIssues] = useState<GitHubIssue[]>([]);
  const [commits, setCommits] = useState<GitHubCommitItem[]>([]);

  // Retro Board Notes + Task Conversion
  const [notes, setNotes] = useState<RetroNoteItem[]>([]);
  const [newNoteBucket, setNewNoteBucket] = useState<RetroBucket>('went_well');
  const [newNoteText, setNewNoteText] = useState('');
  const [convertingNoteId, setConvertingNoteId] = useState<string | null>(null);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingNoteText, setEditingNoteText] = useState('');

  // Live README.md Editor & Preview State
  const [readmeContent, setReadmeContent] = useState<string>(DEFAULT_README_TEMPLATE);
  const [readmeSha, setReadmeSha] = useState<string | null>(null);
  const [readmePath, setReadmePath] = useState<string>('README.md');
  const [editorMode, setEditorMode] = useState<EditorViewMode>('split');
  const [loadingReadme, setLoadingReadme] = useState(false);
  const [savingReadme, setSavingReadme] = useState(false);
  const [commitMessage, setCommitMessage] = useState('docs: update README.md from ProjectFlow Retrospectives');
  const [copiedReadme, setCopiedReadme] = useState(false);

  // Projects + Retro Live Meeting Pass
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [retroMeeting, setRetroMeeting] = useState<ActiveMeeting | null>(null);
  const [creatingMeeting, setCreatingMeeting] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // UI State
  const [showFilters, setShowFilters] = useState(false);
  const [sortBy, setSortBy] = useState<'date' | 'author' | 'title'>('date');
  const [filterAuthor, setFilterAuthor] = useState<string>('');

  const authHeaders = useMemo(() => {
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
    };
    if (githubToken.trim()) {
      headers.Authorization = `Bearer ${githubToken.trim()}`;
    }
    return headers;
  }, [githubToken]);

  // Load saved retro notes & README draft for repo
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const savedNotes = localStorage.getItem(`${STORAGE_NOTES_PREFIX}${repoSlug}`);
      setNotes(savedNotes ? (JSON.parse(savedNotes) as RetroNoteItem[]) : []);
    } catch {
      setNotes([]);
    }

    const savedReadme = localStorage.getItem(`${STORAGE_README_PREFIX}${repoSlug}`);
    if (savedReadme !== null) {
      setReadmeContent(savedReadme);
    }
  }, [repoSlug]);

  const persistNotes = useCallback(
    (nextNotes: RetroNoteItem[]) => {
      setNotes(nextNotes);
      if (typeof window !== 'undefined') {
        localStorage.setItem(`${STORAGE_NOTES_PREFIX}${repoSlug}`, JSON.stringify(nextNotes));
      }
    },
    [repoSlug]
  );

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Cmd/Ctrl + K for search focus
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('open-command-palette'));
      }
      // Escape to close modals
      if (e.key === 'Escape') {
        setShowTokenInput(false);
        setEditingNoteId(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Fetch GitHub PRs, Issues, Commits
  const fetchGitHubActivity = useCallback(async () => {
    const cleanRepo = repoSlug.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\/+$/, '');
    if (!cleanRepo.includes('/')) {
      setGithubError('Enter a valid repository in "owner/repo" format.');
      return;
    }

    setLoadingGithub(true);
    setGithubError(null);

    const sinceDate = new Date();
    sinceDate.setDate(sinceDate.getDate() - windowDays);
    const sinceIso = sinceDate.toISOString();

    try {
      const [pullsRes, issuesRes, commitsRes] = await Promise.all([
        fetch(
          `https://api.github.com/repos/${cleanRepo}/pulls?state=all&sort=updated&direction=desc&per_page=40`,
          { headers: authHeaders }
        ),
        fetch(
          `https://api.github.com/repos/${cleanRepo}/issues?state=closed&since=${encodeURIComponent(sinceIso)}&per_page=40`,
          { headers: authHeaders }
        ),
        fetch(
          `https://api.github.com/repos/${cleanRepo}/commits?since=${encodeURIComponent(sinceIso)}&per_page=40`,
          { headers: authHeaders }
        ),
      ]);

      if (!pullsRes.ok) {
        if (pullsRes.status === 404) {
          throw new Error(`Repository "${cleanRepo}" was not found or is private (add a GitHub token to access private repos).`);
        }
        if (pullsRes.status === 403) {
          throw new Error('GitHub API rate limit reached. Add a Personal Access Token to continue.');
        }
        throw new Error(`GitHub API error (${pullsRes.status})`);
      }

      const [pullsData, issuesData, commitsData] = await Promise.all([
        pullsRes.json() as Promise<GitHubPullRequest[]>,
        issuesRes.ok ? (issuesRes.json() as Promise<GitHubIssue[]>) : Promise.resolve([]),
        commitsRes.ok ? (commitsRes.json() as Promise<GitHubCommitItem[]>) : Promise.resolve([]),
      ]);

      const filteredPulls = pullsData.filter((pr) => {
        const refDate = pr.merged_at || pr.created_at;
        return new Date(refDate) >= sinceDate;
      });

      const filteredIssues = issuesData.filter((issue) => !issue.pull_request);

      setPulls(filteredPulls);
      setIssues(filteredIssues);
      setCommits(commitsData);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not fetch GitHub activity.';
      setGithubError(msg);
    } finally {
      setLoadingGithub(false);
    }
  }, [authHeaders, repoSlug, windowDays]);

  // Filter and sort PRs
  const filteredPulls = useMemo(() => {
    let result = [...pulls];
    
    if (filterAuthor) {
      result = result.filter(pr => 
        pr.user?.login?.toLowerCase().includes(filterAuthor.toLowerCase()) ||
        pr.title.toLowerCase().includes(filterAuthor.toLowerCase())
      );
    }
    
    switch (sortBy) {
      case 'date':
        result.sort((a, b) => new Date(b.merged_at || b.created_at).getTime() - new Date(a.merged_at || a.created_at).getTime());
        break;
      case 'author':
        result.sort((a, b) => (a.user?.login || '').localeCompare(b.user?.login || ''));
        break;
      case 'title':
        result.sort((a, b) => a.title.localeCompare(b.title));
        break;
    }
    
    return result;
  }, [pulls, filterAuthor, sortBy]);

  // Fetch README.md from GitHub repo
  const fetchRepoReadme = useCallback(async () => {
    const cleanRepo = repoSlug.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\/+$/, '');
    if (!cleanRepo.includes('/')) return;

    setLoadingReadme(true);
    try {
      const res = await fetch(`https://api.github.com/repos/${cleanRepo}/readme`, {
        headers: authHeaders,
      });
      if (!res.ok) {
        if (res.status === 404) {
          setReadmeSha(null);
          toast.info(`No README.md found in ${cleanRepo} yet — editing local draft.`);
          return;
        }
        throw new Error(`Could not load README (${res.status})`);
      }
      const data = (await res.json()) as {
        content?: string;
        sha?: string;
        path?: string;
      };
      if (data.content) {
        const decoded = decodeBase64Utf8(data.content);
        setReadmeContent(decoded);
        if (typeof window !== 'undefined') {
          localStorage.setItem(`${STORAGE_README_PREFIX}${cleanRepo}`, decoded);
        }
      }
      setReadmeSha(data.sha ?? null);
      setReadmePath(data.path || 'README.md');
    } catch (err) {
      console.error('Failed to fetch README:', err);
      toast.error(err instanceof Error ? err.message : 'Failed to load README.md');
    } finally {
      setLoadingReadme(false);
    }
  }, [authHeaders, repoSlug]);

  useEffect(() => {
    void fetchGitHubActivity();
    void fetchRepoReadme();
  }, [fetchGitHubActivity, fetchRepoReadme]);

  // Load workspace projects & active retro meeting pass
  useEffect(() => {
    async function loadWorkspaceContext() {
      try {
        const [{ data: projectRows }, { data: meetingRows }] = await Promise.all([
          supabase.from('projects').select('id, name').order('name'),
          supabase
            .from('project_meetings')
            .select('id, project_id, title, created_at, invite_code, ended_at')
            .is('ended_at', null)
            .order('created_at', { ascending: false })
            .limit(10),
        ]);

        const list = (projectRows || []) as ProjectOption[];
        setProjects(list);
        if (list[0]?.id) {
          setSelectedProjectId((curr) => curr || list[0]!.id);
        }

        const activeList = (meetingRows || []) as ActiveMeeting[];
        const retroMatch =
          activeList.find((m) => m.title.toLowerCase().includes('retro')) || activeList[0] || null;
        setRetroMeeting(retroMatch);
      } catch (err) {
        console.error('Failed to load workspace projects/meetings:', err);
      }
    }

    void loadWorkspaceContext();
  }, []);

  const handleApplyRepo = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = repoInput.trim();
    if (!trimmed) return;
    setRepoSlug(trimmed);
    if (typeof window !== 'undefined') {
      localStorage.setItem(STORAGE_REPO_KEY, trimmed);
      localStorage.setItem(STORAGE_TOKEN_KEY, githubToken.trim());
    }
  };

  // Computed GitHub Metrics (use filtered pulls for displayed metrics)
  const mergedPulls = useMemo(() => filteredPulls.filter((pr) => Boolean(pr.merged_at)), [filteredPulls]);

  const avgMergeHours = useMemo(() => {
    if (mergedPulls.length === 0) return null;
    const totalMs = mergedPulls.reduce((sum, pr) => {
      const start = new Date(pr.created_at).getTime();
      const end = new Date(pr.merged_at as string).getTime();
      return sum + Math.max(0, end - start);
    }, 0);
    return Math.round(totalMs / mergedPulls.length / (1000 * 60 * 60));
  }, [mergedPulls]);

  const contributors = useMemo(() => {
    const map = new Map<string, { login: string; avatar_url: string; count: number }>();
    for (const pr of mergedPulls) {
      if (!pr.user?.login) continue;
      const existing = map.get(pr.user.login) || {
        login: pr.user.login,
        avatar_url: pr.user.avatar_url,
        count: 0,
      };
      existing.count += 1;
      map.set(pr.user.login, existing);
    }
    for (const c of commits) {
      const login = c.author?.login || c.commit.author?.name;
      if (!login) continue;
      const existing = map.get(login) || {
        login,
        avatar_url: c.author?.avatar_url || '/pfp.jpg',
        count: 0,
      };
      existing.count += 1;
      map.set(login, existing);
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [commits, mergedPulls]);

  const addRetroNote = (bucket: RetroBucket, text: string, sourceUrl?: string, sourceLabel?: string) => {
    const clean = text.trim();
    if (!clean) return;
    const item: RetroNoteItem = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      bucket,
      text: clean,
      sourceUrl,
      sourceLabel,
    };
    persistNotes([item, ...notes]);
    toast.success('Added to retrospective board');
  };

  const handleManualNoteSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!newNoteText.trim()) return;
    addRetroNote(newNoteBucket, newNoteText);
    setNewNoteText('');
  };

  const handleEditNote = (note: RetroNoteItem) => {
    setEditingNoteId(note.id);
    setEditingNoteText(note.text);
  };

  const handleSaveEditNote = (noteId: string) => {
    const clean = editingNoteText.trim();
    if (!clean) return;
    const updated = notes.map((n) =>
      n.id === noteId ? { ...n, text: clean } : n
    );
    persistNotes(updated);
    setEditingNoteId(null);
    setEditingNoteText('');
    toast.success('Note updated');
  };

  const handleDeleteNote = (noteId: string) => {
    const updated = notes.filter((n) => n.id !== noteId);
    persistNotes(updated);
    toast.success('Note deleted');
  };

  // Convert Retrospective Action Item -> Real Task in /tasks
  const convertNoteToTask = async (note: RetroNoteItem) => {
    if (!user?.id || convertingNoteId) return;
    setConvertingNoteId(note.id);
    try {
      const description = note.sourceUrl
        ? `Created from GitHub Retrospective (${repoSlug}): ${note.sourceUrl}`
        : `Created from GitHub Retrospective (${repoSlug})`;

      const { data, error } = await supabase
        .from('tasks')
        .insert({
          title: note.text,
          description,
          status: 'todo',
          priority: 'medium',
          assigned_to: user.id,
          user_id: user.id,
          ...(selectedProjectId ? { project_id: selectedProjectId } : {}),
        } as never)
        .select('id')
        .single();

      if (error) throw error;

      const updated = notes.map((n) =>
        n.id === note.id
          ? { ...n, convertedTaskId: String((data as { id?: string } | null)?.id || 'created') }
          : n
      );
      persistNotes(updated);
      toast.success('Action item converted into a sprint task!');
    } catch (err) {
      console.error('Failed to convert note to task:', err);
      toast.error('Could not create task. Check your tasks table permissions.');
    } finally {
      setConvertingNoteId(null);
    }
  };

  // Save/Commit README.md to GitHub (or local draft if no token)
  const handleSaveReadme = async () => {
    if (typeof window !== 'undefined') {
      localStorage.setItem(`${STORAGE_README_PREFIX}${repoSlug}`, readmeContent);
    }

    if (!githubToken.trim()) {
      toast.success('README.md saved locally! Add a GitHub token to commit directly to GitHub.');
      return;
    }

    const cleanRepo = repoSlug.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\/+$/, '');
    setSavingReadme(true);
    try {
      const res = await fetch(`https://api.github.com/repos/${cleanRepo}/contents/${readmePath}`, {
        method: 'PUT',
        headers: {
          ...authHeaders,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: commitMessage.trim() || 'docs: update README.md',
          content: encodeBase64Utf8(readmeContent),
          ...(readmeSha ? { sha: readmeSha } : {}),
        }),
      });

      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { message?: string };
        throw new Error(errBody.message || `Failed to commit README (${res.status})`);
      }

      const result = (await res.json()) as { content?: { sha?: string } };
      if (result.content?.sha) {
        setReadmeSha(result.content.sha);
      }
      toast.success(`Committed ${readmePath} to ${cleanRepo}!`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to commit README.md');
    } finally {
      setSavingReadme(false);
    }
  };

  const handleCopyReadme = async () => {
    try {
      await navigator.clipboard.writeText(readmeContent);
      setCopiedReadme(true);
      setTimeout(() => setCopiedReadme(false), 1800);
      toast.success('README.md markdown copied!');
    } catch {
      toast.error('Could not copy markdown');
    }
  };

  const handleStartRetroMeeting = async () => {
    if (!selectedProjectId || creatingMeeting) return;
    setCreatingMeeting(true);
    try {
      const title = `Sprint Retro · ${repoSlug}`;
      const { data: meetingId, error } = await supabase.rpc('create_project_meeting', {
        p_project_id: selectedProjectId,
        p_title: title,
      });
      if (error) throw error;
      if (typeof meetingId !== 'string') throw new Error('Meeting could not be created.');

      const { data: created, error: fetchErr } = await supabase
        .from('project_meetings')
        .select('id, project_id, title, created_at, invite_code')
        .eq('id', meetingId)
        .single();
      if (fetchErr) throw fetchErr;
      setRetroMeeting(created as ActiveMeeting);
      toast.success('Retrospective meeting room created!');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not start retro meeting.');
    } finally {
      setCreatingMeeting(false);
    }
  };

  const renderedReadmeHtml = useMemo(
    () => renderMarkdownPreview(readmeContent),
    [readmeContent]
  );

  const inviteOrigin = getMeetingInviteOrigin(
    import.meta.env.VITE_APP_URL,
    Boolean(window.projectFlowDesktop?.isDesktop),
    window.location.origin
  );

  const bucketConfig: {
    key: RetroBucket;
    title: string;
    subtitle: string;
    badgeClass: string;
    icon: typeof Sparkles;
  }[] = [
    {
      key: 'went_well',
      title: 'Went Well',
      subtitle: 'Shipped PRs, clean releases & wins',
      badgeClass: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
      icon: Sparkles,
    },
    {
      key: 'friction',
      title: 'Friction & Blockers',
      subtitle: 'Long reviews, bugs & reverted work',
      badgeClass: 'border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400',
      icon: AlertTriangle,
    },
    {
      key: 'action_item',
      title: 'Action Items',
      subtitle: 'Convert directly into sprint tasks',
      badgeClass: `${theme.borderAccent}/30 ${theme.bgSubtle} ${theme.textAccent}`,
      icon: CheckSquare,
    },
  ];

  return (
    <div
      className={`mx-auto max-w-7xl space-y-6 p-5 text-gray-900 dark:text-gray-100 sm:p-6 md:p-8 animate-in fade-in duration-300 ${
        isAquaTheme ? 'aqua-glass-page' : ''
      }`}
    >
      {/* Header */}
      <header className="flex flex-col justify-between gap-4 border-b border-gray-200 pb-6 dark:border-gray-800 lg:flex-row lg:items-center">
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <div
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold ${theme.bgSubtle} ${theme.textAccent} ${theme.borderAccent}/30`}
            >
              <GitBranch size={14} />
              <span>GitHub Retrospectives &amp; README Studio</span>
            </div>
            <Link
              to="/retrospectives"
              className="inline-flex items-center gap-1 rounded-full border border-gray-200 bg-white px-3 py-1 text-xs font-semibold text-gray-600 transition-colors hover:text-gray-900 dark:border-gray-800 dark:bg-[#161b22] dark:text-gray-300 dark:hover:text-white"
            >
              <span>Sprint Retro Board</span>
            </Link>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900 dark:text-white sm:text-3xl">
            Engineering Retrospective
          </h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Review sprint PRs, commits, and issues, convert action items into tasks, and edit your live <code className="font-mono text-xs">README.md</code>.
          </p>
        </div>

        {/* Repo & Window Toolbar */}
        <form onSubmit={handleApplyRepo} className="flex flex-wrap items-center gap-2">
          <div
            data-aqua-surface
            className={`flex items-center rounded-xl border border-gray-200 bg-white px-3 py-1.5 shadow-2xs focus-within:ring-2 dark:border-gray-800 dark:bg-[#161b22] ${theme.ringAccent}`}
          >
            <GitBranch size={15} className="mr-2 text-gray-400" />
            <input
              type="text"
              value={repoInput}
              onChange={(e) => setRepoInput(e.target.value)}
              placeholder="owner/repo"
              aria-label="GitHub repository"
              className="w-44 bg-transparent text-xs font-semibold text-gray-900 outline-none dark:text-white sm:w-52"
            />
          </div>

          <select
            data-aqua-surface
            value={windowDays}
            onChange={(e) => setWindowDays(Number(e.target.value))}
            aria-label="Sprint window"
            className={`h-9 rounded-xl border border-gray-200 bg-white px-3 text-xs font-semibold text-gray-700 outline-none focus-visible:ring-2 dark:border-gray-800 dark:bg-[#161b22] dark:text-gray-200 ${theme.ringAccent}`}
          >
            <option value={7}>Last 7 days</option>
            <option value={14}>Last 14 days (Sprint)</option>
            <option value={30}>Last 30 days</option>
          </select>

          <button
            type="button"
            data-aqua-surface
            onClick={() => setShowTokenInput((prev) => !prev)}
            title="Configure GitHub Personal Access Token for private repos & direct commits"
            className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 ${theme.ringAccent} ${
              githubToken
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50 dark:border-gray-800 dark:bg-[#161b22] dark:text-gray-300'
            }`}
          >
            <KeyRound size={14} />
            <span>{githubToken ? 'Token Set' : 'GitHub Token'}</span>
          </button>

          <button
            type="submit"
            disabled={loadingGithub}
            className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-4 text-xs font-bold shadow-xs transition active:scale-95 focus-visible:outline-none focus-visible:ring-2 disabled:opacity-50 ${theme.btnPrimary} ${theme.ringAccent}`}
          >
            {loadingGithub ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
            <span>Sync</span>
          </button>
        </form>
      </header>

      {/* Optional PAT Input Drawer */}
      {showTokenInput && (
        <div
          data-aqua-surface
          className="flex flex-col justify-between gap-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-xs dark:border-gray-800 dark:bg-[#161b22] sm:flex-row sm:items-center"
        >
          <div className="space-y-0.5">
            <p className="text-xs font-bold text-gray-900 dark:text-white">
              GitHub Personal Access Token (Optional)
            </p>
            <p className="text-[11px] text-gray-500 dark:text-gray-400">
              Stored locally in your browser to access private repositories, avoid API rate limits, and commit <code className="font-mono">README.md</code> edits.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="password"
              value={githubToken}
              onChange={(e) => {
                setGithubToken(e.target.value);
                if (typeof window !== 'undefined') {
                  localStorage.setItem(STORAGE_TOKEN_KEY, e.target.value.trim());
                }
              }}
              placeholder="ghp_xxxxxxxxxxxx"
              className={`h-9 w-56 rounded-xl border border-gray-200 bg-gray-50 px-3 font-mono text-xs text-gray-900 outline-none focus-visible:ring-2 dark:border-gray-700 dark:bg-[#0d1117] dark:text-white ${theme.ringAccent}`}
            />
            <button
              type="button"
              onClick={() => setShowTokenInput(false)}
              className="h-9 rounded-xl bg-gray-100 px-3 text-xs font-semibold text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* Navigation Tabs */}
      <div
        role="tablist"
        aria-label="Retrospective workspace views"
        className="flex flex-wrap items-center gap-2 border-b border-gray-200 pb-3 dark:border-gray-800"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'insights'}
          data-aqua-surface={activeTab !== 'insights' ? '' : undefined}
          onClick={() => setActiveTab('insights')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 ${theme.ringAccent} ${
            activeTab === 'insights'
              ? theme.btnPrimary
              : 'border border-gray-200 bg-white text-gray-600 hover:bg-gray-100 dark:border-gray-800 dark:bg-[#161b22] dark:text-gray-300 dark:hover:bg-gray-800'
          }`}
        >
          <GitPullRequest size={15} />
          <span>Sprint PRs &amp; Retro Board</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'readme'}
          data-aqua-surface={activeTab !== 'readme' ? '' : undefined}
          onClick={() => setActiveTab('readme')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 ${theme.ringAccent} ${
            activeTab === 'readme'
              ? theme.btnPrimary
              : 'border border-gray-200 bg-white text-gray-600 hover:bg-gray-100 dark:border-gray-800 dark:bg-[#161b22] dark:text-gray-300 dark:hover:bg-gray-800'
          }`}
        >
          <FileCode2 size={15} />
          <span>Live README.md Editor &amp; Preview</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'session'}
          data-aqua-surface={activeTab !== 'session' ? '' : undefined}
          onClick={() => setActiveTab('session')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 ${theme.ringAccent} ${
            activeTab === 'session'
              ? theme.btnPrimary
              : 'border border-gray-200 bg-white text-gray-600 hover:bg-gray-100 dark:border-gray-800 dark:bg-[#161b22] dark:text-gray-300 dark:hover:bg-gray-800'
          }`}
        >
          <Video size={15} />
          <span>Retro Meeting Pass</span>
        </button>
      </div>

      {githubError && (
        <div
          role="alert"
          className="rounded-2xl border border-amber-300/70 bg-amber-50/80 px-4 py-3 text-xs font-medium text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-300"
        >
          {githubError}
        </div>
      )}

      {/* TAB 1: SPRINT PRs, COMMITS & RETROSPECTIVE BOARD */}
      {activeTab === 'insights' && (
        <div className="space-y-6">
          {/* KPI Ribbon */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div data-aqua-surface className="dashboard-stat-card rounded-2xl border border-gray-200 bg-white p-4 shadow-2xs dark:border-gray-800 dark:bg-[#161b22]">
              <div className="flex items-center justify-between text-gray-400">
                <span className="text-[11px] font-bold uppercase tracking-wider">Merged PRs</span>
                <GitPullRequest size={16} className="text-purple-500" />
              </div>
              <p className="mt-2 text-2xl font-black tabular-nums text-gray-900 dark:text-white">
                {mergedPulls.length}
              </p>
              <p className="mt-0.5 text-[11px] text-gray-500">
                {pulls.length} total opened/updated
              </p>
            </div>

            <div data-aqua-surface className="dashboard-stat-card rounded-2xl border border-gray-200 bg-white p-4 shadow-2xs dark:border-gray-800 dark:bg-[#161b22]">
              <div className="flex items-center justify-between text-gray-400">
                <span className="text-[11px] font-bold uppercase tracking-wider">Closed Issues</span>
                <CircleDot size={16} className="text-emerald-500" />
              </div>
              <p className="mt-2 text-2xl font-black tabular-nums text-gray-900 dark:text-white">
                {issues.length}
              </p>
              <p className="mt-0.5 text-[11px] text-gray-500">Resolved in {windowDays}d</p>
            </div>

            <div data-aqua-surface className="dashboard-stat-card rounded-2xl border border-gray-200 bg-white p-4 shadow-2xs dark:border-gray-800 dark:bg-[#161b22]">
              <div className="flex items-center justify-between text-gray-400">
                <span className="text-[11px] font-bold uppercase tracking-wider">Commits</span>
                <GitCommit size={16} className="text-blue-500" />
              </div>
              <p className="mt-2 text-2xl font-black tabular-nums text-gray-900 dark:text-white">
                {commits.length}
              </p>
              <p className="mt-0.5 text-[11px] text-gray-500">
                {contributors.length} active contributor{contributors.length === 1 ? '' : 's'}
              </p>
            </div>

            <div data-aqua-surface className="dashboard-stat-card rounded-2xl border border-gray-200 bg-white p-4 shadow-2xs dark:border-gray-800 dark:bg-[#161b22]">
              <div className="flex items-center justify-between text-gray-400">
                <span className="text-[11px] font-bold uppercase tracking-wider">Avg PR Merge</span>
                <Clock size={16} className="text-amber-500" />
              </div>
              <p className="mt-2 text-2xl font-black tabular-nums text-gray-900 dark:text-white">
                {avgMergeHours !== null ? `${avgMergeHours}h` : '—'}
              </p>
              <p className="mt-0.5 text-[11px] text-gray-500">Turnaround velocity</p>
            </div>
          </div>

          {/* 3-Column Retrospective Board with Action Item -> Task Conversion */}
          <section className="space-y-4">
            <div data-aqua-surface className="flex flex-col justify-between gap-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-2xs dark:border-gray-800 dark:bg-[#161b22] sm:flex-row sm:items-center">
              <form onSubmit={handleManualNoteSubmit} className="flex flex-1 flex-wrap items-center gap-2">
                <select
                  value={newNoteBucket}
                  onChange={(e) => setNewNoteBucket(e.target.value as RetroBucket)}
                  aria-label="Retrospective category"
                  className="h-9 rounded-xl border border-gray-200 bg-gray-50 px-3 text-xs font-bold text-gray-800 outline-none dark:border-gray-700 dark:bg-[#0d1117] dark:text-gray-200"
                >
                  <option value="went_well">Went Well</option>
                  <option value="friction">Friction</option>
                  <option value="action_item">Action Item</option>
                </select>
                <input
                  type="text"
                  value={newNoteText}
                  onChange={(e) => setNewNoteText(e.target.value)}
                  placeholder="Capture a sprint observation or follow-up action..."
                  className="h-9 min-w-[220px] flex-1 rounded-xl border border-gray-200 bg-gray-50 px-3.5 text-xs text-gray-900 outline-none dark:border-gray-700 dark:bg-[#0d1117] dark:text-white"
                />
                <button
                  type="submit"
                  className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-4 text-xs font-bold ${theme.btnPrimary}`}
                >
                  <Plus size={14} />
                  <span>Add Note</span>
                </button>
              </form>

              {projects.length > 0 && (
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-semibold text-gray-500">Target Project:</span>
                  <select
                    value={selectedProjectId}
                    onChange={(e) => setSelectedProjectId(e.target.value)}
                    className="h-9 rounded-xl border border-gray-200 bg-gray-50 px-2.5 text-xs font-semibold text-gray-800 outline-none dark:border-gray-700 dark:bg-[#0d1117] dark:text-gray-200"
                  >
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
              {bucketConfig.map((bucket) => {
                const Icon = bucket.icon;
                const bucketNotes = notes.filter((n) => n.bucket === bucket.key);

                return (
                  <div
                    key={bucket.key}
                    data-aqua-surface
                    className="flex flex-col rounded-2xl border border-gray-200 bg-white p-4 shadow-2xs dark:border-gray-800 dark:bg-[#161b22]"
                  >
                    <div className="flex items-center justify-between border-b border-gray-100 pb-3 dark:border-gray-800">
                      <div className="flex items-center gap-2">
                        <span className={`rounded-lg border p-1.5 ${bucket.badgeClass}`}>
                          <Icon size={15} />
                        </span>
                        <div>
                          <h2 className="text-sm font-bold text-gray-900 dark:text-white">
                            {bucket.title}
                          </h2>
                          <p className="text-[11px] text-gray-500">{bucket.subtitle}</p>
                        </div>
                      </div>
                      <span className="rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-bold tabular-nums text-gray-700 dark:bg-gray-800 dark:text-gray-300">
                        {bucketNotes.length}
                      </span>
                    </div>

                    <div className="mt-3 flex-1 space-y-2.5">
                      {bucketNotes.length === 0 ? (
                        <p className="py-8 text-center text-xs text-gray-400">
                          No items yet. Add one above or promote a PR/commit below.
                        </p>
                      ) : (
                        bucketNotes.map((item) => (
                          <div
                            key={item.id}
                            className="space-y-2 rounded-xl border border-gray-100 bg-gray-50/80 p-3 text-xs dark:border-gray-800 dark:bg-[#0d1117]"
                          >
                            {editingNoteId === item.id ? (
                              <div className="space-y-2">
                                <input
                                  type="text"
                                  value={editingNoteText}
                                  onChange={(e) => setEditingNoteText(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      handleSaveEditNote(item.id);
                                    }
                                  }}
                                  aria-label="Edit retrospective note"
                                  className={`w-full rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs text-gray-900 outline-none focus-visible:ring-2 dark:border-gray-700 dark:bg-[#161b22] dark:text-white ${theme.ringAccent}`}
                                  autoFocus
                                />
                                <div className="flex justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setEditingNoteId(null)}
                                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-gray-500 hover:bg-gray-200/70 dark:text-gray-400 dark:hover:bg-gray-800"
                                  >
                                    <X size={11} />
                                    <span>Cancel</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleSaveEditNote(item.id)}
                                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold ${theme.btnPrimary}`}
                                  >
                                    <Check size={11} />
                                    <span>Save</span>
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div className="flex items-start justify-between gap-2">
                                <p className="font-medium leading-relaxed text-gray-900 dark:text-gray-100">
                                  {item.text}
                                </p>
                                <div className="flex shrink-0 items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => handleEditNote(item)}
                                    aria-label="Edit note"
                                    title="Edit note"
                                    className="rounded-md p-1 text-gray-400 transition-colors hover:bg-gray-200/70 hover:text-gray-700 dark:hover:bg-gray-800 dark:hover:text-gray-200"
                                  >
                                    <Edit2 size={12} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteNote(item.id)}
                                    aria-label="Delete note"
                                    title="Delete note"
                                    className="rounded-md p-1 text-gray-400 transition-colors hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400"
                                  >
                                    <Trash2 size={12} />
                                  </button>
                                </div>
                              </div>
                            )}

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                              {item.sourceUrl ? (
                                <a
                                  href={item.sourceUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className={`inline-flex items-center gap-1 text-[11px] font-semibold hover:underline ${theme.textAccent}`}
                                >
                                  <span>{item.sourceLabel || 'GitHub Ref'}</span>
                                  <ExternalLink size={11} />
                                </a>
                              ) : (
                                <span />
                              )}

                              {bucket.key === 'action_item' && (
                                item.convertedTaskId ? (
                                  <button
                                    type="button"
                                    onClick={() => navigate('/tasks')}
                                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400"
                                  >
                                    <Check size={12} />
                                    <span>View in Tasks</span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={convertingNoteId === item.id}
                                    onClick={() => void convertNoteToTask(item)}
                                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition disabled:opacity-50 ${theme.borderAccent}/30 ${theme.bgSubtle} ${theme.textAccent}`}
                                  >
                                    {convertingNoteId === item.id ? (
                                      <Loader2 size={11} className="animate-spin" />
                                    ) : (
                                      <CheckSquare size={11} />
                                    )}
                                    <span>Create Task</span>
                                  </button>
                                )
                              )}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* GitHub Feed: Recent PRs & Contributors */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div
              data-aqua-surface
              className="space-y-3 rounded-2xl border border-gray-200 bg-white p-5 shadow-2xs dark:border-gray-800 dark:bg-[#161b22] lg:col-span-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-gray-900 dark:text-white">
                  Pull Requests in Window (<span className="tabular-nums">{filteredPulls.length}</span>)
                </h3>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowFilters((prev) => !prev)}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                      showFilters || filterAuthor
                        ? `${theme.borderAccent}/40 ${theme.bgSubtle} ${theme.textAccent}`
                        : 'border-gray-200 bg-gray-50 text-gray-600 hover:bg-gray-100 dark:border-gray-700 dark:bg-[#0d1117] dark:text-gray-300'
                    }`}
                  >
                    <Filter size={12} />
                    <span>Filter</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setSortBy((prev) =>
                        prev === 'date' ? 'author' : prev === 'author' ? 'title' : 'date'
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-1 text-[11px] font-semibold text-gray-600 transition hover:bg-gray-100 dark:border-gray-700 dark:bg-[#0d1117] dark:text-gray-300"
                    title="Cycle sort order"
                  >
                    <ArrowUpDown size={12} />
                    <span className="capitalize">{sortBy}</span>
                  </button>
                  <a
                    href={`https://github.com/${repoSlug}`}
                    target="_blank"
                    rel="noreferrer"
                    className={`inline-flex items-center gap-1 text-xs font-semibold hover:underline ${theme.textAccent}`}
                  >
                    <span>Open Repo</span>
                    <ExternalLink size={12} />
                  </a>
                </div>
              </div>

              {showFilters && (
                <div className="flex items-center gap-2 rounded-xl border border-gray-200 bg-gray-50/80 px-3 py-2 dark:border-gray-800 dark:bg-[#0d1117]">
                  <input
                    type="text"
                    value={filterAuthor}
                    onChange={(e) => setFilterAuthor(e.target.value)}
                    placeholder="Filter by PR title or @author..."
                    aria-label="Filter pull requests"
                    className="flex-1 bg-transparent text-xs text-gray-900 outline-none dark:text-white"
                  />
                  {filterAuthor && (
                    <button
                      type="button"
                      onClick={() => setFilterAuthor('')}
                      aria-label="Clear filter"
                      className="rounded p-0.5 text-gray-400 hover:text-gray-700 dark:hover:text-white"
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
              )}

              {filteredPulls.length === 0 ? (
                <p className="py-8 text-center text-xs text-gray-500">
                  {filterAuthor
                    ? `No pull requests matching "${filterAuthor}".`
                    : `No pull requests found in the last ${windowDays} days.`}
                </p>
              ) : (
                <div className="divide-y divide-gray-100 dark:divide-gray-800">
                  {filteredPulls.slice(0, 12).map((pr) => (
                    <div
                      key={pr.id}
                      className="flex flex-col justify-between gap-2 py-3 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                              pr.merged_at
                                ? 'bg-purple-500/15 text-purple-600 dark:text-purple-300'
                                : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                            }`}
                          >
                            {pr.merged_at ? 'Merged' : pr.state}
                          </span>
                          <a
                            href={pr.html_url}
                            target="_blank"
                            rel="noreferrer"
                            className="truncate text-xs font-bold text-gray-900 hover:underline dark:text-white"
                          >
                            <span className="tabular-nums">#{pr.number}</span> {pr.title}
                          </a>
                        </div>
                        <p className="mt-1 text-[11px] text-gray-500">
                          by @{pr.user?.login || 'contributor'} ·{' '}
                          {new Date(pr.merged_at || pr.created_at).toLocaleDateString()}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            addRetroNote(
                              'went_well',
                              `PR #${pr.number}: ${pr.title}`,
                              pr.html_url,
                              `PR #${pr.number}`
                            )
                          }
                          className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[10px] font-bold text-emerald-600 hover:bg-emerald-500/20 dark:text-emerald-400"
                        >
                          + Win
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            addRetroNote(
                              'action_item',
                              `Follow up on PR #${pr.number}: ${pr.title}`,
                              pr.html_url,
                              `PR #${pr.number}`
                            )
                          }
                          className={`rounded-lg border px-2.5 py-1 text-[10px] font-bold transition ${theme.borderAccent}/30 ${theme.bgSubtle} ${theme.textAccent}`}
                        >
                          + Action
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Contributors Card */}
            <div
              data-aqua-surface
              className="space-y-3 rounded-2xl border border-gray-200 bg-white p-5 shadow-2xs dark:border-gray-800 dark:bg-[#161b22]"
            >
              <div className="flex items-center gap-2">
                <Users size={16} className={theme.textAccent} />
                <h3 className="text-sm font-bold text-gray-900 dark:text-white">
                  Active Contributors
                </h3>
              </div>

              {contributors.length === 0 ? (
                <p className="py-8 text-center text-xs text-gray-500">
                  No contributor activity in this window.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {contributors.map((person) => (
                    <div
                      key={person.login}
                      className="flex items-center justify-between rounded-xl border border-gray-100 bg-gray-50/70 p-2.5 dark:border-gray-800 dark:bg-[#0d1117]"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={person.avatar_url}
                          alt={person.login}
                          className="h-7 w-7 rounded-full object-cover"
                        />
                        <span className="truncate text-xs font-bold text-gray-900 dark:text-white">
                          @{person.login}
                        </span>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold tabular-nums ${theme.bgSubtle} ${theme.textAccent}`}
                      >
                        {person.count} events
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: LIVE README.MD EDITOR & PREVIEW */}
      {activeTab === 'readme' && (
        <section className="space-y-4">
          <div
            data-aqua-surface
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-2xs dark:border-gray-800 dark:bg-[#161b22]"
          >
            <div className="flex items-center gap-2">
              <span className="rounded-lg bg-gray-100 px-2.5 py-1 font-mono text-xs font-bold text-gray-800 dark:bg-gray-800 dark:text-gray-200">
                {repoSlug} / {readmePath}
              </span>
              {loadingReadme && <Loader2 size={15} className={`animate-spin ${theme.textAccent}`} />}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* View Switcher */}
              <div className="inline-flex rounded-xl border border-gray-200 bg-gray-50 p-1 dark:border-gray-700 dark:bg-[#0d1117]">
                <button
                  type="button"
                  onClick={() => setEditorMode('write')}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                    editorMode === 'write'
                      ? 'bg-white text-gray-900 shadow-2xs dark:bg-gray-800 dark:text-white'
                      : 'text-gray-500 hover:text-gray-900 dark:hover:text-white'
                  }`}
                >
                  <FileCode2 size={13} />
                  <span>Write</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEditorMode('split')}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                    editorMode === 'split'
                      ? 'bg-white text-gray-900 shadow-2xs dark:bg-gray-800 dark:text-white'
                      : 'text-gray-500 hover:text-gray-900 dark:hover:text-white'
                  }`}
                >
                  <Columns2 size={13} />
                  <span>Split</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEditorMode('preview')}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                    editorMode === 'preview'
                      ? 'bg-white text-gray-900 shadow-2xs dark:bg-gray-800 dark:text-white'
                      : 'text-gray-500 hover:text-gray-900 dark:hover:text-white'
                  }`}
                >
                  <Eye size={13} />
                  <span>Preview</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => void handleCopyReadme()}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 text-xs font-semibold text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-[#0d1117] dark:text-gray-200"
              >
                {copiedReadme ? <Check size={13} className="text-emerald-500" /> : <Copy size={13} />}
                <span>{copiedReadme ? 'Copied' : 'Copy MD'}</span>
              </button>

              <button
                type="button"
                disabled={savingReadme}
                onClick={() => void handleSaveReadme()}
                className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-4 text-xs font-bold shadow-xs transition active:scale-95 disabled:opacity-50 ${theme.btnPrimary}`}
              >
                {savingReadme ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                <span>{githubToken.trim() ? 'Commit to GitHub' : 'Save Draft'}</span>
              </button>
            </div>
          </div>

          {githubToken.trim() && (
            <div className="flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3.5 py-2 dark:border-gray-800 dark:bg-[#161b22]">
              <span className="text-[11px] font-bold text-gray-500">Commit message:</span>
              <input
                type="text"
                value={commitMessage}
                onChange={(e) => setCommitMessage(e.target.value)}
                className="flex-1 bg-transparent text-xs text-gray-900 outline-none dark:text-white"
              />
            </div>
          )}

          {/* Split Markdown Editor & Live Preview */}
          <div
            className={`grid gap-4 ${
              editorMode === 'split' ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'
            }`}
          >
            {(editorMode === 'split' || editorMode === 'write') && (
              <div
                data-aqua-surface
                className="flex flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xs dark:border-gray-800 dark:bg-[#161b22]"
              >
                <div className="border-b border-gray-100 px-4 py-2.5 text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:border-gray-800">
                  Markdown Source
                </div>
                <textarea
                  value={readmeContent}
                  onChange={(e) => {
                    setReadmeContent(e.target.value);
                    if (typeof window !== 'undefined') {
                      localStorage.setItem(`${STORAGE_README_PREFIX}${repoSlug}`, e.target.value);
                    }
                  }}
                  aria-label="README.md markdown editor"
                  spellCheck={false}
                  className="min-h-[460px] w-full flex-1 resize-y bg-gray-50/50 p-4 font-mono text-xs leading-relaxed text-gray-900 outline-none dark:bg-[#0d1117] dark:text-gray-100"
                />
              </div>
            )}

            {(editorMode === 'split' || editorMode === 'preview') && (
              <div
                data-aqua-surface
                className="flex flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xs dark:border-gray-800 dark:bg-[#161b22]"
              >
                <div className="flex items-center justify-between border-b border-gray-100 px-4 py-2.5 text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:border-gray-800">
                  <span>Live GitHub Preview</span>
                  <span className="text-[10px] font-normal normal-case text-emerald-500">
                    Synced in real time
                  </span>
                </div>
                <div
                  className="min-h-[460px] flex-1 overflow-y-auto p-6"
                  dangerouslySetInnerHTML={{ __html: renderedReadmeHtml }}
                />
              </div>
            )}
          </div>
        </section>
      )}

      {/* TAB 3: LIVE RETROSPECTIVE MEETING PASS */}
      {activeTab === 'session' && (
        <section
          data-aqua-surface
          className="grid grid-cols-1 items-center gap-6 rounded-3xl border border-gray-200 bg-white p-6 shadow-2xs dark:border-gray-800 dark:bg-[#161b22] lg:grid-cols-12 md:p-8"
        >
          <div className="space-y-4 lg:col-span-7">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${theme.bgSubtle} ${theme.textAccent} ${theme.borderAccent}/30`}
            >
              <Video size={14} />
              <span>Live Retrospective Call</span>
            </span>
            <h2 className="text-xl font-bold text-gray-900 dark:text-white">
              Host or join your sprint retrospective room
            </h2>
            <p className="text-sm leading-relaxed text-gray-600 dark:text-gray-400">
              Share the holographic pass or let teammates scan the Code 128 barcode to join the live retrospective room directly.
            </p>

            {!retroMeeting && (
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <select
                  value={selectedProjectId}
                  onChange={(e) => setSelectedProjectId(e.target.value)}
                  className="h-11 rounded-xl border border-gray-200 bg-gray-50 px-3 text-xs font-semibold text-gray-800 outline-none dark:border-gray-700 dark:bg-[#0d1117] dark:text-gray-200"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={creatingMeeting || !selectedProjectId}
                  onClick={() => void handleStartRetroMeeting()}
                  className={`inline-flex h-11 items-center gap-2 rounded-xl px-5 text-xs font-bold shadow-sm transition active:scale-95 disabled:opacity-50 ${theme.btnPrimary}`}
                >
                  {creatingMeeting ? <Loader2 size={15} className="animate-spin" /> : <Video size={15} />}
                  <span>Create Retro Meeting Pass</span>
                </button>
              </div>
            )}
          </div>

          <div className="flex justify-center lg:col-span-5">
            {retroMeeting ? (
              (() => {
                const code = formatMeetingCode(retroMeeting.invite_code);
                const inviteUrl = createMeetingInviteUrl(code, inviteOrigin);
                const createdAt = new Date(retroMeeting.created_at);
                const projectName =
                  projects.find((p) => p.id === retroMeeting.project_id)?.name || 'Workspace';

                return (
                  <MeetingPassTicket
                    title={retroMeeting.title}
                    projectName={projectName}
                    dateLabel={createdAt.toLocaleDateString(undefined, {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                    })}
                    timeLabel={createdAt.toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                    joinCode={code}
                    joinUrl={`/meetings/guest/${retroMeeting.id}?code=${code}`}
                    codeCopied={copiedKey === 'retro-code'}
                    inviteCopied={copiedKey === 'retro-link'}
                    onCopyCode={() => {
                      void navigator.clipboard.writeText(code);
                      setCopiedKey('retro-code');
                      setTimeout(() => setCopiedKey(null), 1800);
                      toast.success('Meeting code copied');
                    }}
                    onCopyInvite={() => {
                      void navigator.clipboard.writeText(inviteUrl);
                      setCopiedKey('retro-link');
                      setTimeout(() => setCopiedKey(null), 1800);
                      toast.success('Invite link copied');
                    }}
                  />
                );
              })()
            ) : (
              <div className="rounded-2xl border border-dashed border-gray-300 p-8 text-center text-xs text-gray-500 dark:border-gray-700">
                No active retrospective room yet. Create one on the left to generate your pass.
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}