import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  FileText,
  Filter,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../../lib/supabaseClient';
import { useAuth } from '../../../context/AuthContext';
import { useAccentTheme } from '../../../lib/useAccentTheme';

interface AuditLogEntry {
  id: string;
  actionText: string;
  category: string;
  createdAt: string;
  metaText: string | null;
}

const PAGE_SIZE = 10;

const CATEGORY_FILTERS = [
  { id: 'all', label: 'All Activity' },
  { id: 'security', label: 'Security' },
  { id: 'workspace', label: 'Workspace' },
  { id: 'tasks', label: 'Tasks' },
  { id: 'account', label: 'Account' },
] as const;

const DATE_RANGE_FILTERS = [
  { id: 'all', label: 'All Time' },
  { id: '24h', label: 'Last 24 Hours' },
  { id: '7d', label: 'Last 7 Days' },
  { id: '30d', label: 'Last 30 Days' },
] as const;

const EVENT_TYPE_FILTERS = [
  { id: 'all', label: 'All Event Types' },
  { id: 'auth_2fa', label: '2FA & TOTP' },
  { id: 'credentials', label: 'Passwords & Passcodes' },
  { id: 'sessions', label: 'Sessions & Devices' },
] as const;

function formatRelativeTime(isoString: string): string {
  const timestamp = new Date(isoString).getTime();
  if (Number.isNaN(timestamp)) return 'Recently';

  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'Just now';

  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;

  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return `${diffDays}d ago`;

  return new Date(isoString).toLocaleDateString();
}

function getDateCutoffIso(rangeId: string): string | null {
  const now = Date.now();
  if (rangeId === '24h') return new Date(now - 24 * 60 * 60 * 1000).toISOString();
  if (rangeId === '7d') return new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString();
  if (rangeId === '30d') return new Date(now - 30 * 24 * 60 * 60 * 1000).toISOString();
  return null;
}

function normalizeAuditRow(row: Record<string, unknown>, index: number): AuditLogEntry {
  const id =
    typeof row.id === 'string' || typeof row.id === 'number'
      ? String(row.id)
      : `audit-${index}`;

  const actionText =
    (typeof row.action === 'string' && row.action) ||
    (typeof row.title === 'string' && row.title) ||
    (typeof row.message === 'string' && row.message) ||
    (typeof row.description === 'string' && row.description) ||
    'Workspace activity recorded';

  const category =
    (typeof row.category === 'string' && row.category) ||
    (typeof row.type === 'string' && row.type) ||
    'general';

  const createdAt =
    (typeof row.created_at === 'string' && row.created_at) ||
    (typeof row.timestamp === 'string' && row.timestamp) ||
    new Date().toISOString();

  let metaText: string | null = null;
  const rawMeta = row.metadata ?? row.details ?? row.meta;
  if (rawMeta && typeof rawMeta === 'object' && !Array.isArray(rawMeta)) {
    const entries = Object.entries(rawMeta as Record<string, unknown>)
      .filter(([, v]) => v !== undefined && v !== null && v !== '')
      .map(([k, v]) => `${k}: ${String(v)}`);
    if (entries.length > 0) {
      metaText = entries.join(' • ');
    }
  } else if (typeof rawMeta === 'string' && rawMeta.trim()) {
    metaText = rawMeta.trim();
  }

  return { id, actionText, category, createdAt, metaText };
}

function buildPageNumbers(currentPage: number, totalPages: number): (number | 'ellipsis')[] {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, idx) => idx + 1);
  }

  const pages: (number | 'ellipsis')[] = [1];
  const left = Math.max(2, currentPage - 1);
  const right = Math.min(totalPages - 1, currentPage + 1);

  if (left > 2) pages.push('ellipsis');
  for (let p = left; p <= right; p += 1) {
    pages.push(p);
  }
  if (right < totalPages - 1) pages.push('ellipsis');
  pages.push(totalPages);

  return pages;
}

