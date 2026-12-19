import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  CADRE_A_BATCH_SIZE,
  CADRE_A_MODULE_ID,
  CADRE_A_TARGET_QUESTIONS,
  type CadreAAttempt,
  type CadreABatch,
  type CadreAModuleManifest,
  type CadreAOptionKey,
  type CadreAProgress,
  type CadreAProvenance,
  type CadreAQuestion,
  type CadreAQuestionDraft,
  type CadreAQuestionStatus,
} from '../types/cadreA';
import {
  CADRE_A_BUNDLED_BATCHES,
  CADRE_A_BUNDLED_MANIFEST,
  CADRE_A_BUNDLED_QUESTIONS,
} from '../data/cadreABank';
import { CADRE_A_LIMITS } from '../utils/cadreAImporter';

const QUESTIONS_CACHE_KEY = `concours_plus_${CADRE_A_MODULE_ID}_cache_v1`;

const DEFAULT_MANIFEST: CadreAModuleManifest = {
  id: CADRE_A_MODULE_ID,
  code: 'CP-CADRE-A-MEF',
  title: 'CONCOURS PROFESSIONNELS – CADRE A',
  specialty:
    'Administrateur des services financiers et inspecteur du Trésor',
  ministry: "Ministère de l'Économie et des Finances du Burkina Faso",
  targetQuestionCount: CADRE_A_TARGET_QUESTIONS,
  batchSize: CADRE_A_BATCH_SIZE,
  totalQuestions: 0,
  publishedQuestions: 0,
  totalBatches: 0,
  version: 1,
  subjectCounts: {},
  updatedAtIso: new Date().toISOString(),
};

interface CachedQuestionsPayload {
  version: number;
  savedAtIso: string;
  questions: CadreAQuestion[];
  batches: CadreABatch[];
}

