import type { OptionKey, Question, SubjectSlug } from '../types/bank';
import type {
  CadreAAttempt,
  CadreAOptionKey,
  CadreAProgress,
  CadreAQuestion,
} from '../types/cadreA';

const CADRE_A_PROGRESS_KEY = 'concours_plus_cadre_a_progress_v1';

export function getDefaultCadreAProgress(): CadreAProgress {
  return {
    questionStats: {},
    bookmarks: [],
    examHistory: [],
    inProgressExam: null,
  };
}

export function loadCadreAProgress(): CadreAProgress {
  try {
    const raw = localStorage.getItem(CADRE_A_PROGRESS_KEY);
    if (!raw) return getDefaultCadreAProgress();
    const parsed = JSON.parse(raw) as Partial<CadreAProgress>;
    return {
      questionStats:
        parsed.questionStats && typeof parsed.questionStats === 'object'
          ? parsed.questionStats
          : {},
      bookmarks: Array.isArray(parsed.bookmarks) ? parsed.bookmarks : [],
      examHistory: Array.isArray(parsed.examHistory) ? parsed.examHistory : [],
      inProgressExam: parsed.inProgressExam ?? null,
    };
  } catch {
    return getDefaultCadreAProgress();
  }
}

export function saveCadreAProgress(progress: CadreAProgress): void {
  try {
    localStorage.setItem(CADRE_A_PROGRESS_KEY, JSON.stringify(progress));
  } catch {
    // Gracefully ignore storage quota issues
  }
}

export function recordCadreAOutcome(
  progress: CadreAProgress,
  questionId: string,
  correct: boolean
): CadreAProgress {
  const prev = progress.questionStats[questionId];
  const next: CadreAProgress = {
    ...progress,
    questionStats: {
      ...progress.questionStats,
      [questionId]: {
        attempts: (prev?.attempts ?? 0) + 1,
        correct: (prev?.correct ?? 0) + (correct ? 1 : 0),
        lastCorrect: correct,
        lastAttemptIso: new Date().toISOString(),
      },
    },
  };
  saveCadreAProgress(next);
  return next;
}

export function toggleCadreABookmark(
  progress: CadreAProgress,
  questionId: string
): CadreAProgress {
  const exists = progress.bookmarks.includes(questionId);
  const bookmarks = exists
    ? progress.bookmarks.filter((id) => id !== questionId)
    : [questionId, ...progress.bookmarks].slice(0, 300);
  const next: CadreAProgress = { ...progress, bookmarks };
  saveCadreAProgress(next);
  return next;
}

export function recordCadreAAttempt(
  progress: CadreAProgress,
  attempt: CadreAAttempt,
  questionsById: Record<string, CadreAQuestion>
): CadreAProgress {
  const nextStats = { ...progress.questionStats };
  for (const qId of attempt.questionIds) {
    const q = questionsById[qId];
    if (!q) continue;
    const selected = attempt.answers[qId];
    if (!selected || selected.length === 0) continue;
    const correct = selected.length === 1 && selected[0] === q.correctAnswer;
    const prev = nextStats[qId];
    nextStats[qId] = {
      attempts: (prev?.attempts ?? 0) + 1,
      correct: (prev?.correct ?? 0) + (correct ? 1 : 0),
      lastCorrect: correct,
      lastAttemptIso: attempt.dateIso,
    };
  }

  const next: CadreAProgress = {
    ...progress,
    questionStats: nextStats,
    examHistory: [attempt, ...progress.examHistory].slice(0, 100),
    inProgressExam:
      attempt.mode === 'cadre_a_exam' ? null : progress.inProgressExam,
  };
  saveCadreAProgress(next);
  return next;
}

export function saveCadreAPausedExam(
  progress: CadreAProgress,
  paused: CadreAProgress['inProgressExam']
): CadreAProgress {
  const next: CadreAProgress = { ...progress, inProgressExam: paused };
  saveCadreAProgress(next);
  return next;
}

/**
 * Adapts a CadreAQuestion to the shared SessionRunner Question shape
 * without altering the existing 3,100 QCM Question type contract.
 */
export function toSessionQuestion(q: CadreAQuestion): Question {
  const parts: string[] = [];
  if (q.correction && q.correction.trim()) {
    parts.push(q.correction.trim());
  }
  if (q.explanation && q.explanation.trim()) {
    parts.push(q.explanation.trim());
  }
  if (q.reference && q.reference.trim()) {
    const yearSuffix = q.sourceYear ? ` (${q.sourceYear})` : '';
    parts.push(`Source : ${q.reference.trim()}${yearSuffix}`);
  }
  return {
    id: q.id,
    sourceType: 'thematique',
    sourceBook: 'Concours Professionnels · Cadre A (MEF)',
    examNumber: null,
    number: q.orderIndex,
    subject: q.subject as unknown as SubjectSlug,
    chapter: q.chapter,
    subtopic: q.chapter,
    question: q.question,
    options: {
      a: q.options.a,
      b: q.options.b,
      c: q.options.c,
      d: q.options.d,
    },
    correctAnswers: [q.correctAnswer as OptionKey],
    explanation: parts.join(' — '),
    bookPage: 0,
  };
}

export function toCadreAAnswers(
  answers: Record<string, OptionKey[]>
): Record<string, CadreAOptionKey[]> {
  const out: Record<string, CadreAOptionKey[]> = {};
  for (const [qId, list] of Object.entries(answers)) {
    const valid = list.filter(
      (k): k is CadreAOptionKey => k === 'a' || k === 'b' || k === 'c' || k === 'd'
    );
    if (valid.length > 0) {
      out[qId] = [valid[0]];
    }
  }
  return out;
}

export function getCadreASubjectStats(
  questions: CadreAQuestion[],
  progress: CadreAProgress,
  slug: string
) {
  const list = questions.filter((q) => q.subject === slug);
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
