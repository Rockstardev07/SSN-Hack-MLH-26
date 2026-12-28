import React, { useState } from "react";
import { CheckCircle2, Clock, RotateCcw, X } from "lucide-react";
import { api } from "../api";
import { formatMarks } from "../lib/utils";
import type { ReevaluationRequest, StudentAnswer } from "../types";
import { AlertBanner, Badge, Button, Textarea } from "./ui/primitives";

export function ReevaluationModal({
  open,
  onClose,
  scriptId,
  answers,
  existing,
  onSubmitted,
}: {
  open: boolean;
  onClose: () => void;
  scriptId: number;
  answers: StudentAnswer[];
  existing?: ReevaluationRequest | null;
  onSubmitted: (req: ReevaluationRequest) => void;
}) {
  const [selected, setSelected] = useState<Record<number, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const toggleQuestion = (answerId: number) => {
    setSelected((prev) => {
      const next = { ...prev };
      if (answerId in next) {
        delete next[answerId];
      } else {
        next[answerId] = "";
      }
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const entries = Object.entries(selected);
    if (!entries.length) {
      setError("Please select at least one question for re-evaluation.");
      return;
    }
    const payload = [];
    for (const [ansIdStr, reason] of entries) {
      const trimmed = reason.trim();
      if (!trimmed) {
        const ans = answers.find((a) => a.id === Number(ansIdStr));
        setError(
          `Please provide a reason for ${ans?.question_number || "every selected question"}.`
        );
        return;
      }
      payload.push({ answer_id: Number(ansIdStr), reason: trimmed });
    }

    setSubmitting(true);
    try {
      const created = await api.requestReevaluation(scriptId, payload);
      onSubmitted(created);
    } catch (err: any) {
      setError(err?.message || "Failed to submit re-evaluation request.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
              <RotateCcw className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                {existing ? "Re-evaluation Status" : "Request Re-evaluation"}
              </h2>
              <p className="text-xs text-slate-500">
                {existing
                  ? "Each script can only be submitted for re-evaluation once."
                  : "Select questions and explain your reason. You can apply only once."}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="slim-scroll flex-1 overflow-y-auto p-6">
          {error && (
            <div className="mb-4">
              <AlertBanner tone="error" message={error} onClose={() => setError(null)} />
            </div>
          )}

          {existing ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3.5 py-2.5 text-xs">
                <span className="font-semibold text-slate-700">Status</span>
                <Badge tone={existing.status === "resolved" ? "success" : "warning"}>
                  {existing.status === "resolved" ? (
                    <span className="inline-flex items-center gap-1">
                      <CheckCircle2 className="h-3 w-3" /> Resolved
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" /> Pending Faculty Review
                    </span>
                  )}
                </Badge>
              </div>

              {existing.items.map((it) => (
                <div
                  key={it.id}
                  className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-bold text-indigo-700">{it.question_number}</span>
                      <p className="mt-0.5 text-slate-700">{it.question_text}</p>
                    </div>
                    <Badge tone="neutral">
                      {it.status === "resolved" && it.new_marks !== null && it.new_marks !== undefined
                        ? `${formatMarks(it.old_marks)} → ${formatMarks(it.new_marks)} / ${formatMarks(it.max_marks)}`
                        : `${formatMarks(it.old_marks)} / ${formatMarks(it.max_marks)}`}
                    </Badge>
                  </div>
                  <div className="rounded-lg bg-amber-50/70 px-3 py-2 text-amber-900">
                    <span className="font-semibold">Your reason: </span>
                    {it.student_reason}
                  </div>
                  {it.status === "resolved" && (
                    <div className="rounded-lg bg-emerald-50/70 px-3 py-2 text-emerald-900">
                      <span className="font-semibold">Faculty response: </span>
                      {it.faculty_explanation || "No additional comment."}
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <form id="reeval-form" onSubmit={handleSubmit} className="space-y-3">
              <div className="rounded-lg bg-amber-50/80 px-3.5 py-2.5 text-[11.5px] text-amber-900">
                <strong>Note:</strong> You may submit a re-evaluation request only{" "}
                <strong>once</strong> for this answer script. Select every question you want
                reviewed before submitting.
              </div>

              {answers.map((ans) => {
                const isChecked = ans.id in selected;
                return (
                  <div
                    key={ans.id}
                    className={`rounded-xl border p-3.5 transition-colors ${
                      isChecked
                        ? "border-indigo-300 bg-indigo-50/30"
                        : "border-slate-200 bg-white"
                    }`}
                  >
                    <label className="flex cursor-pointer items-start justify-between gap-3">
                      <div className="flex items-start gap-2.5">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleQuestion(ans.id)}
                          className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                        />
                        <div className="text-xs">
                          <span className="font-bold text-slate-900">
                            {ans.question_number}
                          </span>
                          <p className="mt-0.5 line-clamp-2 text-slate-600">
                            {ans.question_text}
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                        {formatMarks(ans.final_marks)} / {formatMarks(ans.max_marks)}
                      </span>
                    </label>

                    {isChecked && (
                      <div className="mt-3 pl-6">
                        <Textarea
                          rows={2}
                          required
                          value={selected[ans.id]}
                          onChange={(e) =>
                            setSelected((prev) => ({
                              ...prev,
                              [ans.id]: e.target.value,
                            }))
                          }
                          placeholder={`Reason for requesting re-evaluation of ${ans.question_number}...`}
                          className="text-xs"
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </form>
          )}
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2.5 border-t border-slate-100 px-6 py-3.5">
          <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
            Close
          </Button>
          {!existing && (
            <Button type="submit" form="reeval-form" loading={submitting}>
              <RotateCcw className="h-4 w-4" />
              Submit Re-evaluation Request
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
