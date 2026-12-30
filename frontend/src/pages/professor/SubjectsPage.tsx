import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, BookOpen, FileText, Pencil, Plus, Trash2, Users } from "lucide-react";
import { api } from "../../api";
import type { SubjectDetail, SubjectSummary } from "../../types";
import { SubjectModal } from "../../components/SubjectModal";
import {
  AlertBanner,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  PageHeader,
  Skeleton,
} from "../../components/ui/primitives";

export default function SubjectsPage() {
  const navigate = useNavigate();
  const [subjects, setSubjects] = useState<SubjectSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SubjectDetail | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SubjectSummary | null>(null);
  const [deleteStep, setDeleteStep] = useState<0 | 1 | 2>(0);
  const [deleting, setDeleting] = useState(false);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    if (deleteStep === 1 && deleteTarget.exam_count > 0) {
      setDeleteStep(2);
      return;
    }
    setDeleting(true);
    setError(null);
    try {
      await api.deleteSubject(deleteTarget.id);
      setSubjects((prev) => prev.filter((s) => s.id !== deleteTarget.id));
      setDeleteStep(0);
      setDeleteTarget(null);
    } catch (err: any) {
      setError(err?.message || "Failed to delete subject.");
      setDeleteStep(0);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const load = async () => {
    try {
      const list = await api.listSubjects();
      setSubjects(list);
    } catch (err: any) {
      setError(err?.message || "Failed to load subjects.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const openEdit = async (e: React.MouseEvent, id: number) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      const detail = await api.getSubject(id);
      setEditing(detail);
      setModalOpen(true);
    } catch (err: any) {
      setError(err?.message || "Failed to load subject details.");
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Subjects"
        description="Create subjects you handle, manage enrolled students, and create exams inside each subject."
        action={
          <Button
            onClick={() => {
              setEditing(null);
              setModalOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            Create Subject
          </Button>
        }
      />

      {error && <AlertBanner tone="error" message={error} onClose={() => setError(null)} />}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Skeleton className="h-36" />
          <Skeleton className="h-36" />
        </div>
      ) : !subjects.length ? (
        <EmptyState
          icon={BookOpen}
          title="No subjects yet"
          description="Create a subject first and enroll your students. Then you can create exams inside that subject."
          action={
            <Button
              onClick={() => {
                setEditing(null);
                setModalOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              Create Subject
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {subjects.map((subj) => (
            <Card
              key={subj.id}
              className="flex flex-col justify-between p-5 transition-all hover:border-indigo-200 hover:shadow-soft"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display text-base font-bold text-slate-900">
                      {subj.name}
                    </h3>
                    {subj.code && (
                      <p className="mt-0.5 text-xs font-medium text-indigo-600">{subj.code}</p>
                    )}
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={(e) => openEdit(e, subj.id)}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit
                  </Button>
                </div>

                {subj.description && (
                  <p className="mt-2 line-clamp-2 text-xs text-slate-500">
                    {subj.description}
                  </p>
                )}

                <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1.5">
                    <Users className="h-3.5 w-3.5 text-slate-400" />
                    <strong className="text-slate-900">{subj.student_count}</strong> students
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <FileText className="h-3.5 w-3.5 text-slate-400" />
                    <strong className="text-slate-900">{subj.exam_count}</strong> exams
                  </span>
                </div>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => {
                    setDeleteTarget(subj);
                    setDeleteStep(1);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:text-rose-700"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
                <Link
                  to={`/professor/subjects/${subj.id}`}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                >
                  Open Subject & Exams <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </Card>
          ))}
        </div>
      )}

      <SubjectModal
        open={modalOpen}
        existing={editing}
        onClose={() => {
          setModalOpen(false);
          setEditing(null);
        }}
        onSaved={(saved) => {
          setModalOpen(false);
          setEditing(null);
          if (editing) {
            load();
          } else {
            navigate(`/professor/subjects/${saved.id}`);
          }
        }}
      />

      <ConfirmDialog
        open={deleteStep === 1 && !!deleteTarget}
        title={`Delete "${deleteTarget?.name || ""}"?`}
        description={
          (deleteTarget?.exam_count || 0) > 0
            ? `This subject has ${deleteTarget?.exam_count} examination(s). Click Continue to confirm deleting the subject and all its exams and scripts.`
            : "This will permanently delete the subject and its student enrollments."
        }
        confirmLabel={(deleteTarget?.exam_count || 0) > 0 ? "Continue" : "Delete Subject"}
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
        title="Confirm Permanent Deletion of Subject & Exams"
        description={`Final confirmation: "${deleteTarget?.name || ""}" contains ${deleteTarget?.exam_count} examination(s). Deleting it will permanently erase all exams, student scripts, marks, and tutor history under this subject.`}
        confirmLabel="Yes, Delete Subject & All Exams"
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
