import rawBank from '../data/questionBank.json';
import { ACTU_2025_2026_QUESTIONS } from '../data/actu2025_2026';
import type {
  ConcoursBlanc,
  ExamAttempt,
  OptionKey,
  Question,
  QuestionBankData,
  SubjectSlug,
  UserProgress,
} from '../types/bank';

const STORAGE_KEY = 'concours_plus_2024_progress_v1';

export const questionBank: QuestionBankData = rawBank as QuestionBankData;

export const allQuestions: Question[] = [
  ...questionBank.questions,
  ...ACTU_2025_2026_QUESTIONS,
];
export const allExams: ConcoursBlanc[] = questionBank.exams;

export const questionById: Record<string, Question> = Object.fromEntries(
  allQuestions.map((q) => [q.id, q])
);

export function isAnswerCorrect(question: Question, selected: OptionKey[] | undefined): boolean {
  if (!selected || selected.length === 0) return false;
  const expected = [...new Set(question.correctAnswers)].sort();
  const actual = [...new Set(selected)].sort();
  if (expected.length !== actual.length) return false;
  return expected.every((val, idx) => val === actual[idx]);
}

export function getDefaultProgress(): UserProgress {
  return {
    questionStats: {},
    bookmarks: [],
    examHistory: [],
    inProgressExam: null,
  };
}

export function loadProgress(): UserProgress {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return getDefaultProgress();
    const parsed = JSON.parse(raw) as Partial<UserProgress>;
    return {
      questionStats: parsed.questionStats ?? {},
      bookmarks: Array.isArray(parsed.bookmarks) ? parsed.bookmarks : [],
      examHistory: Array.isArray(parsed.examHistory) ? parsed.examHistory : [],
      inProgressExam: parsed.inProgressExam ?? null,
    };
  } catch {
    return getDefaultProgress();
  }
}

export function saveProgress(progress: UserProgress): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function recordQuestionOutcome(
  progress: UserProgress,
  questionId: string,
  correct: boolean
): UserProgress {
  const prev = progress.questionStats[questionId];
  const nextStats = {
    ...progress.questionStats,
    [questionId]: {
      attempts: (prev?.attempts ?? 0) + 1,
      correct: (prev?.correct ?? 0) + (correct ? 1 : 0),
      lastCorrect: correct,
      lastAttemptIso: new Date().toISOString(),
    },
  };
  const next = { ...progress, questionStats: nextStats };
  saveProgress(next);
  return next;
}

export function recordExamResult(
  progress: UserProgress,
  attempt: ExamAttempt
): UserProgress {
  const nowIso = attempt.dateIso;
  const nextStats = { ...progress.questionStats };
  for (const qId of attempt.questionIds) {
    const q = questionById[qId];
    if (!q) continue;
    const selected = attempt.answers[qId];
    if (!selected || selected.length === 0) continue;
    const correct = isAnswerCorrect(q, selected);
    const prev = nextStats[qId];
    nextStats[qId] = {
      attempts: (prev?.attempts ?? 0) + 1,
      correct: (prev?.correct ?? 0) + (correct ? 1 : 0),
      lastCorrect: correct,
      lastAttemptIso: nowIso,
    };
  }
  const next: UserProgress = {
    ...progress,
    questionStats: nextStats,
    examHistory: [attempt, ...progress.examHistory].slice(0, 100),
    inProgressExam:
      attempt.mode === 'concours_blanc' &&
      progress.inProgressExam?.examNumber === attempt.examNumber
        ? null
        : progress.inProgressExam,
  };
  saveProgress(next);
  return next;
}

export function toggleBookmarkInProgress(
  progress: UserProgress,
  questionId: string
): UserProgress {
  const exists = progress.bookmarks.includes(questionId);
  const bookmarks = exists
    ? progress.bookmarks.filter((id) => id !== questionId)
    : [questionId, ...progress.bookmarks];
  const next = { ...progress, bookmarks };
  saveProgress(next);
  return next;
}

export function getSubjectStats(progress: UserProgress, slug: SubjectSlug) {
  const list = allQuestions.filter((q) => q.subject === slug);
  let attempted = 0;
  let mastered = 0;
  for (const q of list) {
    const st = progress.questionStats[q.id];
    if (st && st.attempts > 0) {
      attempted++;
      if (st.lastCorrect) mastered++;
    }
  }
  return {
    total: list.length,
    attempted,
    mastered,
    accuracy: attempted > 0 ? Math.round((mastered / attempted) * 100) : 0,
  };
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatFrenchDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

export function getOptionEntries(q: Question): [OptionKey, string][] {
  const keys: OptionKey[] = ['a', 'b', 'c', 'd', 'e'];
  return keys
    .filter((k) => Boolean(q.options[k] && q.options[k]!.trim()))
    .map((k) => [k, q.options[k]!]);
}
