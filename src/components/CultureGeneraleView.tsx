import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  EyeOff,
  History,
  Layers,
  Play,
  RotateCcw,
  Search,
  Settings,
  Shuffle,
} from 'lucide-react';
import { CG_CATEGORIES, CG_CATEGORY_MAP } from '../data/cultureGeneraleSubjects';
import {
  CG_DIFFICULTY_LABELS,
  type CgAttempt,
  type CgCategorySlug,
  type CgDifficulty,
  type CgOptionKey,
  type CgProgress,
  type CgQuestion,
} from '../types/cultureGenerale';
import { formatDuration, formatFrenchDate } from '../utils/bankStore';
import { getCgCategoryStats } from '../utils/cultureGeneraleStore';

type CgTab = 'overview' | 'categories' | 'explorer' | 'history';

interface CultureGeneraleViewProps {
  questions: CgQuestion[];
  totalBankCount: number;
  progress: CgProgress;
  onStartTraining: (title: string, selected: CgQuestion[]) => void;
  onStartTimedExam: (
    title: string,
    selected: CgQuestion[],
    durationMinutes: number
  ) => void;
  onReviewAttempt: (attempt: CgAttempt) => void;
  onToggleBookmark: (questionId: string) => void;
  onOpenAdmin: () => void;
}

const EXPLORER_PAGE_SIZE = 20;

