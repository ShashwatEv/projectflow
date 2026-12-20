import { useState, useEffect, useRef, useMemo, type CSSProperties } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import Editor, { OnMount } from '@monaco-editor/react';
import { ensureMonacoConfigured } from '../../lib/monacoConfig';

ensureMonacoConfigured();
import {
  Code2,
  GitBranch,
  Workflow,
  FileCode,
  Save,
  RefreshCw,
  Key,
  Loader2,
  Laptop,
  Sparkles,
  Bot,
  Send,
  X,
  Copy,
  Check,
  GitPullRequest,
  Lock,
  Unlock,
  FileDiff,
  Users,
  User,
  Plus,
  ArrowDownToLine,
  GitFork,
  WandSparkles,
  Search,
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  GripVertical,
  FilePlus2,
  FolderPlus,
  Trash2,
  RotateCcw,
  CheckSquare,
  Eye,
  MoreHorizontal,
} from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { askGeminiCodeAssistant, generateCodeEdits, type ProposedCodeEdit } from '../../lib/geminiClient';
import { consumeTeamChatCodeHandoff, getPersonalOpenRouterKeyStorageKey } from '../../lib/teamChatCodeHandoff';
import { fetchBranches } from '../../lib/githubService';
import CodeStudioPRModal from '../components/CodeStudioPRModal';
import MonacoDiffModal from '../components/MonacoDiffModal';
import CodeEditReviewModal from '../components/CodeEditReviewModal';
import StudioTerminal from '../components/StudioTerminal';
import ProjectWorkflowCanvas from '../components/ProjectWorkflowCanvas';
import CodeLivePreview, {
  LIVE_PREVIEW_CHANNEL,
  LIVE_PREVIEW_STORAGE_KEY,
  type LivePreviewPayload,
} from './CodeLivePreview';
import { useStudioPresence } from '../../lib/useStudioPresence';
import { dispatchAutomation } from '../../lib/automationTrigger';
import { useAccentTheme } from '../../lib/useAccentTheme';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { toast } from 'sonner';
import { recordAuditLog } from '../../lib/auditLogger';

import { isUserVerified, isSuperAdmin as checkIsSuperAdmin } from '../../lib/constants';

interface Project {
  id: string;
  name: string;
  owner_id?: string | null;
  github_repo?: string | null;
  locked_file?: string | null;
  locked_by?: string | null;
}

interface FileTreeItem {
  path: string;
  type: 'tree' | 'blob';
  sha: string;
}

interface PeerCursor {
  userId: string;
  userName: string;
  lineNumber: number;
  column: number;
  file: string;
}

interface ChatMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  timestamp: string;
}

interface OpenTab {
  path: string;
  sha: string;
  content: string;
  originalContent: string;
  isDirty: boolean;
}

interface LinkedTaskContext {
  id: string;
  title?: string;
  branch?: string;
  projectId?: string | null;
  githubRepo?: string | null;
}

function readInitialLinkedTask(search: string): LinkedTaskContext | null {
  const params = new URLSearchParams(search);
  const queryTaskId = params.get('taskId')?.trim() || '';
  const queryBranch = params.get('branch')?.trim() || '';
  const queryProjectId = params.get('projectId')?.trim() || '';

  let stored: LinkedTaskContext | null = null;
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem('pf_active_task_context');
      if (raw) {
        stored = JSON.parse(raw) as LinkedTaskContext;
      }
    } catch {
      stored = null;
    }
  }

  const resolvedId = queryTaskId || stored?.id || '';
  const resolvedBranch = queryBranch || stored?.branch || '';
  if (!resolvedId && !resolvedBranch) return null;

  return {
    id: resolvedId || 'task',
    title: stored?.title,
    branch: resolvedBranch || undefined,
    projectId: queryProjectId || stored?.projectId || null,
    githubRepo: stored?.githubRepo || null,
  };
}

function isAssistantExcludedPath(path: string) {
  const filename = path.split('/').pop()?.toLowerCase() || '';
  return filename === '.env' || filename.startsWith('.env.');
}

function getGitHubHeaders(token: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github.v3+json',
  };
  const trimmed = token?.trim();
  if (trimmed && trimmed.length > 8 && trimmed !== 'undefined' && trimmed !== 'null') {
    headers['Authorization'] = trimmed.startsWith('github_pat_')
      ? `Bearer ${trimmed}`
      : `token ${trimmed}`;
  }
  return headers;
}

