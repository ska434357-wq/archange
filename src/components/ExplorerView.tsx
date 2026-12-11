import { useMemo, useState } from 'react';
import {
  Bookmark,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Play,
  Search,
} from 'lucide-react';
import { SUBJECTS, SUBJECT_MAP } from '../data/subjects';
import type { OptionKey, Question, SubjectSlug, UserProgress } from '../types/bank';
import { allQuestions, getOptionEntries } from '../utils/bankStore';

interface ExplorerViewProps {
  progress: UserProgress;
  onToggleBookmark: (questionId: string) => void;
  onStartQuizFromSelection: (title: string, questions: Question[]) => void;
}

const PAGE_SIZE = 20;

export function ExplorerView({
  progress,
  onToggleBookmark,
  onStartQuizFromSelection,
}: ExplorerViewProps) {
  const [query, setQuery] = useState('');
  const [subjectFilter, setSubjectFilter] = useState<'ALL' | SubjectSlug>('ALL');
  const [sourceFilter, setSourceFilter] = useState<
    'ALL' | 'grand_livre_thematique' | 'concours_blanc' | 'grand_guide'
  >('ALL');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'single' | 'multi'>('ALL');
  const [statusFilter, setStatusFilter] = useState<
    'ALL' | 'unseen' | 'mastered' | 'missed' | 'bookmarked'
  >('ALL');
  const [page, setPage] = useState(1);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});

  const filtered = useMemo(() => {
    const qLower = query.trim().toLowerCase();
    return allQuestions.filter((item) => {
      if (subjectFilter !== 'ALL' && item.subject !== subjectFilter) return false;
      if (sourceFilter === 'concours_blanc' && item.sourceType !== 'concours_blanc') return false;
      if (
        sourceFilter === 'grand_livre_thematique' &&
        (item.sourceType !== 'thematique' || item.sourceBook === 'Le Grand Guide 2021-22')
      ) {
        return false;
      }
      if (sourceFilter === 'grand_guide' && item.sourceBook !== 'Le Grand Guide 2021-22') {
        return false;
      }
      if (typeFilter === 'single' && item.correctAnswers.length !== 1) return false;
      if (typeFilter === 'multi' && item.correctAnswers.length <= 1) return false;

      if (statusFilter !== 'ALL') {
        const st = progress.questionStats[item.id];
        if (statusFilter === 'unseen' && st && st.attempts > 0) return false;
        if (statusFilter === 'mastered' && (!st || !st.lastCorrect)) return false;
        if (statusFilter === 'missed' && (!st || st.lastCorrect)) return false;
        if (statusFilter === 'bookmarked' && !progress.bookmarks.includes(item.id)) return false;
      }

      if (qLower) {
        const hay = [
          item.question,
          item.subtopic,
          item.chapter,
          item.explanation,
          item.sourceBook,
          item.options.a,
          item.options.b,
          item.options.c,
          item.options.d,
          item.options.e,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(qLower)) return false;
      }
      return true;
    });
  }, [query, subjectFilter, sourceFilter, typeFilter, statusFilter, progress]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const toggleReveal = (id: string) => {
    setRevealedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const resetFilters = () => {
    setQuery('');
    setSubjectFilter('ALL');
    setSourceFilter('ALL');
    setTypeFilter('ALL');
    setStatusFilter('ALL');
    setPage(1);
  };

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-slate-500">
            Index intégral · {allQuestions.length.toLocaleString('fr-FR')} questions (Grand Livre 2024 & Le Grand Guide)
          </p>
          <h1 className="font-display text-3xl font-semibold text-slate-950">
            Banque pédagogique & Recherche
          </h1>
        </div>

        {filtered.length > 0 && (
          <button
            type="button"
            onClick={() => {
              const subset = filtered.slice(0, 30);
              onStartQuizFromSelection(
                query.trim()
                  ? `Quiz « ${query.trim()} » (${subset.length} Q)`
                  : `Sélection personnalisée (${subset.length} Q)`,
                subset
              );
            }}
            className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-800 whitespace-nowrap self-start sm:self-auto"
          >
            <Play className="h-4 w-4" />
            <span>
              Tester cette sélection ({Math.min(30, filtered.length)} Q)
            </span>
          </button>
        )}
      </div>

      {/* Search & Filter Toolbar */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Rechercher un mot-clé, un auteur, une date, une notion (ex. Sankara, OHADA, figure de style, variance...)"
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:bg-white focus:outline-none"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <select
            aria-label="Filtrer par matière"
            value={subjectFilter}
            onChange={(e) => {
              setSubjectFilter(e.target.value as 'ALL' | SubjectSlug);
              setPage(1);
            }}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-sky-600 focus:outline-none"
          >
            <option value="ALL">Toutes les matières</option>
            {SUBJECTS.map((s) => (
              <option key={s.slug} value={s.slug}>
                {s.shortLabel}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrer par source"
            value={sourceFilter}
            onChange={(e) => {
              setSourceFilter(
                e.target.value as 'ALL' | 'grand_livre_thematique' | 'concours_blanc' | 'grand_guide'
              );
              setPage(1);
            }}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-sky-600 focus:outline-none"
          >
            <option value="ALL">Toutes les sources</option>
            <option value="grand_livre_thematique">Grand Livre 2024 · Thématique</option>
            <option value="concours_blanc">Grand Livre 2024 · Concours Blancs N°1–23</option>
            <option value="grand_guide">Le Grand Guide · QCM Culture Générale</option>
          </select>

          <select
            aria-label="Filtrer par type de réponse"
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value as 'ALL' | 'single' | 'multi');
              setPage(1);
            }}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-sky-600 focus:outline-none"
          >
            <option value="ALL">Choix unique & multiple</option>
            <option value="single">Choix unique seulement</option>
            <option value="multi">Choix multiples seulement</option>
          </select>

          <select
            aria-label="Filtrer par statut personnel"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(
                e.target.value as 'ALL' | 'unseen' | 'mastered' | 'missed' | 'bookmarked'
              );
              setPage(1);
            }}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-sky-600 focus:outline-none"
          >
            <option value="ALL">Tous les statuts</option>
            <option value="unseen">Non encore tentées</option>
            <option value="mastered">Réussies</option>
            <option value="missed">À retravailler</option>
            <option value="bookmarked">Favoris sauvegardés</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 tabular-nums">
          <span>
            {filtered.length.toLocaleString('fr-FR')} résultat(s) · Page {safePage} sur {totalPages}
          </span>
          {(query ||
            subjectFilter !== 'ALL' ||
            sourceFilter !== 'ALL' ||
            typeFilter !== 'ALL' ||
            statusFilter !== 'ALL') && (
            <button
              type="button"
              onClick={resetFilters}
              className="font-semibold text-sky-700 hover:text-sky-800"
            >
              Réinitialiser les filtres
            </button>
          )}
        </div>
      </section>

      {/* Results List */}
      {pageItems.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-12 text-center space-y-3">
          <p className="text-sm text-slate-600">
            Aucune question ne correspond à votre recherche actuelle.
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Effacer les filtres
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {pageItems.map((q) => {
            const revealed = Boolean(revealedIds[q.id]);
            const bookmarked = progress.bookmarks.includes(q.id);
            const entries = getOptionEntries(q);
            const subj = SUBJECT_MAP[q.subject];

            return (
              <article
                key={q.id}
                className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className={`font-semibold ${subj.accentText}`}>
                        {subj.shortLabel}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {q.sourceType === 'concours_blanc'
                          ? `Concours Blanc N°${q.examNumber} (Q${q.number})`
                          : `${q.subtopic} (Q${q.number})`}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {q.sourceBook ? `${q.sourceBook} · ` : ''}Page {q.bookPage}
                      </span>
                      {q.correctAnswers.length > 1 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-sky-700">
                            Choix multiples
                          </span>
                        </>
                      )}
                    </div>
                    <h2 className="text-base font-semibold leading-snug text-slate-950">
                      {q.question}
                    </h2>
                  </div>

                  <button
                    type="button"
                    onClick={() => onToggleBookmark(q.id)}
                    aria-label={
                      bookmarked ? 'Retirer des favoris' : 'Ajouter aux favoris'
                    }
                    className={`rounded-lg border p-2 transition-colors shrink-0 ${
                      bookmarked
                        ? 'border-sky-200 bg-sky-50 text-sky-700'
                        : 'border-slate-200 bg-white text-slate-400 hover:text-slate-700'
                    }`}
                  >
                    <Bookmark
                      className={`h-4 w-4 ${bookmarked ? 'fill-current' : ''}`}
                    />
                  </button>
                </div>

                <div className="grid gap-2 sm:grid-cols-2">
                  {entries.map(([key, text]: [OptionKey, string]) => {
                    const isRight = revealed && q.correctAnswers.includes(key);
                    return (
                      <div
                        key={key}
                        className={`flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-sm ${
                          isRight
                            ? 'border-emerald-300 bg-emerald-50/70 text-emerald-950 font-medium'
                            : 'border-slate-200 bg-slate-50/50 text-slate-700'
                        }`}
                      >
                        <span className="font-mono text-xs font-semibold uppercase text-slate-500 mt-0.5">
                          {key})
                        </span>
                        <span className="flex-1">{text}</span>
                        {isRight && (
                          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                        )}
                      </div>
                    );
                  })}
                </div>

                {revealed && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700 space-y-1">
                    <div className="text-xs font-semibold text-emerald-700">
                      Réponse(s) officielle(s) :{' '}
                      {q.correctAnswers.map((c) => c.toUpperCase()).join(', ')}
                    </div>
                    <p className="leading-relaxed">
                      {q.explanation || 'Réponse validée d’après le corrigé de l’ouvrage.'}
                    </p>
                  </div>
                )}

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => toggleReveal(q.id)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 hover:text-sky-800"
                  >
                    {revealed ? (
                      <>
                        <EyeOff className="h-3.5 w-3.5" />
                        <span>Masquer le corrigé</span>
                      </>
                    ) : (
                      <>
                        <Eye className="h-3.5 w-3.5" />
                        <span>Révéler le corrigé et l'explication</span>
                      </>
                    )}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between border-t border-slate-200 pt-4">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => {
              setPage((p) => Math.max(1, p - 1));
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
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
            onClick={() => {
              setPage((p) => Math.min(totalPages, p + 1));
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            <span>Suivant</span>
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}
    </main>
  );
}
