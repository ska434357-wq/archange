import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  EyeOff,
  Search,
  ShieldAlert,
} from 'lucide-react';
import { ALL_CG_QUESTIONS } from '../data/cultureGenerale';
import { CG_CATEGORIES, CG_CATEGORY_MAP } from '../data/cultureGeneraleSubjects';
import {
  CG_DIFFICULTY_LABELS,
  type CgCategorySlug,
  type CgDifficulty,
  type CgOptionKey,
} from '../types/cultureGenerale';
import { saveCgUnpublishedIds } from '../utils/cultureGeneraleStore';

interface AdminCultureGeneralePanelProps {
  isCloudAdmin: boolean;
  unpublishedIds: string[];
  onPublicationChanged: (nextUnpublishedIds: string[]) => void;
}

const PAGE_SIZE = 25;

export function AdminCultureGeneralePanel({
  isCloudAdmin,
  unpublishedIds,
  onPublicationChanged,
}: AdminCultureGeneralePanelProps) {
  const [catFilter, setCatFilter] = useState<'ALL' | CgCategorySlug>('ALL');
  const [diffFilter, setDiffFilter] = useState<'ALL' | CgDifficulty>('ALL');
  const [pubFilter, setPubFilter] = useState<'ALL' | 'published' | 'draft'>('ALL');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const unpublishedSet = useMemo(() => new Set(unpublishedIds), [unpublishedIds]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ALL_CG_QUESTIONS.filter((item) => {
      if (catFilter !== 'ALL' && item.category !== catFilter) return false;
      if (diffFilter !== 'ALL' && item.difficulty !== diffFilter) return false;
      const isDraft = unpublishedSet.has(item.id);
      if (pubFilter === 'published' && isDraft) return false;
      if (pubFilter === 'draft' && !isDraft) return false;
      if (q) {
        const hay = `${item.id} ${item.question} ${item.subcategory} ${item.explanation} ${item.source ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [catFilter, diffFilter, pubFilter, query, unpublishedSet]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageItems = filtered.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE
  );

  const persistUnpublished = async (nextIds: string[], message: string) => {
    setNotice(null);
    if (!isCloudAdmin) {
      setNotice({
        type: 'err',
        text: 'Connectez-vous avec le compte Google Administrateur pour enregistrer les changements de publication dans Firestore.',
      });
      return;
    }
    setSaving(true);
    try {
      const saved = await saveCgUnpublishedIds(nextIds);
      onPublicationChanged(saved);
      setNotice({ type: 'ok', text: message });
    } catch (err) {
      setNotice({
        type: 'err',
        text:
          err instanceof Error
            ? `Échec d’enregistrement : ${err.message}`
            : 'Impossible de mettre à jour la publication.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleOne = (id: string) => {
    const isDraft = unpublishedSet.has(id);
    const next = isDraft
      ? unpublishedIds.filter((x) => x !== id)
      : [...unpublishedIds, id];
    void persistUnpublished(
      next,
      isDraft ? `Question ${id} publiée.` : `Question ${id} dépubliée.`
    );
  };

  const handleBulkPublishFiltered = () => {
    const filteredIds = new Set(filtered.map((q) => q.id));
    const next = unpublishedIds.filter((id) => !filteredIds.has(id));
    void persistUnpublished(
      next,
      `${filtered.length} question(s) filtrée(s) publiées.`
    );
  };

  const handleBulkUnpublishFiltered = () => {
    const nextSet = new Set(unpublishedIds);
    for (const q of filtered) nextSet.add(q.id);
    void persistUnpublished(
      Array.from(nextSet),
      `${filtered.length} question(s) filtrée(s) dépubliées.`
    );
  };

  const handlePublishAll = () => {
    void persistUnpublished([], 'Toutes les 1 000 questions sont désormais publiées.');
  };

  const publishedCount = ALL_CG_QUESTIONS.length - unpublishedSet.size;

  return (
    <div className="space-y-5">
      {!isCloudAdmin && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
          <p>
            Vous consultez la banque en lecture seule. Pour publier ou dépublier des questions pour tous les candidats, connectez-vous avec le compte administrateur Google dans l’onglet Licences &amp; Codes SaaS.
          </p>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className={`rounded-lg border px-4 py-2.5 text-xs font-medium ${
            notice.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Banque totale</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-slate-950 tabular-nums">
            {ALL_CG_QUESTIONS.length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Publiées</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
            {publishedCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Dépubliées</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-amber-700 tabular-nums">
            {unpublishedSet.size}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Affichées (filtre)</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-sky-800 tabular-nums">
            {filtered.length}
          </p>
        </div>
      </div>

      {/* Filters & Bulk Actions */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="relative block">
            <span className="sr-only">Rechercher</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="ID, mot-clé, source..."
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 focus:border-sky-600 focus:outline-none"
            />
          </label>

          <select
            value={catFilter}
            onChange={(e) => {
              setCatFilter(e.target.value as 'ALL' | CgCategorySlug);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-sky-600 focus:outline-none"
          >
            <option value="ALL">Toutes les catégories (10)</option>
            {CG_CATEGORIES.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.order}. {c.shortLabel}
              </option>
            ))}
          </select>

          <select
            value={diffFilter}
            onChange={(e) => {
              setDiffFilter(e.target.value as 'ALL' | CgDifficulty);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-sky-600 focus:outline-none"
          >
            <option value="ALL">Toutes difficultés</option>
            <option value="facile">Facile</option>
            <option value="moyen">Moyen</option>
            <option value="difficile">Difficile</option>
          </select>

          <select
            value={pubFilter}
            onChange={(e) => {
              setPubFilter(e.target.value as 'ALL' | 'published' | 'draft');
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-sky-600 focus:outline-none"
          >
            <option value="ALL">Tous statuts</option>
            <option value="published">Publiées uniquement</option>
            <option value="draft">Dépubliées uniquement</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            disabled={saving || filtered.length === 0}
            onClick={handleBulkPublishFiltered}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>Publier la sélection filtrée ({filtered.length})</span>
          </button>
          <button
            type="button"
            disabled={saving || filtered.length === 0}
            onClick={handleBulkUnpublishFiltered}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
          >
            <EyeOff className="h-3.5 w-3.5" />
            <span>Dépublier la sélection filtrée</span>
          </button>
          {unpublishedSet.size > 0 && (
            <button
              type="button"
              disabled={saving}
              onClick={handlePublishAll}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Tout publier (1 000)
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-3 py-2.5 font-semibold">ID</th>
                <th className="px-3 py-2.5 font-semibold">Catégorie</th>
                <th className="px-3 py-2.5 font-semibold">Question</th>
                <th className="px-3 py-2.5 font-semibold">Niveau</th>
                <th className="px-3 py-2.5 font-semibold">Statut</th>
                <th className="px-3 py-2.5 text-right font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pageItems.map((q) => {
                const isDraft = unpublishedSet.has(q.id);
                const cat = CG_CATEGORY_MAP[q.category];
                const isExpanded = expandedId === q.id;
                return (
                  <tr key={q.id} className="align-top hover:bg-slate-50/70">
                    <td className="px-3 py-2.5 font-mono text-slate-500 whitespace-nowrap">
                      {q.id}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <span className={`font-semibold ${cat.accentText}`}>
                        {cat.shortLabel}
                      </span>
                      <div className="text-[11px] text-slate-500">{q.subcategory}</div>
                    </td>
                    <td className="px-3 py-2.5 min-w-[260px] max-w-md">
                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : q.id)}
                        className="flex w-full items-start justify-between gap-2 text-left font-medium text-slate-900 hover:text-sky-800"
                      >
                        <span>{q.question}</span>
                        {isExpanded ? (
                          <ChevronUp className="h-4 w-4 shrink-0 text-slate-400" />
                        ) : (
                          <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
                        )}
                      </button>
                      {isExpanded && (
                        <div className="mt-2 space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-[11px]">
                          <ul className="space-y-1">
                            {(['a', 'b', 'c', 'd'] as CgOptionKey[]).map((k) => (
                              <li
                                key={k}
                                className={
                                  k === q.correctAnswer
                                    ? 'font-semibold text-emerald-800'
                                    : 'text-slate-600'
                                }
                              >
                                <span className="uppercase font-mono mr-1">{k}.</span>
                                {q.options[k]}
                                {k === q.correctAnswer ? ' (Bonne réponse)' : ''}
                              </li>
                            ))}
                          </ul>
                          <p className="pt-1 border-t border-slate-200 text-slate-700">
                            {q.explanation}
                          </p>
                          {q.source && (
                            <p className="text-slate-500">Source : {q.source}</p>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-slate-600">
                      {CG_DIFFICULTY_LABELS[q.difficulty]}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center rounded px-2 py-0.5 text-[11px] font-semibold ${
                          isDraft
                            ? 'bg-amber-50 text-amber-800 border border-amber-200'
                            : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        }`}
                      >
                        {isDraft ? 'Dépubliée' : 'Publiée'}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleToggleOne(q.id)}
                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:opacity-50 ${
                          isDraft
                            ? 'border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-50'
                            : 'border-slate-300 bg-white text-slate-700 hover:bg-amber-50 hover:text-amber-900 hover:border-amber-300'
                        }`}
                      >
                        {isDraft ? 'Publier' : 'Dépublier'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-2.5">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={currentPage <= 1}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span>Préc.</span>
            </button>
            <span className="font-mono text-xs text-slate-600 tabular-nums">
              Page {currentPage} / {totalPages}
            </span>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage >= totalPages}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              <span>Suiv.</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
