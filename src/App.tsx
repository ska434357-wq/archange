import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { AdminSaasModal } from './components/AdminSaasModal';
import { CadreAView } from './components/CadreAView';
import { ChallengesView } from './components/ChallengesView';
import { ConcoursAiView } from './components/ConcoursAiView';
import { ConcoursBlancsView } from './components/ConcoursBlancsView';
import { CultureGeneraleView } from './components/CultureGeneraleView';
import { DailyWidget } from './components/DailyWidget';
import { DashboardView } from './components/DashboardView';
import { ExplorerView } from './components/ExplorerView';
import { HelpGuideView } from './components/HelpGuideView';
import { LoginView } from './components/LoginView';
import { NotificationCenter } from './components/NotificationCenter';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { ReviewView } from './components/ReviewView';
import { ScreenProtection } from './components/ScreenProtection';
import {
  SessionRunner,
  type ActiveSessionConfig,
} from './components/SessionRunner';
import { StudyHubView } from './components/StudyHubView';
import { SubjectsView } from './components/SubjectsView';
import { AppShell } from './components/AppShell';
import { useTheme } from './hooks/useTheme';
import { CADRE_A_SUBJECT_MAP } from './data/cadreASubjects';
import { ALL_CG_QUESTIONS, CG_QUESTION_BY_ID } from './data/cultureGenerale';
import { CG_SESSION_SUBJECT_MAP } from './data/cultureGeneraleSubjects';
import { auth, signInWithGoogle, signOutUser } from './firebase';
import {
  loadPublishedCadreABank,
  pullAndMergeCadreAProgress,
  pushCadreAAttemptToCloud,
  pushCadreAProgressToCloud,
} from './services/cadreAService';
import {
  pullAndMergeCloudProgress,
  pushAttemptToCloud,
  pushProgressToCloud,
  submitChallengeEntry,
  type CloudChallenge,
} from './services/cloudSync';
import { verifyCloudLicense } from './services/saasService';
import {
  fetchDailyContentOverride,
  fetchNotificationSettings,
  fetchPublishedNotifications,
  getCurrentBrowserPushSubscription,
  loadDailyChallengeStatus,
  loadDailyQuestionStatus,
  loadReadNotificationIds,
  loadUserNotificationPreferences,
  markDailyQuestionAnsweredForPush,
  saveDailyChallengeStatus,
  saveDailyQuestionStatus,
  saveReadNotificationIds,
  saveUserNotificationPreferences,
} from './services/notificationService';
import type { AiQuestionContext } from './types/ai';
import type {
  AppView,
  ExamAttempt,
  OptionKey,
  Question,
  SubjectSlug,
  UserProgress,
} from './types/bank';
import {
  CADRE_A_EXAM_DURATION_SECONDS,
  type CadreAAttempt,
  type CadreABatch,
  type CadreAModuleManifest,
  type CadreAProgress,
  type CadreAQuestion,
} from './types/cadreA';
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  type AppNotification,
  type DailyChallengeStatus,
  type DailyContentOverride,
  type DailyQuestionStatus,
  type NotificationSettings,
  type NotificationTargetView,
  type UserNotificationPreferences,
} from './types/notifications';
import type { SubscriptionLicense } from './types/saas';
import {
  allExams,
  allQuestions,
  getDefaultProgress,
  loadProgress,
  questionById,
  recordExamResult,
  recordQuestionOutcome,
  saveProgress,
  toggleBookmarkInProgress,
} from './utils/bankStore';
import type {
  CgAttempt,
  CgProgress,
  CgQuestion,
} from './types/cultureGenerale';
import {
  loadCadreAProgress,
  recordCadreAAttempt,
  recordCadreAOutcome,
  saveCadreAPausedExam,
  saveCadreAProgress,
  toCadreAAnswers,
  toSessionQuestion,
  toggleCadreABookmark,
} from './utils/cadreAStore';
import {
  fetchCgUnpublishedIds,
  loadCachedCgUnpublishedIds,
  loadCgProgress,
  recordCgAttempt,
  recordCgOutcome,
  toCgAnswers,
  toCgSessionQuestion,
  toggleCgBookmark,
} from './utils/cultureGeneraleStore';
import {
  clearStoredSubscriberSession,
  formatPlanLabel,
  formatSaasDate,
  isLicenseLocallyValid,
  loadStoredSubscriberSession,
  saveStoredSubscriberSession,
  type StoredSubscriberSession,
} from './utils/saasAuth';
import {
  buildLocalSystemNotifications,
  getDailyChallenge,
  getDailyQuestion,
  getTodayKeyGmt,
} from './utils/dailyEngine';