function readCache(): CachedQuestionsPayload | null {
  try {
    const raw = localStorage.getItem(QUESTIONS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedQuestionsPayload;
    if (!Array.isArray(parsed.questions) || typeof parsed.version !== 'number') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeCache(payload: CachedQuestionsPayload): void {
  try {
    localStorage.setItem(QUESTIONS_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Cache is best-effort for offline PWA & quota protection
  }
}

export function clearCadreACache(): void {
  try {
    localStorage.removeItem(QUESTIONS_CACHE_KEY);
  } catch {
    // Ignore
  }
}

function clamp(str: string, max: number): string {
  return (str || '').trim().slice(0, max);
}

function sanitizeDocId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120) || 'doc_1';
}

function normalizeProvenance(raw: unknown): CadreAProvenance {
  if (raw === 'annale_authentique' || raw === 'inspiree_annale') return raw;
  return 'pedagogique_ia';
}

function mapQuestionDoc(id: string, data: Record<string, unknown>): CadreAQuestion {
  const opts = (data.options || {}) as Record<string, unknown>;
  const rawAnswer = String(data.correctAnswer || 'a');
  const correctAnswer: CadreAOptionKey =
    rawAnswer === 'b' || rawAnswer === 'c' || rawAnswer === 'd' ? rawAnswer : 'a';
  const explanation = String(data.explanation || '');
  const correction =
    typeof data.correction === 'string' && data.correction.trim().length >= 3
      ? data.correction.trim()
      : `Réponse ${correctAnswer.toUpperCase()} : ${explanation.slice(0, 180) || 'Voir explication.'}`;

  return {
    id,
    moduleId: String(data.moduleId || CADRE_A_MODULE_ID),
    batchId: String(data.batchId || 'manual'),
    orderIndex: Number(data.orderIndex || 1),
    subject: String(data.subject || 'finances-publiques') as CadreAQuestion['subject'],
    chapter: String(data.chapter || 'Général'),
    question: String(data.question || ''),
    options: {
      a: String(opts.a || ''),
      b: String(opts.b || ''),
      c: String(opts.c || ''),
      d: String(opts.d || ''),
    },
    correctAnswer,
    correction,
    explanation,
    keywords: Array.isArray(data.keywords)
      ? data.keywords.map((k) => String(k)).slice(0, 10)
      : [],
    difficulty:
      data.difficulty === 'facile' || data.difficulty === 'difficile'
        ? data.difficulty
        : 'moyen',
    reference: String(data.reference || ''),
    sourceUrl: String(data.sourceUrl || ''),
    sourceYear: String(data.sourceYear || ''),
    provenance: normalizeProvenance(data.provenance),
    validated: typeof data.validated === 'boolean' ? data.validated : true,
    status: data.status === 'draft' ? 'draft' : 'published',
    createdAtIso: String(data.createdAtIso || new Date().toISOString()),
    updatedAtIso: String(data.updatedAtIso || new Date().toISOString()),
  };
}

function mapBatchDoc(id: string, data: Record<string, unknown>): CadreABatch {
  return {
    id,
    moduleId: String(data.moduleId || CADRE_A_MODULE_ID),
    batchNumber: Number(data.batchNumber || 1),
    label: String(data.label || id),
    questionCount: Number(data.questionCount || 0),
    status: data.status === 'draft' ? 'draft' : 'published',
    subjects:
      data.subjects && typeof data.subjects === 'object'
        ? (data.subjects as Record<string, number>)
        : {},
    source: String(data.source || ''),
    importedBy: String(data.importedBy || 'admin'),
    createdAtIso: String(data.createdAtIso || new Date().toISOString()),
  };
}

function mapManifestDoc(data: Record<string, unknown>): CadreAModuleManifest {
  return {
    id: String(data.id || CADRE_A_MODULE_ID),
    code: String(data.code || DEFAULT_MANIFEST.code),
    title: String(data.title || DEFAULT_MANIFEST.title),
    specialty: String(data.specialty || DEFAULT_MANIFEST.specialty),
    ministry: String(data.ministry || DEFAULT_MANIFEST.ministry),
    targetQuestionCount: Number(data.targetQuestionCount || CADRE_A_TARGET_QUESTIONS),
    batchSize: Number(data.batchSize || CADRE_A_BATCH_SIZE),
    totalQuestions: Number(data.totalQuestions || 0),
    publishedQuestions: Number(data.publishedQuestions || 0),
    totalBatches: Number(data.totalBatches || 0),
    version: Number(data.version || 1),
    subjectCounts:
      data.subjectCounts && typeof data.subjectCounts === 'object'
        ? (data.subjectCounts as Record<string, number>)
        : {},
    updatedAtIso: String(data.updatedAtIso || new Date().toISOString()),
  };
}

export async function fetchCadreAManifest(): Promise<CadreAModuleManifest> {
  const path = `modules/${CADRE_A_MODULE_ID}`;
  try {
    const snap = await getDoc(doc(db, 'modules', CADRE_A_MODULE_ID));
    if (!snap.exists()) {
      return DEFAULT_MANIFEST;
    }
    return mapManifestDoc(snap.data() as Record<string, unknown>);
  } catch (error) {
    // Allow graceful offline fallback
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return DEFAULT_MANIFEST;
    }
    console.warn('Manifest fetch fallback:', path, error);
    return DEFAULT_MANIFEST;
  }
}

/**
 * Quota-friendly loader for published Cadre A questions.
 * Checks the module version (1 read); reuses localStorage cache when unchanged.
 */
export async function loadPublishedCadreABank(options: {
  forceRefresh?: boolean;
} = {}): Promise<{
  manifest: CadreAModuleManifest;
  questions: CadreAQuestion[];
  batches: CadreABatch[];
  fromCache: boolean;
  sourceMode: 'cloud' | 'bundled';
}> {
  const cached = readCache();

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    if (cached && cached.questions.length > 0) {
      return {
        manifest: {
          ...DEFAULT_MANIFEST,
          totalQuestions: cached.questions.length,
          publishedQuestions: cached.questions.length,
          totalBatches: cached.batches.length,
          version: cached.version,
          updatedAtIso: cached.savedAtIso,
        },
        questions: cached.questions,
        batches: cached.batches,
        fromCache: true,
        sourceMode: 'cloud',
      };
    }
    return {
      manifest: CADRE_A_BUNDLED_MANIFEST,
      questions: CADRE_A_BUNDLED_QUESTIONS,
      batches: CADRE_A_BUNDLED_BATCHES,
      fromCache: false,
      sourceMode: 'bundled',
    };
  }

  const manifest = await fetchCadreAManifest();
  if (
    !options.forceRefresh &&
    cached &&
    cached.version === manifest.version &&
    cached.questions.length > 0
  ) {
    return {
      manifest,
      questions: cached.questions,
      batches: cached.batches,
      fromCache: true,
      sourceMode: 'cloud',
    };
  }

  if (manifest.publishedQuestions === 0 && manifest.totalQuestions === 0) {
    // Firestore bank has not been synchronized yet: serve the verified bundled 1,000-QCM bank
    return {
      manifest: CADRE_A_BUNDLED_MANIFEST,
      questions: CADRE_A_BUNDLED_QUESTIONS,
      batches: CADRE_A_BUNDLED_BATCHES,
      fromCache: false,
      sourceMode: 'bundled',
    };
  }

  const questionsPath = `modules/${CADRE_A_MODULE_ID}/questions`;
  const batchesPath = `modules/${CADRE_A_MODULE_ID}/batches`;

  let questions: CadreAQuestion[] = [];
  let batches: CadreABatch[] = [];

  try {
    const q = query(
      collection(db, 'modules', CADRE_A_MODULE_ID, 'questions'),
      where('status', '==', 'published'),
      limit(1200)
    );
    const snap = await getDocs(q);
    questions = snap.docs
      .map((d) => mapQuestionDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => a.orderIndex - b.orderIndex);
  } catch (error) {
    if (cached && cached.questions.length > 0) {
      return {
        manifest,
        questions: cached.questions,
        batches: cached.batches,
        fromCache: true,
        sourceMode: 'cloud',
      };
    }
    console.warn('Cadre A cloud read fallback to bundled bank:', questionsPath, error);
    return {
      manifest: CADRE_A_BUNDLED_MANIFEST,
      questions: CADRE_A_BUNDLED_QUESTIONS,
      batches: CADRE_A_BUNDLED_BATCHES,
      fromCache: false,
      sourceMode: 'bundled',
    };
  }

  try {
    const bq = query(
      collection(db, 'modules', CADRE_A_MODULE_ID, 'batches'),
      where('status', '==', 'published'),
      limit(100)
    );
    const bSnap = await getDocs(bq);
    batches = bSnap.docs
      .map((d) => mapBatchDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => a.batchNumber - b.batchNumber);
  } catch (error) {
    console.warn('Batch list warning:', batchesPath, error);
  }

  if (questions.length === 0) {
    return {
      manifest: CADRE_A_BUNDLED_MANIFEST,
      questions: CADRE_A_BUNDLED_QUESTIONS,
      batches: CADRE_A_BUNDLED_BATCHES,
      fromCache: false,
      sourceMode: 'bundled',
    };
  }

  writeCache({
    version: manifest.version,
    savedAtIso: new Date().toISOString(),
    questions,
    batches,
  });

  return { manifest, questions, batches, fromCache: false, sourceMode: 'cloud' };
}

