import type { ReactNode } from 'react';
import { ArrowRight, BookOpen, Clock, HelpCircle, RotateCcw, Search } from 'lucide-react';
import { SUBJECTS } from '../data/subjects';
import type { AppView, ExamAttempt, SubjectSlug, UserProgress } from '../types/bank';
import {
  allExams,
  allQuestions,
  formatDuration,
  formatFrenchDate,
  getSubjectStats,
} from '../utils/bankStore';
import { PWAInstallButton } from './PWAInstallButton';

interface DashboardViewProps {
  progress: UserProgress;
  dailySlot?: ReactNode;
  onNavigate: (view: AppView) => void;
  onSelectSubject: (slug: SubjectSlug) => void;
  onStartSprint: () => void;
  onStartExam: (examNumber: number, resume?: boolean) => void;
  onReviewAttempt: (attempt: ExamAttempt) => void;
  onStartMistakesReview: () => void;
}

export function DashboardView({
  progress,
  dailySlot,
  onNavigate,
  onSelectSubject,
  onStartSprint,
  onStartExam,
  onReviewAttempt,
  onStartMistakesReview,
}: DashboardViewProps) {
  const totalQuestions = allQuestions.length;
  const attemptedEntries = Object.values(progress.questionStats).filter(
    (s) => s.attempts > 0
  );
  const masteredCount = attemptedEntries.filter((s) => s.lastCorrect).length;
  const missedCount = attemptedEntries.filter((s) => !s.lastCorrect).length;

  const avgOutOf20 =
    progress.examHistory.length > 0
      ? (
          progress.examHistory.reduce((acc, e) => acc + e.scoreOutOf20, 0) /
          progress.examHistory.length
        ).toFixed(1)
      : '—';

  const completedConcoursNumbers = new Set(
    progress.examHistory
      .filter((e) => e.mode === 'concours_blanc' && e.examNumber !== null)
      .map((e) => e.examNumber!)
  );

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-10">
      {/* Editorial Hero Section */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-10">
        <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-8 space-y-5">
            <p className="text-xs font-semibold tracking-wide text-ochre-700">
              Grand Livre 2024 & Le Grand Guide · Concours Directs et Professionnels · Burkina Faso
            </p>
            <h1 className="font-display text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl lg:text-[42px] lg:leading-[1.12]">
              Préparez vos concours avec la banque intégrale des épreuves et corrigés.
            </h1>
            <p className="max-w-2xl text-[15px] leading-relaxed text-slate-600">
              Entraînez-vous sur {totalQuestions.toLocaleString('fr-FR')} questions vérifiées issues
              de deux ouvrages de référence, réparties dans 10 disciplines et 23 concours blancs
              complets avec commentaires pédagogiques.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={onStartSprint}
                className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-sky-800 whitespace-nowrap"
              >
                <span>Série rapide (15 questions)</span>
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('exams')}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap"
              >
                <span>Passer un Concours Blanc</span>
              </button>
              {missedCount > 0 && (
                <button
                  type="button"
                  onClick={onStartMistakesReview}
                  className="inline-flex items-center gap-1.5 px-2 py-2 text-sm font-medium text-ochre-700 transition-colors hover:text-ochre-800 whitespace-nowrap"
                >
                  <RotateCcw className="h-4 w-4" />
                  <span>Revoir {missedCount} erreur{missedCount > 1 ? 's' : ''}</span>
                </button>
              )}
              <PWAInstallButton variant="banner" />
            </div>
          </div>

          {/* Right Quick Action Summary — Hairline rows instead of nested boxes */}
          <div className="lg:col-span-4 border-t border-slate-200 pt-6 lg:border-t-0 lg:border-l lg:pl-8 lg:pt-0">
            <h2 className="font-display text-base font-semibold text-slate-900 pb-3">
              Accès direct
            </h2>
            <div className="divide-y divide-slate-200/80 border-t border-slate-200/80">
              <button
                type="button"
                onClick={() => onNavigate('study')}
                className="group flex w-full items-center justify-between py-3 text-left transition-colors hover:text-sky-800"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <BookOpen className="h-4 w-4 text-sky-700 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 group-hover:text-sky-800 truncate">
                      Fiches mémos & Flashcards
                    </div>
                    <div className="text-xs text-slate-500">
                      Synthèses clés et révision express
                    </div>
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 text-slate-400 shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:text-sky-700" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('explorer')}
                className="group flex w-full items-center justify-between py-3 text-left transition-colors hover:text-sky-800"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Search className="h-4 w-4 text-sky-700 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 group-hover:text-sky-800 truncate">
                      Explorateur ({totalQuestions.toLocaleString('fr-FR')} QCM)
                    </div>
                    <div className="text-xs text-slate-500">
                      Recherche intégrale et filtres
                    </div>
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 text-slate-400 shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:text-sky-700" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('review')}
                className="group flex w-full items-center justify-between py-3 text-left transition-colors hover:text-sky-800"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <RotateCcw className="h-4 w-4 text-sky-700 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 group-hover:text-sky-800 truncate">
                      Carnet de révision
                    </div>
                    <div className="text-xs text-slate-500 tabular-nums">
                      {missedCount} erreur(s) · {progress.bookmarks.length} favori(s)
                    </div>
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 text-slate-400 shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:text-sky-700" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('help')}
                className="group flex w-full items-center justify-between py-3 text-left transition-colors hover:text-sky-800"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <HelpCircle className="h-4 w-4 text-sky-700 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 group-hover:text-sky-800 truncate">
                      Guide d’utilisation
                    </div>
                    <div className="text-xs text-slate-500">
                      Astuces, méthode & mode hors-ligne
                    </div>
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 text-slate-400 shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:text-sky-700" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {dailySlot}

      {/* Featured Specialized Modules (2-Column Editorial Strip) */}
      <section className="grid gap-4 lg:grid-cols-2">
        <button
          type="button"
          onClick={() => onNavigate('cadre-a')}
          className="group flex h-full flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-6 text-left transition-colors hover:border-sky-300"
        >
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-sky-700">
              Concours professionnels · Cadre A
            </p>
            <h2 className="font-display text-lg font-semibold text-slate-950 group-hover:text-sky-800">
              Administrateur des services financiers & Inspecteur du Trésor
            </h2>
            <p className="text-xs leading-relaxed text-slate-600 sm:text-sm">
              Ministère de l’Économie et des Finances · Banque évolutive de 1 000 QCM par lots de
              100, entraînement expliqué et examen blanc de 2 heures.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-sky-700">
            <span>Ouvrir le module Cadre A</span>
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('culture-generale')}
          className="group flex h-full flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-6 text-left transition-colors hover:border-ochre-600/50"
        >
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-ochre-700">
              Culture Générale · Banque de QCM
            </p>
            <h2 className="font-display text-lg font-semibold text-slate-950 group-hover:text-sky-800">
              1 000 QCM vérifiés · 10 catégories fondamentales
            </h2>
            <p className="text-xs leading-relaxed text-slate-600 sm:text-sm">
              Littérature africaine, mythologie grecque, expressions françaises, civilisations,
              histoire, géographie, sciences, Burkina Faso et organisations internationales.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-ochre-700">
            <span>Ouvrir Culture Générale</span>
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </span>
        </button>
      </section>

      {/* In-Progress Exam Resume Banner */}
      {progress.inProgressExam && (
        <section className="flex flex-col justify-between gap-4 rounded-xl border border-sky-200 bg-sky-50/70 px-6 py-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <Clock className="h-5 w-5 text-sky-700 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-slate-900">
                Épreuve en pause : Concours Blanc N°{progress.inProgressExam.examNumber}
              </p>
              <p className="text-xs text-slate-600 tabular-nums">
                {Object.keys(progress.inProgressExam.answers).length} / 50 réponses enregistrées ·
                Temps restant : {formatDuration(progress.inProgressExam.remainingSeconds)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onStartExam(progress.inProgressExam!.examNumber, true)}
            className="inline-flex items-center justify-center rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800 whitespace-nowrap"
          >
            Reprendre l'épreuve
          </button>
        </section>
      )}

      {/* 4-Column KPI Strip */}
      <section aria-label="Indicateurs de préparation" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Banque pédagogique</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-950 tabular-nums">
            {totalQuestions.toLocaleString('fr-FR')}
          </p>
          <p className="mt-1 text-xs text-slate-500">Questions indexées et corrigées</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Concours Blancs 2024</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-950 tabular-nums">
            {completedConcoursNumbers.size} / {allExams.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">Épreuves de 50 QCM complétées</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Questions maîtrisées</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-950 tabular-nums">
            {masteredCount.toLocaleString('fr-FR')} / {totalQuestions.toLocaleString('fr-FR')}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {attemptedEntries.length} tentées au total
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Moyenne générale</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-950 tabular-nums">
            {avgOutOf20} / 20
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Sur {progress.examHistory.length} session(s) terminée(s)
          </p>
        </div>
      </section>

      {/* 10 Disciplines Mastery Grid */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="font-display text-2xl font-semibold text-slate-950">
              Couverture par discipline
            </h2>
            <p className="text-sm text-slate-600">
              Sélectionnez une matière pour réviser ses sous-thèmes ou lancer un quiz ciblé.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('subjects')}
            className="text-sm font-semibold text-sky-700 hover:text-sky-800 whitespace-nowrap"
          >
            Voir tout le programme
          </button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {SUBJECTS.map((subj) => {
            const st = getSubjectStats(progress, subj.slug);
            const pct = st.total > 0 ? Math.round((st.mastered / st.total) * 100) : 0;
            return (
              <button
                key={subj.slug}
                type="button"
                onClick={() => onSelectSubject(subj.slug)}
                className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-sky-300 hover:bg-slate-50/50"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>{subj.pageRange}</span>
                    <span className="font-mono tabular-nums">{st.total} Q</span>
                  </div>
                  <h3 className="text-sm font-semibold text-slate-900 group-hover:text-sky-800 leading-snug">
                    {subj.shortLabel}
                  </h3>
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

      {/* Recent Exam History */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="font-display text-xl font-semibold text-slate-950">
              Historique des sessions
            </h2>
            <p className="text-xs text-slate-500">
              Vos derniers concours blancs et séries d'entraînement enregistrés localement.
            </p>
          </div>
          {progress.examHistory.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('exams')}
              className="text-sm font-medium text-sky-700 hover:text-sky-800 whitespace-nowrap"
            >
              Tous les concours blancs
            </button>
          )}
        </div>

        {progress.examHistory.length === 0 ? (
          <div className="px-6 py-10 text-center space-y-3">
            <p className="text-sm text-slate-600">
              Aucune session terminée pour le moment. Lancez un entraînement ou un concours blanc
              pour suivre votre progression.
            </p>
            <div className="flex justify-center gap-3">
              <button
                type="button"
                onClick={() => onStartExam(1)}
                className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800"
              >
                Essayer le Concours Blanc N°1
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-6 py-3">Épreuve</th>
                  <th className="px-6 py-3">Date</th>
                  <th className="px-6 py-3">Score</th>
                  <th className="px-6 py-3">Note / 20</th>
                  <th className="px-6 py-3">Durée</th>
                  <th className="px-6 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {progress.examHistory.slice(0, 6).map((attempt) => (
                  <tr key={attempt.id} className="hover:bg-slate-50/60">
                    <td className="px-6 py-3.5 font-medium text-slate-900">
                      {attempt.title}
                    </td>
                    <td className="px-6 py-3.5 text-slate-600 tabular-nums">
                      {formatFrenchDate(attempt.dateIso)}
                    </td>
                    <td className="px-6 py-3.5 font-mono text-slate-800 tabular-nums">
                      {attempt.correctCount} / {attempt.totalQuestions}
                    </td>
                    <td className="px-6 py-3.5 font-mono font-semibold tabular-nums">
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
                    <td className="px-6 py-3.5 font-mono text-slate-600 tabular-nums">
                      {formatDuration(attempt.durationSeconds)}
                    </td>
                    <td className="px-6 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => onReviewAttempt(attempt)}
                        className="text-sm font-semibold text-sky-700 hover:text-sky-800 whitespace-nowrap"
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
    </main>
  );
}
