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
import { AlertBanner, Button, Skeleton, TypingDots } from "../../components/ui/primitives";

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
    <div className="animate-slide-in-right flex h-full flex-col overflow-hidden rounded-xl border border-stone bg-paper shadow-paper">
      {/* Tutor Header */}
      <div className="flex shrink-0 items-center justify-between border-b border-stone bg-navy px-4 py-3 text-ivory">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-champagne/50 bg-white/10 text-champagne shadow-sm">
            <Bot className="h-4 w-4" />
          </div>
          <div>
            <h2 className="font-display text-sm font-semibold text-ivory">EduLens AI tutor</h2>
            <p className="text-[11px] text-ivory/70">
              {activeAns
                ? `Linked to ${activeAns.question_number} · ${activeAns.topics[0] || script.subject}`
                : "Ask about any mistake or concept"}
            </p>
          </div>
        </div>
        <Link to={`/student/practice/${script.script_id}`}>
          <Button size="sm" variant="secondary" className="h-7 text-[11px]">
            <Sparkles className="h-3 w-3 text-amber" />
            Practice
          </Button>
        </Link>
      </div>

      {/* Chat Messages */}
      <div className="slim-scroll flex-1 space-y-3 overflow-y-auto bg-ivory/60 p-4">
        {messages.map((msg) => {
          const isStudent = msg.role === "student";
          return (
            <div key={msg.id} className={`flex gap-2.5 ${isStudent ? "flex-row-reverse" : ""}`}>
              <div
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                  isStudent
                    ? "bg-navy text-champagne"
                    : "border border-champagne/40 bg-champagne/20 text-navy"
                }`}
              >
                {isStudent ? <User className="h-3.5 w-3.5" /> : <Bot className="h-3.5 w-3.5" />}
              </div>
              <div className={`max-w-[85%] space-y-1 ${isStudent ? "items-end" : ""}`}>
                {msg.references?.selected_text && (
                  <div className="champagne-wash rounded-lg px-2.5 py-1.5 text-[11px] text-ink">
                    <span className="font-semibold text-navy">
                      About {msg.references.question_number || "feedback"}:
                    </span>{" "}
                    “{msg.references.selected_text.slice(0, 140)}”
                  </div>
                )}
                <div
                  className={`rounded-2xl px-3.5 py-2.5 ${
                    isStudent
                      ? "bg-navy text-[13px] text-ivory shadow-card"
                      : "border border-stone bg-paper shadow-card"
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
            <div className="flex h-7 w-7 items-center justify-center rounded-full border border-champagne/40 bg-champagne/20 text-navy">
              <Bot className="h-3.5 w-3.5" />
            </div>
            <div className="flex items-center gap-2 rounded-2xl border border-stone bg-paper px-4 py-2.5 text-xs text-ink/70">
              <TypingDots />
              <span>Thinking</span>
            </div>
          </div>
        )}
        <div ref={chatEndRef} />
      </div>

      {/* Follow-up suggestions */}
      <div className="flex shrink-0 gap-1.5 overflow-x-auto border-t border-stone bg-paper px-3 py-2">
        {followUps.map((s) => (
          <button
            key={s}
            type="button"
            disabled={sending}
            onClick={() => sendMessage(s)}
            className="shrink-0 rounded-full border border-stone bg-ivory px-2.5 py-1 text-[11px] font-medium text-ink transition-colors hover:border-champagne hover:bg-champagne/15 hover:text-navy"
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
    <div className="flex h-full flex-col overflow-hidden bg-ivory text-ink">
      {/* Top Bar */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-stone bg-paper px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            to="/student/results"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-stone bg-ivory text-navy hover:border-navy/40"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="min-w-0">
            <h1 className="truncate font-display text-base font-semibold text-navy sm:text-lg">
              {script.exam_title}
            </h1>
            <p className="truncate text-xs text-ink/65">
              {script.subject} · Select any feedback text to click <b>Ask about this</b>
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="rounded-lg border border-champagne/45 bg-champagne/15 px-3 py-1.5 text-xs font-bold text-navy">
            Official score: {formatMarks(script.total_marks)} / {formatMarks(script.max_marks)} ({script.percentage}%)
          </div>
          <Button
            size="sm"
            variant={script.reevaluation ? "outline" : "secondary"}
            onClick={() => setReevalOpen(true)}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {script.reevaluation
              ? script.reevaluation.status === "resolved"
                ? "Re-evaluation resolved"
                : "Re-evaluation pending"
              : "Request re-evaluation"}
          </Button>
          <Link to={`/student/practice/${script.script_id}`} className="hidden sm:block">
            <Button size="sm" variant="outline">
              <Sparkles className="h-3.5 w-3.5 text-amber" />
              Practice weak topics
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

          {/* Question-Wise Marked Paper Cards (Signature: paper surface + right-margin marks + champagne feedback wash) */}
          <div className="space-y-3 pb-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-ink/60">
              Marked answer sheet &amp; feedback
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
                  className={`flex cursor-pointer overflow-hidden rounded-xl border bg-paper transition-all duration-150 ${
                    isSelected
                      ? "border-champagne shadow-paper ring-1 ring-champagne/40"
                      : "border-stone shadow-card hover:border-navy/35"
                  }`}
                >
                  {/* Main Paper Body */}
                  <div className="min-w-0 flex-1 p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-navy px-2 py-0.5 text-xs font-bold text-ivory">
                        {ans.question_number}
                      </span>
                      {ans.topics.map((t) => (
                        <span
                          key={t}
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                            ans.weak_topics.includes(t)
                              ? "border border-burgundy/25 bg-burgundy/10 text-burgundy"
                              : "border border-stone bg-ivory text-ink/80"
                          }`}
                        >
                          {t}
                        </span>
                      ))}
                      {isWeak && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-burgundy/25 bg-burgundy/10 px-2 py-0.5 text-[10.5px] font-semibold text-burgundy">
                          <AlertCircle className="h-3 w-3" />
                          Weak topic
                        </span>
                      )}
                      {isSelected && (
                        <span className="ml-auto hidden items-center gap-1 text-[11px] font-semibold text-navy sm:inline-flex">
                          Linked to tutor →
                        </span>
                      )}
                    </div>

                    <p className="mt-2 text-xs font-semibold text-navy">{ans.question_text}</p>

                    {/* Highlighted Feedback in Soft Champagne Wash */}
                    <div
                      onMouseUp={(e) => {
                        e.stopPropagation();
                        handleFeedbackMouseUp(ans);
                      }}
                      className="champagne-wash mt-3 rounded-r-lg p-3"
                    >
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span className="text-[10.5px] font-semibold uppercase tracking-wide text-ink/70">
                          Examiner feedback (highlight text to ask tutor)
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
                          className="inline-flex items-center gap-1 rounded-md border border-champagne/50 bg-paper px-2 py-0.5 text-[10.5px] font-semibold text-navy transition-colors hover:bg-navy hover:text-ivory"
                        >
                          <MessageSquareQuote className="h-3 w-3" />
                          Ask about this
                        </button>
                      </div>
                      <p className="select-text text-[13px] leading-relaxed text-ink">
                        {ans.final_feedback}
                      </p>
                    </div>

                    {ans.missing_concepts.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-semibold text-amber">Missing concepts:</span>
                        {ans.missing_concepts.map((mc) => (
                          <span
                            key={mc}
                            className="rounded-md border border-amber/25 bg-amber/10 px-2 py-0.5 text-[11px] font-medium text-amber"
                          >
                            {mc}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Right-Hand Margin Marks Column */}
                  <div className="flex w-20 shrink-0 flex-col items-center justify-center border-l border-stone bg-ivory/75 px-2 py-3 text-center">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-ink/55">
                      Marks
                    </span>
                    <span className="mt-1 font-display text-lg font-bold text-navy">
                      {formatMarks(ans.final_marks)}
                    </span>
                    <span className="text-[11px] font-medium text-ink/60">
                      / {formatMarks(ans.max_marks)}
                    </span>
                  </div>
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

      {/* Mobile Expandable Tutor Bottom Sheet */}
      <div className="shrink-0 border-t border-stone bg-paper lg:hidden">
        <button
          onClick={() => setMobileTutorOpen((v) => !v)}
          className="flex w-full items-center justify-between px-4 py-3 text-sm font-semibold text-navy"
        >
          <span className="inline-flex items-center gap-2">
            <Bot className="h-4 w-4 text-amber" />
            EduLens AI tutor
          </span>
          {mobileTutorOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
        </button>
        {mobileTutorOpen && (
          <div className="animate-slide-up-sheet h-[62vh] p-3 pt-0">{tutorPanel}</div>
        )}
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
