import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  FileUp,
  Layers,
  LogIn,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  CADRE_A_CSV_TEMPLATE,
  CADRE_A_JSON_TEMPLATE,
  CADRE_A_SUBJECTS,
  CADRE_A_SUBJECT_MAP,
} from '../data/cadreASubjects';
import { signInWithGoogle } from '../firebase';
import {
  createCadreAQuestion,
  deleteCadreABatchLot,
  deleteCadreAQuestion,
  ensureCadreAModuleInitialized,
  importCadreABatchLot,
  loadAdminCadreABank,
  syncModuleManifest,
  updateCadreAQuestion,
} from '../services/cadreAService';
import {
  CADRE_A_BUNDLED_LOTS,
  CADRE_A_BUNDLED_QUESTIONS,
} from '../data/cadreABank';
import {
  CADRE_A_BATCH_SIZE,
  CADRE_A_PROVENANCE_LABELS,
  CADRE_A_TARGET_QUESTIONS,
  type BatchParseResult,
  type CadreABatch,
  type CadreAModuleManifest,
  type CadreAOptionKey,
  type CadreAProvenance,
  type CadreAQuestion,
  type CadreAQuestionDraft,
  type CadreAQuestionStatus,
  type CadreASubjectSlug,
} from '../types/cadreA';
import { formatFrenchDate } from '../utils/bankStore';
import {
  normalizeQuestionKey,
  parseAndValidateCadreABatch,
  validateSingleDraft,
} from '../utils/cadreAImporter';

interface AdminCadreAPanelProps {
  isCloudAdmin: boolean;
  onBankChanged: () => void;
}

type AdminSubTab = 'questions' | 'import' | 'batches';

const EMPTY_DRAFT: CadreAQuestionDraft = {
  subject: 'finances-publiques',
  chapter: CADRE_A_SUBJECTS[0].chapters[0],
  question: '',
  options: { a: '', b: '', c: '', d: '' },
  correctAnswer: 'a',
  correction: '',
  explanation: '',
  keywords: [],
  difficulty: 'moyen',
  reference: '',
  sourceUrl: '',
  sourceYear: '',
  provenance: 'pedagogique_ia',
  validated: true,
  status: 'published',
};

function downloadTextFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function AdminCadreAPanel({
  isCloudAdmin,
  onBankChanged,
}: AdminCadreAPanelProps) {
  const [subTab, setSubTab] = useState<AdminSubTab>('questions');
  const [manifest, setManifest] = useState<CadreAModuleManifest | null>(null);
  const [questions, setQuestions] = useState<CadreAQuestion[]>([]);
  const [batches, setBatches] = useState<CadreABatch[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [subjectFilter, setSubjectFilter] = useState<'ALL' | CadreASubjectSlug>('ALL');
  const [difficultyFilter, setDifficultyFilter] = useState<
    'ALL' | 'facile' | 'moyen' | 'difficile'
  >('ALL');
  const [batchFilter, setBatchFilter] = useState<string>('ALL');

  // Single question form state
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<CadreAQuestion | null>(null);
  const [draft, setDraft] = useState<CadreAQuestionDraft>(EMPTY_DRAFT);
  const [keywordsText, setKeywordsText] = useState('');
  const [savingQuestion, setSavingQuestion] = useState(false);

  // Batch importer state (lots of 100)
  const [importText, setImportText] = useState('');
  const [batchLabel, setBatchLabel] = useState('');
  const [batchSource, setBatchSource] = useState(
    'CONCOURS PROFESSIONNELS – CADRE A (MEF Burkina Faso)'
  );
  const [importStatus, setImportStatus] = useState<CadreAQuestionStatus>('published');
  const [parseResult, setParseResult] = useState<BatchParseResult | null>(null);
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState<string | null>(null);
  const [copiedTemplate, setCopiedTemplate] = useState(false);

  const loadBank = useCallback(async () => {
    if (!isCloudAdmin) return;
    setLoading(true);
    setError(null);
    try {
      const data = await loadAdminCadreABank();
      setManifest(data.manifest);
      setQuestions(data.questions);
      setBatches(data.batches);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible de charger la banque Cadre A depuis Firestore.'
      );
    } finally {
      setLoading(false);
    }
  }, [isCloudAdmin]);

  useEffect(() => {
    if (isCloudAdmin) {
      void loadBank();
    }
  }, [isCloudAdmin, loadBank]);

  const filteredQuestions = useMemo(() => {
    const qLower = searchQuery.trim().toLowerCase();
    return questions.filter((item) => {
      if (subjectFilter !== 'ALL' && item.subject !== subjectFilter) return false;
      if (difficultyFilter !== 'ALL' && item.difficulty !== difficultyFilter) return false;
      if (batchFilter !== 'ALL' && item.batchId !== batchFilter) return false;
      if (!qLower) return true;
      return (
        item.id.toLowerCase().includes(qLower) ||
        item.question.toLowerCase().includes(qLower) ||
        item.chapter.toLowerCase().includes(qLower) ||
        (item.correction || '').toLowerCase().includes(qLower) ||
        item.explanation.toLowerCase().includes(qLower) ||
        item.keywords.join(' ').toLowerCase().includes(qLower)
      );
    });
  }, [questions, searchQuery, subjectFilter, difficultyFilter, batchFilter]);

  const openCreateForm = () => {
    setEditing(null);
    setDraft(EMPTY_DRAFT);
    setKeywordsText('');
    setFormOpen(true);
    setError(null);
    setNotice(null);
  };

  const openEditForm = (q: CadreAQuestion) => {
    setEditing(q);
    setDraft({
      id: q.id,
      subject: q.subject,
      chapter: q.chapter,
      question: q.question,
      options: { ...q.options },
      correctAnswer: q.correctAnswer,
      correction: q.correction || '',
      explanation: q.explanation,
      keywords: [...q.keywords],
      difficulty: q.difficulty,
      reference: q.reference || '',
      sourceUrl: q.sourceUrl || '',
      sourceYear: q.sourceYear || '',
      provenance: q.provenance || 'pedagogique_ia',
      validated: Boolean(q.validated),
      status: q.status,
    });
    setKeywordsText(q.keywords.join(', '));
    setFormOpen(true);
    setError(null);
    setNotice(null);
  };

  const handleSaveQuestion = async (e: FormEvent) => {
    e.preventDefault();
    const explanationTrim = draft.explanation.trim();
    const correctionTrim =
      (draft.correction || '').trim() ||
      `Réponse ${draft.correctAnswer.toUpperCase()} : ${explanationTrim.slice(0, 180)}`;
    const cleanDraft: CadreAQuestionDraft = {
      ...draft,
      chapter: draft.chapter.trim(),
      question: draft.question.trim(),
      options: {
        a: draft.options.a.trim(),
        b: draft.options.b.trim(),
        c: draft.options.c.trim(),
        d: draft.options.d.trim(),
      },
      correction: correctionTrim,
      explanation: explanationTrim,
      reference: (draft.reference || '').trim(),
      sourceUrl: (draft.sourceUrl || '').trim(),
      sourceYear: (draft.sourceYear || '').trim(),
      provenance: draft.provenance || 'pedagogique_ia',
      validated: Boolean(draft.validated),
      keywords: keywordsText
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean)
        .slice(0, 10),
    };

    const validationErr = validateSingleDraft(cleanDraft);
    if (validationErr) {
      setError(validationErr);
      return;
    }

    setSavingQuestion(true);
    setError(null);
    setNotice(null);

    try {
      await ensureCadreAModuleInitialized();
      let updatedList: CadreAQuestion[];
      if (editing) {
        const updated = await updateCadreAQuestion(editing, cleanDraft);
        updatedList = questions.map((item) =>
          item.id === editing.id ? updated : item
        );
        setNotice('Question mise à jour avec succès.');
      } else {
        const maxOrder = questions.reduce(
          (acc, q) => Math.max(acc, q.orderIndex),
          0
        );
        const created = await createCadreAQuestion(cleanDraft, maxOrder + 1);
        updatedList = [...questions, created];
        setNotice('Question ajoutée avec succès.');
      }

      const nextManifest = await syncModuleManifest(
        updatedList,
        batches.length,
        manifest?.version ?? 1
      );
      setQuestions(updatedList);
      setManifest(nextManifest);
      setFormOpen(false);
      onBankChanged();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Erreur lors de la sauvegarde.'
      );
    } finally {
      setSavingQuestion(false);
    }
  };

  const handleDeleteQuestion = async (q: CadreAQuestion) => {
    setError(null);
    setNotice(null);
    try {
      await deleteCadreAQuestion(q.id);
      const nextList = questions.filter((item) => item.id !== q.id);
      const nextManifest = await syncModuleManifest(
        nextList,
        batches.length,
        manifest?.version ?? 1
      );
      setQuestions(nextList);
      setManifest(nextManifest);
      setNotice('Question supprimée.');
      onBankChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la suppression.');
    }
  };

  const handleToggleValidated = async (q: CadreAQuestion) => {
    setError(null);
    setNotice(null);
    try {
      const nextValidated = !q.validated;
      const updated = await updateCadreAQuestion(q, {
        id: q.id,
        subject: q.subject,
        chapter: q.chapter,
        question: q.question,
        options: { ...q.options },
        correctAnswer: q.correctAnswer,
        correction: q.correction,
        explanation: q.explanation,
        keywords: [...q.keywords],
        difficulty: q.difficulty,
        reference: q.reference || '',
        sourceUrl: q.sourceUrl || '',
        sourceYear: q.sourceYear || '',
        provenance: q.provenance,
        validated: nextValidated,
        status: q.status,
      });
      setQuestions((prev) =>
        prev.map((item) => (item.id === q.id ? updated : item))
      );
      setNotice(
        nextValidated
          ? `Question ${q.id} marquée comme vérifiée.`
          : `Question ${q.id} marquée à revérifier.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la validation.');
    }
  };

  const handleExportBackupJson = () => {
    const sourceList = questions.length > 0 ? questions : CADRE_A_BUNDLED_QUESTIONS;
    const stamp = new Date().toISOString().slice(0, 10);
    downloadTextFile(
      `sauvegarde_cadre_a_${sourceList.length}_qcm_${stamp}.json`,
      JSON.stringify(
        {
          exportedAtIso: new Date().toISOString(),
          totalQuestions: sourceList.length,
          source: questions.length > 0 ? 'firestore' : 'bundled_seed',
          questions: sourceList,
        },
        null,
        2
      ),
      'application/json'
    );
    setNotice(`Sauvegarde JSON téléchargée (${sourceList.length} QCM).`);
  };

  const handleSyncBundledBankToFirestore = async () => {
    setImporting(true);
    setError(null);
    setNotice(null);

    try {
      await ensureCadreAModuleInitialized();
      const existingNorm = new Set(
        questions.map((q) => normalizeQuestionKey(q.question))
      );
      const existingIds = new Set(questions.map((q) => q.id));
      let runningQuestions = [...questions];
      let runningBatches = [...batches];
      let nextBatchNum =
        batches.reduce((acc, b) => Math.max(acc, b.batchNumber), 0) + 1;
      let nextOrder =
        questions.reduce((acc, q) => Math.max(acc, q.orderIndex), 0) + 1;
      let totalImported = 0;
      let lotsImported = 0;

      for (let i = 0; i < CADRE_A_BUNDLED_LOTS.length; i++) {
        const lot = CADRE_A_BUNDLED_LOTS[i];
        const freshDrafts: CadreAQuestionDraft[] = [];

        for (const q of lot) {
          const norm = normalizeQuestionKey(q.question);
          if (existingIds.has(q.id) || existingNorm.has(norm)) continue;
          existingIds.add(q.id);
          existingNorm.add(norm);
          freshDrafts.push({
            id: q.id,
            subject: q.subject,
            chapter: q.chapter,
            question: q.question,
            options: { ...q.options },
            correctAnswer: q.correctAnswer,
            correction: q.correction,
            explanation: q.explanation,
            keywords: [...q.keywords],
            difficulty: q.difficulty,
            reference: q.reference || '',
            sourceUrl: q.sourceUrl || '',
            sourceYear: q.sourceYear || '',
            provenance: q.provenance,
            validated: q.validated,
            status: 'published',
          });
        }

        if (freshDrafts.length === 0) {
          setImportProgress(
            `Lot ${i + 1} / ${CADRE_A_BUNDLED_LOTS.length} déjà présent — ignoré.`
          );
          continue;
        }

        setImportProgress(
          `Synchronisation Firestore : lot ${i + 1} / ${CADRE_A_BUNDLED_LOTS.length} (${freshDrafts.length} QCM)…`
        );

        const res = await importCadreABatchLot({
          drafts: freshDrafts,
          batchNumber: nextBatchNum,
          label: `Banque Cadre A — Lot ${String(i + 1).padStart(2, '0')} (${freshDrafts.length} QCM)`,
          source: 'Banque vérifiée Cadre A — ASF / MEF Burkina Faso',
          status: 'published',
          startOrderIndex: nextOrder,
          fixedBatchId: `lot_${String(i + 1).padStart(3, '0')}_seed`,
        });

        runningQuestions = [...runningQuestions, ...res.questions];
        runningBatches = [...runningBatches, res.batch];
        nextBatchNum++;
        nextOrder += freshDrafts.length;
        totalImported += freshDrafts.length;
        lotsImported++;
      }

      const nextManifest = await syncModuleManifest(
        runningQuestions,
        runningBatches.length,
        manifest?.version ?? 1
      );
      setQuestions(runningQuestions);
      setBatches(runningBatches);
      setManifest(nextManifest);
      setNotice(
        totalImported > 0
          ? `Synchronisation terminée : ${totalImported} QCM enregistrés en ${lotsImported} lot(s). Total Firestore vérifié : ${runningQuestions.length} QCM.`
          : `Les ${runningQuestions.length} QCM de la banque intégrée sont déjà tous présents dans Firestore.`
      );
      onBankChanged();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Erreur durant la synchronisation des 10 lots vers Firestore.'
      );
    } finally {
      setImporting(false);
      setImportProgress(null);
    }
  };

  const handleFileUpload = async (file: File | undefined) => {
    if (!file) return;
    try {
      const content = await file.text();
      setImportText(content);
      const result = parseAndValidateCadreABatch(content, {
        defaultStatus: importStatus,
        existingQuestionTexts: questions.map((q) => q.question),
      });
      setParseResult(result);
      setError(null);
      setNotice(null);
    } catch {
      setError('Impossible de lire le fichier sélectionné.');
    }
  };

  const handleValidatePreview = () => {
    setError(null);
    setNotice(null);
    const result = parseAndValidateCadreABatch(importText, {
      defaultStatus: importStatus,
      existingQuestionTexts: questions.map((q) => q.question),
    });
    setParseResult(result);
  };

  const handleExecuteBatchImport = async () => {
    if (!parseResult || parseResult.chunks.length === 0) return;
    setImporting(true);
    setError(null);
    setNotice(null);

    try {
      await ensureCadreAModuleInitialized();
      let runningQuestions = [...questions];
      let runningBatches = [...batches];
      let nextBatchNum =
        batches.reduce((acc, b) => Math.max(acc, b.batchNumber), 0) + 1;
      let nextOrder =
        questions.reduce((acc, q) => Math.max(acc, q.orderIndex), 0) + 1;
      let totalImported = 0;

      for (let i = 0; i < parseResult.chunks.length; i++) {
        const chunk = parseResult.chunks[i];
        const label =
          parseResult.chunks.length === 1 && batchLabel.trim()
            ? batchLabel.trim()
            : `${batchLabel.trim() || 'Lot Cadre A'} — Lot ${String(nextBatchNum).padStart(2, '0')}`;

        setImportProgress(
          `Import du lot ${i + 1} / ${parseResult.chunks.length} (${chunk.length} QCM)…`
        );

        const res = await importCadreABatchLot({
          drafts: chunk,
          batchNumber: nextBatchNum,
          label,
          source: batchSource.trim(),
          status: importStatus,
          startOrderIndex: nextOrder,
        });

        runningQuestions = [...runningQuestions, ...res.questions];
        runningBatches = [...runningBatches, res.batch];
        nextBatchNum++;
        nextOrder += chunk.length;
        totalImported += chunk.length;
      }

      const nextManifest = await syncModuleManifest(
        runningQuestions,
        runningBatches.length,
        manifest?.version ?? 1
      );

      setQuestions(runningQuestions);
      setBatches(runningBatches);
      setManifest(nextManifest);
      setImportText('');
      setBatchLabel('');
      setParseResult(null);
      setNotice(
        `${totalImported} question(s) importée(s) avec succès en ${parseResult.chunks.length} lot(s).`
      );
      onBankChanged();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Erreur durant l'importation du lot."
      );
    } finally {
      setImporting(false);
      setImportProgress(null);
    }
  };

  const handleDeleteBatch = async (batch: CadreABatch) => {
    setError(null);
    setNotice(null);
    const ids = questions.filter((q) => q.batchId === batch.id).map((q) => q.id);
    try {
      await deleteCadreABatchLot(batch.id, ids);
      const nextQuestions = questions.filter((q) => q.batchId !== batch.id);
      const nextBatches = batches.filter((b) => b.id !== batch.id);
      const nextManifest = await syncModuleManifest(
        nextQuestions,
        nextBatches.length,
        manifest?.version ?? 1
      );
      setQuestions(nextQuestions);
      setBatches(nextBatches);
      setManifest(nextManifest);
      setNotice(`Lot « ${batch.label} » (${ids.length} QCM) supprimé.`);
      onBankChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la suppression du lot.');
    }
  };

  if (!isCloudAdmin) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center space-y-4">
        <p className="text-sm font-semibold text-slate-900">
          Connexion Google Administrateur requise pour gérer la banque Cadre A
        </p>
        <p className="text-xs text-slate-600 max-w-md mx-auto">
          Les questions et lots de 100 QCM sont stockés de façon permanente et sécurisée
          dans Cloud Firestore. Connectez votre compte administrateur autorisé pour
          ajouter, modifier ou importer des lots.
        </p>
        <button
          type="button"
          onClick={() => void signInWithGoogle()}
          className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-800"
        >
          <LogIn className="h-4 w-4" />
          <span>Se connecter avec Google (Admin)</span>
        </button>
      </div>
    );
  }

  const publishedCount = questions.filter((q) => q.status === 'published').length;
  const draftCount = questions.length - publishedCount;

  return (
    <div className="space-y-5">
      {/* KPI Summary */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Questions Cadre A</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-slate-950 tabular-nums">
            {questions.length} / {CADRE_A_TARGET_QUESTIONS}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Objectif banque complète
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Lots importés</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-sky-800 tabular-nums">
            {batches.length} / 10
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Capacité {CADRE_A_BATCH_SIZE} QCM / lot
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Publiées</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
            {publishedCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">Visibles aux candidats</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Brouillons</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-amber-700 tabular-nums">
            {draftCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">Masqués côté candidat</p>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-700" />
          <span>{notice}</span>
        </div>
      )}

      {/* Sub-tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'questions', label: `Questions (${questions.length})` },
              { id: 'import', label: 'Importateur par lots (100)' },
              { id: 'batches', label: `Lots importés (${batches.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                subTab === t.id
                  ? 'bg-sky-700 text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportBackupJson}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Sauvegarde JSON</span>
          </button>
          <button
            type="button"
            onClick={() => void loadBank()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Actualiser</span>
          </button>
          {subTab === 'questions' && (
            <button
              type="button"
              onClick={openCreateForm}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-800"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Nouvelle question</span>
            </button>
          )}
        </div>
      </div>

      {/* SUBTAB 1: QUESTIONS CRUD */}
      {subTab === 'questions' && (
        <div className="space-y-4">
          {formOpen && (
            <form
              onSubmit={(e) => void handleSaveQuestion(e)}
              className="rounded-xl border border-sky-200 bg-white p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-semibold text-slate-950">
                  {editing ? `Modifier la question Q${editing.orderIndex}` : 'Ajouter un QCM Cadre A'}
                </h3>
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="text-xs font-medium text-slate-500 hover:text-slate-800"
                >
                  Fermer
                </button>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Matière
                  </label>
                  <select
                    value={draft.subject}
                    onChange={(e) => {
                      const nextSubj = e.target.value as CadreASubjectSlug;
                      setDraft((prev) => ({
                        ...prev,
                        subject: nextSubj,
                        chapter: CADRE_A_SUBJECT_MAP[nextSubj].chapters[0],
                      }));
                    }}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    {CADRE_A_SUBJECTS.map((s) => (
                      <option key={s.slug} value={s.slug}>
                        {s.shortLabel}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Chapitre
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={140}
                    list="cadrea-chapters-datalist"
                    value={draft.chapter}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, chapter: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  />
                  <datalist id="cadrea-chapters-datalist">
                    {CADRE_A_SUBJECT_MAP[draft.subject].chapters.map((ch) => (
                      <option key={ch} value={ch} />
                    ))}
                  </datalist>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Difficulté
                    </label>
                    <select
                      value={draft.difficulty}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          difficulty: e.target.value as CadreAQuestionDraft['difficulty'],
                        }))
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900"
                    >
                      <option value="facile">Facile</option>
                      <option value="moyen">Moyen</option>
                      <option value="difficile">Difficile</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Statut
                    </label>
                    <select
                      value={draft.status}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          status: e.target.value as CadreAQuestionStatus,
                        }))
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900"
                    >
                      <option value="published">Publiée</option>
                      <option value="draft">Brouillon</option>
                    </select>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Énoncé de la question
                </label>
                <textarea
                  required
                  rows={2}
                  maxLength={1200}
                  value={draft.question}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, question: e.target.value }))
                  }
                  placeholder="Rédigez la question..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {(['a', 'b', 'c', 'd'] as CadreAOptionKey[]).map((key) => (
                  <div key={key}>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-semibold text-slate-700">
                        Proposition {key.toUpperCase()}
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800 cursor-pointer">
                        <input
                          type="radio"
                          name="cadrea-correct-answer"
                          checked={draft.correctAnswer === key}
                          onChange={() =>
                            setDraft((prev) => ({ ...prev, correctAnswer: key }))
                          }
                        />
                        <span>Bonne réponse</span>
                      </label>
                    </div>
                    <input
                      type="text"
                      required
                      maxLength={400}
                      value={draft.options[key]}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          options: { ...prev.options, [key]: e.target.value },
                        }))
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                    />
                  </div>
                ))}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Correction détaillée (synthèse directe de la bonne réponse)
                </label>
                <textarea
                  required
                  rows={2}
                  maxLength={2000}
                  value={draft.correction}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, correction: e.target.value }))
                  }
                  placeholder="Ex. Réponse B : le principe d’universalité impose..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Explication pédagogique
                </label>
                <textarea
                  required
                  rows={2}
                  maxLength={2000}
                  value={draft.explanation}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, explanation: e.target.value }))
                  }
                  placeholder="Expliquez la règle, le mécanisme ou la méthode de calcul..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Mots-clés (séparés par des virgules, max 10)
                  </label>
                  <input
                    type="text"
                    value={keywordsText}
                    onChange={(e) => setKeywordsText(e.target.value)}
                    placeholder="LOLF, universalité, UEMOA"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Référence documentaire (optionnel)
                  </label>
                  <input
                    type="text"
                    maxLength={240}
                    value={draft.reference || ''}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, reference: e.target.value }))
                    }
                    placeholder="Ex. Loi organique n°073-2015/CNT"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    URL de la source (optionnel, https://...)
                  </label>
                  <input
                    type="url"
                    maxLength={300}
                    value={draft.sourceUrl || ''}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, sourceUrl: e.target.value }))
                    }
                    placeholder="https://legiburkina.gov.bf"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Année source
                  </label>
                  <input
                    type="text"
                    maxLength={10}
                    value={draft.sourceYear || ''}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, sourceYear: e.target.value }))
                    }
                    placeholder="2025"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Provenance
                  </label>
                  <select
                    value={draft.provenance}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        provenance: e.target.value as CadreAProvenance,
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900"
                  >
                    <option value="pedagogique_ia">Pédagogique IA</option>
                    <option value="inspiree_annale">Inspirée annale</option>
                    <option value="annale_authentique">Annale authentique</option>
                  </select>
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(draft.validated)}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, validated: e.target.checked }))
                  }
                  className="rounded border-slate-300 text-emerald-700"
                />
                <span>Question relue et validée pour les candidats</span>
              </label>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={savingQuestion}
                  className="rounded-lg bg-sky-700 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-800 disabled:opacity-60"
                >
                  {savingQuestion ? 'Enregistrement…' : editing ? 'Mettre à jour' : 'Ajouter la question'}
                </button>
              </div>
            </form>
          )}

          {/* Search & Filters */}
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 lg:flex-row lg:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Rechercher un énoncé, chapitre, mot-clé..."
                  className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900"
                />
              </div>
              <select
                value={subjectFilter}
                onChange={(e) =>
                  setSubjectFilter(e.target.value as 'ALL' | CadreASubjectSlug)
                }
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              >
                <option value="ALL">Toutes matières</option>
                {CADRE_A_SUBJECTS.map((s) => (
                  <option key={s.slug} value={s.slug}>
                    {s.shortLabel}
                  </option>
                ))}
              </select>
              <select
                value={difficultyFilter}
                onChange={(e) =>
                  setDifficultyFilter(
                    e.target.value as 'ALL' | 'facile' | 'moyen' | 'difficile'
                  )
                }
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              >
                <option value="ALL">Tous niveaux</option>
                <option value="facile">Facile</option>
                <option value="moyen">Moyen</option>
                <option value="difficile">Difficile</option>
              </select>
              <select
                value={batchFilter}
                onChange={(e) => setBatchFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              >
                <option value="ALL">Tous les lots</option>
                <option value="manual">Ajouts manuels</option>
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </select>
            </div>

            {filteredQuestions.length === 0 ? (
              <div className="px-6 py-10 text-center text-sm text-slate-500">
                {questions.length === 0
                  ? "Aucune question enregistrée dans Firestore pour l'instant. Ouvrez « Importateur par lots (100) » pour synchroniser les 10 lots intégrés (1 000 QCM)."
                  : 'Aucune question ne correspond à vos filtres.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <tr>
                      <th className="px-4 py-3">ID</th>
                      <th className="px-4 py-3">Matière / Niveau</th>
                      <th className="px-4 py-3">Question</th>
                      <th className="px-4 py-3">Rép.</th>
                      <th className="px-4 py-3">Validation</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredQuestions.slice(0, 100).map((q) => (
                      <tr key={q.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-3 font-mono text-xs text-slate-600 whitespace-nowrap tabular-nums">
                          {q.id.length <= 12 ? q.id : `Q${q.orderIndex}`}
                        </td>
                        <td className="px-4 py-3">
                          <div className="text-xs font-semibold text-slate-900">
                            {CADRE_A_SUBJECT_MAP[q.subject]?.shortLabel ?? q.subject}
                          </div>
                          <div className="text-xs text-slate-500 capitalize">
                            {q.difficulty} · {CADRE_A_PROVENANCE_LABELS[q.provenance]}
                          </div>
                        </td>
                        <td className="px-4 py-3 max-w-md">
                          <p className="text-xs text-slate-800 line-clamp-2">
                            {q.question}
                          </p>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs font-semibold uppercase text-emerald-700">
                          {q.correctAnswer}
                        </td>
                        <td className="px-4 py-3 text-xs whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => void handleToggleValidated(q)}
                            className={`font-semibold hover:underline ${
                              q.validated ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            {q.validated ? 'Validée' : 'À vérifier'}
                          </button>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditForm(q)}
                              title="Modifier"
                              className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteQuestion(q)}
                              title="Supprimer"
                              className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {filteredQuestions.length > 100 && (
                  <p className="border-t border-slate-100 bg-slate-50 px-5 py-2.5 text-xs text-slate-500">
                    Affichage des 100 premières questions sur {filteredQuestions.length}. Affinez la recherche ou filtrez par lot.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUBTAB 2: BATCH IMPORTER (100 PER LOT) */}
      {subTab === 'import' && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-5">
          {/* One-click sync of the verified 1,000-QCM bank (10 lots of 100) */}
          <div className="flex flex-col justify-between gap-4 rounded-xl border border-sky-200 bg-sky-50/70 p-4 sm:flex-row sm:items-center">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-slate-950">
                Banque intégrée prête : {CADRE_A_BUNDLED_QUESTIONS.length.toLocaleString('fr-FR')} QCM en {CADRE_A_BUNDLED_LOTS.length} lots de 100
              </p>
              <p className="text-xs text-slate-600 leading-relaxed">
                Enregistre automatiquement les 10 lots vérifiés dans Cloud Firestore en ignorant les doublons déjà présents, puis met à jour le manifeste.
              </p>
              {importing && importProgress && (
                <p className="text-xs font-semibold text-sky-800">{importProgress}</p>
              )}
            </div>
            <button
              type="button"
              disabled={importing}
              onClick={() => void handleSyncBundledBankToFirestore()}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-sky-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-sky-800 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <Upload className="h-4 w-4" />
              <span>
                {importing
                  ? 'Synchronisation…'
                  : 'Importer les 10 lots (1 000 QCM)'}
              </span>
            </button>
          </div>

          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <h3 className="font-display text-base font-semibold text-slate-950">
                Importateur évolutif par lots de {CADRE_A_BATCH_SIZE} QCM
              </h3>
              <p className="text-xs text-slate-600 max-w-2xl">
                Importez un fichier <strong>JSON</strong> ou <strong>CSV</strong> (séparateur point-virgule ou virgule).
                Si votre fichier contient plus de 100 questions, il est automatiquement découpé
                en lots atomiques de 100 avec vérification des 4 propositions, réponse unique et doublons.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  downloadTextFile(
                    'modele_lot_cadre_a.json',
                    JSON.stringify(CADRE_A_JSON_TEMPLATE, null, 2),
                    'application/json'
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Modèle JSON</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadTextFile(
                    'modele_lot_cadre_a.csv',
                    CADRE_A_CSV_TEMPLATE,
                    'text/csv;charset=utf-8'
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Modèle CSV</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard
                    .writeText(JSON.stringify(CADRE_A_JSON_TEMPLATE, null, 2))
                    .then(() => {
                      setCopiedTemplate(true);
                      window.setTimeout(() => setCopiedTemplate(false), 1800);
                    });
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                {copiedTemplate ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-700" />
                    <span>Copié</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copier schéma</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Libellé du lot
              </label>
              <input
                type="text"
                maxLength={100}
                value={batchLabel}
                onChange={(e) => setBatchLabel(e.target.value)}
                placeholder="Ex. Finances Publiques — Lot 01"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Source / Référence
              </label>
              <input
                type="text"
                maxLength={140}
                value={batchSource}
                onChange={(e) => setBatchSource(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Statut à l’import
              </label>
              <select
                value={importStatus}
                onChange={(e) =>
                  setImportStatus(e.target.value as CadreAQuestionStatus)
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              >
                <option value="published">Publier immédiatement</option>
                <option value="draft">Enregistrer en brouillon</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100">
              <FileUp className="h-4 w-4 text-sky-700" />
              <span>Charger un fichier JSON / CSV</span>
              <input
                type="file"
                accept=".json,.csv,.tsv,.txt"
                className="hidden"
                onChange={(e) => {
                  void handleFileUpload(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </label>
            <span className="text-xs text-slate-500">
              ou collez directement vos données ci-dessous :
            </span>
          </div>

          <textarea
            rows={7}
            value={importText}
            onChange={(e) => {
              setImportText(e.target.value);
              if (parseResult) setParseResult(null);
            }}
            placeholder='Collez votre tableau JSON [{ "subject": "finances-publiques", "chapter": "...", "question": "...", "options": { "a": "...", "b": "...", "c": "...", "d": "..." }, "correctAnswer": "b", "explanation": "..." }] ou votre CSV...'
            className="w-full rounded-lg border border-slate-300 bg-white p-3 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-700 focus:outline-none"
          />

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={!importText.trim() || importing}
              onClick={handleValidatePreview}
              className="inline-flex items-center gap-2 rounded-lg border border-sky-700 bg-sky-50 px-4 py-2 text-xs font-semibold text-sky-900 hover:bg-sky-100 disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>Analyser et valider le lot</span>
            </button>

            {parseResult && parseResult.chunks.length > 0 && (
              <button
                type="button"
                disabled={importing}
                onClick={() => void handleExecuteBatchImport()}
                className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-5 py-2 text-xs font-semibold text-white hover:bg-sky-800 disabled:opacity-60"
              >
                <Upload className="h-4 w-4" />
                <span>
                  {importing
                    ? importProgress || 'Import en cours…'
                    : `Importer ${parseResult.valid.length} QCM en ${parseResult.chunks.length} lot(s)`}
                </span>
              </button>
            )}
          </div>

          {parseResult && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3">
              <div className="flex flex-wrap items-center gap-4 text-xs font-medium">
                <span className="text-emerald-800 tabular-nums">
                  {parseResult.valid.length} valide(s) ({parseResult.chunks.length} lot(s) de max 100)
                </span>
                <span className="text-amber-800 tabular-nums">
                  {parseResult.duplicatesInFile + parseResult.duplicatesInBank} doublon(s) ignoré(s)
                </span>
                <span className="text-rose-800 tabular-nums">
                  {parseResult.issues.length} alerte(s)
                </span>
              </div>

              {parseResult.issues.length > 0 && (
                <ul className="max-h-40 overflow-y-auto divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white text-xs">
                  {parseResult.issues.slice(0, 50).map((issue, i) => (
                    <li key={i} className="px-3 py-2 text-slate-700">
                      <span className="font-mono font-semibold text-rose-700">
                        {issue.row > 0 ? `Ligne ${issue.row}` : 'Fichier'} ({issue.field}) :{' '}
                      </span>
                      {issue.message}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>
      )}

      {/* SUBTAB 3: IMPORTED BATCHES */}
      {subTab === 'batches' && (
        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          {batches.length === 0 ? (
            <div className="px-6 py-10 text-center space-y-2 text-sm text-slate-500">
              <Layers className="mx-auto h-8 w-8 text-slate-300" />
              <p>Aucun lot de 100 QCM importé pour le moment.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Lot</th>
                    <th className="px-4 py-3">Libellé</th>
                    <th className="px-4 py-3">Questions</th>
                    <th className="px-4 py-3">Statut</th>
                    <th className="px-4 py-3">Importé le</th>
                    <th className="px-5 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {batches.map((b) => (
                    <tr key={b.id} className="hover:bg-slate-50/60">
                      <td className="px-5 py-3 font-mono text-xs font-semibold text-slate-900 tabular-nums">
                        Lot {String(b.batchNumber).padStart(2, '0')}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-800">{b.label}</td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-700 tabular-nums">
                        {b.questionCount} QCM
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <span
                          className={
                            b.status === 'published'
                              ? 'font-semibold text-emerald-700'
                              : 'font-semibold text-amber-700'
                          }
                        >
                          {b.status === 'published' ? 'Publié' : 'Brouillon'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500 tabular-nums">
                        {formatFrenchDate(b.createdAtIso)}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => void handleDeleteBatch(b)}
                          className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-800 hover:bg-rose-100"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>Supprimer</span>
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
    </div>
  );
}
