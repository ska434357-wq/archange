export type CgCategorySlug =
  | 'litterature-africaine'
  | 'mythologie-grecque'
  | 'expressions-francaises'
  | 'civilisations-africaines'
  | 'histoire-generale'
  | 'geographie-mondiale'
  | 'langue-francaise'
  | 'sciences-technologies'
  | 'burkina-histoire-institutions'
  | 'organisations-internationales';

export type CgOptionKey = 'a' | 'b' | 'c' | 'd';

export type CgDifficulty = 'facile' | 'moyen' | 'difficile';

export type CgQuestionStatus = 'published' | 'draft';

export interface CgOptions {
  a: string;
  b: string;
  c: string;
  d: string;
}

export interface CgQuestion {
  id: string;
  category: CgCategorySlug;
  subcategory: string;
  question: string;
  options: CgOptions;
  correctAnswer: CgOptionKey;
  explanation: string;
  difficulty: CgDifficulty;
  source?: string;
}

export interface CgCategoryMeta {
  slug: CgCategorySlug;
  order: number;
  label: string;
  shortLabel: string;
  description: string;
  accentText: string;
  accentBar: string;
}

export interface CgAttempt {
  id: string;
  mode: 'cg_training' | 'cg_exam';
  title: string;
  dateIso: string;
  totalQuestions: number;
  correctCount: number;
  scoreOutOf20: number;
  durationSeconds: number;
  answers: Record<string, CgOptionKey[]>;
  questionIds: string[];
}

export interface CgProgress {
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
  examHistory: CgAttempt[];
}

export interface CgPublicationConfig {
  id: 'publication';
  unpublishedIds: string[];
  updatedAtIso: string;
}

export const CG_DIFFICULTY_LABELS: Record<CgDifficulty, string> = {
  facile: 'Facile',
  moyen: 'Moyen',
  difficile: 'Difficile',
};
