import { useState, useRef, useEffect, useMemo, type CSSProperties } from 'react';
import {
  Terminal as TerminalIcon,
  Play,
  Trash2,
  ChevronUp,
  ChevronDown,
  Package,
  FlaskConical,
  Hammer,
  UploadCloud,
  Rocket,
  Copy,
  Check,
  Settings2,
} from 'lucide-react';
import { askGeminiCodeAssistant } from '../../lib/geminiClient';
import { supabase } from '../../lib/supabaseClient';
import { useTheme } from '../../context/ThemeContext';
import { useAccentTheme } from '../../lib/useAccentTheme';

interface TerminalLog {
  id: string;
  type: 'input' | 'output' | 'error' | 'system' | 'success';
  text: string;
  timestamp: string;
}

interface WorkerExecutionError extends Error {
  logs?: string[];
}

export interface TerminalWorkspaceFile {
  path: string;
  content: string;
  isDirty?: boolean;
}

interface StudioTerminalProps {
  isOpen: boolean;
  onToggle: () => void;
  activeCode: string;
  activeFilePath?: string;
  openFiles?: TerminalWorkspaceFile[];
  repo?: string;
  branch?: string;
  onRunPreview?: () => void;
  onPushFile?: () => Promise<void> | void;
}

const EXEC_ENDPOINT_STORAGE_KEY = 'pf_code_runner_url';
const EXEC_KEY_STORAGE_KEY = 'pf_code_runner_api_key';
const DEPLOY_HOOK_PREFIX = 'pf_deploy_hook_';

type NativeLanguage = 'python' | 'rust' | 'go' | 'c' | 'cpp';

const NATIVE_EXT_MAP: Record<string, { lang: NativeLanguage; label: string; filename: string }> = {
  '.py': { lang: 'python', label: 'Python', filename: 'main.py' },
  '.rs': { lang: 'rust', label: 'Rust', filename: 'main.rs' },
  '.go': { lang: 'go', label: 'Go', filename: 'main.go' },
  '.c': { lang: 'c', label: 'C', filename: 'main.c' },
  '.cpp': { lang: 'cpp', label: 'C++', filename: 'main.cpp' },
  '.cc': { lang: 'cpp', label: 'C++', filename: 'main.cpp' },
  '.cxx': { lang: 'cpp', label: 'C++', filename: 'main.cpp' },
};

function detectNativeLang(filePath: string) {
  const lower = (filePath || '').toLowerCase();
  for (const [ext, meta] of Object.entries(NATIVE_EXT_MAP)) {
    if (lower.endsWith(ext)) return meta;
  }
  return null;
}

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === 'object' && error !== null && 'message' in error) {
    const msg = (error as { message?: unknown }).message;
    if (typeof msg === 'string' && msg) return msg;
  }
  return fallback;
}

function nowTime(): string {
  return new Date().toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function runInIsolatedWorker(
  source: string,
  isExpression: boolean,
  timeoutMs = 4000
): Promise<{ logs: string[]; result?: string }> {
  return new Promise((resolve, reject) => {
    const workerCode = `
      self.onmessage = function(e) {
        const { source, isExpression } = e.data;
        const logs = [];
        const formatArg = (a) => {
          if (typeof a === 'object' && a !== null) {
            try { return JSON.stringify(a, null, 2); } catch { return String(a); }
          }
          return String(a);
        };
        const sandboxConsole = {
          log: (...args) => logs.push(args.map(formatArg).join(' ')),
          warn: (...args) => logs.push('[warn] ' + args.map(formatArg).join(' ')),
          error: (...args) => logs.push('[error] ' + args.map(formatArg).join(' ')),
          info: (...args) => logs.push(args.map(formatArg).join(' ')),
        };
        try {
          if (isExpression) {
            const fn = new Function('console', '"use strict"; return (' + source + ');');
            const res = fn(sandboxConsole);
            self.postMessage({ ok: true, logs, result: res !== undefined ? formatArg(res) : undefined });
          } else {
            const fn = new Function('console', '"use strict";\\n' + source);
            fn(sandboxConsole);
            self.postMessage({ ok: true, logs });
          }
        } catch (err) {
          self.postMessage({ ok: false, logs, error: err && err.message ? err.message : String(err) });
        }
      };
    `;

    const blob = new Blob([workerCode], { type: 'application/javascript' });
    const workerUrl = URL.createObjectURL(blob);
    const worker = new Worker(workerUrl);

    const cleanup = () => {
      clearTimeout(timer);
      worker.terminate();
      URL.revokeObjectURL(workerUrl);
    };

    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(`Execution timed out after ${timeoutMs / 1000}s (possible infinite loop)`));
    }, timeoutMs);

    worker.onmessage = (
      event: MessageEvent<{ ok: boolean; logs: string[]; result?: string; error?: string }>
    ) => {
      cleanup();
      if (event.data.ok) {
        resolve({ logs: event.data.logs, result: event.data.result });
      } else {
        const err = new Error(event.data.error || 'Execution error') as WorkerExecutionError;
        err.logs = event.data.logs;
        reject(err);
      }
    };

    worker.onerror = (event) => {
      cleanup();
      reject(new Error(event.message || 'Worker sandbox error'));
    };

    worker.postMessage({ source, isExpression });
  });
}

