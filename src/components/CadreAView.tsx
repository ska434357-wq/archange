import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  EyeOff,
  History,
  Layers,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
} from 'lucide-react';
import { CADRE_A_SUBJECTS, CADRE_A_SUBJECT_MAP } from '../data/cadreASubjects';
import {
  CADRE_A_EXAM_DURATION_SECONDS,
  CADRE_A_PROVENANCE_LABELS,
  CADRE_A_TARGET_QUESTIONS,
  type CadreAAttempt,
  type CadreABatch,
  type CadreAModuleManifest,
  type CadreAOptionKey,
  type CadreAProgress,
  type CadreAQuestion,
  type CadreASubjectSlug,
} from '../types/cadreA';
import { formatDuration, formatFrenchDate } from '../utils/bankStore';
import { getCadreASubjectStats } from '../utils/cadreAStore';

type CadreATab = 'overview' | 'subjects' | 'explorer' | 'favorites' | 'history';

interface CadreAViewProps {
  manifest: CadreAModuleManifest | null;
  questions: CadreAQuestion[];
  batches: CadreABatch[];
  progress: CadreAProgress;
  loading: boolean;
  loadError: string | null;
  fromCache: boolean;
  sourceMode?: 'cloud' | 'bundled';
  onRefresh: () => void;
  onStartTraining: (title: string, selectedQuestions: CadreAQuestion[]) => void;
  onStartMockExam: (selectedQuestions: CadreAQuestion[], resume?: boolean) => void;
  onReviewAttempt: (attempt: CadreAAttempt) => void;
  onToggleBookmark: (questionId: string) => void;
  onOpenAdmin: () => void;
}

const EXPLORER_PAGE_SIZE = 20;

