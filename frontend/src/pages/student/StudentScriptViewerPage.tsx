import React, { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import ReactMarkdown from "react-markdown";
import {
  AlertCircle,
  ArrowLeft,
  Bot,
  ChevronDown,
  ChevronUp,
  MessageSquareQuote,
  RotateCcw,
  Send,
  Sparkles,
  User,
} from "lucide-react";
import { api } from "../../api";
import { formatMarks } from "../../lib/utils";
import type { ChatMessage, StudentAnswer, StudentScriptDetail } from "../../types";
import { PdfPageViewer } from "../../components/PdfPageViewer";
import { ReevaluationModal } from "../../components/ReevaluationModal";
import { AlertBanner, Button, Skeleton } from "../../components/ui/primitives";

export default function StudentScriptViewerPage() {
  const { id } = useParams();
  const scriptId = Number(id);

  const [script, setScript] = useState<StudentScriptDetail | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [page, setPage] = useState(1);
  const [activeAnswerId, setActiveAnswerId] = useState<number | null>(null);

  // "Ask about this" highlight state
  const [selectionChip, setSelectionChip] = useState<{
    text: string;
    questionId: number;
    questionNumber: string;
    topic: string;
  } | null>(null);
  const [attachedContext, setAttachedContext] = useState<{
    text: string;
    questionId: number;
    questionNumber: string;
    topic: string;
  } | null>(null);

  // Tutor chat input
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [followUps, setFollowUps] = useState<string[]>([
    "What did I misunderstand?",
    "Explain this with a simple table example",
    "How can I improve my answer for full marks?",
  ]);
  const [mobileTutorOpen, setMobileTutorOpen] = useState(false);
  const [reevalOpen, setReevalOpen] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    Promise.all([api.getStudentScript(scriptId), api.getChatHistory(scriptId)])
      .then(([sc, hist]) => {
        setScript(sc);
        setMessages(hist);
        if (sc.answers.length > 0) {
          // Focus on the first weak answer if available for instant value
          const weak = sc.answers.find((a) => a.weak_topics.length > 0) || sc.answers[0];
          setActiveAnswerId(weak.id);
          if (weak.page_references?.length) setPage(weak.page_references[0]);
        }
      })
      .catch((err) => setError(err?.message || "Unable to load evaluation."))
      .finally(() => setLoading(false));
  }, [scriptId]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  const activeAns: StudentAnswer | undefined =
    script?.answers.find((a) => a.id === activeAnswerId) || script?.answers[0];

  const handleFeedbackMouseUp = (ans: StudentAnswer) => {
    const sel = window.getSelection();
    const txt = sel?.toString().trim() || "";
    if (txt.length >= 6) {
      setSelectionChip({
        text: txt.slice(0, 500),
        questionId: ans.question_id,
        questionNumber: ans.question_number,
        topic: ans.topics[0] || script?.subject || "Concept",
      });
    } else {
      setSelectionChip(null);
    }
  };

  const triggerAskAbout = (ctx: {
    text: string;
    questionId: number;
    questionNumber: string;
    topic: string;
  }) => {
    setAttachedContext(ctx);
    setSelectionChip(null);
    setActiveAnswerId(
      script?.answers.find((a) => a.question_id === ctx.questionId)?.id || activeAnswerId
    );
    setInput("What did I misunderstand?");
    setMobileTutorOpen(true);
    window.getSelection()?.removeAllRanges();
  };

  const sendMessage = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (!text || sending || !script) return;

    const qId = attachedContext?.questionId ?? activeAns?.question_id;
    const selText = attachedContext?.text;

    setSending(true);
    setError(null);
    setInput("");
    try {
      const res = await api.sendChat(scriptId, {
        message: text,
        question_id: qId,
        selected_text: selText,
      });
      setMessages((prev) => [...prev, res.student_message, res.assistant_message]);
      if (res.follow_up_suggestions?.length) {
        setFollowUps(res.follow_up_suggestions);
      }
      setAttachedContext(null);
    } catch (err: any) {
      setError(err?.message || "AI Tutor failed to reply.");
      setInput(text);
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  if (loading) {
    return (
      <div className="grid h-full gap-4 p-6 lg:grid-cols-12">
        <Skeleton className="h-full lg:col-span-7" />
        <Skeleton className="h-full lg:col-span-5" />
      </div>
    );
  }

  if (!script) {
    return (
      <div className="p-8">
        <AlertBanner tone="error" message={error || "Approved result not found."} />
        <Link to="/student" className="mt-4 inline-block text-sm font-semibold text-indigo-600">
          ← Back to Student Dashboard
        </Link>
      </div>
    );
  }

  const tutorPanel = (
    <div className="flex h-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-white">
      {/* Tutor Header */}
      <div className="flex shrink-0 items-center justify-between border-b border-slate-200 bg-gradient-to-r from-indigo-50/80 to-violet-50/60 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-sm">
            <Bot className="h-4 w-4" />
          </div>
          <div>
            <h2 className="font-display text-sm font-bold text-slate-900">EduLens AI Tutor</h2>
            <p className="text-[11px] text-slate-500">
              {activeAns
                ? `Context: ${activeAns.question_number} · ${activeAns.topics[0] || script.subject}`
                : "Ask about any mistake or concept"}
            </p>
          </div>
        </div>
        <Link to={`/student/practice/${script.script_id}`}>
          <Button size="sm" variant="outline" className="h-7 bg-white text-[11px]">
            <Sparkles className="h-3 w-3 text-indigo-600" />
            Practice
          </Button>
        </Link>
      </div>

      {/* Chat Messages */}
      <div className="slim-scroll flex-1 space-y-3 overflow-y-auto bg-slate-50/40 p-4">
        {messages.map((msg) => {
          const isStudent = msg.role === "student";
          return (
            <div key={msg.id} className={`flex gap-2.5 ${isStudent ? "flex-row-reverse" : ""}`}>
              <div
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                  isStudent ? "bg-slate-900 text-white" : "bg-indigo-100 text-indigo-700"
                }`}
              >
                {isStudent ? <User className="h-3.5 w-3.5" /> : <Bot className="h-3.5 w-3.5" />}
              </div>
              <div className={`max-w-[85%] space-y-1 ${isStudent ? "items-end" : ""}`}>
                {msg.references?.selected_text && (
                  <div className="rounded-lg border border-indigo-200 bg-indigo-50/80 px-2.5 py-1.5 text-[11px] text-indigo-800">
                    <span className="font-semibold">
                      About {msg.references.question_number || "feedback"}:
                    </span>{" "}
                    “{msg.references.selected_text.slice(0, 140)}”
                  </div>
                )}
                <div
                  className={`rounded-2xl px-3.5 py-2.5 ${
                    isStudent
                      ? "bg-indigo-600 text-[13px] text-white"
                      : "border border-slate-200 bg-white shadow-sm"
                  }`}
                >
                  {isStudent ? (
                    <p className="whitespace-pre-wrap leading-relaxed">{msg.text}</p>
                  ) : (
                    <div className="tutor-md">
                      <ReactMarkdown>{msg.text}</ReactMarkdown>
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}

        {sending && (
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-indigo-100 text-indigo-700">
              <Bot className="h-3.5 w-3.5" />
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-500">
              Thinking through your question...
            </div>
          </div>
        )}
        <div ref={chatEndRef} />
      </div>

      {/* Follow-up suggestions */}
      <div className="flex shrink-0 gap-1.5 overflow-x-auto border-t border-slate-100 bg-white px-3 py-2">
        {followUps.map((s) => (
          <button
            key={s}
            type="button"
            disabled={sending}
            onClick={() => sendMessage(s)}
            className="shrink-0 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
          >
            {s}
          </button>
        ))}
      </div>

      {/* Input Area */}
      <div className="shrink-0 border-t border-slate-200 bg-white p-3">
        {attachedContext && (
          <div className="mb-2 flex items-start justify-between gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-[11.5px] text-indigo-900">
            <div className="flex items-start gap-2">
              <MessageSquareQuote className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-600" />
              <div>
                <span className="font-semibold">
                  Asking about {attachedContext.questionNumber} ({attachedContext.topic}):
                </span>{" "}
                “{attachedContext.text.slice(0, 120)}”
              </div>
            </div>
            <button
              onClick={() => setAttachedContext(null)}
              className="text-xs font-semibold text-indigo-600 hover:underline"
            >
              Clear
            </button>
          </div>
        )}

        <div className="flex items-end gap-2">
          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask a question about your feedback or weak topic..."
            className="flex-1 resize-none rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-[13px] text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
          />
          <Button
            size="icon"
            className="h-10 w-10 shrink-0 rounded-xl"
            onClick={() => sendMessage()}
            loading={sending}
            disabled={!input.trim()}
            aria-label="Send message"
          >
            <Send className="h-4 w-4" />
          </Button>
        </div>
        <p className="mt-1.5 text-[10px] text-slate-400">
          Tutor explains concepts only — it cannot alter official marks or reveal answer keys.
        </p>
      </div>
    </div>
  );

  return (
    <div className="flex h-full flex-col overflow-hidden bg-slate-50">
      {/* Top Bar */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            to="/student/results"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="min-w-0">
            <h1 className="truncate font-display text-sm font-bold text-slate-900 sm:text-base">
              {script.exam_title}
            </h1>
            <p className="truncate text-xs text-slate-500">
              {script.subject} · Select any feedback text to click <b>Ask about this</b>
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="rounded-lg bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-700">
            Official Score: {formatMarks(script.total_marks)} / {formatMarks(script.max_marks)} ({script.percentage}%)
          </div>
          <Button
            size="sm"
            variant={script.reevaluation ? "outline" : "secondary"}
            onClick={() => setReevalOpen(true)}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {script.reevaluation
              ? script.reevaluation.status === "resolved"
                ? "Re-evaluation Resolved"
                : "Re-evaluation Pending"
              : "Request Re-evaluation"}
          </Button>
          <Link to={`/student/practice/${script.script_id}`} className="hidden sm:block">
            <Button size="sm" variant="outline">
              <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
              Practice Weak Topics
            </Button>
          </Link>
        </div>
      </header>

      {error && (
        <div className="shrink-0 px-4 pt-3 sm:px-6">
          <AlertBanner tone="error" message={error} onClose={() => setError(null)} />
        </div>
      )}

      {/* Split Screen Layout: Left = Paper + Feedback | Right = AI Tutor */}
      <div className="grid min-h-0 flex-1 gap-4 overflow-hidden p-4 lg:grid-cols-12 sm:px-6">
        {/* LEFT COLUMN */}
        <div className="slim-scroll flex min-h-0 flex-col gap-4 overflow-y-auto lg:col-span-7">
          {/* Original Handwritten Sheet */}
          <div className="h-[390px] shrink-0 sm:h-[440px]">
            <PdfPageViewer
              scriptId={script.script_id}
              pageCount={script.page_count}
              page={page}
              onPageChange={setPage}
              highlightedPages={activeAns?.page_references || []}
              title="My Handwritten Answer Sheet"
            />
          </div>

          {/* Floating "Ask about this" Bar when user selects text */}
          {selectionChip && (
            <div className="sticky bottom-2 z-20 mx-auto flex flex-wrap items-center gap-3 rounded-full border border-indigo-200 bg-slate-900 px-4 py-2 text-xs text-white shadow-float">
              <span className="max-w-[240px] truncate text-slate-300">
                “{selectionChip.text}”
              </span>
              <button
                onClick={() => triggerAskAbout(selectionChip)}
                className="inline-flex items-center gap-1.5 rounded-full bg-indigo-500 px-3 py-1 font-semibold text-white hover:bg-indigo-400"
              >
                <MessageSquareQuote className="h-3.5 w-3.5" />
                Ask about this
              </button>
            </div>
          )}

          {/* Question-Wise Feedback Cards */}
          <div className="space-y-3 pb-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Question-Wise Evaluation & Feedback
            </h2>
            {script.answers.map((ans) => {
              const isSelected = ans.id === activeAns?.id;
              const isWeak = ans.weak_topics.length > 0;
              return (
                <div
                  key={ans.id}
                  onClick={() => {
                    setActiveAnswerId(ans.id);
                    if (ans.page_references?.length) setPage(ans.page_references[0]);
                  }}
                  className={`cursor-pointer rounded-xl border p-4 transition-all ${
                    isSelected
                      ? "border-indigo-400 bg-white shadow-soft ring-1 ring-indigo-200"
                      : "border-slate-200 bg-white hover:border-slate-300"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-indigo-100 px-2 py-0.5 text-xs font-bold text-indigo-700">
                        {ans.question_number}
                      </span>
                      {ans.topics.map((t) => (
                        <span
                          key={t}
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                            ans.weak_topics.includes(t)
                              ? "bg-rose-50 text-rose-700"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {t}
                        </span>
                      ))}
                      {isWeak && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10.5px] font-semibold text-rose-700">
                          <AlertCircle className="h-3 w-3" />
                          Weak Topic
                        </span>
                      )}
                    </div>
                    <div className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-900">
                      {formatMarks(ans.final_marks)} / {formatMarks(ans.max_marks)}
                    </div>
                  </div>

                  <p className="mt-2 text-xs font-medium text-slate-700">{ans.question_text}</p>

                  {/* Selectable Feedback Box */}
                  <div
                    onMouseUp={(e) => {
                      e.stopPropagation();
                      handleFeedbackMouseUp(ans);
                    }}
                    className="mt-3 rounded-lg border border-slate-200 bg-slate-50/80 p-3"
                  >
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-500">
                        Feedback (highlight text to ask tutor)
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          triggerAskAbout({
                            text: ans.final_feedback,
                            questionId: ans.question_id,
                            questionNumber: ans.question_number,
                            topic: ans.topics[0] || script.subject,
                          });
                        }}
                        className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2 py-0.5 text-[10.5px] font-semibold text-indigo-700 hover:bg-indigo-100"
                      >
                        <MessageSquareQuote className="h-3 w-3" />
                        Ask about this
                      </button>
                    </div>
                    <p className="select-text text-[13px] leading-relaxed text-slate-800">
                      {ans.final_feedback}
                    </p>
                  </div>

                  {ans.missing_concepts.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-amber-700">Missing concepts:</span>
                      {ans.missing_concepts.map((mc) => (
                        <span
                          key={mc}
                          className="rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800"
                        >
                          {mc}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* RIGHT COLUMN: Persistent AI Tutor Panel (Desktop) */}
        <div className="hidden min-h-0 overflow-hidden lg:col-span-5 lg:block">
          {tutorPanel}
        </div>
      </div>

      {/* Mobile Expandable Tutor Drawer */}
      <div className="shrink-0 border-t border-slate-200 bg-white lg:hidden">
        <button
          onClick={() => setMobileTutorOpen((v) => !v)}
          className="flex w-full items-center justify-between px-4 py-3 text-sm font-semibold text-indigo-700"
        >
          <span className="inline-flex items-center gap-2">
            <Bot className="h-4 w-4" />
            EduLens AI Tutor
          </span>
          {mobileTutorOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
        </button>
        {mobileTutorOpen && <div className="h-[62vh] p-3 pt-0">{tutorPanel}</div>}
      </div>

      <ReevaluationModal
        open={reevalOpen}
        onClose={() => setReevalOpen(false)}
        scriptId={script.script_id}
        answers={script.answers}
        existing={script.reevaluation}
        onSubmitted={(req) => {
          setScript((prev) => (prev ? { ...prev, reevaluation: req } : prev));
        }}
      />
    </div>
  );
}
