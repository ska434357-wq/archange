import type { Question, UserProgress } from '../types/bank';
import type {
  AppNotification,
  DailyChallengeStatus,
  DailyContentOverride,
  DailyQuestionStatus,
  NotificationSettings,
} from '../types/notifications';
import { allQuestions, questionById } from './bankStore';

/** Africa/Ouagadougou is permanently UTC+0 (GMT). */
export function getTodayKeyGmt(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export function formatShortFrenchDate(dateKey: string): string {
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  const parsed = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])));
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(parsed);
  } catch {
    return dateKey;
  }
}

/** Deterministic fast string hash (FNV-1a 32-bit). */
function fnv1a(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Deterministic Mulberry32 PRNG. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getDailyQuestion(
  dateKey: string,
  override?: DailyContentOverride | null
): { question: Question; note: string; isCurated: boolean } | null {
  if (allQuestions.length === 0) return null;

  if (override?.dailyQuestionId && questionById[override.dailyQuestionId]) {
    return {
      question: questionById[override.dailyQuestionId],
      note: override.dailyQuestionNote || '',
      isCurated: true,
    };
  }

  // Prefer single-answer questions with clear explanations for daily micro-learning
  const pool = allQuestions.filter(
    (q) => q.correctAnswers.length === 1 && q.explanation && q.explanation.length >= 20
  );
  const source = pool.length > 0 ? pool : allQuestions;
  const idx = fnv1a(`concours-plus-qdj:${dateKey}`) % source.length;
  return {
    question: source[idx],
    note: '',
    isCurated: false,
  };
}

export function getDailyChallenge(
  dateKey: string,
  settings: NotificationSettings,
  override?: DailyContentOverride | null
): {
  title: string;
  questions: Question[];
  durationMinutes: number;
  isCurated: boolean;
} {
  const desiredCount = Math.max(5, Math.min(10, Math.floor(settings.dailyChallengeCount || 8)));
  const defaultMinutes = Math.max(3, Math.min(30, Math.floor(settings.dailyChallengeMinutes || 10)));

  if (override?.challengeQuestionIds?.length) {
    const curatedQs = override.challengeQuestionIds
      .map((id) => questionById[id])
      .filter((q): q is Question => Boolean(q))
      .slice(0, 10);
    if (curatedQs.length >= 5) {
      return {
        title: override.challengeTitle || `Défi quotidien du ${formatShortFrenchDate(dateKey)}`,
        questions: curatedQs,
        durationMinutes: Math.max(
          3,
          Math.min(30, Math.floor(override.challengeDurationMinutes || defaultMinutes))
        ),
        isCurated: true,
      };
    }
  }

  // Deterministic diverse selection across subjects for today
  const rand = mulberry32(fnv1a(`concours-plus-defi:${dateKey}`));
  const bySubject = new Map<string, Question[]>();
  for (const q of allQuestions) {
    const list = bySubject.get(q.subject);
    if (list) list.push(q);
    else bySubject.set(q.subject, [q]);
  }

  const subjects = Array.from(bySubject.keys());
  for (let i = subjects.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [subjects[i], subjects[j]] = [subjects[j], subjects[i]];
  }

  const selected: Question[] = [];
  const usedIds = new Set<string>();

  // First pass: 1 question per subject for balanced variety
  for (const slug of subjects) {
    if (selected.length >= desiredCount) break;
    const pool = bySubject.get(slug);
    if (!pool || pool.length === 0) continue;
    const q = pool[Math.floor(rand() * pool.length)];
    if (!usedIds.has(q.id)) {
      usedIds.add(q.id);
      selected.push(q);
    }
  }

  // Fallback fill if fewer subjects than desiredCount
  let guard = 0;
  while (selected.length < desiredCount && guard < 100 && allQuestions.length > 0) {
    guard += 1;
    const q = allQuestions[Math.floor(rand() * allQuestions.length)];
    if (!usedIds.has(q.id)) {
      usedIds.add(q.id);
      selected.push(q);
    }
  }

  return {
    title: `Défi quotidien · ${formatShortFrenchDate(dateKey)}`,
    questions: selected,
    durationMinutes: defaultMinutes,
    isCurated: false,
  };
}

function getLastActivityIso(progress: UserProgress): string | null {
  let latest: string | null = null;
  for (const attempt of progress.examHistory) {
    if (attempt.dateIso && (!latest || attempt.dateIso > latest)) {
      latest = attempt.dateIso;
    }
  }
  for (const st of Object.values(progress.questionStats)) {
    if (st.lastAttemptIso && (!latest || st.lastAttemptIso > latest)) {
      latest = st.lastAttemptIso;
    }
  }
  return latest;
}

export function buildLocalSystemNotifications(params: {
  dateKey: string;
  progress: UserProgress;
  settings: NotificationSettings;
  dailyQuestionStatus: DailyQuestionStatus | null;
  dailyChallengeStatus: DailyChallengeStatus | null;
  inAppRemindersEnabled: boolean;
}): AppNotification[] {
  const {
    dateKey,
    progress,
    settings,
    dailyQuestionStatus,
    dailyChallengeStatus,
    inAppRemindersEnabled,
  } = params;

  const list: AppNotification[] = [];
  const todayIso = `${dateKey}T07:00:00.000Z`;
  const frenchDate = formatShortFrenchDate(dateKey);

  if (settings.dailyQuestionEnabled && !dailyQuestionStatus?.answered) {
    list.push({
      id: `local-qdj-${dateKey}`,
      title: `Question du jour · ${frenchDate}`,
      body: 'Une nouvelle question QCM corrigée est prête. Prenez 1 minute pour tester vos réflexes.',
      category: 'question_du_jour',
      priority: 'normal',
      status: 'published',
      targetView: 'daily-question',
      sourceUrl: '',
      publishAtIso: todayIso,
      createdBy: 'system',
      createdAtIso: todayIso,
      origin: 'local',
    });
  }

  if (settings.dailyChallengeEnabled && !dailyChallengeStatus?.completed) {
    list.push({
      id: `local-defi-${dateKey}`,
      title: `Défi quotidien (${settings.dailyChallengeCount} QCM)`,
      body: `Série chronométrée de ${settings.dailyChallengeMinutes} minutes sur plusieurs disciplines. Prêt à battre votre moyenne ?`,
      category: 'defi_quotidien',
      priority: 'important',
      status: 'published',
      targetView: 'daily-challenge',
      sourceUrl: '',
      publishAtIso: `${dateKey}T08:00:00.000Z`,
      createdBy: 'system',
      createdAtIso: `${dateKey}T08:00:00.000Z`,
      origin: 'local',
    });
  }

  if (settings.reminderEnabled && inAppRemindersEnabled) {
    const missedCount = Object.values(progress.questionStats).filter(
      (s) => s.attempts > 0 && !s.lastCorrect
    ).length;

    const lastIso = getLastActivityIso(progress);
    const daysSinceLast = lastIso
      ? Math.floor((Date.now() - new Date(lastIso).getTime()) / (1000 * 60 * 60 * 24))
      : 999;

    if (daysSinceLast >= settings.reminderInactivityDays) {
      list.push({
        id: `local-rappel-inactif-${dateKey}`,
        title: 'Rappel de révision quotidien',
        body:
          lastIso && daysSinceLast < 900
            ? `Votre dernière session remonte à ${daysSinceLast} jour(s). Quelques QCM aujourd'hui maintiennent votre dynamique.`
            : 'Démarrez votre première série rapide aujourd’hui pour lancer votre suivi de progression.',
        category: 'rappel',
        priority: 'normal',
        status: 'published',
        targetView: 'dashboard',
        sourceUrl: '',
        publishAtIso: `${dateKey}T12:00:00.000Z`,
        createdBy: 'system',
        createdAtIso: `${dateKey}T12:00:00.000Z`,
        origin: 'local',
      });
    } else if (missedCount >= 5) {
      list.push({
        id: `local-rappel-erreurs-${dateKey}`,
        title: `${missedCount} erreurs à revoir dans votre carnet`,
        body: 'Consolidez vos points faibles avec une courte session de rattrapage ciblée.',
        category: 'rappel',
        priority: 'normal',
        status: 'published',
        targetView: 'review',
        sourceUrl: '',
        publishAtIso: `${dateKey}T12:00:00.000Z`,
        createdBy: 'system',
        createdAtIso: `${dateKey}T12:00:00.000Z`,
        origin: 'local',
      });
    }
  }

  return list;
}
