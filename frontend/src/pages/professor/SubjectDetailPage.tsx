import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, FileText, Pencil, Plus, Trash2, Users } from "lucide-react";
import { api } from "../../api";
import type { SubjectDetail } from "../../types";
import { CreateExamModal } from "../../components/CreateExamModal";
import { SubjectModal } from "../../components/SubjectModal";
import { StatusBadge } from "../../components/StatusBadge";
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  PageHeader,
  Skeleton,
} from "../../components/ui/primitives";

export default function SubjectDetailPage() {
  const { id } = useParams<{ id: string }>();
  const subjectId = Number(id);
  const navigate = useNavigate();

  const [subject, setSubject] = useState<SubjectDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [examOpen, setExamOpen] = useState(false);
  const [deleteStep, setDeleteStep] = useState<0 | 1 | 2>(0);
  const [deleting, setDeleting] = useState(false);

  const handleConfirmDelete = async () => {
    if (!subject) return;
    if (deleteStep === 1 && subject.exams.length > 0) {
      setDeleteStep(2);
      return;
    }
    setDeleting(true);
    setError(null);
    try {
      await api.deleteSubject(subject.id);
      navigate("/professor/subjects", { replace: true });
    } catch (err: any) {
      setError(err?.message || "Failed to delete subject.");
      setDeleteStep(0);
    } finally {
      setDeleting(false);
    }
  };

  const load = async () => {
    try {
      const data = await api.getSubject(subjectId);
      setSubject(data);
    } catch (err: any) {
      setError(err?.message || "Failed to load subject.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [subjectId]);

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-14" />
        <Skeleton className="h-44" />
      </div>
    );
  }

  if (!subject) {
    return (
      <AlertBanner
        tone="error"
        message={error || "Subject not found."}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          to="/professor/subjects"
          className="mb-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-indigo-600"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Subjects
        </Link>
        <PageHeader
          title={subject.name}
          description={
            [subject.code, subject.description].filter(Boolean).join(" · ") ||
            `${subject.student_count} enrolled students · ${subject.exam_count} exams`
          }
          action={
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setEditOpen(true)}>
                <Pencil className="h-4 w-4" />
                Edit Subject & Students
              </Button>
              <Button onClick={() => setExamOpen(true)}>
                <Plus className="h-4 w-4" />
                Create Exam
              </Button>
              <Button variant="destructive" onClick={() => setDeleteStep(1)}>
                <Trash2 className="h-4 w-4" />
                Delete Subject
              </Button>
            </div>
          }
        />
      </div>

      {error && <AlertBanner tone="error" message={error} onClose={() => setError(null)} />}

      {/* Enrolled Students */}
      <Card className="p-5">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-indigo-600" />
            <h2 className="font-display text-sm font-bold text-slate-900">
              Enrolled Students ({subject.students.length})
            </h2>
          </div>
          <Button variant="ghost" size="sm" onClick={() => setEditOpen(true)}>
            Manage
          </Button>
        </div>

        {!subject.students.length ? (
          <p className="text-xs text-slate-500">
            No students enrolled yet. Click <strong>Edit Subject &amp; Students</strong> to add students.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {subject.students.map((s) => (
              <div
                key={s.id}
                className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs"
              >
                <span className="font-semibold text-slate-900">{s.name}</span>
                {s.class_name && <Badge tone="info">{s.class_name}</Badge>}
                {s.roll_number && (
                  <span className="text-[11px] text-slate-500">{s.roll_number}</span>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Exams in Subject */}
      <div className="space-y-3">
        <h2 className="font-display text-sm font-bold text-slate-900">
          Examinations in {subject.name} ({subject.exams.length})
        </h2>

        {!subject.exams.length ? (
          <EmptyState
            icon={FileText}
            title="No exams in this subject yet"
            description="Create an examination inside this subject by uploading the question paper and answer key (with rubrics)."
            action={
              <Button onClick={() => setExamOpen(true)}>
                <Plus className="h-4 w-4" />
                Create Exam
              </Button>
            }
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {subject.exams.map((exam) => (
              <Card
                key={exam.id}
                className="flex flex-col justify-between p-5 transition-all hover:border-indigo-200 hover:shadow-soft"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-display text-base font-bold text-slate-900">
                      {exam.title}
                    </h3>
                    <StatusBadge status={exam.status} />
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Badge tone={exam.is_confirmed ? "success" : "warning"}>
                      {exam.is_confirmed ? "Rubrics Confirmed" : "Pending Confirmation"}
                    </Badge>
                    {exam.needs_review_count > 0 && (
                      <Badge tone="warning">{exam.needs_review_count} Needs Review</Badge>
                    )}
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-3 text-center text-xs">
                    <div>
                      <div className="font-bold text-slate-900">{exam.question_count}</div>
                      <div className="text-[11px] text-slate-500">Questions</div>
                    </div>
                    <div>
                      <div className="font-bold text-slate-900">{exam.total_marks}</div>
                      <div className="text-[11px] text-slate-500">Max Marks</div>
                    </div>
                    <div>
                      <div className="font-bold text-slate-900">{exam.script_count}</div>
                      <div className="text-[11px] text-slate-500">Scripts</div>
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex justify-end border-t border-slate-100 pt-3">
                  <Link
                    to={`/professor/exams/${exam.id}`}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                  >
                    Open Examination <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      <SubjectModal
        open={editOpen}
        existing={subject}
        onClose={() => setEditOpen(false)}
        onSaved={(updated) => {
          setSubject(updated);
          setEditOpen(false);
        }}
      />

      <CreateExamModal
        open={examOpen}
        subjectId={subject.id}
        subjectName={subject.name}
        onClose={() => setExamOpen(false)}
        onCreated={(created) => {
          setExamOpen(false);
          navigate(`/professor/exams/${created.id}`);
        }}
      />

      <ConfirmDialog
        open={deleteStep === 1}
        title={`Delete "${subject.name}"?`}
        description={
          subject.exams.length > 0
            ? `This subject has ${subject.exams.length} examination(s). Click Continue to confirm deleting the subject and all its exams and scripts.`
            : "This will permanently delete the subject and its student enrollments."
        }
        confirmLabel={subject.exams.length > 0 ? "Continue" : "Delete Subject"}
        confirmVariant="destructive"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteStep(0)}
      />

      <ConfirmDialog
        open={deleteStep === 2}
        title="Confirm Permanent Deletion of Subject & Exams"
        description={`Final confirmation: "${subject.name}" contains ${subject.exams.length} examination(s). Deleting it will permanently erase all exams, student scripts, marks, and tutor history under this subject.`}
        confirmLabel="Yes, Delete Subject & All Exams"
        confirmVariant="destructive"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteStep(0)}
      />
    </div>
  );
}
