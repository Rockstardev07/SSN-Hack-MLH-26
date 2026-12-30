import type {
  AnswerProfessor,
  ChatMessage,
  ConsistencyCheckResponse,
  ExamClassAnalytics,
  ExamDetail,
  ExamSummary,
  PracticeAttempt,
  PracticeQuestion,
  ProfessorDashboard,
  Question,
  ReevaluationRequest,
  ScriptDetailProfessor,
  ScriptStatus,
  ScriptSummary,
  StudentProgress,
  StudentResultSummary,
  StudentScriptDetail,
  SubjectDetail,
  SubjectSummary,
  User,
} from "./types";

const TOKEN_KEY = "edulens_token";
export const API_BASE = "/api/v1";

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers || {});
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (!(options.body instanceof FormData) && options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
    credentials: "include",
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (typeof data?.detail === "string") {
        message = data.detail;
      } else if (Array.isArray(data?.detail)) {
        message = data.detail.map((d: any) => d.msg || String(d)).join("; ");
      }
    } catch {
      // keep fallback message
    }
    throw new ApiError(message, res.status);
  }

  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export function scriptPageImageUrl(scriptId: number, page: number): string {
  return `${API_BASE}/scripts/${scriptId}/pages/${page}`;
}

export const api = {
  health: () => request<{ status: string; ai_mode: string; model_eval: string; model_chat: string }>("/health"),

  // Auth
  listClasses: () => request<string[]>("/auth/classes"),
  registerStudent: async (payload: {
    name: string;
    email: string;
    password: string;
    roll_number: string;
    class_name: "IOT A" | "IOT B";
  }) => {
    const data = await request<{ token: string; user: User }>("/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    setStoredToken(data.token);
    return data;
  },
  login: async (email: string, password: string) => {
    const data = await request<{ token: string; user: User }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    setStoredToken(data.token);
    return data;
  },
  logout: async () => {
    try {
      await request("/auth/logout", { method: "POST" });
    } finally {
      setStoredToken(null);
    }
  },
  me: () => request<User>("/auth/me"),
  listStudents: () => request<User[]>("/auth/students"),

  // Subjects (professor)
  listSubjects: () => request<SubjectSummary[]>("/subjects"),
  getSubject: (id: number) => request<SubjectDetail>(`/subjects/${id}`),
  createSubject: (payload: { name: string; code?: string; description?: string; student_ids: number[] }) =>
    request<SubjectDetail>("/subjects", { method: "POST", body: JSON.stringify(payload) }),
  updateSubject: (
    id: number,
    payload: { name: string; code?: string; description?: string; student_ids: number[] }
  ) =>
    request<SubjectDetail>(`/subjects/${id}`, { method: "PUT", body: JSON.stringify(payload) }),
  deleteSubject: (id: number) => request<void>(`/subjects/${id}`, { method: "DELETE" }),

  // Professor dashboard & exams
  professorDashboard: () => request<ProfessorDashboard>("/dashboard/professor"),
  listExams: () => request<ExamSummary[]>("/exams"),
  getExam: (id: number) => request<ExamDetail>(`/exams/${id}`),
  createExam: (formData: FormData) =>
    request<ExamSummary>("/exams", {
      method: "POST",
      body: formData,
    }),
  extractExam: (id: number) => request<ExamSummary>(`/exams/${id}/extract`, { method: "POST" }),
  updateQuestions: (id: number, questions: Question[]) =>
    request<Question[]>(`/exams/${id}/questions`, {
      method: "PUT",
      body: JSON.stringify({ questions }),
    }),
  confirmExam: (id: number) => request<ExamSummary>(`/exams/${id}/confirm`, { method: "POST" }),
  deleteExam: (id: number) => request<void>(`/exams/${id}`, { method: "DELETE" }),
  consistencyCheck: (id: number) =>
    request<ConsistencyCheckResponse>(`/exams/${id}/consistency-check`, { method: "POST" }),
  examClassAnalytics: (id: number) =>
    request<ExamClassAnalytics>(`/exams/${id}/class-analytics`),

  // Scripts
  uploadScript: (examId: number, formData: FormData) =>
    request<ScriptSummary>(`/exams/${examId}/scripts`, {
      method: "POST",
      body: formData,
    }),
  getScriptProfessor: (id: number) => request<ScriptDetailProfessor>(`/scripts/${id}`),
  deleteScript: (id: number) => request<void>(`/scripts/${id}`, { method: "DELETE" }),
  evaluateScript: (id: number) => request<ScriptStatus>(`/scripts/${id}/evaluate`, { method: "POST" }),
  retryScript: (id: number) => request<ScriptStatus>(`/scripts/${id}/retry`, { method: "POST" }),
  scriptStatus: (id: number) => request<ScriptStatus>(`/scripts/${id}/status`),
  updateAnswer: (
    scriptId: number,
    answerId: number,
    payload: { final_marks?: number; final_feedback?: string; extracted_answer?: string; reason?: string }
  ) =>
    request<AnswerProfessor>(`/scripts/${scriptId}/answers/${answerId}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  approveScript: (scriptId: number) =>
    request<ScriptDetailProfessor>(`/scripts/${scriptId}/approve`, { method: "POST" }),

  // Re-evaluations
  requestReevaluation: (scriptId: number, items: { answer_id: number; reason: string }[]) =>
    request<ReevaluationRequest>(`/scripts/${scriptId}/reevaluation`, {
      method: "POST",
      body: JSON.stringify({ items }),
    }),
  getScriptReevaluation: (scriptId: number) =>
    request<ReevaluationRequest | null>(`/scripts/${scriptId}/reevaluation`),
  listReevaluations: (status?: "pending" | "resolved") =>
    request<ReevaluationRequest[]>(status ? `/reevaluations?status=${status}` : "/reevaluations"),
  resolveReevaluation: (
    requestId: number,
    items: { item_id: number; new_marks: number; faculty_explanation: string }[]
  ) =>
    request<ReevaluationRequest>(`/reevaluations/${requestId}/resolve`, {
      method: "POST",
      body: JSON.stringify({ items }),
    }),

  // Student learning
  studentResults: () => request<StudentResultSummary[]>("/student/results"),
  getStudentScript: (scriptId: number) => request<StudentScriptDetail>(`/student/scripts/${scriptId}`),
  getChatHistory: (scriptId: number) => request<ChatMessage[]>(`/student/scripts/${scriptId}/chat`),
  sendChat: (
    scriptId: number,
    payload: { message: string; question_id?: number; selected_text?: string }
  ) =>
    request<{ student_message: ChatMessage; assistant_message: ChatMessage; follow_up_suggestions: string[] }>(
      `/student/scripts/${scriptId}/chat`,
      { method: "POST", body: JSON.stringify(payload) }
    ),
  listPractice: (scriptId: number) => request<PracticeQuestion[]>(`/student/scripts/${scriptId}/practice`),
  generatePractice: (
    scriptId: number,
    payload: { topic: string; kind: "conceptual" | "application" | "descriptive"; difficulty: "easy" | "medium" | "hard" }
  ) =>
    request<PracticeQuestion>(`/student/scripts/${scriptId}/practice/generate`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  submitPractice: (questionId: number, answer: string) =>
    request<{ attempt: PracticeAttempt; max_marks: number; topic: string }>(
      `/student/practice/${questionId}/submit`,
      { method: "POST", body: JSON.stringify({ answer }) }
    ),
  studentProgress: () => request<StudentProgress>("/student/progress"),
};
