export type UserRole = 'student' | 'admin';

export type OptionKey = 'A' | 'B' | 'C' | 'D';

export interface Profile {
  id: string;
  full_name: string;
  matric_number: string | null;
  email: string;
  role: UserRole;
  created_at: string;
}

export interface Exam {
  id: string;
  title: string;
  course_code: string;
  instructions: string;
  duration_minutes: number;
  start_time: string;
  end_time: string;
  pass_mark: number;
  is_published: boolean;
  results_released: boolean;
  shuffle_questions: boolean;
  shuffle_options: boolean;
  created_by?: string | null;
  created_at?: string;
  updated_at?: string;
  question_count?: number;
}

export interface QuestionPublic {
  id: string;
  exam_id?: string;
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  order_index: number;
}

export interface QuestionAdmin extends QuestionPublic {
  exam_id: string;
  correct_option: OptionKey;
  explanation: string;
}

export type QuestionType = 'true_false' | 'multiple_choice';

export interface QuestionDraft {
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_option: OptionKey;
  explanation: string;
}

export interface PreviewQuestionItem {
  id: string;
  question_type: QuestionType;
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_option: OptionKey | null;
  explanation: string;
  parseError?: string | null;
}

export interface StudentDashboardAttempt {
  id: string;
  status: 'in_progress' | 'submitted';
  started_at: string;
  submitted_at: string | null;
  results_released: boolean;
  score: number | null;
  correct_count: number | null;
  total_questions: number | null;
}

export interface StudentDashboardItem {
  exam: Exam & { question_count: number };
  attempt: StudentDashboardAttempt | null;
}

export interface StudentDashboardPayload {
  server_now: string;
  items: StudentDashboardItem[];
}

export interface StartOrResumePayload {
  status: 'in_progress' | 'already_submitted';
  attempt_id: string;
  exam?: {
    id: string;
    title: string;
    course_code: string;
    instructions: string;
    duration_minutes: number;
  };
  answers?: Record<string, OptionKey>;
  question_order?: string[];
  option_orders?: Record<string, OptionKey[]>;
  started_at?: string;
  remaining_seconds?: number;
  questions?: QuestionPublic[];
}

export interface ReviewQuestionItem {
  id: string;
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  selected_option: OptionKey | null;
  correct_option: OptionKey;
  explanation: string;
}

export interface AttemptReviewPayload {
  attempt_id: string;
  started_at: string;
  submitted_at: string;
  score: number;
  correct_count: number;
  total_questions: number;
  exam: {
    id: string;
    title: string;
    course_code: string;
    pass_mark: number;
  };
  questions: ReviewQuestionItem[];
}

export interface AdminSubmissionRow {
  attempt_id: string;
  student_id: string;
  full_name: string;
  matric_number: string;
  email: string;
  status: 'in_progress' | 'submitted';
  started_at: string;
  submitted_at: string | null;
  score: number | null;
  correct_count: number | null;
  total_questions: number | null;
  results_released: boolean;
  tab_switch_count: number;
}

export interface AdminSubmissionDetail extends AttemptReviewPayload {
  status: 'in_progress' | 'submitted';
  student: {
    id: string;
    full_name: string;
    matric_number: string;
    email: string;
  };
  tab_logs: Array<{
    id: string;
    event_type: string;
    occurred_at: string;
  }>;
}
