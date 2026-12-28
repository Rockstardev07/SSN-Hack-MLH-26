import React, { useEffect, useState } from "react";
import { BookOpen, Search, Users, X } from "lucide-react";
import { api } from "../api";
import { AVAILABLE_CLASSES, type SubjectDetail, type User } from "../types";
import { AlertBanner, Badge, Button, Input, Label, Textarea } from "./ui/primitives";

export function SubjectModal({
  open,
  onClose,
  onSaved,
  existing,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: (subject: SubjectDetail) => void;
  existing?: SubjectDetail | null;
}) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [description, setDescription] = useState("");
  const [allStudents, setAllStudents] = useState<User[]>([]);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [classFilter, setClassFilter] = useState<string>("ALL");
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSearch("");
    setName(existing?.name || "");
    setCode(existing?.code || "");
    setDescription(existing?.description || "");
    setSelectedIds(existing?.students?.map((s) => s.id) || []);

    api
      .listStudents()
      .then((list) => setAllStudents(list))
      .catch(() => setAllStudents([]));
  }, [open, existing]);

  if (!open) return null;

  const toggleStudent = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleClass = (cls: string) => {
    const classStudentIds = allStudents
      .filter((s) => s.class_name === cls)
      .map((s) => s.id);
    if (!classStudentIds.length) return;
    const allSelected = classStudentIds.every((id) => selectedIds.includes(id));
    setSelectedIds((prev) =>
      allSelected
        ? prev.filter((id) => !classStudentIds.includes(id))
        : Array.from(new Set([...prev, ...classStudentIds]))
    );
  };

  const filtered = allStudents.filter((s) => {
    if (classFilter !== "ALL" && s.class_name !== classFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      s.name.toLowerCase().includes(q) ||
      s.email.toLowerCase().includes(q) ||
      (s.roll_number || "").toLowerCase().includes(q) ||
      (s.class_name || "").toLowerCase().includes(q)
    );
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError("Please enter a subject name.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        code: code.trim() || undefined,
        description: description.trim() || undefined,
        student_ids: selectedIds,
      };
      const saved = existing
        ? await api.updateSubject(existing.id, payload)
        : await api.createSubject(payload);
      onSaved(saved);
    } catch (err: any) {
      setError(err?.message || "Failed to save subject.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <BookOpen className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                {existing ? "Edit Subject" : "Create Subject"}
              </h2>
              <p className="text-xs text-slate-500">
                Manage subject details and enrolled students under you.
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

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="subj-name">Subject Name</Label>
              <Input
                id="subj-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Cybersecurity"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="subj-code">Code (optional)</Label>
              <Input
                id="subj-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="e.g. CS3699T"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="subj-desc">Description (optional)</Label>
            <Textarea
              id="subj-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short description of the course or semester batch..."
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5 text-indigo-600" />
                Enrolled Students ({selectedIds.length})
              </Label>
              {allStudents.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setSelectedIds(
                      selectedIds.length === allStudents.length
                        ? []
                        : allStudents.map((s) => s.id)
                    )
                  }
                  className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-700"
                >
                  {selectedIds.length === allStudents.length ? "Clear all" : "Select all"}
                </button>
              )}
            </div>

            {/* Bulk class add/remove buttons */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-slate-500">Add by class:</span>
              {AVAILABLE_CLASSES.map((cls) => {
                const clsIds = allStudents
                  .filter((s) => s.class_name === cls)
                  .map((s) => s.id);
                const allSelected =
                  clsIds.length > 0 && clsIds.every((id) => selectedIds.includes(id));
                return (
                  <button
                    key={cls}
                    type="button"
                    disabled={clsIds.length === 0}
                    onClick={() => toggleClass(cls)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:opacity-40 ${
                      allSelected
                        ? "bg-indigo-600 text-white"
                        : "bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                    }`}
                  >
                    {allSelected ? `✓ ${cls}` : `+ ${cls}`} ({clsIds.length})
                  </button>
                );
              })}
              <span className="mx-1 text-slate-300">|</span>
              <span className="text-[11px] font-medium text-slate-500">Filter:</span>
              {(["ALL", ...AVAILABLE_CLASSES] as const).map((cls) => (
                <button
                  key={`f-${cls}`}
                  type="button"
                  onClick={() => setClassFilter(cls)}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                    classFilter === cls
                      ? "bg-slate-900 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {cls === "ALL" ? "All" : cls}
                </button>
              ))}
            </div>

            {allStudents.length > 3 && (
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search students by name, email, or roll number..."
                  className="pl-8 text-xs"
                />
              </div>
            )}

            <div className="max-h-48 space-y-1 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50/50 p-2">
              {!filtered.length ? (
                <div className="px-2 py-4 text-center text-xs text-slate-400">
                  No students found.
                </div>
              ) : (
                filtered.map((s) => {
                  const checked = selectedIds.includes(s.id);
                  return (
                    <label
                      key={s.id}
                      className={`flex cursor-pointer items-center justify-between rounded-md px-2.5 py-2 text-xs transition-colors ${
                        checked
                          ? "bg-indigo-50 text-indigo-900 ring-1 ring-indigo-200"
                          : "bg-white text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleStudent(s.id)}
                          className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                        />
                        <div>
                          <div className="flex items-center gap-1.5 font-semibold">
                            <span>{s.name}</span>
                            {s.class_name && <Badge tone="info">{s.class_name}</Badge>}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {s.roll_number ? `${s.roll_number} · ` : ""}
                            {s.email}
                          </div>
                        </div>
                      </div>
                    </label>
                  );
                })
              )}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              {existing ? "Save Changes" : "Create Subject"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