function shuffleList<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function CultureGeneraleView({
  questions,
  totalBankCount,
  progress,
  onStartTraining,
  onStartTimedExam,
  onReviewAttempt,
  onToggleBookmark,
  onOpenAdmin,
}: CultureGeneraleViewProps) {
  const [tab, setTab] = useState<CgTab>('overview');

  // Training launcher state
  const [trainCat, setTrainCat] = useState<'ALL' | CgCategorySlug>('ALL');
  const [trainDiff, setTrainDiff] = useState<'ALL' | CgDifficulty>('ALL');
  const [trainCount, setTrainCount] = useState<number>(20);
  const [trainRandom, setTrainRandom] = useState<boolean>(true);

  // Timed exam launcher state
  const [examPreset, setExamPreset] = useState<'20' | '40' | '50'>('40');

  // Explorer state
  const [query, setQuery] = useState('');
  const [catFilter, setCatFilter] = useState<'ALL' | CgCategorySlug>('ALL');
  const [diffFilter, setDiffFilter] = useState<'ALL' | CgDifficulty>('ALL');
  const [statusFilter, setStatusFilter] = useState<
    'ALL' | 'unseen' | 'mastered' | 'missed' | 'bookmarked'
  >('ALL');
  const [page, setPage] = useState(1);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});

  // Progress & KPIs scoped to published questions
  const publishedIdSet = useMemo(
    () => new Set(questions.map((q) => q.id)),
    [questions]
  );

  const attemptedEntries = useMemo(
    () =>
      Object.entries(progress.questionStats).filter(
        ([id, st]) => publishedIdSet.has(id) && st.attempts > 0
      ),
    [progress.questionStats, publishedIdSet]
  );

  const masteredCount = useMemo(
    () => attemptedEntries.filter(([, st]) => st.lastCorrect).length,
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

  const accuracyPct =
    attemptedEntries.length > 0
      ? Math.round((masteredCount / attemptedEntries.length) * 100)
      : 0;

  const avgOutOf20 =
    progress.examHistory.length > 0
      ? (
          progress.examHistory.reduce((acc, a) => acc + a.scoreOutOf20, 0) /
          progress.examHistory.length
        ).toFixed(1)
      : '—';

  const trainingPool = useMemo(() => {
    return questions.filter((q) => {
      if (trainCat !== 'ALL' && q.category !== trainCat) return false;
      if (trainDiff !== 'ALL' && q.difficulty !== trainDiff) return false;
      return true;
    });
  }, [questions, trainCat, trainDiff]);

  const handleLaunchTraining = () => {
    if (trainingPool.length === 0) return;
    const ordered = trainRandom ? shuffleList(trainingPool) : trainingPool;
    const selected = ordered.slice(0, Math.min(trainCount, ordered.length));
    const catLabel =
      trainCat === 'ALL'
        ? 'Toutes catégories'
        : CG_CATEGORY_MAP[trainCat].shortLabel;
    const diffLabel =
      trainDiff === 'ALL' ? '' : ` · ${CG_DIFFICULTY_LABELS[trainDiff]}`;
    onStartTraining(
      `Culture Générale — ${catLabel}${diffLabel} (${selected.length} Q)`,
      selected
    );
  };

  const handleLaunchRandomQuick = () => {
    if (questions.length === 0) return;
    const selected = shuffleList(questions).slice(0, Math.min(20, questions.length));
    onStartTraining(`Culture Générale — Aléatoire (${selected.length} Q)`, selected);
  };

  const handleLaunchCategory = (slug: CgCategorySlug, count = 20) => {
    const pool = questions.filter((q) => q.category === slug);
    if (pool.length === 0) return;
    const selected = shuffleList(pool).slice(0, Math.min(count, pool.length));
    onStartTraining(
      `Culture Générale — ${CG_CATEGORY_MAP[slug].label} (${selected.length} Q)`,
      selected
    );
  };

  const handleLaunchExam = () => {
    if (questions.length === 0) return;
    const count = examPreset === '20' ? 20 : examPreset === '50' ? 50 : 40;
    const durationMinutes = examPreset === '20' ? 15 : examPreset === '50' ? 45 : 30;
    const pool =
      trainCat === 'ALL'
        ? questions
        : questions.filter((q) => q.category === trainCat);
    const base = pool.length >= 10 ? pool : questions;
    const selected = shuffleList(base).slice(0, Math.min(count, base.length));
    const scopeLabel =
      trainCat === 'ALL' || pool.length < 10
        ? 'Multi-catégories'
        : CG_CATEGORY_MAP[trainCat].shortLabel;
    onStartTimedExam(
      `Examen chronométré CG — ${scopeLabel} (${selected.length} Q)`,
      selected,
      durationMinutes
    );
  };

  const handleLaunchMistakes = () => {
    if (missedQuestions.length === 0) return;
    const selected = shuffleList(missedQuestions).slice(
      0,
      Math.min(30, missedQuestions.length)
    );
    onStartTraining(
      `Reprise erreurs — Culture Générale (${selected.length} Q)`,
      selected
    );
  };

  // Explorer filtering
  const filteredExplorer = useMemo(() => {
    const qNorm = query.trim().toLowerCase();
    return questions.filter((q) => {
      if (catFilter !== 'ALL' && q.category !== catFilter) return false;
      if (diffFilter !== 'ALL' && q.difficulty !== diffFilter) return false;
      if (statusFilter === 'unseen') {
        if ((progress.questionStats[q.id]?.attempts ?? 0) > 0) return false;
      } else if (statusFilter === 'mastered') {
        const st = progress.questionStats[q.id];
        if (!st || st.attempts === 0 || !st.lastCorrect) return false;
      } else if (statusFilter === 'missed') {
        const st = progress.questionStats[q.id];
        if (!st || st.attempts === 0 || st.lastCorrect) return false;
      } else if (statusFilter === 'bookmarked') {
        if (!progress.bookmarks.includes(q.id)) return false;
      }
      if (qNorm) {
        const haystack = `${q.id} ${q.question} ${q.subcategory} ${q.explanation} ${q.source ?? ''} ${q.options.a} ${q.options.b} ${q.options.c} ${q.options.d}`.toLowerCase();
        if (!haystack.includes(qNorm)) return false;
      }
      return true;
    });
  }, [questions, query, catFilter, diffFilter, statusFilter, progress]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredExplorer.length / EXPLORER_PAGE_SIZE)
  );
  const currentPage = Math.min(page, totalPages);
  const pageItems = filteredExplorer.slice(
    (currentPage - 1) * EXPLORER_PAGE_SIZE,
    currentPage * EXPLORER_PAGE_SIZE
  );

  const toggleReveal = (id: string) => {
    setRevealedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const unpublishedCount = Math.max(0, totalBankCount - questions.length);

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      {/* Header Banner */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-start">
          <div className="space-y-2 max-w-3xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-sky-800">
              CULTURE GÉNÉRALE – BANQUE DE QCM · Fonction publique du Burkina Faso
            </p>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
              Maîtrisez les 10 piliers de la culture générale
            </h1>
            <p className="text-sm leading-relaxed text-slate-600 sm:text-base">
              {questions.length.toLocaleString('fr-FR')} QCM publiés et vérifiés répartis
              équitablement entre 10 catégories : littérature africaine, mythologie grecque,
              expressions françaises, civilisations, histoire, géographie, langue française,
              sciences, Burkina Faso et organisations internationales.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleLaunchRandomQuick}
              disabled={questions.length === 0}
              className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-sky-800 disabled:opacity-50 whitespace-nowrap"
            >
              <Shuffle className="h-4 w-4" />
              <span>20 questions aléatoires</span>
            </button>
            {missedQuestions.length > 0 && (
              <button
                type="button"
                onClick={handleLaunchMistakes}
                className="inline-flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-900 transition-colors hover:bg-amber-100 whitespace-nowrap"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Reprendre {missedQuestions.length} erreur(s)</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenAdmin}
              title="Administration & publication"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              <Settings className="h-4 w-4" />
              <span>Administration</span>
            </button>
          </div>
        </div>

        {/* KPI Strip */}
        <div className="mt-6 grid grid-cols-2 gap-3 border-t border-slate-100 pt-6 lg:grid-cols-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-4">
            <p className="text-xs font-medium text-slate-500">Banque publiée</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-slate-950 tabular-nums">
              {questions.length.toLocaleString('fr-FR')}
            </p>
            <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
              {unpublishedCount > 0
                ? `${unpublishedCount} dépubliée(s) · 10 catégories`
                : '10 catégories × 100 QCM'}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-4">
            <p className="text-xs font-medium text-slate-500">Questions maîtrisées</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
              {masteredCount}
            </p>
            <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
              Sur {attemptedEntries.length} tentée(s)
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-4">
            <p className="text-xs font-medium text-slate-500">Taux de réussite</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-sky-800 tabular-nums">
              {attemptedEntries.length > 0 ? `${accuracyPct}%` : '—'}
            </p>
            <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
              Moy. sessions : {avgOutOf20 !== '—' ? `${avgOutOf20}/20` : '—'}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-4">
            <p className="text-xs font-medium text-slate-500">Erreurs à reprendre</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-amber-700 tabular-nums">
              {missedQuestions.length}
            </p>
            <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
              {progress.examHistory.length} session(s) enregistrée(s)
            </p>
          </div>
        </div>
      </section>

      {/* Tab Bar */}
      <nav
        aria-label="Sections du module Culture Générale"
        className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3"
      >
        {(
          [
            { id: 'overview', label: 'Entraînement & Examen', icon: Play },
            { id: 'categories', label: 'Catégories (10)', icon: Layers },
            { id: 'explorer', label: 'Explorateur', icon: Search },
            { id: 'history', label: `Historique (${progress.examHistory.length})`, icon: History },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors whitespace-nowrap ${
                active
                  ? 'bg-sky-700 text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Tab: Overview (Launchers + Quick Category Progress) */}
      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Training Launcher */}
            <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <div className="flex items-start gap-3">
                <BookOpen className="mt-0.5 h-5 w-5 text-sky-700 shrink-0" />
                <div>
                  <h2 className="font-display text-lg font-semibold text-slate-950">
                    Entraînement ciblé (avec corrigé immédiat)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Correction automatique, explication détaillée et source de vérification après chaque réponse.
                  </p>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-600">Catégorie</span>
                  <select
                    value={trainCat}
                    onChange={(e) => setTrainCat(e.target.value as 'ALL' | CgCategorySlug)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-600 focus:outline-none"
                  >
                    <option value="ALL">Toutes les catégories ({questions.length})</option>
                    {CG_CATEGORIES.map((c) => {
                      const cnt = questions.filter((q) => q.category === c.slug).length;
                      return (
                        <option key={c.slug} value={c.slug}>
                          {c.order}. {c.shortLabel} ({cnt})
                        </option>
                      );
                    })}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-600">Difficulté</span>
                  <select
                    value={trainDiff}
                    onChange={(e) => setTrainDiff(e.target.value as 'ALL' | CgDifficulty)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-600 focus:outline-none"
                  >
                    <option value="ALL">Tous niveaux</option>
                    <option value="facile">Facile</option>
                    <option value="moyen">Moyen</option>
                    <option value="difficile">Difficile</option>
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-600">Nombre de questions</span>
                  <select
                    value={trainCount}
                    onChange={(e) => setTrainCount(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-600 focus:outline-none"
                  >
                    <option value={10}>10 questions</option>
                    <option value={20}>20 questions</option>
                    <option value={30}>30 questions</option>
                    <option value={50}>50 questions</option>
                  </select>
                </label>

                <label className="flex items-center gap-2 pt-5 text-sm text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={trainRandom}
                    onChange={(e) => setTrainRandom(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-sky-700 focus:ring-sky-600"
                  />
                  <span>Ordre aléatoire</span>
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
                <span className="text-xs text-slate-500 tabular-nums">
                  {trainingPool.length} question(s) disponible(s)
                </span>
                <button
                  type="button"
                  onClick={handleLaunchTraining}
                  disabled={trainingPool.length === 0}
                  className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-50"
                >
                  <Play className="h-4 w-4" />
                  <span>Lancer l’entraînement</span>
                </button>
              </div>
            </section>

            {/* Timed Exam Launcher */}
            <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 flex flex-col justify-between">
              <div className="space-y-4">
                <div className="flex items-start gap-3">
                  <Clock className="mt-0.5 h-5 w-5 text-sky-700 shrink-0" />
                  <div>
                    <h2 className="font-display text-lg font-semibold text-slate-950">
                      Mode examen chronométré
                    </h2>
                    <p className="text-xs text-slate-500">
                      Conditions réelles sans indice ni correction intermédiaire. Résultat noté sur 20 et corrigé complet à la fin.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: '20', label: '20 QCM', time: '15 min' },
                      { id: '40', label: '40 QCM', time: '30 min' },
                      { id: '50', label: '50 QCM', time: '45 min' },
                    ] as const
                  ).map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setExamPreset(preset.id)}
                      className={`rounded-lg border p-3 text-center transition-colors ${
                        examPreset === preset.id
                          ? 'border-sky-700 bg-sky-50 text-sky-900'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="font-mono text-base font-semibold tabular-nums">
                        {preset.label}
                      </div>
                      <div className="text-xs text-slate-500">{preset.time}</div>
                    </button>
                  ))}
                </div>

                <p className="text-xs text-slate-600">
                  Périmètre actuel :{' '}
                  <strong className="text-slate-900">
                    {trainCat === 'ALL'
                      ? 'Multi-catégories (10 domaines mélangés)'
                      : CG_CATEGORY_MAP[trainCat].label}
                  </strong>
                  . Modifiez la catégorie à gauche pour cibler un examen sur une seule discipline.
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={handleLaunchMistakes}
                  disabled={missedQuestions.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reprise des erreurs ({missedQuestions.length})</span>
                </button>
                <button
                  type="button"
                  onClick={handleLaunchExam}
                  disabled={questions.length === 0}
                  className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  <Clock className="h-4 w-4" />
                  <span>Démarrer l’examen</span>
                </button>
              </div>
            </section>
          </div>

          {/* 10 Category Progression Preview */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-lg font-semibold text-slate-950">
                Progression par catégorie
              </h2>
              <button
                type="button"
                onClick={() => setTab('categories')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-sky-800 hover:text-sky-900"
              >
                <span>Tout voir</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {CG_CATEGORIES.map((cat) => {
                const st = getCgCategoryStats(questions, progress, cat.slug);
                const pct = st.total > 0 ? Math.round((st.mastered / st.total) * 100) : 0;
                return (
                  <button
                    key={cat.slug}
                    type="button"
                    onClick={() => handleLaunchCategory(cat.slug, 20)}
                    disabled={st.total === 0}
                    className="group rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-sky-300 hover:bg-sky-50/30 disabled:opacity-50"
                  >
                    <p className={`text-[11px] font-semibold uppercase tracking-wide ${cat.accentText}`}>
                      {String(cat.order).padStart(2, '0')} · {st.total} QCM
                    </p>
                    <h3 className="mt-1 text-sm font-semibold text-slate-900 line-clamp-2 min-h-[2.5rem]">
                      {cat.shortLabel}
                    </h3>
                    <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full transition-all ${cat.accentBar}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <p className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                      <span>{st.mastered}/{st.total} maîtrisées</span>
                      <span className="font-semibold text-slate-700">{pct}%</span>
                    </p>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* Tab: Categories Detail */}
      {tab === 'categories' && (
        <section className="grid gap-4 sm:grid-cols-2">
          {CG_CATEGORIES.map((cat) => {
            const st = getCgCategoryStats(questions, progress, cat.slug);
            const pct = st.total > 0 ? Math.round((st.mastered / st.total) * 100) : 0;
            return (
              <div
                key={cat.slug}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 space-y-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-xs font-semibold uppercase tracking-wide ${cat.accentText}`}>
                      Catégorie {cat.order}
                    </span>
                    <span className="font-mono text-xs text-slate-500 tabular-nums">
                      {st.total} QCM publiés
                    </span>
                  </div>
                  <h3 className="font-display text-lg font-semibold text-slate-950">
                    {cat.label}
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    {cat.description}
                  </p>
                </div>

                <div className="space-y-3">
                  <div>
                    <div className="mb-1 flex items-center justify-between text-xs text-slate-600 tabular-nums">
                      <span>
                        {st.mastered} maîtrisées · {st.missed} erreur(s)
                      </span>
                      <span className="font-semibold text-slate-900">
                        {st.attempted > 0 ? `Réussite ${st.accuracy}%` : 'Non démarré'}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full ${cat.accentBar}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleLaunchCategory(cat.slug, 20)}
                      disabled={st.total === 0}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-800 disabled:opacity-50"
                    >
                      <Play className="h-3.5 w-3.5" />
                      <span>Série 20 QCM</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleLaunchCategory(cat.slug, st.total)}
                      disabled={st.total === 0}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      <span>Toute la catégorie ({st.total})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCatFilter(cat.slug);
                        setPage(1);
                        setTab('explorer');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium text-sky-800 hover:bg-sky-50"
                    >
                      <span>Explorer</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* Tab: Explorer */}
      {tab === 'explorer' && (
        <section className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <label className="relative block sm:col-span-2">
              <span className="sr-only">Rechercher</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Rechercher un auteur, une notion, une date..."
                className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-sky-600 focus:outline-none"
              />
            </label>

            <select
              value={catFilter}
              onChange={(e) => {
                setCatFilter(e.target.value as 'ALL' | CgCategorySlug);
                setPage(1);
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-600 focus:outline-none"
            >
              <option value="ALL">Toutes catégories</option>
              {CG_CATEGORIES.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.shortLabel}
                </option>
              ))}
            </select>

            <select
              value={diffFilter}
              onChange={(e) => {
                setDiffFilter(e.target.value as 'ALL' | CgDifficulty);
                setPage(1);
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-600 focus:outline-none"
            >
              <option value="ALL">Toutes difficultés</option>
              <option value="facile">Facile</option>
              <option value="moyen">Moyen</option>
              <option value="difficile">Difficile</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(
                  e.target.value as 'ALL' | 'unseen' | 'mastered' | 'missed' | 'bookmarked'
                );
                setPage(1);
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-600 focus:outline-none"
            >
              <option value="ALL">Tous statuts</option>
              <option value="unseen">Non vues</option>
              <option value="mastered">Maîtrisées</option>
              <option value="missed">Erreurs à reprendre</option>
              <option value="bookmarked">Favoris</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span className="tabular-nums">
              {filteredExplorer.length} question(s) trouvée(s)
            </span>
            {filteredExplorer.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  onStartTraining(
                    `Sélection Culture Générale (${Math.min(30, filteredExplorer.length)} Q)`,
                    shuffleList(filteredExplorer).slice(0, 30)
                  )
                }
                className="inline-flex items-center gap-1.5 font-semibold text-sky-800 hover:underline"
              >
                <Play className="h-3.5 w-3.5" />
                <span>S’entraîner sur cette sélection</span>
              </button>
            )}
          </div>

          <div className="space-y-3">
            {pageItems.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                Aucune question ne correspond à ces filtres.
              </div>
            ) : (
              pageItems.map((q) => {
                const cat = CG_CATEGORY_MAP[q.category];
                const revealed = Boolean(revealedIds[q.id]);
                const bookmarked = progress.bookmarks.includes(q.id);
                const st = progress.questionStats[q.id];
                return (
                  <article
                    key={q.id}
                    className="rounded-xl border border-slate-200 bg-white p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono text-slate-400">{q.id}</span>
                        <span className={`font-semibold ${cat.accentText}`}>
                          {cat.shortLabel}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-600">{q.subcategory}</span>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-600">
                          {CG_DIFFICULTY_LABELS[q.difficulty]}
                        </span>
                        {st && st.attempts > 0 && (
                          <span
                            className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                              st.lastCorrect
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-amber-50 text-amber-800'
                            }`}
                          >
                            {st.lastCorrect ? 'Maîtrisée' : 'À reprendre'}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onToggleBookmark(q.id)}
                          aria-label={bookmarked ? 'Retirer des favoris' : 'Ajouter aux favoris'}
                          className={`rounded-lg border p-1.5 transition-colors ${
                            bookmarked
                              ? 'border-sky-300 bg-sky-50 text-sky-800'
                              : 'border-slate-200 text-slate-500 hover:bg-slate-50'
                          }`}
                        >
                          <Bookmark className="h-4 w-4" fill={bookmarked ? 'currentColor' : 'none'} />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleReveal(q.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          {revealed ? (
                            <>
                              <EyeOff className="h-3.5 w-3.5" />
                              <span>Masquer</span>
                            </>
                          ) : (
                            <>
                              <Eye className="h-3.5 w-3.5" />
                              <span>Voir réponse</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    <p className="text-sm font-semibold text-slate-900 leading-relaxed">
                      {q.question}
                    </p>

                    <div className="grid gap-2 sm:grid-cols-2">
                      {(['a', 'b', 'c', 'd'] as CgOptionKey[]).map((key) => {
                        const isRight = key === q.correctAnswer;
                        return (
                          <div
                            key={key}
                            className={`rounded-lg border px-3 py-2 text-xs ${
                              revealed && isRight
                                ? 'border-emerald-300 bg-emerald-50 font-semibold text-emerald-900'
                                : 'border-slate-200 bg-slate-50/50 text-slate-700'
                            }`}
                          >
                            <span className="font-mono font-semibold uppercase mr-1.5">
                              {key}.
                            </span>
                            {q.options[key]}
                          </div>
                        );
                      })}
                    </div>

                    {revealed && (
                      <div className="rounded-lg border border-sky-200 bg-sky-50/60 p-3 text-xs text-slate-800 space-y-1">
                        <p>{q.explanation}</p>
                        {q.source && (
                          <p className="text-slate-500">
                            Source : {q.source}
                          </p>
                        )}
                      </div>
                    )}
                  </article>
                );
              })
            )}
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={currentPage <= 1}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
                <span>Précédent</span>
              </button>
              <span className="font-mono text-xs text-slate-600 tabular-nums">
                Page {currentPage} / {totalPages}
              </span>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={currentPage >= totalPages}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                <span>Suivant</span>
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </section>
      )}

      {/* Tab: History */}
      {tab === 'history' && (
        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          {progress.examHistory.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Aucune session terminée pour le moment. Lancez un entraînement ou un examen chronométré pour suivre votre progression.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Session</th>
                    <th className="px-4 py-3">Mode</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Score</th>
                    <th className="px-4 py-3">Durée</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {progress.examHistory.map((attempt) => (
                    <tr key={attempt.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {attempt.title}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {attempt.mode === 'cg_exam' ? 'Examen chronométré' : 'Entraînement'}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500 tabular-nums">
                        {formatFrenchDate(attempt.dateIso)}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900 tabular-nums">
                        {attempt.correctCount}/{attempt.totalQuestions} ({attempt.scoreOutOf20.toFixed(1)}/20)
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600 tabular-nums">
                        {formatDuration(attempt.durationSeconds)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => onReviewAttempt(attempt)}
                          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-sky-800 hover:bg-sky-50"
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
