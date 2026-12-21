import { useState } from 'react';
import {
  ArrowRight,
  Bell,
  BellRing,
  CheckCircle2,
  Flame,
  Sparkles,
  Trophy,
  XCircle,
} from 'lucide-react';
import { SUBJECT_MAP } from '../data/subjects';
import type { OptionKey, Question } from '../types/bank';
import type {
  DailyChallengeStatus,
  DailyQuestionStatus,
} from '../types/notifications';
import { getOptionEntries, isAnswerCorrect } from '../utils/bankStore';
import { formatShortFrenchDate } from '../utils/dailyEngine';

interface DailyWidgetProps {
  dateKey: string;
  dailyQuestion: Question | null;
  dailyNote: string;
  dailyQuestionStatus: DailyQuestionStatus | null;
  dailyChallengeTitle: string;
  dailyChallengeCount: number;
  dailyChallengeMinutes: number;
  dailyChallengeStatus: DailyChallengeStatus | null;
  dailyQuestionEnabled: boolean;
  dailyChallengeEnabled: boolean;
  pushEnabled: boolean;
  unreadCount: number;
  onAnswerDailyQuestion: (question: Question, selected: OptionKey, correct: boolean) => void;
  onStartDailyChallenge: () => void;
  onOpenNotifications: (tab?: 'all' | 'news' | 'prefs') => void;
  onOpenFullDailyQuestion: () => void;
}

