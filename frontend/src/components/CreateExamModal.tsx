import React, { useState } from "react";
import { FileUp, Sparkles, X } from "lucide-react";
import { api } from "../api";
import type { ExamSummary } from "../types";
import { AlertBanner, Button, Input, Label } from "./ui/primitives";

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
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <label
        htmlFor={id}
        className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-dashed border-slate-300 bg-slate-50/70 px-3.5 py-2.5 text-sm transition-colors hover:border-indigo-400 hover:bg-indigo-50/30"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <FileUp className="h-4 w-4 shrink-0 text-indigo-600" />
          <span className="truncate text-xs font-medium text-slate-700">
            {file ? file.name : hint}
          </span>
        </div>
        <span className="shrink-0 rounded-md bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 ring-1 ring-slate-200">
          Browse
        </span>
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
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (exam: ExamSummary) => void;
}) {
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [qp, setQp] = useState<File | null>(null);
  const [keyFile, setKeyFile] = useState<File | null>(null);
  const [scheme, setScheme] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!title.trim() || !subject.trim()) {
      setError("Please enter both examination title and subject.");
      return;
    }
    if (!qp || !keyFile || !scheme) {
      setError("Please upload Question Paper, Answer Key, and Marking Scheme.");
      return;
    }

    const fd = new FormData();
    fd.append("title", title.trim());
    fd.append("subject", subject.trim());
    fd.append("question_paper", qp);
    fd.append("answer_key", keyFile);
    fd.append("marking_scheme", scheme);
    fd.append("auto_extract", "true");

    setSubmitting(true);
    try {
      const created = await api.createExam(fd);
      setTitle("");
      setSubject("");
      setQp(null);
      setKeyFile(null);
      setScheme(null);
      onCreated(created);
    } catch (err: any) {
      setError(err?.message || "Failed to create examination.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Create Examination
              </h2>
              <p className="text-xs text-slate-500">
                AI will extract questions, expected answers & rubrics for your review.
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
              <Input
                id="exam-subject"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="e.g. Database Systems"
                required
              />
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
            label="Answer Key (Confidential — Professor Only)"
            file={keyFile}
            onChange={setKeyFile}
            hint="Upload answer key document..."
          />
          <FileField
            id="scheme-file"
            label="Marking Scheme & Rubric"
            file={scheme}
            onChange={setScheme}
            hint="Upload marking scheme document..."
          />

          <div className="rounded-lg bg-indigo-50/70 px-3.5 py-2.5 text-[11.5px] text-indigo-800">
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
