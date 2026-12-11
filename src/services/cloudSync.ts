import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { ExamAttempt, OptionKey, UserProgress } from '../types/bank';

export interface CloudChallenge {
  id: string;
  creatorId: string;
  creatorName: string;
  title: string;
  examNumber: number;
  subjectSlug: string;
  questionCount: number;
  durationMinutes: number;
  status: 'open' | 'closed';
  createdAtMs: number;
}

export interface CloudChallengeEntry {
  uid: string;
  challengeId: string;
  candidateName: string;
  correctCount: number;
  totalQuestions: number;
  scoreOutOf20: number;
  durationSeconds: number;
  submittedAtMs: number;
}

function clampString(val: string, maxLen: number, fallback = 'Candidat'): string {
  const trimmed = (val || '').trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLen);
}

function sanitizeId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120) || 'doc_1';
}

export async function pushProgressToCloud(
  uid: string,
  displayName: string,
  progress: UserProgress
): Promise<void> {
  const safeName = clampString(displayName, 80, 'Candidat');
  const safeBookmarks = progress.bookmarks
    .filter((id) => typeof id === 'string' && id.length > 0 && id.length <= 128)
    .slice(0, 200);

  const attemptedEntries = Object.values(progress.questionStats).filter(
    (s) => s.attempts > 0
  );
  const totalAttempted = Math.min(5000, attemptedEntries.length);
  const totalMastered = Math.min(
    5000,
    attemptedEntries.filter((s) => s.lastCorrect).length
  );

  const userPath = `users/${uid}`;
  try {
    await setDoc(doc(db, 'users', uid), {
      uid,
      displayName: safeName,
      bookmarks: safeBookmarks,
      totalMastered,
      totalAttempted,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }

  // Save compact questionStats map
  const statsEntries = Object.entries(progress.questionStats).slice(0, 4500);
  const compactStats: Record<
    string,
    { attempts: number; correct: number; lastCorrect: boolean; lastAttemptIso: string }
  > = {};
  for (const [qId, st] of statsEntries) {
    compactStats[qId] = {
      attempts: Math.max(0, Math.min(999, Math.floor(st.attempts))),
      correct: Math.max(0, Math.min(999, Math.floor(st.correct))),
      lastCorrect: Boolean(st.lastCorrect),
      lastAttemptIso: String(st.lastAttemptIso || new Date().toISOString()).slice(0, 40),
    };
  }

  const statsPath = `users/${uid}/stats/summary`;
  try {
    await setDoc(doc(db, 'users', uid, 'stats', 'summary'), {
      uid,
      stats: compactStats,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, statsPath);
  }
}

export async function pushAttemptToCloud(
  uid: string,
  attempt: ExamAttempt
): Promise<void> {
  const attemptId = sanitizeId(attempt.id);
  const path = `users/${uid}/attempts/${attemptId}`;
  const totalQuestions = Math.max(1, Math.min(200, Math.floor(attempt.totalQuestions)));
  const correctCount = Math.max(
    0,
    Math.min(totalQuestions, Math.floor(attempt.correctCount))
  );
  const scoreOutOf20 = Number(
    Math.max(0, Math.min(20, attempt.scoreOutOf20)).toFixed(2)
  );
  const durationSeconds = Math.max(
    0,
    Math.min(14400, Math.floor(attempt.durationSeconds))
  );
  const qIds = attempt.questionIds.slice(0, 200);
  const cleanAnswers: Record<string, OptionKey[]> = {};
  for (const qId of qIds) {
    if (attempt.answers[qId]?.length) {
      cleanAnswers[qId] = attempt.answers[qId].slice(0, 5);
    }
  }

  try {
    await setDoc(doc(db, 'users', uid, 'attempts', attemptId), {
      uid,
      mode: attempt.mode === 'concours_blanc' ||
        attempt.mode === 'thematique' ||
        attempt.mode === 'rattrapage' ||
        attempt.mode === 'sprint'
        ? attempt.mode
        : 'defi',
      examNumber:
        attempt.examNumber !== null
          ? Math.max(0, Math.min(30, Math.floor(attempt.examNumber)))
          : 0,
      title: clampString(attempt.title, 140, 'Session'),
      totalQuestions,
      correctCount,
      scoreOutOf20,
      durationSeconds,
      questionIds: qIds,
      answers: cleanAnswers,
      dateIso: String(attempt.dateIso || new Date().toISOString()).slice(0, 40),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function pullAndMergeCloudProgress(
  uid: string,
  localProgress: UserProgress
): Promise<UserProgress> {
  let cloudBookmarks: string[] = [];
  let cloudStats: UserProgress['questionStats'] = {};
  let cloudAttempts: ExamAttempt[] = [];

  try {
    const profileSnap = await getDoc(doc(db, 'users', uid));
    if (profileSnap.exists()) {
      const data = profileSnap.data();
      if (Array.isArray(data.bookmarks)) {
        cloudBookmarks = data.bookmarks.filter((x): x is string => typeof x === 'string');
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${uid}`);
  }

  try {
    const statsSnap = await getDoc(doc(db, 'users', uid, 'stats', 'summary'));
    if (statsSnap.exists()) {
      const data = statsSnap.data();
      if (data.stats && typeof data.stats === 'object') {
        cloudStats = data.stats as UserProgress['questionStats'];
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${uid}/stats/summary`);
  }

  try {
    const attemptsQ = query(collection(db, 'users', uid, 'attempts'), limit(50));
    const snap = await getDocs(attemptsQ);
    cloudAttempts = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        mode: data.mode,
        examNumber: data.examNumber === 0 ? null : Number(data.examNumber),
        title: String(data.title || 'Session'),
        dateIso: String(data.dateIso || new Date().toISOString()),
        totalQuestions: Number(data.totalQuestions || 0),
        correctCount: Number(data.correctCount || 0),
        scoreOutOf20: Number(data.scoreOutOf20 || 0),
        durationSeconds: Number(data.durationSeconds || 0),
        questionIds: Array.isArray(data.questionIds) ? data.questionIds : [],
        answers: (data.answers || {}) as Record<string, OptionKey[]>,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${uid}/attempts`);
  }

  // Merge bookmarks
  const mergedBookmarks = Array.from(
    new Set([...localProgress.bookmarks, ...cloudBookmarks])
  ).slice(0, 200);

  // Merge questionStats keeping higher attempts / latest timestamp
  const mergedStats: UserProgress['questionStats'] = { ...cloudStats };
  for (const [qId, localSt] of Object.entries(localProgress.questionStats)) {
    const cSt = mergedStats[qId];
    if (!cSt || localSt.lastAttemptIso > cSt.lastAttemptIso) {
      mergedStats[qId] = {
        attempts: Math.max(localSt.attempts, cSt?.attempts ?? 0),
        correct: Math.max(localSt.correct, cSt?.correct ?? 0),
        lastCorrect: localSt.lastCorrect,
        lastAttemptIso: localSt.lastAttemptIso,
      };
    }
  }

  // Merge examHistory deduplicating by ID
  const attemptMap = new Map<string, ExamAttempt>();
  for (const a of cloudAttempts) attemptMap.set(a.id, a);
  for (const a of localProgress.examHistory) attemptMap.set(sanitizeId(a.id), a);
  const mergedHistory = Array.from(attemptMap.values())
    .sort((a, b) => (b.dateIso > a.dateIso ? 1 : -1))
    .slice(0, 100);

  return {
    ...localProgress,
    bookmarks: mergedBookmarks,
    questionStats: mergedStats,
    examHistory: mergedHistory,
  };
}

// --- Challenges & Leaderboard ---

export function subscribeOpenChallenges(
  onUpdate: (challenges: CloudChallenge[]) => void
): Unsubscribe {
  const path = 'challenges';
  const q = query(
    collection(db, path),
    where('status', '==', 'open'),
    limit(30)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: CloudChallenge[] = snapshot.docs.map((d) => {
        const data = d.data();
        const ts = data.createdAt?.toMillis ? data.createdAt.toMillis() : Date.now();
        return {
          id: d.id,
          creatorId: String(data.creatorId || ''),
          creatorName: String(data.creatorName || 'Candidat'),
          title: String(data.title || 'Défi Concours+'),
          examNumber: Number(data.examNumber || 0),
          subjectSlug: String(data.subjectSlug || 'all'),
          questionCount: Number(data.questionCount || 50),
          durationMinutes: Number(data.durationMinutes || 45),
          status: data.status === 'closed' ? 'closed' : 'open',
          createdAtMs: ts,
        };
      });
      list.sort((a, b) => b.createdAtMs - a.createdAtMs);
      onUpdate(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function createCloudChallenge(params: {
  creatorId: string;
  creatorName: string;
  title: string;
  examNumber: number;
  subjectSlug: string;
  questionCount: number;
  durationMinutes: number;
}): Promise<string> {
  const id = `defi_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `challenges/${id}`;
  try {
    await setDoc(doc(db, 'challenges', id), {
      creatorId: params.creatorId,
      creatorName: clampString(params.creatorName, 80, 'Candidat'),
      title: clampString(params.title, 120, 'Défi Concours+'),
      examNumber: Math.max(0, Math.min(30, Math.floor(params.examNumber))),
      subjectSlug: clampString(params.subjectSlug, 40, 'all'),
      questionCount: Math.max(5, Math.min(50, Math.floor(params.questionCount))),
      durationMinutes: Math.max(5, Math.min(60, Math.floor(params.durationMinutes))),
      status: 'open',
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function closeCloudChallenge(challengeId: string): Promise<void> {
  const path = `challenges/${challengeId}`;
  try {
    await updateDoc(doc(db, 'challenges', challengeId), {
      status: 'closed',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeChallengeLeaderboard(
  challengeId: string,
  onUpdate: (entries: CloudChallengeEntry[]) => void
): Unsubscribe {
  const path = `challenges/${challengeId}/entries`;
  const q = query(
    collection(db, 'challenges', challengeId, 'entries'),
    where('challengeId', '==', challengeId),
    limit(50)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const entries: CloudChallengeEntry[] = snapshot.docs.map((d) => {
        const data = d.data();
        const ts = data.submittedAt?.toMillis ? data.submittedAt.toMillis() : Date.now();
        return {
          uid: String(data.uid || d.id),
          challengeId: String(data.challengeId || challengeId),
          candidateName: String(data.candidateName || 'Candidat'),
          correctCount: Number(data.correctCount || 0),
          totalQuestions: Number(data.totalQuestions || 50),
          scoreOutOf20: Number(data.scoreOutOf20 || 0),
          durationSeconds: Number(data.durationSeconds || 0),
          submittedAtMs: ts,
        };
      });
      entries.sort((a, b) => {
        if (b.scoreOutOf20 !== a.scoreOutOf20) return b.scoreOutOf20 - a.scoreOutOf20;
        return a.durationSeconds - b.durationSeconds;
      });
      onUpdate(entries);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function submitChallengeEntry(params: {
  uid: string;
  challengeId: string;
  candidateName: string;
  correctCount: number;
  totalQuestions: number;
  scoreOutOf20: number;
  durationSeconds: number;
}): Promise<void> {
  const path = `challenges/${params.challengeId}/entries/${params.uid}`;
  const totalQuestions = Math.max(5, Math.min(50, Math.floor(params.totalQuestions)));
  const correctCount = Math.max(0, Math.min(totalQuestions, Math.floor(params.correctCount)));
  const scoreOutOf20 = Number(Math.max(0, Math.min(20, params.scoreOutOf20)).toFixed(2));
  const durationSeconds = Math.max(0, Math.min(7200, Math.floor(params.durationSeconds)));

  try {
    await setDoc(doc(db, 'challenges', params.challengeId, 'entries', params.uid), {
      uid: params.uid,
      challengeId: params.challengeId,
      candidateName: clampString(params.candidateName, 80, 'Candidat'),
      correctCount,
      totalQuestions,
      scoreOutOf20,
      durationSeconds,
      submittedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
