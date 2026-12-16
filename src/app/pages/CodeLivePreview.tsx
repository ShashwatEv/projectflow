import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  ArrowLeft,
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Globe,
  Monitor,
  Play,
  RefreshCw,
  Settings2,
  Smartphone,
  Tablet,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { useTheme } from '../../context/ThemeContext';
import { useAccentTheme } from '../../lib/useAccentTheme';

export interface LivePreviewPayload {
  filePath: string;
  code: string;
  repo?: string;
  branch?: string;
  updatedAt: number;
}

export interface PreviewBufferFile {
  path: string;
  content: string;
}

interface ConsoleEntry {
  id: string;
  level: 'log' | 'warn' | 'error' | 'info';
  message: string;
  timestamp: string;
}

interface CodeLivePreviewProps {
  embedded?: boolean;
  filePath?: string;
  code?: string;
  openFiles?: PreviewBufferFile[];
  repo?: string;
  branch?: string;
  onCloseEmbedded?: () => void;
}

export const LIVE_PREVIEW_CHANNEL = 'projectflow-code-preview';
export const LIVE_PREVIEW_STORAGE_KEY = 'pf_live_preview_payload';
const EXEC_ENDPOINT_STORAGE_KEY = 'pf_code_runner_url';
const EXEC_KEY_STORAGE_KEY = 'pf_code_runner_api_key';

type NativeLanguage = 'python' | 'rust' | 'go' | 'c' | 'cpp';

const NATIVE_EXT_MAP: Record<string, { lang: NativeLanguage; label: string; filename: string }> = {
  '.py': { lang: 'python', label: 'Python', filename: 'main.py' },
  '.rs': { lang: 'rust', label: 'Rust', filename: 'main.rs' },
  '.go': { lang: 'go', label: 'Go', filename: 'main.go' },
  '.c': { lang: 'c', label: 'C', filename: 'main.c' },
  '.cpp': { lang: 'cpp', label: 'C++', filename: 'main.cpp' },
  '.cc': { lang: 'cpp', label: 'C++', filename: 'main.cpp' },
  '.cxx': { lang: 'cpp', label: 'C++', filename: 'main.cpp' },
  '.h': { lang: 'c', label: 'C Header', filename: 'main.c' },
  '.hpp': { lang: 'cpp', label: 'C++ Header', filename: 'main.cpp' },
};

function detectNativeLanguage(filePath: string): { lang: NativeLanguage; label: string; filename: string } | null {
  const lower = (filePath || '').toLowerCase();
  for (const [ext, meta] of Object.entries(NATIVE_EXT_MAP)) {
    if (lower.endsWith(ext)) return meta;
  }
  return null;
}

function isSafeHttpUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

