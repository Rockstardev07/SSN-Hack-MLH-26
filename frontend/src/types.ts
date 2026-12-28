export type UserRole = "professor" | "student";
export type StudentClassName = "IOT A" | "IOT B";
export const AVAILABLE_CLASSES: StudentClassName[] = ["IOT A", "IOT B"];

export interface User {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  roll_number?: string | null;
  class_name?: string | null;
}

export interface RubricCriterion {
  criterion: string;
  max_marks: number;
  description: string;
}

export interface SubQuestion {
  label: string;
  text: string;
  max_marks: number;
}

export interface Question {
  id?: number;
  exam_id?: number;
  number: string;
  text: string;
  max_marks: number;
  topics: string[];
  expected_answer: string;
  rubric: RubricCriterion[];
  important_concepts: string[];
  partial_marking: string;
  subquestions: SubQuestion[];
}

export interface SubjectSummary {
  id: number;
  name: string;
  code?: string | null;
  description?: string | null;
  student_count: number;
  exam_count: number;
  created_at: string;
}

export interface SubjectDetail extends SubjectSummary {
  students: User[];
  exams: ExamSummary[];
}

export interface ExamSummary {
  id: number;
  subject_id?: number | null;
  title: string;
  subject: string;
  status: "processing" | "ready" | "failed" | string;
  is_confirmed: boolean;
  error?: string | null;
  question_count: number;
  total_marks: number;
  script_count: number;
  needs_review_count: number;
  approved_count: number;
  has_qp: boolean;
  has_key: boolean;
  has_scheme: boolean;
  created_at: string;
}

export interface ScriptSummary {
  id: number;
  exam_id: number;
  student_id: number;
  student_name: string;
  student_email: string;
  roll_number?: string | null;
  class_name?: string | null;
  page_count: number;
  status: "uploaded" | "processing" | "needs_review" | "approved" | "failed" | string;
  error?: string | null;
  total_marks: number;
  max_marks: number;
  needs_review_answers: number;
  created_at: string;
  updated_at: string;
  approved_at?: string | null;
}

export interface ExamDetail extends ExamSummary {
  questions: Question[];
  scripts: ScriptSummary[];
}

export interface CriterionMark {
  criterion: string;
  awarded_marks: number;
  max_marks: number;
  comment: string;
}

export interface AuditEntry {
  id: number;
  answer_id: number;
  user_id: number;
  user_name: string;
  old_marks?: number | null;
  new_marks?: number | null;
  old_feedback?: string | null;
  new_feedback?: string | null;
  reason: string;
  created_at: string;
}

export interface AnswerProfessor {
  id: number;
  script_id: number;
  question_id: number;
  question_number: string;
  question_text: string;
  max_marks: number;
  topics: string[];
  expected_answer: string;
  rubric: RubricCriterion[];
  important_concepts: string[];
  partial_marking: string;
  extracted_answer: string;
  page_references: number[];
  criterion_marks: CriterionMark[];
  missing_concepts: string[];
  confidence_hint: "high" | "medium" | "low" | string;
  confidence_score: number;
  ocr_uncertain: boolean;
  review_flag: boolean;
  review_reason: string;
  is_blank: boolean;
  suggested_marks: number;
  suggested_feedback: string;
  final_marks: number;
  final_feedback: string;
  review_status: string;
  audits: AuditEntry[];
}

export interface ScriptDetailProfessor {
  id: number;
  exam_id: number;
  exam_title: string;
  subject: string;
  student_id: number;
  student_name: string;
  student_email: string;
  roll_number?: string | null;
  class_name?: string | null;
  page_count: number;
  status: string;
  error?: string | null;
  total_suggested_marks: number;
  total_final_marks: number;
  max_marks: number;
  created_at: string;
  updated_at: string;
  approved_at?: string | null;
  answers: AnswerProfessor[];
}

export interface ScriptStatus {
  id: number;
  status: string;
  error?: string | null;
  page_count: number;
  updated_at: string;
}

export interface ActivityItem {
  id: string;
  kind: string;
  message: string;
  timestamp: string;
  link?: string | null;
}

export interface ProfessorDashboard {
  total_exams: number;
  total_scripts: number;
  awaiting_review: number;
  approved_evaluations: number;
  failed_scripts: number;
  recent_exams: ExamSummary[];
  recent_activity: ActivityItem[];
  subject_breakdown: { subject: string; exams: number; scripts: number; approved: number }[];
}

export interface ConsistencyFlag {
  question_id: number;
  question_number: string;
  script_a_id: number;
  student_a_name: string;
  marks_a: number;
  script_b_id: number;
  student_b_name: string;
  marks_b: number;
  similarity_indication: string;
  reason: string;
  excerpt_a: string;
  excerpt_b: string;
}

