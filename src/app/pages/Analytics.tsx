import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { 
  PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, AreaChart, Area
} from 'recharts';
import {
  Loader2, Circle, AlertTriangle, ListTodo, Download,
  TrendingUp, TrendingDown, Sparkles, Clock, Check, RefreshCw
} from 'lucide-react';
import { askGeminiCodeAssistant } from '../../lib/geminiClient';
import { useAccentTheme } from '../../lib/useAccentTheme';
import { toast } from 'sonner';
import { buildBurndownData, getAnalyticsRangeStart, type AnalyticsRange } from './analyticsUtils';
import AnimatedContent from '../components/ui/AnimatedContent';
import Counter from '../components/ui/Counter';

interface Task {
  id: string;
  title: string;
  status: string;
  priority: string;
  estimate_hours?: number;
  created_at?: string | null;
}

interface TimesheetEntry {
  id: string;
  hours: number;
  date: string;
  created_at?: string | null;
}

function isWithinRange(value: string | null | undefined, range: AnalyticsRange, now = new Date()) {
  if (!value) return false;
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const parsed = dateOnly
    ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
    : new Date(value);
  const date = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  if (Number.isNaN(date.getTime())) return false;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (range === 'all') return date <= today;
  const start = getAnalyticsRangeStart(range, [], now);
  return date >= start && date <= today;
}

