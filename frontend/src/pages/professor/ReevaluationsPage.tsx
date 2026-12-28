import React, { useEffect, useState } from "react";
import { CheckCircle2, Clock, MessageSquareWarning, RotateCcw } from "lucide-react";
import { api } from "../../api";
import type { ReevaluationRequest } from "../../types";
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Label,
  PageHeader,
  Skeleton,
  Textarea,
} from "../../components/ui/primitives";

export default function ReevaluationsPage() {
  const [requests, setRequests] = useState<ReevaluationRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [filter, setFilter] = useState<"pending" | "resolved" | "all">("pending");
  const [activeId, setActiveId] = useState<number | null>(null);
  const [drafts, setDrafts] = useState<
    Record<number, { new_marks: string; faculty_explanation: string }>
  >({});
  const [submitting, setSubmitting] = useState(false);

  const load = async () => {
    try {
      const list = await api.listReevaluations();
      setRequests(list);
      const nextDrafts: Record<number, { new_marks: string; faculty_explanation: string }> = {};
      for (const req of list) {
        for (const it of req.items) {
          nextDrafts[it.id] = {
            new_marks: String(it.new_marks ?? it.old_marks),
            faculty_explanation: it.faculty_explanation || "",
          };
        }
      }
      setDrafts(nextDrafts);
      if (activeId === null) {
        const firstPending = list.find((r) => r.status === "pending");
        if (firstPending) setActiveId(firstPending.id);
      }
    } catch (err: any) {
      setError(err?.message || "Failed to load re-evaluation requests.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const visible = requests.filter((r) =>
    filter === "all" ? true : r.status === filter
  );

  const handleResolve = async (req: ReevaluationRequest) => {
    setError(null);
    setSuccess(null);
    const itemsPayload = [];
    for (const it of req.items) {
      const d = drafts[it.id];
      const marksNum = Number(d?.new_marks);
      if (!Number.isFinite(marksNum) || marksNum < 0 || marksNum > it.max_marks) {
        setError(`Invalid marks for ${it.question_number}. Must be between 0 and ${it.max_marks}.`);
        return;
      }
      if (Math.abs(marksNum * 2 - Math.round(marksNum * 2)) > 1e-6) {
        setError(`Marks for ${it.question_number} must be in 0.5 increments.`);
        return;
      }
      const explanation = (d?.faculty_explanation || "").trim();
      if (Math.abs(marksNum - it.old_marks) < 1e-6 && !explanation) {
        setError(
          `Please explain why marks were not changed for ${it.question_number}.`
        );
        return;
      }
      itemsPayload.push({
        item_id: it.id,
        new_marks: marksNum,
        faculty_explanation: explanation,
      });
    }

    setSubmitting(true);
    try {
      await api.resolveReevaluation(req.id, itemsPayload);
      setSuccess(`Re-evaluation resolved for ${req.student_name} (${req.exam_title}).`);
      await load();
    } catch (err: any) {
      setError(err?.message || "Failed to resolve re-evaluation.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Re-evaluation Requests"
        description="Review student re-evaluation requests. You can update marks in 0.5 increments or explain why marks remain unchanged."
      />

      {error && <AlertBanner tone="error" message={error} onClose={() => setError(null)} />}
      {success && <AlertBanner tone="success" message={success} onClose={() => setSuccess(null)} />}

      <div className="flex items-center gap-2">
        {(["pending", "resolved", "all"] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setFilter(tab)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition-colors ${
              filter === tab
                ? "bg-indigo-600 text-white"
                : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"
            }`}
          >
            {tab} (
            {tab === "all"
              ? requests.length
              : requests.filter((r) => r.status === tab).length}
            )
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-3">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
      ) : !visible.length ? (
        <EmptyState
          icon={RotateCcw}
          title={
            filter === "pending"
              ? "No pending re-evaluation requests"
              : "No re-evaluation requests found"
          }
          description="When students request a re-evaluation on an approved script, it will appear here."
        />
      ) : (
        <div className="space-y-4">
          {visible.map((req) => {
            const expanded = activeId === req.id;
            const isResolved = req.status === "resolved";
            return (
              <Card key={req.id} className="overflow-hidden">
                <button
                  type="button"
                  onClick={() => setActiveId(expanded ? null : req.id)}
                  className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left hover:bg-slate-50/70"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-sm font-bold text-slate-900">
                        {req.student_name}
                      </span>
                      {req.roll_number && (
                        <span className="text-xs text-slate-500">{req.roll_number}</span>
                      )}
                      <Badge tone={isResolved ? "success" : "warning"}>
                        {isResolved ? (
                          <span className="inline-flex items-center gap-1">
                            <CheckCircle2 className="h-3 w-3" /> Resolved
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" /> Pending Review
                          </span>
                        )}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {req.exam_title} · {req.subject} · {req.items.length} question(s) requested
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-indigo-600">
                    {expanded ? "Hide" : isResolved ? "View" : "Review"}
                  </span>
                </button>

                {expanded && (
                  <div className="space-y-4 border-t border-slate-100 bg-slate-50/40 p-5">
                    {req.items.map((it) => {
                      const d = drafts[it.id] || {
                        new_marks: String(it.new_marks ?? it.old_marks),
                        faculty_explanation: it.faculty_explanation || "",
                      };
                      return (
                        <div
                          key={it.id}
                          className="rounded-xl border border-slate-200 bg-white p-4 space-y-3"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <span className="text-xs font-bold text-indigo-700">
                                {it.question_number}
                              </span>
                              <p className="mt-0.5 text-xs font-medium text-slate-800">
                                {it.question_text}
                              </p>
                            </div>
                            <Badge tone="neutral">
                              Current: {it.old_marks} / {it.max_marks}
                            </Badge>
                          </div>

                          <div className="rounded-lg bg-amber-50/80 px-3 py-2 text-xs text-amber-900">
                            <div className="mb-0.5 flex items-center gap-1 font-semibold">
                              <MessageSquareWarning className="h-3.5 w-3.5" />
                              Student's Reason:
                            </div>
                            <p>{it.student_reason}</p>
                          </div>

                          {it.extracted_answer && (
                            <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                              <div className="mb-0.5 font-semibold text-slate-700">
                                Extracted Answer:
                              </div>
                              <p className="line-clamp-4 whitespace-pre-wrap">
                                {it.extracted_answer}
                              </p>
                            </div>
                          )}

                          {isResolved ? (
                            <div className="rounded-lg bg-emerald-50/70 px-3 py-2 text-xs text-emerald-900">
                              <div className="font-semibold">
                                Final Decision: {it.old_marks} → {it.new_marks} / {it.max_marks}
                              </div>
                              <p className="mt-0.5">{it.faculty_explanation}</p>
                            </div>
                          ) : (
                            <div className="grid gap-3 pt-1 sm:grid-cols-4">
                              <div className="space-y-1">
                                <Label htmlFor={`marks-${it.id}`}>
                                  New Marks (max {it.max_marks})
                                </Label>
                                <Input
                                  id={`marks-${it.id}`}
                                  type="number"
                                  min={0}
                                  max={it.max_marks}
                                  step={0.5}
                                  value={d.new_marks}
                                  onChange={(e) =>
                                    setDrafts((prev) => ({
                                      ...prev,
                                      [it.id]: { ...d, new_marks: e.target.value },
                                    }))
                                  }
                                />
                              </div>
                              <div className="space-y-1 sm:col-span-3">
                                <Label htmlFor={`exp-${it.id}`}>
                                  Faculty Explanation (required if marks unchanged)
                                </Label>
                                <Textarea
                                  id={`exp-${it.id}`}
                                  rows={2}
                                  value={d.faculty_explanation}
                                  onChange={(e) =>
                                    setDrafts((prev) => ({
                                      ...prev,
                                      [it.id]: {
                                        ...d,
                                        faculty_explanation: e.target.value,
                                      },
                                    }))
                                  }
                                  placeholder="Explain why marks were updated or why no additional marks were awarded..."
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {!isResolved && (
                      <div className="flex justify-end">
                        <Button
                          onClick={() => handleResolve(req)}
                          loading={submitting}
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          Submit Re-evaluation Decision
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
