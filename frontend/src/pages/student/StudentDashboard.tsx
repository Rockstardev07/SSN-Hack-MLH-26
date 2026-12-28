import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  ClipboardCheck,
  Sparkles,
  Target,
  TrendingUp,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { formatDate, formatMarks } from "../../lib/utils";
import type { StudentProgress, StudentResultSummary } from "../../types";
import { TopicBadge } from "../../components/StatusBadge";
import { AlertBanner, Button, Card, EmptyState, Skeleton } from "../../components/ui/primitives";

export default function StudentDashboardPage() {
  const { user } = useAuth();
  const [results, setResults] = useState<StudentResultSummary[]>([]);
  const [progress, setProgress] = useState<StudentProgress | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([api.studentResults(), api.studentProgress()])
      .then(([res, prog]) => {
        setResults(res);
        setProgress(prog);
      })
      .catch((e) => setError(e?.message || "Failed to load dashboard."))
      .finally(() => setLoading(false));
  }, []);

  const latestScript = results[0];
  const barColor = (pct: number) => (pct < 60 ? "#f43f5e" : pct < 80 ? "#f59e0b" : "#10b981");

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Welcome, {user?.name?.split(" ")[0]}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Review approved feedback, understand weak concepts, and practice to improve.
          </p>
        </div>
        {latestScript && (
          <Link to={`/student/practice/${latestScript.script_id}`}>
            <Button size="lg">
              <Sparkles className="h-4 w-4" />
              Practice Weak Topics
            </Button>
          </Link>
        )}
      </div>

      {error && <AlertBanner tone="error" message={error} onClose={() => setError(null)} />}

      {/* KPI Cards */}
      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="p-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-medium text-slate-500">Approved Exams</p>
                <p className="mt-2 font-display text-2xl font-bold text-slate-900">
                  {progress?.total_exams ?? 0}
                </p>
              </div>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                <ClipboardCheck className="h-5 w-5" />
              </div>
            </div>
          </Card>
          <Card className="p-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-medium text-slate-500">Average Exam Score</p>
                <p className="mt-2 font-display text-2xl font-bold text-slate-900">
                  {progress?.total_exams ? `${progress.average_percentage}%` : "—"}
                </p>
              </div>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <Award className="h-5 w-5" />
              </div>
            </div>
          </Card>
          <Card className="p-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-medium text-slate-500">Weak Topics</p>
                <p className="mt-2 font-display text-2xl font-bold text-rose-600">
                  {progress?.weak_topics?.length ?? 0}
                </p>
              </div>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
                <Target className="h-5 w-5" />
              </div>
            </div>
          </Card>
          <Card className="p-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-medium text-slate-500">Practice Attempts</p>
                <p className="mt-2 font-display text-2xl font-bold text-slate-900">
                  {progress?.practice_summary?.total_attempts ?? 0}
                </p>
                <p className="mt-0.5 text-[10.5px] text-slate-400">Tracked separately</p>
              </div>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
                <TrendingUp className="h-5 w-5" />
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* Charts + Topic Mastery */}
      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="p-5 lg:col-span-3">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Topic-Wise Exam Performance</h2>
              <p className="text-xs text-slate-500">
                Calculated from approved examination scripts only (never mixed with practice)
              </p>
            </div>
            <Link to="/student/progress" className="text-xs font-semibold text-indigo-600 hover:underline">
              Full Analytics →
            </Link>
          </div>
          <div className="h-64 w-full">
            {loading ? (
              <Skeleton className="h-full w-full" />
            ) : !progress?.topics?.length ? (
              <div className="flex h-full items-center justify-center text-xs text-slate-400">
                Topic analytics appear once your professor approves an exam script.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={progress.topics} layout="vertical" margin={{ left: 16, right: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                  <XAxis type="number" domain={[0, 100]} unit="%" tick={{ fill: "#64748b", fontSize: 11 }} />
                  <YAxis
                    type="category"
                    dataKey="topic"
                    width={145}
                    tick={{ fill: "#334155", fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(val: any) => [`${val}%`, "Exam Score"]}
                    contentStyle={{
                      borderRadius: 10,
                      border: "1px solid #e2e8f0",
                      fontSize: 12,
                    }}
                  />
                  <Bar dataKey="percentage" radius={[0, 6, 6, 0]} barSize={20}>
                    {progress.topics.map((entry, idx) => (
                      <Cell key={idx} fill={barColor(entry.percentage)} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>

        <Card className="p-5 lg:col-span-2">
          <div className="mb-3 flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-indigo-600" />
            <h2 className="text-sm font-semibold text-slate-900">Topic Classification</h2>
          </div>
          {loading ? (
            <div className="space-y-2.5">
              <Skeleton className="h-12" />
              <Skeleton className="h-12" />
              <Skeleton className="h-12" />
            </div>
          ) : !progress?.topics?.length ? (
            <p className="text-xs text-slate-500">No approved evaluations yet.</p>
          ) : (
            <div className="space-y-2.5">
              {progress.topics.map((t) => (
                <div
                  key={t.topic}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-slate-900">{t.topic}</div>
                    <div className="text-[11px] text-slate-500">
                      {formatMarks(t.obtained_marks)} / {formatMarks(t.max_marks)} ({t.percentage}%)
                    </div>
                  </div>
                  <TopicBadge classification={t.classification} />
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Latest Approved Results */}
      <Card className="p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Latest Approved Results</h2>
            <p className="text-xs text-slate-500">Open a result to inspect your handwritten paper beside the AI Tutor</p>
          </div>
          <Link to="/student/results" className="text-xs font-semibold text-indigo-600 hover:underline">
            View all →
          </Link>
        </div>

        {loading ? (
          <Skeleton className="h-24" />
        ) : results.length === 0 ? (
          <EmptyState
            icon={BookOpen}
            title="No approved results yet"
            description="Your evaluated examination scripts will appear here once your professor reviews and approves them."
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {results.map((r) => (
              <div
                key={r.script_id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/40 p-4 transition-all hover:border-indigo-200 hover:bg-white"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display text-sm font-bold text-slate-900">{r.exam_title}</h3>
                    <p className="text-xs text-slate-500">{r.subject} · Approved {formatDate(r.approved_at)}</p>
                  </div>
                  <div className="rounded-lg bg-indigo-50 px-2.5 py-1 text-right">
                    <div className="text-sm font-bold text-indigo-700">
                      {formatMarks(r.total_marks)}/{formatMarks(r.max_marks)}
                    </div>
                    <div className="text-[10px] font-semibold text-indigo-500">{r.percentage}%</div>
                  </div>
                </div>

                {r.weak_topics.length > 0 && (
                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <span className="text-[10.5px] font-semibold text-rose-600">Focus:</span>
                    {r.weak_topics.map((wt) => (
                      <span
                        key={wt}
                        className="rounded-full bg-rose-50 px-2 py-0.5 text-[10.5px] font-medium text-rose-700"
                      >
                        {wt}
                      </span>
                    ))}
                  </div>
                )}

                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-200/70 pt-3">
                  <Link to={`/student/scripts/${r.script_id}`} className="flex-1">
                    <Button size="sm" className="w-full">
                      Open Paper & Tutor
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                  </Link>
                  <Link to={`/student/practice/${r.script_id}`}>
                    <Button size="sm" variant="outline">
                      Practice
                    </Button>
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Recent Practice Activity (strictly separate) */}
      {progress && progress.practice_scores.length > 0 && (
        <Card className="p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Recent Practice Activity</h2>
              <p className="text-xs text-slate-500">{progress.practice_summary.note}</p>
            </div>
            <span className="rounded-full bg-violet-50 px-2.5 py-0.5 text-[11px] font-semibold text-violet-700">
              Practice Avg: {progress.practice_summary.average_percentage}%
            </span>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {progress.practice_scores.slice(-6).reverse().map((ps) => (
              <div key={ps.attempt_id} className="rounded-lg border border-slate-200 bg-slate-50/50 p-3 text-xs">
                <div className="flex items-center justify-between font-semibold text-slate-800">
                  <span className="truncate">{ps.topic}</span>
                  <span className="text-violet-700">
                    {formatMarks(ps.marks)}/{formatMarks(ps.max_marks)}
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between text-[11px] capitalize text-slate-500">
                  <span>{ps.kind} · {ps.difficulty}</span>
                  <span>{formatDate(ps.created_at)}</span>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
