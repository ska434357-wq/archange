import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  CheckCircle2,
  Eye,
  Layers,
  Play,
  RotateCw,
  Shuffle,
  XCircle,
} from 'lucide-react';
import { STUDY_SHEETS, type StudySheet } from '../data/studySheets';
import { SUBJECTS, SUBJECT_MAP } from '../data/subjects';
import type { Question, SubjectSlug, UserProgress } from '../types/bank';
import { allQuestions, getOptionEntries, questionById } from '../utils/bankStore';

interface StudyHubViewProps {
  progress: UserProgress;
  onRecordOutcome: (questionId: string, correct: boolean) => void;
  onToggleBookmark: (questionId: string) => void;
  onStartQuizFromSheet: (title: string, questions: Question[]) => void;
}

export function StudyHubView({
  progress,
  onRecordOutcome,
  onToggleBookmark,
  onStartQuizFromSheet,
}: StudyHubViewProps) {
  const [tab, setTab] = useState<'flashcards' | 'sheets'>('flashcards');

  // Flashcard state
  const [deckFilter, setDeckFilter] = useState<string>('mix');
  const [showOptionsHint, setShowOptionsHint] = useState(false);
  const [deckIds, setDeckIds] = useState<string[]>(() =>
    [...allQuestions]
      .sort(() => Math.random() - 0.5)
      .slice(0, 20)
      .map((q) => q.id)
  );
  const [cardIndex, setCardIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [sessionMastered, setSessionMastered] = useState(0);
  const [sessionAgain, setSessionAgain] = useState(0);

  // Study sheets filter
  const [sheetSubject, setSheetSubject] = useState<'ALL' | SubjectSlug>('ALL');

  const buildDeck = useCallback(
    (sourceKey: string) => {
      let pool: Question[] = [];
      if (sourceKey === 'mix') {
        pool = [...allQuestions].sort(() => Math.random() - 0.5).slice(0, 20);
      } else if (sourceKey === 'bookmarks') {
        pool = progress.bookmarks
          .map((id) => questionById[id])
          .filter((q): q is Question => Boolean(q));
      } else if (sourceKey === 'mistakes') {
        pool = Object.entries(progress.questionStats)
          .filter(([, st]) => st.attempts > 0 && !st.lastCorrect)
          .map(([id]) => questionById[id])
          .filter((q): q is Question => Boolean(q));
      } else {
        pool = allQuestions
          .filter((q) => q.subject === sourceKey)
          .sort(() => Math.random() - 0.5)
          .slice(0, 25);
      }
      setDeckIds(pool.map((q) => q.id));
      setCardIndex(0);
      setFlipped(false);
      setSessionMastered(0);
      setSessionAgain(0);
    },
    [progress.bookmarks, progress.questionStats]
  );

  const handleFilterChange = (nextKey: string) => {
    setDeckFilter(nextKey);
    buildDeck(nextKey);
  };

  const currentCard =
    cardIndex < deckIds.length ? questionById[deckIds[cardIndex]] : undefined;

  const handleGrade = useCallback(
    (known: boolean) => {
      if (!currentCard) return;
      onRecordOutcome(currentCard.id, known);
      if (known) {
        setSessionMastered((c) => c + 1);
      } else {
        setSessionAgain((c) => c + 1);
        // Re-queue card at end of deck for express reinforcement
        setDeckIds((prev) => [...prev, currentCard.id]);
      }
      setFlipped(false);
      setCardIndex((i) => i + 1);
    },
    [currentCard, onRecordOutcome]
  );

  // Keyboard shortcuts for fast Flashcard review
  useEffect(() => {
    if (tab !== 'flashcards' || !currentCard) return;
    const onKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (flipped && e.key === '1') {
        handleGrade(false);
      } else if (flipped && e.key === '2') {
        handleGrade(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tab, currentCard, flipped, handleGrade]);

  const filteredSheets = useMemo(() => {
    if (sheetSubject === 'ALL') return STUDY_SHEETS;
    return STUDY_SHEETS.filter((s) => s.subject === sheetSubject);
  }, [sheetSubject]);

  const handlePracticeSheet = (sheet: StudySheet) => {
    const qs = allQuestions
      .filter((q) => q.subject === sheet.subject)
      .sort(() => Math.random() - 0.5)
      .slice(0, 20);
    onStartQuizFromSheet(`Pratique · ${sheet.title}`, qs);
  };

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-slate-500">
            Mode Express · Révision rapide sur mobile et ordinateur
          </p>
          <h1 className="font-display text-3xl font-semibold text-slate-950">
            Fiches mémos & Flashcards
          </h1>
        </div>

        <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setTab('flashcards')}
            className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === 'flashcards'
                ? 'bg-white text-slate-950 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Flashcards Express
          </button>
          <button
            type="button"
            onClick={() => setTab('sheets')}
            className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === 'sheets'
                ? 'bg-white text-slate-950 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Fiches de synthèse ({STUDY_SHEETS.length})
          </button>
        </div>
      </div>

      {tab === 'flashcards' ? (
        <section className="space-y-6">
          {/* Deck Selector Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center gap-3">
              <label
                htmlFor="flashcard-deck-select"
                className="text-xs font-semibold text-slate-700"
              >
                Paquet :
              </label>
              <select
                id="flashcard-deck-select"
                value={deckFilter}
                onChange={(e) => handleFilterChange(e.target.value)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-900 focus:border-sky-600 focus:outline-none"
              >
                <option value="mix">Mix Express (20 cartes aléatoires)</option>
                <option value="mistakes">Mes erreurs à revoir</option>
                <option value="bookmarks">Mes favoris sauvegardés</option>
                {SUBJECTS.map((s) => (
                  <option key={s.slug} value={s.slug}>
                    {s.shortLabel} (25 cartes)
                  </option>
                ))}
              </select>

              <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showOptionsHint}
                  onChange={(e) => setShowOptionsHint(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-sky-700"
                />
                <span>Afficher les propositions au recto</span>
              </label>
            </div>

            <button
              type="button"
              onClick={() => buildDeck(deckFilter)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <Shuffle className="h-3.5 w-3.5" />
              <span>Nouveau tirage</span>
            </button>
          </div>

          {/* Card Stage */}
          {deckIds.length === 0 ? (
            <div className="mx-auto max-w-2xl rounded-xl border border-slate-200 bg-white p-12 text-center space-y-3">
              <Layers className="mx-auto h-7 w-7 text-slate-300" />
              <p className="text-sm font-medium text-slate-800">
                Ce paquet ne contient aucune carte pour le moment.
              </p>
              <p className="text-xs text-slate-500">
                Choisissez une matière ou le Mix Express pour démarrer une série.
              </p>
              <button
                type="button"
                onClick={() => handleFilterChange('mix')}
                className="rounded-lg bg-sky-700 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-800"
              >
                Charger le Mix Express
              </button>
            </div>
          ) : !currentCard ? (
            <div className="mx-auto max-w-2xl rounded-xl border border-slate-200 bg-white p-10 text-center space-y-5">
              <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-600" />
              <div className="space-y-1">
                <h2 className="font-display text-2xl font-semibold text-slate-950">
                  Série express terminée
                </h2>
                <p className="text-sm text-slate-600 tabular-nums">
                  {sessionMastered} carte(s) maîtrisée(s) · {sessionAgain} révision(s)
                  effectuée(s).
                </p>
              </div>
              <button
                type="button"
                onClick={() => buildDeck(deckFilter)}
                className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-800"
              >
                <Shuffle className="h-4 w-4" />
                <span>Recommencer une série</span>
              </button>
            </div>
          ) : (
            <div className="mx-auto max-w-2xl space-y-4">
              {/* Progress */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-slate-500 tabular-nums">
                  <span>
                    Carte {cardIndex + 1} sur {deckIds.length}
                  </span>
                  <span>
                    Maîtrisées : <strong className="text-emerald-700">{sessionMastered}</strong>
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-full bg-sky-700 transition-all duration-200"
                    style={{
                      width: `${Math.min(100, Math.round(((cardIndex + 1) / deckIds.length) * 100))}%`,
                    }}
                  />
                </div>
              </div>

              {/* Flashcard Surface */}
              <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 space-y-6">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span
                      className={`font-semibold ${SUBJECT_MAP[currentCard.subject].accentText}`}
                    >
                      {SUBJECT_MAP[currentCard.subject].shortLabel}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{currentCard.subtopic}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      Page {currentCard.bookPage}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => onToggleBookmark(currentCard.id)}
                    aria-label="Sauvegarder dans les favoris"
                    className={`rounded-lg border p-2 ${
                      progress.bookmarks.includes(currentCard.id)
                        ? 'border-sky-200 bg-sky-50 text-sky-700'
                        : 'border-slate-200 text-slate-400 hover:text-slate-700'
                    }`}
                  >
                    <Bookmark
                      className={`h-4 w-4 ${
                        progress.bookmarks.includes(currentCard.id) ? 'fill-current' : ''
                      }`}
                    />
                  </button>
                </div>

                <div className="space-y-4">
                  <h2 className="font-display text-xl font-semibold leading-snug text-slate-950 sm:text-2xl">
                    {currentCard.question}
                  </h2>

                  {(showOptionsHint || flipped) && (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {getOptionEntries(currentCard).map(([key, text]) => {
                        const isCorrect =
                          flipped && currentCard.correctAnswers.includes(key);
                        return (
                          <div
                            key={key}
                            className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-sm ${
                              isCorrect
                                ? 'border-emerald-300 bg-emerald-50 font-medium text-emerald-950'
                                : 'border-slate-200 bg-slate-50/50 text-slate-700'
                            }`}
                          >
                            <span className="font-mono text-xs font-semibold uppercase text-slate-500 mt-0.5">
                              {key})
                            </span>
                            <span className="flex-1">{text}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {flipped ? (
                  <div className="space-y-5 border-t border-slate-100 pt-5">
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-1.5">
                      <p className="text-xs font-semibold text-emerald-800">
                        Réponse officielle :{' '}
                        {currentCard.correctAnswers
                          .map((c) => `${c.toUpperCase()}) ${currentCard.options[c] ?? ''}`)
                          .join(' · ')}
                      </p>
                      {currentCard.explanation && (
                        <p className="text-sm leading-relaxed text-slate-700">
                          {currentCard.explanation}
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => handleGrade(false)}
                        className="inline-flex items-center justify-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-800 hover:bg-rose-100"
                      >
                        <XCircle className="h-4 w-4" />
                        <span>À revoir (1)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleGrade(true)}
                        className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-800"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        <span>Maîtrisé (2)</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="border-t border-slate-100 pt-5 flex items-center justify-between gap-4">
                    <span className="text-xs text-slate-400">
                      Raccourci : Espace pour retourner
                    </span>
                    <button
                      type="button"
                      onClick={() => setFlipped(true)}
                      className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-800"
                    >
                      <Eye className="h-4 w-4" />
                      <span>Voir la réponse</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      ) : (
        /* Fiches de synthèse */
        <section className="space-y-6">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSheetSubject('ALL')}
              className={`rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                sheetSubject === 'ALL'
                  ? 'border-sky-700 bg-sky-700 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              Toutes les fiches
            </button>
            {SUBJECTS.filter((s) =>
              STUDY_SHEETS.some((st) => st.subject === s.slug)
            ).map((subj) => (
              <button
                key={subj.slug}
                type="button"
                onClick={() => setSheetSubject(subj.slug)}
                className={`rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                  sheetSubject === subj.slug
                    ? 'border-sky-700 bg-sky-700 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {subj.shortLabel}
              </button>
            ))}
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            {filteredSheets.map((sheet) => {
              const subj = SUBJECT_MAP[sheet.subject];
              return (
                <article
                  key={sheet.id}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 space-y-5"
                >
                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <span className={`font-semibold ${subj.accentText}`}>
                          {subj.shortLabel}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{sheet.bookPages}</span>
                      </div>
                      <h2 className="font-display text-xl font-semibold text-slate-950">
                        {sheet.title}
                      </h2>
                      <p className="text-sm text-slate-600">{sheet.summary}</p>
                    </div>

                    <div className="divide-y divide-slate-100 border-t border-slate-100">
                      {sheet.keyFacts.map((fact) => (
                        <div key={fact.label} className="py-3 space-y-1">
                          <h3 className="text-xs font-semibold text-slate-900">
                            {fact.label}
                          </h3>
                          <p className="text-sm leading-relaxed text-slate-600">
                            {fact.detail}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="border-t border-slate-100 pt-4 flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                      <RotateCw className="h-3.5 w-3.5" />
                      <span>20 QCM ciblés</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => handlePracticeSheet(sheet)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-800 whitespace-nowrap"
                    >
                      <Play className="h-3.5 w-3.5" />
                      <span>Pratiquer ce thème</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}
    </main>
  );
}
