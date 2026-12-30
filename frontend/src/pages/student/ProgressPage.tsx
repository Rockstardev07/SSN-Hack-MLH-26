import { useEffect, useState } from "react";
import { AlertCircle, BarChart3, ShieldCheck, Sparkles } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "../../api";
import { formatDate, formatMarks } from "../../lib/utils";
import type { StudentProgress } from "../../types";
import { TopicBadge } from "../../components/StatusBadge";
import { AlertBanner, AnimatedProgressBar, Card, PageHeader, Skeleton } from "../../components/ui/primitives";

export default function ProgressPage() {
  const [data, setData] = useState<StudentProgress | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .studentProgress()
      .then(setData)
      .catch((e) => setError(e?.message || "Failed to load analytics."))
      .finally(() => setLoading(false));
  }, []);

  const barColor = (pct: number) => (pct < 60 ? "#8B2E3F" : pct < 80 ? "#8A5A0B" : "#2F6B4F");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Progress & analytics"
        description="Official examination scores and practice performance are strictly separated."
      />

      {error && <AlertBanner tone="error" message={error} onClose={() => setError(null)} />}

      <div className="inline-flex items-center gap-2 rounded-lg border border-champagne/45 bg-champagne/15 px-3.5 py-2 text-xs text-navy">
        <ShieldCheck className="h-4 w-4 shrink-0 text-navy" />
        Topic classification: <b>Below 60% Weak</b> · <b>60%–79.9% Developing</b> · <b>80%+ Strong</b> (approved exam marks only)
      </div>

      {loading ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <Skeleton className="h-72" />
          <Skeleton className="h-72" />
        </div>
      ) : (
        <>
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Topic Breakdown Chart */}
            <Card className="p-5">
              <div className="mb-4 flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-navy" />
                <div>
                  <h2 className="font-display text-base font-semibold text-navy">Official topic performance (%)</h2>
                  <p className="text-[11px] text-ink/60">(Sum of final marks / sum of max marks) × 100</p>
                </div>
              </div>
              <div className="h-64">
                {!data?.topics.length ? (
                  <div className="flex h-full items-center justify-center text-xs text-ink/50">
                    No approved exam data yet.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.topics} layout="vertical" margin={{ left: 10, right: 20 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#DDD6C8" horizontal={false} />
                      <XAxis type="number" domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: "#1C2430" }} />
                      <YAxis type="category" dataKey="topic" width={145} tick={{ fontSize: 11, fill: "#1C2430" }} axisLine={false} tickLine={false} />
                      <Tooltip formatter={(v: any) => [`${v}%`, "Official Score"]} />
                      <Bar dataKey="percentage" radius={[0, 6, 6, 0]} barSize={20}>
                        {data.topics.map((t, i) => (
                          <Cell key={i} fill={barColor(t.percentage)} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </Card>

            {/* Practice Progress Trend (SEPARATE) */}
            <Card className="p-5">
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-amber" />
                  <div>
                    <h2 className="font-display text-base font-semibold text-navy">Practice score trend (separate)</h2>
                    <p className="text-[11px] text-ink/60">Never included in official examination marks</p>
                  </div>
                </div>
                <span className="rounded-full border border-champagne/40 bg-champagne/15 px-2.5 py-0.5 text-[11px] font-semibold text-navy">
                  Avg {data?.practice_summary.average_percentage ?? 0}%
                </span>
              </div>
              <div className="h-64">
                {!data?.practice_scores.length ? (
                  <div className="flex h-full items-center justify-center text-xs text-ink/50">
                    Complete practice attempts to visualize your improvement trend.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={data.practice_scores.map((p, idx) => ({ ...p, label: `#${idx + 1}` }))}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#DDD6C8" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#1C2430" }} />
                      <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: "#1C2430" }} />
                      <Tooltip formatter={(v: any) => [`${v}%`, "Practice Score"]} />
                      <Line type="monotone" dataKey="percentage" stroke="#0F1F38" strokeWidth={2.5} dot={{ r: 4, fill: "#C9A961" }} />
                    </LineChart>
                  </ResponsiveContainer>
                )}
              </div>
            </Card>
          </div>

          {/* Official Topic Table */}
          <Card className="overflow-hidden">
            <div className="border-b border-slate-100 px-5 py-4">
              <h2 className="text-sm font-semibold text-slate-900">Detailed Topic Mastery</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Topic</th>
                    <th className="px-4 py-3">Official Marks</th>
                    <th className="px-4 py-3">Percentage</th>
                    <th className="px-4 py-3">Classification</th>
                    <th className="px-5 py-3">Missing Concepts</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data?.topics.map((t) => (
                    <tr key={t.topic}>
                      <td className="px-5 py-3 font-semibold text-navy">{t.topic}</td>
                      <td className="px-4 py-3 text-xs text-ink/75">
                        {formatMarks(t.obtained_marks)} / {formatMarks(t.max_marks)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <AnimatedProgressBar percentage={t.percentage} className="w-24" />
                          <span className="text-xs font-bold text-navy">{t.percentage}%</span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <TopicBadge classification={t.classification} />
                      </td>
                      <td className="px-5 py-3 text-xs text-ink/65">
                        {t.missing_concepts.length ? t.missing_concepts.join(", ") : "None"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Official Exam Scores vs Practice Scores Side-by-Side */}
          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="p-5">
              <h2 className="mb-3 text-sm font-semibold text-slate-900">Official Examination Scores</h2>
              {!data?.exam_scores.length ? (
                <p className="text-xs text-slate-400">No approved examinations yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {data.exam_scores.map((es) => (
                    <div key={es.script_id} className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/70 px-3.5 py-2.5 text-xs">
                      <div>
                        <div className="font-semibold text-slate-900">{es.exam_title}</div>
                        <div className="text-[11px] text-slate-500">{es.subject} · {formatDate(es.approved_at)}</div>
                      </div>
                      <div className="text-right">
                        <div className="font-bold text-indigo-700">{formatMarks(es.total_marks)} / {formatMarks(es.max_marks)}</div>
                        <div className="text-[10.5px] text-slate-500">{es.percentage}%</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card className="p-5">
              <h2 className="mb-3 flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                <AlertCircle className="h-4 w-4 text-amber-600" />
                Questions with Missing Concepts
              </h2>
              {!data?.missing_concept_items.length ? (
                <p className="text-xs text-slate-400">Great work — no missing concepts recorded.</p>
              ) : (
                <div className="space-y-2.5">
                  {data.missing_concept_items.map((mc, i) => (
                    <div key={i} className="rounded-lg border border-amber-100 bg-amber-50/50 p-3 text-xs">
                      <div className="flex items-center justify-between font-semibold text-slate-800">
                        <span>{mc.question_number} · {mc.topics.join(", ")}</span>
                        <span>{formatMarks(mc.marks)} / {formatMarks(mc.max_marks)}</span>
                      </div>
                      <p className="mt-1 text-[11.5px] text-amber-900">
                        Missing: {mc.missing_concepts.join(", ")}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
