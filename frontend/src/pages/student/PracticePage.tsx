import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  CheckCircle2,
  Lightbulb,
  RefreshCw,
  Send,
  Sparkles,
} from "lucide-react";
import { api } from "../../api";
import { formatDateTime, formatMarks } from "../../lib/utils";
import type { PracticeQuestion, StudentScriptDetail } from "../../types";
import {
  AlertBanner,
  Button,
  Card,
  EmptyState,
  Label,
  Skeleton,
  Textarea,
} from "../../components/ui/primitives";

export default function PracticePage() {
  const { scriptId: rawId } = useParams();
  const scriptId = Number(rawId);

  const [script, setScript] = useState<StudentScriptDetail | null>(null);
  const [questions, setQuestions] = useState<PracticeQuestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Generator controls
  const [topic, setTopic] = useState("");
  const [kind, setKind] = useState<"conceptual" | "application" | "descriptive">("application");
  const [difficulty, setDifficulty] = useState<"easy" | "medium" | "hard">("medium");

  // Per-question draft answer & submit state
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [submittingId, setSubmittingId] = useState<number | null>(null);
  const [showHintId, setShowHintId] = useState<Record<number, boolean>>({});

  useEffect(() => {
    Promise.all([api.getStudentScript(scriptId), api.listPractice(scriptId)])
      .then(([sc, pqs]) => {
        setScript(sc);
        setQuestions(pqs);
        const allTopics = Array.from(new Set(sc.answers.flatMap((a) => a.topics)));
        const defaultTopic = sc.weak_topics[0] || allTopics[0] || sc.subject;
        setTopic(defaultTopic);
      })
      .catch((e) => setError(e?.message || "Failed to load practice workspace."))
      .finally(() => setLoading(false));
  }, [scriptId]);

  const allTopics = script
    ? Array.from(new Set([...script.weak_topics, ...script.answers.flatMap((a) => a.topics)]))
    : [];

  const handleGenerate = async () => {
    if (!topic) return;
    setGenerating(true);
    setError(null);
    setSuccess(null);
    try {
      const pq = await api.generatePractice(scriptId, { topic, kind, difficulty });
      setQuestions((prev) => [pq, ...prev]);
      setSuccess(`Generated a new ${difficulty} ${kind} question for "${topic}".`);
    } catch (err: any) {
      setError(err?.message || "Failed to generate practice question.");
    } finally {
      setGenerating(false);
    }
  };

  const handleSubmit = async (pq: PracticeQuestion) => {
    const answerText = (drafts[pq.id] || "").trim();
    if (!answerText) {
      setError("Please write your answer before submitting.");
      return;
    }
    setSubmittingId(pq.id);
    setError(null);
    try {
      const res = await api.submitPractice(pq.id, answerText);
      setQuestions((prev) =>
        prev.map((q) => (q.id === pq.id ? { ...q, attempts: [res.attempt, ...q.attempts] } : q))
      );
      setSuccess(`Graded! You scored ${formatMarks(res.attempt.marks)} / ${formatMarks(res.max_marks)} (tracked separately from official exam marks).`);
    } catch (err: any) {
      setError(err?.message || "Failed to grade practice answer.");
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <Link
          to={`/student/scripts/${scriptId}`}
          className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-indigo-600"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Paper & Tutor
        </Link>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          Personalized AI Practice
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          {script ? `${script.exam_title} · ` : ""}Practice scores are stored separately and never modify official examination marks.
        </p>
      </div>

      {error && <AlertBanner tone="error" message={error} onClose={() => setError(null)} />}
      {success && <AlertBanner tone="success" message={success} onClose={() => setSuccess(null)} />}

      {/* Generator Card */}
      <Card className="border-indigo-100 bg-gradient-to-br from-white to-indigo-50/40 p-5">
        <div className="mb-4 flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-indigo-600" />
          <h2 className="text-sm font-semibold text-slate-900">Generate a Targeted Practice Question</h2>
        </div>

        <div className="grid gap-4 md:grid-cols-4 md:items-end">
          <div className="space-y-1.5 md:col-span-1">
            <Label>Topic</Label>
            <select
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            >
              {allTopics.map((t) => (
                <option key={t} value={t}>
                  {t} {script?.weak_topics.includes(t) ? "(Weak)" : ""}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label>Question Type</Label>
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as any)}
              className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            >
              <option value="conceptual">Conceptual</option>
              <option value="application">Application-Based</option>
              <option value="descriptive">Descriptive</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <Label>Difficulty</Label>
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as any)}
              className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            >
              <option value="easy">Easy (3 marks)</option>
              <option value="medium">Medium (5 marks)</option>
              <option value="hard">Hard (6 marks)</option>
            </select>
          </div>
          <Button onClick={handleGenerate} loading={generating} disabled={!topic}>
            <Sparkles className="h-4 w-4" />
            Generate Question
          </Button>
        </div>
      </Card>

      {/* Practice Questions List */}
      {loading ? (
        <div className="space-y-3">
          <Skeleton className="h-44" />
          <Skeleton className="h-44" />
        </div>
      ) : questions.length === 0 ? (
        <EmptyState
          icon={Sparkles}
          title="No practice questions yet"
          description="Pick one of your weak topics above and click 'Generate Question' to start practicing."
        />
      ) : (
        <div className="space-y-5">
          {questions.map((pq) => {
            const latest = pq.attempts[0];
            return (
              <Card key={pq.id} className="p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                      {pq.topic}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium capitalize text-slate-600">
                      {pq.kind}
                    </span>
                    <span className="rounded-full bg-violet-50 px-2.5 py-0.5 text-[11px] font-medium capitalize text-violet-700">
                      {pq.difficulty}
                    </span>
                  </div>
                  <span className="text-xs font-bold text-slate-700">{formatMarks(pq.max_marks)} Marks</span>
                </div>

                <p className="mt-3 text-sm font-medium leading-relaxed text-slate-900">{pq.text}</p>

                {pq.hint && (
                  <div className="mt-2">
                    <button
                      type="button"
                      onClick={() => setShowHintId((prev) => ({ ...prev, [pq.id]: !prev[pq.id] }))}
                      className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline"
                    >
                      <Lightbulb className="h-3.5 w-3.5" />
                      {showHintId[pq.id] ? "Hide hint" : "Need a hint?"}
                    </button>
                    {showHintId[pq.id] && (
                      <p className="mt-1.5 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                        {pq.hint}
                      </p>
                    )}
                  </div>
                )}

                <div className="mt-4 space-y-2">
                  <Label>Your Answer</Label>
                  <Textarea
                    value={drafts[pq.id] || ""}
                    onChange={(e) => setDrafts((prev) => ({ ...prev, [pq.id]: e.target.value }))}
                    placeholder="Write your explanation, steps, or table decomposition..."
                    className="min-h-[96px]"
                  />
                  <div className="flex justify-end">
                    <Button
                      size="sm"
                      onClick={() => handleSubmit(pq)}
                      loading={submittingId === pq.id}
                    >
                      {latest ? <RefreshCw className="h-3.5 w-3.5" /> : <Send className="h-3.5 w-3.5" />}
                      {latest ? "Retry & Re-Grade" : "Submit for AI Grading"}
                    </Button>
                  </div>
                </div>

                {/* Attempts & Feedback */}
                {pq.attempts.length > 0 && (
                  <div className="mt-4 space-y-2.5 border-t border-slate-100 pt-4">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      Grading Feedback ({pq.attempts.length} attempt{pq.attempts.length > 1 ? "s" : ""})
                    </div>
                    {pq.attempts.map((att) => (
                      <div
                        key={att.id}
                        className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-3.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-800">
                            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                            Practice Score: {formatMarks(att.marks)} / {formatMarks(pq.max_marks)}
                          </span>
                          <span className="text-[10.5px] text-slate-500">{formatDateTime(att.created_at)}</span>
                        </div>
                        <p className="mt-2 text-[13px] leading-relaxed text-slate-800">{att.feedback}</p>
                        {att.explanation && <p className="mt-1 text-slate-600">{att.explanation}</p>}
                        {att.missing_points.length > 0 && (
                          <div className="mt-2 flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-amber-800">Missing points:</span>
                            {att.missing_points.map((mp) => (
                              <span key={mp} className="rounded bg-amber-100 px-2 py-0.5 text-[11px] text-amber-900">
                                {mp}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
