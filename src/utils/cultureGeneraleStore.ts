import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { OptionKey, Question, SubjectSlug } from '../types/bank';
import type {
  CgAttempt,
  CgOptionKey,
  CgProgress,
  CgPublicationConfig,
  CgQuestion,
} from '../types/cultureGenerale';

const CG_PROGRESS_KEY = 'concours_plus_cg_progress_v1';
const CG_PUB_CACHE_KEY = 'concours_plus_cg_pub_cache_v1';

export function getDefaultCgProgress(): CgProgress {
  return {
    questionStats: {},
    bookmarks: [],
    examHistory: [],
  };
}

export function loadCgProgress(): CgProgress {
  try {
    const raw = localStorage.getItem(CG_PROGRESS_KEY);
    if (!raw) return getDefaultCgProgress();
    const parsed = JSON.parse(raw) as Partial<CgProgress>;
    return {
      questionStats:
        parsed.questionStats && typeof parsed.questionStats === 'object'
          ? parsed.questionStats
          : {},
      bookmarks: Array.isArray(parsed.bookmarks) ? parsed.bookmarks.slice(0, 500) : [],
      examHistory: Array.isArray(parsed.examHistory) ? parsed.examHistory.slice(0, 120) : [],
    };
  } catch {
    return getDefaultCgProgress();
  }
}

export function saveCgProgress(progress: CgProgress): void {
  try {
    localStorage.setItem(CG_PROGRESS_KEY, JSON.stringify(progress));
  } catch {
    // Gracefully ignore storage quota issues
  }
}

export function recordCgOutcome(
  progress: CgProgress,
  questionId: string,
  correct: boolean
): CgProgress {
  const prev = progress.questionStats[questionId];
  const next: CgProgress = {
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
  saveCgProgress(next);
  return next;
}

export function toggleCgBookmark(progress: CgProgress, questionId: string): CgProgress {
  const exists = progress.bookmarks.includes(questionId);
  const bookmarks = exists
    ? progress.bookmarks.filter((id) => id !== questionId)
    : [questionId, ...progress.bookmarks].slice(0, 500);
  const next: CgProgress = { ...progress, bookmarks };
  saveCgProgress(next);
  return next;
}

export function recordCgAttempt(
  progress: CgProgress,
  attempt: CgAttempt,
  questionsById: Record<string, CgQuestion>
): CgProgress {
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
  const next: CgProgress = {
    ...progress,
    questionStats: nextStats,
    examHistory: [attempt, ...progress.examHistory].slice(0, 120),
  };
  saveCgProgress(next);
  return next;
}

export function toCgSessionQuestion(q: CgQuestion, orderNumber = 1): Question {
  const explanationParts: string[] = [q.explanation.trim()];
  if (q.source && q.source.trim()) {
    explanationParts.push(`Source : ${q.source.trim()}`);
  }
  return {
    id: q.id,
    sourceType: 'thematique',
    sourceBook: 'Culture Générale · Banque de QCM',
    examNumber: null,
    number: orderNumber,
    subject: q.category as unknown as SubjectSlug,
    chapter: q.subcategory,
    subtopic: q.difficulty,
    question: q.question,
    options: {
      a: q.options.a,
      b: q.options.b,
      c: q.options.c,
      d: q.options.d,
    },
    correctAnswers: [q.correctAnswer as OptionKey],
    explanation: explanationParts.join(' — '),
    bookPage: 0,
  };
}

export function toCgAnswers(
  answers: Record<string, OptionKey[]>
): Record<string, CgOptionKey[]> {
  const out: Record<string, CgOptionKey[]> = {};
  for (const [qId, list] of Object.entries(answers)) {
    const valid = list.filter(
      (k): k is CgOptionKey => k === 'a' || k === 'b' || k === 'c' || k === 'd'
    );
    if (valid.length > 0) out[qId] = [valid[0]];
  }
  return out;
}

export function getCgCategoryStats(
  questions: CgQuestion[],
  progress: CgProgress,
  slug: string
) {
  const list = questions.filter((q) => q.category === slug);
  let attempted = 0;
  let mastered = 0;
  let missed = 0;
  for (const q of list) {
    const st = progress.questionStats[q.id];
    if (st && st.attempts > 0) {
      attempted++;
      if (st.lastCorrect) mastered++;
      else missed++;
    }
  }
  return {
    total: list.length,
    attempted,
    mastered,
    missed,
    accuracy: attempted > 0 ? Math.round((mastered / attempted) * 100) : 0,
  };
}

// --- Publication status manifest (1 Firestore read for all 1 000 QCM) ---

export function loadCachedCgUnpublishedIds(): string[] {
  try {
    const raw = localStorage.getItem(CG_PUB_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Partial<CgPublicationConfig>;
    return Array.isArray(parsed.unpublishedIds) ? parsed.unpublishedIds : [];
  } catch {
    return [];
  }
}

export async function fetchCgUnpublishedIds(): Promise<string[]> {
  try {
    const snap = await getDoc(doc(db, 'cg_config', 'publication'));
    if (snap.exists()) {
      const data = snap.data() as Partial<CgPublicationConfig>;
      const ids = Array.isArray(data.unpublishedIds)
        ? data.unpublishedIds.filter((s): s is string => typeof s === 'string').slice(0, 1200)
        : [];
      try {
        localStorage.setItem(
          CG_PUB_CACHE_KEY,
          JSON.stringify({
            id: 'publication',
            unpublishedIds: ids,
            updatedAtIso: String(data.updatedAtIso || new Date().toISOString()),
          })
        );
      } catch {
        // Ignore storage quota
      }
      return ids;
    }
    return loadCachedCgUnpublishedIds();
  } catch {
    return loadCachedCgUnpublishedIds();
  }
}

export async function saveCgUnpublishedIds(ids: string[]): Promise<string[]> {
  const path = 'cg_config/publication';
  const clean = Array.from(
    new Set(
      ids
        .map((id) => id.trim())
        .filter((id) => /^[a-zA-Z0-9_-]{3,64}$/.test(id))
    )
  ).slice(0, 1200);
  const nowIso = new Date().toISOString();

  try {
    await setDoc(doc(db, 'cg_config', 'publication'), {
      id: 'publication',
      unpublishedIds: clean,
      updatedAtIso: nowIso,
      updatedAt: serverTimestamp(),
    });
    try {
      localStorage.setItem(
        CG_PUB_CACHE_KEY,
        JSON.stringify({
          id: 'publication',
          unpublishedIds: clean,
          updatedAtIso: nowIso,
        })
      );
    } catch {
      // Ignore storage quota
    }
    return clean;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}