export interface ConsistencyCheckResponse {
  exam_id: number;
  checked_pairs: number;
  flags: ConsistencyFlag[];
  note: string;
}

export interface ClassTopicWeakness {
  topic: string;
  obtained_marks: number;
  max_marks: number;
  percentage: number;
  classification: "Weak" | "Developing" | "Strong";
  answer_count: number;
}

export interface ClassPerformance {
  class_name: string;
  enrolled_count: number;
  script_count: number;
  evaluated_count: number;
  approved_count: number;
  average_marks: number;
  average_percentage: number;
  max_marks: number;
  highest_percentage: number;
  lowest_percentage: number;
  weak_topics: ClassTopicWeakness[];
  topics: ClassTopicWeakness[];
}

export interface ExamClassAnalytics {
  exam_id: number;
  exam_title: string;
  available_classes: string[];
  classes: ClassPerformance[];
}

// --- Student types (sanitized) ---
export interface StudentResultSummary {
  script_id: number;
  exam_id: number;
  exam_title: string;
  subject: string;
  total_marks: number;
  max_marks: number;
  percentage: number;
  weak_topics: string[];
  approved_at?: string | null;
  page_count: number;
}

export interface StudentAnswer {
  id: number;
  question_id: number;
  question_number: string;
  question_text: string;
  max_marks: number;
  topics: string[];
  extracted_answer: string;
  page_references: number[];
  criterion_marks: CriterionMark[];
  missing_concepts: string[];
  final_marks: number;
  final_feedback: string;
  weak_topics: string[];
}

export interface ReevaluationItem {
  id: number;
  answer_id: number;
  question_id: number;
  question_number: string;
  question_text: string;
  max_marks: number;
  extracted_answer: string;
  student_reason: string;
  old_marks: number;
  new_marks?: number | null;
  faculty_explanation?: string | null;
  status: "pending" | "resolved" | string;
}

export interface ReevaluationRequest {
  id: number;
  script_id: number;
  exam_id: number;
  exam_title: string;
  subject: string;
  student_id: number;
  student_name: string;
  roll_number?: string | null;
  status: "pending" | "resolved" | string;
  created_at: string;
  resolved_at?: string | null;
  items: ReevaluationItem[];
}

export interface StudentScriptDetail {
  script_id: number;
  exam_id: number;
  exam_title: string;
  subject: string;
  student_name: string;
  roll_number?: string | null;
  page_count: number;
  total_marks: number;
  max_marks: number;
  percentage: number;
  weak_topics: string[];
  approved_at?: string | null;
  answers: StudentAnswer[];
  reevaluation?: ReevaluationRequest | null;
}

export interface ChatMessage {
  id: number;
  script_id: number;
  role: "student" | "assistant";
  text: string;
  references: {
    question_id?: number;
    question_number?: string;
    topics?: string[];
    selected_text?: string;
  };
  created_at: string;
}

export interface PracticeAttempt {
  id: number;
  answer: string;
  marks: number;
  feedback: string;
  missing_points: string[];
  explanation: string;
  created_at: string;
}

export interface PracticeQuestion {
  id: number;
  script_id: number;
  topic: string;
  kind: "conceptual" | "application" | "descriptive" | string;
  difficulty: "easy" | "medium" | "hard" | string;
  text: string;
  max_marks: number;
  hint: string;
  created_at: string;
  attempts: PracticeAttempt[];
}

export interface TopicProgress {
  topic: string;
  obtained_marks: number;
  max_marks: number;
  percentage: number;
  classification: "Weak" | "Developing" | "Strong";
  question_count: number;
  missing_concepts: string[];
}

export interface StudentProgress {
  total_exams: number;
  average_percentage: number;
  topics: TopicProgress[];
  weak_topics: string[];
  developing_topics: string[];
  strong_topics: string[];
  exam_scores: {
    script_id: number;
    exam_title: string;
    subject: string;
    total_marks: number;
    max_marks: number;
    percentage: number;
    approved_at?: string | null;
  }[];
  practice_scores: {
    attempt_id: number;
    question_id: number;
    topic: string;
    kind: string;
    difficulty: string;
    marks: number;
    max_marks: number;
    percentage: number;
    created_at: string;
  }[];
  practice_summary: {
    total_questions: number;
    total_attempts: number;
    average_percentage: number;
    note: string;
  };
  missing_concept_items: {
    script_id: number;
    exam_title: string;
    question_number: string;
    topics: string[];
    marks: number;
    max_marks: number;
    missing_concepts: string[];
  }[];
}
