import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  History,
  Loader2,
  Lock,
  Play,
  RefreshCw,
  Save,
  ShieldCheck,
} from "lucide-react";
import { api } from "../../api";
import { formatDateTime, formatMarks } from "../../lib/utils";
import type { AnswerProfessor, ScriptDetailProfessor } from "../../types";
import { PdfPageViewer } from "../../components/PdfPageViewer";
import { StatusBadge } from "../../components/StatusBadge";
import {
  AlertBanner,
  Button,
  Card,
  ConfirmDialog,
  Label,
  Skeleton,
  Textarea,
  Toast,
} from "../../components/ui/primitives";

export default function EvaluationWorkspacePage() {
  const { id } = useParams();
  const scriptId = Number(id);

  const [script, setScript] = useState<ScriptDetailProfessor | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeIdx, setActiveIdx] = useState(0);
  const [page, setPage] = useState(1);

  // Editable draft for the active answer
  const [draftMarks, setDraftMarks] = useState("0");
  const [draftFeedback, setDraftFeedback] = useState("");
  const [draftExtracted, setDraftExtracted] = useState("");
  const [saving, setSaving] = useState(false);
  const [approving, setApproving] = useState(false);
  const [confirmApproveOpen, setConfirmApproveOpen] = useState(false);
  const [justApproved, setJustApproved] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [showAudit, setShowAudit] = useState(false);
  const [banner, setBanner] = useState<{ tone: "success" | "error" | "info"; text: string } | null>(null);

  const syncDraft = (ans: AnswerProfessor | undefined) => {
    if (!ans) return;
    setDraftMarks(String(ans.final_marks));
    setDraftFeedback(ans.final_feedback);
    setDraftExtracted(ans.extracted_answer);
    if (ans.page_references?.length) {
      setPage(ans.page_references[0]);
    }
  };

  const loadScript = useCallback(async (keepIdx = true) => {
    try {
      const data = await api.getScriptProfessor(scriptId);
      setScript(data);
      const nextIdx = keepIdx ? Math.min(activeIdx, Math.max(0, data.answers.length - 1)) : 0;
      setActiveIdx(nextIdx);
      syncDraft(data.answers[nextIdx]);
    } catch (err: any) {
      setBanner({ tone: "error", text: err?.message || "Failed to load evaluation workspace." });
    } finally {
      setLoading(false);
    }
  }, [scriptId, activeIdx]);

  useEffect(() => {
    loadScript(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scriptId]);

  // Poll every 2 seconds while processing
  useEffect(() => {
    if (!script || script.status !== "processing") return;
    const timer = setInterval(async () => {
      try {
        const st = await api.scriptStatus(scriptId);
        if (st.status !== "processing") {
          loadScript(false);
        }
      } catch {
        // ignore transient poll error
      }
    }, 2000);
    return () => clearInterval(timer);
  }, [script, scriptId, loadScript]);

  const activeAns = script?.answers[activeIdx];
  const isLocked = script?.status === "approved";

  const selectQuestion = (idx: number) => {
    if (!script) return;
    setActiveIdx(idx);
    syncDraft(script.answers[idx]);
    setShowAudit(false);
    setBanner(null);
  };

  const handleSaveAnswer = async () => {
    if (!script || !activeAns) return;
    const numMarks = parseFloat(draftMarks);
    if (Number.isNaN(numMarks)) {
      setBanner({ tone: "error", text: "Enter a valid numeric mark value." });
      return;
    }
    setSaving(true);
    setBanner(null);
    try {
      const updated = await api.updateAnswer(script.id, activeAns.id, {
        final_marks: numMarks,
        final_feedback: draftFeedback,
        extracted_answer: draftExtracted,
      });
      setScript((prev) => {
        if (!prev) return prev;
        const answers = prev.answers.map((a) => (a.id === updated.id ? updated : a));
        const total_final_marks = answers.reduce((acc, a) => acc + a.final_marks, 0);
        return { ...prev, answers, total_final_marks: Math.round(total_final_marks * 10) / 10 };
      });
      setBanner({ tone: "success", text: `Saved ${updated.question_number} evaluation and logged audit entry.` });
      setToastMsg(`Saved ${updated.question_number} evaluation`);
    } catch (err: any) {
      setBanner({ tone: "error", text: err?.message || "Failed to save answer update." });
    } finally {
      setSaving(false);
    }
  };

  const handleApprove = async () => {
    if (!script) return;
    setApproving(true);
    setBanner(null);
    try {
      const updated = await api.approveScript(script.id);
      setScript(updated);
      setConfirmApproveOpen(false);
      setJustApproved(true);
      setTimeout(() => setJustApproved(false), 1800);
      setToastMsg("Evaluation approved and published");
      setBanner({ tone: "success", text: "Evaluation approved and published to the student! Script is now locked." });
    } catch (err: any) {
      setBanner({ tone: "error", text: err?.message || "Failed to approve evaluation." });
    } finally {
      setApproving(false);
    }
  };

  const handleEvaluateOrRetry = async (isRetry: boolean) => {
    if (!script) return;
    setBanner(null);
    try {
      if (isRetry) await api.retryScript(script.id);
      else await api.evaluateScript(script.id);
      setScript((prev) => (prev ? { ...prev, status: "processing", error: null } : prev));
    } catch (err: any) {
      setBanner({ tone: "error", text: err?.message || "Failed to start AI evaluation." });
    }
  };

  if (loading) {
    return (
      <div className="grid h-full gap-4 p-6 lg:grid-cols-2">
        <Skeleton className="h-full min-h-[420px]" />
        <Skeleton className="h-full min-h-[420px]" />
      </div>
    );
  }

  if (!script) {
    return (
      <div className="p-8">
        <AlertBanner tone="error" message="Script not found or access denied." />
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-hidden bg-ivory text-ink">
      {/* Sticky Top Action Bar */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-stone bg-paper px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            to={`/professor/exams/${script.exam_id}`}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-stone bg-ivory text-navy hover:border-navy/40"
            title="Back to examination"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate font-display text-base font-semibold text-navy sm:text-lg">
                {script.student_name}
              </h1>
              {script.class_name && (
                <span className="rounded bg-navy/10 px-1.5 py-0.5 text-[10.5px] font-semibold text-navy ring-1 ring-inset ring-navy/20">
                  {script.class_name}
                </span>
              )}
              {script.roll_number && (
                <span className="rounded border border-stone bg-ivory px-1.5 py-0.5 text-[10.5px] font-medium text-ink/75">
                  {script.roll_number}
                </span>
              )}
              <StatusBadge status={script.status} />
            </div>
            <p className="truncate text-xs text-ink/65">
              {script.exam_title} · {script.subject}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {script.answers.length > 0 && (
            <div className="hidden items-center gap-2 rounded-lg border border-stone bg-ivory px-3 py-1.5 text-xs sm:flex">
              <span className="text-ink/65">Total:</span>
              <span className="font-bold text-navy">
                {formatMarks(script.total_final_marks)} / {formatMarks(script.max_marks)}
              </span>
            </div>
          )}

          {script.status === "uploaded" && (
            <Button size="sm" onClick={() => handleEvaluateOrRetry(false)}>
              <Play className="h-3.5 w-3.5" />
              Start AI evaluation
            </Button>
          )}
          {script.status === "failed" && (
            <Button size="sm" variant="outline" onClick={() => handleEvaluateOrRetry(true)}>
              <RefreshCw className="h-3.5 w-3.5" />
              Retry evaluation
            </Button>
          )}
          {script.status === "needs_review" && (
            <>
              <Button size="sm" variant="outline" onClick={() => handleEvaluateOrRetry(true)}>
                <RefreshCw className="h-3.5 w-3.5" />
                Re-evaluate
              </Button>
              <Button size="sm" variant="success" onClick={() => setConfirmApproveOpen(true)}>
                <ShieldCheck className="h-3.5 w-3.5" />
                Approve & publish
              </Button>
            </>
          )}
          {isLocked && (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-forest/35 bg-forest/10 px-3 py-1.5 text-xs font-semibold text-forest transition-all duration-200">
              {justApproved ? (
                <Check className="h-3.5 w-3.5 animate-bounce" />
              ) : (
                <Lock className="h-3.5 w-3.5" />
              )}
              {justApproved ? "Approved!" : "Approved & locked"}
            </span>
          )}
        </div>
      </header>
      {toastMsg && <Toast message={toastMsg} onClose={() => setToastMsg(null)} />}

      {banner && (
        <div className="shrink-0 px-4 pt-3 sm:px-6">
          <AlertBanner tone={banner.tone} message={banner.text} onClose={() => setBanner(null)} />
        </div>
      )}

      {/* Main Split-Screen Workspace */}
      <div className="grid min-h-0 flex-1 gap-4 overflow-hidden p-4 lg:grid-cols-2 sm:px-6">
        {/* LEFT PANEL: Original Scanned Answer Sheet */}
        <div className="min-h-[380px] overflow-hidden lg:min-h-0">
          <PdfPageViewer
            scriptId={script.id}
            pageCount={script.page_count}
            page={page}
            onPageChange={setPage}
            highlightedPages={activeAns?.page_references || []}
            title={`${script.student_name}'s Answer Sheet`}
          />
        </div>

        {/* RIGHT PANEL: AI Evaluation & Professor Controls */}
        <div className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white">
          {script.status === "processing" ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
              <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
              <h3 className="mt-4 text-sm font-semibold text-slate-900">
                AI is reading & evaluating this answer script...
              </h3>
              <p className="mt-1 max-w-sm text-xs text-slate-500">
                Polling status every 2 seconds. You can safely keep this workspace open.
              </p>
            </div>
          ) : script.status === "failed" ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
              <AlertTriangle className="h-8 w-8 text-rose-600" />
              <h3 className="mt-3 text-sm font-semibold text-slate-900">Evaluation Failed</h3>
              <p className="mt-1 max-w-md text-xs text-rose-700">{script.error || "Unknown AI processing error."}</p>
              <Button className="mt-4" onClick={() => handleEvaluateOrRetry(true)}>
                <RefreshCw className="h-4 w-4" />
                Retry Evaluation
              </Button>
            </div>
          ) : script.answers.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
              <Play className="h-8 w-8 text-indigo-500" />
              <h3 className="mt-3 text-sm font-semibold text-slate-900">Ready for AI Evaluation</h3>
              <p className="mt-1 max-w-sm text-xs text-slate-500">
                Click "Start AI Evaluation" to extract handwritten answers and grade them against the confirmed rubric.
              </p>
              <Button className="mt-4" onClick={() => handleEvaluateOrRetry(false)}>
                Start AI Evaluation
              </Button>
            </div>
          ) : activeAns ? (
            <>
              {/* Question selector strip */}
              <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/80 px-4 py-2">
                <div className="flex items-center gap-1.5 overflow-x-auto">
                  {script.answers.map((a, idx) => (
                    <button
                      key={a.id}
                      onClick={() => selectQuestion(idx)}
                      className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                        idx === activeIdx
                          ? "border-indigo-600 bg-indigo-600 text-white"
                          : a.review_flag
                            ? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                            : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      {a.question_number}
                      <span className={idx === activeIdx ? "text-indigo-200" : "text-slate-400"}>
                        {formatMarks(a.final_marks)}/{formatMarks(a.max_marks)}
                      </span>
                      {a.review_flag && <AlertTriangle className="h-3 w-3" />}
                    </button>
                  ))}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    disabled={activeIdx <= 0}
                    onClick={() => selectQuestion(activeIdx - 1)}
                    className="rounded p-1 text-slate-500 hover:bg-slate-200/60 disabled:opacity-30"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    disabled={activeIdx >= script.answers.length - 1}
                    onClick={() => selectQuestion(activeIdx + 1)}
                    className="rounded p-1 text-slate-500 hover:bg-slate-200/60 disabled:opacity-30"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Scrollable Evaluation Details */}
              <div className="slim-scroll flex-1 space-y-4 overflow-y-auto p-5">
                {/* Question header */}
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-indigo-100 px-2 py-0.5 text-xs font-bold text-indigo-700">
                        {activeAns.question_number}
                      </span>
                      {activeAns.topics.map((t) => (
                        <span key={t} className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                          {t}
                        </span>
                      ))}
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold capitalize ${
                        activeAns.confidence_hint === "high"
                          ? "bg-emerald-50 text-emerald-700"
                          : activeAns.confidence_hint === "medium"
                            ? "bg-amber-50 text-amber-800"
                            : "bg-rose-50 text-rose-700"
                      }`}
                    >
                      Confidence hint: {activeAns.confidence_hint} ({Math.round(activeAns.confidence_score * 100)}%)
                    </span>
                  </div>
                  <p className="mt-2 text-sm font-medium leading-snug text-slate-900">
                    {activeAns.question_text}
                  </p>
                </div>

                {/* Review / OCR Flags */}
                {(activeAns.review_flag || activeAns.ocr_uncertain || activeAns.is_blank) && (
                  <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <div>
                      <span className="font-semibold">
                        {activeAns.is_blank
                          ? "Blank answer detected."
                          : activeAns.ocr_uncertain
                            ? "OCR uncertainty flagged."
                            : "Flagged for professor review."}
                      </span>{" "}
                      {activeAns.review_reason}
                    </div>
                  </div>
                )}

                {/* Extracted Handwritten Answer */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label>Extracted Student Answer</Label>
                    {activeAns.page_references?.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setPage(activeAns.page_references[0])}
                        className="text-[11px] font-semibold text-indigo-600 hover:underline"
                      >
                        Jump to page {activeAns.page_references.join(", ")}
                      </button>
                    )}
                  </div>
                  <Textarea
                    disabled={isLocked}
                    value={draftExtracted}
                    onChange={(e) => setDraftExtracted(e.target.value)}
                    placeholder="No handwritten answer detected."
                    className="min-h-[90px] bg-slate-50/50 text-[13px]"
                  />
                </div>

                {/* Expected Answer & Rubric Reference */}
                <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Expected Answer (Professor Reference)
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-700">
                    {activeAns.expected_answer || "—"}
                  </p>
                </div>

                {/* Criterion Breakdown */}
                {activeAns.criterion_marks?.length > 0 && (
                  <div className="space-y-1.5">
                    <Label>Criterion-Wise AI Breakdown</Label>
                    <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                      {activeAns.criterion_marks.map((cm, i) => (
                        <div key={i} className="flex items-start justify-between gap-3 px-3 py-2 text-xs">
                          <div>
                            <div className="font-semibold text-slate-800">{cm.criterion}</div>
                            {cm.comment && <div className="mt-0.5 text-[11px] text-slate-500">{cm.comment}</div>}
                          </div>
                          <span className="shrink-0 rounded bg-indigo-50 px-2 py-0.5 font-bold text-indigo-700">
                            {formatMarks(cm.awarded_marks)} / {formatMarks(cm.max_marks)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Marks Editor */}
                <Card className="border-indigo-100 bg-indigo-50/40 p-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <Label>AI-Suggested Marks</Label>
                      <div className="mt-1 text-lg font-bold text-slate-700">
                        {formatMarks(activeAns.suggested_marks)}{" "}
                        <span className="text-xs font-medium text-slate-400">
                          / {formatMarks(activeAns.max_marks)}
                        </span>
                      </div>
                    </div>
                    <div>
                      <Label htmlFor="final-marks">Final Marks (0.5 steps)</Label>
                      <div className="mt-1 flex items-center gap-2">
                        <input
                          id="final-marks"
                          type="number"
                          step="0.5"
                          min="0"
                          max={activeAns.max_marks}
                          disabled={isLocked}
                          value={draftMarks}
                          onChange={(e) => setDraftMarks(e.target.value)}
                          className="h-9 w-28 rounded-lg border border-indigo-200 bg-white px-3 text-base font-bold text-indigo-700 focus:border-indigo-500 focus:outline-none disabled:bg-slate-100"
                        />
                        <span className="text-xs font-medium text-slate-500">
                          / {formatMarks(activeAns.max_marks)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 space-y-1.5">
                    <Label htmlFor="final-feedback">Feedback Shown to Student</Label>
                    <Textarea
                      id="final-feedback"
                      disabled={isLocked}
                      value={draftFeedback}
                      onChange={(e) => setDraftFeedback(e.target.value)}
                      className="min-h-[84px] bg-white text-[13px]"
                    />
                  </div>

                  {!isLocked && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setShowAudit((v) => !v)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-indigo-700"
                      >
                        <History className="h-3.5 w-3.5" />
                        Audit trail ({activeAns.audits.length})
                      </button>
                      <Button size="sm" onClick={handleSaveAnswer} loading={saving}>
                        <Save className="h-3.5 w-3.5" />
                        Save Changes
                      </Button>
                    </div>
                  )}

                  {isLocked && (
                    <div className="mt-3 flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Finalized on {formatDateTime(script.approved_at)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowAudit((v) => !v)}
                        className="inline-flex items-center gap-1 text-slate-600 hover:text-indigo-700"
                      >
                        <History className="h-3.5 w-3.5" />
                        Audit ({activeAns.audits.length})
                      </button>
                    </div>
                  )}
                </Card>

                {/* Audit History */}
                {showAudit && (
                  <div className="rounded-lg border border-slate-200 bg-white p-3.5">
                    <div className="mb-2 text-xs font-semibold text-slate-700">Modification Audit Trail</div>
                    {activeAns.audits.length === 0 ? (
                      <p className="text-xs text-slate-400">No professor edits recorded for this answer.</p>
                    ) : (
                      <div className="space-y-2">
                        {activeAns.audits.map((au) => (
                          <div key={au.id} className="rounded border border-slate-100 bg-slate-50 px-3 py-2 text-[11.5px]">
                            <div className="flex items-center justify-between font-medium text-slate-700">
                              <span>{au.user_name}</span>
                              <span className="text-slate-400">{formatDateTime(au.created_at)}</span>
                            </div>
                            <div className="mt-1 text-slate-600">
                              Marks: <b>{au.old_marks}</b> → <b>{au.new_marks}</b>
                              {au.old_feedback !== au.new_feedback && " · Feedback updated"}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          ) : null}
        </div>
      </div>

      <ConfirmDialog
        open={confirmApproveOpen}
        title="Approve & Publish Evaluation?"
        description={`You are approving ${script.student_name}'s script with a total score of ${formatMarks(script.total_final_marks)} / ${formatMarks(script.max_marks)}. Once approved, the script is locked and becomes visible to the student along with the AI Tutor.`}
        confirmLabel="Approve & Lock"
        confirmVariant="success"
        loading={approving}
        onConfirm={handleApprove}
        onCancel={() => setConfirmApproveOpen(false)}
      />
    </div>
  );
}