export default function AuditTrailSettings() {
  const theme = useAccentTheme();
  const { user } = useAuth();

  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);

  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedDateRange, setSelectedDateRange] = useState<string>('all');
  const [selectedEventType, setSelectedEventType] = useState<string>('all');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Debounce keyword input and reset to page 1 when filters change
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
      setCurrentPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  const fetchAuditPage = useCallback(
    async (pageToLoad: number, isManual = false) => {
      if (!user?.id) {
        setLogs([]);
        setTotalCount(0);
        setLoading(false);
        return;
      }

      if (isManual) setRefreshing(true);
      else setLoading(true);
      setErrorMsg(null);

      try {
        const from = (pageToLoad - 1) * PAGE_SIZE;
        const to = from + PAGE_SIZE - 1;

        let queryBuilder = (supabase as any)
          .from('audit_logs')
          .select('*', { count: 'exact' })
          .eq('user_id', user.id)
          .order('created_at', { ascending: false });

        if (selectedCategory !== 'all') {
          queryBuilder = queryBuilder.eq('category', selectedCategory);
        }

        const cutoffIso = getDateCutoffIso(selectedDateRange);
        if (cutoffIso) {
          queryBuilder = queryBuilder.gte('created_at', cutoffIso);
        }

        if (selectedEventType === 'auth_2fa') {
          queryBuilder = queryBuilder.or(
            'action.ilike.%2FA%,action.ilike.%TOTP%,action.ilike.%authenticator%,action.ilike.%backup%,action.ilike.%verified%'
          );
        } else if (selectedEventType === 'credentials') {
          queryBuilder = queryBuilder.or(
            'action.ilike.%password%,action.ilike.%passcode%'
          );
        } else if (selectedEventType === 'sessions') {
          queryBuilder = queryBuilder.or(
            'action.ilike.%session%,action.ilike.%device%,action.ilike.%browser%,action.ilike.%sign%'
          );
        }

        if (debouncedQuery) {
          const safeTerm = debouncedQuery.replace(/[%_,]/g, '');
          if (safeTerm) {
            queryBuilder = queryBuilder.ilike('action', `%${safeTerm}%`);
          }
        }

        const { data, count, error } = await queryBuilder.range(from, to);

        if (error) {
          throw new Error(error.message || 'Could not load audit trail logs.');
        }

        const rows = Array.isArray(data) ? (data as Record<string, unknown>[]) : [];
        setLogs(rows.map(normalizeAuditRow));
        setTotalCount(typeof count === 'number' ? count : rows.length);
      } catch (err: unknown) {
        setErrorMsg(
          err instanceof Error ? err.message : 'Unable to load audit trail records.'
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [debouncedQuery, selectedCategory, selectedDateRange, selectedEventType, user?.id]
  );

  useEffect(() => {
    void fetchAuditPage(currentPage, false);
  }, [currentPage, fetchAuditPage]);

  const handleCategoryChange = (categoryId: string) => {
    setSelectedCategory(categoryId);
    setCurrentPage(1);
  };

  const handleDateRangeChange = (rangeId: string) => {
    setSelectedDateRange(rangeId);
    setCurrentPage(1);
  };

  const handleEventTypeChange = (typeId: string) => {
    setSelectedEventType(typeId);
    setCurrentPage(1);
  };

  const handleResetFilters = () => {
    setSelectedCategory('all');
    setSelectedDateRange('all');
    setSelectedEventType('all');
    setSearchInput('');
    setDebouncedQuery('');
    setCurrentPage(1);
  };

  const handlePageSelect = (targetPage: number) => {
    const clamped = Math.min(Math.max(1, targetPage), totalPages);
    if (clamped === currentPage) return;
    setCurrentPage(clamped);
  };

  const handleExportCurrentCsv = () => {
    if (logs.length === 0) {
      toast.info('No logs on this page to export.');
      return;
    }

    const escapeCsv = (val: string) => `"${val.replace(/"/g, '""')}"`;
    const header = ['Timestamp', 'Category', 'Action', 'Details'].join(',');
    const rows = logs.map((item) =>
      [
        escapeCsv(item.createdAt),
        escapeCsv(item.category),
        escapeCsv(item.actionText),
        escapeCsv(item.metaText || ''),
      ].join(',')
    );

    const blob = new Blob([[header, ...rows].join('\n')], {
      type: 'text/csv;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `projectflow-audit-page-${currentPage}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported page ${currentPage} (${logs.length} logs) to CSV.`);
  };

  const hasActiveFilters =
    selectedCategory !== 'all' ||
    selectedDateRange !== 'all' ||
    selectedEventType !== 'all' ||
    Boolean(debouncedQuery);

  const pageNumbers = useMemo(
    () => buildPageNumbers(currentPage, totalPages),
    [currentPage, totalPages]
  );

  const rangeStart = totalCount === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(currentPage * PAGE_SIZE, totalCount);

  return (
    <div className="max-w-4xl space-y-6 animate-in fade-in duration-200">
      <section className="space-y-6 rounded-3xl border border-gray-200/90 bg-white p-6 shadow-sm dark:border-gray-800 dark:bg-[#161b22] dark:shadow-xl md:p-8">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-100 pb-5 dark:border-gray-800/80">
          <div className="flex items-start gap-3.5">
            <div
              className={`mt-0.5 rounded-2xl border p-2.5 ${theme.bgSubtle} ${theme.textAccent} ${theme.borderAccent}/30`}
            >
              <FileText size={20} />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold tracking-tight text-gray-900 dark:text-white">
                  Audit Trail
                </h2>
                <span className="rounded-full border border-gray-200 bg-gray-100 px-2.5 py-0.5 font-mono text-[10px] font-bold text-gray-600 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300">
                  {totalCount} record{totalCount === 1 ? '' : 's'}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                Complete chronological history of workspace actions, authentication events, and security updates.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={logs.length === 0 || loading}
              onClick={handleExportCurrentCsv}
              className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-semibold text-gray-700 transition hover:bg-gray-100 disabled:opacity-50 dark:border-gray-700 dark:bg-[#0d1117] dark:text-gray-200 dark:hover:bg-gray-800"
            >
              <Download size={13} />
              <span>Export CSV</span>
            </button>

            <button
              type="button"
              disabled={refreshing || loading}
              onClick={() => void fetchAuditPage(currentPage, true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-semibold text-gray-700 transition hover:bg-gray-100 disabled:opacity-50 dark:border-gray-700 dark:bg-[#0d1117] dark:text-gray-200 dark:hover:bg-gray-800"
            >
              <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Category Pills */}
        <div className="flex flex-wrap items-center gap-2">
          {CATEGORY_FILTERS.map((cat) => {
            const active = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => handleCategoryChange(cat.id)}
                className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition-all ${
                  active
                    ? `${theme.btnPrimary} text-white shadow-xs`
                    : 'border border-gray-200 bg-gray-50/80 text-gray-600 hover:bg-gray-100 dark:border-gray-800 dark:bg-[#0d1117] dark:text-gray-400 dark:hover:text-white'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        {/* Search + Date + Event Type Filters */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
          <div className="relative sm:col-span-6">
            <Search
              size={14}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400"
            />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search action or event text..."
              className={`w-full rounded-xl border border-gray-200 bg-gray-50/80 py-2.5 pl-9 pr-4 text-xs text-gray-900 placeholder:text-gray-400 outline-none transition-colors focus:bg-white focus-visible:ring-2 dark:border-gray-800 dark:bg-[#0d1117] dark:text-white dark:placeholder:text-gray-500 ${theme.ringAccent}`}
            />
          </div>

          <div className="relative sm:col-span-3">
            <Calendar
              size={13}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
            />
            <select
              aria-label="Filter by date range"
              value={selectedDateRange}
              onChange={(e) => handleDateRangeChange(e.target.value)}
              className={`w-full appearance-none rounded-xl border border-gray-200 bg-gray-50/80 py-2.5 pl-8 pr-3 text-xs font-medium text-gray-800 outline-none transition-colors focus:bg-white focus-visible:ring-2 dark:border-gray-800 dark:bg-[#0d1117] dark:text-gray-200 ${theme.ringAccent}`}
            >
              {DATE_RANGE_FILTERS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="relative sm:col-span-3">
            <Filter
              size={13}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
            />
            <select
              aria-label="Filter by event type"
              value={selectedEventType}
              onChange={(e) => handleEventTypeChange(e.target.value)}
              className={`w-full appearance-none rounded-xl border border-gray-200 bg-gray-50/80 py-2.5 pl-8 pr-3 text-xs font-medium text-gray-800 outline-none transition-colors focus:bg-white focus-visible:ring-2 dark:border-gray-800 dark:bg-[#0d1117] dark:text-gray-200 ${theme.ringAccent}`}
            >
              {EVENT_TYPE_FILTERS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {hasActiveFilters && (
          <div className="flex items-center justify-between rounded-xl border border-gray-200/80 bg-gray-50/70 px-3.5 py-2 text-xs dark:border-gray-800 dark:bg-[#0d1117]">
            <span className="text-gray-500 dark:text-gray-400">
              Showing filtered results ({totalCount} matching)
            </span>
            <button
              type="button"
              onClick={handleResetFilters}
              className={`inline-flex items-center gap-1 font-semibold ${theme.textAccent} hover:underline`}
            >
              <X size={13} />
              <span>Clear Filters</span>
            </button>
          </div>
        )}

        {/* Log Rows (Fixed 10 per page) */}
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-14 text-xs text-gray-400">
            <Loader2 size={18} className={`animate-spin ${theme.textAccent}`} />
            <span>Loading audit records...</span>
          </div>
        ) : errorMsg ? (
          <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-800 dark:text-amber-200">
            {errorMsg}
          </div>
        ) : logs.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-gray-200 bg-gray-50/60 py-12 text-center text-xs text-gray-500 dark:border-gray-800 dark:bg-[#0d1117]/60 dark:text-gray-400">
            {hasActiveFilters
              ? 'No audit records match your current filters.'
              : 'No audit activity recorded yet.'}
          </div>
        ) : (
          <div className="divide-y divide-gray-100 rounded-2xl border border-gray-200/80 bg-gray-50/50 dark:divide-gray-800/80 dark:border-gray-800 dark:bg-[#0d1117]/70">
            {logs.map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between gap-2 px-4 py-3.5 transition-colors hover:bg-white/80 dark:hover:bg-[#161b22]/70 sm:flex-row sm:items-center"
              >
                <div className="flex items-start gap-3">
                  <ShieldCheck
                    size={16}
                    className={`mt-0.5 shrink-0 ${theme.textAccent}`}
                  />
                  <div className="space-y-0.5">
                    <p className="text-xs font-semibold text-gray-900 dark:text-white">
                      {item.actionText}
                    </p>
                    {item.metaText && (
                      <p className="font-mono text-[11px] text-gray-500 dark:text-gray-400">
                        {item.metaText}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2.5 pl-7 text-[11px] text-gray-500 dark:text-gray-400 sm:pl-0">
                  <span className="rounded-md border border-gray-200 bg-white px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-gray-600 dark:border-gray-800 dark:bg-[#161b22] dark:text-gray-300">
                    {item.category}
                  </span>
                  <span
                    title={new Date(item.createdAt).toLocaleString()}
                    className="inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    <Clock size={11} />
                    {formatRelativeTime(item.createdAt)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* In-Place Pagination Footer (10 per page, 1, 2, 3...) */}
        {totalCount > 0 && (
          <div className="flex flex-col items-center justify-between gap-3 border-t border-gray-100 pt-4 text-xs dark:border-gray-800/80 sm:flex-row">
            <p className="text-gray-500 dark:text-gray-400">
              Showing <strong className="text-gray-900 dark:text-white">{rangeStart}</strong>–
              <strong className="text-gray-900 dark:text-white">{rangeEnd}</strong> of{' '}
              <strong className="text-gray-900 dark:text-white">{totalCount}</strong>
            </p>

            <nav
              aria-label="Audit trail pagination"
              className="flex flex-wrap items-center gap-1"
            >
              <button
                type="button"
                disabled={currentPage <= 1 || loading}
                onClick={() => handlePageSelect(currentPage - 1)}
                aria-label="Previous page"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-600 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-800 dark:bg-[#0d1117] dark:text-gray-300 dark:hover:bg-gray-800"
              >
                <ChevronLeft size={14} />
              </button>

              {pageNumbers.map((pageItem, idx) =>
                pageItem === 'ellipsis' ? (
                  <span
                    key={`ellipsis-${idx}`}
                    className="px-2 font-mono text-gray-400 dark:text-gray-500"
                  >
                    …
                  </span>
                ) : (
                  <button
                    key={pageItem}
                    type="button"
                    disabled={loading}
                    onClick={() => handlePageSelect(pageItem)}
                    aria-current={pageItem === currentPage ? 'page' : undefined}
                    className={`inline-flex h-8 min-w-8 items-center justify-center rounded-lg px-2.5 font-mono text-xs font-bold transition ${
                      pageItem === currentPage
                        ? `${theme.btnPrimary} text-white shadow-xs`
                        : 'border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 dark:border-gray-800 dark:bg-[#0d1117] dark:text-gray-300 dark:hover:bg-gray-800'
                    }`}
                  >
                    {pageItem}
                  </button>
                )
              )}

              <button
                type="button"
                disabled={currentPage >= totalPages || loading}
                onClick={() => handlePageSelect(currentPage + 1)}
                aria-label="Next page"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-600 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-800 dark:bg-[#0d1117] dark:text-gray-300 dark:hover:bg-gray-800"
              >
                <ChevronRight size={14} />
              </button>
            </nav>
          </div>
        )}
      </section>
    </div>
  );
}