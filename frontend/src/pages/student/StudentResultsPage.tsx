import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ClipboardCheck, Sparkles } from "lucide-react";
import { api } from "../../api";
import { formatDate, formatMarks } from "../../lib/utils";
import type { StudentResultSummary } from "../../types";
import { AlertBanner, Button, Card, EmptyState, Skeleton } from "../../components/ui/primitives";

export default function StudentResultsPage() {
  const [results, setResults] = useState<StudentResultSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .studentResults()
      .then(setResults)
      .catch((e) => setError(e?.message || "Failed to load results."))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">My Approved Results</h1>
        <p className="mt-1 text-sm text-slate-500">
          Only professor-approved examination evaluations belonging to your account are shown.
        </p>
      </div>

      {error && <AlertBanner tone="error" message={error} onClose={() => setError(null)} />}

      {loading ? (
        <div className="space-y-3">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
      ) : results.length === 0 ? (
        <EmptyState
          icon={ClipboardCheck}
          title="No approved results available"
          description="Once your professor approves your evaluated answer script, you can inspect every page and chat with the AI Tutor here."
        />
      ) : (
        <div className="space-y-4">
          {results.map((r) => (
            <Card key={r.script_id} className="p-5 transition-all hover:border-indigo-200 hover:shadow-soft">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">{r.exam_title}</h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {r.subject} · {r.page_count} pages · Approved {formatDate(r.approved_at)}
                  </p>
                  {r.weak_topics.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-rose-600">Weak topics:</span>
                      {r.weak_topics.map((wt) => (
                        <span key={wt} className="rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-medium text-rose-700">
                          {wt}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-4">
                  <div className="text-right">
                    <div className="font-display text-2xl font-bold text-indigo-700">
                      {formatMarks(r.total_marks)} / {formatMarks(r.max_marks)}
                    </div>
                    <div className="text-xs font-semibold text-slate-500">{r.percentage}% Official Score</div>
                  </div>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Link to={`/student/scripts/${r.script_id}`}>
                      <Button>
                        View Script & Tutor
                        <ArrowRight className="h-4 w-4" />
                      </Button>
                    </Link>
                    <Link to={`/student/practice/${r.script_id}`}>
                      <Button variant="outline">
                        <Sparkles className="h-4 w-4" />
                        Practice
                      </Button>
                    </Link>
                  </div>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
