export type CadreASubjectSlug =
  | 'finances-publiques'
  | 'comptabilite-publique'
  | 'droit-budgetaire-fiscal'
  | 'economie-generale'
  | 'droit-administratif'
  | 'gestion-financiere'
  | 'marches-publics'
  | 'institutions-bf-uemoa'
  | 'actualite-eco-financiere';

export type CadreAOptionKey = 'a' | 'b' | 'c' | 'd';

export type CadreAQuestionStatus = 'published' | 'draft';

export type CadreAProvenance =
  | 'annale_authentique'
  | 'inspiree_annale'
  | 'pedagogique_ia';

export interface CadreAOptions {
  a: string;
  b: string;
  c: string;
  d: string;
}

export interface CadreAQuestion {
  id: string;
  moduleId: string;
  batchId: string;
  orderIndex: number;
  subject: CadreASubjectSlug;
  chapter: string;
  question: string;
  options: CadreAOptions;
  correctAnswer: CadreAOptionKey;
  correction: string;
  explanation: string;
  keywords: string[];
  difficulty: 'facile' | 'moyen' | 'difficile';
  reference?: string;
  sourceUrl?: string;
  sourceYear?: string;
  provenance: CadreAProvenance;
  validated: boolean;
  status: CadreAQuestionStatus;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface CadreABatch {
  id: string;
  moduleId: string;
  batchNumber: number;
  label: string;
  questionCount: number;
  status: CadreAQuestionStatus;
  subjects: Record<string, number>;
  source: string;
  importedBy: string;
  createdAtIso: string;
}

export interface CadreAModuleManifest {
  id: string;
  code: string;
  title: string;
  specialty: string;
  ministry: string;
  targetQuestionCount: number;
  batchSize: number;
  totalQuestions: number;
  publishedQuestions: number;
  totalBatches: number;
  version: number;
  subjectCounts: Record<string, number>;
  updatedAtIso: string;
}

export interface CadreASubjectMeta {
  slug: CadreASubjectSlug;
  label: string;
  shortLabel: string;
  description: string;
  targetCount: number;
  targetShare: string;
  chapters: string[];
  accentText: string;
  accentBar: string;
}

export interface CadreAAttempt {
  id: string;
  mode: 'cadre_a_training' | 'cadre_a_exam';
  title: string;
  dateIso: string;
  totalQuestions: number;
  correctCount: number;
  scoreOutOf20: number;
  durationSeconds: number;
  answers: Record<string, CadreAOptionKey[]>;
  questionIds: string[];
}

export interface CadreAInProgressExam {
  title: string;
  questionIds: string[];
  answers: Record<string, CadreAOptionKey[]>;
  flaggedIds: string[];
  remainingSeconds: number;
  currentIndex: number;
  updatedIso: string;
}

export interface CadreAProgress {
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
  examHistory: CadreAAttempt[];
  inProgressExam: CadreAInProgressExam | null;
}

export interface CadreAQuestionDraft {
  id?: string;
  subject: CadreASubjectSlug;
  chapter: string;
  question: string;
  options: CadreAOptions;
  correctAnswer: CadreAOptionKey;
  correction: string;
  explanation: string;
  keywords: string[];
  difficulty: 'facile' | 'moyen' | 'difficile';
  reference?: string;
  sourceUrl?: string;
  sourceYear?: string;
  provenance: CadreAProvenance;
  validated?: boolean;
  status: CadreAQuestionStatus;
}

export interface BatchValidationIssue {
  row: number;
  field: string;
  message: string;
}

export interface BatchParseResult {
  valid: CadreAQuestionDraft[];
  issues: BatchValidationIssue[];
  duplicatesInFile: number;
  duplicatesInBank: number;
  chunks: CadreAQuestionDraft[][];
}

export const CADRE_A_MODULE_ID = 'cadre-a-asf-it';
export const CADRE_A_TARGET_QUESTIONS = 1000;
export const CADRE_A_BATCH_SIZE = 100;
export const CADRE_A_EXAM_DURATION_SECONDS = 2 * 60 * 60; // 2 heures

export const CADRE_A_PROVENANCE_LABELS: Record<CadreAProvenance, string> = {
  annale_authentique: 'Annale authentique',
  inspiree_annale: "Inspirée d'une annale",
  pedagogique_ia: 'Question pédagogique IA',
};
