import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  CheckCircle2,
  Clock,
  Flag,
  MessageSquareText,
  Pause,
  Play,
  XCircle,
} from 'lucide-react';
import { SUBJECT_MAP } from '../data/subjects';
import type { AiQuestionContext } from '../types/ai';
import type {
  ExamAttempt,
  OptionKey,
  Question,
  SubjectSlug,
  UserProgress,
} from '../types/bank';
import {
  formatDuration,
  getOptionEntries,
  isAnswerCorrect,
} from '../utils/bankStore';

export interface SessionSubjectMeta {
  label: string;
  shortLabel: string;
  accentText: string;
  accentBar: string;
}

export interface ActiveSessionConfig {
  id: string;
  title: string;
  questions: Question[];
  mode: 'learning' | 'exam';
  sessionKind:
    | 'concours_blanc'
    | 'thematique'
    | 'rattrapage'
    | 'sprint'
    | 'defi'
    | 'daily_challenge'
    | 'cadre_a_training'
    | 'cadre_a_exam'
    | 'cg_training'
    | 'cg_exam';
  examNumber: number | null;
  challengeId?: string;
  durationSecondsLimit: number | null;
  subjectMetaMap?: Record<string, SessionSubjectMeta>;
  initialAnswers?: Record<string, OptionKey[]>;
  initialFlagged?: string[];
  initialRemainingSeconds?: number;
  initialIndex?: number;
  viewOnlyCorrige?: boolean;
  existingAttempt?: ExamAttempt;
}

interface SessionRunnerProps {
  config: ActiveSessionConfig;
  progress: UserProgress;
  bookmarksOverride?: string[];
  onRecordSingleOutcome: (questionId: string, correct: boolean) => void;
  onCompleteSession: (attempt: ExamAttempt) => void;
  onSavePausedExam: (state: UserProgress['inProgressExam']) => void;
  onSavePausedCustom?: (state: {
    answers: Record<string, OptionKey[]>;
    flaggedIds: string[];
    remainingSeconds: number;
    currentIndex: number;
  }) => void;
  onToggleBookmark: (questionId: string) => void;
  onAskAi?: (ctx: AiQuestionContext) => void;
  onExit: () => void;
}

