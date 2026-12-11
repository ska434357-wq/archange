import { useMemo, useState } from 'react';
import { Bookmark, Download, Play, RotateCcw, Trash2 } from 'lucide-react';
import { SUBJECT_MAP } from '../data/subjects';
import type { Question, UserProgress } from '../types/bank';
import { questionById } from '../utils/bankStore';

interface ReviewViewProps {
  progress: UserProgress;
  onStartReviewSession: (title: string, questions: Question[]) => void;
  onToggleBookmark: (questionId: string) => void;
  onResetProgress: () => void;
}

export function ReviewView({
  progress,
  onStartReviewSession,
  onToggleBookmark,
  onResetProgress,
}: ReviewViewProps) {
  const [tab, setTab] = useState<'mistakes' | 'bookmarks'>('mistakes');
  const [confirmReset, setConfirmReset] = useState(false);

  const missedQuestions = useMemo(() => {
    return Object.entries(progress.questionStats)
      .filter(([, st]) => st.attempts > 0 && !st.lastCorrect)
      .map(([id]) => questionById[id])
      .filter((q): q is Question => Boolean(q));
  }, [progress.questionStats]);

  const bookmarkedQuestions = useMemo(() => {
    return progress.bookmarks
      .map((id) => questionById[id])
      .filter((q): q is Question => Boolean(q));
  }, [progress.bookmarks]);

  const activeList = tab === 'mistakes' ? missedQuestions : bookmarkedQuestions;

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(progress, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `concours-plus-progression-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-slate-500">
            Consolidation ciblée · Erreurs enregistrées et favoris
          </p>
          <h1 className="font-display text-3xl font-semibold text-slate-950">
            Carnet de révision
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Exporter progression</span>
          </button>

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Réinitialiser</span>
            </button>
          ) : (
            <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5">
              <span className="text-xs font-medium text-rose-900">
                Effacer tout l'historique ?
              </span>
              <button
                type="button"
                onClick={() => {
                  onResetProgress();
                  setConfirmReset(false);
                }}
                className="rounded bg-rose-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-800"
              >
                Confirmer
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="rounded px-2 py-1 text-xs font-medium text-slate-700 hover:bg-white"
              >
                Annuler
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Segmented Switch + Launch Button */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1 self-start">
          <button
            type="button"
            onClick={() => setTab('mistakes')}
            className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === 'mistakes'
                ? 'bg-white text-slate-950 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Erreurs à corriger ({missedQuestions.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('bookmarks')}
            className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === 'bookmarks'
                ? 'bg-white text-slate-950 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Favoris sauvegardés ({bookmarkedQuestions.length})
          </button>
        </div>

        {activeList.length > 0 && (
          <button
            type="button"
            onClick={() =>
              onStartReviewSession(
                tab === 'mistakes'
                  ? `Session de rattrapage (${activeList.length} Q)`
                  : `Révision des favoris (${activeList.length} Q)`,
                activeList
              )
            }
            className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-800 whitespace-nowrap self-start sm:self-auto"
          >
            <Play className="h-4 w-4" />
            <span>
              {tab === 'mistakes'
                ? 'Lancer une session de rattrapage'
                : 'Pratiquer mes favoris'}
            </span>
          </button>
        )}
      </div>

      {activeList.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-12 text-center space-y-2">
          <RotateCcw className="mx-auto h-6 w-6 text-slate-300" />
          <p className="text-sm font-medium text-slate-800">
            {tab === 'mistakes'
              ? 'Aucune erreur en attente de correction.'
              : 'Aucune question enregistrée dans vos favoris.'}
          </p>
          <p className="text-xs text-slate-500">
            {tab === 'mistakes'
              ? 'Toutes vos erreurs lors des quiz et concours blancs apparaîtront ici automatiquement.'
              : 'Utilisez l’icône signet pendant une session ou dans la banque QCM pour sauvegarder des questions clés.'}
          </p>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
          {activeList.map((q) => {
            const subj = SUBJECT_MAP[q.subject];
            const isBookmarked = progress.bookmarks.includes(q.id);
            return (
              <div
                key={q.id}
                className="flex flex-col justify-between gap-4 px-6 py-4 sm:flex-row sm:items-start"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className={`font-semibold ${subj.accentText}`}>
                      {subj.shortLabel}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {q.sourceType === 'concours_blanc'
                        ? `Concours Blanc N°${q.examNumber} · Q${q.number}`
                        : `${q.subtopic} · Q${q.number}`}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Réponse :{' '}
                      <strong className="text-emerald-700">
                        {q.correctAnswers.map((c) => c.toUpperCase()).join(', ')}
                      </strong>
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-slate-900">{q.question}</p>
                  {q.explanation && (
                    <p className="text-xs leading-relaxed text-slate-600">
                      {q.explanation}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onToggleBookmark(q.id)}
                  aria-label={
                    isBookmarked ? 'Retirer des favoris' : 'Ajouter aux favoris'
                  }
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium shrink-0 ${
                    isBookmarked
                      ? 'border-sky-200 bg-sky-50 text-sky-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Bookmark
                    className={`h-3.5 w-3.5 ${isBookmarked ? 'fill-current' : ''}`}
                  />
                  <span>{isBookmarked ? 'Sauvegardé' : 'Sauvegarder'}</span>
                </button>
              </div>
            );
          })}
        </div>
      )}
    </main>
  );
}