const DEFAULT_SAMPLE_HTML = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <style>
      body {
        font-family: system-ui, -apple-system, sans-serif;
        margin: 0;
        min-height: 100vh;
        display: grid;
        place-items: center;
        background: linear-gradient(135deg, #0f172a, #1e1b4b);
        color: #f8fafc;
      }
      .card {
        padding: 2rem;
        border-radius: 1rem;
        background: rgba(255, 255, 255, 0.08);
        border: 1px solid rgba(255, 255, 255, 0.16);
        backdrop-filter: blur(12px);
        text-align: center;
        max-width: 400px;
      }
      button {
        margin-top: 1rem;
        padding: 0.6rem 1.2rem;
        border-radius: 0.6rem;
        border: none;
        background: #6366f1;
        color: white;
        font-weight: 600;
        cursor: pointer;
      }
    </style>
  </head>
  <body>
    <div class="card">
      <h2>ProjectFlow Live Preview</h2>
      <p>Edit HTML, CSS, or React for instant visual preview, or open a Python, Rust, Go, C, or C++ file to run code.</p>
      <button onclick="console.log('Clicked at', new Date().toLocaleTimeString())">Test Console Log</button>
    </div>
  </body>
</html>`;

function buildSandboxedSrcDoc(
  filePath: string,
  rawCode: string,
  openFiles: PreviewBufferFile[] = []
): string {
  const lower = (filePath || '').toLowerCase();
  const trimmed = (rawCode || '').trim();

  const consoleBridgeScript = `
    <script>
      (function () {
        const send = (level, args) => {
          try {
            const text = args.map((a) => {
              if (typeof a === 'string') return a;
              try { return JSON.stringify(a); } catch (_) { return String(a); }
            }).join(' ');
            window.parent.postMessage({ source: 'pf-live-preview', level, message: text }, '*');
          } catch (_) {}
        };
        ['log', 'warn', 'error', 'info'].forEach((lvl) => {
          const orig = console[lvl];
          console[lvl] = function (...args) {
            send(lvl, args);
            if (orig) orig.apply(console, args);
          };
        });
        window.addEventListener('error', (e) => {
          send('error', [e.message || 'Runtime error']);
        });
        window.addEventListener('unhandledrejection', (e) => {
          send('error', ['Unhandled Promise rejection:', e.reason?.message || String(e.reason)]);
        });
      })();
    </script>
  `;

  if (!trimmed) {
    return DEFAULT_SAMPLE_HTML.replace('</head>', `${consoleBridgeScript}</head>`);
  }

  if (lower.endsWith('.html') || lower.endsWith('.htm') || /^<!doctype html/i.test(trimmed) || /<html[\s>]/i.test(trimmed)) {
    let html = trimmed;
    for (const f of openFiles) {
      const baseName = f.path.split('/').pop() || f.path;
      if (f.path.endsWith('.css')) {
        html = html.replace(
          new RegExp(`<link[^>]*href=["'](?:\\.?/)?(?:${f.path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}|${baseName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})["'][^>]*/>`, 'gi'),
          `<style>${f.content}</style>`
        );
      } else if (f.path.endsWith('.js') && !f.path.endsWith('.config.js')) {
        html = html.replace(
          new RegExp(`<script[^>]*src=["'](?:\\.?/)?(?:${f.path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}|${baseName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})["'][^>]*></script>`, 'gi'),
          `<script>${f.content}</script>`
        );
      }
    }
    if (/<\/head>/i.test(html)) {
      return html.replace(/<\/head>/i, `${consoleBridgeScript}</head>`);
    }
    return `${consoleBridgeScript}${html}`;
  }

  if (lower.endsWith('.css')) {
    return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="UTF-8" />
    ${consoleBridgeScript}
    <style>${trimmed}</style>
  </head>
  <body>
    <div class="preview-wrapper" style="padding:24px;font-family:system-ui,sans-serif;">
      <h1>Heading Preview</h1>
      <p>Paragraph text styled by <code>${filePath}</code>.</p>
      <button class="btn button primary">Sample Button</button>
    </div>
  </body>
</html>`;
  }

  if (lower.endsWith('.tsx') || lower.endsWith('.jsx')) {
    const inlineCss = openFiles
      .filter((f) => f.path.endsWith('.css'))
      .map((f) => `<style>${f.content}</style>`)
      .join('\n');

    const cleanedCode = trimmed
      .replace(/^import\s+.*?from\s+['"].*?['"];?\s*$/gm, '')
      .replace(/export\s+default\s+function\s+([A-Za-z0-9_]+)/g, 'function $1')
      .replace(/export\s+default\s+/g, 'const __DefaultExport = ');

    const componentMatch = trimmed.match(/export\s+default\s+function\s+([A-Za-z0-9_]+)/);
    const componentName = componentMatch?.[1] || '__DefaultExport';

    return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="UTF-8" />
    ${consoleBridgeScript}
    ${inlineCss}
    <script src="https://unpkg.com/react@18/umd/react.development.js" crossorigin></script>
    <script src="https://unpkg.com/react-dom@18/umd/react-dom.development.js" crossorigin></script>
    <script src="https://unpkg.com/@babel/standalone/babel.min.js"></script>
    <script src="https://cdn.tailwindcss.com"></script>
    <style>body { margin: 0; font-family: system-ui, sans-serif; }</style>
  </head>
  <body>
    <div id="root"></div>
    <script type="text/babel" data-presets="typescript,react">
      const { useState, useEffect, useMemo, useRef, useCallback } = React;
      ${cleanedCode}
      try {
        const Target = typeof ${componentName} !== 'undefined' ? ${componentName} : null;
        if (Target) {
          ReactDOM.createRoot(document.getElementById('root')).render(<Target />);
        } else {
          console.info('Component evaluated. Export a default React component to mount it automatically.');
        }
      } catch (err) {
        console.error(err.message || String(err));
      }
    </script>
  </body>
</html>`;
  }

  return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="UTF-8" />
    ${consoleBridgeScript}
    <style>
      body { font-family: ui-monospace, SFMono-Regular, monospace; background: #0d1117; color: #e2e8f0; padding: 16px; margin: 0; }
      pre { white-space: pre-wrap; word-break: break-word; font-size: 12px; }
    </style>
  </head>
  <body>
    <div id="app"></div>
    <pre id="output">Running ${filePath || 'script'}...</pre>
    <script>
      try {
        ${trimmed}
      } catch (err) {
        console.error(err.message || String(err));
      }
    </script>
  </body>
</html>`;
}

export default function CodeLivePreview({
  embedded = false,
  filePath: propFilePath,
  code: propCode,
  openFiles = [],
  repo: propRepo,
  branch: propBranch,
  onCloseEmbedded,
}: CodeLivePreviewProps) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const theme = useAccentTheme();
  const { themeMode, theme: colorMode } = useTheme();
  const isAquaLight = themeMode === 'aqua-light';
  const isAquaDark = themeMode === 'aqua-dark';
  const isAquaTheme = isAquaLight || isAquaDark;
  const isDark = colorMode === 'dark' || isAquaDark;

  const [previewMode, setPreviewMode] = useState<'sandbox' | 'url'>('sandbox');
  const [customUrl, setCustomUrl] = useState('http://localhost:5174');
  const [activeUrl, setActiveUrl] = useState('http://localhost:5174');

  const [viewport, setViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [showConsole, setShowConsole] = useState(true);
  const [showRunnerConfig, setShowRunnerConfig] = useState(false);
  const [logs, setLogs] = useState<ConsoleEntry[]>([]);
  const [copiedLogs, setCopiedLogs] = useState(false);
  const [statusAnnouncement, setStatusAnnouncement] = useState('');

  const [runnerUrl, setRunnerUrl] = useState<string>(() =>
    typeof window !== 'undefined'
      ? localStorage.getItem(EXEC_ENDPOINT_STORAGE_KEY) || ''
      : ''
  );
  const [runnerApiKey, setRunnerApiKey] = useState<string>(() =>
    typeof window !== 'undefined'
      ? localStorage.getItem(EXEC_KEY_STORAGE_KEY) || ''
      : ''
  );
  const [stdinInput, setStdinInput] = useState('');
  const [isRunningNative, setIsRunningNative] = useState(false);

  const [syncedPayload, setSyncedPayload] = useState<LivePreviewPayload>(() => {
    const queryFile = searchParams.get('file') || '';
    const queryCode = searchParams.get('code') || '';
    if (queryCode) {
      return {
        filePath: queryFile || 'snippet.html',
        code: queryCode,
        updatedAt: Date.now(),
      };
    }

    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem(LIVE_PREVIEW_STORAGE_KEY);
        if (raw) return JSON.parse(raw) as LivePreviewPayload;
      } catch {
        // Ignore storage errors
      }
    }

    return {
      filePath: 'index.html',
      code: DEFAULT_SAMPLE_HTML,
      updatedAt: Date.now(),
    };
  });

  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const effectiveFilePath = embedded ? (propFilePath || 'index.html') : syncedPayload.filePath;
  const effectiveCode = embedded ? (propCode ?? '') : syncedPayload.code;
  const effectiveRepo = embedded ? propRepo : syncedPayload.repo;
  const effectiveBranch = embedded ? propBranch : syncedPayload.branch;

  const nativeLang = useMemo(
    () => detectNativeLanguage(effectiveFilePath),
    [effectiveFilePath]
  );

  const appendLog = useCallback((level: ConsoleEntry['level'], message: string) => {
    setLogs((prev) => [
      ...prev.slice(-99),
      {
        id: crypto.randomUUID(),
        level,
        message,
        timestamp: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
      },
    ]);
  }, []);

  const handleRunNativeCode = useCallback(async () => {
    if (!nativeLang) return;
    const validEndpoint = isSafeHttpUrl(runnerUrl);
    if (!validEndpoint) {
      setShowRunnerConfig(true);
      setShowConsole(true);
      appendLog(
        'warn',
        `Enter a valid http(s) Piston-compatible execution endpoint above to run ${nativeLang.label} code.`
      );
      setStatusAnnouncement(`Configure a runner endpoint to execute ${nativeLang.label} code.`);
      return;
    }

    setIsRunningNative(true);
    setShowConsole(true);
    setStatusAnnouncement(`Executing ${nativeLang.label} code...`);

    try {
      const cleanBase = validEndpoint.replace(/\/+$/, '');
      const executeUrl = cleanBase.endsWith('/execute') ? cleanBase : `${cleanBase}/execute`;

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (runnerApiKey.trim()) {
        headers['Authorization'] = runnerApiKey.trim();
      }

      const response = await fetch(executeUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          language: nativeLang.lang,
          version: '*',
          files: [{ name: nativeLang.filename, content: effectiveCode }],
          stdin: stdinInput,
        }),
      });

      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(result.message || `Execution failed (${response.status}).`);
      }

      if (result.compile?.stderr) {
        appendLog('error', `[Compile Error]\n${result.compile.stderr}`);
      }
      if (result.run?.stdout) {
        appendLog('log', result.run.stdout.trimEnd());
      }
      if (result.run?.stderr) {
        appendLog('error', result.run.stderr.trimEnd());
      }
      if (!result.run?.stdout && !result.run?.stderr && !result.compile?.stderr) {
        appendLog('info', `${nativeLang.label} finished with exit code ${result.run?.code ?? 0} (no output).`);
      }
      setStatusAnnouncement(`${nativeLang.label} execution finished.`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Execution request failed.';
      appendLog('error', msg);
      setStatusAnnouncement(`Execution error: ${msg}`);
    } finally {
      setIsRunningNative(false);
    }
  }, [appendLog, effectiveCode, nativeLang, runnerApiKey, runnerUrl, stdinInput]);

  useEffect(() => {
    if (embedded || typeof window === 'undefined') return;

    let channel: BroadcastChannel | null = null;
    if ('BroadcastChannel' in window) {
      channel = new BroadcastChannel(LIVE_PREVIEW_CHANNEL);
      channel.onmessage = (event: MessageEvent<LivePreviewPayload>) => {
        if (event.data && typeof event.data.code === 'string') {
          setSyncedPayload(event.data);
          setLogs([]);
        }
      };
    }

    const onStorage = (event: StorageEvent) => {
      if (event.key === LIVE_PREVIEW_STORAGE_KEY && event.newValue) {
        try {
          const parsed = JSON.parse(event.newValue) as LivePreviewPayload;
          if (parsed && typeof parsed.code === 'string') {
            setSyncedPayload(parsed);
            setLogs([]);
          }
        } catch {
          // Ignore malformed JSON
        }
      }
    };

    window.addEventListener('storage', onStorage);
    return () => {
      channel?.close();
      window.removeEventListener('storage', onStorage);
    };
  }, [embedded]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== 'null' && event.origin !== window.location.origin) return;
      const data = event.data as { source?: string; level?: ConsoleEntry['level']; message?: string } | null;
      if (data?.source !== 'pf-live-preview' || typeof data.message !== 'string' || !data.message) return;

      appendLog(data.level || 'log', data.message);
      if (data.level === 'error') {
        setStatusAnnouncement(`Preview error: ${data.message}`);
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [appendLog]);

  const srcDoc = useMemo(
    () => buildSandboxedSrcDoc(effectiveFilePath, effectiveCode, openFiles),
    [effectiveCode, effectiveFilePath, openFiles]
  );

  const handleOpenInNewWindow = useCallback(() => {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(
        LIVE_PREVIEW_STORAGE_KEY,
        JSON.stringify({
          filePath: effectiveFilePath,
          code: effectiveCode,
          repo: effectiveRepo,
          branch: effectiveBranch,
          updatedAt: Date.now(),
        } satisfies LivePreviewPayload)
      );
    } catch {
      // Ignore storage errors
    }
    window.open('/code/preview', 'projectflow_live_preview', 'noopener,noreferrer');
  }, [effectiveBranch, effectiveCode, effectiveFilePath, effectiveRepo]);

  const handleDownloadHtml = () => {
    const blob = new Blob([srcDoc], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${(effectiveFilePath.split('/').pop() || 'preview').replace(/\.[^.]+$/, '')}.html`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success('Exported standalone HTML preview');
  };

  const handleCopyLogs = () => {
    const text = logs.map((entry) => `[${entry.timestamp}] ${entry.message}`).join('\n');
    void navigator.clipboard.writeText(text);
    setCopiedLogs(true);
    setTimeout(() => setCopiedLogs(false), 1800);
  };

  const glassHeaderStyle: CSSProperties | undefined = isAquaTheme
    ? {
        backgroundColor: isAquaDark ? 'rgba(15, 23, 42, 0.55)' : 'rgba(255, 255, 255, 0.42)',
        backdropFilter: 'blur(20px) saturate(165%)',
        WebkitBackdropFilter: 'blur(20px) saturate(165%)',
        borderColor: isAquaDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(255, 255, 255, 0.58)',
      }
    : undefined;

  const viewportWidthClass =
    viewport === 'mobile'
      ? 'w-[375px] max-w-full'
      : viewport === 'tablet'
        ? 'w-[768px] max-w-full'
        : 'w-full';

  const safeActiveUrl = isSafeHttpUrl(activeUrl);

  return (
    <div
      className={`flex flex-col ${
        embedded ? 'h-full min-h-0' : 'h-[calc(100vh-4rem)] max-h-[calc(100vh-4rem)]'
      } ${
        isAquaTheme
          ? 'bg-transparent text-gray-900 dark:text-gray-100'
          : isDark
            ? 'bg-[#0d1117] text-gray-200'
            : 'bg-gray-50 text-gray-800'
      }`}
    >
      <div aria-live="polite" className="sr-only">
        {statusAnnouncement}
      </div>

      {/* Preview Toolbar */}
      <div
        style={glassHeaderStyle}
        className={`flex items-center justify-between gap-2 border-b px-3 py-2 shrink-0 overflow-x-auto custom-scrollbar ${
          isAquaTheme
            ? ''
            : isDark
              ? 'border-gray-800 bg-[#161b22]'
              : 'border-gray-200 bg-white'
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0 shrink-0">
          {!embedded && (
            <button
              type="button"
              onClick={() => navigate('/code')}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-semibold transition ${
                isDark
                  ? 'border-gray-700 bg-[#0d1117] text-gray-300 hover:text-white'
                  : 'border-gray-200 bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              <ArrowLeft size={12} />
              <span>Studio</span>
            </button>
          )}

          <div className="flex items-center gap-1.5 min-w-0">
            <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" title="Live sync active" />
            <Eye size={13} className={`${theme.textAccent} shrink-0`} />
            <span className="truncate max-w-[110px] font-mono text-xs font-bold">
              {effectiveFilePath.split('/').pop() || 'Live Preview'}
            </span>
            {nativeLang && (
              <span className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold ${theme.bgSubtle} ${theme.textAccent}`}>
                {nativeLang.label}
              </span>
            )}
          </div>

          {/* Sandbox vs URL Segmented Pill */}
          <div
            className={`flex items-center rounded-lg border p-0.5 text-[11px] shrink-0 ${
              isDark
                ? 'border-gray-700/80 bg-black/25'
                : 'border-gray-200 bg-gray-100/90'
            }`}
          >
            <button
              type="button"
              onClick={() => setPreviewMode('sandbox')}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-semibold transition ${
                previewMode === 'sandbox'
                  ? `${theme.btnPrimary} text-white shadow-xs`
                  : isDark
                    ? 'text-gray-400 hover:text-white'
                    : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              <Code2 size={11} />
              <span>Sandbox</span>
            </button>
            <button
              type="button"
              onClick={() => setPreviewMode('url')}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-semibold transition ${
                previewMode === 'url'
                  ? `${theme.btnPrimary} text-white shadow-xs`
                  : isDark
                    ? 'text-gray-400 hover:text-white'
                    : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              <Globe size={11} />
              <span>URL</span>
            </button>
          </div>
        </div>

        {/* Viewport & Actions */}
        <div className="flex items-center gap-1 shrink-0">
          {nativeLang && (
            <>
              <button
                type="button"
                onClick={() => void handleRunNativeCode()}
                disabled={isRunningNative}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-2 py-1 text-xs font-bold text-white shadow-xs transition disabled:opacity-50"
              >
                {isRunningNative ? <RefreshCw size={12} className="animate-spin" /> : <Play size={12} />}
                <span>Run</span>
              </button>
              <button
                type="button"
                onClick={() => setShowRunnerConfig((s) => !s)}
                aria-expanded={showRunnerConfig}
                aria-label="Configure code runner & stdin"
                title="Runner Endpoint & Stdin"
                className={`rounded-lg border p-1.5 transition ${
                  showRunnerConfig
                    ? `${theme.bgSubtle} ${theme.textAccent} border-current/30`
                    : isDark
                      ? 'border-gray-700/80 bg-black/20 text-gray-300 hover:text-white'
                      : 'border-gray-200 bg-gray-100 text-gray-600 hover:text-gray-900'
                }`}
              >
                <Settings2 size={13} />
              </button>
            </>
          )}

          {!nativeLang && (
            <div
              role="radiogroup"
              aria-label="Preview viewport size"
              className={`hidden sm:flex items-center rounded-lg border p-0.5 ${
                isDark
                  ? 'border-gray-700/80 bg-black/25'
                  : 'border-gray-200 bg-gray-100/90'
              }`}
            >
              <button
                type="button"
                role="radio"
                aria-checked={viewport === 'desktop'}
                onClick={() => setViewport('desktop')}
                aria-label="Desktop viewport"
                title="Desktop viewport"
                className={`rounded p-1 transition ${
                  viewport === 'desktop'
                    ? isDark
                      ? 'bg-gray-700 text-white'
                      : 'bg-white text-gray-900 shadow-xs'
                    : 'text-gray-400 hover:text-gray-700 dark:hover:text-white'
                }`}
              >
                <Monitor size={12} />
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={viewport === 'tablet'}
                onClick={() => setViewport('tablet')}
                aria-label="Tablet viewport"
                title="Tablet viewport (768px)"
                className={`rounded p-1 transition ${
                  viewport === 'tablet'
                    ? isDark
                      ? 'bg-gray-700 text-white'
                      : 'bg-white text-gray-900 shadow-xs'
                    : 'text-gray-400 hover:text-gray-700 dark:hover:text-white'
                }`}
              >
                <Tablet size={12} />
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={viewport === 'mobile'}
                onClick={() => setViewport('mobile')}
                aria-label="Mobile viewport"
                title="Mobile viewport (375px)"
                className={`rounded p-1 transition ${
                  viewport === 'mobile'
                    ? isDark
                      ? 'bg-gray-700 text-white'
                      : 'bg-white text-gray-900 shadow-xs'
                    : 'text-gray-400 hover:text-gray-700 dark:hover:text-white'
                }`}
              >
                <Smartphone size={12} />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              setLogs([]);
              setRefreshNonce((n) => n + 1);
              setStatusAnnouncement('Preview refreshed.');
            }}
            aria-label="Re-run preview"
            title="Re-run preview"
            className={`rounded-lg border p-1.5 transition ${
              isDark
                ? 'border-gray-700/80 bg-black/20 text-gray-300 hover:text-white'
                : 'border-gray-200 bg-gray-100 text-gray-600 hover:text-gray-900'
            }`}
          >
            <RefreshCw size={12} />
          </button>

          {!nativeLang && (
            <button
              type="button"
              onClick={handleDownloadHtml}
              aria-label="Download standalone HTML"
              title="Download standalone HTML"
              className={`rounded-lg border p-1.5 transition ${
                isDark
                  ? 'border-gray-700/80 bg-black/20 text-gray-300 hover:text-white'
                  : 'border-gray-200 bg-gray-100 text-gray-600 hover:text-gray-900'
              }`}
            >
              <Download size={12} />
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowConsole((prev) => !prev)}
            aria-expanded={showConsole}
            aria-label="Toggle console output"
            title="Toggle console output"
            className={`inline-flex items-center gap-1 rounded-lg border px-1.5 py-1 text-[11px] font-semibold transition ${
              showConsole
                ? `${theme.bgSubtle} ${theme.textAccent} border-current/25`
                : isDark
                  ? 'border-gray-700/80 bg-black/20 text-gray-400 hover:text-white'
                  : 'border-gray-200 bg-gray-100 text-gray-600 hover:text-gray-900'
            }`}
          >
            <Terminal size={12} />
            <span>{logs.length}</span>
          </button>

          {embedded && (
            <button
              type="button"
              onClick={handleOpenInNewWindow}
              aria-label="Pop out Live Preview into a separate window"
              title="Pop out into separate window"
              className={`rounded-lg border p-1.5 transition ${
                isDark
                  ? 'border-gray-700/80 bg-black/20 text-gray-300 hover:text-white'
                  : 'border-gray-200 bg-gray-100 text-gray-600 hover:text-gray-900'
              }`}
            >
              <ExternalLink size={12} />
            </button>
          )}

          {embedded && onCloseEmbedded && (
            <button
              type="button"
              onClick={onCloseEmbedded}
              aria-label="Close split preview"
              title="Close split preview"
              className={`rounded-lg border p-1.5 transition ${
                isDark
                  ? 'border-gray-700/80 bg-black/20 text-gray-400 hover:text-white'
                  : 'border-gray-200 bg-gray-100 text-gray-500 hover:text-gray-900'
              }`}
            >
              <X size={12} />
            </button>
          )}
        </div>
      </div>

      {/* URL Address Bar when in URL mode */}
      {previewMode === 'url' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const checked = isSafeHttpUrl(customUrl);
            if (!checked) {
              toast.error('Enter a valid http:// or https:// URL');
              return;
            }
            setActiveUrl(checked);
            setRefreshNonce((n) => n + 1);
          }}
          className={`flex items-center gap-2 border-b px-3 py-2 text-xs shrink-0 ${
            isDark ? 'border-gray-800 bg-[#11161e]' : 'border-gray-200 bg-gray-50'
          }`}
        >
          <input
            type="url"
            value={customUrl}
            onChange={(e) => setCustomUrl(e.target.value)}
            placeholder="http://localhost:5174"
            className={`flex-1 rounded-lg border px-2.5 py-1 font-mono text-xs outline-none ${
              isDark
                ? 'border-gray-700 bg-[#0d1117] text-white focus:border-indigo-500'
                : 'border-gray-200 bg-white text-gray-900 focus:border-indigo-500'
            }`}
          />
          <button
            type="submit"
            className={`inline-flex items-center gap-1 rounded-lg px-3 py-1 font-bold text-white ${theme.btnPrimary}`}
          >
            <Play size={11} />
            <span>Load</span>
          </button>
          {safeActiveUrl && (
            <a
              href={safeActiveUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 ${
                isDark
                  ? 'border-gray-700 text-gray-300 hover:text-white'
                  : 'border-gray-200 text-gray-600 hover:text-gray-900'
              }`}
              title="Open URL externally if blocked by X-Frame-Options"
            >
              <ExternalLink size={12} />
            </a>
          )}
        </form>
      )}

      {/* Collapsible Runner Settings & Stdin Drawer */}
      {previewMode === 'sandbox' && nativeLang && showRunnerConfig && (
        <div
          className={`space-y-2 border-b px-3 py-2.5 text-[11px] shrink-0 animate-in fade-in duration-150 ${
            isDark ? 'border-gray-800 bg-[#11161e]' : 'border-gray-200 bg-gray-50'
          }`}
        >
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="url"
              aria-label="Code execution API base URL"
              value={runnerUrl}
              onChange={(e) => {
                setRunnerUrl(e.target.value);
                localStorage.setItem(EXEC_ENDPOINT_STORAGE_KEY, e.target.value);
              }}
              placeholder="Piston Runner URL (https://...)"
              className={`min-w-[180px] flex-1 rounded-lg border px-2.5 py-1.5 font-mono text-[11px] outline-none ${
                isDark
                  ? 'border-gray-700 bg-[#0d1117] text-white focus:border-indigo-500'
                  : 'border-gray-200 bg-white text-gray-900 focus:border-indigo-500'
              }`}
            />
            <input
              type="password"
              aria-label="Code execution API key (optional)"
              value={runnerApiKey}
              onChange={(e) => {
                setRunnerApiKey(e.target.value);
                localStorage.setItem(EXEC_KEY_STORAGE_KEY, e.target.value);
              }}
              placeholder="API key (optional)"
              className={`w-36 rounded-lg border px-2.5 py-1.5 font-mono text-[11px] outline-none ${
                isDark
                  ? 'border-gray-700 bg-[#0d1117] text-white focus:border-indigo-500'
                  : 'border-gray-200 bg-white text-gray-900 focus:border-indigo-500'
              }`}
            />
          </div>
          <input
            type="text"
            aria-label="Standard input (stdin)"
            value={stdinInput}
            onChange={(e) => setStdinInput(e.target.value)}
            placeholder="Program stdin input (optional)..."
            className={`w-full rounded-lg border px-2.5 py-1.5 font-mono text-[11px] outline-none ${
              isDark
                ? 'border-gray-700 bg-[#0d1117] text-white focus:border-indigo-500'
                : 'border-gray-200 bg-white text-gray-900 focus:border-indigo-500'
            }`}
          />
        </div>
      )}

      {/* Sandboxed Viewport Canvas */}
      <div
        className={`flex-1 min-h-0 overflow-auto p-3 flex justify-center ${
          isAquaTheme
            ? 'bg-transparent'
            : isDark
              ? 'bg-[#090d13]'
              : 'bg-slate-100/80'
        }`}
      >
        <div
          style={
            isAquaTheme
              ? {
                  backgroundColor: isAquaDark ? 'rgba(15, 23, 42, 0.35)' : 'rgba(255, 255, 255, 0.35)',
                  backdropFilter: 'blur(16px) saturate(160%)',
                  WebkitBackdropFilter: 'blur(16px) saturate(160%)',
                  borderColor: isAquaDark ? 'rgba(255, 255, 255, 0.16)' : 'rgba(255, 255, 255, 0.72)',
                }
              : undefined
          }
          className={`${viewportWidthClass} h-full flex flex-col overflow-hidden rounded-xl border shadow-xl transition-all duration-200 ${
            isAquaTheme ? '' : isDark ? 'border-gray-800 bg-white' : 'border-gray-200/90 bg-white'
          }`}
        >
          {viewport !== 'desktop' && !nativeLang && (
            <div className="flex items-center justify-between border-b border-white/40 bg-white/40 backdrop-blur-md px-3 py-1 text-[10px] font-mono text-gray-700 shrink-0">
              <span className="uppercase">{viewport}</span>
              <span>{viewport === 'mobile' ? '375px' : '768px'}</span>
            </div>
          )}

          {previewMode === 'sandbox' ? (
            <iframe
              key={`sandbox-${refreshNonce}`}
              ref={iframeRef}
              title="ProjectFlow Code Live Preview"
              sandbox="allow-scripts"
              srcDoc={srcDoc}
              className={`flex-1 w-full border-0 ${isAquaLight ? 'bg-white/80' : 'bg-white'}`}
            />
          ) : safeActiveUrl ? (
            <iframe
              key={`url-${safeActiveUrl}-${refreshNonce}`}
              ref={iframeRef}
              title="ProjectFlow External URL Preview"
              sandbox="allow-scripts allow-forms allow-same-origin"
              src={safeActiveUrl}
              className={`flex-1 w-full border-0 ${isAquaLight ? 'bg-white/80' : 'bg-white'}`}
            />
          ) : (
            <div className="flex flex-1 items-center justify-center p-6 text-center text-xs text-gray-500">
              Enter a valid http:// or https:// URL above to load an external preview.
            </div>
          )}
        </div>
      </div>

      {/* Captured Console Drawer */}
      {showConsole && (
        <div
          style={glassHeaderStyle}
          className={`h-36 shrink-0 border-t flex flex-col ${
            isAquaTheme
              ? ''
              : isDark
                ? 'border-gray-800 bg-[#0d1117]'
                : 'border-gray-200 bg-white'
          }`}
        >
          <div
            className={`flex items-center justify-between border-b px-3 py-1 text-[11px] ${
              isAquaTheme
                ? 'border-white/25 text-gray-700 dark:border-white/10 dark:text-gray-300'
                : isDark
                  ? 'border-gray-800/80 text-gray-400'
                  : 'border-gray-100 text-gray-500'
            }`}
          >
            <span className="font-mono font-semibold">Preview Console</span>
            <div className="flex items-center gap-2.5">
              {logs.length > 0 && (
                <button
                  type="button"
                  onClick={handleCopyLogs}
                  className="inline-flex items-center gap-1 hover:opacity-80"
                  title="Copy console logs"
                >
                  {copiedLogs ? <Check size={11} className="text-emerald-500" /> : <Copy size={11} />}
                  <span>{copiedLogs ? 'Copied' : 'Copy'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setLogs([])}
                className="inline-flex items-center gap-1 hover:opacity-80"
              >
                <Trash2 size={11} />
                <span>Clear</span>
              </button>
            </div>
          </div>
          <div className="flex-1 overflow-y-auto p-2 font-mono text-[11px] space-y-1 custom-scrollbar">
            {logs.length === 0 ? (
              <p className="text-gray-500 dark:text-gray-400">
                Console output and program stdout/stderr will appear here.
              </p>
            ) : (
              logs.map((entry) => (
                <div
                  key={entry.id}
                  className={`flex items-start gap-2 rounded-md px-2 py-1 ${
                    entry.level === 'error'
                      ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                      : entry.level === 'warn'
                        ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                        : isDark
                          ? 'text-gray-300'
                          : 'text-gray-800'
                  }`}
                >
                  <span className="text-[10px] opacity-50 shrink-0">{entry.timestamp}</span>
                  <span className="whitespace-pre-wrap break-all">{entry.message}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}