// --- Admin CRUD & Lot-of-100 Batch Importer ---

export async function loadAdminCadreABank(): Promise<{
  manifest: CadreAModuleManifest;
  questions: CadreAQuestion[];
  batches: CadreABatch[];
}> {
  const manifest = await fetchCadreAManifest();
  let questions: CadreAQuestion[] = [];
  let batches: CadreABatch[] = [];

  try {
    const snap = await getDocs(
      query(
        collection(db, 'modules', CADRE_A_MODULE_ID, 'questions'),
        orderBy('orderIndex', 'asc'),
        limit(1500)
      )
    );
    questions = snap.docs.map((d) =>
      mapQuestionDoc(d.id, d.data() as Record<string, unknown>)
    );
  } catch (error) {
    // Fallback without orderBy index requirement
    try {
      const snap = await getDocs(
        query(collection(db, 'modules', CADRE_A_MODULE_ID, 'questions'), limit(1500))
      );
      questions = snap.docs
        .map((d) => mapQuestionDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => a.orderIndex - b.orderIndex);
    } catch (innerErr) {
      handleFirestoreError(
        innerErr ?? error,
        OperationType.LIST,
        `modules/${CADRE_A_MODULE_ID}/questions`
      );
    }
  }

  try {
    const bSnap = await getDocs(
      query(collection(db, 'modules', CADRE_A_MODULE_ID, 'batches'), limit(150))
    );
    batches = bSnap.docs
      .map((d) => mapBatchDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => a.batchNumber - b.batchNumber);
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.LIST,
      `modules/${CADRE_A_MODULE_ID}/batches`
    );
  }

  return { manifest, questions, batches };
}

function buildSubjectCounts(questions: CadreAQuestion[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const q of questions) {
    counts[q.subject] = (counts[q.subject] ?? 0) + 1;
  }
  return counts;
}