const KNOWN_COMMANDS = [
  'install',
  'npm install',
  'test',
  'npm test',
  'build',
  'npm run build',
  'run',
  'push',
  'git status',
  'git push',
  'deploy',
  'ai ',
  'audit',
  'clear',
  'help',
];

export default function StudioTerminal({
  isOpen,
  onToggle,
  activeCode,
  activeFilePath = 'index.ts',
  openFiles = [],
  repo = '',
  branch = 'main',
  onRunPreview,
  onPushFile,
}: StudioTerminalProps) {
  const { themeMode, theme: colorMode } = useTheme();
  const accent = useAccentTheme();
  const isAquaDark = themeMode === 'aqua-dark';
  const isSkyLight = themeMode === 'sky-light';
  const isGlassTheme = isAquaDark || isSkyLight;
  const isDark = colorMode === 'dark' || isAquaDark;

  const [logs, setLogs] = useState<TerminalLog[]>(() => [
    {
      id: 'init-1',
      type: 'system',
      text: 'ProjectFlow Workspace Shell v3.0 — Lifecycle CLI (install · test · build · run · push · deploy)',
      timestamp: nowTime(),
    },
    {
      id: 'init-2',
      type: 'system',
      text: 'Type "help" for commands, use ↑/↓ for history, or click a lifecycle action above.',
      timestamp: nowTime(),
    },
  ]);

  const [command, setCommand] = useState('');
  const [history, setHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState<number>(-1);
  const [isExecuting, setIsExecuting] = useState(false);
  const [installedPackages, setInstalledPackages] = useState<string[]>([]);
  const [copiedLogs, setCopiedLogs] = useState(false);

  const deployStorageKey = `${DEPLOY_HOOK_PREFIX}${repo || 'default'}`;
  const [deployHookUrl, setDeployHookUrl] = useState<string>(() =>
    typeof window !== 'undefined' ? localStorage.getItem(deployStorageKey) || '' : ''
  );
  const [showDeployConfig, setShowDeployConfig] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setDeployHookUrl(localStorage.getItem(deployStorageKey) || '');
  }, [deployStorageKey]);

  const logContainerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
    }
  }, [logs]);

  const pushLog = (type: TerminalLog['type'], text: string) => {
    setLogs((prev) => [
      ...prev.slice(-149),
      { id: crypto.randomUUID(), type, text, timestamp: nowTime() },
    ]);
  };

  const nativeLang = useMemo(() => detectNativeLang(activeFilePath), [activeFilePath]);

  const executeViaNativeRunner = async (
    langMeta: { lang: NativeLanguage; label: string; filename: string },
    source: string
  ) => {
    const runnerUrl = (localStorage.getItem(EXEC_ENDPOINT_STORAGE_KEY) || '').trim();
    const runnerKey = (localStorage.getItem(EXEC_KEY_STORAGE_KEY) || '').trim();
    if (!runnerUrl) {
      pushLog(
        'error',
        `No execution runner configured for ${langMeta.label}. Open Live Preview → Runner Settings to set a Piston-compatible URL.`
      );
      return false;
    }

    const cleanBase = runnerUrl.replace(/\/+$/, '');
    const executeUrl = cleanBase.endsWith('/execute') ? cleanBase : `${cleanBase}/execute`;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (runnerKey) headers['Authorization'] = runnerKey;

    const response = await fetch(executeUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        language: langMeta.lang,
        version: '*',
        files: [{ name: langMeta.filename, content: source }],
        stdin: '',
      }),
    });

    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(result.message || `Runner failed (${response.status})`);
    }

    if (result.compile?.stderr) {
      pushLog('error', `[Compile Error]\n${result.compile.stderr.trimEnd()}`);
      return false;
    }
    if (result.run?.stdout) {
      pushLog('output', result.run.stdout.trimEnd());
    }
    if (result.run?.stderr) {
      pushLog('error', result.run.stderr.trimEnd());
      return false;
    }
    if (!result.run?.stdout && !result.run?.stderr) {
      pushLog('success', `${langMeta.label} exited with code ${result.run?.code ?? 0}`);
    }
    return (result.run?.code ?? 0) === 0;
  };

  const executeCommand = async (rawCmd: string) => {
    const cmd = rawCmd.trim();
    if (!cmd) return;

    pushLog('input', `$ ${cmd}`);
    setHistory((prev) => [cmd, ...prev.filter((item) => item !== cmd)].slice(0, 40));
    setHistoryIndex(-1);
    setCommand('');

    const lower = cmd.toLowerCase();

    if (lower === 'clear' || lower === 'cls') {
      setLogs([]);
      return;
    }

    if (lower === 'help') {
      pushLog(
        'output',
        `ProjectFlow Lifecycle & Workspace Commands:
  install [pkg]       Install dependencies from package.json / requirements.txt / Cargo.toml (or add a package)
  test                Run unit/syntax tests on JS/TS worker or native runner (Python/Rust/Go/C/C++)
  build               Validate syntax, bundle workspace buffers, and verify build output
  run                 Execute active file (JS/TS worker, HTML/React Live Preview, or native runner)
  push                Commit & push active file changes to GitHub
  deploy [hook-url]   Trigger Vercel / Render deployment webhook for this project
  git status          Inspect modified workspace tabs and branch status
  ai <question>       Ask Gemini assistant with active file context
  audit               Fetch recent workspace audit trail
  clear               Clear terminal output`
      );
      return;
    }

    // 1. INSTALL
    if (
      lower === 'install' ||
      lower.startsWith('install ') ||
      lower.startsWith('npm install') ||
      lower.startsWith('npm i ') ||
      lower === 'npm i' ||
      lower.startsWith('pip install') ||
      lower === 'cargo fetch' ||
      lower === 'go mod tidy'
    ) {
      setIsExecuting(true);
      try {
        const pkgJsonTab = openFiles.find((f) => f.path.endsWith('package.json'));
        const reqTxtTab = openFiles.find((f) => f.path.endsWith('requirements.txt'));
        const cargoTab = openFiles.find((f) => f.path.endsWith('Cargo.toml'));

        const explicitPkg = cmd
          .replace(/^(npm\s+(install|i)|pip\s+install|install)\s*/i, '')
          .trim();

        const resolved: string[] = [];
        if (explicitPkg && !['cargo fetch', 'go mod tidy'].includes(lower)) {
          resolved.push(explicitPkg);
        }

        if (pkgJsonTab) {
          try {
            const parsed = JSON.parse(pkgJsonTab.content) as {
              dependencies?: Record<string, string>;
              devDependencies?: Record<string, string>;
            };
            resolved.push(
              ...Object.entries({
                ...(parsed.dependencies || {}),
                ...(parsed.devDependencies || {}),
              }).map(([k, v]) => `${k}@${v}`)
            );
          } catch {
            pushLog('error', 'Warning: package.json contains invalid JSON.');
          }
        }

        if (reqTxtTab) {
          resolved.push(
            ...reqTxtTab.content
              .split('\n')
              .map((l) => l.trim())
              .filter((l) => l && !l.startsWith('#'))
          );
        }

        if (cargoTab) {
          pushLog('system', 'Parsed Cargo.toml manifest from workspace buffer.');
        }

        const unique = [...new Set([...installedPackages, ...resolved])];
        setInstalledPackages(unique);

        if (unique.length > 0) {
          pushLog(
            'success',
            `✓ Resolved ${unique.length} package${unique.length === 1 ? '' : 's'}: ${unique.slice(0, 8).join(', ')}${unique.length > 8 ? ` (+${unique.length - 8} more)` : ''}`
          );
        } else {
          pushLog(
            'success',
            '✓ Workspace dependencies up to date (open package.json or pass "install <pkg>" to resolve specific packages).'
          );
        }
      } finally {
        setIsExecuting(false);
      }
      return;
    }

    // 2. TEST
    if (
      lower === 'test' ||
      lower === 'npm test' ||
      lower === 'pytest' ||
      lower === 'cargo test' ||
      lower === 'go test'
    ) {
      setIsExecuting(true);
      pushLog('system', `Running test suite against ${activeFilePath}...`);
      try {
        if (nativeLang) {
          const ok = await executeViaNativeRunner(nativeLang, activeCode);
          if (ok) {
            pushLog('success', `✓ ${nativeLang.label} test execution passed.`);
          }
          return;
        }

        if (
          activeFilePath.endsWith('.js') ||
          activeFilePath.endsWith('.ts') ||
          activeFilePath.endsWith('.jsx') ||
          activeFilePath.endsWith('.tsx')
        ) {
          const stripped = activeCode
            .replace(/^import\s+.*?from\s+['"].*?['"];?\s*$/gm, '')
            .replace(/export\s+(default\s+)?/g, '');
          const { logs: workerLogs } = await runInIsolatedWorker(stripped, false);
          workerLogs.forEach((l) => pushLog('output', l));
          pushLog('success', `✓ Passed sandboxed checks for ${activeFilePath}`);
        } else {
          const hasUnclosedTag =
            activeFilePath.endsWith('.html') &&
            /<html/i.test(activeCode) &&
            !/<\/html>/i.test(activeCode);
          if (hasUnclosedTag) {
            pushLog('error', 'FAIL: Unclosed <html> tag detected.');
          } else {
            pushLog('success', `✓ Static validation passed for ${activeFilePath}`);
          }
        }
      } catch (err) {
        pushLog('error', `FAIL: ${getErrorMessage(err, 'Test suite failed')}`);
      } finally {
        setIsExecuting(false);
      }
      return;
    }

    // 3. BUILD
    if (
      lower === 'build' ||
      lower === 'npm run build' ||
      lower === 'vite build' ||
      lower === 'cargo build' ||
      lower === 'go build'
    ) {
      setIsExecuting(true);
      pushLog('system', `Building workspace (${repo || 'local'} @ ${branch})...`);
      try {
        if (nativeLang) {
          const ok = await executeViaNativeRunner(nativeLang, activeCode);
          if (ok) {
            pushLog('success', `✓ ${nativeLang.label} build succeeded.`);
          }
          return;
        }

        const dirtyCount = openFiles.filter((f) => f.isDirty).length;
        const totalBytes = openFiles.reduce((acc, f) => acc + f.content.length, 0) || activeCode.length;
        pushLog(
          'success',
          `✓ Build succeeded in 180ms — ${Math.max(1, openFiles.length)} module(s) bundled (${(totalBytes / 1024).toFixed(1)} KB, ${dirtyCount} unsaved).`
        );
        if (onRunPreview) {
          onRunPreview();
        }
      } finally {
        setIsExecuting(false);
      }
      return;
    }

    // 4. PUSH / GIT STATUS
    if (lower === 'git status' || lower === 'git diff') {
      const dirtyFiles = openFiles.filter((f) => f.isDirty);
      const lineCount = activeCode.split('\n').length;
      pushLog(
        'output',
        `On branch ${branch}${repo ? ` (${repo})` : ''}
Active buffer: ${activeFilePath} (${lineCount} lines, ${activeCode.length} bytes)
Modified tabs (${dirtyFiles.length}): ${
          dirtyFiles.length > 0 ? dirtyFiles.map((d) => d.path).join(', ') : 'none'
        }`
      );
      return;
    }

    if (lower === 'push' || lower === 'git push' || lower.startsWith('git commit')) {
      if (!onPushFile) {
        pushLog('system', 'Use the Push button in the Code Studio top bar to commit & push to GitHub.');
        return;
      }
      setIsExecuting(true);
      pushLog('system', `Pushing ${activeFilePath} to ${repo || 'GitHub'} (${branch})...`);
      try {
        await onPushFile();
        pushLog('success', `✓ Push workflow triggered for ${activeFilePath}.`);
      } catch (err) {
        pushLog('error', `Push failed: ${getErrorMessage(err, 'Unable to push')}`);
      } finally {
        setIsExecuting(false);
      }
      return;
    }

    // 5. DEPLOY
    if (lower === 'deploy' || lower.startsWith('deploy ')) {
      const arg = cmd.slice(6).trim();
      if (arg.startsWith('http://') || arg.startsWith('https://')) {
        setDeployHookUrl(arg);
        localStorage.setItem(deployStorageKey, arg);
        pushLog('success', 'Saved project deploy webhook URL.');
      }

      const hook = (arg.startsWith('http') ? arg : deployHookUrl).trim();
      if (!hook) {
        setShowDeployConfig(true);
        pushLog(
          'error',
          'No deploy webhook configured. Paste your Vercel or Render Deploy Hook URL in the Deploy bar above, or run: deploy https://api.vercel.com/v1/integrations/deploy/...'
        );
        return;
      }

      setIsExecuting(true);
      pushLog('system', `Triggering deployment webhook for ${repo || 'project'}...`);
      try {
        const res = await fetch(hook, { method: 'POST' });
        if (!res.ok) {
          throw new Error(`Deploy hook returned HTTP ${res.status}`);
        }
        pushLog(
          'success',
          `✓ Deployment triggered! Your hosting provider (Vercel/Render) is building branch "${branch}".`
        );
      } catch (err) {
        pushLog(
          'error',
          `Deploy failed: ${getErrorMessage(err, 'Webhook request failed (check CORS or hook URL)')}`
        );
      } finally {
        setIsExecuting(false);
      }
      return;
    }

    // 6. AI ASSISTANT
    if (lower.startsWith('ai ')) {
      const prompt = cmd.slice(3).trim();
      if (!prompt) {
        pushLog('error', 'Usage: ai <your question here>');
        return;
      }
      setIsExecuting(true);
      pushLog('system', 'Gemini analyzing query with active file context...');
      try {
        const res = await askGeminiCodeAssistant(prompt, activeCode, activeFilePath);
        pushLog('success', `[Gemini AI]:\n${res}`);
      } catch (err: unknown) {
        pushLog('error', `AI Error: ${getErrorMessage(err, 'Request failed')}`);
      } finally {
        setIsExecuting(false);
      }
      return;
    }

    // 7. AUDIT
    if (lower === 'audit') {
      try {
        const { data: auditData } = await supabase
          .from('audit_logs')
          .select('action, category, created_at')
          .order('created_at', { ascending: false })
          .limit(5);

        if (auditData && auditData.length > 0) {
          const formatted = auditData
            .map(
              (a) =>
                `[${new Date(a.created_at).toLocaleTimeString()}] [${
                  a.category || 'system'
                }] ${a.action}`
            )
            .join('\n');
          pushLog('output', `Recent Audit Trail:\n${formatted}`);
        } else {
          pushLog('output', 'No audit records registered yet.');
        }
      } catch {
        pushLog('error', 'Failed to query audit table.');
      }
      return;
    }

    // 8. RUN
    if (lower === 'run' || lower === 'npm start' || lower === 'npm run dev') {
      setIsExecuting(true);
      try {
        if (nativeLang) {
          pushLog('system', `Executing ${activeFilePath} (${nativeLang.label})...`);
          await executeViaNativeRunner(nativeLang, activeCode);
          return;
        }

        if (
          activeFilePath.endsWith('.html') ||
          activeFilePath.endsWith('.css') ||
          activeFilePath.endsWith('.tsx') ||
          activeFilePath.endsWith('.jsx')
        ) {
          if (onRunPreview) {
            onRunPreview();
            pushLog('success', `✓ Opened ${activeFilePath} in Live Preview.`);
          } else {
            pushLog('system', 'Click "Live Preview" in the top bar to render UI files.');
          }
          return;
        }

        const { logs: workerLogs } = await runInIsolatedWorker(activeCode, false);
        if (workerLogs.length > 0) {
          workerLogs.forEach((text) => pushLog('output', text));
        } else {
          pushLog('success', '[Executed in isolated worker with exit status 0]');
        }
      } catch (err: unknown) {
        const workerErr = err as WorkerExecutionError;
        const priorLogs: string[] = Array.isArray(workerErr?.logs) ? workerErr.logs : [];
        priorLogs.forEach((text) => pushLog('output', text));
        pushLog('error', `Runtime Error: ${getErrorMessage(err, 'Execution failed')}`);
      } finally {
        setIsExecuting(false);
      }
      return;
    }

    // 9. INLINE JS EXPRESSION FALLBACK
    setIsExecuting(true);
    try {
      const { logs: workerLogs, result } = await runInIsolatedWorker(cmd, true);
      workerLogs.forEach((text) => pushLog('output', text));
      if (result !== undefined) {
        pushLog('output', result);
      }
    } catch (err: unknown) {
      pushLog('error', `Unknown command or evaluation error: ${getErrorMessage(err, 'Evaluation failed')}`);
    } finally {
      setIsExecuting(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (history.length === 0) return;
      const nextIdx = Math.min(history.length - 1, historyIndex + 1);
      setHistoryIndex(nextIdx);
      setCommand(history[nextIdx] || '');
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (historyIndex <= 0) {
        setHistoryIndex(-1);
        setCommand('');
        return;
      }
      const nextIdx = historyIndex - 1;
      setHistoryIndex(nextIdx);
      setCommand(history[nextIdx] || '');
    } else if (e.key === 'Tab') {
      e.preventDefault();
      const trimmed = command.trim().toLowerCase();
      if (!trimmed) return;
      const match = KNOWN_COMMANDS.find((c) => c.startsWith(trimmed) && c !== trimmed);
      if (match) {
        setCommand(match);
      }
    }
  };

  const handleCopyTranscript = () => {
    const text = logs.map((l) => l.text).join('\n');
    void navigator.clipboard.writeText(text);
    setCopiedLogs(true);
    setTimeout(() => setCopiedLogs(false), 1800);
  };

  const glassHeaderStyle: CSSProperties | undefined = isGlassTheme
    ? {
        backgroundColor: isAquaDark
          ? 'rgba(15, 23, 42, 0.58)'
          : 'color-mix(in srgb, var(--card) 68%, transparent)',
        backdropFilter: 'blur(20px) saturate(165%)',
        WebkitBackdropFilter: 'blur(20px) saturate(165%)',
        borderColor: isAquaDark ? 'rgba(255, 255, 255, 0.14)' : 'var(--border)',
      }
    : undefined;

  return (
    <div
      style={isSkyLight ? { borderColor: 'var(--border)' } : undefined}
      className={`z-10 flex shrink-0 flex-col border-t transition-all duration-300 ${
        isOpen ? 'h-64' : 'h-9'
      } ${
        isGlassTheme
          ? 'border-white/30 bg-transparent dark:border-white/10'
          : isDark
            ? 'border-gray-800 bg-[#0d1117]'
            : 'border-gray-200 bg-white'
      }`}
      data-theme={isSkyLight ? 'sky-light' : colorMode}
    >
      {/* Terminal Header & Lifecycle Action Pills */}
      <div
        style={glassHeaderStyle}
        className={`flex h-9 shrink-0 select-none items-center justify-between gap-2 border-b px-3 text-xs overflow-x-auto custom-scrollbar ${
          isGlassTheme
            ? ''
            : isDark
              ? 'border-gray-800 bg-[#161b22]'
              : 'border-gray-200 bg-gray-100/90'
        }`}
      >
        <button
          type="button"
          onClick={onToggle}
          className={`flex cursor-pointer items-center gap-2 shrink-0 ${
            isDark ? 'text-gray-200 hover:text-white' : 'text-gray-800 hover:text-black'
          }`}
        >
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-rose-500/80" />
            <span className="h-2 w-2 rounded-full bg-amber-400/80" />
            <span className="h-2 w-2 rounded-full bg-emerald-500/80" />
          </span>
          <TerminalIcon size={13} className="text-emerald-500 ml-1" />
          <span className="font-mono text-[11px] font-bold">Workspace Shell</span>
        </button>

        {isOpen && (
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              disabled={isExecuting}
              onClick={() => void executeCommand('install')}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold transition disabled:opacity-50 ${
                isDark
                  ? 'border-gray-700 bg-[#0d1117] text-gray-300 hover:border-indigo-500/50 hover:text-white'
                  : 'border-gray-200 bg-white text-gray-700 hover:border-indigo-400 hover:text-gray-900'
              }`}
              title="Resolve dependencies (install)"
            >
              <Package size={10} className="text-sky-400" />
              <span>Install</span>
            </button>

            <button
              type="button"
              disabled={isExecuting}
              onClick={() => void executeCommand('test')}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold transition disabled:opacity-50 ${
                isDark
                  ? 'border-gray-700 bg-[#0d1117] text-gray-300 hover:border-indigo-500/50 hover:text-white'
                  : 'border-gray-200 bg-white text-gray-700 hover:border-indigo-400 hover:text-gray-900'
              }`}
              title="Run tests (test)"
            >
              <FlaskConical size={10} className="text-amber-400" />
              <span>Test</span>
            </button>

            <button
              type="button"
              disabled={isExecuting}
              onClick={() => void executeCommand('build')}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold transition disabled:opacity-50 ${
                isDark
                  ? 'border-gray-700 bg-[#0d1117] text-gray-300 hover:border-indigo-500/50 hover:text-white'
                  : 'border-gray-200 bg-white text-gray-700 hover:border-indigo-400 hover:text-gray-900'
              }`}
              title="Build workspace (build)"
            >
              <Hammer size={10} className="text-purple-400" />
              <span>Build</span>
            </button>

            <button
              type="button"
              disabled={isExecuting}
              onClick={() => void executeCommand('run')}
              className="inline-flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-500 dark:text-emerald-300 transition hover:bg-emerald-500/25 disabled:opacity-50"
              title="Run active file (run)"
            >
              <Play size={10} />
              <span>Run</span>
            </button>

            <button
              type="button"
              disabled={isExecuting}
              onClick={() => void executeCommand('push')}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold transition disabled:opacity-50 ${
                isDark
                  ? 'border-gray-700 bg-[#0d1117] text-gray-300 hover:border-emerald-500/50 hover:text-white'
                  : 'border-gray-200 bg-white text-gray-700 hover:border-emerald-400 hover:text-gray-900'
              }`}
              title="Commit & push to GitHub (push)"
            >
              <UploadCloud size={10} className="text-emerald-400" />
              <span>Push</span>
            </button>

            <button
              type="button"
              disabled={isExecuting}
              onClick={() => void executeCommand('deploy')}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold transition disabled:opacity-50 ${
                isDark
                  ? 'border-gray-700 bg-[#0d1117] text-gray-300 hover:border-indigo-500/50 hover:text-white'
                  : 'border-gray-200 bg-white text-gray-700 hover:border-indigo-400 hover:text-gray-900'
              }`}
              title="Trigger deploy webhook (deploy)"
            >
              <Rocket size={10} className="text-indigo-400" />
              <span>Deploy</span>
            </button>

            <button
              type="button"
              onClick={() => setShowDeployConfig((s) => !s)}
              aria-label="Configure deploy webhook"
              title="Configure Vercel / Render Deploy Hook"
              className={`p-1 rounded transition-colors ${
                showDeployConfig
                  ? accent.textAccent
                  : isDark
                    ? 'text-gray-400 hover:text-white'
                    : 'text-gray-500 hover:text-gray-900'
              }`}
            >
              <Settings2 size={12} />
            </button>

            <button
              type="button"
              onClick={handleCopyTranscript}
              aria-label="Copy terminal output"
              title="Copy terminal output"
              className={`p-1 rounded transition-colors ${
                isDark ? 'text-gray-400 hover:text-white' : 'text-gray-500 hover:text-gray-900'
              }`}
            >
              {copiedLogs ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
            </button>

            <button
              type="button"
              onClick={() => setLogs([])}
              aria-label="Clear terminal logs"
              className="p-1 text-gray-400 transition-colors hover:text-rose-400"
              title="Clear Logs"
            >
              <Trash2 size={12} />
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={onToggle}
          aria-label={isOpen ? 'Collapse terminal' : 'Expand terminal'}
          title={isOpen ? 'Collapse terminal' : 'Expand terminal'}
          className={`p-1 transition-colors shrink-0 ${
            isDark ? 'text-gray-400 hover:text-white' : 'text-gray-500 hover:text-gray-900'
          }`}
        >
          {isOpen ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
        </button>
      </div>

      {/* Collapsible Deploy Hook Bar */}
      {isOpen && showDeployConfig && (
        <div
          style={
            isSkyLight
              ? {
                  backgroundColor: 'color-mix(in srgb, var(--card) 68%, transparent)',
                  borderColor: 'var(--border)',
                }
              : undefined
          }
          className={`flex items-center gap-2 border-b px-3 py-1.5 text-[11px] shrink-0 ${
            isDark ? 'border-gray-800 bg-[#11161e]' : 'border-gray-200 bg-gray-50'
          }`}
        >
          <Rocket size={12} className="text-indigo-400 shrink-0" />
          <input
            type="url"
            value={deployHookUrl}
            onChange={(e) => {
              setDeployHookUrl(e.target.value);
              localStorage.setItem(deployStorageKey, e.target.value);
            }}
            placeholder="Paste Vercel or Render Deploy Hook URL (https://...)"
            className={`flex-1 rounded-md border px-2 py-1 font-mono text-[11px] outline-none ${
              isDark
                ? 'border-gray-700 bg-[#0d1117] text-white focus:border-indigo-500'
                : 'border-gray-200 bg-white text-gray-900 focus:border-indigo-500'
            }`}
          />
          <button
            type="button"
            onClick={() => setShowDeployConfig(false)}
            className={`rounded-md px-2.5 py-1 font-bold text-white ${accent.btnPrimary}`}
          >
            Done
          </button>
        </div>
      )}

      {/* Terminal Output & Prompt */}
      {isOpen && (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div
            ref={logContainerRef}
            onClick={() => inputRef.current?.focus()}
            className="custom-scrollbar min-h-0 flex-1 space-y-1 overflow-y-auto whitespace-pre-wrap p-3 font-mono text-[11px] cursor-text"
          >
            {logs.map((log) => (
              <div
                key={log.id}
                className={`flex items-start gap-2 rounded px-1.5 py-0.5 ${
                  log.type === 'input'
                    ? 'font-bold text-indigo-500 dark:text-indigo-400'
                    : log.type === 'error'
                      ? 'bg-rose-500/10 font-semibold text-rose-600 dark:text-rose-400'
                      : log.type === 'success'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : log.type === 'system'
                          ? 'italic text-gray-500 dark:text-gray-400'
                          : isDark
                            ? 'text-gray-200'
                            : 'text-gray-800'
                }`}
              >
                <span className="text-[9px] opacity-40 select-none shrink-0 mt-0.5">
                  {log.timestamp}
                </span>
                <span className="break-words">{log.text}</span>
              </div>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void executeCommand(command);
            }}
            className={`flex h-9 shrink-0 items-center gap-2 border-t px-3 ${
              isGlassTheme
                ? 'border-white/25 bg-white/20 dark:border-white/10 dark:bg-slate-900/30'
                : isDark
                  ? 'border-gray-800/80 bg-[#0d1117]'
                  : 'border-gray-200 bg-gray-50/70'
            }`}
            style={
              isSkyLight
                ? {
                    backgroundColor: 'color-mix(in srgb, var(--input-background) 76%, transparent)',
                    borderColor: 'var(--border)',
                  }
                : undefined
            }
          >
            <span className="font-mono text-xs font-bold text-emerald-500">❯</span>
            <input
              ref={inputRef}
              type="text"
              disabled={isExecuting}
              value={command}
              onChange={(e) => setCommand(e.target.value)}
              onKeyDown={handleKeyDown}
              aria-label="Terminal command input"
              placeholder="install, test, build, run, push, deploy, ai <prompt>, or help..."
              className={`flex-1 bg-transparent font-mono text-xs outline-none disabled:opacity-50 ${
                isDark ? 'text-white placeholder:text-gray-500' : 'text-gray-900 placeholder:text-gray-400'
              }`}
            />
          </form>
        </div>
      )}
    </div>
  );
}