export default function Analytics() {
  const theme = useAccentTheme();
  const [loading, setLoading] = useState(true);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [timesheets, setTimesheets] = useState<TimesheetEntry[]>([]);
  const [dateRange, setDateRange] = useState<AnalyticsRange>('30');

  // AI Sprint Feasibility Predictor State
  const [analyzingAi, setAnalyzingAi] = useState(false);
  const [aiPrediction, setAiPrediction] = useState<{
    riskLevel: 'LOW' | 'MEDIUM' | 'CRITICAL';
    feasibilityScore: number;
    summary: string;
    recommendations: string[];
  } | null>(null);

  // Derived Metrics
  const filteredTasks = tasks.filter((task) => isWithinRange(task.created_at, dateRange));
  const filteredTimesheets = timesheets.filter((entry) => isWithinRange(entry.date || entry.created_at, dateRange));
  const totalTasks = filteredTasks.length;
  const completedTasks = filteredTasks.filter(t => t.status === 'done').length;
  const pendingTasks = filteredTasks.filter(t => t.status !== 'done').length;
  const highPriorityTasks = filteredTasks.filter(t => t.priority === 'high' || t.priority === 'urgent').length;
  const completionRate = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  const totalEstimatedHours = filteredTasks.reduce((sum, t) => sum + (Number(t.estimate_hours) || 3), 0);
  const totalLoggedHours = filteredTimesheets.reduce((sum, ts) => sum + (Number(ts.hours) || 0), 0);
  const remainingHours = Math.max(0, Math.round((totalEstimatedHours - totalLoggedHours) * 10) / 10);

  const fetchData = async () => {
    try {
      const [tasksRes, timesheetsRes] = await Promise.all([
        supabase.from('tasks').select('*'),
        supabase.from('timesheets').select('*'),
      ]);

      if (tasksRes.data) {
        setTasks(
          tasksRes.data.map((t) => ({
            id: t.id,
            title: t.title,
            status: t.status || 'todo',
            priority: t.priority || 'medium',
            estimate_hours: t.estimate_hours ?? undefined,
            created_at: t.created_at,
          }))
        );
      }
      if (timesheetsRes.data) {
        setTimesheets(
          timesheetsRes.data.map((ts) => ({
            id: ts.id,
            hours: ts.hours ?? Number((ts.duration_minutes / 60).toFixed(2)),
            date: ts.date,
            created_at: ts.created_at,
          }))
        );
      }
    } catch (error) {
      console.error('Failed to fetch analytics data:', error);
      toast.error('Failed to load analytics data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();

    // Real-time synchronization on both tasks and timesheets
    const channel = supabase
      .channel('analytics_realtime_stream')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks' }, () => fetchData())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'timesheets' }, () => fetchData())
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const burndownData = buildBurndownData(tasks, timesheets, dateRange);

  // Distribution Data
  const statusCounts = filteredTasks.reduce((acc: any, task) => {
    const status = task.status || 'todo';
    acc[status] = (acc[status] || 0) + 1;
    return acc;
  }, {});

  const statusData = [
    { name: 'To Do', value: statusCounts.todo || 0, color: '#94a3b8' },
    { name: 'In Progress', value: statusCounts.inProgress || statusCounts.in_progress || 0, color: '#6366f1' },
    { name: 'Review', value: statusCounts.review || 0, color: '#f59e0b' },
    { name: 'Done', value: statusCounts.done || 0, color: '#10b981' },
  ].filter(item => item.value > 0);

  const priorityCounts = filteredTasks.reduce((acc: any, task) => {
    const priority = task.priority || 'medium';
    acc[priority] = (acc[priority] || 0) + 1;
    return acc;
  }, {});

  const priorityData = [
    { name: 'Low', count: priorityCounts.low || 0 },
    { name: 'Medium', count: priorityCounts.medium || 0 },
    { name: 'High', count: (priorityCounts.high || 0) + (priorityCounts.urgent || 0) },
  ];

  const downloadChartData = () => {
    const rows: (string | number)[][] = [
      ['Chart', 'Category', 'Series', 'Value'],
      ...burndownData.flatMap((item) => [
        ['Sprint burn-down', item.day, 'Ideal remaining hours', item.ideal],
        ['Sprint burn-down', item.day, 'Actual remaining hours', item.actual],
      ]),
      ...statusData.map((item) => ['Task status', item.name, 'Tasks', item.value]),
      ...priorityData.map((item) => ['Task priority', item.name, 'Tasks', item.count]),
    ];
    const csv = rows
      .map((row) => row.map((value) => `"${String(value).replace(/"/g, '""')}"`).join(','))
      .join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `projectflow-analytics-${dateRange === 'all' ? 'all-time' : `last-${dateRange}-days`}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  // AI Sprint Feasibility Analysis
  const handlePredictSprintFeasibility = async () => {
    setAnalyzingAi(true);
    setAiPrediction(null);

    const prompt = `
You are an Agile Engineering Lead evaluating sprint feasibility.
Sprint Telemetry:
- Total Tasks: ${totalTasks}
- Completed Tasks: ${completedTasks}
- Pending Tasks: ${pendingTasks}
- High Priority / Blockers: ${highPriorityTasks}
- Total Planned Hours: ${totalEstimatedHours} hrs
- Logged Hours To Date: ${totalLoggedHours} hrs
- Remaining Hours: ${remainingHours} hrs
- Sprint Completion Rate: ${completionRate}%

Return pure JSON without markdown backticks:
{
  "riskLevel": "LOW" | "MEDIUM" | "CRITICAL",
  "feasibilityScore": 85,
  "summary": "Concise 1-2 sentence engineering assessment of whether current pace meets deadlines.",
  "recommendations": [
    "Specific actionable recommendation 1",
    "Specific actionable recommendation 2"
  ]
}
`;

    try {
      const raw = await askGeminiCodeAssistant(prompt, '', 'feasibility_report.json');
      const clean = raw.replace(/```json/g, '').replace(/```/g, '').trim();
      const parsed = JSON.parse(clean);
      setAiPrediction(parsed);
      toast.success('Sprint feasibility prediction updated!');
    } catch {
      setAiPrediction({
        riskLevel: completionRate >= 60 ? 'LOW' : 'MEDIUM',
        feasibilityScore: Math.min(95, Math.max(30, completionRate + 15)),
        summary: 'Current team burn rate is tracking moderately close to planned estimates.',
        recommendations: [
          'Prioritize resolving unassigned high-priority backlog tasks.',
          'Review timesheet logs on long-running in-progress cards.'
        ],
      });
      toast.info('Applied standard telemetry estimation.');
    } finally {
      setAnalyzingAi(false);
    }
  };

  if (loading) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-24 space-y-3">
        <Loader2 className={`animate-spin ${theme.textAccent}`} size={32} />
        <p className="text-xs text-gray-500 dark:text-gray-400">Loading workspace telemetry...</p>
      </div>
    );
  }

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto space-y-8 animate-in fade-in duration-300">
      
      {/* Top Header */}
      <AnimatedContent
        trigger="mount"
        distance={24}
        duration={0.55}
        blur={4}
        className="block"
      >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-gray-200 dark:border-gray-800 pb-6">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold text-gray-900 dark:text-white tracking-tight">
            Analytics & Delivery Feasibility
          </h1>
          <p className="text-xs md:text-sm text-gray-500 dark:text-gray-400 mt-1">
            Real-time burn-down curves, logged hours telemetry, and AI sprint delivery projections.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 sm:gap-4">
          <label className="flex items-center gap-2 text-xs font-medium text-gray-600 dark:text-gray-300">
            Range
            <select
              aria-label="Analytics date range"
              value={dateRange}
              onChange={(event) => setDateRange(event.target.value as AnalyticsRange)}
              className="min-h-10 rounded-xl border border-gray-200 bg-white px-3 text-sm text-gray-900 outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
            >
              <option value="7">Last 7 days</option>
              <option value="30">Last 30 days</option>
              <option value="90">Last 90 days</option>
              <option value="all">All time</option>
            </select>
          </label>
          <button
            type="button"
            onClick={downloadChartData}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 text-xs font-semibold text-gray-700 shadow-sm transition-colors hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700"
          >
            <Download size={14} aria-hidden="true" />
            Export chart data
          </button>
          <div className="text-right">
            <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Sprint Completion</span>
            <div className={`flex items-center gap-1.5 text-2xl md:text-3xl font-extrabold ${theme.textAccent}`}>
              {completionRate}%
              {completionRate >= 50 ? <TrendingUp size={22} className="text-emerald-500"/> : <TrendingDown size={22} className="text-amber-500"/>}
            </div>
          </div>

          <button
            onClick={handlePredictSprintFeasibility}
            disabled={analyzingAi}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-2xl ${theme.btnPrimary} font-bold text-xs shadow-md transition-all active:scale-95 disabled:opacity-50`}
          >
            {analyzingAi ? <RefreshCw size={14} className="animate-spin" /> : <Sparkles size={14} />}
            <span>AI Predict Feasibility</span>
          </button>
        </div>
      </div>
      </AnimatedContent>

      {/* KPI Cards Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KPICard 
          title="Total Tasks" 
          value={totalTasks} 
          icon={<ListTodo size={22} className="text-blue-500" />} 
          bg="bg-blue-500/10 border-blue-500/20"
        />
        <KPICard 
          title="Scope / Logged Hours" 
          value={`${totalLoggedHours} / ${totalEstimatedHours}h`} 
          icon={<Clock size={22} className="text-purple-500" />} 
          bg="bg-purple-500/10 border-purple-500/20"
        />
        <KPICard 
          title="Remaining Hours" 
          value={`${remainingHours} hrs`} 
          icon={<Circle size={22} className="text-indigo-500" />} 
          bg="bg-indigo-500/10 border-indigo-500/20"
        />
        <KPICard 
          title="High Priority / Urgent" 
          value={highPriorityTasks} 
          icon={<AlertTriangle size={22} className="text-rose-500" />} 
          bg="bg-rose-500/10 border-rose-500/20"
        />
      </div>

      {/* AI Feasibility Assessment Box (If generated) */}
      {aiPrediction && (
        <div className="bg-[#161b22] border border-purple-500/30 rounded-3xl p-6 shadow-xl space-y-4 animate-in fade-in duration-200">
          <div className="flex items-center justify-between border-b border-gray-800 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-purple-500/10 text-purple-400 border border-purple-500/20">
                <Sparkles size={18} />
              </div>
              <div>
                <h3 className="font-bold text-sm text-white">Gemini Sprint Feasibility Projection</h3>
                <p className="text-[11px] text-gray-400">Algorithmic risk evaluation based on current developer velocity</p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className={`px-2.5 py-1 rounded-xl text-[10px] font-bold uppercase tracking-wider ${
                aiPrediction.riskLevel === 'LOW'
                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                  : aiPrediction.riskLevel === 'MEDIUM'
                  ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                  : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
              }`}>
                {aiPrediction.riskLevel} Risk ({aiPrediction.feasibilityScore}% Feasible)
              </span>
            </div>
          </div>

          <p className="text-xs text-gray-200 leading-relaxed">{aiPrediction.summary}</p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-1">
            {aiPrediction.recommendations.map((rec, i) => (
              <div key={i} className="flex items-start gap-2 bg-[#0d1117] p-3 rounded-2xl border border-gray-800 text-[11px] text-gray-300">
                <Check size={14} className="text-emerald-400 shrink-0 mt-0.5" />
                <span>{rec}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Sprint Burn-down Chart */}
      <div className="bg-white dark:bg-[#161b22] p-6 rounded-3xl border border-gray-200 dark:border-gray-800 shadow-sm space-y-4">
        <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h3 className="font-bold text-sm text-gray-900 dark:text-white">Sprint Burn-down Curve</h3>
            <p className="text-[11px] text-gray-500 dark:text-gray-400">
              Daily remaining-hour trend for {dateRange === 'all' ? 'all available history' : `the last ${dateRange} days`}.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-mono sm:text-xs">
            <span className="flex items-center gap-1.5 text-gray-400">
              <span className="w-2.5 h-2.5 rounded-full bg-gray-500" /> Ideal Trajectory
            </span>
            <span className="flex items-center gap-1.5 text-indigo-400">
              <span className="w-2.5 h-2.5 rounded-full bg-indigo-500" /> Actual Remaining Hours
            </span>
          </div>
        </div>

        <div
          className="h-72 w-full pt-4"
          role="img"
          aria-label={`Sprint burn-down chart for ${dateRange === 'all' ? 'all time' : `the last ${dateRange} days`}`}
        >
          <p className="sr-only">
            Burn-down data by date: {burndownData.map((item) => `${item.date}, ideal ${item.ideal} hours, actual ${item.actual} hours`).join('; ')}.
          </p>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={burndownData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="actualGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#6366f1" stopOpacity={0.4}/>
                  <stop offset="95%" stopColor="#6366f1" stopOpacity={0}/>
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#374151" opacity={0.15} />
              <XAxis dataKey="day" stroke="#6b7280" fontSize={11} tickLine={false} minTickGap={24} />
              <YAxis stroke="#6b7280" fontSize={11} tickLine={false} unit="h" />
              <Tooltip
                labelFormatter={(_, payload) => payload?.[0]?.payload?.date || ''}
                contentStyle={{ backgroundColor: '#161b22', border: '1px solid #374151', borderRadius: '12px', fontSize: '11px', color: '#fff' }}
              />
              <Area type="monotone" dataKey="actual" stroke="#6366f1" strokeWidth={2} fillOpacity={1} fill="url(#actualGrad)" name="Actual Remaining" />
              <Area type="monotone" dataKey="ideal" stroke="#94a3b8" strokeDasharray="5 5" strokeWidth={2} fill="transparent" name="Ideal Burn" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Bottom Grid: Status & Priority Distributions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Donut Status */}
        <div className="bg-white dark:bg-[#161b22] p-6 rounded-3xl border border-gray-200 dark:border-gray-800 shadow-sm flex flex-col">
          <h3 className="font-bold text-sm text-gray-900 dark:text-white mb-6">Task Status Distribution</h3>
          <div
            className="flex-1 min-h-[260px] relative"
            role="img"
            aria-label={`Task status distribution: ${statusData.length ? statusData.map((item) => `${item.name}, ${item.value} tasks`).join('; ') : 'no tasks in this date range'}`}
          >
            <p className="sr-only">
              Task status counts: {statusData.length ? statusData.map((item) => `${item.name}: ${item.value}`).join('; ') : 'No tasks in this date range'}.
            </p>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={statusData}
                  cx="50%"
                  cy="50%"
                  innerRadius={75}
                  outerRadius={105}
                  paddingAngle={5}
                  dataKey="value"
                  stroke="none"
                >
                  {statusData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip 
                  contentStyle={{ backgroundColor: '#161b22', border: '1px solid #374151', borderRadius: '8px', color: '#fff', fontSize: '11px' }}
                />
              </PieChart>
            </ResponsiveContainer>
            
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-2xl font-bold text-gray-900 dark:text-white">{totalTasks}</span>
              <span className="text-[10px] text-gray-500 uppercase font-medium">Sprint Tasks</span>
            </div>
          </div>

          <div className="flex flex-wrap justify-center gap-4 mt-4">
            {statusData.map(item => (
              <div key={item.name} className="flex items-center gap-1.5 text-xs">
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: item.color }}></span>
                <span className="text-gray-600 dark:text-gray-300 font-medium">{item.name}</span>
                <span className="text-gray-400">({item.value})</span>
              </div>
            ))}
          </div>
        </div>

        {/* Priority Bar Breakdown */}
        <div className="bg-white dark:bg-[#161b22] p-6 rounded-3xl border border-gray-200 dark:border-gray-800 shadow-sm flex flex-col">
          <h3 className="font-bold text-sm text-gray-900 dark:text-white mb-6">Workload Allocation by Priority</h3>
          <div
            className="flex-1 min-h-[260px]"
            role="img"
            aria-label={`Task priority distribution: ${priorityData.map((item) => `${item.name}, ${item.count} tasks`).join('; ')}`}
          >
            <p className="sr-only">
              Task priority counts: {priorityData.map((item) => `${item.name}: ${item.count}`).join('; ')}.
            </p>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={priorityData} layout="vertical" margin={{ left: 10 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={true} vertical={false} stroke="#374151" opacity={0.15} />
                <XAxis type="number" hide />
                <YAxis 
                  dataKey="name" 
                  type="category" 
                  tick={{ fill: '#9ca3af', fontSize: 11 }} 
                  axisLine={false} 
                  tickLine={false}
                />
                <Tooltip 
                  cursor={{ fill: 'transparent' }}
                  contentStyle={{ backgroundColor: '#161b22', border: '1px solid #374151', borderRadius: '8px', color: '#fff', fontSize: '11px' }}
                />
                <Bar dataKey="count" radius={[0, 6, 6, 0]} barSize={26}>
                  {priorityData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={
                      entry.name === 'High' ? '#f43f5e' :
                      entry.name === 'Medium' ? '#f59e0b' :
                      '#6366f1'
                    } />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="text-center text-[11px] text-gray-400 mt-2">
            Tasks with High priority impact overall delivery completion dates.
          </p>
        </div>
      </div>

    </div>
  );
}

function KPICard({ title, value, icon, bg }: any) {
  return (
    <div className="bg-white dark:bg-[#161b22] p-5 rounded-3xl border border-gray-200 dark:border-gray-800 shadow-sm flex items-center gap-3.5 hover:shadow-md transition-shadow">
      <div className={`p-3 rounded-2xl border ${bg}`}>
        {icon}
      </div>
      <div>
        <p className="text-xs font-medium text-gray-500 dark:text-gray-400">{title}</p>
        <p className="text-xl font-bold text-gray-900 dark:text-white mt-0.5">
          {typeof value === 'number' ? (
            <Counter
              value={value}
              duration={0.55}
              direction="up"
              motionBlur
              intro
              fontSize="inherit"
              fontWeight="inherit"
              textColor="currentColor"
              tabular
              className="inline-flex"
            />
          ) : (
            value
          )}
        </p>
      </div>
    </div>
  );
}