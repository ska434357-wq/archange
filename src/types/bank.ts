export type SubjectSlug =
  | 'actualites-burkina'
  | 'afrique-monde'
  | 'histoire-geo'
  | 'connaissances-generales'
  | 'francais'
  | 'mathematiques'
  | 'physique-chimie'
  | 'svt'
  | 'eco-droit-socio'
  | 'psychotechnique';

export type OptionKey = 'a' | 'b' | 'c' | 'd' | 'e';

export interface Question {
  id: string;
  sourceType: 'thematique' | 'concours_blanc';
  sourceBook?: string;
  examNumber: number | null;
  number: number;
  subject: SubjectSlug;
  chapter: string;
  subtopic: string;
  question: string;
  options: Partial<Record<OptionKey, string>>;
  correctAnswers: OptionKey[];
  explanation: string;
  bookPage: number;
}

export interface ConcoursBlanc {
  number: number;
  title: string;
  questionCount: number;
  durationMinutes: number;
  questionIds: string[];
}

export interface QuestionBankData {
  questions: Question[];
  exams: ConcoursBlanc[];
}

export interface SubjectMeta {
  slug: SubjectSlug;
  label: string;
  shortLabel: string;
  description: string;
  pageRange: string;
  accentText: string;
  accentBar: string;
}

export interface ExamAttempt {
  id: string;
  mode:
    | 'concours_blanc'
    | 'thematique'
    | 'rattrapage'
    | 'sprint'
    | 'defi'
    | 'daily_challenge'
    | 'cadre_a_training'
    | 'cadre_a_exam'
    | 'cg_training'
    | 'cg_exam';
  examNumber: number | null;
  title: string;
  dateIso: string;
  totalQuestions: number;
  correctCount: number;
  scoreOutOf20: number;
  durationSeconds: number;
  answers: Record<string, OptionKey[]>;
  questionIds: string[];
}

export interface UserProgress {
  questionStats: Record<
    string,
    {
      attempts: number;
      correct: number;
      lastCorrect: boolean;
      lastAttemptIso: string;
    }
  >;
  bookmarks: string[];
  examHistory: ExamAttempt[];
  inProgressExam?: {
    examNumber: number;
    answers: Record<string, OptionKey[]>;
    flaggedIds: string[];
    remainingSeconds: number;
    currentIndex: number;
    updatedIso: string;
  } | null;
}

export type AppView =
  | 'dashboard'
  | 'subjects'
  | 'study'
  | 'exams'
  | 'cadre-a'
  | 'culture-generale'
  | 'challenges'
  | 'ai'
  | 'explorer'
  | 'review'
  | 'help'
  | 'session';
