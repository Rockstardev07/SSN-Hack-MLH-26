import React, { useEffect, useState } from "react";
import { FileUp, Sparkles, X } from "lucide-react";
import { Link } from "react-router-dom";
import { api } from "../api";
import type { ExamSummary, SubjectSummary } from "../types";
import { AlertBanner, Button, Input, Label, Select } from "./ui/primitives";

function FileField({
  id,
  label,
  file,
  onChange,
  hint,
}: {
  id: string;
  label: string;
  file: File | null;
  onChange: (f: File | null) => void;
  hint: string;
}) {
  const [dragging, setDragging] = useState(false);

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <label
        htmlFor={id}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const dropped = e.dataTransfer.files?.[0];
          if (dropped) onChange(dropped);
        }}
        className={`flex cursor-pointer flex-col gap-2 rounded-lg border border-dashed px-3.5 py-2.5 text-sm transition-all duration-150 ${
          dragging
            ? "border-champagne bg-champagne/15 ring-2 ring-champagne/30"
            : file
              ? "border-forest/45 bg-forest/5"
              : "border-stone bg-ivory/70 hover:border-navy/40 hover:bg-champagne/10"
        }`}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <FileUp className={`h-4 w-4 shrink-0 ${file ? "text-forest" : "text-navy"}`} />
            <span className="truncate text-xs font-medium text-ink">
              {file ? file.name : dragging ? "Drop file here..." : hint}
            </span>
          </div>
          <span className="shrink-0 rounded-md border border-stone bg-paper px-2 py-0.5 text-[11px] font-medium text-ink">
            {file ? "Change" : "Browse"}
          </span>
        </div>
        {file && (
          <div className="h-1 w-full overflow-hidden rounded-full bg-stone/60">
            <div className="h-full w-full rounded-full bg-forest transition-[width] duration-200" />
          </div>
        )}
      </label>
      <input
        id={id}
        type="file"
        accept=".pdf,.png,.jpg,.jpeg,.webp,.txt"
        className="hidden"
        onChange={(e) => onChange(e.target.files?.[0] || null)}
      />
    </div>
  );
}

export function CreateExamModal({
  open,
  onClose,
  onCreated,
  subjectId,
  subjectName,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (exam: ExamSummary) => void;
  subjectId?: number;
  subjectName?: string;
}) {
  const [title, setTitle] = useState("");
  const [subjects, setSubjects] = useState<SubjectSummary[]>([]);
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(
    subjectId ? String(subjectId) : ""
  );
  const [loadingSubjects, setLoadingSubjects] = useState(false);
  const [qp, setQp] = useState<File | null>(null);
  const [keyFile, setKeyFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (subjectId) {
      setSelectedSubjectId(String(subjectId));
      return;
    }
    setLoadingSubjects(true);
    api
      .listSubjects()
      .then((list) => {
        setSubjects(list);
        if (list.length > 0 && !selectedSubjectId) {
          setSelectedSubjectId(String(list[0].id));
        }
      })
      .catch(() => setSubjects([]))
      .finally(() => setLoadingSubjects(false));
  }, [open, subjectId]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const chosenSubjectId = subjectId ? String(subjectId) : selectedSubjectId;
    if (!chosenSubjectId) {
      setError("Please select a subject first (or create one under Subjects).");
      return;
    }
    if (!title.trim()) {
      setError("Please enter the examination title.");
      return;
    }
    if (!qp || !keyFile) {
      setError("Please upload both Question Paper and Answer Key (with rubrics).");
      return;
    }

    const chosenSubject = subjects.find((s) => String(s.id) === chosenSubjectId);
    const fd = new FormData();
    fd.append("title", title.trim());
    fd.append("subject_id", chosenSubjectId);
    fd.append("subject", subjectName || chosenSubject?.name || "");
    fd.append("question_paper", qp);
    fd.append("answer_key", keyFile);
    fd.append("auto_extract", "true");

    setSubmitting(true);
    try {
      const created = await api.createExam(fd);
      setTitle("");
      setQp(null);
      setKeyFile(null);
      onCreated(created);
    } catch (err: any) {
      setError(err?.message || "Failed to create examination.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy/45 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-lg rounded-2xl border border-stone bg-paper shadow-paper">
        <div className="flex items-center justify-between border-b border-stone px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-champagne/40 bg-champagne/15 text-navy">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-navy">
                Create examination
              </h2>
              <p className="text-xs text-ink/65">
                AI will extract questions, expected answers & rubrics for your review.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-ink/60 hover:bg-ivory hover:text-navy"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          {error && <AlertBanner tone="error" message={error} onClose={() => setError(null)} />}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="exam-title">Examination Title</Label>
              <Input
                id="exam-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. DBMS End-Semester Exam"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="exam-subject">Subject</Label>
              {subjectId ? (
                <Input id="exam-subject" value={subjectName || ""} disabled />
              ) : subjects.length > 0 ? (
                <Select
                  id="exam-subject"
                  value={selectedSubjectId}
                  onChange={(e) => setSelectedSubjectId(e.target.value)}
                  required
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={String(s.id)}>
                      {s.name}
                      {s.code ? ` (${s.code})` : ""}
                    </option>
                  ))}
                </Select>
              ) : (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11.5px] text-amber-800">
                  {loadingSubjects ? (
                    "Loading subjects..."
                  ) : (
                    <>
                      No subjects yet.{" "}
                      <Link
                        to="/professor/subjects"
                        onClick={onClose}
                        className="font-semibold underline"
                      >
                        Create a subject first
                      </Link>
                      .
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          <FileField
            id="qp-file"
            label="Question Paper (PDF / Image / TXT)"
            file={qp}
            onChange={setQp}
            hint="Upload question paper document..."
          />
          <FileField
            id="key-file"
            label="Answer Key & Rubrics (Confidential — Professor Only)"
            file={keyFile}
            onChange={setKeyFile}
            hint="Upload answer key with rubrics..."
          />

          <div className="rounded-lg border border-champagne/40 bg-champagne/15 px-3.5 py-2.5 text-[11.5px] text-navy">
            Student scripts cannot be uploaded until extraction completes and you confirm the extracted questions and rubrics.
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" loading={submitting}>
              <Sparkles className="h-4 w-4" />
              Create & Extract Rubrics
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