export function DailyWidget({
  dateKey,
  dailyQuestion,
  dailyNote,
  dailyQuestionStatus,
  dailyChallengeTitle,
  dailyChallengeCount,
  dailyChallengeMinutes,
  dailyChallengeStatus,
  dailyQuestionEnabled,
  dailyChallengeEnabled,
  pushEnabled,
  unreadCount,
  onAnswerDailyQuestion,
  onStartDailyChallenge,
  onOpenNotifications,
  onOpenFullDailyQuestion,
}: DailyWidgetProps) {
  const [selected, setSelected] = useState<OptionKey | null>(
    (dailyQuestionStatus?.selectedOption as OptionKey | null) || null
  );
  const [revealed, setRevealed] = useState(Boolean(dailyQuestionStatus?.answered));

  if (!dailyQuestionEnabled && !dailyChallengeEnabled) {
    return null;
  }

  const options = dailyQuestion ? getOptionEntries(dailyQuestion) : [];
  const effectiveSelected =
    selected ?? ((dailyQuestionStatus?.selectedOption as OptionKey | null) || null);
  const isAnswered = revealed || Boolean(dailyQuestionStatus?.answered);
  const wasCorrect = dailyQuestionStatus?.answered
    ? dailyQuestionStatus.correct
    : dailyQuestion && effectiveSelected
      ? isAnswerCorrect(dailyQuestion, [effectiveSelected])
      : false;

  const subjectLabel = dailyQuestion
    ? SUBJECT_MAP[dailyQuestion.subject]?.shortLabel || 'Culture Générale'
    : '';

  const handleSelectOption = (key: OptionKey) => {
    if (isAnswered || !dailyQuestion) return;
    setSelected(key);
    const correct = isAnswerCorrect(dailyQuestion, [key]);
    setRevealed(true);
    onAnswerDailyQuestion(dailyQuestion, key, correct);
  };

  return (
    <section
      id="daily-spotlight"
      aria-label="Rendez-vous quotidien"
      className="grid gap-4 lg:grid-cols-12"
    >
      {/* Question du jour */}
      {dailyQuestionEnabled && dailyQuestion && (
        <div
          className={`rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4 ${
            dailyChallengeEnabled ? 'lg:col-span-7' : 'lg:col-span-12'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-sky-200 bg-sky-50 text-sky-700">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <h2 className="font-display text-base font-semibold text-slate-950">
                  Question du jour
                </h2>
                <p className="text-xs text-slate-500">
                  {formatShortFrenchDate(dateKey)} · {subjectLabel}
                </p>
              </div>
            </div>

            {isAnswered ? (
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                  wasCorrect ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {wasCorrect ? (
                  <>
                    <CheckCircle2 className="h-4 w-4" />
                    Bonne réponse
                  </>
                ) : (
                  <>
                    <XCircle className="h-4 w-4" />
                    À revoir
                  </>
                )}
              </span>
            ) : (
              <button
                type="button"
                onClick={onOpenFullDailyQuestion}
                className="text-xs font-semibold text-sky-700 hover:text-sky-800 whitespace-nowrap"
              >
                Mode plein écran
              </button>
            )}
          </div>

          {dailyNote && (
            <p className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-900">
              {dailyNote}
            </p>
          )}

          <p className="text-sm font-medium leading-relaxed text-slate-900 sm:text-[15px]">
            {dailyQuestion.question}
          </p>

          <div className="grid gap-2 sm:grid-cols-2">
            {options.map(([key, text]) => {
              const isRightOption = dailyQuestion.correctAnswers.includes(key);
              const isChosen = effectiveSelected === key;

              let btnStyle =
                'border-slate-200 bg-white text-slate-800 hover:border-sky-300 hover:bg-sky-50/40';
              if (isAnswered) {
                if (isRightOption) {
                  btnStyle = 'border-emerald-300 bg-emerald-50 text-emerald-950 font-medium';
                } else if (isChosen && !isRightOption) {
                  btnStyle = 'border-rose-300 bg-rose-50 text-rose-900';
                } else {
                  btnStyle = 'border-slate-100 bg-slate-50 text-slate-500';
                }
              }

              return (
                <button
                  key={key}
                  type="button"
                  disabled={isAnswered}
                  onClick={() => handleSelectOption(key)}
                  className={`flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-left text-xs sm:text-sm transition-colors disabled:cursor-default ${btnStyle}`}
                >
                  <span className="mt-0.5 font-mono text-xs font-bold uppercase text-slate-500 shrink-0">
                    {key}.
                  </span>
                  <span className="leading-snug">{text}</span>
                </button>
              );
            })}
          </div>

          {isAnswered && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-1">
              <p className="text-xs font-semibold text-slate-800">
                Explication pédagogique (réponse{' '}
                {dailyQuestion.correctAnswers.map((k) => k.toUpperCase()).join(', ')})
              </p>
              <p className="text-xs leading-relaxed text-slate-600">
                {dailyQuestion.explanation || 'Réponse validée par la base pédagogique Concours+.'}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Défi quotidien + Alertes */}
      {dailyChallengeEnabled && (
        <div
          className={`flex flex-col justify-between gap-5 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 ${
            dailyQuestionEnabled ? 'lg:col-span-5' : 'lg:col-span-12'
          }`}
        >
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-amber-700">
                  <Trophy className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-950">
                    Défi quotidien
                  </h2>
                  <p className="text-xs text-slate-500 tabular-nums">
                    {dailyChallengeCount} questions · {dailyChallengeMinutes} min chrono
                  </p>
                </div>
              </div>
              {dailyChallengeStatus?.completed && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 tabular-nums">
                  <CheckCircle2 className="h-4 w-4" />
                  {dailyChallengeStatus.scoreOutOf20?.toFixed(1)}/20
                </span>
              )}
            </div>

            <p className="text-sm font-medium text-slate-900">{dailyChallengeTitle}</p>
            <p className="text-xs leading-relaxed text-slate-600">
              Un mini-concours renouvelé automatiquement chaque matin à 07h00 (GMT Ouagadougou),
              équilibré sur plusieurs disciplines pour entretenir vos automatismes.
            </p>
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={onStartDailyChallenge}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-sky-800"
            >
              <Flame className="h-4 w-4" />
              <span>
                {dailyChallengeStatus?.completed
                  ? 'Rejouer le défi du jour'
                  : `Lancer le défi (${dailyChallengeCount} Q)`}
              </span>
              <ArrowRight className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => onOpenNotifications(pushEnabled ? 'all' : 'prefs')}
              className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100"
            >
              <span className="inline-flex items-center gap-2">
                {pushEnabled ? (
                  <BellRing className="h-3.5 w-3.5 text-emerald-700" />
                ) : (
                  <Bell className="h-3.5 w-3.5 text-sky-700" />
                )}
                {pushEnabled
                  ? 'Alertes mobiles activées'
                  : 'Activer les rappels sur mon téléphone'}
              </span>
              {unreadCount > 0 ? (
                <span className="font-mono font-semibold text-sky-800 tabular-nums">
                  {unreadCount} non lue(s)
                </span>
              ) : (
                <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
              )}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