export default function App() {
  const { isDark, toggleTheme } = useTheme();
  const [progress, setProgress] = useState<UserProgress>(() => loadProgress());
  const [activeView, setActiveView] = useState<AppView>('dashboard');
  const [selectedSubject, setSelectedSubject] =
    useState<SubjectSlug>('actualites-burkina');
  const [activeSession, setActiveSession] =
    useState<ActiveSessionConfig | null>(null);
  const [pendingAiQuestion, setPendingAiQuestion] =
    useState<AiQuestionContext | null>(null);

  // SaaS Subscription & Hidden Admin Console state (adminToken stays strictly in React memory)
  const [saasSession, setSaasSession] = useState<StoredSubscriberSession | null>(() => {
    const stored = loadStoredSubscriberSession();
    if (!stored) return null;
    if (!isLicenseLocallyValid(stored.license)) {
      clearStoredSubscriberSession();
      return null;
    }
    return stored;
  });
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminPreviewAccess, setAdminPreviewAccess] = useState(false);
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [adminModalTab, setAdminModalTab] = useState<
    'saas' | 'cadre-a' | 'notifications' | 'culture-generale'
  >('saas');

  // Notifications & Daily Content state (works for both SaaS codes and Google users)
  const todayKey = useMemo(() => getTodayKeyGmt(), []);
  const [notifCenterOpen, setNotifCenterOpen] = useState(false);
  const [notifInitialTab, setNotifInitialTab] = useState<'all' | 'news' | 'prefs'>('all');
  const [cloudNotifications, setCloudNotifications] = useState<AppNotification[]>([]);
  const [notifSettings, setNotifSettings] = useState<NotificationSettings>(
    DEFAULT_NOTIFICATION_SETTINGS
  );
  const [dailyOverride, setDailyOverride] = useState<DailyContentOverride | null>(null);
  const [readNotifIds, setReadNotifIds] = useState<string[]>(() =>
    loadReadNotificationIds()
  );
  const [notifPrefs, setNotifPrefs] = useState<UserNotificationPreferences>(() =>
    loadUserNotificationPreferences()
  );
  const [dailyQuestionStatus, setDailyQuestionStatus] =
    useState<DailyQuestionStatus | null>(() => loadDailyQuestionStatus(todayKey));
  const [dailyChallengeStatus, setDailyChallengeStatus] =
    useState<DailyChallengeStatus | null>(() => loadDailyChallengeStatus(todayKey));
  const [pushEnabled, setPushEnabled] = useState(false);
  const deepLinkHandledRef = useRef(false);

  // Module Cadre A (ASF & Inspecteur du Trésor) state — isolated from 3,100 QCM bank
  const [cadreAProgress, setCadreAProgress] = useState<CadreAProgress>(() =>
    loadCadreAProgress()
  );
  const [cadreAManifest, setCadreAManifest] =
    useState<CadreAModuleManifest | null>(null);
  const [cadreAQuestions, setCadreAQuestions] = useState<CadreAQuestion[]>([]);
  const [cadreABatches, setCadreABatches] = useState<CadreABatch[]>([]);
  const [cadreALoading, setCadreALoading] = useState(false);
  const [cadreALoadError, setCadreALoadError] = useState<string | null>(null);
  const [cadreAFromCache, setCadreAFromCache] = useState(false);
  const [cadreASourceMode, setCadreASourceMode] = useState<'cloud' | 'bundled'>('cloud');
  const [cadreALoadedOnce, setCadreALoadedOnce] = useState(false);

  // Module Culture Générale (1 000 QCM · 10 catégories) — isolated progress & single-read publication manifest
  const [cgProgress, setCgProgress] = useState<CgProgress>(() => loadCgProgress());
  const [cgUnpublishedIds, setCgUnpublishedIds] = useState<string[]>(() =>
    loadCachedCgUnpublishedIds()
  );

  // Firebase Auth & Cloud Sync state
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [syncStatus, setSyncStatus] = useState<
    'idle' | 'syncing' | 'synced' | 'error'
  >('idle');
  const [lastSyncIso, setLastSyncIso] = useState<string | null>(null);

  const progressRef = useRef(progress);
  progressRef.current = progress;
  const cadreAProgressRef = useRef(cadreAProgress);
  cadreAProgressRef.current = cadreAProgress;
  const syncTimerRef = useRef<number | null>(null);
  const cadreASyncTimerRef = useRef<number | null>(null);

  const runCloudPush = useCallback(
    async (targetUser: User, stateToSync: UserProgress) => {
      setSyncStatus('syncing');
      try {
        await pushProgressToCloud(
          targetUser.uid,
          targetUser.displayName || targetUser.email?.split('@')[0] || 'Candidat',
          stateToSync
        );
        setSyncStatus('synced');
        setLastSyncIso(new Date().toISOString());
      } catch {
        setSyncStatus('error');
      }
    },
    []
  );

  // Background verification of stored subscriber session when online (supports offline PWA grace)
  useEffect(() => {
    if (!saasSession) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    let cancelled = false;
    if (saasSession.token.startsWith('firestore:')) {
      void verifyCloudLicense(saasSession.license.code)
        .then((res) => {
          if (cancelled) return;
          if (!res.valid) {
            clearStoredSubscriberSession();
            setSaasSession(null);
            return;
          }
          if (res.license) {
            const updated: StoredSubscriberSession = {
              token: saasSession.token,
              license: res.license,
            };
            saveStoredSubscriberSession(updated);
            setSaasSession(updated);
          }
        })
        .catch(() => {
          // Offline / transient network error: keep locally valid license active
        });

      return () => {
        cancelled = true;
      };
    }

    void fetch('/api/saas/verify', {
      headers: { Authorization: `Bearer ${saasSession.token}` },
    })
      .then(async (res) => {
        if (cancelled) return;
        const contentType = res.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
          return;
        }
        if (res.status === 401) {
          clearStoredSubscriberSession();
          setSaasSession(null);
          return;
        }
        if (res.ok) {
          const data = (await res.json()) as {
            valid?: boolean;
            license?: SubscriptionLicense;
          };
          if (data.valid && data.license) {
            const updated: StoredSubscriberSession = {
              token: saasSession.token,
              license: data.license,
            };
            saveStoredSubscriberSession(updated);
            setSaasSession(updated);
          }
        }
      })
      .catch(() => {
        // Offline / network transient error: keep locally valid license active
      });

    return () => {
      cancelled = true;
    };
  }, [saasSession?.token]);

  // Auth listener + initial Cloud pull/merge on login
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setSyncStatus('idle');
        return;
      }
      setSyncStatus('syncing');
      try {
        const merged = await pullAndMergeCloudProgress(
          nextUser.uid,
          progressRef.current
        );
        saveProgress(merged);
        setProgress(merged);
        await pushProgressToCloud(
          nextUser.uid,
          nextUser.displayName || nextUser.email?.split('@')[0] || 'Candidat',
          merged
        );
        setSyncStatus('synced');
        setLastSyncIso(new Date().toISOString());

        // Merge Cadre A progress privately when signed in
        const mergedCadreA = await pullAndMergeCadreAProgress(
          nextUser.uid,
          cadreAProgressRef.current
        );
        saveCadreAProgress(mergedCadreA);
        setCadreAProgress(mergedCadreA);
        await pushCadreAProgressToCloud(nextUser.uid, mergedCadreA);
      } catch {
        setSyncStatus('error');
      }
    });
    return unsub;
  }, []);

  const refreshCadreABank = useCallback(async (forceRefresh = false) => {
    setCadreALoading(true);
    setCadreALoadError(null);
    try {
      const res = await loadPublishedCadreABank({ forceRefresh });
      setCadreAManifest(res.manifest);
      setCadreAQuestions(res.questions);
      setCadreABatches(res.batches);
      setCadreAFromCache(res.fromCache);
      setCadreASourceMode(res.sourceMode);
      setCadreALoadedOnce(true);
    } catch (err) {
      setCadreALoadError(
        err instanceof Error ? err.message : 'Erreur de chargement du module.'
      );
    } finally {
      setCadreALoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeView === 'cadre-a' && !cadreALoadedOnce && !cadreALoading) {
      void refreshCadreABank(false);
    }
  }, [activeView, cadreALoadedOnce, cadreALoading, refreshCadreABank]);

  // Single-read sync of Culture Générale publication manifest (1 read cached in localStorage)
  useEffect(() => {
    let cancelled = false;
    void fetchCgUnpublishedIds().then((ids) => {
      if (!cancelled) setCgUnpublishedIds(ids);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const publishedCgQuestions = useMemo(() => {
    const blocked = new Set(cgUnpublishedIds);
    return ALL_CG_QUESTIONS.filter((q) => !blocked.has(q.id));
  }, [cgUnpublishedIds]);

  const scheduleCadreACloudSync = useCallback(
    (nextState: CadreAProgress) => {
      if (!user) return;
      if (cadreASyncTimerRef.current !== null) {
        window.clearTimeout(cadreASyncTimerRef.current);
      }
      cadreASyncTimerRef.current = window.setTimeout(() => {
        void pushCadreAProgressToCloud(user.uid, nextState);
      }, 1500);
    },
    [user]
  );

  const cadreAQuestionById = useMemo(
    () => Object.fromEntries(cadreAQuestions.map((q) => [q.id, q])),
    [cadreAQuestions]
  );

  const scheduleCloudSync = useCallback(
    (nextState: UserProgress) => {
      if (!user) return;
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
      }
      syncTimerRef.current = window.setTimeout(() => {
        void runCloudPush(user, nextState);
      }, 1500);
    },
    [user, runCloudPush]
  );

  const reviewCount = useMemo(() => {
    return Object.values(progress.questionStats).filter(
      (s) => s.attempts > 0 && !s.lastCorrect
    ).length;
  }, [progress.questionStats]);

  const refreshNotificationsData = useCallback(async () => {
    try {
      const [items, sett, override] = await Promise.all([
        fetchPublishedNotifications(),
        fetchNotificationSettings(),
        fetchDailyContentOverride(todayKey),
      ]);
      setCloudNotifications(items);
      setNotifSettings(sett);
      setDailyOverride(override);
    } catch {
      // Offline / transient network error: keep local daily engine active
    }
  }, [todayKey]);

  useEffect(() => {
    void refreshNotificationsData();
    void getCurrentBrowserPushSubscription().then((sub) => {
      setPushEnabled(Boolean(sub));
    });
  }, [refreshNotificationsData]);

  const dailyQuestionData = useMemo(
    () => getDailyQuestion(todayKey, dailyOverride),
    [todayKey, dailyOverride]
  );

  const dailyChallengeData = useMemo(
    () => getDailyChallenge(todayKey, notifSettings, dailyOverride),
    [todayKey, notifSettings, dailyOverride]
  );

  const mergedNotifications = useMemo(() => {
    const localItems = buildLocalSystemNotifications({
      dateKey: todayKey,
      progress,
      settings: notifSettings,
      dailyQuestionStatus,
      dailyChallengeStatus,
      inAppRemindersEnabled: notifPrefs.inAppRemindersEnabled,
    });
    return [...localItems, ...cloudNotifications].sort((a, b) =>
      b.publishAtIso > a.publishAtIso ? 1 : -1
    );
  }, [
    todayKey,
    progress,
    notifSettings,
    dailyQuestionStatus,
    dailyChallengeStatus,
    notifPrefs.inAppRemindersEnabled,
    cloudNotifications,
  ]);

  const unreadNotificationsCount = useMemo(() => {
    const readSet = new Set(readNotifIds);
    return mergedNotifications.filter((n) => !readSet.has(n.id)).length;
  }, [mergedNotifications, readNotifIds]);

  const handleMarkNotifRead = (id: string) => {
    setReadNotifIds((prev) => {
      if (prev.includes(id)) return prev;
      const next = [...prev, id];
      saveReadNotificationIds(next);
      return next;
    });
  };

  const handleMarkAllNotifsRead = () => {
    const allIds = Array.from(
      new Set([...readNotifIds, ...mergedNotifications.map((n) => n.id)])
    );
    saveReadNotificationIds(allIds);
    setReadNotifIds(allIds);
  };

  const handleUpdateNotifPrefs = (next: UserNotificationPreferences) => {
    saveUserNotificationPreferences(next);
    setNotifPrefs(next);
  };

  const handleOpenNotifications = (tab: 'all' | 'news' | 'prefs' = 'all') => {
    setNotifInitialTab(tab);
    setNotifCenterOpen(true);
  };

  const handleStartDailyChallenge = useCallback(() => {
    if (dailyChallengeData.questions.length === 0) return;
    setActiveSession({
      id: `daily-challenge-${todayKey}-${Date.now()}`,
      title: dailyChallengeData.title,
      questions: dailyChallengeData.questions,
      mode: 'exam',
      sessionKind: 'daily_challenge',
      examNumber: null,
      durationSecondsLimit: dailyChallengeData.durationMinutes * 60,
    });
    setActiveView('session');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [dailyChallengeData, todayKey]);

  const handleOpenFullDailyQuestion = useCallback(() => {
    if (!dailyQuestionData?.question) return;
    setActiveSession({
      id: `daily-q-${todayKey}-${Date.now()}`,
      title: `Question du jour · ${todayKey}`,
      questions: [dailyQuestionData.question],
      mode: 'learning',
      sessionKind: 'sprint',
      examNumber: null,
      durationSecondsLimit: null,
    });
    setActiveView('session');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [dailyQuestionData, todayKey]);

  const handleNotificationTarget = useCallback(
    (target: NotificationTargetView) => {
      switch (target) {
        case 'daily-question':
          handleOpenFullDailyQuestion();
          return;
        case 'daily-challenge':
          handleStartDailyChallenge();
          return;
        case 'review':
          setActiveSession(null);
          setActiveView('review');
          break;
        case 'subjects':
          setActiveSession(null);
          setActiveView('subjects');
          break;
        case 'exams':
          setActiveSession(null);
          setActiveView('exams');
          break;
        case 'cadre-a':
          setActiveSession(null);
          setActiveView('cadre-a');
          break;
        default:
          setActiveSession(null);
          setActiveView('dashboard');
          break;
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [handleOpenFullDailyQuestion, handleStartDailyChallenge]
  );

  const handleAnswerDailyQuestion = (
    question: Question,
    selected: OptionKey,
    correct: boolean
  ) => {
    const status: DailyQuestionStatus = {
      dateKey: todayKey,
      questionId: question.id,
      answered: true,
      selectedOption: selected,
      correct,
    };
    saveDailyQuestionStatus(status);
    setDailyQuestionStatus(status);
    void markDailyQuestionAnsweredForPush(todayKey);
    handleRecordSingleOutcome(question.id, correct);
  };

  const handleNavigate = (view: AppView) => {
    if (view !== 'session') {
      setActiveSession(null);
    }
    setActiveView(view);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartSprint = () => {
    const shuffled = [...allQuestions].sort(() => Math.random() - 0.5).slice(0, 15);
    setActiveSession({
      id: `sprint-${Date.now()}`,
      title: 'Série rapide pluridisciplinaire (15 Q)',
      questions: shuffled,
      mode: 'learning',
      sessionKind: 'sprint',
      examNumber: null,
      durationSecondsLimit: null,
    });
    setActiveView('session');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartExam = (examNumber: number, resume = false) => {
    const exam = allExams.find((e) => e.number === examNumber);
    if (!exam) return;
    const qs = exam.questionIds
      .map((id) => questionById[id])
      .filter((q): q is Question => Boolean(q));

    const paused =
      resume && progress.inProgressExam?.examNumber === examNumber
        ? progress.inProgressExam
        : null;

    setActiveSession({
      id: `cb-${examNumber}-${Date.now()}`,
      title: exam.title,
      questions: qs,
      mode: 'exam',
      sessionKind: 'concours_blanc',
      examNumber: exam.number,
      durationSecondsLimit: exam.durationMinutes * 60,
      initialAnswers: paused?.answers,
      initialFlagged: paused?.flaggedIds,
      initialRemainingSeconds: paused?.remainingSeconds,
      initialIndex: paused?.currentIndex,
    });
    setActiveView('session');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartChallenge = (challenge: CloudChallenge) => {
    let qs: Question[] = [];
    if (challenge.examNumber > 0) {
      const exam = allExams.find((e) => e.number === challenge.examNumber);
      if (exam) {
        qs = exam.questionIds
          .map((id) => questionById[id])
          .filter((q): q is Question => Boolean(q));
      }
    } else {
      // Deterministic slice per challenge ID so every challenger gets the same questions
      const pool = allQuestions.filter(
        (q) =>
          challenge.subjectSlug === 'all' || q.subject === challenge.subjectSlug
      );
      qs = pool.slice(0, challenge.questionCount);
    }
    if (qs.length === 0) return;

    setActiveSession({
      id: `defi-${challenge.id}-${Date.now()}`,
      title: challenge.title,
      questions: qs,
      mode: 'exam',
      sessionKind: 'defi',
      examNumber: challenge.examNumber > 0 ? challenge.examNumber : null,
      challengeId: challenge.id,
      durationSecondsLimit: challenge.durationMinutes * 60,
    });
    setActiveView('session');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleViewOfficialCorrige = (examNumber: number) => {
    const exam = allExams.find((e) => e.number === examNumber);
    if (!exam) return;
    const qs = exam.questionIds
      .map((id) => questionById[id])
      .filter((q): q is Question => Boolean(q));

    setActiveSession({
      id: `cb-corrige-${examNumber}`,
      title: exam.title,
      questions: qs,
      mode: 'exam',
      sessionKind: 'concours_blanc',
      examNumber: exam.number,
      durationSecondsLimit: null,
      viewOnlyCorrige: true,
    });
    setActiveView('session');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleReviewAttempt = (attempt: ExamAttempt) => {
    const qs = attempt.questionIds
      .map((id) => questionById[id])
      .filter((q): q is Question => Boolean(q));
    setActiveSession({
      id: attempt.id,
      title: attempt.title,
      questions: qs,
      mode: 'exam',
      sessionKind: attempt.mode,
      examNumber: attempt.examNumber,
      durationSecondsLimit: null,
      viewOnlyCorrige: true,
      existingAttempt: attempt,
    });
    setActiveView('session');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartMistakesReview = () => {
    const missed = Object.entries(progress.questionStats)
      .filter(([, st]) => st.attempts > 0 && !st.lastCorrect)
      .map(([id]) => questionById[id])
      .filter((q): q is Question => Boolean(q));
    if (missed.length === 0) {
      handleNavigate('review');
      return;
    }
    setActiveSession({
      id: `rattrapage-${Date.now()}`,
      title: `Session de rattrapage (${missed.length} Q)`,
      questions: missed.slice(0, 30),
      mode: 'learning',
      sessionKind: 'rattrapage',
      examNumber: null,
      durationSecondsLimit: null,
    });
    setActiveView('session');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleToggleBookmark = (questionId: string) => {
    setProgress((prev) => {
      const next = toggleBookmarkInProgress(prev, questionId);
      scheduleCloudSync(next);
      return next;
    });
  };

  const handleRecordSingleOutcome = (questionId: string, correct: boolean) => {
    setProgress((prev) => {
      const next = recordQuestionOutcome(prev, questionId, correct);
      scheduleCloudSync(next);
      return next;
    });
  };

  const handleCompleteSession = (attempt: ExamAttempt) => {
    const currentChallengeId = activeSession?.challengeId;
    if (attempt.mode === 'daily_challenge') {
      const status: DailyChallengeStatus = {
        dateKey: todayKey,
        completed: true,
        scoreOutOf20: attempt.scoreOutOf20,
        correctCount: attempt.correctCount,
        totalQuestions: attempt.totalQuestions,
      };
      saveDailyChallengeStatus(status);
      setDailyChallengeStatus(status);
    }
    setProgress((prev) => {
      const next = recordExamResult(prev, attempt);
      if (user) {
        void runCloudPush(user, next);
        void pushAttemptToCloud(user.uid, attempt);
        if (currentChallengeId) {
          void submitChallengeEntry({
            uid: user.uid,
            challengeId: currentChallengeId,
            candidateName:
              user.displayName || user.email?.split('@')[0] || 'Candidat',
            correctCount: attempt.correctCount,
            totalQuestions: attempt.totalQuestions,
            scoreOutOf20: attempt.scoreOutOf20,
            durationSeconds: attempt.durationSeconds,
          });
        }
      }
      return next;
    });
  };

  const handleSavePausedExam = (state: UserProgress['inProgressExam']) => {
    setProgress((prev) => {
      const next = { ...prev, inProgressExam: state };
      saveProgress(next);
      return next;
    });
  };

  const handleResetProgress = () => {
    const empty = getDefaultProgress();
    saveProgress(empty);
    setProgress(empty);
    if (user) {
      void runCloudPush(user, empty);
    }
  };

  const handleSaasLoginSuccess = (token: string, license: SubscriptionLicense) => {
    const nextSession = { token, license };
    saveStoredSubscriberSession(nextSession);
    setSaasSession(nextSession);
    setAdminPreviewAccess(false);
    setActiveView('dashboard');
  };

  const handleSaasLogout = () => {
    clearStoredSubscriberSession();
    setSaasSession(null);
    setAdminPreviewAccess(false);
    setActiveSession(null);
    setActiveView('dashboard');
  };

  const handleStartCadreATraining = (title: string, qs: CadreAQuestion[]) => {
    if (qs.length === 0) return;
    setActiveSession({
      id: `cadrea-train-${Date.now()}`,
      title,
      questions: qs.map(toSessionQuestion),
      mode: 'learning',
      sessionKind: 'cadre_a_training',
      examNumber: null,
      durationSecondsLimit: null,
      subjectMetaMap: CADRE_A_SUBJECT_MAP,
    });
    setActiveView('session');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartCadreAMockExam = (qs: CadreAQuestion[], resume = false) => {
    if (qs.length === 0) return;
    const paused = resume ? cadreAProgress.inProgressExam : null;
    setActiveSession({
      id: `cadrea-exam-${Date.now()}`,
      title:
        paused?.title ??
        `Examen blanc Cadre A — ASF & Inspecteur du Trésor (${qs.length} Q)`,
      questions: qs.map(toSessionQuestion),
      mode: 'exam',
      sessionKind: 'cadre_a_exam',
      examNumber: null,
      durationSecondsLimit: CADRE_A_EXAM_DURATION_SECONDS,
      subjectMetaMap: CADRE_A_SUBJECT_MAP,
      initialAnswers: paused?.answers,
      initialFlagged: paused?.flaggedIds,
      initialRemainingSeconds: paused?.remainingSeconds,
      initialIndex: paused?.currentIndex,
    });
    setActiveView('session');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleReviewCadreAAttempt = (attempt: CadreAAttempt) => {
    const qs = attempt.questionIds
      .map((id) => cadreAQuestionById[id])
      .filter((q): q is CadreAQuestion => Boolean(q))
      .map(toSessionQuestion);
    if (qs.length === 0) return;
    setActiveSession({
      id: attempt.id,
      title: attempt.title,
      questions: qs,
      mode: 'exam',
      sessionKind: attempt.mode,
      examNumber: null,
      durationSecondsLimit: null,
      subjectMetaMap: CADRE_A_SUBJECT_MAP,
      viewOnlyCorrige: true,
      existingAttempt: {
        ...attempt,
        examNumber: null,
      },
    });
    setActiveView('session');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartCgTraining = (title: string, qs: CgQuestion[]) => {
    if (qs.length === 0) return;
    setActiveSession({
      id: `cg-train-${Date.now()}`,
      title,
      questions: qs.map((q, idx) => toCgSessionQuestion(q, idx + 1)),
      mode: 'learning',
      sessionKind: 'cg_training',
      examNumber: null,
      durationSecondsLimit: null,
      subjectMetaMap: CG_SESSION_SUBJECT_MAP,
    });
    setActiveView('session');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartCgTimedExam = (
    title: string,
    qs: CgQuestion[],
    durationMinutes: number
  ) => {
    if (qs.length === 0) return;
    setActiveSession({
      id: `cg-exam-${Date.now()}`,
      title,
      questions: qs.map((q, idx) => toCgSessionQuestion(q, idx + 1)),
      mode: 'exam',
      sessionKind: 'cg_exam',
      examNumber: null,
      durationSecondsLimit: durationMinutes * 60,
      subjectMetaMap: CG_SESSION_SUBJECT_MAP,
    });
    setActiveView('session');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleReviewCgAttempt = (attempt: CgAttempt) => {
    const qs = attempt.questionIds
      .map((id) => CG_QUESTION_BY_ID[id])
      .filter((q): q is CgQuestion => Boolean(q))
      .map((q, idx) => toCgSessionQuestion(q, idx + 1));
    if (qs.length === 0) return;
    setActiveSession({
      id: attempt.id,
      title: attempt.title,
      questions: qs,
      mode: 'exam',
      sessionKind: attempt.mode,
      examNumber: null,
      durationSecondsLimit: null,
      subjectMetaMap: CG_SESSION_SUBJECT_MAP,
      viewOnlyCorrige: true,
      existingAttempt: {
        ...attempt,
        examNumber: null,
      },
    });
    setActiveView('session');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const isActiveCadreASession =
    activeSession?.sessionKind === 'cadre_a_training' ||
    activeSession?.sessionKind === 'cadre_a_exam';

  const isActiveCgSession =
    activeSession?.sessionKind === 'cg_training' ||
    activeSession?.sessionKind === 'cg_exam';

  const hasAppAccess = Boolean(saasSession) || (Boolean(adminToken) && adminPreviewAccess);

  // Handle push notification deep links (?open=daily-question|daily-challenge|review|news|exams|cadre-a|culture-generale)
  useEffect(() => {
    if (!hasAppAccess || deepLinkHandledRef.current) return;
    const params = new URLSearchParams(window.location.search);
    const openParam = params.get('open');
    if (!openParam) return;
    deepLinkHandledRef.current = true;

    if (openParam === 'daily-question') {
      handleOpenFullDailyQuestion();
    } else if (openParam === 'daily-challenge') {
      handleStartDailyChallenge();
    } else if (openParam === 'review') {
      setActiveView('review');
    } else if (openParam === 'exams') {
      setActiveView('exams');
    } else if (openParam === 'cadre-a') {
      setActiveView('cadre-a');
    } else if (openParam === 'culture-generale') {
      setActiveView('culture-generale');
    } else if (openParam === 'subjects') {
      setActiveView('subjects');
    } else if (openParam === 'help') {
      setActiveView('help');
    } else if (openParam === 'news') {
      setNotifInitialTab('news');
      setNotifCenterOpen(true);
    }
    try {
      window.history.replaceState({}, '', window.location.pathname);
    } catch {
      // Ignore history API error
    }
  }, [hasAppAccess, handleOpenFullDailyQuestion, handleStartDailyChallenge]);

  const openAdminConsole = (
    nextTab: 'saas' | 'cadre-a' | 'notifications' | 'culture-generale' = 'saas'
  ) => {
    setAdminModalTab(nextTab);
    setAdminModalOpen(true);
  };

  const adminModal = (
    <AdminSaasModal
      isOpen={adminModalOpen}
      adminToken={adminToken}
      hasAppAccess={hasAppAccess}
      initialTab={adminModalTab}
      cgUnpublishedIds={cgUnpublishedIds}
      onCgPublicationChanged={(nextIds) => setCgUnpublishedIds(nextIds)}
      onCadreABankChanged={() => void refreshCadreABank(true)}
      onNotificationsChanged={() => void refreshNotificationsData()}
      onSetAdminToken={(nextToken) => {
        setAdminToken(nextToken);
        if (!nextToken) {
          setAdminPreviewAccess(false);
        }
      }}
      onEnterAsAdmin={() => setAdminPreviewAccess(true)}
      onClose={() => setAdminModalOpen(false)}
    />
  );

  if (!hasAppAccess) {
    return (
      <>
        <LoginView
          onSuccess={handleSaasLoginSuccess}
          onBrandTripleClick={() => openAdminConsole('saas')}
        />
        <OfflineIndicator />
        {adminModal}
      </>
    );
  }

  const watermarkLabel = saasSession
    ? `Concours+ · ${saasSession.license.code}${saasSession.license.candidateName ? ` · ${saasSession.license.candidateName}` : ''}`
    : 'Concours+ · Aperçu Administrateur';

  return (
    <>
      <div className="protected-surface min-h-screen bg-slate-50 text-slate-900">
        <AppShell
          activeView={activeView}
          isDark={isDark}
          reviewCount={reviewCount}
          unreadNotifications={unreadNotificationsCount}
          immersive={activeView === 'session'}
          onNavigate={handleNavigate}
          onQuickStart={handleStartSprint}
          onToggleTheme={toggleTheme}
          onOpenNotifications={() => handleOpenNotifications('all')}
          onBrandTripleClick={() => openAdminConsole('saas')}
        >
          <div>
          {activeView === 'session' && activeSession ? (
            <SessionRunner
              key={activeSession.id}
              config={activeSession}
              progress={progress}
              bookmarksOverride={
                isActiveCadreASession
                  ? cadreAProgress.bookmarks
                  : isActiveCgSession
                    ? cgProgress.bookmarks
                    : undefined
              }
              onRecordSingleOutcome={(qId, ok) => {
                if (isActiveCadreASession) {
                  setCadreAProgress((prev) => {
                    const next = recordCadreAOutcome(prev, qId, ok);
                    scheduleCadreACloudSync(next);
                    return next;
                  });
                } else if (isActiveCgSession) {
                  setCgProgress((prev) => recordCgOutcome(prev, qId, ok));
                } else {
                  handleRecordSingleOutcome(qId, ok);
                }
              }}
              onCompleteSession={(attempt) => {
                if (
                  attempt.mode === 'cadre_a_training' ||
                  attempt.mode === 'cadre_a_exam'
                ) {
                  const caAttempt: CadreAAttempt = {
                    id: attempt.id,
                    mode: attempt.mode,
                    title: attempt.title,
                    dateIso: attempt.dateIso,
                    totalQuestions: attempt.totalQuestions,
                    correctCount: attempt.correctCount,
                    scoreOutOf20: attempt.scoreOutOf20,
                    durationSeconds: attempt.durationSeconds,
                    answers: toCadreAAnswers(attempt.answers),
                    questionIds: attempt.questionIds,
                  };
                  setCadreAProgress((prev) => {
                    const next = recordCadreAAttempt(
                      prev,
                      caAttempt,
                      cadreAQuestionById
                    );
                    if (user) {
                      void pushCadreAProgressToCloud(user.uid, next);
                      void pushCadreAAttemptToCloud(user.uid, caAttempt);
                    }
                    return next;
                  });
                } else if (
                  attempt.mode === 'cg_training' ||
                  attempt.mode === 'cg_exam'
                ) {
                  const cgAttempt: CgAttempt = {
                    id: attempt.id,
                    mode: attempt.mode,
                    title: attempt.title,
                    dateIso: attempt.dateIso,
                    totalQuestions: attempt.totalQuestions,
                    correctCount: attempt.correctCount,
                    scoreOutOf20: attempt.scoreOutOf20,
                    durationSeconds: attempt.durationSeconds,
                    answers: toCgAnswers(attempt.answers),
                    questionIds: attempt.questionIds,
                  };
                  setCgProgress((prev) =>
                    recordCgAttempt(prev, cgAttempt, CG_QUESTION_BY_ID)
                  );
                } else {
                  handleCompleteSession(attempt);
                }
              }}
              onSavePausedExam={handleSavePausedExam}
              onSavePausedCustom={(paused) => {
                if (!activeSession || activeSession.sessionKind !== 'cadre_a_exam') {
                  return;
                }
                setCadreAProgress((prev) =>
                  saveCadreAPausedExam(prev, {
                    title: activeSession.title,
                    questionIds: activeSession.questions.map((q) => q.id),
                    answers: toCadreAAnswers(paused.answers),
                    flaggedIds: paused.flaggedIds,
                    remainingSeconds: paused.remainingSeconds,
                    currentIndex: paused.currentIndex,
                    updatedIso: new Date().toISOString(),
                  })
                );
              }}
              onToggleBookmark={(qId) => {
                if (isActiveCadreASession) {
                  setCadreAProgress((prev) => {
                    const next = toggleCadreABookmark(prev, qId);
                    scheduleCadreACloudSync(next);
                    return next;
                  });
                } else if (isActiveCgSession) {
                  setCgProgress((prev) => toggleCgBookmark(prev, qId));
                } else {
                  handleToggleBookmark(qId);
                }
              }}
              onAskAi={(ctx) => {
                setPendingAiQuestion(ctx);
                setActiveSession(null);
                setActiveView('ai');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onExit={() => {
                const target =
                  activeSession.sessionKind === 'cadre_a_training' ||
                  activeSession.sessionKind === 'cadre_a_exam'
                    ? 'cadre-a'
                    : activeSession.sessionKind === 'cg_training' ||
                        activeSession.sessionKind === 'cg_exam'
                      ? 'culture-generale'
                      : activeSession.sessionKind === 'defi'
                        ? 'challenges'
                        : activeSession.sessionKind === 'concours_blanc'
                          ? 'exams'
                          : activeSession.sessionKind === 'thematique'
                            ? 'subjects'
                            : activeSession.sessionKind === 'rattrapage'
                              ? 'review'
                              : 'dashboard';
                setActiveSession(null);
                setActiveView(target);
              }}
            />
          ) : activeView === 'subjects' ? (
            <SubjectsView
              progress={progress}
              initialSubject={selectedSubject}
              onStartQuiz={(cfg) => {
                setActiveSession({
                  id: `subj-${Date.now()}`,
                  title: cfg.title,
                  questions: cfg.questions,
                  mode: cfg.mode,
                  sessionKind: 'thematique',
                  examNumber: null,
                  durationSecondsLimit: null,
                });
                setActiveView('session');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          ) : activeView === 'study' ? (
            <StudyHubView
              progress={progress}
              onRecordOutcome={handleRecordSingleOutcome}
              onToggleBookmark={handleToggleBookmark}
              onStartQuizFromSheet={(title, qs) => {
                setActiveSession({
                  id: `sheet-${Date.now()}`,
                  title,
                  questions: qs,
                  mode: 'learning',
                  sessionKind: 'thematique',
                  examNumber: null,
                  durationSecondsLimit: null,
                });
                setActiveView('session');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          ) : activeView === 'exams' ? (
            <ConcoursBlancsView
              progress={progress}
              onStartExam={handleStartExam}
              onViewOfficialCorrige={handleViewOfficialCorrige}
            />
          ) : activeView === 'cadre-a' ? (
            <CadreAView
              manifest={cadreAManifest}
              questions={cadreAQuestions}
              batches={cadreABatches}
              progress={cadreAProgress}
              loading={cadreALoading}
              loadError={cadreALoadError}
              fromCache={cadreAFromCache}
              sourceMode={cadreASourceMode}
              onRefresh={() => void refreshCadreABank(true)}
              onStartTraining={handleStartCadreATraining}
              onStartMockExam={handleStartCadreAMockExam}
              onReviewAttempt={handleReviewCadreAAttempt}
              onToggleBookmark={(qId) => {
                setCadreAProgress((prev) => {
                  const next = toggleCadreABookmark(prev, qId);
                  scheduleCadreACloudSync(next);
                  return next;
                });
              }}
              onOpenAdmin={() => openAdminConsole('cadre-a')}
            />
          ) : activeView === 'culture-generale' ? (
            <CultureGeneraleView
              questions={publishedCgQuestions}
              totalBankCount={ALL_CG_QUESTIONS.length}
              progress={cgProgress}
              onStartTraining={handleStartCgTraining}
              onStartTimedExam={handleStartCgTimedExam}
              onReviewAttempt={handleReviewCgAttempt}
              onToggleBookmark={(qId) =>
                setCgProgress((prev) => toggleCgBookmark(prev, qId))
              }
            />
          ) : activeView === 'challenges' ? (
            <ChallengesView
              user={user}
              authReady={authReady}
              syncStatus={syncStatus}
              lastSyncIso={lastSyncIso}
              onSignIn={() => void signInWithGoogle()}
              onSignOut={() => void signOutUser()}
              onManualSync={() => {
                if (user) void runCloudPush(user, progress);
              }}
              onStartChallenge={handleStartChallenge}
            />
          ) : activeView === 'ai' ? (
            <ConcoursAiView
              adminToken={adminToken}
              pendingQuestionContext={pendingAiQuestion}
              onConsumeQuestionContext={() => setPendingAiQuestion(null)}
            />
          ) : activeView === 'explorer' ? (
            <ExplorerView
              progress={progress}
              onToggleBookmark={handleToggleBookmark}
              onStartQuizFromSelection={(title, qs) => {
                setActiveSession({
                  id: `custom-${Date.now()}`,
                  title,
                  questions: qs,
                  mode: 'learning',
                  sessionKind: 'thematique',
                  examNumber: null,
                  durationSecondsLimit: null,
                });
                setActiveView('session');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          ) : activeView === 'review' ? (
            <ReviewView
              progress={progress}
              onToggleBookmark={handleToggleBookmark}
              onResetProgress={handleResetProgress}
              onStartReviewSession={(title, qs) => {
                setActiveSession({
                  id: `review-${Date.now()}`,
                  title,
                  questions: qs,
                  mode: 'learning',
                  sessionKind: 'rattrapage',
                  examNumber: null,
                  durationSecondsLimit: null,
                });
                setActiveView('session');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          ) : activeView === 'help' ? (
            <HelpGuideView
              totalQuestions={allQuestions.length}
              totalExams={allExams.length}
              onNavigate={handleNavigate}
              onStartSprint={handleStartSprint}
              onStartDailyChallenge={handleStartDailyChallenge}
              onStartMistakesReview={handleStartMistakesReview}
              onOpenNotifications={handleOpenNotifications}
            />
          ) : (
            <DashboardView
              progress={progress}
              dailySlot={
                <DailyWidget
                  dateKey={todayKey}
                  dailyQuestion={dailyQuestionData?.question ?? null}
                  dailyNote={dailyQuestionData?.note ?? ''}
                  dailyQuestionStatus={dailyQuestionStatus}
                  dailyChallengeTitle={dailyChallengeData.title}
                  dailyChallengeCount={dailyChallengeData.questions.length}
                  dailyChallengeMinutes={dailyChallengeData.durationMinutes}
                  dailyChallengeStatus={dailyChallengeStatus}
                  dailyQuestionEnabled={notifSettings.dailyQuestionEnabled}
                  dailyChallengeEnabled={notifSettings.dailyChallengeEnabled}
                  pushEnabled={pushEnabled}
                  unreadCount={unreadNotificationsCount}
                  onAnswerDailyQuestion={handleAnswerDailyQuestion}
                  onStartDailyChallenge={handleStartDailyChallenge}
                  onOpenNotifications={handleOpenNotifications}
                  onOpenFullDailyQuestion={handleOpenFullDailyQuestion}
                />
              }
              onNavigate={handleNavigate}
              onSelectSubject={(slug) => {
                setSelectedSubject(slug);
                setActiveView('subjects');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onStartSprint={handleStartSprint}
              onStartExam={handleStartExam}
              onReviewAttempt={handleReviewAttempt}
              onStartMistakesReview={handleStartMistakesReview}
            />
          )}
          </div>

          {activeView !== 'session' && (
            <footer className="mt-14 border-t border-slate-200 bg-white py-6">
              <div className="mx-auto flex max-w-7xl flex-col justify-between gap-3 px-4 text-xs text-slate-500 lg:flex-row lg:items-center sm:px-6 lg:px-8">
                <div className="space-y-1">
                  <p>
                    Concours+ · Base pédagogique intégrale ({allQuestions.length.toLocaleString('fr-FR')} QCM · {allExams.length} Concours Blancs · Grand Livre & Grand Guide)
                  </p>
                  <p>
                    {user
                      ? `Synchronisé dans le Cloud (${user.displayName || user.email})`
                      : 'Sauvegarde locale active · Connectez-vous dans Défis & Cloud pour synchroniser'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  {saasSession ? (
                    <span className="font-mono text-slate-600 tabular-nums">
                      {formatPlanLabel(saasSession.license.planMonths)} · Valide jusqu'au{' '}
                      {formatSaasDate(saasSession.license.expiresAtIso)}
                    </span>
                  ) : (
                    <span className="font-semibold text-sky-800">
                      Mode Aperçu Administrateur
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => handleNavigate('help')}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Aide & Guide
                  </button>
                  <PWAInstallButton variant="inline" />
                  <button
                    type="button"
                    onClick={handleSaasLogout}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Déconnexion
                  </button>
                </div>
              </div>
            </footer>
          )}
        </AppShell>

        <OfflineIndicator />
        <ScreenProtection
          enabled={hasAppAccess}
          watermarkText={watermarkLabel}
          isAdminModalOpen={adminModalOpen}
        />
      </div>
      <NotificationCenter
        isOpen={notifCenterOpen}
        initialTab={notifInitialTab}
        notifications={mergedNotifications}
        readIds={readNotifIds}
        prefs={notifPrefs}
        candidateLabel={
          saasSession?.license.candidateName || user?.displayName || ''
        }
        saasToken={saasSession?.token || null}
        isGoogleSignedIn={Boolean(user)}
        onMarkRead={handleMarkNotifRead}
        onMarkAllRead={handleMarkAllNotifsRead}
        onUpdatePrefs={handleUpdateNotifPrefs}
        onPushStateChanged={setPushEnabled}
        onOpenTarget={handleNotificationTarget}
        onClose={() => setNotifCenterOpen(false)}
      />
      {adminModal}
    </>
  );
}
