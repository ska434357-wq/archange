import { useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, Play } from 'lucide-react';
import { SUBJECTS, SUBJECT_MAP } from '../data/subjects';
import type { Question, SubjectSlug, UserProgress } from '../types/bank';
import { allQuestions, getSubjectStats } from '../utils/bankStore';

interface SubjectsViewProps {
  progress: UserProgress;
  initialSubject: SubjectSlug;
  onStartQuiz: (config: {
    title: string;
    questions: Question[];
    mode: 'learning' | 'exam';
    sessionKind: 'thematique';
  }) => void;
}

export function SubjectsView({
  progress,
  initialSubject,
  onStartQuiz,
}: SubjectsViewProps) {
  const [selectedSlug, setSelectedSlug] = useState<SubjectSlug>(initialSubject);
  const [selectedChapter, setSelectedChapter] = useState<string>('ALL');
  const [questionCount, setQuestionCount] = useState<number>(20);
  const [studyMode, setStudyMode] = useState<'learning' | 'exam'>('learning');
  const [onlyUnmastered, setOnlyUnmastered] = useState<boolean>(false);

  const subjectMeta = SUBJECT_MAP[selectedSlug];
  const subjectStats = getSubjectStats(progress, selectedSlug);

  const subjectQuestions = useMemo(
    () => allQuestions.filter((q) => q.subject === selectedSlug),
    [selectedSlug]
  );

  // Group chapters / subtopics with question counts and mastery
  const chapters = useMemo(() => {
    const map = new Map<
      string,
      { name: string; count: number; mastered: number; sourceType: string }
    >();
    for (const q of subjectQuestions) {
      const label =
        q.sourceType === 'thematique'
          ? q.chapter
          : 'Questions issues des Concours Blancs';
      const cur = map.get(label) ?? {
        name: label,
        count: 0,
        mastered: 0,
        sourceType: q.sourceType,
      };
      cur.count++;
      if (progress.questionStats[q.id]?.lastCorrect) {
        cur.mastered++;
      }
      map.set(label, cur);
    }
    return Array.from(map.values()).sort((a, b) => {
      if (a.sourceType !== b.sourceType) {
        return a.sourceType === 'thematique' ? -1 : 1;
      }
      return b.count - a.count;
    });
  }, [subjectQuestions, progress.questionStats]);

  const filteredPool = useMemo(() => {
    let pool = subjectQuestions;
    if (selectedChapter !== 'ALL') {
      pool = pool.filter((q) => {
        const label =
          q.sourceType === 'thematique'
            ? q.chapter
            : 'Questions issues des Concours Blancs';
        return label === selectedChapter;
      });
    }
    if (onlyUnmastered) {
      pool = pool.filter((q) => !progress.questionStats[q.id]?.lastCorrect);
    }
    return pool;
  }, [subjectQuestions, selectedChapter, onlyUnmastered, progress.questionStats]);

  const handleSelectSubject = (slug: SubjectSlug) => {
    setSelectedSlug(slug);
    setSelectedChapter('ALL');
  };

  const handleLaunch = (customPool?: Question[], customTitle?: string) => {
    const source = customPool ?? filteredPool;
    if (source.length === 0) return;
    const shuffled = [...source].sort(() => Math.random() - 0.5);
    const slice =
      questionCount === 0 ? shuffled : shuffled.slice(0, Math.min(questionCount, shuffled.length));
    onStartQuiz({
      title: customTitle ?? `${subjectMeta.shortLabel}${selectedChapter !== 'ALL' ? ` — ${selectedChapter}` : ''}`,
      questions: slice,
      mode: studyMode,
      sessionKind: 'thematique',
    });
  };

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-8 space-y-2">
        <p className="text-xs font-medium text-slate-500">
          Programme officiel · 10 disciplines · Grand Livre 2024 & Le Grand Guide
        </p>
        <h1 className="font-display text-3xl font-semibold text-slate-950">
          Révision par matière
        </h1>
      </div>

      <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
        {/* Left Navigation List of 10 Disciplines */}
        <aside className="lg:col-span-4 rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 overflow-hidden">
          {SUBJECTS.map((subj) => {
            const st = getSubjectStats(progress, subj.slug);
            const active = subj.slug === selectedSlug;
            const pct = st.total > 0 ? Math.round((st.mastered / st.total) * 100) : 0;
            return (
              <button
                key={subj.slug}
                type="button"
                onClick={() => handleSelectSubject(subj.slug)}
                className={`flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors ${
                  active
                    ? 'bg-sky-50/80 text-sky-900'
                    : 'bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate">{subj.shortLabel}</div>
                  <div className="text-xs text-slate-500 tabular-nums">
                    {st.total} questions · {pct}% maîtrisées
                  </div>
                </div>
                <ArrowRight
                  className={`h-4 w-4 shrink-0 ${
                    active ? 'text-sky-700' : 'text-slate-300'
                  }`}
                />
              </button>
            );
          })}
        </aside>

        {/* Right Detail & Session Configurator */}
        <section className="lg:col-span-8 space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-6">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span>{subjectMeta.pageRange}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {subjectStats.total} QCM disponibles
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {subjectStats.mastered} maîtrisés
                </span>
              </div>
              <h2 className="font-display text-2xl font-semibold text-slate-950">
                {subjectMeta.label}
              </h2>
              <p className="text-sm leading-relaxed text-slate-600">
                {subjectMeta.description}
              </p>
            </div>

            {/* Session Configurator */}
            <div className="border-t border-slate-200 pt-6 space-y-5">
              <div className="grid gap-5 sm:grid-cols-2">
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    Mode d'entraînement
                  </label>
                  <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
                    <button
                      type="button"
                      onClick={() => setStudyMode('learning')}
                      className={`rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                        studyMode === 'learning'
                          ? 'bg-white text-slate-950 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Apprentissage
                    </button>
                    <button
                      type="button"
                      onClick={() => setStudyMode('exam')}
                      className={`rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                        studyMode === 'exam'
                          ? 'bg-white text-slate-950 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Simulation
                    </button>
                  </div>
                  <p className="text-xs text-slate-500">
                    {studyMode === 'learning'
                      ? 'Correction immédiate et explication après chaque question.'
                      : 'Corrigé et note /20 affichés à la fin de la série.'}
                  </p>
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    Nombre de questions
                  </label>
                  <div className="grid grid-cols-4 gap-1 rounded-lg bg-slate-100 p-1">
                    {[10, 20, 30, 0].map((cnt) => (
                      <button
                        key={cnt}
                        type="button"
                        onClick={() => setQuestionCount(cnt)}
                        className={`rounded-md px-2 py-2 text-xs font-semibold tabular-nums transition-colors whitespace-nowrap ${
                          questionCount === cnt
                            ? 'bg-white text-slate-950 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {cnt === 0 ? 'Toutes' : cnt}
                      </button>
                    ))}
                  </div>
                  <label className="flex items-center gap-2 pt-1 text-xs text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={onlyUnmastered}
                      onChange={(e) => setOnlyUnmastered(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-sky-700 focus:ring-sky-700"
                    />
                    <span>Exclure les questions déjà maîtrisées</span>
                  </label>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-4">
                <p className="text-xs text-slate-600 tabular-nums">
                  Sélection active :{' '}
                  <span className="font-semibold text-slate-900">
                    {filteredPool.length} questions éligibles
                  </span>
                </p>
                <button
                  type="button"
                  disabled={filteredPool.length === 0}
                  onClick={() => handleLaunch()}
                  className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-sky-800 disabled:cursor-not-allowed disabled:bg-slate-300 whitespace-nowrap"
                >
                  <Play className="h-4 w-4" />
                  <span>
                    Lancer la série (
                    {questionCount === 0
                      ? filteredPool.length
                      : Math.min(questionCount, filteredPool.length)}{' '}
                    Q)
                  </span>
                </button>
              </div>
            </div>
          </div>

          {/* Chapters / Subtopics inside the Discipline */}
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-6 py-4">
              <div>
                <h3 className="font-display text-lg font-semibold text-slate-950">
                  Chapitres et sous-thèmes
                </h3>
                <p className="text-xs text-slate-500">
                  Cliquez sur un chapitre pour filtrer la série ou démarrez-le directement.
                </p>
              </div>
              {selectedChapter !== 'ALL' && (
                <button
                  type="button"
                  onClick={() => setSelectedChapter('ALL')}
                  className="text-xs font-semibold text-sky-700 hover:text-sky-800"
                >
                  Tout afficher
                </button>
              )}
            </div>

            <div className="divide-y divide-slate-100">
              {chapters.map((ch) => {
                const isSelected = selectedChapter === ch.name;
                const pct =
                  ch.count > 0 ? Math.round((ch.mastered / ch.count) * 100) : 0;
                return (
                  <div
                    key={ch.name}
                    className={`flex flex-col justify-between gap-3 px-6 py-4 sm:flex-row sm:items-center ${
                      isSelected ? 'bg-sky-50/50' : ''
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedChapter(isSelected ? 'ALL' : ch.name)
                      }
                      className="text-left space-y-1 flex-1"
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900">
                          {ch.name}
                        </span>
                        {pct === 100 && (
                          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                        )}
                      </div>
                      <div className="text-xs text-slate-500 tabular-nums">
                        {ch.count} questions · {ch.mastered} maîtrisées ({pct}%)
                      </div>
                    </button>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedChapter(isSelected ? 'ALL' : ch.name)
                        }
                        className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                          isSelected
                            ? 'border-sky-600 bg-sky-700 text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {isSelected ? 'Sélectionné' : 'Filtrer'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const pool = subjectQuestions.filter((q) => {
                            const label =
                              q.sourceType === 'thematique'
                                ? q.chapter
                                : 'Questions issues des Concours Blancs';
                            return label === ch.name;
                          });
                          handleLaunch(pool, ch.name);
                        }}
                        className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 whitespace-nowrap"
                      >
                        Pratiquer
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
