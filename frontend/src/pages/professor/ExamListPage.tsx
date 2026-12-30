import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, FileText, Plus, Trash2 } from "lucide-react";
import { api } from "../../api";
import { formatDate, formatMarks } from "../../lib/utils";
import type { ExamSummary } from "../../types";
import { CreateExamModal } from "../../components/CreateExamModal";
import { StatusBadge } from "../../components/StatusBadge";
import { AlertBanner, Button, Card, ConfirmDialog, EmptyState, Skeleton } from "../../components/ui/primitives";

export default function ExamListPage() {
  const navigate = useNavigate();
  const [exams, setExams] = useState<ExamSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ExamSummary | null>(null);
  const [deleteStep, setDeleteStep] = useState<0 | 1 | 2>(0);
  const [deleting, setDeleting] = useState(false);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    if (deleteStep === 1 && deleteTarget.script_count > 0) {
      setDeleteStep(2);
      return;
    }
    setDeleting(true);
    setError(null);
    try {
      await api.deleteExam(deleteTarget.id);
      setExams((prev) => prev.filter((e) => e.id !== deleteTarget.id));
      setDeleteStep(0);
      setDeleteTarget(null);
    } catch (e: any) {
      setError(e?.message || "Failed to delete examination.");
      setDeleteStep(0);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  useEffect(() => {
    api
      .listExams()
      .then(setExams)
      .catch((e) => setError(e?.message || "Failed to load examinations."))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">Examinations</h1>
          <p className="mt-1 text-sm text-slate-500">All examinations created under your professor account.</p>
        </div>
        <Button onClick={() => setModalOpen(true)}>
          <Plus className="h-4 w-4" />
          New Examination
        </Button>
      </div>

      {error && <AlertBanner tone="error" message={error} onClose={() => setError(null)} />}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Skeleton className="h-36" />
          <Skeleton className="h-36" />
        </div>
      ) : !exams.length ? (
        <EmptyState
          icon={FileText}
          title="No examinations found"
          description="Create your first examination by uploading a question paper and answer key (with rubrics)."
          action={<Button onClick={() => setModalOpen(true)}>Create Examination</Button>}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {exams.map((exam) => (
            <Card key={exam.id} className="flex flex-col justify-between p-5 transition-all hover:border-indigo-200 hover:shadow-soft">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display text-base font-bold text-slate-900">{exam.title}</h3>
                    <p className="mt-0.5 text-xs text-slate-500">{exam.subject}</p>
                  </div>
                  <StatusBadge status={exam.status} />
                </div>
                <div className="mt-4 flex flex-wrap gap-3 text-xs text-slate-600">
                  <span>{exam.question_count} Questions</span>
                  <span>·</span>
                  <span>{formatMarks(exam.total_marks)} Max Marks</span>
                  <span>·</span>
                  <span>{exam.script_count} Scripts</span>
                  {exam.is_confirmed ? (
                    <span className="font-semibold text-indigo-600">· Rubrics Confirmed</span>
                  ) : (
                    <span className="font-semibold text-amber-600">· Confirmation Pending</span>
                  )}
                </div>
              </div>
              <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-3">
                <span className="text-[11px] text-slate-400">Created {formatDate(exam.created_at)}</span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteTarget(exam);
                      setDeleteStep(1);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:text-rose-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                  <Link
                    to={`/professor/exams/${exam.id}`}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                  >
                    Manage Exam
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <CreateExamModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onCreated={(exam) => {
          setModalOpen(false);
          navigate(`/professor/exams/${exam.id}`);
        }}
      />

      <ConfirmDialog
        open={deleteStep === 1 && !!deleteTarget}
        title={`Delete "${deleteTarget?.title || ""}"?`}
        description={
          (deleteTarget?.script_count || 0) > 0
            ? `This examination currently has ${deleteTarget?.script_count} uploaded answer script(s). Click Continue to confirm deleting all scripts and exam data.`
            : "This will permanently delete the examination, its extracted questions, and uploaded documents."
        }
        confirmLabel={(deleteTarget?.script_count || 0) > 0 ? "Continue" : "Delete Exam"}
        confirmVariant="destructive"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => {
          setDeleteStep(0);
          setDeleteTarget(null);
        }}
      />

      <ConfirmDialog
        open={deleteStep === 2 && !!deleteTarget}
        title="Confirm Permanent Deletion of Scripts"
        description={`Final confirmation: "${deleteTarget?.title || ""}" has ${deleteTarget?.script_count} uploaded answer script(s) with evaluations/grades. Deleting it will permanently erase all student scripts, marks, audits, and tutor history for this exam.`}
        confirmLabel="Yes, Delete Exam & All Scripts"
        confirmVariant="destructive"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => {
          setDeleteStep(0);
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
