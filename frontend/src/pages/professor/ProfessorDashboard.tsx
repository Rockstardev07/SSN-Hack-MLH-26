import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileText,
  FileUp,
  Plus,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { formatDate, formatDateTime, formatMarks } from "../../lib/utils";
import type { ProfessorDashboard } from "../../types";
import { CreateExamModal } from "../../components/CreateExamModal";
import { StatusBadge } from "../../components/StatusBadge";
import { AlertBanner, Button, Card, EmptyState, Skeleton } from "../../components/ui/primitives";

function StatCard({
  label,
  value,
  icon: Icon,
  tone,
}: {
  label: string;
  value: number;
  icon: any;
  tone: "navy" | "stone" | "amber" | "forest";
}) {
  const toneCls = {
    navy: "border border-champagne/35 bg-navy text-champagne",
    stone: "border border-stone bg-ivory text-navy",
    amber: "border border-amber/25 bg-amber/10 text-amber",
    forest: "border border-forest/25 bg-forest/10 text-forest",
  }[tone];
  return (
    <Card className="p-5 transition-shadow hover:shadow-soft">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs font-medium text-ink/65">{label}</p>
          <p className="mt-2 font-display text-2xl font-semibold tracking-tight text-navy">
            {value}
          </p>
        </div>
        <div className={`flex h-10 w-10 items-center justify-center rounded-xl ${toneCls}`}>
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </Card>
  );
}

export default function ProfessorDashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState<ProfessorDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const load = async () => {
    try {
      setError(null);
      const res = await api.professorDashboard();
      setData(res);
    } catch (err: any) {
      setError(err?.message || "Failed to load dashboard.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const chartData = data?.subject_breakdown?.length
    ? data.subject_breakdown
    : [{ subject: "No Data", scripts: 0, approved: 0 }];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone/80 pb-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-navy sm:text-[1.75rem]">
            Welcome back, {user?.name?.split(" ").slice(0, 2).join(" ")}
          </h1>
          <p className="mt-1 text-sm text-ink/70">
            Manage examinations, review AI-evaluated scripts, and approve final grades.
          </p>
        </div>
        <Button onClick={() => setModalOpen(true)} size="lg">
          <Plus className="h-4 w-4" />
          Create examination
        </Button>
      </div>

      {error && <AlertBanner tone="error" message={error} onClose={() => setError(null)} />}

      {/* Summary Stats */}
      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Total examinations" value={data?.total_exams ?? 0} icon={FileText} tone="navy" />
          <StatCard label="Uploaded scripts" value={data?.total_scripts ?? 0} icon={FileUp} tone="stone" />
          <StatCard label="Awaiting review" value={data?.awaiting_review ?? 0} icon={Clock} tone="amber" />
          <StatCard label="Approved evaluations" value={data?.approved_evaluations ?? 0} icon={CheckCircle2} tone="forest" />
        </div>
      )}

      {/* Middle Row: Chart + Activity */}
      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="p-5 lg:col-span-3">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-navy">Evaluation progress by subject</h2>
              <p className="text-xs text-ink/65">Uploaded scripts vs approved evaluations</p>
            </div>
          </div>
          <div className="h-60 w-full">
            {loading ? (
              <Skeleton className="h-full w-full" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} barGap={6}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#DDD6C8" vertical={false} />
                  <XAxis
                    dataKey="subject"
                    tick={{ fill: "#1C2430", fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: "#1C2430", fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#FFFDF9",
                      borderRadius: 10,
                      border: "1px solid #DDD6C8",
                      boxShadow: "0 4px 12px rgba(15,31,56,0.08)",
                      fontSize: 12,
                    }}
                  />
                  <Bar dataKey="scripts" name="Total scripts" fill="#0F1F38" radius={[6, 6, 0, 0]} maxBarSize={44} />
                  <Bar dataKey="approved" name="Approved" fill="#2F6B4F" radius={[6, 6, 0, 0]} maxBarSize={44} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>

        <Card className="flex flex-col p-5 lg:col-span-2">
          <div className="mb-4 flex items-center gap-2">
            <Activity className="h-4 w-4 text-navy" />
            <h2 className="font-display text-base font-semibold text-navy">Recent evaluation activity</h2>
          </div>
          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3, 4].map((i) => (
                <Skeleton key={i} className="h-10" />
              ))}
            </div>
          ) : !data?.recent_activity?.length ? (
            <p className="text-xs text-slate-500">No recent activity yet.</p>
          ) : (
            <div className="space-y-2.5 overflow-y-auto">
              {data.recent_activity.map((item) => (
                <Link
                  key={item.id}
                  to={item.link || "/professor"}
                  className="block rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 transition-colors hover:border-indigo-200 hover:bg-indigo-50/40"
                >
                  <p className="text-xs font-medium leading-snug text-slate-800">{item.message}</p>
                  <p className="mt-1 text-[10.5px] text-slate-400">{formatDateTime(item.timestamp)}</p>
                </Link>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Recent Examinations */}
      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Recent Examinations</h2>
            <p className="text-xs text-slate-500">Select an examination to confirm rubrics or evaluate scripts</p>
          </div>
          <Link to="/professor/exams" className="text-xs font-semibold text-indigo-600 hover:text-indigo-700">
            View all →
          </Link>
        </div>
        {loading ? (
          <div className="space-y-2 p-5">
            <Skeleton className="h-12" />
            <Skeleton className="h-12" />
          </div>
        ) : !data?.recent_exams?.length ? (
          <div className="p-6">
            <EmptyState
              icon={FileText}
              title="No examinations yet"
              description="Upload a question paper and answer key (with rubrics) to start AI-assisted evaluation."
              action={
                <Button onClick={() => setModalOpen(true)}>
                  <Plus className="h-4 w-4" />
                  Create Examination
                </Button>
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3">Examination</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Questions</th>
                  <th className="px-4 py-3">Scripts</th>
                  <th className="px-4 py-3">Created</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.recent_exams.map((exam) => (
                  <tr key={exam.id} className="transition-colors hover:bg-slate-50/60">
                    <td className="px-5 py-3.5">
                      <div className="font-semibold text-slate-900">{exam.title}</div>
                      <div className="text-xs text-slate-500">{exam.subject}</div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusBadge status={exam.status} />
                        {exam.status === "ready" && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                              exam.is_confirmed
                                ? "bg-indigo-50 text-indigo-700"
                                : "bg-amber-50 text-amber-700"
                            }`}
                          >
                            {exam.is_confirmed ? "Confirmed" : "Needs Confirm"}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-600">
                      {exam.question_count} Qs · {formatMarks(exam.total_marks)} marks
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-600">
                      {exam.script_count} total
                      {exam.needs_review_count > 0 && (
                        <span className="ml-1.5 font-medium text-amber-700">
                          ({exam.needs_review_count} review)
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-500">{formatDate(exam.created_at)}</td>
                    <td className="px-5 py-3.5 text-right">
                      <Link
                        to={`/professor/exams/${exam.id}`}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                      >
                        Open
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <CreateExamModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onCreated={(exam) => {
          setModalOpen(false);
          navigate(`/professor/exams/${exam.id}`);
        }}
      />
    </div>
  );
}
