import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FileUp,
  Loader2,
  Lock,
  Play,
  Plus,
  RefreshCw,
  Save,
  Scale,
  Sparkles,
  Trash2,
} from "lucide-react";
import { api } from "../../api";
import { formatMarks } from "../../lib/utils";
import type { ConsistencyCheckResponse, ExamDetail, Question, User } from "../../types";
import { StatusBadge } from "../../components/StatusBadge";
import {
  AlertBanner,
  Button,
  Card,
  EmptyState,
  Input,
  Label,
  Skeleton,
  Textarea,
} from "../../components/ui/primitives";

export default function ExamDetailPage() {
  const { id } = useParams();
  const examId = Number(id);
  const navigate = useNavigate();

  const [exam, setExam] = useState<ExamDetail | null>(null);
  const [students, setStudents] = useState<User[]>([]);
  const [questionsDraft, setQuestionsDraft] = useState<Question[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingQs, setSavingQs] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState<{ tone: "success" | "error" | "info"; text: string } | null>(null);

  // Script upload form
  const [selectedStudentId, setSelectedStudentId] = useState("");
  const [rollNumber, setRollNumber] = useState("");
  const [scriptFile, setScriptFile] = useState<File | null>(null);
  const [uploadingScript, setUploadingScript] = useState(false);

  // Consistency check
  const [checkingConsistency, setCheckingConsistency] = useState(false);
  const [consistency, setConsistency] = useState<ConsistencyCheckResponse | null>(null);

  const loadExam = useCallback(async (quiet = false) => {
    try {
      if (!quiet) setLoading(true);
      const data = await api.getExam(examId);
      setExam(data);
      if (!quiet || data.questions.length !== questionsDraft.length) {
        setQuestionsDraft(data.questions.map((q) => ({ ...q, rubric: q.rubric || [] })));
      }
    } catch (err: any) {
      setMessage({ tone: "error", text: err?.message || "Failed to load examination." });
    } finally {
      if (!quiet) setLoading(false);
    }
  }, [examId, questionsDraft.length]);

  useEffect(() => {
    loadExam(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [examId]);

  useEffect(() => {
    if (!exam) return;
    const fetchStudents = exam.subject_id
      ? api.getSubject(exam.subject_id).then((s) => s.students)
      : api.listStudents();
    fetchStudents
      .then((list) => {
        setStudents(list);
        if (list.length > 0 && !selectedStudentId) {
          setSelectedStudentId(String(list[0].id));
          setRollNumber(list[0].roll_number || "");
        }
      })
      .catch(() => setStudents([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exam?.id, exam?.subject_id]);

  // Poll every 2 seconds while exam or any script is processing
  useEffect(() => {
    if (!exam) return;
    const isProcessing =
      exam.status === "processing" || exam.scripts.some((s) => s.status === "processing");
    if (!isProcessing) return;
    const timer = setInterval(() => {
      api.getExam(examId).then((data) => {
        setExam(data);
        if (exam.status === "processing" && data.status === "ready") {
          setQuestionsDraft(data.questions);
        }
      });
    }, 2000);
    return () => clearInterval(timer);
  }, [exam, examId]);

  const canEditQuestions = !!exam && exam.scripts.length === 0;

  const updateQuestionField = (idx: number, patch: Partial<Question>) => {
    setQuestionsDraft((prev) => prev.map((q, i) => (i === idx ? { ...q, ...patch } : q)));
  };

  const addQuestion = () => {
    setQuestionsDraft((prev) => [
      ...prev,
      {
        number: `Q${prev.length + 1}`,
        text: "",
        max_marks: 5,
        topics: [exam?.subject || "General"],
        expected_answer: "",
        rubric: [{ criterion: "Key concepts & accuracy", max_marks: 5, description: "" }],
        important_concepts: [],
        partial_marking: "",
        subquestions: [],
      },
    ]);
  };

  const removeQuestion = (idx: number) => {
    setQuestionsDraft((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSaveQuestions = async () => {
    setSavingQs(true);
    setMessage(null);
    try {
      const updated = await api.updateQuestions(examId, questionsDraft);
      setQuestionsDraft(updated);
      setMessage({ tone: "success", text: "Questions and rubrics saved. Confirm when ready to enable script uploads." });
      await loadExam(true);
    } catch (err: any) {
      setMessage({ tone: "error", text: err?.message || "Failed to save questions." });
    } finally {
      setSavingQs(false);
    }
  };

  const handleConfirm = async () => {
    setConfirming(true);
    setMessage(null);
    try {
      if (canEditQuestions) {
        await api.updateQuestions(examId, questionsDraft);
      }
      await api.confirmExam(examId);
      setMessage({ tone: "success", text: "Examination confirmed! You can now upload student answer scripts." });
      await loadExam(true);
    } catch (err: any) {
      setMessage({ tone: "error", text: err?.message || "Failed to confirm examination." });
    } finally {
      setConfirming(false);
    }
  };

  const handleRetryExtract = async () => {
    setMessage(null);
    try {
      await api.extractExam(examId);
      setMessage({ tone: "info", text: "Re-running AI extraction..." });
      await loadExam(true);
    } catch (err: any) {
      setMessage({ tone: "error", text: err?.message || "Failed to trigger extraction." });
    }
  };

  const handleUploadScript = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStudentId || !scriptFile) {
      setMessage({ tone: "error", text: "Select a student and choose an answer script PDF/image." });
      return;
    }
    setUploadingScript(true);
    setMessage(null);
    try {
      const fd = new FormData();
      fd.append("student_id", selectedStudentId);
      fd.append("roll_number", rollNumber);
      fd.append("script_file", scriptFile);
      await api.uploadScript(examId, fd);
      setScriptFile(null);
      setMessage({ tone: "success", text: "Answer script uploaded! Click 'Evaluate' to run AI grading." });
      await loadExam(true);
    } catch (err: any) {
      setMessage({ tone: "error", text: err?.message || "Failed to upload answer script." });
    } finally {
      setUploadingScript(false);
    }
  };

  const handleEvaluateScript = async (scriptId: number) => {
    try {
      await api.evaluateScript(scriptId);
      setMessage({ tone: "info", text: "AI evaluation started. Polling progress every 2 seconds..." });
      await loadExam(true);
    } catch (err: any) {
      setMessage({ tone: "error", text: err?.message || "Failed to start evaluation." });
    }
  };

  const handleConsistencyCheck = async () => {
    setCheckingConsistency(true);
    setMessage(null);
    try {
      const res = await api.consistencyCheck(examId);
      setConsistency(res);
    } catch (err: any) {
      setMessage({ tone: "error", text: err?.message || "Consistency check failed." });
    } finally {
      setCheckingConsistency(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (!exam) {
    return (
      <EmptyState
        icon={AlertTriangle}
        title="Examination not found"
        description="It may have been deleted or you do not have permission to view it."
        action={<Button onClick={() => navigate("/professor")}>Back to Dashboard</Button>}
      />
    );
  }

  const uploadedStudentIds = new Set(exam.scripts.map((s) => s.student_id));
  const availableStudents = students.filter((s) => !uploadedStudentIds.has(s.id));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            to="/professor"
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-indigo-600"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Dashboard
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
              {exam.title}
            </h1>
            <StatusBadge status={exam.status} />
            {exam.status === "ready" && (
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                  exam.is_confirmed
                    ? "border-indigo-200 bg-indigo-50 text-indigo-700"
                    : "border-amber-200 bg-amber-50 text-amber-800"
                }`}
              >
                {exam.is_confirmed ? <CheckCircle2 className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
                {exam.is_confirmed ? "Confirmed" : "Awaiting Confirmation"}
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-slate-500">
            {exam.subject} · {exam.question_count} Questions · {formatMarks(exam.total_marks)} Max Marks
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {exam.status === "failed" && (
            <Button variant="outline" onClick={handleRetryExtract}>
              <RefreshCw className="h-4 w-4" />
              Retry Extraction
            </Button>
          )}
          {exam.scripts.length >= 2 && (
            <Button variant="outline" onClick={handleConsistencyCheck} loading={checkingConsistency}>
              <Scale className="h-4 w-4" />
              Run Consistency Check
            </Button>
          )}
        </div>
      </div>

      {message && (
        <AlertBanner
          tone={message.tone}
          message={message.text}
          onClose={() => setMessage(null)}
        />
      )}

      {exam.status === "processing" && (
        <Card className="flex items-center gap-3 border-indigo-200 bg-indigo-50/70 p-4 text-sm text-indigo-900">
          <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
          <div>
            <div className="font-semibold">Extracting questions, expected answers & rubrics...</div>
            <div className="text-xs text-indigo-700">This page automatically refreshes every 2 seconds.</div>
          </div>
        </Card>
      )}

      {exam.status === "failed" && exam.error && (
        <AlertBanner tone="error" message={`Extraction failed: ${exam.error}`} />
      )}

      {/* Consistency Check Results */}
      {consistency && (
        <Card className="border-amber-200 bg-amber-50/40 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Scale className="h-4 w-4 text-amber-700" />
              <h2 className="text-sm font-semibold text-slate-900">
                Consistency Check Results ({consistency.flags.length} flag{consistency.flags.length === 1 ? "" : "s"} from {consistency.checked_pairs} pairs)
              </h2>
            </div>
            <span className="text-[11px] font-medium text-amber-800">
              Flags only — marks are never changed automatically
            </span>
          </div>
          {consistency.flags.length === 0 ? (
            <p className="mt-2 text-xs text-slate-600">
              No significant marking inconsistencies detected between similar student answers.
            </p>
          ) : (
            <div className="mt-3 space-y-3">
              {consistency.flags.map((flag, i) => (
                <div key={i} className="rounded-lg border border-amber-200 bg-white p-3.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-semibold text-slate-900">
                      {flag.question_number} · {flag.student_a_name} ({formatMarks(flag.marks_a)}) vs{" "}
                      {flag.student_b_name} ({formatMarks(flag.marks_b)})
                    </div>
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10.5px] font-semibold capitalize text-amber-800">
                      {flag.similarity_indication} similarity
                    </span>
                  </div>
                  <p className="mt-1.5 text-slate-600">{flag.reason}</p>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    <Link
                      to={`/professor/scripts/${flag.script_a_id}`}
                      className="rounded-md bg-slate-50 p-2 hover:bg-indigo-50"
                    >
                      <span className="font-semibold text-slate-700">{flag.student_a_name}:</span>{" "}
                      <span className="text-slate-500">{flag.excerpt_a}...</span>
                    </Link>
                    <Link
                      to={`/professor/scripts/${flag.script_b_id}`}
                      className="rounded-md bg-slate-50 p-2 hover:bg-indigo-50"
                    >
                      <span className="font-semibold text-slate-700">{flag.student_b_name}:</span>{" "}
                      <span className="text-slate-500">{flag.excerpt_b}...</span>
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* Answer Scripts Panel */}
      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">Student Answer Scripts</h2>
            <p className="text-xs text-slate-500">
              {exam.is_confirmed
                ? "Upload scanned answer booklets and trigger AI evaluation."
                : "Confirm the extracted questions & rubrics below before uploading scripts."}
            </p>
          </div>
          {!exam.is_confirmed && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
              <Lock className="h-3.5 w-3.5" />
              Locked until confirmed
            </span>
          )}
        </div>

        {/* Upload Form */}
        {exam.status === "ready" && exam.is_confirmed && (
          <form onSubmit={handleUploadScript} className="mt-4 grid gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 md:grid-cols-4 md:items-end">
            <div className="space-y-1.5">
              <Label>Student</Label>
              <select
                value={selectedStudentId}
                onChange={(e) => {
                  setSelectedStudentId(e.target.value);
                  const st = students.find((s) => String(s.id) === e.target.value);
                  if (st?.roll_number) setRollNumber(st.roll_number);
                }}
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              >
                {availableStudents.length === 0 && <option value="">All students uploaded</option>}
                {availableStudents.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.name} ({st.email})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>Roll Number</Label>
              <Input
                value={rollNumber}
                onChange={(e) => setRollNumber(e.target.value)}
                placeholder="e.g. CS24-101"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Answer Script PDF / Image</Label>
              <Input
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.webp"
                onChange={(e) => setScriptFile(e.target.files?.[0] || null)}
                className="pt-1.5 text-xs"
              />
            </div>
            <Button
              type="submit"
              loading={uploadingScript}
              disabled={!availableStudents.length || !scriptFile}
            >
              <FileUp className="h-4 w-4" />
              Upload Script
            </Button>
          </form>
        )}

        {/* Scripts Table */}
        <div className="mt-4">
          {exam.scripts.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500">
              No student answer scripts uploaded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">Student</th>
                    <th className="px-4 py-2.5">Roll No</th>
                    <th className="px-4 py-2.5">Pages</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Marks</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {exam.scripts.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{s.student_name}</div>
                        <div className="text-[11px] text-slate-500">{s.student_email}</div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">{s.roll_number || "—"}</td>
                      <td className="px-4 py-3 text-xs text-slate-600">{s.page_count}</td>
                      <td className="px-4 py-3">
                        <StatusBadge status={s.status} />
                        {s.needs_review_answers > 0 && s.status === "needs_review" && (
                          <div className="mt-1 text-[10.5px] font-medium text-amber-700">
                            {s.needs_review_answers} flagged answer{s.needs_review_answers > 1 ? "s" : ""}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs font-semibold text-slate-800">
                        {s.status === "uploaded" || s.status === "processing"
                          ? "—"
                          : `${formatMarks(s.total_marks)} / ${formatMarks(s.max_marks)}`}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          {(s.status === "uploaded" || s.status === "failed") && (
                            <Button
                              size="sm"
                              variant={s.status === "failed" ? "outline" : "default"}
                              onClick={() => handleEvaluateScript(s.id)}
                            >
                              {s.status === "failed" ? (
                                <RefreshCw className="h-3.5 w-3.5" />
                              ) : (
                                <Play className="h-3.5 w-3.5" />
                              )}
                              {s.status === "failed" ? "Retry" : "Evaluate"}
                            </Button>
                          )}
                          <Link to={`/professor/scripts/${s.id}`}>
                            <Button size="sm" variant="outline">
                              {s.status === "approved" ? "View" : "Open Workspace"}
                              <ArrowRight className="h-3.5 w-3.5" />
                            </Button>
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Card>

      {/* Questions & Rubrics Review / Editor */}
      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Extracted Questions & Rubrics
            </h2>
            <p className="text-xs text-slate-500">
              {canEditQuestions
                ? "Review, edit marks, expected answers, or topics before confirming."
                : "Questions are locked because answer scripts have already been uploaded."}
            </p>
          </div>
          {canEditQuestions && exam.status === "ready" && (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" onClick={addQuestion}>
                <Plus className="h-3.5 w-3.5" />
                Add Question
              </Button>
              <Button variant="outline" size="sm" onClick={handleSaveQuestions} loading={savingQs}>
                <Save className="h-3.5 w-3.5" />
                Save Changes
              </Button>
              <Button size="sm" variant="success" onClick={handleConfirm} loading={confirming}>
                <Sparkles className="h-3.5 w-3.5" />
                Confirm Examination
              </Button>
            </div>
          )}
        </div>

        <div className="mt-4 space-y-4">
          {questionsDraft.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              No questions extracted yet.
            </div>
          ) : (
            questionsDraft.map((q, idx) => (
              <div
                key={q.id || `new-${idx}`}
                className="rounded-xl border border-slate-200 bg-slate-50/40 p-4"
              >
                <div className="flex flex-wrap items-center gap-3">
                  <div className="w-24">
                    <Label>Number</Label>
                    <Input
                      disabled={!canEditQuestions}
                      value={q.number}
                      onChange={(e) => updateQuestionField(idx, { number: e.target.value })}
                      className="mt-1 font-semibold"
                    />
                  </div>
                  <div className="w-28">
                    <Label>Max Marks</Label>
                    <Input
                      disabled={!canEditQuestions}
                      type="number"
                      step="0.5"
                      min="0.5"
                      value={q.max_marks}
                      onChange={(e) =>
                        updateQuestionField(idx, { max_marks: parseFloat(e.target.value) || 0.5 })
                      }
                      className="mt-1"
                    />
                  </div>
                  <div className="min-w-[180px] flex-1">
                    <Label>Topics (comma-separated)</Label>
                    <Input
                      disabled={!canEditQuestions}
                      value={(q.topics || []).join(", ")}
                      onChange={(e) =>
                        updateQuestionField(idx, {
                          topics: e.target.value.split(",").map((t) => t.trim()).filter(Boolean),
                        })
                      }
                      className="mt-1"
                    />
                  </div>
                  {canEditQuestions && (
                    <button
                      onClick={() => removeQuestion(idx)}
                      className="mt-5 rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      title="Remove question"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>

                <div className="mt-3 grid gap-3 lg:grid-cols-2">
                  <div>
                    <Label>Question Text</Label>
                    <Textarea
                      disabled={!canEditQuestions}
                      value={q.text}
                      onChange={(e) => updateQuestionField(idx, { text: e.target.value })}
                      className="mt-1 min-h-[72px]"
                    />
                  </div>
                  <div>
                    <Label>Expected Answer (Confidential)</Label>
                    <Textarea
                      disabled={!canEditQuestions}
                      value={q.expected_answer}
                      onChange={(e) => updateQuestionField(idx, { expected_answer: e.target.value })}
                      className="mt-1 min-h-[72px]"
                    />
                  </div>
                </div>

                {q.rubric?.length > 0 && (
                  <div className="mt-3">
                    <Label>Marking Rubric Criteria</Label>
                    <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
                      {q.rubric.map((r, rIdx) => (
                        <div
                          key={rIdx}
                          className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-800">{r.criterion}</div>
                            {r.description && <div className="text-[11px] text-slate-500">{r.description}</div>}
                          </div>
                          <span className="shrink-0 rounded-md bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-700">
                            {formatMarks(r.max_marks)}m
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </Card>
    </div>
  );
}
