import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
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
import { formatMarks } from "../../lib/utils";
import type {
  ConsistencyCheckResponse,
  ExamClassAnalytics,
  ExamDetail,
  Question,
  ScriptSummary,
  User,
} from "../../types";
import { StatusBadge } from "../../components/StatusBadge";
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  ConfirmDialog,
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

  // Class filter & class analytics
  const [classFilter, setClassFilter] = useState<string>("ALL");
  const [classAnalytics, setClassAnalytics] = useState<ExamClassAnalytics | null>(null);

  // Delete examination confirmation (0 = closed, 1 = first confirm, 2 = second confirm when scripts exist)
  const [deleteStep, setDeleteStep] = useState<0 | 1 | 2>(0);
  const [deletingExam, setDeletingExam] = useState(false);

  // Delete script confirmation
  const [deleteScriptTarget, setDeleteScriptTarget] = useState<ScriptSummary | null>(null);
  const [deleteScriptStep, setDeleteScriptStep] = useState<0 | 1 | 2>(0);
  const [deletingScript, setDeletingScript] = useState(false);

  const loadExam = useCallback(async (quiet = false) => {
    try {
      if (!quiet) setLoading(true);
      const data = await api.getExam(examId);
      setExam(data);
      if (!quiet || data.questions.length !== questionsDraft.length) {
        setQuestionsDraft(data.questions.map((q) => ({ ...q, rubric: q.rubric || [] })));
      }
      api.examClassAnalytics(examId).then(setClassAnalytics).catch(() => {});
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

  const handleConfirmDelete = async () => {
    if (!exam) return;
    if (deleteStep === 1 && exam.scripts.length > 0) {
      setDeleteStep(2);
      return;
    }
    setDeletingExam(true);
    setMessage(null);
    try {
      await api.deleteExam(exam.id);
      navigate("/professor/exams", { replace: true });
    } catch (err: any) {
      setMessage({ tone: "error", text: err?.message || "Failed to delete examination." });
      setDeleteStep(0);
    } finally {
      setDeletingExam(false);
    }
  };

  const handleConfirmDeleteScript = async () => {
    if (!deleteScriptTarget) return;
    if (deleteScriptStep === 1 && deleteScriptTarget.status === "approved") {
      setDeleteScriptStep(2);
      return;
    }
    setDeletingScript(true);
    setMessage(null);
    try {
      await api.deleteScript(deleteScriptTarget.id);
      setMessage({ tone: "success", text: `Deleted answer script for ${deleteScriptTarget.student_name}.` });
      setDeleteScriptStep(0);
      setDeleteScriptTarget(null);
      await loadExam(true);
    } catch (err: any) {
      setMessage({ tone: "error", text: err?.message || "Failed to delete answer script." });
      setDeleteScriptStep(0);
      setDeleteScriptTarget(null);
    } finally {
      setDeletingScript(false);
    }
  };

  const uploadedStudentIds = new Set((exam?.scripts || []).map((s) => s.student_id));
  const availableClasses = Array.from(
    new Set([
      ...students.map((s) => s.class_name).filter((c): c is string => Boolean(c)),
      ...(exam?.scripts || []).map((s) => s.class_name).filter((c): c is string => Boolean(c)),
    ])
  ).sort();
  const availableStudents = students.filter(
    (s) =>
      !uploadedStudentIds.has(s.id) &&
      (classFilter === "ALL" || s.class_name === classFilter)
  );
  const filteredScripts = (exam?.scripts || []).filter(
    (s) => classFilter === "ALL" || s.class_name === classFilter
  );

  // Keep selectedStudentId & rollNumber synced whenever availableStudents changes (e.g. after upload or class filter)
  useEffect(() => {
    if (!exam) return;
    if (availableStudents.length === 0) {
      if (selectedStudentId !== "") setSelectedStudentId("");
      return;
    }
    const stillAvailable = availableStudents.some((s) => String(s.id) === selectedStudentId);
    if (!stillAvailable) {
      const next = availableStudents[0];
      setSelectedStudentId(String(next.id));
      setRollNumber(next.roll_number || "");
    }
  }, [exam, availableStudents, selectedStudentId]);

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
          <Button variant="destructive" onClick={() => setDeleteStep(1)}>
            <Trash2 className="h-4 w-4" />
            Delete Exam
          </Button>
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

        {/* Class filter (shows only classes present in this exam's subject/scripts) */}
        {availableClasses.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              Filter by Class:
            </span>
            {["ALL", ...availableClasses].map((cls) => (
              <button
                key={cls}
                type="button"
                onClick={() => setClassFilter(cls)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                  classFilter === cls
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {cls === "ALL" ? "All Classes" : cls}
              </button>
            ))}
          </div>
        )}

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
                    {st.name}
                    {st.class_name ? ` [${st.class_name}]` : ""} ({st.email})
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
          {filteredScripts.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500">
              {exam.scripts.length === 0
                ? "No student answer scripts uploaded yet."
                : `No scripts found for class ${classFilter}.`}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">Student</th>
                    <th className="px-4 py-2.5">Class</th>
                    <th className="px-4 py-2.5">Roll No</th>
                    <th className="px-4 py-2.5">Pages</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Marks</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredScripts.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{s.student_name}</div>
                        <div className="text-[11px] text-slate-500">{s.student_email}</div>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {s.class_name ? (
                          <Badge tone="info">{s.class_name}</Badge>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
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
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                            onClick={() => {
                              setDeleteScriptTarget(s);
                              setDeleteScriptStep(1);
                            }}
                            title="Delete uploaded answer script"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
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

      {/* Class Performance Comparison & Weak Topics */}
      {classAnalytics && classAnalytics.classes.length > 0 && (
        <Card className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-indigo-600" />
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Class Performance Comparison &amp; Weak Topics
                </h2>
                <p className="text-xs text-slate-500">
                  Compare average scores across enrolled classes and identify weak topics (&lt;60%) from evaluated papers.
                </p>
              </div>
            </div>
          </div>

          <div className="mt-4 grid gap-5 lg:grid-cols-12">
            <div className="h-56 lg:col-span-5">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={classAnalytics.classes} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="class_name" tick={{ fontSize: 12, fill: "#475569" }} />
                  <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: "#64748b" }} />
                  <Tooltip
                    formatter={(val: any) => [`${val}%`, "Average Score"]}
                    contentStyle={{ fontSize: 12, borderRadius: 8 }}
                  />
                  <Bar dataKey="average_percentage" fill="#4f46e5" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:col-span-7">
              {classAnalytics.classes.map((cls) => (
                <div
                  key={cls.class_name}
                  className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-sm font-bold text-slate-900">
                      {cls.class_name}
                    </span>
                    <Badge tone={cls.evaluated_count > 0 ? "info" : "neutral"}>
                      {cls.evaluated_count > 0 ? `${cls.average_percentage}% avg` : "No evals yet"}
                    </Badge>
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded-lg bg-white p-2.5 text-center text-[11px] ring-1 ring-slate-100">
                    <div>
                      <div className="font-bold text-slate-900">{cls.enrolled_count || cls.script_count}</div>
                      <div className="text-slate-500">Students</div>
                    </div>
                    <div>
                      <div className="font-bold text-slate-900">{cls.evaluated_count}</div>
                      <div className="text-slate-500">Evaluated</div>
                    </div>
                    <div>
                      <div className="font-bold text-slate-900">{cls.approved_count}</div>
                      <div className="text-slate-500">Approved</div>
                    </div>
                  </div>

                  {cls.evaluated_count > 0 && (
                    <div className="text-[11px] text-slate-600">
                      Avg: <strong>{formatMarks(cls.average_marks)}</strong> / {formatMarks(cls.max_marks)} · Range:{" "}
                      <strong>{cls.lowest_percentage}%</strong>–<strong>{cls.highest_percentage}%</strong>
                    </div>
                  )}

                  <div>
                    <div className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-slate-500">
                      Weak Topics (&lt;60%)
                    </div>
                    {cls.weak_topics.length === 0 ? (
                      <p className="text-[11px] text-slate-400">
                        {cls.evaluated_count === 0
                          ? "Evaluate scripts to detect weak topics."
                          : "No weak topics detected!"}
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {cls.weak_topics.map((wt) => (
                          <span
                            key={wt.topic}
                            className="inline-flex items-center gap-1 rounded-md bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-700 ring-1 ring-inset ring-rose-200"
                          >
                            {wt.topic} ({wt.percentage}%)
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </Card>
      )}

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

      <ConfirmDialog
        open={deleteStep === 1}
        title={`Delete "${exam.title}"?`}
        description={
          exam.scripts.length > 0
            ? `This examination currently has ${exam.scripts.length} uploaded answer script(s). Click Continue to confirm deleting all scripts and exam data.`
            : "This will permanently delete the examination, its extracted questions, and uploaded documents."
        }
        confirmLabel={exam.scripts.length > 0 ? "Continue" : "Delete Exam"}
        confirmVariant="destructive"
        loading={deletingExam}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteStep(0)}
      />

      <ConfirmDialog
        open={deleteStep === 2}
        title="Confirm Permanent Deletion of Scripts"
        description={`Final confirmation: "${exam.title}" has ${exam.scripts.length} uploaded answer script(s) with evaluations/grades. Deleting it will permanently erase all student scripts, marks, audits, and tutor history for this exam.`}
        confirmLabel="Yes, Delete Exam & All Scripts"
        confirmVariant="destructive"
        loading={deletingExam}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteStep(0)}
      />

      <ConfirmDialog
        open={deleteScriptStep === 1 && !!deleteScriptTarget}
        title={`Delete ${deleteScriptTarget?.student_name || "student"}'s script?`}
        description={
          deleteScriptTarget?.status === "approved"
            ? "This script has already been approved and released to the student. Click Continue to confirm permanent deletion."
            : "This will permanently delete the uploaded answer script PDF, its transcription, and any AI marks."
        }
        confirmLabel={deleteScriptTarget?.status === "approved" ? "Continue" : "Delete Script"}
        confirmVariant="destructive"
        loading={deletingScript}
        onConfirm={handleConfirmDeleteScript}
        onCancel={() => {
          setDeleteScriptStep(0);
          setDeleteScriptTarget(null);
        }}
      />

      <ConfirmDialog
        open={deleteScriptStep === 2 && !!deleteScriptTarget}
        title="Confirm Deletion of Approved Script"
        description={`Final confirmation: ${deleteScriptTarget?.student_name}'s script is approved (${formatMarks(deleteScriptTarget?.total_marks || 0)} / ${formatMarks(deleteScriptTarget?.max_marks || 0)}). Deleting it will permanently remove the student's official result, audits, and tutor chat.`}
        confirmLabel="Yes, Delete Approved Script"
        confirmVariant="destructive"
        loading={deletingScript}
        onConfirm={handleConfirmDeleteScript}
        onCancel={() => {
          setDeleteScriptStep(0);
          setDeleteScriptTarget(null);
        }}
      />
    </div>
  );
}