export default function CodeStudio() {
  const navigate = useNavigate();
  const location = useLocation();
  const theme = useAccentTheme();
  const { themeMode, theme: colorMode } = useTheme();
  const isAquaDark = themeMode === 'aqua-dark';
  const isSkyLight = themeMode === 'sky-light';
  const isGlassTheme = isAquaDark || isSkyLight;
  const isDark = colorMode === 'dark' || isAquaDark;

  const { user, session } = useAuth();
  const workflowQuery = new URLSearchParams(location.search);
  const requestedWorkflowProject = workflowQuery.get('workflowProject');
  const isWorkflowViewLink = workflowQuery.get('workflowView') === '1';
  const hasTeamChatAssistantHandoff = workflowQuery.get('assistantHandoff') === '1';

  const [linkedTask, setLinkedTask] = useState<LinkedTaskContext | null>(() =>
    readInitialLinkedTask(location.search)
  );

  useEffect(() => {
    const nextLinked = readInitialLinkedTask(location.search);
    if (nextLinked) {
      setLinkedTask(nextLinked);
      if (nextLinked.projectId) {
        setSelectedProjectId(nextLinked.projectId);
        localStorage.setItem('pf_selected_project_id', nextLinked.projectId);
      }
      if (nextLinked.githubRepo) {
        setRepoInput(nextLinked.githubRepo);
        localStorage.setItem('pf_active_repo', nextLinked.githubRepo);
      }
    }
  }, [location.search]);

  const isSuperAdmin = checkIsSuperAdmin(user?.email, user?.role);
  const isVerified = isUserVerified(user, session);
  const [studioMode, setStudioMode] = useState<'editor' | 'workflow'>(
    requestedWorkflowProject || isWorkflowViewLink ? 'workflow' : 'editor'
  );

  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProject, setActiveProject] = useState<Project | null>(null);

  // Persisted state from localStorage
  const [selectedProjectId, setSelectedProjectId] = useState<string>(() => {
    return (
      requestedWorkflowProject ||
      linkedTask?.projectId ||
      localStorage.getItem('pf_selected_project_id') ||
      ''
    );
  });
  const [repoInput, setRepoInput] = useState<string>(() => {
    return linkedTask?.githubRepo || localStorage.getItem('pf_active_repo') || '';
  });
  const [githubToken, setGithubToken] = useState<string>(
    localStorage.getItem('pf_github_token') || ''
  );
  const [showTokenInput, setShowTokenInput] = useState<boolean>(false);
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState<boolean>(false);
  const moreMenuRef = useRef<HTMLDivElement>(null);

  // Dynamic Repository Owner Avatar
  const [repoOwnerAvatar, setRepoOwnerAvatar] = useState<string>('');

  // Branches & New Branch Modal
  const [branches, setBranches] = useState<string[]>([]);
  const [selectedBranch, setSelectedBranch] = useState<string>('');
  const [isPrModalOpen, setIsPrModalOpen] = useState<boolean>(false);
  const [showNewBranchModal, setShowNewBranchModal] = useState<boolean>(false);
  const [newBranchName, setNewBranchName] = useState<string>('');
  const [isCreatingBranch, setIsCreatingBranch] = useState<boolean>(false);

  // Multi-tab buffer state
  const [openTabs, setOpenTabs] = useState<OpenTab[]>([]);
  const [activeFile, setActiveFile] = useState<string>('');

  // File tree states + search & folder collapse
  const [files, setFiles] = useState<FileTreeItem[]>([]);
  const [fileFilter, setFileFilter] = useState<string>('');
  const [collapsedFolders, setCollapsedFolders] = useState<Record<string, boolean>>({});
  const [loadingFiles, setLoadingFiles] = useState<boolean>(false);
  const [loadingContent, setLoadingContent] = useState<boolean>(false);
  const [savingFile, setSavingFile] = useState<boolean>(false);
  const [fileAction, setFileAction] = useState<'new-file' | 'new-folder' | 'delete' | null>(null);
  const [fileActionPath, setFileActionPath] = useState('');
  const [pendingDeletes, setPendingDeletes] = useState<string[]>([]);
  const [pendingDeleteTarget, setPendingDeleteTarget] = useState<string | null>(null);
  const [pendingCreateTarget, setPendingCreateTarget] = useState<string | null>(null);
  const [isPushingDeletes, setIsPushingDeletes] = useState(false);

  // Diff Modal, Terminal & Resizable Live Preview States
  const [isDiffModalOpen, setIsDiffModalOpen] = useState<boolean>(false);
  const [isTerminalOpen, setIsTerminalOpen] = useState<boolean>(true);
  const [isSplitPreviewOpen, setIsSplitPreviewOpen] = useState<boolean>(false);
  const [previewPaneWidth, setPreviewPaneWidth] = useState(() => {
    if (typeof window === 'undefined') return 440;
    const saved = Number(window.localStorage.getItem('codestudio-preview-width'));
    return Number.isFinite(saved) && saved >= 300 ? Math.min(saved, 760) : 440;
  });
  const [isResizingPreview, setIsResizingPreview] = useState(false);

  // AI Assistant States
  const [showAiDrawer, setShowAiDrawer] = useState<boolean>(false);
  const [assistantWidth, setAssistantWidth] = useState(() => {
    if (typeof window === 'undefined') return 420;
    const savedWidth = Number(window.localStorage.getItem('codestudio-assistant-width'));
    return Number.isFinite(savedWidth) && savedWidth >= 320 ? Math.min(savedWidth, 720) : 420;
  });
  const [isResizingAssistant, setIsResizingAssistant] = useState(false);
  const [aiPrompt, setAiPrompt] = useState<string>('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [aiLoading, setAiLoading] = useState<boolean>(false);
  const [handoffCredentials, setHandoffCredentials] = useState<{ userId: string; apiKey: string } | null>(null);
  const [aiEditMode, setAiEditMode] = useState(false);
  const [contextPaths, setContextPaths] = useState<string[]>([]);
  const [contextSearch, setContextSearch] = useState('');
  const [isContextPickerOpen, setIsContextPickerOpen] = useState(true);
  const [editProposal, setEditProposal] = useState<{
    summary: string;
    edits: ProposedCodeEdit[];
    repo: string;
    branch: string;
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const chatBottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isMoreMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setIsMoreMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsMoreMenuOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isMoreMenuOpen]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const incomingCode = params.get('code');
    if (!incomingCode) return;

    const incomingFile = params.get('file')?.trim() || 'scratchpad.html';
    const shouldOpenPreview = params.get('preview') === '1';

    setStudioMode('editor');
    setOpenTabs((prev) => {
      const existingIdx = prev.findIndex((t) => t.path === incomingFile);
      if (existingIdx >= 0) {
        const next = [...prev];
        const current = next[existingIdx];
        if (current) {
          next[existingIdx] = {
            ...current,
            content: incomingCode,
            isDirty: incomingCode !== current.originalContent,
          };
        }
        return next;
      }
      return [
        ...prev,
        {
          path: incomingFile,
          sha: '',
          content: incomingCode,
          originalContent: '',
          isDirty: true,
        },
      ];
    });
    setActiveFile(incomingFile);
    if (shouldOpenPreview) {
      setIsSplitPreviewOpen(true);
    }

    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.delete('code');
    nextUrl.searchParams.delete('file');
    nextUrl.searchParams.delete('preview');
    window.history.replaceState(
      window.history.state,
      '',
      `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`
    );
  }, [location.search]);

  useEffect(() => {
    if (!hasTeamChatAssistantHandoff || !user?.id) return;
    const handoff = consumeTeamChatCodeHandoff(user.id);
    if (handoff) {
      setShowAiDrawer(true);
      setAiEditMode(true);
      setAiPrompt(handoff.prompt);
      setHandoffCredentials({ userId: handoff.userId, apiKey: handoff.apiKey });
    } else {
      toast.error('The Code Studio assistant request expired. Please retry from team chat.');
    }

    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.delete('assistantHandoff');
    window.history.replaceState(window.history.state, '', `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`);
  }, [hasTeamChatAssistantHandoff, user?.id]);

  useEffect(() => {
    if (!isResizingAssistant) return;
    const updateWidth = (event: PointerEvent) => {
      const maxWidth = Math.max(320, Math.min(720, window.innerWidth * 0.7));
      setAssistantWidth(Math.min(maxWidth, Math.max(320, window.innerWidth - event.clientX)));
    };
    const stopResizing = () => setIsResizingAssistant(false);
    window.addEventListener('pointermove', updateWidth);
    window.addEventListener('pointerup', stopResizing, { once: true });
    return () => {
      window.removeEventListener('pointermove', updateWidth);
      window.removeEventListener('pointerup', stopResizing);
    };
  }, [isResizingAssistant]);

  useEffect(() => {
    window.localStorage.setItem('codestudio-assistant-width', String(assistantWidth));
  }, [assistantWidth]);

  useEffect(() => {
    if (!isResizingPreview) return;
    const onMove = (event: PointerEvent) => {
      const maxWidth = Math.max(300, Math.min(760, window.innerWidth * 0.65));
      setPreviewPaneWidth(Math.min(maxWidth, Math.max(300, window.innerWidth - event.clientX)));
    };
    const onUp = () => setIsResizingPreview(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp, { once: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [isResizingPreview]);

  useEffect(() => {
    window.localStorage.setItem('codestudio-preview-width', String(previewPaneWidth));
  }, [previewPaneWidth]);

  const activePeers = useStudioPresence(selectedProjectId, activeFile);
  const editorRef = useRef<any>(null);
  const decorationsRef = useRef<string[]>([]);
  const [peerCursors, setPeerCursors] = useState<Record<string, PeerCursor>>({});

  const activeTab = openTabs.find((t) => t.path === activeFile);
  const activeFileContent = activeTab ? activeTab.content : '// Select a file from the explorer on the left';
  const originalShaContent = activeTab ? activeTab.originalContent : '';
  const activeFileSha = activeTab ? activeTab.sha : '';

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const payload: LivePreviewPayload = {
      filePath: activeFile || 'index.html',
      code: activeFileContent,
      repo: repoInput,
      branch: selectedBranch,
      updatedAt: Date.now(),
    };
    try {
      localStorage.setItem(LIVE_PREVIEW_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
    if ('BroadcastChannel' in window) {
      const channel = new BroadcastChannel(LIVE_PREVIEW_CHANNEL);
      channel.postMessage(payload);
      channel.close();
    }
  }, [activeFile, activeFileContent, repoInput, selectedBranch]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        if (studioMode === 'editor' && activeFile) {
          e.preventDefault();
          if (activeFile.match(/\.(html|css|jsx|tsx)$/i)) {
            setIsSplitPreviewOpen(true);
            toast.success(`Synced ${activeFile.split('/').pop()} to Live Preview`);
          } else {
            toast.info('Buffer saved in workspace. Click Push to commit to GitHub.');
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeFile, studioMode]);

  const filteredContextFiles = files
    .filter((file) => !isAssistantExcludedPath(file.path))
    .filter((file) => file.path.toLowerCase().includes(contextSearch.trim().toLowerCase()))
    .slice(0, 100);
  const repositoryFolders = [...new Set(files.flatMap((file) => {
    const segments = file.path.split('/');
    return segments.slice(0, -1).map((_, index) => segments.slice(0, index + 1).join('/'));
  }))].sort();

  const groupedExplorer = useMemo(() => {
    const q = fileFilter.trim().toLowerCase();
    const visibleFiles = q
      ? files.filter((f) => f.path.toLowerCase().includes(q))
      : files;

    const rootFiles: FileTreeItem[] = [];
    const folderMap = new Map<string, FileTreeItem[]>();

    for (const item of visibleFiles) {
      const lastSlash = item.path.lastIndexOf('/');
      if (lastSlash === -1) {
        rootFiles.push(item);
      } else {
        const folderPath = item.path.slice(0, lastSlash);
        const list = folderMap.get(folderPath) || [];
        list.push(item);
        folderMap.set(folderPath, list);
      }
    }

    const sortedFolders = [...folderMap.entries()].sort(([a], [b]) => a.localeCompare(b));
    return { rootFiles, sortedFolders };
  }, [fileFilter, files]);

  useEffect(() => {
    if (activeFile && !contextPaths.length) setContextPaths([activeFile]);
  }, [activeFile, contextPaths.length]);

  useEffect(() => {
    if (repoInput && repoInput.includes('/')) {
      const owner = repoInput.split('/')[0]?.trim();
      if (owner) {
        setRepoOwnerAvatar(`https://github.com/${owner}.png`);
      } else {
        setRepoOwnerAvatar('');
      }
    } else {
      setRepoOwnerAvatar('');
    }
  }, [repoInput]);

  useEffect(() => {
    if (showAiDrawer) {
      chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, showAiDrawer]);

  useEffect(() => {
    async function loadProjects() {
      const { data, error } = await supabase
        .from('projects')
        .select('*')
        .order('created_at', { ascending: false });

      if (!error && data && data.length > 0) {
        setProjects(data);

        const savedProjectId =
          requestedWorkflowProject ||
          linkedTask?.projectId ||
          localStorage.getItem('pf_selected_project_id');
        const activeProj =
          data.find((p) => p.id === savedProjectId) ||
          (requestedWorkflowProject ? undefined : data[0]);

        if (activeProj) {
          setSelectedProjectId(activeProj.id);
          setActiveProject(activeProj);
          localStorage.setItem('pf_selected_project_id', activeProj.id);

          const savedRepo = localStorage.getItem('pf_active_repo');
          const repoToUse = savedRepo || activeProj.github_repo || 'octocat/Hello-World';
          setRepoInput(repoToUse);
          localStorage.setItem('pf_active_repo', repoToUse);
        }
      }
    }

    void loadProjects();
  }, [requestedWorkflowProject, linkedTask?.projectId]);

  useEffect(() => {
    if (!selectedProjectId) return;

    const cursorChannel = supabase
      .channel(`studio_cursor_${selectedProjectId}`)
      .on('broadcast', { event: 'cursor_move' }, (payload: any) => {
        const { userId, userName, lineNumber, column, file } = payload.payload;
        if (userId === user?.id) return;

        setPeerCursors((prev) => ({
          ...prev,
          [userId]: { userId, userName, lineNumber, column, file },
        }));
      })
      .subscribe();

    return () => {
      void supabase.removeChannel(cursorChannel);
    };
  }, [selectedProjectId, user?.id]);

  useEffect(() => {
    if (!editorRef.current || !activeFile) return;

    const activeRemoteCursors = Object.values(peerCursors).filter(
      (c) => c.file === activeFile
    );

    const newDecorations = activeRemoteCursors.map((cursor) => ({
      range: {
        startLineNumber: cursor.lineNumber,
        startColumn: cursor.column,
        endLineNumber: cursor.lineNumber,
        endColumn: cursor.column + 1,
      },
      options: {
        className: 'bg-indigo-500/30 border-l-2 border-indigo-400',
        hoverMessage: { value: `**${cursor.userName}** is editing here` },
      },
    }));

    decorationsRef.current = editorRef.current.deltaDecorations(
      decorationsRef.current,
      newDecorations
    );
  }, [peerCursors, activeFile]);

  const handleEditorDidMount: OnMount = (editor) => {
    editorRef.current = editor;

    editor.onDidChangeCursorPosition((e: any) => {
      if (!selectedProjectId || !user?.id || !activeFile) return;

      void supabase.channel(`studio_cursor_${selectedProjectId}`).send({
        type: 'broadcast',
        event: 'cursor_move',
        payload: {
          userId: user.id,
          userName: user.name || 'Team Member',
          lineNumber: e.position.lineNumber,
          column: e.position.column,
          file: activeFile,
        },
      });
    });
  };

  const loadBranches = async () => {
    if (!repoInput.includes('/')) return;
    try {
      const branchList = await fetchBranches(repoInput, githubToken);
      if (branchList && branchList.length > 0) {
        setBranches(branchList);
        if (!selectedBranch || !branchList.includes(selectedBranch)) {
          const targetBranch = branchList.includes('main') ? 'main' : (branchList[0] || 'main');
          setSelectedBranch(targetBranch);
        }
      } else {
        setBranches(['main']);
        setSelectedBranch('main');
      }
    } catch {
      setBranches(['main']);
      setSelectedBranch('main');
    }
  };

  useEffect(() => {
    void loadBranches();
  }, [repoInput, githubToken]);

  const fetchRepoFiles = async (repoName: string, branchName: string) => {
    if (!repoName.includes('/') || !branchName) return;
    setLoadingFiles(true);
    setFiles([]);

    const [owner, repo] = repoName.split('/');

    try {
      const headers = getGitHubHeaders(githubToken);

      let res = await fetch(
        `https://api.github.com/repos/${owner}/${repo}/git/trees/${branchName}?recursive=1`,
        { headers }
      );

      if (res.status === 404 && branchName === 'main') {
        const fallbackRes = await fetch(
          `https://api.github.com/repos/${owner}/${repo}/git/trees/master?recursive=1`,
          { headers }
        );
        if (fallbackRes.ok) {
          res = fallbackRes;
          setSelectedBranch('master');
        }
      }

      if (!res.ok) {
        setLoadingFiles(false);
        return;
      }

      const data = await res.json();
      if (data.tree) {
        setFiles(data.tree.filter((item: FileTreeItem) => item.type === 'blob'));
        toast.success(`Connected to ${repoName} (${branchName})`);
      }
    } catch {
      // Handled silently
    } finally {
      setLoadingFiles(false);
    }
  };

  useEffect(() => {
    if (repoInput && selectedBranch) {
      void fetchRepoFiles(repoInput, selectedBranch);
    }
  }, [repoInput, selectedBranch, githubToken]);

  const loadFileContent = async (item: FileTreeItem) => {
    const existing = openTabs.find((t) => t.path === item.path);
    if (existing) {
      setActiveFile(existing.path);
      return;
    }

    setLoadingContent(true);
    const [owner, repo] = repoInput.split('/');
    const headers = getGitHubHeaders(githubToken);

    try {
      const res = await fetch(
        `https://api.github.com/repos/${owner}/${repo}/git/blobs/${item.sha}`,
        { headers }
      );
      const data = await res.json();

      if (data.content) {
        const decoded = decodeURIComponent(
          escape(window.atob(data.content.replace(/\s/g, '')))
        );

        const newTab: OpenTab = {
          path: item.path,
          sha: item.sha,
          content: decoded,
          originalContent: decoded,
          isDirty: false,
        };

        setOpenTabs((prev) => [...prev, newTab]);
        setActiveFile(item.path);
      }
    } catch {
      toast.error('Failed to read file content');
    } finally {
      setLoadingContent(false);
    }
  };

  const handleRevertActiveTab = () => {
    if (!activeTab || !activeTab.isDirty) return;
    setOpenTabs((prev) =>
      prev.map((t) =>
        t.path === activeTab.path
          ? { ...t, content: t.originalContent, isDirty: false }
          : t
      )
    );
    toast.success(`Reverted ${activeTab.path.split('/').pop()}`);
  };

  const handleCreateWorkspacePath = (event: React.FormEvent) => {
    event.preventDefault();
    const target = `${repoInput}@${selectedBranch}`;
    if (pendingCreateTarget && pendingCreateTarget !== target) {
      toast.error('Finish or remove your locally created files on the original repository and branch first.');
      return;
    }
    const rawPath = fileActionPath.trim();
    const path = rawPath.replace(/\/+$/, '');
    if (!path || path.startsWith('/') || path.includes('\\') || path.split('/').some((part) => !part || part === '.' || part === '..')) {
      toast.error('Enter a valid repository-relative path.');
      return;
    }

    const targetPath = fileAction === 'new-folder' ? `${path}/.gitkeep` : path;
    if (isAssistantExcludedPath(targetPath)) {
      toast.error('Environment files cannot be created in Code Studio.');
      return;
    }
    if (files.some((file) => file.path === targetPath) || openTabs.some((tab) => tab.path === targetPath)) {
      toast.error(`${targetPath} already exists in this workspace.`);
      return;
    }

    setOpenTabs((current) => [...current, {
      path: targetPath,
      sha: '',
      content: '',
      originalContent: '',
      isDirty: true,
    }]);
    setPendingCreateTarget(target);
    setFiles((current) => [...current, { path: targetPath, type: 'blob' as const, sha: '' }].sort((a, b) => a.path.localeCompare(b.path)));
    setActiveFile(targetPath);
    setFileAction(null);
    setFileActionPath('');
    toast.success(fileAction === 'new-folder'
      ? `Folder staged with ${targetPath} placeholder. Push the file to create it on GitHub.`
      : `New file staged: ${targetPath}`);
  };

  const handleStageDelete = (event: React.FormEvent) => {
    event.preventDefault();
    const target = `${repoInput}@${selectedBranch}`;
    if (pendingDeleteTarget && pendingDeleteTarget !== target) {
      toast.error('Push or undo staged deletions on the original repository and branch first.');
      return;
    }
    const [kind, ...pathSegments] = fileActionPath.split(':');
    const targetPath = pathSegments.join(':');
    if (!targetPath || (kind !== 'file' && kind !== 'folder')) {
      toast.error('Choose a file or folder to delete.');
      return;
    }

    const targetFiles = kind === 'file'
      ? files.filter((file) => file.path === targetPath)
      : files.filter((file) => file.path.startsWith(`${targetPath}/`));
    if (!targetFiles.length) {
      toast.error('That path does not contain any tracked files.');
      return;
    }
    const localOnly = targetFiles.filter((file) => !file.sha).map((file) => file.path);
    const paths = targetFiles.filter((file) => file.sha && !pendingDeletes.includes(file.path)).map((file) => file.path);
    if (activeProject?.locked_file && paths.includes(activeProject.locked_file) && activeProject.locked_by !== user?.id && !isSuperAdmin) {
      toast.error('Cannot delete a file locked by another engineer.');
      return;
    }

    const removedSet = new Set([...paths, ...localOnly]);
    const dirtyPaths = openTabs.filter((tab) => tab.isDirty && removedSet.has(tab.path));
    if (dirtyPaths.length && !window.confirm(`Stage deletion and discard unsaved changes in ${dirtyPaths.length} file${dirtyPaths.length === 1 ? '' : 's'}?\n\n${dirtyPaths.map((tab) => tab.path).join('\n')}`)) {
      return;
    }
    setPendingDeletes((current) => [...new Set([...current, ...paths])]);
    if (paths.length) setPendingDeleteTarget(target);
    if (pendingCreateTarget === target && !openTabs.some((tab) => !removedSet.has(tab.path) && !tab.sha)) {
      setPendingCreateTarget(null);
    }
    setFiles((current) => current.filter((file) => !localOnly.includes(file.path)));
    setOpenTabs((current) => current.filter((tab) => !removedSet.has(tab.path)));
    if (removedSet.has(activeFile)) {
      setActiveFile(openTabs.find((tab) => !removedSet.has(tab.path))?.path || '');
    }
    setFileAction(null);
    setFileActionPath('');
    if (paths.length) {
      toast.success(`${paths.length} tracked file${paths.length === 1 ? '' : 's'} staged for deletion. Push staged deletes to apply them.`);
    } else {
      toast.success('Removed the locally staged path.');
    }
  };

  const handlePushStagedDeletes = async () => {
    if (!pendingDeletes.length || isPushingDeletes) return;
    if (pendingDeleteTarget !== `${repoInput}@${selectedBranch}`) {
      toast.error('Switch back to the repository and branch where these deletions were staged.');
      return;
    }
    if (!isVerified) {
      toast.error('Identity verification is required to push deletions.');
      return;
    }
    if (!githubToken.trim()) {
      toast.error('Configure a GitHub token before pushing deletions.');
      setShowTokenInput(true);
      return;
    }
    const [owner, repo] = repoInput.split('/');
    if (!owner || !repo || !selectedBranch) {
      toast.error('Connect a repository and branch before pushing deletions.');
      return;
    }

    setIsPushingDeletes(true);
    const headers = { ...getGitHubHeaders(githubToken), 'Content-Type': 'application/json' };
    const apiRoot = `https://api.github.com/repos/${owner}/${repo}`;
    const request = async (url: string, method: string, body?: object) => {
      const response = await fetch(url, {
        method,
        headers,
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || `GitHub request failed (${response.status}).`);
      return result;
    };

    try {
      const ref = await request(`${apiRoot}/git/ref/heads/${encodeURIComponent(selectedBranch)}`, 'GET');
      const commit = await request(`${apiRoot}/git/commits/${ref.object.sha}`, 'GET');
      const tree = await request(`${apiRoot}/git/trees`, 'POST', {
        base_tree: commit.tree.sha,
        tree: [...new Set(pendingDeletes)].map((path) => ({
          path,
          mode: '100644',
          type: 'blob',
          sha: null,
        })),
      });
      const nextCommit = await request(`${apiRoot}/git/commits`, 'POST', {
        message: `Delete ${pendingDeletes.length} file${pendingDeletes.length === 1 ? '' : 's'} via ProjectFlow Code Studio`,
        tree: tree.sha,
        parents: [ref.object.sha],
      });
      await request(`${apiRoot}/git/refs/heads/${encodeURIComponent(selectedBranch)}`, 'PATCH', {
        sha: nextCommit.sha,
      });

      const deletedPaths = new Set(pendingDeletes);
      setFiles((current) => current.filter((file) => !deletedPaths.has(file.path)));
      setOpenTabs((current) => current.filter((tab) => !deletedPaths.has(tab.path)));
      setPendingDeletes([]);
      setPendingDeleteTarget(null);
      toast.success(`Pushed deletion of ${deletedPaths.size} file${deletedPaths.size === 1 ? '' : 's'}.`);
      await recordAuditLog(`Pushed deletion of ${deletedPaths.size} Code Studio files`, 'integrations', {
        branch: selectedBranch,
        repo: repoInput,
        paths: [...deletedPaths],
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to push staged deletions.');
    } finally {
      setIsPushingDeletes(false);
    }
  };

  const handleUndoStagedDelete = (path: string) => {
    const remaining = pendingDeletes.filter((pendingPath) => pendingPath !== path);
    setPendingDeletes(remaining);
    if (!remaining.length) setPendingDeleteTarget(null);
  };

  const handleContentChange = (newVal: string) => {
    setOpenTabs((prev) =>
      prev.map((t) => {
        if (t.path === activeFile) {
          return {
            ...t,
            content: newVal,
            isDirty: newVal !== t.originalContent,
          };
        }
        return t;
      })
    );
  };

  const handleCloseTab = (e: React.MouseEvent, path: string) => {
    e.stopPropagation();
    const tabToClose = openTabs.find((t) => t.path === path);
    if (tabToClose?.isDirty) {
      if (!confirm(`Discard unsaved changes in ${path}?`)) return;
    }

    const remaining = openTabs.filter((t) => t.path !== path);
    setOpenTabs(remaining);

    if (activeFile === path) {
      setActiveFile(remaining.length > 0 ? remaining[remaining.length - 1]!.path : '');
    }
  };

  const handleCreateBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    const branchClean = newBranchName.trim().replace(/\s+/g, '-');
    if (!branchClean) return;

    if (!isVerified) {
      toast.error('Identity Verification Required', {
        description: 'Please verify your email address in Settings to create branches directly on GitHub.',
        action: { label: 'Verify Now', onClick: () => navigate('/settings') },
      });
      return;
    }

    if (!githubToken.trim()) {
      toast.error('GitHub Personal Access Token required to branch.');
      setShowTokenInput(true);
      return;
    }

    setIsCreatingBranch(true);
    const [owner, repo] = repoInput.split('/');

    try {
      const refRes = await fetch(
        `https://api.github.com/repos/${owner}/${repo}/git/ref/heads/${selectedBranch || 'main'}`,
        { headers: getGitHubHeaders(githubToken) }
      );

      if (!refRes.ok) throw new Error('Could not resolve base branch SHA.');
      const refData = await refRes.json();
      const baseSha = refData.object?.sha;

      const createRes = await fetch(
        `https://api.github.com/repos/${owner}/${repo}/git/refs`,
        {
          method: 'POST',
          headers: {
            ...getGitHubHeaders(githubToken),
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            ref: `refs/heads/${branchClean}`,
            sha: baseSha,
          }),
        }
      );

      if (!createRes.ok) {
        const errJson = await createRes.json().catch(() => ({}));
        throw new Error(errJson.message || 'Branch creation rejected by GitHub');
      }

      toast.success(`Branch created: ${branchClean}`);
      setShowNewBranchModal(false);
      setNewBranchName('');
      await loadBranches();
      setSelectedBranch(branchClean);
    } catch (err: any) {
      toast.error(err.message || 'Failed to create branch');
    } finally {
      setIsCreatingBranch(false);
    }
  };

  const handleSaveToken = (val: string) => {
    setGithubToken(val);
    localStorage.setItem('pf_github_token', val);
    setShowTokenInput(false);
    toast.success('GitHub Token configured!');
  };

  const openInLocalVSCode = () => {
    if (!repoInput) return;
    const gitUrl = `https://github.com/${repoInput}.git`;
    window.location.href = `vscode://vscode.git/clone?url=${gitUrl}`;
    toast.info('Opening desktop VS Code...');
  };

  const handleToggleFileLock = async () => {
    if (!selectedProjectId || !activeFile) return;

    const isCurrentlyLocked = activeProject?.locked_file === activeFile;
    const isLockedByMe = activeProject?.locked_by === user?.id;

    if (isCurrentlyLocked && !isLockedByMe && !isSuperAdmin) {
      toast.error('This file is locked by another engineer.');
      return;
    }

    try {
      const payload = isCurrentlyLocked
        ? { locked_file: null, locked_by: null, locked_at: null }
        : { locked_file: activeFile, locked_by: user?.id, locked_at: new Date().toISOString() };

      const { error } = await supabase
        .from('projects')
        .update(payload)
        .eq('id', selectedProjectId);

      if (error) throw error;

      setActiveProject((prev: any) => ({ ...prev, ...payload }));
      toast.success(isCurrentlyLocked ? 'File lock released' : 'File locked for review lease');
    } catch {
      toast.error('Failed to toggle file lease');
    }
  };

  const handleCommitAndPush = async () => {
    if (activeTab && !activeTab.sha && pendingCreateTarget !== `${repoInput}@${selectedBranch}`) {
      toast.error('Switch back to the repository and branch where this new file was created.');
      return;
    }
    if (!isVerified) {
      toast.error('Identity Verification Required', {
        description: 'Please verify your email address to commit and push code changes directly to GitHub repositories.',
        action: { label: 'Verify Now', onClick: () => navigate('/settings') },
      });
      return;
    }

    if (!githubToken.trim()) {
      toast.error('Please configure a GitHub Token first to push changes');
      setShowTokenInput(true);
      return;
    }

    if (!activeFile || !activeTab) {
      toast.error('No file selected');
      return;
    }

    const [owner, repo] = repoInput.split('/');
    setSavingFile(true);

    try {
      const encodedContent = window.btoa(unescape(encodeURIComponent(activeFileContent)));
      const res = await fetch(
        `https://api.github.com/repos/${owner}/${repo}/contents/${activeFile}`,
        {
          method: 'PUT',
          headers: {
            ...getGitHubHeaders(githubToken),
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            message: `Update ${activeFile} via ProjectFlow Code Studio`,
            content: encodedContent,
            branch: selectedBranch,
            ...(activeFileSha ? { sha: activeFileSha } : {}),
          }),
        }
      );

      const resData = await res.json();
      if (res.ok) {
        toast.success(`Committed & pushed ${activeFile}!`);
        const newSha = resData.content?.sha || activeFileSha;

        setOpenTabs((prev) =>
          prev.map((t) =>
            t.path === activeFile
              ? { ...t, sha: newSha, originalContent: t.content, isDirty: false }
              : t
          )
        );
        if (!activeFileSha && !openTabs.some((tab) => tab.path !== activeFile && !tab.sha)) {
          setPendingCreateTarget(null);
        }

        await recordAuditLog(`Pushed commit to ${activeFile}`, 'integrations', {
          branch: selectedBranch,
          repo: repoInput,
        });

        await dispatchAutomation({
          event: 'code_pushed',
          title: `Code Push: ${activeFile}`,
          description: `Committed changes to \`${activeFile}\` on branch \`${selectedBranch}\` in \`${repoInput}\`.`,
          user: user?.name || 'Authenticated Member',
        });
        if (!activeFileSha) {
          await fetchRepoFiles(repoInput, selectedBranch);
        }
      } else {
        toast.error(resData.message || 'Push failed');
      }
    } catch {
      toast.error('Failed to commit changes');
    } finally {
      setSavingFile(false);
    }
  };

  const handleAskAi = async (
    e?: React.FormEvent,
    customQuery?: string,
    contextOverride?: string[]
  ) => {
    if (e) e.preventDefault();
    const query = (customQuery || aiPrompt).trim();
    if (!query || aiLoading) return;

    const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      sender: 'user',
      text: query,
      timestamp: timeStr,
    };

    setMessages((prev) => [...prev, userMsg]);
    setAiPrompt('');
    setAiLoading(true);

    try {
      if (aiEditMode) {
        const selectedPaths = [...new Set(contextOverride ?? contextPaths)].filter((path) => !isAssistantExcludedPath(path));
        if (!selectedPaths.length || selectedPaths.length > 5) {
          throw new Error('Choose between one and five tracked repository files for the edit.');
        }

        const contextFiles = await Promise.all(selectedPaths.map(async (path) => {
          const openTab = openTabs.find((tab) => tab.path === path);
          if (openTab) return { path, content: openTab.content };

          const treeItem = files.find((item) => item.path === path);
          if (!treeItem) throw new Error(`${path} is no longer in the loaded repository tree. Refresh files and retry.`);

          const [owner, repo] = repoInput.split('/');
          if (!owner || !repo) throw new Error('Connect a GitHub repository before requesting file edits.');
          const response = await fetch(
            `https://api.github.com/repos/${owner}/${repo}/git/blobs/${treeItem.sha}`,
            { headers: getGitHubHeaders(githubToken) }
          );
          if (!response.ok) throw new Error(`Could not load ${path} from GitHub (${response.status}).`);
          const blob = await response.json();
          if (typeof blob.content !== 'string') throw new Error(`GitHub did not return file content for ${path}.`);
          const content = decodeURIComponent(escape(window.atob(blob.content.replace(/\s/g, ''))));
          return { path, content };
        }));

        const apiKey = (handoffCredentials?.userId === user?.id ? handoffCredentials?.apiKey || '' : '') || (
          user?.id ? localStorage.getItem(getPersonalOpenRouterKeyStorageKey(user.id)) || undefined : undefined
        );
        const proposal = await generateCodeEdits(query, contextFiles, apiKey);
        setEditProposal({ ...proposal, repo: repoInput, branch: selectedBranch });
        setMessages((prev) => [...prev, {
          id: crypto.randomUUID(),
          sender: 'assistant',
          text: `${proposal.summary}\n\n${proposal.edits.length} file${proposal.edits.length === 1 ? '' : 's'} proposed. Review the diff before applying any changes.`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        }]);
        toast.success(`AI prepared ${proposal.edits.length} file change${proposal.edits.length === 1 ? '' : 's'} for review`);
        return;
      }

      const assistantFile = isAssistantExcludedPath(activeFile) ? '' : activeFile;
      const selectedCode = assistantFile ? editorRef.current?.getModel()?.getValueInRange(editorRef.current.getSelection()) : '';
      const assistantCode = selectedCode?.trim() ? selectedCode : assistantFile ? activeFileContent : '';
      const apiKey = (handoffCredentials?.userId === user?.id ? handoffCredentials?.apiKey || '' : '') || (
        user?.id ? localStorage.getItem(getPersonalOpenRouterKeyStorageKey(user.id)) || undefined : undefined
      );
      const res = await askGeminiCodeAssistant(query, assistantCode, assistantFile, apiKey);
      const botMsg: ChatMessage = {
        id: crypto.randomUUID(),
        sender: 'assistant',
        text: res,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, botMsg]);
    } catch (err: any) {
      toast.error(err.message || 'AI request failed');
      const errorMsg: ChatMessage = {
        id: crypto.randomUUID(),
        sender: 'assistant',
        text: `⚠️ **Error**: ${err.message || 'Could not communicate with the model.'}`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      setAiLoading(false);
    }
  };
  const handleApplyAiEdits = (edits: ProposedCodeEdit[]): boolean => {
    if (edits.some((edit) => isAssistantExcludedPath(edit.path))) {
      toast.error('The assistant cannot edit environment files.');
      return false;
    }
    const missingFiles = edits.filter((edit) => !files.some((file) => file.path === edit.path));
    if (missingFiles.length) {
      toast.error('The repository tree changed. Refresh files and generate the edit again.');
      return false;
    }

    const lockedPaths = edits.filter((edit) =>
      activeProject?.locked_file === edit.path &&
      activeProject.locked_by !== user?.id &&
      !isSuperAdmin
    );
    if (lockedPaths.length) {
      toast.error(`Cannot edit files locked by another engineer: ${lockedPaths.map((edit) => edit.path).join(', ')}`);
      return false;
    }

    setOpenTabs((currentTabs) => {
      const nextTabs = [...currentTabs];
      edits.forEach((edit) => {
        const existingIndex = nextTabs.findIndex((tab) => tab.path === edit.path);
        const treeItem = files.find((item) => item.path === edit.path);
        if (!treeItem) return;
        if (existingIndex >= 0) {
          const currentTab = nextTabs[existingIndex];
          if (currentTab) {
            nextTabs[existingIndex] = {
              ...currentTab,
              content: edit.content,
              isDirty: edit.content !== currentTab.originalContent,
            };
          }
        } else {
          nextTabs.push({
            path: edit.path,
            sha: treeItem.sha,
            content: edit.content,
            originalContent: edit.originalContent,
            isDirty: edit.content !== edit.originalContent,
          });
        }
      });
      return nextTabs;
    });

    const nextActiveFile = edits[0]?.path;
    if (nextActiveFile) setActiveFile(nextActiveFile);
    toast.success('Reviewed AI edits applied to local Code Studio buffers. Use Review Diff before pushing.');
    return true;
  };

  const handleApplySnippetToEditor = (rawSnippet: string) => {
    if (isAssistantExcludedPath(activeFile)) {
      toast.error('The assistant cannot edit environment files.');
      return;
    }
    if (!editorRef.current) {
      toast.error('Editor is not mounted');
      return;
    }

    const cleanSnippet = rawSnippet.replace(/^```[a-zA-Z]*\n/, '').replace(/\n```$/, '');

    const selection = editorRef.current.getSelection();
    editorRef.current.executeEdits('ai-assistant', [
      {
        range: selection,
        text: cleanSnippet,
        forceMoveMarkers: true,
      },
    ]);

    const updated = editorRef.current.getValue();
    handleContentChange(updated);
    toast.success('Applied snippet to editor buffer!');
  };

  const copyMessageText = (id: string, text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
    toast.success('Copied to clipboard');
  };

  const handleDismissLinkedTask = () => {
    setLinkedTask(null);
    try {
      localStorage.removeItem('pf_active_task_context');
    } catch {
      // Ignore storage restrictions
    }
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.delete('taskId');
    nextUrl.searchParams.delete('branch');
    nextUrl.searchParams.delete('projectId');
    window.history.replaceState(
      window.history.state,
      '',
      `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`
    );
  };

  const getLanguageFromPath = (filePath: string) => {
    if (filePath.endsWith('.ts') || filePath.endsWith('.tsx')) return 'typescript';
    if (filePath.endsWith('.js') || filePath.endsWith('.jsx')) return 'javascript';
    if (filePath.endsWith('.css')) return 'css';
    if (filePath.endsWith('.html')) return 'html';
    if (filePath.endsWith('.json')) return 'json';
    if (filePath.endsWith('.py')) return 'python';
    if (filePath.endsWith('.rs')) return 'rust';
    if (filePath.endsWith('.go')) return 'go';
    if (filePath.endsWith('.c') || filePath.endsWith('.h')) return 'c';
    if (filePath.endsWith('.cpp') || filePath.endsWith('.cc') || filePath.endsWith('.cxx') || filePath.endsWith('.hpp')) return 'cpp';
    if (filePath.endsWith('.md')) return 'markdown';
    return 'plaintext';
  };

  const isFileLockedByOther =
    Boolean(activeProject?.locked_file === activeFile) &&
    activeProject?.locked_by !== user?.id &&
    !isSuperAdmin;

  const liquidGlassStyle: CSSProperties | undefined = isGlassTheme
    ? {
        backgroundColor: isAquaDark
          ? 'rgba(13, 21, 36, 0.56)'
          : 'color-mix(in srgb, var(--card) 68%, transparent)',
        backdropFilter: 'blur(22px) saturate(175%)',
        WebkitBackdropFilter: 'blur(22px) saturate(175%)',
        borderColor: isAquaDark ? 'rgba(125, 211, 252, 0.2)' : 'var(--border)',
      }
    : undefined;

  const liquidPillStyle: CSSProperties | undefined = isGlassTheme
    ? {
        backgroundColor: isAquaDark
          ? 'rgba(15, 23, 42, 0.48)'
          : 'color-mix(in srgb, var(--secondary) 82%, transparent)',
        backdropFilter: 'blur(14px) saturate(160%)',
        WebkitBackdropFilter: 'blur(14px) saturate(160%)',
        borderColor: isAquaDark ? 'rgba(255, 255, 255, 0.16)' : 'var(--border)',
      }
    : undefined;

  const liquidMenuStyle: CSSProperties | undefined = isGlassTheme
    ? {
        backgroundColor: isAquaDark ? 'rgba(15, 23, 42, 0.94)' : 'var(--popover)',
        backdropFilter: 'blur(24px) saturate(180%)',
        WebkitBackdropFilter: 'blur(24px) saturate(180%)',
        borderColor: isAquaDark ? 'rgba(125, 211, 252, 0.28)' : 'var(--border)',
      }
    : undefined;

  const surfaceBarClass = isGlassTheme
    ? ''
    : isDark
      ? 'border-gray-800 bg-[#161b22]'
      : 'border-gray-200 bg-white';

  const controlInputClass = isGlassTheme
    ? isAquaDark
      ? 'border-white/15 bg-slate-950/45 text-gray-100 focus:border-cyan-400'
      : 'border-white/75 bg-white/55 text-gray-900 focus:border-cyan-600'
    : isDark
      ? 'border-gray-700 bg-[#0d1117] text-gray-200 focus:border-indigo-500'
      : 'border-gray-200 bg-gray-50 text-gray-900 focus:border-indigo-500';

  const renderFileRow = (file: FileTreeItem, labelOverride?: string) => {
    const isPendingDelete = pendingDeletes.includes(file.path);
    const isSelected = activeFile === file.path;
    const displayName = labelOverride || file.path;

    return (
      <div key={`${file.path}-${file.sha}`} className="group flex items-center gap-1">
        <button
          type="button"
          onClick={() => !isPendingDelete && void loadFileContent(file)}
          disabled={isPendingDelete}
          style={isGlassTheme && !isSelected ? liquidPillStyle : undefined}
          className={`flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2.5 py-1.5 text-left truncate transition-all ${
            isPendingDelete
              ? 'text-rose-500/80 line-through'
              : isSelected
                ? `${theme.bgSubtle} ${theme.textAccent} font-semibold border border-current/20`
                : isGlassTheme
                  ? isAquaDark
                    ? 'border text-gray-200 hover:brightness-110'
                    : 'border text-gray-800 hover:bg-white/65'
                  : isDark
                    ? 'text-gray-300 hover:bg-gray-800/60 hover:text-white'
                    : 'text-gray-700 hover:bg-gray-100 hover:text-gray-900'
          }`}
        >
          <FileCode
            size={13}
            className={`shrink-0 ${
              isPendingDelete
                ? 'text-rose-400/70'
                : isSelected
                  ? theme.textAccent
                  : isDark
                    ? 'text-gray-400'
                    : 'text-gray-500'
            }`}
          />
          <span className="truncate font-mono text-[11px]">{displayName}</span>
        </button>
        {isPendingDelete && (
          <button
            type="button"
            onClick={() => handleUndoStagedDelete(file.path)}
            className="rounded p-1 text-gray-400 hover:text-current"
            title={`Undo deletion of ${file.path}`}
            aria-label={`Undo deletion of ${file.path}`}
          >
            <RotateCcw size={12} />
          </button>
        )}
      </div>
    );
  };

  return (
    <div
      className={`code-studio-page flex flex-col h-[calc(100vh-4rem)] max-h-[calc(100vh-4rem)] overflow-hidden ${
        isGlassTheme
          ? 'bg-transparent text-gray-900 dark:text-gray-100'
          : isDark
            ? 'bg-[#0d1117] text-gray-200'
            : 'bg-gray-50 text-gray-900'
      }`}
      data-theme={isSkyLight ? 'sky-light' : colorMode}
    >
      {/* Clean Top Studio Bar */}
      <div
        style={liquidGlassStyle}
        className={`code-studio-topbar h-13 border-b px-3.5 flex items-center justify-between gap-3 shrink-0 z-30 ${surfaceBarClass}`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <Code2 className={`${theme.textAccent} shrink-0`} size={18} />
          <h2 className="font-bold text-sm hidden xl:block shrink-0 whitespace-nowrap">
            Code Studio
          </h2>

          <select
            value={selectedProjectId}
            onChange={(e) => {
              const projId = e.target.value;
              const proj = projects.find((p) => p.id === projId);
              setSelectedProjectId(projId);
              setActiveProject(proj || null);
              localStorage.setItem('pf_selected_project_id', projId);

              if (proj?.github_repo) {
                setRepoInput(proj.github_repo);
                localStorage.setItem('pf_active_repo', proj.github_repo);
              }
            }}
            style={liquidPillStyle}
            className={`text-xs font-semibold border rounded-lg px-2 py-1 outline-none max-w-[135px] shrink-0 ${controlInputClass}`}
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <div
            style={liquidPillStyle}
            className={`flex items-center rounded-lg border p-0.5 shrink-0 ${
              isDark ? 'border-gray-700 bg-[#0d1117]' : 'border-gray-200 bg-gray-100'
            }`}
          >
            <button
              type="button"
              onClick={() => setStudioMode('editor')}
              className={`rounded-md px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                studioMode === 'editor'
                  ? `${theme.btnPrimary} text-white shadow-xs`
                  : isDark
                    ? 'text-gray-400 hover:text-white'
                    : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              Code
            </button>
            <button
              type="button"
              onClick={() => setStudioMode('workflow')}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                studioMode === 'workflow'
                  ? `${theme.btnPrimary} text-white shadow-xs`
                  : isDark
                    ? 'text-gray-400 hover:text-white'
                    : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              <Workflow size={11} /> Flow
            </button>
          </div>

          <div
            style={liquidPillStyle}
            className={`hidden md:flex items-center border rounded-lg px-2 py-1 shrink-0 ${controlInputClass}`}
          >
            <input
              type="text"
              value={repoInput}
              onChange={(e) => {
                setRepoInput(e.target.value);
                localStorage.setItem('pf_active_repo', e.target.value);
              }}
              placeholder="owner/repo"
              className="bg-transparent text-xs outline-none w-32 lg:w-36 font-mono"
            />
          </div>

          <div
            style={liquidPillStyle}
            className={`flex items-center gap-1 border rounded-lg px-2 py-1 shrink-0 ${controlInputClass}`}
          >
            <GitBranch size={12} className={`${theme.textAccent} shrink-0`} />
            <select
              value={selectedBranch}
              onChange={(e) => setSelectedBranch(e.target.value)}
              className="bg-transparent text-xs outline-none font-mono cursor-pointer max-w-[95px]"
            >
              {branches.map((b) => (
                <option key={b} value={b} className={isDark ? 'bg-[#161b22] text-white' : 'bg-white text-gray-900'}>
                  {b}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                if (linkedTask?.branch) setNewBranchName(linkedTask.branch);
                setShowNewBranchModal(true);
              }}
              title="Create new branch"
              className="p-0.5 rounded hover:opacity-80 shrink-0"
            >
              <Plus size={12} />
            </button>
          </div>

          <div className="hidden sm:flex items-center gap-1.5 pl-1 shrink-0">
            {repoOwnerAvatar ? (
              <a
                href={`https://github.com/${repoInput.split('/')[0]}`}
                target="_blank"
                rel="noreferrer"
                title={`Repository Owner: ${repoInput.split('/')[0]}`}
                className="relative block shrink-0"
              >
                <img
                  src={repoOwnerAvatar}
                  alt={repoInput.split('/')[0]}
                  onError={(e) => {
                    e.currentTarget.src = user?.avatar || '/pfp.jpg';
                  }}
                  className="w-6 h-6 rounded-full object-cover ring-1 ring-emerald-500/50"
                />
                <span className="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-500 ring-1 ring-white dark:ring-[#161b22]" />
              </a>
            ) : null}

            {activePeers.length > 0 && (
              <div className={`hidden 2xl:flex items-center gap-1 ${isDark ? 'border-gray-700/60' : 'border-gray-200'}`}>
                <Users size={12} className="text-emerald-500" />
                <div className="flex -space-x-1.5">
                  {activePeers.slice(0, 2).map((peer: any, i: number) => (
                    <img
                      key={i}
                      src={peer.avatar || '/pfp.jpg'}
                      alt={peer.name}
                      title={`${peer.name} viewing ${peer.activeFile || 'project'}`}
                      className="w-5 h-5 rounded-full border border-white dark:border-gray-800 object-cover"
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right: Primary Actions + High-Opacity Dropdown Menu */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setIsSplitPreviewOpen((prev) => !prev)}
            style={isGlassTheme && !isSplitPreviewOpen ? liquidPillStyle : undefined}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 transition-all active:scale-95 ${
              isSplitPreviewOpen
                ? 'bg-emerald-600 text-white border-emerald-500 shadow-xs'
                : isDark
                  ? 'bg-gray-800 border-gray-700 text-gray-200 hover:text-white'
                  : 'bg-gray-100 border-gray-200 text-gray-700 hover:bg-gray-200/70'
            }`}
            title="Toggle split-screen Live Preview"
          >
            <Eye size={13} className={isSplitPreviewOpen ? 'text-white' : 'text-emerald-500'} />
            <span>Preview</span>
          </button>

          <button
            type="button"
            onClick={() => setShowAiDrawer(!showAiDrawer)}
            style={isGlassTheme && !showAiDrawer ? liquidPillStyle : undefined}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 transition-all active:scale-95 ${
              showAiDrawer
                ? 'bg-purple-600 text-white border-purple-500 shadow-xs'
                : isDark
                  ? 'bg-purple-950/35 border-purple-800/80 text-purple-300 hover:bg-purple-900/35'
                  : 'bg-purple-50 border-purple-200 text-purple-700 hover:bg-purple-100/80'
            }`}
          >
            <Sparkles size={13} />
            <span>AI</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCommitAndPush()}
            disabled={savingFile || !activeFile || isFileLockedByOther}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold whitespace-nowrap shrink-0 transition-all shadow-xs disabled:opacity-50 active:scale-95"
            title={!isVerified ? 'Verification required to commit & push changes' : 'Commit & push file'}
          >
            {savingFile ? (
              <Loader2 size={13} className="animate-spin" />
            ) : !isVerified ? (
              <Lock size={12} />
            ) : (
              <Save size={13} />
            )}
            <span>Push</span>
          </button>

          <div ref={moreMenuRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setIsMoreMenuOpen((prev) => !prev)}
              aria-expanded={isMoreMenuOpen}
              aria-haspopup="menu"
              aria-label="More studio actions"
              style={liquidPillStyle}
              className={`flex items-center gap-1 px-2 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap transition-all ${
                isDark
                  ? 'bg-gray-800 border-gray-700 text-gray-200 hover:text-white'
                  : 'bg-gray-100 border-gray-200 text-gray-700 hover:bg-gray-200/70'
              }`}
            >
              <MoreHorizontal size={14} />
              {!githubToken && <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />}
            </button>

            {isMoreMenuOpen && (
              <div
                role="menu"
                style={liquidMenuStyle}
                className={`absolute right-0 mt-1.5 w-52 rounded-xl border p-1.5 shadow-2xl z-[100] text-xs space-y-0.5 animate-in fade-in zoom-in-95 duration-100 ${
                  isGlassTheme
                    ? ''
                    : isDark
                      ? 'bg-[#161b22] border-gray-700 text-gray-200'
                      : 'bg-white border-gray-200 text-gray-800'
                }`}
              >
                {activeFile && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsMoreMenuOpen(false);
                      void handleToggleFileLock();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-black/5 dark:hover:bg-white/10"
                  >
                    {activeProject?.locked_file === activeFile ? (
                      <Lock size={13} className="text-amber-500" />
                    ) : (
                      <Unlock size={13} className="text-gray-400" />
                    )}
                    <span>
                      {activeProject?.locked_file === activeFile ? 'Release File Lock' : 'Lock File Lease'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  role="menuitem"
                  disabled={!activeFile}
                  onClick={() => {
                    setIsMoreMenuOpen(false);
                    setIsDiffModalOpen(true);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-40"
                >
                  <FileDiff size={13} className="text-purple-500" />
                  <span>Review Diff</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsMoreMenuOpen(false);
                    if (!isVerified) {
                      toast.error('Identity Verification Required', {
                        description: 'Please verify your email address to open pull requests.',
                        action: { label: 'Verify Now', onClick: () => navigate('/settings') },
                      });
                      return;
                    }
                    setIsPrModalOpen(true);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-black/5 dark:hover:bg-white/10"
                >
                  <GitPullRequest size={13} className={theme.textAccent} />
                  <span>Open Pull Request</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsMoreMenuOpen(false);
                    openInLocalVSCode();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-black/5 dark:hover:bg-white/10"
                >
                  <Laptop size={13} className="text-blue-500" />
                  <span>Open in VS Code</span>
                </button>

                <div className={`my-1 border-t ${isDark ? 'border-gray-800' : 'border-gray-200'}`} />

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsMoreMenuOpen(false);
                    setShowTokenInput((prev) => !prev);
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left hover:bg-black/5 dark:hover:bg-white/10"
                >
                  <span className="flex items-center gap-2">
                    <Key size={13} className={githubToken ? 'text-emerald-500' : 'text-amber-500'} />
                    <span>GitHub Token</span>
                  </span>
                  <span className={`text-[10px] font-semibold ${githubToken ? 'text-emerald-500' : 'text-amber-500'}`}>
                    {githubToken ? 'Set' : 'Missing'}
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {linkedTask && (
        <div
          style={liquidGlassStyle}
          className={`border-b px-4 py-1.5 flex items-center justify-between gap-3 text-xs shrink-0 ${
            isGlassTheme
              ? ''
              : isDark
                ? 'bg-indigo-950/35 border-indigo-500/25 text-indigo-200'
                : 'bg-indigo-50 border-indigo-200 text-indigo-900'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <CheckSquare size={14} className={`${theme.textAccent} shrink-0`} />
            <span className="font-semibold truncate">
              {linkedTask.title || `Task ${linkedTask.id}`}
            </span>
            {linkedTask.branch && (
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(linkedTask.branch!);
                  toast.success('Copied suggested task branch');
                }}
                className="hidden sm:inline-flex items-center gap-1 rounded-md bg-indigo-500/15 border border-indigo-400/25 px-2 py-0.5 font-mono text-[11px] hover:bg-indigo-500/25 transition-colors"
                title="Copy suggested task branch"
              >
                <GitBranch size={11} />
                <span>{linkedTask.branch}</span>
                <Copy size={10} />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {linkedTask.branch && selectedBranch !== linkedTask.branch && (
              <button
                type="button"
                onClick={() => {
                  setNewBranchName(linkedTask.branch!);
                  setShowNewBranchModal(true);
                }}
                className={`rounded-md px-2 py-0.5 text-[11px] font-semibold text-white transition-colors ${theme.btnPrimary}`}
              >
                Use Branch
              </button>
            )}
            <button
              type="button"
              onClick={handleDismissLinkedTask}
              aria-label="Dismiss linked task context"
              className="rounded-md p-1 opacity-70 hover:opacity-100 transition-opacity"
            >
              <X size={13} />
            </button>
          </div>
        </div>
      )}

      {showTokenInput && (
        <div
          style={liquidGlassStyle}
          className={`border-b px-4 py-2.5 flex items-center justify-between gap-4 text-xs shrink-0 ${
            isGlassTheme ? '' : isDark ? 'bg-[#1f242c] border-gray-700' : 'bg-gray-100 border-gray-200'
          }`}
        >
          <div className="flex items-center gap-2">
            <Key size={14} className="text-amber-500" />
            <span className="font-medium">GitHub Token:</span>
            <input
              type="password"
              placeholder="ghp_xxxxxxxxxxxx"
              value={githubToken}
              onChange={(e) => setGithubToken(e.target.value)}
              className={`border rounded-lg px-2.5 py-1 font-mono w-64 outline-none ${controlInputClass}`}
            />
            <button
              type="button"
              onClick={() => handleSaveToken(githubToken)}
              className={`px-3 py-1 font-bold rounded-lg text-white ${theme.btnPrimary}`}
            >
              Save
            </button>
          </div>
          <button
            type="button"
            onClick={() => setShowTokenInput(false)}
            aria-label="Close GitHub token bar"
            className="text-gray-400 hover:text-current"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {showNewBranchModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            className={`border rounded-3xl w-full max-w-md p-6 space-y-4 shadow-2xl animate-in zoom-in-95 ${
              isDark ? 'bg-[#161b22] border-gray-800 text-gray-100' : 'bg-white border-gray-200 text-gray-900'
            }`}
          >
            <div className={`flex items-center justify-between pb-2 border-b ${isDark ? 'border-gray-800' : 'border-gray-200'}`}>
              <div className={`flex items-center gap-2 font-bold text-sm ${theme.textAccent}`}>
                <GitFork size={16} />
                <span>Create New Branch</span>
              </div>
              <button type="button" onClick={() => setShowNewBranchModal(false)} className="text-gray-400 hover:text-gray-200">
                <X size={16} />
              </button>
            </div>

            <p className="text-xs text-gray-500 dark:text-gray-400">
              Branching from <strong className="font-mono">{selectedBranch}</strong> in <strong className="font-mono">{repoInput}</strong>.
            </p>

            <form onSubmit={(e) => void handleCreateBranch(e)} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold mb-1">Branch Name</label>
                <input
                  type="text"
                  required
                  autoFocus
                  placeholder="feature/auth-pipeline"
                  value={newBranchName}
                  onChange={(e) => setNewBranchName(e.target.value)}
                  className={`w-full border rounded-xl px-3 py-2 font-mono outline-none ${controlInputClass}`}
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewBranchModal(false)}
                  className="px-4 py-2 text-gray-500 hover:text-gray-800 dark:hover:text-white rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCreatingBranch || !newBranchName.trim()}
                  className={`px-5 py-2 rounded-xl ${theme.btnPrimary} font-bold text-white flex items-center gap-1.5 disabled:opacity-50`}
                >
                  {isCreatingBranch && <Loader2 size={13} className="animate-spin" />}
                  <span>Create & Checkout</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isFileLockedByOther && (
        <div className="bg-amber-500/15 border-b border-amber-500/35 px-4 py-2 flex items-center justify-between text-xs text-amber-800 dark:text-amber-300 font-medium shrink-0">
          <div className="flex items-center gap-2">
            <Lock size={14} className="shrink-0" />
            <span>This file is currently checked out with a review lock. Buffer is in read-only mode.</span>
          </div>
        </div>
      )}

      {studioMode === 'workflow' ? (
        <ProjectWorkflowCanvas
          projectId={selectedProjectId || null}
          projectName={activeProject?.name}
          projectOwnerId={activeProject?.owner_id}
          currentUserId={user?.id}
          isAdmin={isSuperAdmin}
          forceReadOnly={isWorkflowViewLink}
        />
      ) : (
        <div className="code-studio-workspace flex flex-1 min-h-0 overflow-hidden bg-transparent" data-theme={isSkyLight ? 'sky-light' : colorMode}>
          {fileAction && (
            <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
              <section
                role="dialog"
                aria-modal="true"
                aria-labelledby="studio-file-action-title"
                className={`w-full max-w-md rounded-2xl border p-5 shadow-2xl ${
                  isDark ? 'border-gray-700 bg-[#161b22] text-gray-100' : 'border-gray-200 bg-white text-gray-900'
                }`}
              >
                <div className="mb-4 flex items-start justify-between gap-3">
                  <div>
                    <h2 id="studio-file-action-title" className="text-sm font-bold">
                      {fileAction === 'new-file' ? 'Create file' : fileAction === 'new-folder' ? 'Create folder' : 'Delete file or folder'}
                    </h2>
                    <p className="mt-1 text-[11px] leading-relaxed text-gray-500 dark:text-gray-400">
                      {fileAction === 'new-file'
                        ? 'New files open as local buffers. Use Push to create them on the selected branch.'
                        : fileAction === 'new-folder'
                          ? 'GitHub stores files, not empty folders. A .gitkeep placeholder will be created for this folder.'
                          : 'This only stages the deletion locally. Push staged deletions to create one GitHub commit.'}
                    </p>
                  </div>
                  <button type="button" onClick={() => setFileAction(null)} aria-label="Close file actions" className="rounded-lg p-1 text-gray-400 hover:bg-gray-800/40">
                    <X size={15} />
                  </button>
                </div>

                <form onSubmit={fileAction === 'delete' ? handleStageDelete : handleCreateWorkspacePath} className="space-y-4">
                  {fileAction === 'delete' ? (
                    <label className="block space-y-1.5">
                      <span className="text-[11px] font-semibold">Tracked path</span>
                      <select
                        value={fileActionPath}
                        onChange={(event) => setFileActionPath(event.target.value)}
                        required
                        className={`w-full rounded-lg border px-3 py-2 text-xs outline-none ${controlInputClass}`}
                      >
                        <option value="">Choose file or folder…</option>
                        {files.filter((file) => !pendingDeletes.includes(file.path)).map((file) => (
                          <option key={`file:${file.path}`} value={`file:${file.path}`}>File: {file.path}</option>
                        ))}
                        {repositoryFolders.map((folder) => {
                          const count = files.filter((file) => file.path.startsWith(`${folder}/`) && !pendingDeletes.includes(file.path)).length;
                          if (!count) return null;
                          return <option key={`folder:${folder}`} value={`folder:${folder}`}>Folder: {folder} ({count} files)</option>;
                        })}
                      </select>
                    </label>
                  ) : (
                    <label className="block space-y-1.5">
                      <span className="text-[11px] font-semibold">{fileAction === 'new-file' ? 'File path' : 'Folder path'}</span>
                      <input
                        autoFocus
                        value={fileActionPath}
                        onChange={(event) => setFileActionPath(event.target.value)}
                        placeholder={fileAction === 'new-file' ? 'src/components/NewComponent.tsx' : 'src/components/new-folder'}
                        required
                        className={`w-full rounded-lg border px-3 py-2 font-mono text-xs outline-none ${controlInputClass}`}
                      />
                      <span className="block text-[10px] text-gray-500">Path is relative to the repository root on branch {selectedBranch || '—'}.</span>
                    </label>
                  )}
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setFileAction(null)} className="rounded-lg border border-gray-300 dark:border-gray-700 px-3 py-2 text-xs font-semibold">
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={fileAction === 'delete' ? !fileActionPath : !fileActionPath.trim()}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold text-white disabled:opacity-40 ${
                        fileAction === 'delete' ? 'bg-rose-700 hover:bg-rose-600' : theme.btnPrimary
                      }`}
                    >
                      {fileAction === 'new-file' ? <FilePlus2 size={13} /> : fileAction === 'new-folder' ? <FolderPlus size={13} /> : <Trash2 size={13} />}
                      {fileAction === 'delete' ? 'Stage deletion' : 'Create'}
                    </button>
                  </div>
                </form>
              </section>
            </div>
          )}

          {/* File Explorer Sidebar */}
          <div
            style={liquidGlassStyle}
            className={`w-56 md:w-64 border-r flex flex-col shrink-0 min-h-0 ${surfaceBarClass}`}
          >
            <div className={`border-b p-2.5 space-y-2 shrink-0 ${isGlassTheme ? 'border-white/25 dark:border-white/10' : isDark ? 'border-gray-800' : 'border-gray-200'}`}>
              <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-gray-600 dark:text-gray-400">
                <span>Files ({files.length})</span>
                <button type="button" onClick={() => void fetchRepoFiles(repoInput, selectedBranch)} className="hover:opacity-80" title="Refresh tree">
                  <RefreshCw size={12} className={loadingFiles ? 'animate-spin' : ''} />
                </button>
              </div>

              <div style={liquidPillStyle} className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 ${controlInputClass}`}>
                <Search size={11} className="text-gray-500 shrink-0" />
                <input
                  type="search"
                  value={fileFilter}
                  onChange={(e) => setFileFilter(e.target.value)}
                  placeholder="Filter files..."
                  aria-label="Filter repository files"
                  className="w-full bg-transparent text-[11px] outline-none"
                />
                {fileFilter && (
                  <button type="button" onClick={() => setFileFilter('')} aria-label="Clear file filter" className="text-gray-400 hover:text-current">
                    <X size={11} />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => { setFileAction('new-file'); setFileActionPath(''); }}
                  disabled={!selectedBranch}
                  style={liquidPillStyle}
                  className={`flex min-w-0 flex-1 items-center justify-center gap-1 rounded-md border px-1.5 py-1 text-[10px] font-semibold disabled:opacity-40 ${
                    isGlassTheme
                      ? 'text-gray-800 dark:text-gray-200 hover:brightness-105'
                      : isDark ? 'border-gray-700 text-gray-300 hover:bg-gray-800' : 'border-gray-200 text-gray-700 hover:bg-gray-100'
                  }`}
                  title="Create a file"
                >
                  <FilePlus2 size={11} /> File
                </button>
                <button
                  type="button"
                  onClick={() => { setFileAction('new-folder'); setFileActionPath(''); }}
                  disabled={!selectedBranch}
                  style={liquidPillStyle}
                  className={`flex min-w-0 flex-1 items-center justify-center gap-1 rounded-md border px-1.5 py-1 text-[10px] font-semibold disabled:opacity-40 ${
                    isGlassTheme
                      ? 'text-gray-800 dark:text-gray-200 hover:brightness-105'
                      : isDark ? 'border-gray-700 text-gray-300 hover:bg-gray-800' : 'border-gray-200 text-gray-700 hover:bg-gray-100'
                  }`}
                  title="Create a folder"
                >
                  <FolderPlus size={11} /> Folder
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFileAction('delete');
                    setFileActionPath(activeFile ? `file:${activeFile}` : '');
                  }}
                  disabled={!files.length}
                  style={liquidPillStyle}
                  className={`flex min-w-0 flex-1 items-center justify-center gap-1 rounded-md border px-1.5 py-1 text-[10px] font-semibold disabled:opacity-40 ${
                    isGlassTheme
                      ? 'text-gray-800 dark:text-gray-200 hover:text-rose-600'
                      : isDark ? 'border-gray-700 text-gray-300 hover:border-rose-800 hover:text-rose-300' : 'border-gray-200 text-gray-700 hover:border-rose-300 hover:text-rose-700'
                  }`}
                  title="Delete a file or folder"
                >
                  <Trash2 size={11} /> Delete
                </button>
              </div>

              {pendingDeletes.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handlePushStagedDeletes()}
                  disabled={isPushingDeletes}
                  className="flex w-full items-center justify-center gap-1.5 rounded-md bg-rose-700 px-2 py-1.5 text-[10px] font-bold text-white hover:bg-rose-600 disabled:opacity-50"
                >
                  {isPushingDeletes ? <Loader2 size={12} className="animate-spin" /> : <Trash2 size={12} />}
                  Push {pendingDeletes.length} staged deletion{pendingDeletes.length === 1 ? '' : 's'}
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-1 custom-scrollbar text-xs min-h-0">
              {loadingFiles ? (
                <div className="p-8 text-center text-gray-400">
                  <Loader2 className={`animate-spin mx-auto mb-2 ${theme.textAccent}`} size={20} />
                  <span>Loading tree...</span>
                </div>
              ) : files.length === 0 ? (
                <div className="p-4 text-center text-gray-500 text-xs">
                  {selectedBranch ? `No files found on branch ${selectedBranch}.` : 'Select a branch to explore files.'}
                </div>
              ) : (
                <>
                  {groupedExplorer.rootFiles.map((file) => renderFileRow(file))}

                  {groupedExplorer.sortedFolders.map(([folderPath, folderItems]) => {
                    const isCollapsed = Boolean(collapsedFolders[folderPath]) && !fileFilter.trim();
                    return (
                      <div key={folderPath} className="space-y-0.5 pt-0.5">
                        <button
                          type="button"
                          onClick={() =>
                            setCollapsedFolders((prev) => ({ ...prev, [folderPath]: !prev[folderPath] }))
                          }
                          className={`flex w-full items-center gap-1.5 rounded-md px-1.5 py-1 text-left font-mono text-[11px] font-semibold transition-colors ${
                            isDark ? 'text-gray-400 hover:bg-gray-800/60 hover:text-gray-200' : 'text-gray-700 hover:bg-white/50 hover:text-gray-900'
                          }`}
                        >
                          {isCollapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
                          {isCollapsed ? <Folder size={12} className="text-amber-500 shrink-0" /> : <FolderOpen size={12} className="text-amber-500 shrink-0" />}
                          <span className="truncate">{folderPath}</span>
                          <span className="ml-auto text-[10px] opacity-50">{folderItems.length}</span>
                        </button>
                        {!isCollapsed && (
                          <div className={`ml-2.5 pl-1.5 border-l space-y-0.5 ${isGlassTheme ? 'border-white/40 dark:border-white/15' : isDark ? 'border-gray-800' : 'border-gray-200'}`}>
                            {folderItems.map((file) =>
                              renderFileRow(file, file.path.split('/').pop() || file.path)
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </>
              )}
            </div>
          </div>

          {/* Editor + Multi-Tab Strip + Terminal Workspace */}
          <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-transparent">
            <div
              style={liquidGlassStyle}
              className={`h-9 border-b flex items-center justify-between px-2 gap-2 overflow-x-auto custom-scrollbar select-none shrink-0 ${surfaceBarClass}`}
            >
              <div className="flex items-center gap-1 min-w-0">
                {openTabs.length === 0 ? (
                  <span className="text-[11px] text-gray-500 italic px-2">No files open in buffer</span>
                ) : (
                  openTabs.map((tab) => {
                    const isActive = tab.path === activeFile;
                    const fileName = tab.path.split('/').pop() || tab.path;

                    return (
                      <div
                        key={tab.path}
                        onClick={() => setActiveFile(tab.path)}
                        style={isGlassTheme && isActive ? liquidPillStyle : undefined}
                        className={`flex items-center gap-2 px-3 py-1 rounded-t-lg text-xs font-mono cursor-pointer transition-all border-b-2 shrink-0 ${
                          isActive
                            ? isGlassTheme
                              ? 'text-gray-950 dark:text-white border-cyan-500 font-semibold'
                              : isDark
                                ? 'bg-[#0d1117] text-white border-indigo-500'
                                : 'bg-gray-100 text-gray-900 border-indigo-600'
                            : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200 border-transparent'
                        }`}
                      >
                        <span>{fileName}</span>
                        {tab.isDirty && (
                          <span className="w-2 h-2 rounded-full bg-amber-400" title="Unsaved changes" />
                        )}
                        <button
                          type="button"
                          onClick={(e) => handleCloseTab(e, tab.path)}
                          className="p-0.5 rounded hover:bg-gray-700/30 text-gray-400 hover:text-current"
                          title="Close tab"
                        >
                          <X size={11} />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>

              {activeTab?.isDirty && (
                <button
                  type="button"
                  onClick={handleRevertActiveTab}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300 hover:bg-amber-500/15 shrink-0"
                  title="Revert unsaved edits to original content"
                >
                  <RotateCcw size={11} />
                  <span>Revert</span>
                </button>
              )}
            </div>

            <div className="flex-1 min-h-0 relative">
              {loadingContent ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/40 backdrop-blur-xs z-10 space-y-2">
                  <Loader2 size={24} className={`animate-spin ${theme.textAccent}`} />
                  <span className="text-xs text-gray-200">Reading remote blob...</span>
                </div>
              ) : null}

              <Editor
                height="100%"
                theme={isDark || isSkyLight ? 'vs-dark' : 'light'}
                language={getLanguageFromPath(activeFile)}
                value={activeFileContent}
                onMount={handleEditorDidMount}
                onChange={(val) => handleContentChange(val || '')}
                options={{
                  fontSize: 13,
                  minimap: { enabled: true },
                  scrollBeyondLastLine: false,
                  automaticLayout: true,
                  readOnly: isFileLockedByOther || !activeFile,
                  tabSize: 2,
                }}
              />
            </div>

            <StudioTerminal
              isOpen={isTerminalOpen}
              onToggle={() => setIsTerminalOpen(!isTerminalOpen)}
              activeCode={activeFileContent}
              activeFilePath={activeFile}
              openFiles={openTabs.map((t) => ({
                path: t.path,
                content: t.content,
                isDirty: t.isDirty,
              }))}
              repo={repoInput}
              branch={selectedBranch}
              onRunPreview={() => setIsSplitPreviewOpen(true)}
              onPushFile={handleCommitAndPush}
            />
          </div>

          {isSplitPreviewOpen && (
            <>
              <div
                role="separator"
                aria-label="Resize live preview pane"
                aria-orientation="vertical"
                aria-valuemin={300}
                aria-valuemax={760}
                aria-valuenow={previewPaneWidth}
                tabIndex={0}
                onPointerDown={(event) => {
                  event.preventDefault();
                  setIsResizingPreview(true);
                }}
                onKeyDown={(event) => {
                  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                  event.preventDefault();
                  setPreviewPaneWidth((w) =>
                    Math.min(760, Math.max(300, w + (event.key === 'ArrowLeft' ? 24 : -24)))
                  );
                }}
                className={`group flex w-2 shrink-0 cursor-col-resize items-center justify-center border-l focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                  isDark ? 'border-gray-800 bg-[#161b22] text-gray-600 hover:text-emerald-300' : 'border-white/50 bg-white/30 text-gray-400 hover:text-emerald-600'
                }`}
                title="Drag to resize Live Preview. Use left/right arrow keys for fine control."
              >
                <GripVertical size={14} />
              </div>
              <div
                style={{ width: `${previewPaneWidth}px`, maxWidth: '58vw' }}
                className={`flex shrink-0 flex-col min-h-0 bg-transparent ${isResizingPreview ? 'select-none' : ''}`}
              >
                <CodeLivePreview
                  embedded
                  filePath={activeFile}
                  code={activeFileContent}
                  openFiles={openTabs.map((t) => ({ path: t.path, content: t.content }))}
                  repo={repoInput}
                  branch={selectedBranch}
                  onCloseEmbedded={() => setIsSplitPreviewOpen(false)}
                />
              </div>
            </>
          )}

          {showAiDrawer && (
            <>
              <div
                role="separator"
                aria-label="Resize code assistant"
                aria-orientation="vertical"
                aria-valuemin={320}
                aria-valuemax={720}
                aria-valuenow={assistantWidth}
                tabIndex={0}
                onPointerDown={(event) => {
                  event.preventDefault();
                  setIsResizingAssistant(true);
                }}
                onKeyDown={(event) => {
                  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                  event.preventDefault();
                  setAssistantWidth((width) => Math.min(720, Math.max(320, width + (event.key === 'ArrowLeft' ? -24 : 24))));
                }}
                className={`group flex w-2 shrink-0 cursor-col-resize items-center justify-center border-l focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-500 ${
                  isDark ? 'border-gray-800 bg-[#161b22] text-gray-600 hover:text-purple-300' : 'border-gray-200 bg-gray-100 text-gray-400 hover:text-purple-600'
                }`}
                title="Drag to resize. Use arrow keys for precise resizing."
              >
                <GripVertical size={14} />
              </div>
              <div
                style={{ width: `${assistantWidth}px`, maxWidth: '60vw', ...(liquidGlassStyle || {}) }}
                className={`flex shrink-0 flex-col border-l shadow-2xl min-h-0 ${
                  isGlassTheme ? '' : isDark ? 'border-gray-800 bg-[#161b22]' : 'border-gray-200 bg-white'
                } ${isResizingAssistant ? 'select-none' : 'animate-in slide-in-from-right-10 duration-200'}`}
              >
                <div className={`p-3 border-b flex items-center justify-between shrink-0 ${isDark ? 'border-gray-800' : 'border-gray-200/70'}`}>
                  <div className="flex items-center gap-2 text-purple-600 dark:text-purple-400 text-xs font-bold">
                    <Bot size={15} />
                    <span>Code Assistant</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="hidden text-[9px] text-gray-400 sm:inline">{assistantWidth}px</span>
                    <button type="button" onClick={() => setShowAiDrawer(false)} aria-label="Close code assistant" className="text-gray-400 hover:text-current">
                      <X size={15} />
                    </button>
                  </div>
                </div>

                <div className={`grid grid-cols-2 gap-1 border-b p-2 ${isDark ? 'border-gray-800' : 'border-gray-200/70'}`}>
                  <button
                    type="button"
                    onClick={() => setAiEditMode(false)}
                    aria-pressed={!aiEditMode}
                    className={`rounded-lg px-2 py-1.5 text-[11px] font-semibold ${
                      !aiEditMode
                        ? isDark ? 'bg-gray-700 text-white' : 'bg-white/80 text-gray-900 shadow-2xs'
                        : 'text-gray-600 dark:text-gray-400 hover:text-current'
                    }`}
                  >
                    Ask questions
                  </button>
                  <button
                    type="button"
                    onClick={() => setAiEditMode(true)}
                    aria-pressed={aiEditMode}
                    className={`flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-semibold ${
                      aiEditMode ? 'bg-purple-600/25 text-purple-700 dark:text-purple-200' : 'text-gray-600 dark:text-gray-400 hover:text-current'
                    }`}
                  >
                    <WandSparkles size={12} /> Edit files
                  </button>
                </div>

                {aiEditMode && (
                  <section className={`border-b ${isDark ? 'border-gray-800 bg-[#11161e]' : 'border-gray-200/70 bg-white/25'}`}>
                    <div className="flex items-center justify-between gap-2 px-3 py-2">
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold">
                          Edit context <span className="ml-1 font-normal text-gray-500">{contextPaths.length}/5 files</span>
                        </p>
                        <p className="mt-0.5 truncate text-[9px] text-gray-500">
                          {contextPaths.length ? contextPaths.join(', ') : 'Select tracked files'}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {activeFile && !contextPaths.includes(activeFile) && !isAssistantExcludedPath(activeFile) && (
                          <button
                            type="button"
                            disabled={contextPaths.length >= 5}
                            onClick={() => setContextPaths((current) => [...current, activeFile])}
                            className="rounded-md px-2 py-1 text-[9px] font-semibold text-purple-700 dark:text-purple-300 hover:bg-purple-500/10 disabled:opacity-40"
                          >
                            + Current file
                          </button>
                        )}
                        <button
                          type="button"
                          aria-expanded={isContextPickerOpen}
                          aria-label={isContextPickerOpen ? 'Collapse edit context picker' : 'Expand edit context picker'}
                          onClick={() => setIsContextPickerOpen((open) => !open)}
                          className="rounded-md p-1 text-gray-500 hover:text-current"
                        >
                          <ChevronDown size={14} className={isContextPickerOpen ? '' : '-rotate-90'} />
                        </button>
                      </div>
                    </div>
                    {isContextPickerOpen && (
                      <div className={`border-t p-3 ${isDark ? 'border-gray-800/80' : 'border-gray-200/70'}`}>
                        <label className="relative mb-2 block">
                          <Search size={12} className="absolute left-2.5 top-2.5 text-gray-400" />
                          <input
                            type="search"
                            value={contextSearch}
                            onChange={(event) => setContextSearch(event.target.value)}
                            aria-label="Filter repository files by name or folder"
                            placeholder="Filter files or folder (src/components/)"
                            className={`w-full rounded-lg border py-1.5 pl-8 pr-2 text-[10px] outline-none ${controlInputClass}`}
                          />
                        </label>
                        <div className={`max-h-36 space-y-0.5 overflow-y-auto rounded-lg border p-1 ${isDark ? 'border-gray-800' : 'border-white/60'}`}>
                          {filteredContextFiles.map((file) => (
                            <label key={`${file.path}-${file.sha}`} className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 hover:bg-purple-500/10">
                              <input
                                type="checkbox"
                                checked={contextPaths.includes(file.path)}
                                disabled={!contextPaths.includes(file.path) && contextPaths.length >= 5}
                                onChange={(event) => {
                                  if (event.target.checked) {
                                    if (contextPaths.length >= 5) {
                                      toast.info('Choose at most five files for each edit request.');
                                      return;
                                    }
                                    setContextPaths((current) => [...current, file.path]);
                                  } else {
                                    setContextPaths((current) => current.filter((path) => path !== file.path));
                                  }
                                }}
                                className="accent-purple-500"
                              />
                              <span className="truncate font-mono text-[10px]">{file.path}</span>
                            </label>
                          ))}
                        </div>
                      </div>
                    )}
                  </section>
                )}

                <div className="flex-1 overflow-y-auto p-4 space-y-3 custom-scrollbar min-h-0 text-xs">
                  {messages.length === 0 ? (
                    <div className="text-center py-12 text-gray-500 space-y-2">
                      <Sparkles size={26} className="mx-auto text-purple-400/70" />
                      <p className="text-xs">
                        {aiEditMode
                          ? 'Describe changes across selected files for diff review.'
                          : `Ask about ${activeFile || 'your active file'}.`}
                      </p>
                    </div>
                  ) : (
                    messages.map((msg) => (
                      <div
                        key={msg.id}
                        className={`flex items-start gap-2.5 ${
                          msg.sender === 'user' ? 'justify-end' : 'justify-start'
                        }`}
                      >
                        {msg.sender === 'assistant' && (
                          <div className="w-7 h-7 rounded-lg bg-purple-600/20 text-purple-600 dark:text-purple-400 border border-purple-500/30 flex items-center justify-center shrink-0 mt-0.5">
                            <Bot size={14} />
                          </div>
                        )}

                        <div
                          style={isGlassTheme && msg.sender === 'assistant' ? liquidPillStyle : undefined}
                          className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                            msg.sender === 'user'
                              ? 'bg-purple-600 text-white shadow-xs'
                              : isGlassTheme
                                ? 'border text-gray-900 dark:text-gray-100'
                                : isDark
                                  ? 'bg-[#0d1117] border border-gray-800 text-gray-200'
                                  : 'bg-gray-100 border border-gray-200 text-gray-800'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-3 mb-1">
                            <span className="font-bold text-[10px] opacity-75">
                              {msg.sender === 'user' ? 'You' : 'Assistant'}
                            </span>
                            <div className="flex items-center gap-1">
                              <span className="text-[9px] opacity-50 font-mono mr-1">{msg.timestamp}</span>
                              {msg.sender === 'assistant' && (
                                <>
                                  {!aiEditMode && activeFile && !isAssistantExcludedPath(activeFile) && (
                                    <button
                                      type="button"
                                      onClick={() => handleApplySnippetToEditor(msg.text)}
                                      className="px-1.5 py-0.5 bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-700 dark:text-indigo-400 border border-indigo-500/25 rounded flex items-center gap-1 text-[10px] font-semibold"
                                      title="Insert or replace active editor buffer"
                                    >
                                      <ArrowDownToLine size={10} />
                                      <span>Apply</span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => copyMessageText(msg.id, msg.text)}
                                    className="opacity-60 hover:opacity-100 transition-opacity p-0.5"
                                    title="Copy response"
                                  >
                                    {copiedId === msg.id ? (
                                      <Check size={11} className="text-emerald-500" />
                                    ) : (
                                      <Copy size={11} />
                                    )}
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                          <div className="whitespace-pre-wrap font-sans text-[11px] leading-relaxed">
                            {msg.text}
                          </div>
                        </div>

                        {msg.sender === 'user' && (
                          <div className="w-7 h-7 rounded-lg bg-gray-200 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 flex items-center justify-center shrink-0 mt-0.5 overflow-hidden">
                            {user?.avatar ? (
                              <img src={user.avatar} alt="You" className="w-full h-full object-cover" />
                            ) : (
                              <User size={13} />
                            )}
                          </div>
                        )}
                      </div>
                    ))
                  )}

                  {aiLoading && (
                    <div className="flex items-center gap-2 text-xs text-purple-600 dark:text-purple-400 py-1">
                      <Loader2 size={14} className="animate-spin" />
                      <span>Thinking & analyzing context...</span>
                    </div>
                  )}
                  <div ref={chatBottomRef} />
                </div>

                <form
                  onSubmit={(e) => void handleAskAi(e)}
                  style={liquidGlassStyle}
                  className={`space-y-2 border-t p-3 shrink-0 ${
                    isGlassTheme ? '' : isDark ? 'border-gray-800 bg-[#0d1117]' : 'border-gray-200 bg-gray-50'
                  }`}
                >
                  <div className="flex flex-wrap gap-1">
                    {(aiEditMode
                      ? ['Fix bugs in these files', 'Add tests for this code', 'Refactor for readability']
                      : ['Explain this file', 'Find potential bugs', 'Write unit tests']
                    ).map((suggestion) => (
                      <button
                        key={suggestion}
                        type="button"
                        onClick={() => setAiPrompt(suggestion)}
                        style={liquidPillStyle}
                        className={`rounded-full border px-2 py-0.5 text-[9px] transition ${
                          isGlassTheme
                            ? 'text-gray-800 dark:text-gray-200 hover:brightness-105'
                            : isDark
                              ? 'border-gray-800 text-gray-400 hover:border-purple-700/70 hover:text-purple-200'
                              : 'border-gray-200 bg-white text-gray-600 hover:border-purple-300'
                        }`}
                      >
                        {suggestion}
                      </button>
                    ))}
                  </div>
                  <div className="relative">
                    <textarea
                      rows={aiEditMode ? 3 : 2}
                      value={aiPrompt}
                      onChange={(e) => setAiPrompt(e.target.value)}
                      aria-label={aiEditMode ? 'Describe the code changes to make' : 'Ask a coding question'}
                      placeholder={aiEditMode ? 'Describe changes across selected files…' : 'Ask a technical question…'}
                      className={`w-full resize-none border rounded-xl pl-3 pr-10 py-2 text-xs outline-none ${controlInputClass}`}
                    />
                    <button
                      type="submit"
                      disabled={aiLoading || !aiPrompt.trim() || (aiEditMode && contextPaths.length === 0)}
                      aria-label={aiEditMode ? 'Generate file edits for review' : 'Send question'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-purple-600 dark:text-purple-400 hover:opacity-80 disabled:opacity-40"
                    >
                      {aiLoading ? <Loader2 size={14} className="animate-spin" /> : aiEditMode ? <WandSparkles size={14} /> : <Send size={14} />}
                    </button>
                  </div>
                </form>
              </div>
            </>
          )}
        </div>
      )}

      {/* Monaco Diff Modal */}
      <MonacoDiffModal
        isOpen={isDiffModalOpen}
        onClose={() => setIsDiffModalOpen(false)}
        filePath={activeFile}
        originalContent={originalShaContent}
        modifiedContent={activeFileContent}
        onConfirmPush={() => void handleCommitAndPush()}
        isPushing={savingFile}
      />

      {editProposal && (
        <CodeEditReviewModal
          summary={editProposal.summary}
          edits={editProposal.edits}
          onClose={() => setEditProposal(null)}
          onApply={(edits) => {
            if (editProposal.repo !== repoInput || editProposal.branch !== selectedBranch) {
              toast.error('The connected repository or branch changed. Generate a fresh proposal before applying.');
              return;
            }
            if (handleApplyAiEdits(edits)) {
              const appliedPaths = new Set(edits.map((edit) => edit.path));
              setEditProposal((current) => {
                if (!current) return null;
                const remaining = current.edits.filter((edit) => !appliedPaths.has(edit.path));
                return remaining.length ? { ...current, edits: remaining } : null;
              });
            }
          }}
          onDeny={(path) => setEditProposal((current) => {
            if (!current) return null;
            const remaining = current.edits.filter((edit) => edit.path !== path);
            return remaining.length ? { ...current, edits: remaining } : null;
          })}
        />
      )}

      {/* Pull Request Creation Modal */}
      <CodeStudioPRModal
        isOpen={isPrModalOpen}
        onClose={() => setIsPrModalOpen(false)}
        repo={repoInput}
        token={githubToken}
        currentBranch={selectedBranch}
        defaultBaseBranch="main"
        activeFile={activeFile}
        activeFileContent={activeFileContent}
      />
    </div>
  );
}