export function SessionRunner({
  config,
  progress,
  bookmarksOverride,
  onRecordSingleOutcome,
  onCompleteSession,
  onSavePausedExam,
  onSavePausedCustom,
  onToggleBookmark,
  onAskAi,
  onExit,
}: SessionRunnerProps) {
  const buildAiContext = (q: Question, userSel: OptionKey[]): AiQuestionContext => {
    const subj = resolveSubject(q.subject);
    const isCadreA =
      config.sessionKind === 'cadre_a_training' ||
      config.sessionKind === 'cadre_a_exam';
    const opts: Record<string, string> = {};
    for (const [k, v] of getOptionEntries(q)) {
      opts[k] = v;
    }
    return {
      id: q.id,
      title: config.title,
      subject: subj.label,
      chapter: q.chapter,
      question: q.question,
      options: opts,
      correctAnswers: q.correctAnswers,
      userAnswers: userSel,
      explanation: q.explanation,
      reference: q.bookPage > 0 ? `${q.sourceBook ? `${q.sourceBook} · ` : ''}Page ${q.bookPage}` : q.sourceBook,
      scope: isCadreA ? 'cadre-a' : 'general',
    };
  };
  const activeBookmarks = bookmarksOverride ?? progress.bookmarks;
  const resolveSubject = (slug: string): SessionSubjectMeta =>
    config.subjectMetaMap?.[slug] ??
    SUBJECT_MAP[slug as SubjectSlug] ?? {
      label: slug,
      shortLabel: slug,
      accentText: 'text-sky-700',
      accentBar: 'bg-sky-700',
    };
  const [phase, setPhase] = useState<'active' | 'corrige'>(
    config.viewOnlyCorrige ? 'corrige' : 'active'
  );
  const [currentIndex, setCurrentIndex] = useState<number>(
    config.initialIndex ?? 0
  );
  const [answers, setAnswers] = useState<Record<string, OptionKey[]>>(
    config.existingAttempt?.answers ?? config.initialAnswers ?? {}
  );
  const [validatedLearning, setValidatedLearning] = useState<
    Record<string, boolean>
  >({});
  const [flaggedIds, setFlaggedIds] = useState<string[]>(
    config.initialFlagged ?? []
  );

  const isTimed = config.durationSecondsLimit !== null;
  const [remainingSeconds, setRemainingSeconds] = useState<number>(
    config.initialRemainingSeconds ?? config.durationSecondsLimit ?? 0
  );
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(
    config.existingAttempt?.durationSeconds ?? 0
  );
  const [paused, setPaused] = useState(false);
  const [corrigeFilter, setCorrigeFilter] = useState<
    'all' | 'wrong' | 'right' | 'flagged'
  >('all');
  const [confirmFinish, setConfirmFinish] = useState(false);

  const questions = config.questions;
  const currentQ = questions[currentIndex];

  // Timer tick
  useEffect(() => {
    if (phase !== 'active' || paused) return;
    const timer = window.setInterval(() => {
      setElapsedSeconds((s) => s + 1);
      if (isTimed) {
        setRemainingSeconds((prev) => {
          if (prev <= 1) {
            return 0;
          }
          return prev - 1;
        });
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [phase, paused, isTimed]);

  // Auto-submit when countdown hits 0
  useEffect(() => {
    if (phase === 'active' && isTimed && remainingSeconds === 0) {
      finalizeSession();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remainingSeconds, phase, isTimed]);

  // Persist paused exam progress periodically if Concours Blanc or Cadre A Exam
  useEffect(() => {
    if (
      phase === 'active' &&
      config.sessionKind === 'concours_blanc' &&
      config.examNumber !== null
    ) {
      onSavePausedExam({
        examNumber: config.examNumber,
        answers,
        flaggedIds,
        remainingSeconds,
        currentIndex,
        updatedIso: new Date().toISOString(),
      });
    } else if (
      phase === 'active' &&
      config.sessionKind === 'cadre_a_exam' &&
      onSavePausedCustom
    ) {
      onSavePausedCustom({
        answers,
        flaggedIds,
        remainingSeconds,
        currentIndex,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answers, flaggedIds, currentIndex, paused]);

  const toggleOption = (q: Question, opt: OptionKey) => {
    if (phase !== 'active') return;
    if (config.mode === 'learning' && validatedLearning[q.id]) return;

    const isMulti = q.correctAnswers.length > 1;
    setAnswers((prev) => {
      const current = prev[q.id] ?? [];
      if (isMulti) {
        const exists = current.includes(opt);
        const next = exists
          ? current.filter((x) => x !== opt)
          : [...current, opt];
        return { ...prev, [q.id]: next };
      }
      return { ...prev, [q.id]: [opt] };
    });

    // In learning mode for single-choice, validate immediately for instant feedback
    if (config.mode === 'learning' && !isMulti) {
      const ok = isAnswerCorrect(q, [opt]);
      setValidatedLearning((prev) => ({ ...prev, [q.id]: true }));
      onRecordSingleOutcome(q.id, ok);
    }
  };

  const validateCurrentLearning = () => {
    if (!currentQ) return;
    const selected = answers[currentQ.id] ?? [];
    if (selected.length === 0) return;
    const ok = isAnswerCorrect(currentQ, selected);
    setValidatedLearning((prev) => ({ ...prev, [currentQ.id]: true }));
    onRecordSingleOutcome(currentQ.id, ok);
  };

  const toggleFlag = (qId: string) => {
    setFlaggedIds((prev) =>
      prev.includes(qId) ? prev.filter((id) => id !== qId) : [...prev, qId]
    );
  };

  const finalizeSession = () => {
    let correctCount = 0;
    for (const q of questions) {
      if (isAnswerCorrect(q, answers[q.id])) {
        correctCount++;
      }
    }
    const scoreOutOf20 =
      questions.length > 0 ? (correctCount / questions.length) * 20 : 0;

    const attempt: ExamAttempt = {
      id: `${config.id}-${Date.now()}`,
      mode: config.sessionKind,
      examNumber: config.examNumber,
      title: config.title,
      dateIso: new Date().toISOString(),
      totalQuestions: questions.length,
      correctCount,
      scoreOutOf20,
      durationSeconds: isTimed
        ? Math.max(0, (config.durationSecondsLimit ?? 0) - remainingSeconds)
        : elapsedSeconds,
      answers,
      questionIds: questions.map((q) => q.id),
    };

    onCompleteSession(attempt);
    setPhase('corrige');
    setConfirmFinish(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Keyboard shortcuts during active session
  useEffect(() => {
    if (phase !== 'active' || !currentQ) return;
    const handler = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.key === 'ArrowRight') {
        setCurrentIndex((i) => Math.min(questions.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft') {
        setCurrentIndex((i) => Math.max(0, i - 1));
      } else if (
        ['a', 'b', 'c', 'd', 'e', '1', '2', '3', '4', '5'].includes(e.key.toLowerCase())
      ) {
        const map: Record<string, OptionKey> = {
          a: 'a',
          b: 'b',
          c: 'c',
          d: 'd',
          e: 'e',
          '1': 'a',
          '2': 'b',
          '3': 'c',
          '4': 'd',
          '5': 'e',
        };
        const opt = map[e.key.toLowerCase()];
        if (opt && currentQ.options[opt]) {
          toggleOption(currentQ, opt);
        }
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, currentQ, questions.length, validatedLearning]);

  const answeredCount = useMemo(
    () =>
      questions.filter((q) => (answers[q.id]?.length ?? 0) > 0).length,
    [questions, answers]
  );

  // Summary metrics for Corrigé view
  const summary = useMemo(() => {
    let correct = 0;
    const bySubj: Record<string, { total: number; right: number }> = {};
    for (const q of questions) {
      const ok = isAnswerCorrect(q, answers[q.id]);
      if (ok) correct++;
      bySubj[q.subject] ||= { total: 0, right: 0 };
      bySubj[q.subject].total++;
      if (ok) bySubj[q.subject].right++;
    }
    const outOf20 = questions.length > 0 ? (correct / questions.length) * 20 : 0;
    return { correct, outOf20, bySubj };
  }, [questions, answers]);

  if (phase === 'corrige') {
    const isOfficialReadOnly = Boolean(
      config.viewOnlyCorrige && !config.existingAttempt
    );
    const filteredCorrige = questions.filter((q) => {
      if (corrigeFilter === 'wrong') return !isAnswerCorrect(q, answers[q.id]);
      if (corrigeFilter === 'right') return isAnswerCorrect(q, answers[q.id]);
      if (corrigeFilter === 'flagged') return flaggedIds.includes(q.id);
      return true;
    });

    return (
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="space-y-1">
            <button
              type="button"
              onClick={onExit}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 hover:text-sky-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Retour</span>
            </button>
            <h1 className="font-display text-3xl font-semibold text-slate-950">
              {isOfficialReadOnly
                ? `Corrigé officiel — ${config.title}`
                : `Bilan & Corrigé — ${config.title}`}
            </h1>
          </div>
        </div>

        {!isOfficialReadOnly && (
          <>
            {/* Result Banner */}
            <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <p className="text-xs font-medium text-slate-500">Note finale</p>
                <p
                  className={`mt-2 font-mono text-3xl font-semibold tabular-nums ${
                    summary.outOf20 >= 10 ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {summary.outOf20.toFixed(1)} / 20
                </p>
                <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
                  {summary.outOf20 >= 10 ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                      <span>Moyenne atteinte</span>
                    </>
                  ) : (
                    <>
                      <AlertCircle className="h-3.5 w-3.5 text-rose-600" />
                      <span>En dessous de 10/20</span>
                    </>
                  )}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <p className="text-xs font-medium text-slate-500">Bonnes réponses</p>
                <p className="mt-2 font-mono text-3xl font-semibold text-slate-950 tabular-nums">
                  {summary.correct} / {questions.length}
                </p>
                <p className="mt-1 text-xs text-slate-500 tabular-nums">
                  {questions.length > 0
                    ? Math.round((summary.correct / questions.length) * 100)
                    : 0}
                  % de réussite
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <p className="text-xs font-medium text-slate-500">Erreurs / Omissions</p>
                <p className="mt-2 font-mono text-3xl font-semibold text-slate-950 tabular-nums">
                  {questions.length - summary.correct}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Ajoutées au carnet de révision
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <p className="text-xs font-medium text-slate-500">Temps passé</p>
                <p className="mt-2 font-mono text-3xl font-semibold text-slate-950 tabular-nums">
                  {formatDuration(
                    config.existingAttempt?.durationSeconds ??
                      (isTimed
                        ? Math.max(
                            0,
                            (config.durationSecondsLimit ?? 0) - remainingSeconds
                          )
                        : elapsedSeconds)
                  )}
                </p>
                <p className="mt-1 text-xs text-slate-500">Chronomètre de l'épreuve</p>
              </div>
            </section>

            {/* Subject Breakdown Table */}
            <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="border-b border-slate-200 px-6 py-4">
                <h2 className="font-display text-lg font-semibold text-slate-950">
                  Résultats par discipline
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <tr>
                      <th className="px-6 py-3">Discipline</th>
                      <th className="px-6 py-3">Questions</th>
                      <th className="px-6 py-3">Réussies</th>
                      <th className="px-6 py-3">Précision</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {Object.entries(summary.bySubj).map(([slug, data]) => {
                      const meta = resolveSubject(slug);
                      const pct = Math.round((data.right / data.total) * 100);
                      return (
                        <tr key={slug}>
                          <td className="px-6 py-3 font-medium text-slate-900">
                            {meta.label}
                          </td>
                          <td className="px-6 py-3 font-mono text-slate-700 tabular-nums">
                            {data.total}
                          </td>
                          <td className="px-6 py-3 font-mono text-slate-700 tabular-nums">
                            {data.right}
                          </td>
                          <td className="px-6 py-3 font-mono font-semibold text-slate-900 tabular-nums">
                            {pct}%
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}

        {/* Official Grille + Commentaires */}
        <section className="space-y-4">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h2 className="font-display text-2xl font-semibold text-slate-950">
                Grille de correction & Commentaires
              </h2>
              <p className="text-xs text-slate-500">
                Les cases pleines indiquent les réponses officielles des ouvrages de référence.
              </p>
            </div>

            {!isOfficialReadOnly && (
              <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1 self-start sm:self-auto">
                {(
                  [
                    ['all', `Toutes (${questions.length})`],
                    ['wrong', `Erreurs (${questions.length - summary.correct})`],
                    ['right', `Réussies (${summary.correct})`],
                    ['flagged', `Marquées (${flaggedIds.length})`],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setCorrigeFilter(key)}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                      corrigeFilter === key
                        ? 'bg-white text-slate-950 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-3">
            {filteredCorrige.map((q) => {
              const userSel = answers[q.id] ?? [];
              const ok = isAnswerCorrect(q, userSel);
              const subj = resolveSubject(q.subject);
              const bookmarked = activeBookmarks.includes(q.id);
              const entries = getOptionEntries(q);

              return (
                <article
                  key={q.id}
                  className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
                >
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          Q{q.number}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className={`font-semibold ${subj.accentText}`}>
                          {subj.shortLabel}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {q.bookPage > 0 ? `Page ${q.bookPage}` : q.chapter}
                        </span>
                        {!isOfficialReadOnly && (
                          <>
                            <span aria-hidden="true">·</span>
                            {ok ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Correct
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 font-semibold text-rose-700">
                                <XCircle className="h-3.5 w-3.5" />
                                {userSel.length === 0 ? 'Sans réponse' : 'Incorrect'}
                              </span>
                            )}
                          </>
                        )}
                      </div>
                      <h3 className="text-base font-semibold text-slate-950">
                        {q.question}
                      </h3>
                    </div>

                    {/* Classic A B C D Official Grille Box */}
                    <div className="flex items-center gap-2 shrink-0">
                      <div
                        className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5"
                        aria-label={`Grille officielle : ${q.correctAnswers
                          .map((c) => c.toUpperCase())
                          .join(', ')}`}
                      >
                        {(
                          [
                            'a',
                            'b',
                            'c',
                            'd',
                            ...(q.options.e || q.correctAnswers.includes('e') ? ['e'] : []),
                          ] as OptionKey[]
                        ).map((letter) => {
                          const isOfficial = q.correctAnswers.includes(letter);
                          const isUser = userSel.includes(letter);
                          return (
                            <div
                              key={letter}
                              className="flex flex-col items-center gap-0.5 px-1"
                            >
                              <span className="font-mono text-[10px] font-semibold uppercase text-slate-500">
                                {letter}
                              </span>
                              <span
                                className={`h-3.5 w-3.5 rounded-[2px] border ${
                                  isOfficial
                                    ? 'border-slate-900 bg-slate-900'
                                    : isUser
                                      ? 'border-rose-500 bg-rose-200'
                                      : 'border-slate-300 bg-white'
                                }`}
                              />
                            </div>
                          );
                        })}
                      </div>

                      <button
                        type="button"
                        onClick={() => onToggleBookmark(q.id)}
                        aria-label={
                          bookmarked ? 'Retirer des favoris' : 'Ajouter aux favoris'
                        }
                        className={`rounded-lg border p-2 ${
                          bookmarked
                            ? 'border-sky-200 bg-sky-50 text-sky-700'
                            : 'border-slate-200 text-slate-400 hover:text-slate-700'
                        }`}
                      >
                        <Bookmark
                          className={`h-4 w-4 ${bookmarked ? 'fill-current' : ''}`}
                        />
                      </button>
                    </div>
                  </div>

                  <div className="grid gap-2 sm:grid-cols-2">
                    {entries.map(([key, text]) => {
                      const isOfficial = q.correctAnswers.includes(key);
                      const isUser = userSel.includes(key);
                      let style = 'border-slate-200 bg-slate-50/40 text-slate-700';
                      if (isOfficial) {
                        style =
                          'border-emerald-300 bg-emerald-50 text-emerald-950 font-medium';
                      } else if (!isOfficialReadOnly && isUser) {
                        style = 'border-rose-300 bg-rose-50 text-rose-950';
                      }
                      return (
                        <div
                          key={key}
                          className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-sm ${style}`}
                        >
                          <span className="font-mono text-xs font-semibold uppercase mt-0.5">
                            {key})
                          </span>
                          <span className="flex-1">{text}</span>
                        </div>
                      );
                    })}
                  </div>

                  {q.explanation && (
                    <div className="rounded-lg bg-slate-50 px-4 py-3 text-xs leading-relaxed text-slate-700">
                      <span className="font-semibold text-slate-900">
                        Commentaire pédagogique :{' '}
                      </span>
                      {q.explanation}
                    </div>
                  )}

                  {onAskAi && (
                    <div className="flex justify-end pt-1">
                      <button
                        type="button"
                        onClick={() => onAskAi(buildAiContext(q, userSel))}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-sky-700 transition-colors hover:border-sky-300 hover:bg-sky-50"
                      >
                        <MessageSquareText className="h-3.5 w-3.5" />
                        <span>Expliquer avec Concours+ AI</span>
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      </main>
    );
  }

  // Active Session Stage
  if (!currentQ) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-16 text-center space-y-4">
        <p className="text-sm text-slate-600">Aucune question dans cette session.</p>
        <button
          type="button"
          onClick={onExit}
          className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white"
        >
          Retour
        </button>
      </main>
    );
  }

  const subjMeta = resolveSubject(currentQ.subject);
  const entries = getOptionEntries(currentQ);
  const selectedForCurrent = answers[currentQ.id] ?? [];
  const isMulti = currentQ.correctAnswers.length > 1;
  const isValidated =
    config.mode === 'learning' && Boolean(validatedLearning[currentQ.id]);
  const isCurrentRight = isAnswerCorrect(currentQ, selectedForCurrent);
  const isFlagged = flaggedIds.includes(currentQ.id);
  const isBookmarked = activeBookmarks.includes(currentQ.id);

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 space-y-6">
      {/* Top Session Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white px-5 py-3.5">
        <div className="flex items-center gap-4 min-w-0">
          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-950 whitespace-nowrap"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Quitter</span>
          </button>
          <div className="h-4 w-px bg-slate-200 hidden sm:block" />
          <div className="min-w-0">
            <h1 className="font-display text-base font-semibold text-slate-950 truncate">
              {config.title}
            </h1>
            <p className="text-xs text-slate-500 tabular-nums">
              Question {currentIndex + 1} sur {questions.length} · {answeredCount}{' '}
              répondue(s)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div
            className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 font-mono text-sm font-semibold tabular-nums ${
              isTimed && remainingSeconds <= 300
                ? 'border-rose-200 bg-rose-50 text-rose-700'
                : 'border-slate-200 bg-slate-50 text-slate-800'
            }`}
          >
            <Clock className="h-4 w-4" />
            <span>
              {formatDuration(isTimed ? remainingSeconds : elapsedSeconds)}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            aria-label={paused ? 'Reprendre le chronomètre' : 'Mettre en pause'}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
          >
            {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
          </button>

          {!confirmFinish ? (
            <button
              type="button"
              onClick={() => {
                if (answeredCount === questions.length) {
                  finalizeSession();
                } else {
                  setConfirmFinish(true);
                }
              }}
              className="rounded-lg bg-sky-700 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-800 whitespace-nowrap"
            >
              Terminer et corriger
            </button>
          ) : (
            <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5">
              <span className="text-xs font-medium text-amber-950 tabular-nums">
                {questions.length - answeredCount} sans réponse. Valider ?
              </span>
              <button
                type="button"
                onClick={finalizeSession}
                className="rounded bg-sky-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-sky-800"
              >
                Oui
              </button>
              <button
                type="button"
                onClick={() => setConfirmFinish(false)}
                className="rounded px-2 py-1 text-xs font-medium text-slate-700 hover:bg-white"
              >
                Continuer
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Two-Zone Workspace */}
      <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left Interactive Stage */}
        <section className="lg:col-span-8 rounded-xl border border-slate-200 bg-white p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className={`font-semibold ${subjMeta.accentText}`}>
                {subjMeta.label}
              </span>
              <span aria-hidden="true">·</span>
              <span>{currentQ.subtopic}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {currentQ.bookPage > 0
                  ? `${currentQ.sourceBook ? `${currentQ.sourceBook} · ` : ''}Page ${currentQ.bookPage}`
                  : `${currentQ.sourceBook ? `${currentQ.sourceBook} · ` : ''}${currentQ.chapter}`}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => toggleFlag(currentQ.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  isFlagged
                    ? 'border-amber-300 bg-amber-50 text-amber-800'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Flag className="h-3.5 w-3.5" />
                <span>{isFlagged ? 'Marquée' : 'Marquer'}</span>
              </button>

              <button
                type="button"
                onClick={() => onToggleBookmark(currentQ.id)}
                aria-label={
                  isBookmarked ? 'Retirer des favoris' : 'Ajouter aux favoris'
                }
                className={`inline-flex items-center justify-center rounded-lg border p-1.5 transition-colors ${
                  isBookmarked
                    ? 'border-sky-200 bg-sky-50 text-sky-700'
                    : 'border-slate-200 bg-white text-slate-500 hover:text-slate-800'
                }`}
              >
                <Bookmark
                  className={`h-4 w-4 ${isBookmarked ? 'fill-current' : ''}`}
                />
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <h2 className="text-lg font-semibold leading-relaxed text-slate-950 sm:text-xl">
              <span className="mr-2 font-mono text-slate-400 tabular-nums">
                {String(currentIndex + 1).padStart(2, '0')}.
              </span>
              {currentQ.question}
            </h2>
            {isMulti && (
              <p className="text-xs font-semibold text-sky-700">
                Question à choix multiples — sélectionnez toutes les propositions exactes.
              </p>
            )}
          </div>

          {/* Options List */}
          <div className="space-y-2.5">
            {entries.map(([key, text]) => {
              const isSelected = selectedForCurrent.includes(key);
              const isRightOpt = currentQ.correctAnswers.includes(key);

              let containerClass =
                'border-slate-200 bg-white text-slate-800 hover:border-sky-300 hover:bg-slate-50/70';
              if (isValidated) {
                if (isRightOpt) {
                  containerClass =
                    'border-emerald-400 bg-emerald-50 text-emerald-950 font-medium';
                } else if (isSelected) {
                  containerClass =
                    'border-rose-300 bg-rose-50 text-rose-950';
                } else {
                  containerClass = 'border-slate-200 bg-white text-slate-500';
                }
              } else if (isSelected) {
                containerClass =
                  'border-sky-600 bg-sky-50/80 text-sky-950 font-medium';
              }

              return (
                <button
                  key={key}
                  type="button"
                  disabled={isValidated}
                  onClick={() => toggleOption(currentQ, key)}
                  className={`flex w-full items-start gap-3.5 rounded-xl border px-4 py-3.5 text-left text-sm transition-colors duration-150 min-h-[48px] ${containerClass}`}
                >
                  <span
                    className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border font-mono text-xs font-semibold uppercase ${
                      isValidated && isRightOpt
                        ? 'border-emerald-600 bg-emerald-600 text-white'
                        : isValidated && isSelected && !isRightOpt
                          ? 'border-rose-600 bg-rose-600 text-white'
                          : isSelected
                            ? 'border-sky-700 bg-sky-700 text-white'
                            : 'border-slate-300 bg-slate-50 text-slate-600'
                    }`}
                  >
                    {key}
                  </span>
                  <span className="flex-1 leading-relaxed">{text}</span>
                </button>
              );
            })}
          </div>

          {/* Multi-choice Validate Button in Learning Mode */}
          {config.mode === 'learning' && isMulti && !isValidated && (
            <div className="pt-1">
              <button
                type="button"
                disabled={selectedForCurrent.length === 0}
                onClick={validateCurrentLearning}
                className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:bg-slate-300"
              >
                Vérifier ma réponse
              </button>
            </div>
          )}

          {/* Immediate Learning Feedback */}
          {isValidated && (
            <div
              className={`rounded-xl border p-4 space-y-1.5 ${
                isCurrentRight
                  ? 'border-emerald-200 bg-emerald-50/70'
                  : 'border-rose-200 bg-rose-50/70'
              }`}
            >
              <div className="flex items-center gap-2 text-sm font-semibold">
                {isCurrentRight ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                    <span className="text-emerald-900">Bonne réponse</span>
                  </>
                ) : (
                  <>
                    <XCircle className="h-4 w-4 text-rose-700" />
                    <span className="text-rose-900">
                      Réponse attendue :{' '}
                      {currentQ.correctAnswers
                        .map((c) => c.toUpperCase())
                        .join(', ')}
                    </span>
                  </>
                )}
              </div>
              {currentQ.explanation && (
                <p className="text-sm leading-relaxed text-slate-700">
                  {currentQ.explanation}
                </p>
              )}
              {onAskAi && (
                <div className="pt-1.5">
                  <button
                    type="button"
                    onClick={() => onAskAi(buildAiContext(currentQ, selectedForCurrent))}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-sky-700 transition-colors hover:border-sky-300 hover:bg-sky-50"
                  >
                    <MessageSquareText className="h-3.5 w-3.5" />
                    <span>Approfondir avec Concours+ AI</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Navigation Footer */}
          <div className="flex items-center justify-between border-t border-slate-100 pt-4">
            <button
              type="button"
              disabled={currentIndex === 0}
              onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Précédente</span>
            </button>

            <span className="hidden text-xs text-slate-400 sm:inline">
              Raccourcis : A–E pour choisir, flèches pour naviguer
            </span>

            {currentIndex < questions.length - 1 ? (
              <button
                type="button"
                onClick={() =>
                  setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
              >
                <span>Suivante</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={finalizeSession}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800"
              >
                <span>Voir le bilan</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            )}
          </div>
        </section>

        {/* Right Navigator Deck */}
        <aside className="lg:col-span-4 rounded-xl border border-slate-200 bg-white p-5 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold text-slate-950">
              Feuille de route
            </h2>
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              {answeredCount}/{questions.length}
            </span>
          </div>

          <div className="grid grid-cols-5 gap-2 sm:grid-cols-10 lg:grid-cols-5">
            {questions.map((q, idx) => {
              const isCurrent = idx === currentIndex;
              const isAns = (answers[q.id]?.length ?? 0) > 0;
              const isFlag = flaggedIds.includes(q.id);
              const validated =
                config.mode === 'learning' && Boolean(validatedLearning[q.id]);
              const right = validated && isAnswerCorrect(q, answers[q.id]);

              let btnStyle =
                'border-slate-200 bg-white text-slate-700 hover:bg-slate-50';
              if (validated) {
                btnStyle = right
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                  : 'border-rose-300 bg-rose-50 text-rose-900';
              } else if (isAns) {
                btnStyle = 'border-sky-300 bg-sky-50 text-sky-900 font-semibold';
              }

              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setCurrentIndex(idx)}
                  aria-label={`Question ${idx + 1}${isFlag ? ' (marquée)' : ''}`}
                  className={`relative flex h-9 items-center justify-center rounded-lg border font-mono text-xs tabular-nums transition-colors ${btnStyle} ${
                    isCurrent ? 'ring-2 ring-sky-700 ring-offset-1' : ''
                  }`}
                >
                  {idx + 1}
                  {isFlag && (
                    <span
                      aria-hidden="true"
                      className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-amber-500"
                    />
                  )}
                </button>
              );
            })}
          </div>

          <div className="space-y-1.5 border-t border-slate-100 pt-4 text-xs text-slate-600">
            <div className="flex items-center justify-between">
              <span>Répondues</span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {answeredCount}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Marquées pour relecture</span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {flaggedIds.length}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Restantes</span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {questions.length - answeredCount}
              </span>
            </div>
          </div>
        </aside>
      </div>
    </main>
  );
}