export function CadreAView({
  manifest,
  questions,
  batches,
  progress,
  loading,
  loadError,
  fromCache,
  sourceMode = 'cloud',
  onRefresh,
  onStartTraining,
  onStartMockExam,
  onReviewAttempt,
  onToggleBookmark,
  onOpenAdmin,
}: CadreAViewProps) {
  const [tab, setTab] = useState<CadreATab>('overview');

  // Training builder state
  const [trainSubject, setTrainSubject] = useState<'ALL' | CadreASubjectSlug>('ALL');
  const [trainChapter, setTrainChapter] = useState<string>('ALL');
  const [trainDifficulty, setTrainDifficulty] = useState<
    'ALL' | 'facile' | 'moyen' | 'difficile'
  >('ALL');
  const [trainCount, setTrainCount] = useState<number>(20);
  const [trainRandom, setTrainRandom] = useState<boolean>(true);

  // Explorer search state
  const [query, setQuery] = useState('');
  const [subjectFilter, setSubjectFilter] = useState<'ALL' | CadreASubjectSlug>('ALL');
  const [chapterFilter, setChapterFilter] = useState<string>('ALL');
  const [difficultyFilter, setDifficultyFilter] = useState<
    'ALL' | 'facile' | 'moyen' | 'difficile'
  >('ALL');
  const [statusFilter, setStatusFilter] = useState<
    'ALL' | 'unseen' | 'mastered' | 'missed' | 'bookmarked'
  >('ALL');
  const [explorerRandom, setExplorerRandom] = useState<boolean>(true);
  const [page, setPage] = useState(1);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});

  // Progress & KPIs
  const attemptedEntries = useMemo(
    () =>
      Object.entries(progress.questionStats).filter(([, s]) => s.attempts > 0),
    [progress.questionStats]
  );
  const masteredCount = useMemo(
    () => attemptedEntries.filter(([, s]) => s.lastCorrect).length,
    [attemptedEntries]
  );
  const missedQuestions = useMemo(
    () =>
      questions.filter((q) => {
        const st = progress.questionStats[q.id];
        return Boolean(st && st.attempts > 0 && !st.lastCorrect);
      }),
    [questions, progress.questionStats]
  );
  const favoriteQuestions = useMemo(
    () => questions.filter((q) => progress.bookmarks.includes(q.id)),
    [questions, progress.bookmarks]
  );
  const mockExamsCompleted = useMemo(
    () => progress.examHistory.filter((h) => h.mode === 'cadre_a_exam').length,
    [progress.examHistory]
  );
  const avgOutOf20 =
    progress.examHistory.length > 0
      ? (
          progress.examHistory.reduce((acc, a) => acc + a.scoreOutOf20, 0) /
          progress.examHistory.length
        ).toFixed(1)
      : '—';

  const targetCount = manifest?.targetQuestionCount ?? CADRE_A_TARGET_QUESTIONS;
  const importedPct = Math.min(100, Math.round((questions.length / targetCount) * 100));

  // Dynamic chapters per subject (combines predefined taxonomy + imported chapters)
  const chaptersBySubject = useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const s of CADRE_A_SUBJECTS) {
      map[s.slug] = [...s.chapters];
    }
    for (const q of questions) {
      if (!map[q.subject]) map[q.subject] = [];
      if (q.chapter && !map[q.subject].includes(q.chapter)) {
        map[q.subject].push(q.chapter);
      }
    }
    return map;
  }, [questions]);

  const availableChaptersForTrain =
    trainSubject === 'ALL' ? [] : chaptersBySubject[trainSubject] ?? [];
  const availableChaptersForFilter =
    subjectFilter === 'ALL' ? [] : chaptersBySubject[subjectFilter] ?? [];

  // Filtered questions for explorer
  const filteredQuestions = useMemo(() => {
    const qLower = query.trim().toLowerCase();
    return questions.filter((item) => {
      if (subjectFilter !== 'ALL' && item.subject !== subjectFilter) return false;
      if (chapterFilter !== 'ALL' && item.chapter !== chapterFilter) return false;
      if (difficultyFilter !== 'ALL' && item.difficulty !== difficultyFilter) return false;

      if (statusFilter !== 'ALL') {
        const st = progress.questionStats[item.id];
        if (statusFilter === 'unseen' && st && st.attempts > 0) return false;
        if (statusFilter === 'mastered' && (!st || !st.lastCorrect)) return false;
        if (statusFilter === 'missed' && (!st || st.lastCorrect)) return false;
        if (statusFilter === 'bookmarked' && !progress.bookmarks.includes(item.id)) {
          return false;
        }
      }

      if (qLower) {
        const hay = [
          item.id,
          item.question,
          item.chapter,
          item.correction || '',
          item.explanation,
          item.reference || '',
          item.keywords.join(' '),
          item.options.a,
          item.options.b,
          item.options.c,
          item.options.d,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(qLower)) return false;
      }
      return true;
    });
  }, [questions, query, subjectFilter, chapterFilter, difficultyFilter, statusFilter, progress]);

  const totalPages = Math.max(1, Math.ceil(filteredQuestions.length / EXPLORER_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filteredQuestions.slice(
    (safePage - 1) * EXPLORER_PAGE_SIZE,
    safePage * EXPLORER_PAGE_SIZE
  );

  const launchConfiguredTraining = () => {
    let pool = questions;
    if (trainSubject !== 'ALL') {
      pool = pool.filter((q) => q.subject === trainSubject);
    }
    if (trainChapter !== 'ALL') {
      pool = pool.filter((q) => q.chapter === trainChapter);
    }
    if (trainDifficulty !== 'ALL') {
      pool = pool.filter((q) => q.difficulty === trainDifficulty);
    }
    if (pool.length === 0) return;

    const ordered = trainRandom
      ? [...pool].sort(() => Math.random() - 0.5)
      : [...pool].sort((a, b) => a.orderIndex - b.orderIndex);
    const picked = ordered.slice(0, trainCount);
    const subjLabel =
      trainSubject === 'ALL'
        ? 'Toutes matières'
        : CADRE_A_SUBJECT_MAP[trainSubject].shortLabel;
    const diffLabel =
      trainDifficulty === 'ALL' ? '' : ` · ${trainDifficulty}`;
    const title = `Entraînement Cadre A — ${subjLabel}${trainChapter !== 'ALL' ? ` · ${trainChapter}` : ''}${diffLabel} (${picked.length} Q)`;
    onStartTraining(title, picked);
  };

  const launchMockExam2h = () => {
    if (questions.length === 0) return;
    const shuffled = [...questions]
      .sort(() => Math.random() - 0.5)
      .slice(0, 100);
    onStartMockExam(shuffled, false);
  };

  const toggleReveal = (id: string) => {
    setRevealedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const renderQuestionCard = (item: CadreAQuestion) => {
    const subj = CADRE_A_SUBJECT_MAP[item.subject];
    const revealed = Boolean(revealedIds[item.id]);
    const isBookmarked = progress.bookmarks.includes(item.id);
    const st = progress.questionStats[item.id];
    const optionKeys: CadreAOptionKey[] = ['a', 'b', 'c', 'd'];

    return (
      <article
        key={item.id}
        className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
      >
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {item.id.includes('-') && item.id.length <= 12
                  ? item.id
                  : `Q${item.orderIndex}`}
              </span>
              <span aria-hidden="true">·</span>
              <span className={`font-semibold ${subj?.accentText ?? 'text-sky-700'}`}>
                {subj?.shortLabel ?? item.subject}
              </span>
              <span aria-hidden="true">·</span>
              <span>{item.chapter}</span>
              <span aria-hidden="true">·</span>
              <span className="capitalize">{item.difficulty}</span>
              {st && st.attempts > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span
                    className={
                      st.lastCorrect
                        ? 'font-semibold text-emerald-700'
                        : 'font-semibold text-rose-700'
                    }
                  >
                    {st.lastCorrect ? 'Maîtrisée' : 'À revoir'}
                  </span>
                </>
              )}
            </div>
            <h3 className="text-base font-semibold text-slate-950 leading-snug">
              {item.question}
            </h3>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => toggleReveal(item.id)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {revealed ? (
                <>
                  <EyeOff className="h-3.5 w-3.5" />
                  <span>Masquer</span>
                </>
              ) : (
                <>
                  <Eye className="h-3.5 w-3.5" />
                  <span>Corrigé</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => onToggleBookmark(item.id)}
              aria-label={isBookmarked ? 'Retirer des favoris' : 'Ajouter aux favoris'}
              className={`rounded-lg border p-1.5 transition-colors ${
                isBookmarked
                  ? 'border-sky-200 bg-sky-50 text-sky-700'
                  : 'border-slate-200 text-slate-400 hover:text-slate-700'
              }`}
            >
              <Bookmark className={`h-4 w-4 ${isBookmarked ? 'fill-current' : ''}`} />
            </button>
          </div>
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          {optionKeys.map((key) => {
            const isCorrect = revealed && item.correctAnswer === key;
            return (
              <div
                key={key}
                className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-sm ${
                  isCorrect
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-950 font-medium'
                    : 'border-slate-200 bg-slate-50/40 text-slate-700'
                }`}
              >
                <span className="font-mono text-xs font-semibold uppercase mt-0.5">
                  {key})
                </span>
                <span className="flex-1">{item.options[key]}</span>
                {isCorrect && (
                  <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" />
                )}
              </div>
            );
          })}
        </div>

        {revealed && (
          <div className="rounded-lg bg-slate-50 px-4 py-3 text-xs leading-relaxed text-slate-700 space-y-1.5">
            {item.correction && (
              <p className="font-semibold text-slate-900">{item.correction}</p>
            )}
            <p>{item.explanation}</p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-slate-500">
              <span>
                Origine :{' '}
                <strong className="font-medium text-slate-700">
                  {CADRE_A_PROVENANCE_LABELS[item.provenance]}
                </strong>
              </span>
              {item.reference && (
                <span>
                  Référence : {item.reference}
                  {item.sourceYear ? ` (${item.sourceYear})` : ''}
                </span>
              )}
              {item.sourceUrl && /^https:\/\//i.test(item.sourceUrl) && (
                <a
                  href={item.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-sky-700 hover:underline"
                >
                  Consulter la source
                </a>
              )}
            </div>
          </div>
        )}
      </article>
    );
  };

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-8">
      {/* Module Header */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 space-y-6">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-start">
          <div className="space-y-2 max-w-3xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-sky-800">
              Concours Professionnels – Cadre A · DIGISOLIA
            </p>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl lg:text-4xl">
              Administrateur des services financiers et inspecteur du Trésor
            </h1>
            <p className="text-sm text-slate-600 sm:text-base">
              Ministère de l’Économie et des Finances du Burkina Faso · Banque évolutive de{' '}
              {targetCount.toLocaleString('fr-FR')} QCM (4 propositions, 1 seule bonne réponse,
              correction expliquée) structurée par lots de 100.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{fromCache ? 'Actualiser (cache)' : 'Actualiser'}</span>
            </button>
            <button
              type="button"
              onClick={onOpenAdmin}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Settings className="h-3.5 w-3.5" />
              <span>Gestion QCM</span>
            </button>
          </div>
        </div>

        {/* Sub-navigation Tabs */}
        <div
          role="tablist"
          aria-label="Sections du module Cadre A"
          className="flex flex-wrap gap-1 border-t border-slate-200 pt-4"
        >
          {(
            [
              { id: 'overview', label: "Vue d'ensemble" },
              { id: 'subjects', label: `Matières & Chapitres (${CADRE_A_SUBJECTS.length})` },
              { id: 'explorer', label: `Banque & Recherche (${questions.length})` },
              { id: 'favorites', label: `Favoris (${favoriteQuestions.length})` },
              { id: 'history', label: `Historique (${progress.examHistory.length})` },
            ] as const
          ).map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setTab(t.id)}
                className={`rounded-lg px-3.5 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-sky-700 text-white font-semibold'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-950'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </section>

      {loadError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-5 py-3.5 text-sm text-rose-800"
        >
          Erreur lors du chargement de la banque Cadre A : {loadError}
        </div>
      )}

      {sourceMode === 'bundled' && questions.length > 0 && (
        <div className="flex flex-col justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50/60 px-5 py-3 text-xs text-slate-700 sm:flex-row sm:items-center">
          <span>
            Catalogue vérifié de <strong>{questions.length.toLocaleString('fr-FR')} QCM</strong> (10 lots de 100) actif immédiatement.
            Pour l’enregistrer définitivement dans Cloud Firestore, utilisez l’importateur administrateur.
          </span>
          <button
            type="button"
            onClick={onOpenAdmin}
            className="font-semibold text-sky-800 hover:underline whitespace-nowrap text-left sm:text-right"
          >
            Synchroniser (Admin)
          </button>
        </div>
      )}

      {/* Paused 2h Mock Exam Resume Banner */}
      {progress.inProgressExam && questions.length > 0 && (
        <section className="flex flex-col justify-between gap-4 rounded-xl border border-sky-200 bg-sky-50/70 px-6 py-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <Clock className="h-5 w-5 text-sky-700 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-slate-900">
                Examen blanc en pause : {progress.inProgressExam.title}
              </p>
              <p className="text-xs text-slate-600 tabular-nums">
                {Object.keys(progress.inProgressExam.answers).length} /{' '}
                {progress.inProgressExam.questionIds.length} réponses · Temps restant :{' '}
                {formatDuration(progress.inProgressExam.remainingSeconds)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              const pausedQs = progress.inProgressExam!.questionIds
                .map((id) => questions.find((q) => q.id === id))
                .filter((q): q is CadreAQuestion => Boolean(q));
              if (pausedQs.length > 0) {
                onStartMockExam(pausedQs, true);
              }
            }}
            className="inline-flex items-center justify-center rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800 whitespace-nowrap"
          >
            Reprendre l’examen
          </button>
        </section>
      )}

      {/* 4 KPI Strip */}
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Banque publiée</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-950 tabular-nums">
            {questions.length.toLocaleString('fr-FR')} / {targetCount.toLocaleString('fr-FR')}
          </p>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full bg-sky-700 transition-all duration-300"
              style={{ width: `${importedPct}%` }}
            />
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Questions maîtrisées</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-950 tabular-nums">
            {masteredCount} / {questions.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {attemptedEntries.length} tentée(s) · {missedQuestions.length} à revoir
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Examens blancs 2 h</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-950 tabular-nums">
            {mockExamsCompleted}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Chronomètre officiel 02:00:00
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Moyenne générale</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-950 tabular-nums">
            {avgOutOf20} / 20
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {batches.length} lot(s) de 100 importé(s)
          </p>
        </div>
      </section>

      {/* Empty Ready-to-Import State */}
      {!loading && questions.length === 0 && (
        <section className="rounded-xl border border-dashed border-slate-300 bg-white p-8 sm:p-10 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-sky-200 bg-sky-50 text-sky-700">
            <Layers className="h-6 w-6" />
          </div>
          <div className="space-y-1.5 max-w-xl mx-auto">
            <h2 className="font-display text-xl font-semibold text-slate-950">
              Architecture prête pour les 1 000 QCM
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Aucune question n’est encore importée dans ce module. L’espace administrateur
              inclut un importateur JSON/CSV par lots de 100 avec validation stricte des 4
              propositions, de la bonne réponse unique et des explications.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={onOpenAdmin}
              className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-800"
            >
              <Settings className="h-4 w-4" />
              <span>Ouvrir l’importateur par lots (Admin)</span>
            </button>
          </div>
        </section>
      )}

      {/* TAB: OVERVIEW */}
      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Training Builder Card */}
            <section className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-6 space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <h2 className="font-display text-xl font-semibold text-slate-950">
                    Mode entraînement expliqué
                  </h2>
                  <p className="text-xs text-slate-600 sm:text-sm">
                    Choisissez une matière, un chapitre et le nombre de questions. La
                    correction commentée s’affiche immédiatement après chaque réponse.
                  </p>
                </div>
                <BookOpen className="h-5 w-5 text-sky-700 shrink-0" />
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label
                    htmlFor="cadrea-train-subject"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Matière
                  </label>
                  <select
                    id="cadrea-train-subject"
                    value={trainSubject}
                    onChange={(e) => {
                      setTrainSubject(e.target.value as 'ALL' | CadreASubjectSlug);
                      setTrainChapter('ALL');
                    }}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-700 focus:outline-none"
                  >
                    <option value="ALL">Toutes les matières</option>
                    {CADRE_A_SUBJECTS.map((s) => (
                      <option key={s.slug} value={s.slug}>
                        {s.shortLabel}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="cadrea-train-chapter"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Chapitre
                  </label>
                  <select
                    id="cadrea-train-chapter"
                    disabled={trainSubject === 'ALL'}
                    value={trainChapter}
                    onChange={(e) => setTrainChapter(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-50 disabled:text-slate-400 focus:border-sky-700 focus:outline-none"
                  >
                    <option value="ALL">Tous les chapitres</option>
                    {availableChaptersForTrain.map((ch) => (
                      <option key={ch} value={ch}>
                        {ch}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="cadrea-train-difficulty"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Difficulté
                  </label>
                  <select
                    id="cadrea-train-difficulty"
                    value={trainDifficulty}
                    onChange={(e) =>
                      setTrainDifficulty(
                        e.target.value as 'ALL' | 'facile' | 'moyen' | 'difficile'
                      )
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-700 focus:outline-none"
                  >
                    <option value="ALL">Tous niveaux</option>
                    <option value="facile">Facile</option>
                    <option value="moyen">Moyen</option>
                    <option value="difficile">Difficile</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="cadrea-train-count"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Nombre de QCM
                  </label>
                  <select
                    id="cadrea-train-count"
                    value={trainCount}
                    onChange={(e) => setTrainCount(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-700 focus:outline-none"
                  >
                    <option value={10}>10 questions</option>
                    <option value={20}>20 questions</option>
                    <option value={40}>40 questions</option>
                    <option value={50}>50 questions</option>
                    <option value={100}>100 questions</option>
                  </select>
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={trainRandom}
                  onChange={(e) => setTrainRandom(e.target.checked)}
                  className="rounded border-slate-300 text-sky-700 focus:ring-sky-700"
                />
                <span>Affichage et tirage aléatoires des questions</span>
              </label>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={questions.length === 0}
                  onClick={launchConfiguredTraining}
                  className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Play className="h-4 w-4" />
                  <span>Démarrer l’entraînement</span>
                </button>
                {missedQuestions.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      onStartTraining(
                        `Rattrapage Cadre A (${missedQuestions.length} Q)`,
                        missedQuestions.slice(0, 30)
                      )
                    }
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>Corriger {missedQuestions.length} erreur(s)</span>
                  </button>
                )}
              </div>
            </section>

            {/* 2-Hour Mock Exam Card */}
            <section className="lg:col-span-5 flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-900 p-6 text-white space-y-5">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-sky-200">
                  <span className="font-semibold uppercase tracking-wider">
                    Conditions réelles
                  </span>
                  <span className="font-mono tabular-nums">
                    {formatDuration(CADRE_A_EXAM_DURATION_SECONDS)}
                  </span>
                </div>
                <h2 className="font-display text-xl font-semibold text-white">
                  Examen blanc chronométré (2 h)
                </h2>
                <p className="text-sm leading-relaxed text-slate-300">
                  Épreuve complète de jusqu’à 100 QCM tirés aléatoirement sur l’ensemble
                  des matières, chronomètre de 2 heures, sauvegarde de pause et bilan
                  détaillé noté sur 20.
                </p>
              </div>

              <button
                type="button"
                disabled={questions.length === 0}
                onClick={launchMockExam2h}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-sky-500 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Clock className="h-4 w-4" />
                <span>
                  Lancer l’examen blanc ({Math.min(100, questions.length)} Q · 2 h)
                </span>
              </button>
            </section>
          </div>

          {/* 9 Specialized Disciplines Overview Grid */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-display text-xl font-semibold text-slate-950">
                Programme par matière
              </h2>
              <button
                type="button"
                onClick={() => setTab('subjects')}
                className="text-sm font-semibold text-sky-700 hover:text-sky-800"
              >
                Voir tous les chapitres
              </button>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {CADRE_A_SUBJECTS.map((subj) => {
                const st = getCadreASubjectStats(questions, progress, subj.slug);
                const pct = st.total > 0 ? Math.round((st.mastered / st.total) * 100) : 0;
                return (
                  <button
                    key={subj.slug}
                    type="button"
                    onClick={() => {
                      setSubjectFilter(subj.slug);
                      setChapterFilter('ALL');
                      setPage(1);
                      setTab('explorer');
                    }}
                    className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-sky-300"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs text-slate-500">
                        <span>{subj.chapters.length} chap.</span>
                        <span className="font-mono tabular-nums">{st.total} Q</span>
                      </div>
                      <h3 className="text-sm font-semibold text-slate-900 group-hover:text-sky-800 leading-snug">
                        {subj.shortLabel}
                      </h3>
                      <p className="text-xs text-slate-500">{subj.targetShare}</p>
                    </div>

                    <div className="mt-4 space-y-1.5">
                      <div className="flex items-center justify-between text-xs text-slate-500 tabular-nums">
                        <span>Maîtrise</span>
                        <span className="font-mono font-medium text-slate-700">{pct}%</span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={`h-full transition-all duration-300 ${subj.accentBar}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* TAB: SUBJECTS & CHAPTERS */}
      {tab === 'subjects' && (
        <section className="grid gap-5 md:grid-cols-2">
          {CADRE_A_SUBJECTS.map((subj) => {
            const st = getCadreASubjectStats(questions, progress, subj.slug);
            const chapters = chaptersBySubject[subj.slug] ?? [];
            return (
              <article
                key={subj.slug}
                className="rounded-xl border border-slate-200 bg-white p-6 space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <h2 className={`font-display text-lg font-semibold ${subj.accentText}`}>
                      {subj.label}
                    </h2>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {subj.description}
                    </p>
                  </div>
                  <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums shrink-0">
                    {st.total} QCM
                  </span>
                </div>

                <ul className="divide-y divide-slate-100 border-t border-slate-100">
                  {chapters.map((ch) => {
                    const chQs = questions.filter(
                      (q) => q.subject === subj.slug && q.chapter === ch
                    );
                    const chMastered = chQs.filter(
                      (q) => progress.questionStats[q.id]?.lastCorrect
                    ).length;
                    return (
                      <li
                        key={ch}
                        className="flex items-center justify-between gap-3 py-2.5 text-sm"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-slate-800 truncate">{ch}</p>
                          <p className="text-xs text-slate-500 tabular-nums">
                            {chQs.length} question(s) · {chMastered} maîtrisée(s)
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={chQs.length === 0}
                          onClick={() =>
                            onStartTraining(`${subj.shortLabel} · ${ch}`, chQs)
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-sky-700 hover:bg-sky-50 disabled:cursor-not-allowed disabled:text-slate-400 disabled:hover:bg-white shrink-0"
                        >
                          <span>S’entraîner</span>
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </article>
            );
          })}
        </section>
      )}

      {/* TAB: EXPLORER & SEARCH */}
      {tab === 'explorer' && (
        <section className="space-y-5">
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="grid gap-3 md:grid-cols-12">
              <div className="relative md:col-span-4">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Mot-clé, ID (FP-001), sigle (LOLF, TVA, RGCP…)"
                  className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-700 focus:outline-none"
                />
              </div>

              <div className="md:col-span-2">
                <select
                  value={subjectFilter}
                  onChange={(e) => {
                    setSubjectFilter(e.target.value as 'ALL' | CadreASubjectSlug);
                    setChapterFilter('ALL');
                    setPage(1);
                  }}
                  aria-label="Filtrer par matière"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-700 focus:outline-none"
                >
                  <option value="ALL">Toutes matières</option>
                  {CADRE_A_SUBJECTS.map((s) => (
                    <option key={s.slug} value={s.slug}>
                      {s.shortLabel}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <select
                  value={chapterFilter}
                  disabled={subjectFilter === 'ALL'}
                  onChange={(e) => {
                    setChapterFilter(e.target.value);
                    setPage(1);
                  }}
                  aria-label="Filtrer par chapitre"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-50 disabled:text-slate-400 focus:border-sky-700 focus:outline-none"
                >
                  <option value="ALL">Tous chapitres</option>
                  {availableChaptersForFilter.map((ch) => (
                    <option key={ch} value={ch}>
                      {ch}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <select
                  value={difficultyFilter}
                  onChange={(e) => {
                    setDifficultyFilter(
                      e.target.value as 'ALL' | 'facile' | 'moyen' | 'difficile'
                    );
                    setPage(1);
                  }}
                  aria-label="Filtrer par difficulté"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-700 focus:outline-none"
                >
                  <option value="ALL">Tous niveaux</option>
                  <option value="facile">Facile</option>
                  <option value="moyen">Moyen</option>
                  <option value="difficile">Difficile</option>
                </select>
              </div>

              <div className="md:col-span-2">
                <select
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value as typeof statusFilter);
                    setPage(1);
                  }}
                  aria-label="Filtrer par statut"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-700 focus:outline-none"
                >
                  <option value="ALL">Tous statuts</option>
                  <option value="unseen">Non vues</option>
                  <option value="mastered">Maîtrisées</option>
                  <option value="missed">À revoir</option>
                  <option value="bookmarked">Favoris</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
              <div className="flex flex-wrap items-center gap-4">
                <span className="tabular-nums">
                  {filteredQuestions.length} résultat(s) trouvé(s)
                </span>
                <label className="inline-flex items-center gap-1.5 text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={explorerRandom}
                    onChange={(e) => setExplorerRandom(e.target.checked)}
                    className="rounded border-slate-300 text-sky-700 focus:ring-sky-700"
                  />
                  <span>Ordre aléatoire</span>
                </label>
              </div>
              {filteredQuestions.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const pool = explorerRandom
                      ? [...filteredQuestions].sort(() => Math.random() - 0.5)
                      : filteredQuestions;
                    onStartTraining(
                      `Sélection filtrée (${Math.min(30, pool.length)} Q)`,
                      pool.slice(0, 30)
                    );
                  }}
                  className="inline-flex items-center gap-1.5 font-semibold text-sky-700 hover:text-sky-800"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>Lancer un quiz sur cette sélection</span>
                </button>
              )}
            </div>
          </div>

          {pageItems.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-600">
              {questions.length === 0
                ? 'La banque Cadre A est prête à recevoir ses premiers lots de 100 QCM.'
                : 'Aucune question ne correspond à ces filtres.'}
            </div>
          ) : (
            <div className="space-y-3">
              {pageItems.map((item) => renderQuestionCard(item))}

              {totalPages > 1 && (
                <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                  >
                    <ChevronLeft className="h-4 w-4" />
                    <span>Précédent</span>
                  </button>
                  <span className="font-mono text-xs text-slate-600 tabular-nums">
                    Page {safePage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                  >
                    <span>Suivant</span>
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* TAB: FAVORITES */}
      {tab === 'favorites' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-semibold text-slate-950">
                Questions favorites ({favoriteQuestions.length})
              </h2>
              <p className="text-xs text-slate-500">
                Retrouvez rapidement vos QCM marqués pour révision ciblée.
              </p>
            </div>
            {favoriteQuestions.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  onStartTraining(
                    `Favoris Cadre A (${favoriteQuestions.length} Q)`,
                    favoriteQuestions
                  )
                }
                className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800"
              >
                <Play className="h-4 w-4" />
                <span>Réviser mes favoris</span>
              </button>
            )}
          </div>

          {favoriteQuestions.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-600">
              Aucune question en favori pour le moment. Cliquez sur l’icône de marque-page
              dans la banque ou pendant une session pour en ajouter.
            </div>
          ) : (
            <div className="space-y-3">
              {favoriteQuestions.map((item) => renderQuestionCard(item))}
            </div>
          )}
        </section>
      )}

      {/* TAB: HISTORY */}
      {tab === 'history' && (
        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
            <div className="flex items-center gap-2">
              <History className="h-5 w-5 text-sky-700" />
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-950">
                  Historique des résultats — Cadre A
                </h2>
                <p className="text-xs text-slate-500">
                  Entraînements et examens blancs chronométrés de 2 heures.
                </p>
              </div>
            </div>
          </div>

          {progress.examHistory.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-slate-600">
              Aucune session enregistrée pour le module Cadre A pour l’instant.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <tr>
                    <th className="px-6 py-3">Session</th>
                    <th className="px-4 py-3">Mode</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Score</th>
                    <th className="px-4 py-3">Note / 20</th>
                    <th className="px-4 py-3">Durée</th>
                    <th className="px-6 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {progress.examHistory.map((attempt) => (
                    <tr key={attempt.id} className="hover:bg-slate-50/60">
                      <td className="px-6 py-3.5 font-medium text-slate-900">
                        {attempt.title}
                      </td>
                      <td className="px-4 py-3.5 text-xs font-medium text-slate-600 whitespace-nowrap">
                        {attempt.mode === 'cadre_a_exam'
                          ? 'Examen blanc 2 h'
                          : 'Entraînement'}
                      </td>
                      <td className="px-4 py-3.5 text-slate-600 whitespace-nowrap tabular-nums">
                        {formatFrenchDate(attempt.dateIso)}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-slate-800 whitespace-nowrap tabular-nums">
                        {attempt.correctCount} / {attempt.totalQuestions}
                      </td>
                      <td className="px-4 py-3.5 font-mono font-semibold whitespace-nowrap tabular-nums">
                        <span
                          className={
                            attempt.scoreOutOf20 >= 10
                              ? 'text-emerald-700'
                              : 'text-rose-700'
                          }
                        >
                          {attempt.scoreOutOf20.toFixed(1)} / 20
                        </span>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-slate-600 whitespace-nowrap tabular-nums">
                        {formatDuration(attempt.durationSeconds)}
                      </td>
                      <td className="px-6 py-3.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onReviewAttempt(attempt)}
                          className="text-sm font-semibold text-sky-700 hover:text-sky-800"
                        >
                          Voir le corrigé
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </main>
  );
}