export async function syncModuleManifest(
  currentQuestions: CadreAQuestion[],
  totalBatches: number,
  currentVersion: number
): Promise<CadreAModuleManifest> {
  const nowIso = new Date().toISOString();
  const totalQuestions = currentQuestions.length;
  const publishedQuestions = currentQuestions.filter(
    (q) => q.status === 'published'
  ).length;
  const subjectCounts = buildSubjectCounts(
    currentQuestions.filter((q) => q.status === 'published')
  );
  const nextVersion = Math.max(1, currentVersion + 1);

  const payload = {
    id: CADRE_A_MODULE_ID,
    code: DEFAULT_MANIFEST.code,
    title: DEFAULT_MANIFEST.title,
    specialty: DEFAULT_MANIFEST.specialty,
    ministry: DEFAULT_MANIFEST.ministry,
    targetQuestionCount: CADRE_A_TARGET_QUESTIONS,
    batchSize: CADRE_A_BATCH_SIZE,
    totalQuestions,
    publishedQuestions,
    totalBatches: Math.max(0, totalBatches),
    version: nextVersion,
    subjectCounts,
    updatedAtIso: nowIso,
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'modules', CADRE_A_MODULE_ID), payload);
    clearCadreACache();
    return {
      ...payload,
      updatedAtIso: nowIso,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `modules/${CADRE_A_MODULE_ID}`);
  }
}

export async function ensureCadreAModuleInitialized(): Promise<CadreAModuleManifest> {
  const existingSnap = await getDoc(doc(db, 'modules', CADRE_A_MODULE_ID));
  if (existingSnap.exists()) {
    return mapManifestDoc(existingSnap.data() as Record<string, unknown>);
  }
  const nowIso = new Date().toISOString();
  const payload = {
    ...DEFAULT_MANIFEST,
    version: 1,
    updatedAtIso: nowIso,
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'modules', CADRE_A_MODULE_ID), payload);
    return DEFAULT_MANIFEST;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `modules/${CADRE_A_MODULE_ID}`);
  }
}

function safeCorrection(draft: CadreAQuestionDraft): string {
  const c = clamp(draft.correction || '', CADRE_A_LIMITS.correctionMax);
  if (c.length >= CADRE_A_LIMITS.correctionMin) return c;
  const fallback = `Réponse ${draft.correctAnswer.toUpperCase()} : ${clamp(draft.explanation, 300)}`;
  return clamp(fallback, CADRE_A_LIMITS.correctionMax);
}

