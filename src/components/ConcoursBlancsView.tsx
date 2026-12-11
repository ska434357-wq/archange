import { useMemo, useState } from 'react';
import { CheckCircle2, Clock, FileCheck2, Play } from 'lucide-react';
import type { ConcoursBlanc, UserProgress } from '../types/bank';
import { allExams, formatDuration } from '../utils/bankStore';

interface ConcoursBlancsViewProps {
  progress: UserProgress;
  onStartExam: (examNumber: number, resume?: boolean) => void;
  onViewOfficialCorrige: (examNumber: number) => void;
}

export function ConcoursBlancsView({
  progress,
  onStartExam,
  onViewOfficialCorrige,
}: ConcoursBlancsViewProps) {
  const [filter, setFilter] = useState<'all' | 'todo' | 'done'>('all');

  const bestByExam = useMemo(() => {
    const map: Record<number, { best20: number; best50: number; attempts: number }> = {};
    for (const h of progress.examHistory) {
      if (h.mode === 'concours_blanc' && h.examNumber !== null) {
        const cur = map[h.examNumber];
        if (!cur) {
          map[h.examNumber] = {
            best20: h.scoreOutOf20,
            best50: h.correctCount,
            attempts: 1,
          };
        } else {
          cur.attempts++;
          if (h.scoreOutOf20 > cur.best20) {
            cur.best20 = h.scoreOutOf20;
            cur.best50 = h.correctCount;
          }
        }
      }
    }
    return map;
  }, [progress.examHistory]);

  const filteredExams = useMemo(() => {
    return allExams.filter((ex) => {
      const done = Boolean(bestByExam[ex.number]);
      if (filter === 'todo') return !done;
      if (filter === 'done') return done;
      return true;
    });
  }, [filter, bestByExam]);

  const doneCount = Object.keys(bestByExam).length;

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="space-y-2">
          <p className="text-xs font-medium text-slate-500">
            Simulation officielle · 50 questions par épreuve · 45 minutes · Corrigés imprimés et commentaires
          </p>
          <h1 className="font-display text-3xl font-semibold text-slate-950">
            Concours Blancs 2024
          </h1>
          <p className="text-sm text-slate-600">
            {doneCount} épreuve(s) complétée(s) sur {allExams.length}. Chaque concours blanc
            inclut la grille de correction officielle et les commentaires du livre.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 self-start sm:self-auto">
          {(
            [
              ['all', `Tous (${allExams.length})`],
              ['todo', `À faire (${allExams.length - doneCount})`],
              ['done', `Terminés (${doneCount})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                filter === key
                  ? 'bg-white text-slate-950 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {filteredExams.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-600">
          Aucun concours blanc ne correspond à ce filtre.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredExams.map((exam: ConcoursBlanc) => {
            const stats = bestByExam[exam.number];
            const isPaused = progress.inProgressExam?.examNumber === exam.number;

            return (
              <article
                key={exam.number}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-slate-300"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span className="font-mono tabular-nums">
                      {exam.questionCount} questions · {exam.durationMinutes} min
                    </span>
                    {isPaused ? (
                      <span className="inline-flex items-center gap-1 font-medium text-sky-700">
                        <Clock className="h-3.5 w-3.5" />
                        En pause
                      </span>
                    ) : stats ? (
                      <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Complété
                      </span>
                    ) : (
                      <span>Non tenté</span>
                    )}
                  </div>

                  <h2 className="font-display text-xl font-semibold text-slate-950">
                    {exam.title}
                  </h2>

                  {stats ? (
                    <div className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 px-3.5 py-2.5 text-xs">
                      <div>
                        <span className="text-slate-500">Meilleure note</span>
                        <p className="font-mono text-sm font-semibold text-slate-950 tabular-nums">
                          {stats.best20.toFixed(1)} / 20
                        </p>
                      </div>
                      <div>
                        <span className="text-slate-500">Bonnes réponses</span>
                        <p className="font-mono text-sm font-semibold text-slate-950 tabular-nums">
                          {stats.best50} / {exam.questionCount}
                        </p>
                      </div>
                    </div>
                  ) : isPaused && progress.inProgressExam ? (
                    <div className="rounded-lg bg-sky-50 px-3.5 py-2.5 text-xs text-sky-900 tabular-nums">
                      {Object.keys(progress.inProgressExam.answers).length} / 50 réponses ·{' '}
                      {formatDuration(progress.inProgressExam.remainingSeconds)} restantes
                    </div>
                  ) : (
                    <p className="text-xs leading-relaxed text-slate-500">
                      Épreuve pluridisciplinaire complète : actualités, français, culture générale,
                      sciences et psychotechnique.
                    </p>
                  )}
                </div>

                <div className="mt-5 flex items-center gap-2 border-t border-slate-100 pt-4">
                  <button
                    type="button"
                    onClick={() => onStartExam(exam.number, isPaused)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-sky-800 whitespace-nowrap"
                  >
                    <Play className="h-3.5 w-3.5" />
                    <span>
                      {isPaused
                        ? 'Reprendre'
                        : stats
                          ? 'Repasser'
                          : 'Composer'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onViewOfficialCorrige(exam.number)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
                  >
                    <FileCheck2 className="h-3.5 w-3.5" />
                    <span>Corrigé</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