export async function createCadreAQuestion(
  draft: CadreAQuestionDraft,
  nextOrderIndex: number
): Promise<CadreAQuestion> {
  const nowIso = new Date().toISOString();
  const id = draft.id
    ? sanitizeDocId(draft.id)
    : `q_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const batchId = 'manual';
  const payload = {
    id,
    moduleId: CADRE_A_MODULE_ID,
    batchId,
    orderIndex: Math.max(1, Math.min(10000, Math.floor(nextOrderIndex))),
    subject: draft.subject,
    chapter: clamp(draft.chapter, CADRE_A_LIMITS.chapterMax),
    question: clamp(draft.question, CADRE_A_LIMITS.questionMax),
    options: {
      a: clamp(draft.options.a, CADRE_A_LIMITS.optionMax),
      b: clamp(draft.options.b, CADRE_A_LIMITS.optionMax),
      c: clamp(draft.options.c, CADRE_A_LIMITS.optionMax),
      d: clamp(draft.options.d, CADRE_A_LIMITS.optionMax),
    },
    correctAnswer: draft.correctAnswer,
    correction: safeCorrection(draft),
    explanation: clamp(draft.explanation, CADRE_A_LIMITS.explanationMax),
    keywords: draft.keywords.slice(0, CADRE_A_LIMITS.keywordMaxItems),
    difficulty: draft.difficulty,
    reference: clamp(draft.reference || '', CADRE_A_LIMITS.referenceMax),
    sourceUrl: clamp(draft.sourceUrl || '', CADRE_A_LIMITS.sourceUrlMax),
    sourceYear: clamp(draft.sourceYear || '', CADRE_A_LIMITS.sourceYearMax),
    provenance: normalizeProvenance(draft.provenance),
    validated: typeof draft.validated === 'boolean' ? draft.validated : true,
    status: draft.status,
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(
      doc(db, 'modules', CADRE_A_MODULE_ID, 'questions', id),
      payload
    );
    clearCadreACache();
    return {
      ...payload,
      updatedAtIso: nowIso,
    };
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `modules/${CADRE_A_MODULE_ID}/questions/${id}`
    );
  }
}

export async function updateCadreAQuestion(
  existing: CadreAQuestion,
  draft: CadreAQuestionDraft
): Promise<CadreAQuestion> {
  const nowIso = new Date().toISOString();
  const updates = {
    batchId: existing.batchId,
    orderIndex: existing.orderIndex,
    subject: draft.subject,
    chapter: clamp(draft.chapter, CADRE_A_LIMITS.chapterMax),
    question: clamp(draft.question, CADRE_A_LIMITS.questionMax),
    options: {
      a: clamp(draft.options.a, CADRE_A_LIMITS.optionMax),
      b: clamp(draft.options.b, CADRE_A_LIMITS.optionMax),
      c: clamp(draft.options.c, CADRE_A_LIMITS.optionMax),
      d: clamp(draft.options.d, CADRE_A_LIMITS.optionMax),
    },
    correctAnswer: draft.correctAnswer,
    correction: safeCorrection(draft),
    explanation: clamp(draft.explanation, CADRE_A_LIMITS.explanationMax),
    keywords: draft.keywords.slice(0, CADRE_A_LIMITS.keywordMaxItems),
    difficulty: draft.difficulty,
    reference: clamp(draft.reference || '', CADRE_A_LIMITS.referenceMax),
    sourceUrl: clamp(draft.sourceUrl || '', CADRE_A_LIMITS.sourceUrlMax),
    sourceYear: clamp(draft.sourceYear || '', CADRE_A_LIMITS.sourceYearMax),
    provenance: normalizeProvenance(draft.provenance),
    validated:
      typeof draft.validated === 'boolean' ? draft.validated : existing.validated,
    status: draft.status,
    updatedAtIso: nowIso,
    updatedAt: serverTimestamp(),
  };

  try {
    await updateDoc(
      doc(db, 'modules', CADRE_A_MODULE_ID, 'questions', existing.id),
      updates
    );
    clearCadreACache();
    return {
      ...existing,
      ...updates,
      updatedAtIso: nowIso,
    };
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `modules/${CADRE_A_MODULE_ID}/questions/${existing.id}`
    );
  }
}

export async function deleteCadreAQuestion(questionId: string): Promise<void> {
  try {
    await deleteDoc(
      doc(db, 'modules', CADRE_A_MODULE_ID, 'questions', questionId)
    );
    clearCadreACache();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `modules/${CADRE_A_MODULE_ID}/questions/${questionId}`
    );
  }
}

/**
 * Atomic batch import for a single lot of 1..100 QCM questions.
 */
export async function importCadreABatchLot(params: {
  drafts: CadreAQuestionDraft[];
  batchNumber: number;
  label: string;
  source: string;
  status: CadreAQuestionStatus;
  startOrderIndex: number;
  fixedBatchId?: string;
}): Promise<{ batch: CadreABatch; questions: CadreAQuestion[] }> {
  const { drafts, batchNumber, label, source, status, startOrderIndex, fixedBatchId } =
    params;
  if (drafts.length < 1 || drafts.length > CADRE_A_BATCH_SIZE) {
    throw new Error(
      `Un lot doit contenir entre 1 et ${CADRE_A_BATCH_SIZE} questions (reçu : ${drafts.length}).`
    );
  }

  const nowIso = new Date().toISOString();
  const batchId = fixedBatchId
    ? sanitizeDocId(fixedBatchId)
    : `lot_${String(batchNumber).padStart(3, '0')}_${Date.now().toString(36)}`;
  const subjects: Record<string, number> = {};
  const wb = writeBatch(db);
  const createdQuestions: CadreAQuestion[] = [];

  drafts.forEach((draft, idx) => {
    const orderIndex = startOrderIndex + idx;
    const qId = draft.id
      ? sanitizeDocId(draft.id)
      : `${batchId}_q${String(idx + 1).padStart(3, '0')}`;
    subjects[draft.subject] = (subjects[draft.subject] ?? 0) + 1;

    const qPayload = {
      id: qId,
      moduleId: CADRE_A_MODULE_ID,
      batchId,
      orderIndex,
      subject: draft.subject,
      chapter: clamp(draft.chapter, CADRE_A_LIMITS.chapterMax),
      question: clamp(draft.question, CADRE_A_LIMITS.questionMax),
      options: {
        a: clamp(draft.options.a, CADRE_A_LIMITS.optionMax),
        b: clamp(draft.options.b, CADRE_A_LIMITS.optionMax),
        c: clamp(draft.options.c, CADRE_A_LIMITS.optionMax),
        d: clamp(draft.options.d, CADRE_A_LIMITS.optionMax),
      },
      correctAnswer: draft.correctAnswer,
      correction: safeCorrection(draft),
      explanation: clamp(draft.explanation, CADRE_A_LIMITS.explanationMax),
      keywords: draft.keywords.slice(0, CADRE_A_LIMITS.keywordMaxItems),
      difficulty: draft.difficulty,
      reference: clamp(draft.reference || '', CADRE_A_LIMITS.referenceMax),
      sourceUrl: clamp(draft.sourceUrl || '', CADRE_A_LIMITS.sourceUrlMax),
      sourceYear: clamp(draft.sourceYear || '', CADRE_A_LIMITS.sourceYearMax),
      provenance: normalizeProvenance(draft.provenance),
      validated: typeof draft.validated === 'boolean' ? draft.validated : true,
      status,
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
      updatedAt: serverTimestamp(),
    };

    wb.set(doc(db, 'modules', CADRE_A_MODULE_ID, 'questions', qId), qPayload);
    createdQuestions.push({
      ...qPayload,
      updatedAtIso: nowIso,
    });
  });

  const importedBy = auth.currentUser?.uid || 'admin';
  const batchPayload = {
    id: batchId,
    moduleId: CADRE_A_MODULE_ID,
    batchNumber,
    label: clamp(label || `Lot ${String(batchNumber).padStart(2, '0')}`, 120),
    questionCount: drafts.length,
    status,
    subjects,
    source: clamp(source || 'CONCOURS PROFESSIONNELS – CADRE A (MEF)', 140),
    importedBy,
    createdAtIso: nowIso,
    createdAt: serverTimestamp(),
  };

  wb.set(doc(db, 'modules', CADRE_A_MODULE_ID, 'batches', batchId), batchPayload);

  try {
    await wb.commit();
    clearCadreACache();
    return {
      batch: { ...batchPayload, createdAtIso: nowIso },
      questions: createdQuestions,
    };
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `modules/${CADRE_A_MODULE_ID}/batches/${batchId}`
    );
  }
}

export async function deleteCadreABatchLot(
  batchId: string,
  questionIds: string[]
): Promise<void> {
  const wb = writeBatch(db);
  for (const qId of questionIds.slice(0, 450)) {
    wb.delete(doc(db, 'modules', CADRE_A_MODULE_ID, 'questions', qId));
  }
  wb.delete(doc(db, 'modules', CADRE_A_MODULE_ID, 'batches', batchId));

  try {
    await wb.commit();
    clearCadreACache();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `modules/${CADRE_A_MODULE_ID}/batches/${batchId}`
    );
  }
}

// --- Private Candidate Progress & Attempts Sync (Google-authenticated users) ---

export async function pushCadreAProgressToCloud(
  uid: string,
  progress: CadreAProgress
): Promise<void> {
  const safeBookmarks = progress.bookmarks
    .filter((id) => typeof id === 'string' && id.length > 0 && id.length <= 128)
    .slice(0, 300);

  const compactStats: Record<
    string,
    { attempts: number; correct: number; lastCorrect: boolean; lastAttemptIso: string }
  > = {};
  for (const [qId, st] of Object.entries(progress.questionStats).slice(0, 1900)) {
    compactStats[qId] = {
      attempts: Math.max(0, Math.min(999, Math.floor(st.attempts))),
      correct: Math.max(0, Math.min(999, Math.floor(st.correct))),
      lastCorrect: Boolean(st.lastCorrect),
      lastAttemptIso: String(st.lastAttemptIso || new Date().toISOString()).slice(0, 40),
    };
  }

  const path = `users/${uid}/cadre_a_progress/summary`;
  try {
    await setDoc(doc(db, 'users', uid, 'cadre_a_progress', 'summary'), {
      uid,
      bookmarks: safeBookmarks,
      stats: compactStats,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function pushCadreAAttemptToCloud(
  uid: string,
  attempt: CadreAAttempt
): Promise<void> {
  const attemptId = sanitizeDocId(attempt.id);
  const path = `users/${uid}/cadre_a_attempts/${attemptId}`;
  const totalQuestions = Math.max(1, Math.min(200, Math.floor(attempt.totalQuestions)));
  const correctCount = Math.max(
    0,
    Math.min(totalQuestions, Math.floor(attempt.correctCount))
  );
  const scoreOutOf20 = Number(
    Math.max(0, Math.min(20, attempt.scoreOutOf20)).toFixed(2)
  );
  const durationSeconds = Math.max(
    0,
    Math.min(14400, Math.floor(attempt.durationSeconds))
  );
  const qIds = attempt.questionIds.slice(0, 200);
  const cleanAnswers: Record<string, CadreAOptionKey[]> = {};
  for (const qId of qIds) {
    if (attempt.answers[qId]?.length) {
      cleanAnswers[qId] = [attempt.answers[qId][0]];
    }
  }

  try {
    await setDoc(doc(db, 'users', uid, 'cadre_a_attempts', attemptId), {
      uid,
      mode: attempt.mode,
      title: clamp(attempt.title || 'Session Cadre A', 140),
      totalQuestions,
      correctCount,
      scoreOutOf20,
      durationSeconds,
      questionIds: qIds,
      answers: cleanAnswers,
      dateIso: String(attempt.dateIso || new Date().toISOString()).slice(0, 40),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function pullAndMergeCadreAProgress(
  uid: string,
  localProgress: CadreAProgress
): Promise<CadreAProgress> {
  let cloudBookmarks: string[] = [];
  let cloudStats: CadreAProgress['questionStats'] = {};
  let cloudAttempts: CadreAAttempt[] = [];

  try {
    const snap = await getDoc(doc(db, 'users', uid, 'cadre_a_progress', 'summary'));
    if (snap.exists()) {
      const data = snap.data();
      if (Array.isArray(data.bookmarks)) {
        cloudBookmarks = data.bookmarks.filter((x): x is string => typeof x === 'string');
      }
      if (data.stats && typeof data.stats === 'object') {
        cloudStats = data.stats as CadreAProgress['questionStats'];
      }
    }
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.GET,
      `users/${uid}/cadre_a_progress/summary`
    );
  }

  try {
    const snap = await getDocs(
      query(collection(db, 'users', uid, 'cadre_a_attempts'), limit(50))
    );
    cloudAttempts = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        mode:
          data.mode === 'cadre_a_exam' ? 'cadre_a_exam' : 'cadre_a_training',
        title: String(data.title || 'Session Cadre A'),
        dateIso: String(data.dateIso || new Date().toISOString()),
        totalQuestions: Number(data.totalQuestions || 0),
        correctCount: Number(data.correctCount || 0),
        scoreOutOf20: Number(data.scoreOutOf20 || 0),
        durationSeconds: Number(data.durationSeconds || 0),
        questionIds: Array.isArray(data.questionIds) ? data.questionIds : [],
        answers: (data.answers || {}) as Record<string, CadreAOptionKey[]>,
      };
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.LIST,
      `users/${uid}/cadre_a_attempts`
    );
  }

  const mergedBookmarks = Array.from(
    new Set([...localProgress.bookmarks, ...cloudBookmarks])
  ).slice(0, 300);

  const mergedStats: CadreAProgress['questionStats'] = { ...cloudStats };
  for (const [qId, localSt] of Object.entries(localProgress.questionStats)) {
    const cSt = mergedStats[qId];
    if (!cSt || localSt.lastAttemptIso > cSt.lastAttemptIso) {
      mergedStats[qId] = {
        attempts: Math.max(localSt.attempts, cSt?.attempts ?? 0),
        correct: Math.max(localSt.correct, cSt?.correct ?? 0),
        lastCorrect: localSt.lastCorrect,
        lastAttemptIso: localSt.lastAttemptIso,
      };
    }
  }

  const attemptMap = new Map<string, CadreAAttempt>();
  for (const a of cloudAttempts) attemptMap.set(a.id, a);
  for (const a of localProgress.examHistory) attemptMap.set(sanitizeDocId(a.id), a);
  const mergedHistory = Array.from(attemptMap.values())
    .sort((a, b) => (b.dateIso > a.dateIso ? 1 : -1))
    .slice(0, 100);

  return {
    ...localProgress,
    bookmarks: mergedBookmarks,
    questionStats: mergedStats,
    examHistory: mergedHistory,
  };
}
