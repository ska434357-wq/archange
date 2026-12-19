import { normalizeCadreASubject } from '../data/cadreASubjects';
import {
  CADRE_A_BATCH_SIZE,
  type BatchParseResult,
  type BatchValidationIssue,
  type CadreAOptionKey,
  type CadreAProvenance,
  type CadreAQuestionDraft,
  type CadreAQuestionStatus,
} from '../types/cadreA';

const VALID_ANSWERS = new Set<CadreAOptionKey>(['a', 'b', 'c', 'd']);
const VALID_DIFFICULTIES = new Set<'facile' | 'moyen' | 'difficile'>([
  'facile',
  'moyen',
  'difficile',
]);
const VALID_PROVENANCES = new Set<CadreAProvenance>([
  'annale_authentique',
  'inspiree_annale',
  'pedagogique_ia',
]);

// Bounds kept verbatim synchronized with firebase-blueprint.json & firestore.rules
export const CADRE_A_LIMITS = {
  chapterMin: 1,
  chapterMax: 140,
  questionMin: 5,
  questionMax: 1200,
  optionMin: 1,
  optionMax: 400,
  correctionMin: 3,
  correctionMax: 2000,
  explanationMin: 3,
  explanationMax: 2000,
  referenceMax: 240,
  sourceUrlMax: 300,
  sourceYearMax: 10,
  keywordMaxItems: 10,
  keywordMaxLen: 60,
  batchMaxItems: CADRE_A_BATCH_SIZE,
} as const;

export function normalizeQuestionKey(text: string): string {
  return (text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function normalizeAnswer(raw: unknown): CadreAOptionKey | null {
  const s = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-d1-4]/g, '');
  if (s === '1') return 'a';
  if (s === '2') return 'b';
  if (s === '3') return 'c';
  if (s === '4') return 'd';
  if (VALID_ANSWERS.has(s as CadreAOptionKey)) return s as CadreAOptionKey;
  return null;
}

function normalizeDifficulty(raw: unknown): 'facile' | 'moyen' | 'difficile' {
  const s = String(raw ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (VALID_DIFFICULTIES.has(s as 'facile' | 'moyen' | 'difficile')) {
    return s as 'facile' | 'moyen' | 'difficile';
  }
  if (s === 'easy') return 'facile';
  if (s === 'hard') return 'difficile';
  return 'moyen';
}

function normalizeProvenance(raw: unknown): CadreAProvenance {
  const s = String(raw ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (VALID_PROVENANCES.has(s as CadreAProvenance)) {
    return s as CadreAProvenance;
  }
  if (s.includes('authentique')) return 'annale_authentique';
  if (s.includes('inspire')) return 'inspiree_annale';
  return 'pedagogique_ia';
}

function normalizeStatus(
  raw: unknown,
  fallback: CadreAQuestionStatus
): CadreAQuestionStatus {
  const s = String(raw ?? '').trim().toLowerCase();
  if (s === 'draft' || s === 'brouillon') return 'draft';
  if (s === 'published' || s === 'publie' || s === 'publiée' || s === 'publiee') {
    return 'published';
  }
  return fallback;
}

function normalizeKeywords(raw: unknown): string[] {
  const items: string[] = Array.isArray(raw)
    ? raw.map((x) => String(x ?? '').trim())
    : typeof raw === 'string'
      ? raw.split(/[,;|]/).map((x) => x.trim())
      : [];

  return Array.from(
    new Set(
      items
        .filter(Boolean)
        .map((k) => k.slice(0, CADRE_A_LIMITS.keywordMaxLen))
    )
  ).slice(0, CADRE_A_LIMITS.keywordMaxItems);
}

function sanitizeSourceUrl(raw: unknown): string {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  if (s.startsWith('https://') || s.startsWith('http://')) {
    return s.slice(0, CADRE_A_LIMITS.sourceUrlMax);
  }
  return '';
}

function splitDelimitedLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out.map((c) => c.trim());
}

function parseCsvToRecords(text: string): Record<string, unknown>[] {
  const lines = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];

  const headerLine = lines[0];
  const semiCount = (headerLine.match(/;/g) || []).length;
  const commaCount = (headerLine.match(/,/g) || []).length;
  const tabCount = (headerLine.match(/\t/g) || []).length;
  const delimiter =
    tabCount > semiCount && tabCount > commaCount
      ? '\t'
      : semiCount >= commaCount
        ? ';'
        : ',';

  const headers = splitDelimitedLine(headerLine, delimiter).map((h) =>
    h
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9_]/g, '_')
  );

  return lines.slice(1).map((line) => {
    const cols = splitDelimitedLine(line, delimiter);
    const obj: Record<string, unknown> = {};
    headers.forEach((h, idx) => {
      obj[h] = cols[idx] ?? '';
    });
    return obj;
  });
}

function extractRawRecords(rawText: string): {
  records: Record<string, unknown>[];
  parseError?: string;
} {
  const trimmed = rawText.replace(/^\uFEFF/, '').trim();
  if (!trimmed) {
    return { records: [], parseError: 'Le contenu à importer est vide.' };
  }

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (Array.isArray(parsed)) {
        return { records: parsed as Record<string, unknown>[] };
      }
      if (
        parsed &&
        typeof parsed === 'object' &&
        Array.isArray((parsed as { questions?: unknown[] }).questions)
      ) {
        return {
          records: (parsed as { questions: Record<string, unknown>[] }).questions,
        };
      }
      return {
        records: [],
        parseError:
          'Format JSON non reconnu. Utilisez un tableau [...] ou un objet { "questions": [...] }.',
      };
    } catch (err) {
      return {
        records: [],
        parseError: `JSON invalide : ${err instanceof Error ? err.message : 'erreur de syntaxe'}`,
      };
    }
  }

  const csvRecords = parseCsvToRecords(trimmed);
  if (csvRecords.length === 0) {
    return {
      records: [],
      parseError:
        'Format non reconnu. Importez un fichier JSON ou CSV contenant une ligne d’en-têtes et au moins une question.',
    };
  }
  return { records: csvRecords };
}

function pickField(record: Record<string, unknown>, keys: string[]): unknown {
  for (const key of keys) {
    if (key in record && record[key] !== undefined && record[key] !== null) {
      return record[key];
    }
  }
  return undefined;
}

export function validateSingleDraft(draft: CadreAQuestionDraft): string | null {
  if (!normalizeCadreASubject(draft.subject)) {
    return 'Matière invalide.';
  }
  if (
    !draft.chapter.trim() ||
    draft.chapter.trim().length > CADRE_A_LIMITS.chapterMax
  ) {
    return `Le chapitre doit contenir entre 1 et ${CADRE_A_LIMITS.chapterMax} caractères.`;
  }
  if (
    draft.question.trim().length < CADRE_A_LIMITS.questionMin ||
    draft.question.trim().length > CADRE_A_LIMITS.questionMax
  ) {
    return `L’énoncé doit contenir entre ${CADRE_A_LIMITS.questionMin} et ${CADRE_A_LIMITS.questionMax} caractères.`;
  }
  for (const k of ['a', 'b', 'c', 'd'] as const) {
    const val = (draft.options[k] || '').trim();
    if (
      val.length < CADRE_A_LIMITS.optionMin ||
      val.length > CADRE_A_LIMITS.optionMax
    ) {
      return `La proposition ${k.toUpperCase()} doit contenir entre 1 et ${CADRE_A_LIMITS.optionMax} caractères.`;
    }
  }
  if (!VALID_ANSWERS.has(draft.correctAnswer)) {
    return 'Une seule bonne réponse (A, B, C ou D) est requise.';
  }
  const corr = (draft.correction || draft.explanation || '').trim();
  if (
    corr.length < CADRE_A_LIMITS.correctionMin ||
    corr.length > CADRE_A_LIMITS.correctionMax
  ) {
    return `La correction détaillée doit contenir entre ${CADRE_A_LIMITS.correctionMin} et ${CADRE_A_LIMITS.correctionMax} caractères.`;
  }
  if (
    draft.explanation.trim().length < CADRE_A_LIMITS.explanationMin ||
    draft.explanation.trim().length > CADRE_A_LIMITS.explanationMax
  ) {
    return `L’explication pédagogique doit contenir entre ${CADRE_A_LIMITS.explanationMin} et ${CADRE_A_LIMITS.explanationMax} caractères.`;
  }
  if ((draft.reference || '').length > CADRE_A_LIMITS.referenceMax) {
    return `La référence ne doit pas dépasser ${CADRE_A_LIMITS.referenceMax} caractères.`;
  }
  if ((draft.sourceUrl || '').length > CADRE_A_LIMITS.sourceUrlMax) {
    return `L’URL de source ne doit pas dépasser ${CADRE_A_LIMITS.sourceUrlMax} caractères.`;
  }
  if ((draft.sourceYear || '').length > CADRE_A_LIMITS.sourceYearMax) {
    return `L’année de source ne doit pas dépasser ${CADRE_A_LIMITS.sourceYearMax} caractères.`;
  }
  if (!VALID_PROVENANCES.has(draft.provenance)) {
    return 'Provenance invalide.';
  }
  return null;
}

export function parseAndValidateCadreABatch(
  rawText: string,
  options: {
    defaultStatus?: CadreAQuestionStatus;
    existingQuestionTexts?: string[];
  } = {}
): BatchParseResult {
  const defaultStatus = options.defaultStatus ?? 'published';
  const existingKeys = new Set(
    (options.existingQuestionTexts ?? []).map((q) => normalizeQuestionKey(q))
  );
  const seenInFile = new Set<string>();

  const { records, parseError } = extractRawRecords(rawText);
  if (parseError) {
    return {
      valid: [],
      issues: [{ row: 0, field: 'fichier', message: parseError }],
      duplicatesInFile: 0,
      duplicatesInBank: 0,
      chunks: [],
    };
  }

  const valid: CadreAQuestionDraft[] = [];
  const issues: BatchValidationIssue[] = [];
  let duplicatesInFile = 0;
  let duplicatesInBank = 0;

  records.forEach((rec, index) => {
    const row = index + 1;
    const rawSubject = String(
      pickField(rec, ['subject', 'matiere', 'discipline']) ?? ''
    );
    const subject = normalizeCadreASubject(rawSubject);
    if (!subject) {
      issues.push({
        row,
        field: 'subject',
        message: `Matière inconnue ou absente (« ${rawSubject || 'vide'} »).`,
      });
      return;
    }

    const chapter = String(pickField(rec, ['chapter', 'chapitre', 'theme']) ?? '').trim();
    if (!chapter || chapter.length > CADRE_A_LIMITS.chapterMax) {
      issues.push({
        row,
        field: 'chapter',
        message: `Chapitre manquant ou > ${CADRE_A_LIMITS.chapterMax} caractères.`,
      });
      return;
    }

    const question = String(
      pickField(rec, ['question', 'enonce', 'intitule']) ?? ''
    ).trim();
    if (
      question.length < CADRE_A_LIMITS.questionMin ||
      question.length > CADRE_A_LIMITS.questionMax
    ) {
      issues.push({
        row,
        field: 'question',
        message: `Énoncé requis (${CADRE_A_LIMITS.questionMin} à ${CADRE_A_LIMITS.questionMax} car.).`,
      });
      return;
    }

    const nestedOpts =
      rec.options && typeof rec.options === 'object' && !Array.isArray(rec.options)
        ? (rec.options as Record<string, unknown>)
        : null;

    const optA = String(
      nestedOpts
        ? nestedOpts.a ?? nestedOpts.A ?? ''
        : pickField(rec, ['option_a', 'a', 'choix_a', 'prop_a']) ?? ''
    ).trim();
    const optB = String(
      nestedOpts
        ? nestedOpts.b ?? nestedOpts.B ?? ''
        : pickField(rec, ['option_b', 'b', 'choix_b', 'prop_b']) ?? ''
    ).trim();
    const optC = String(
      nestedOpts
        ? nestedOpts.c ?? nestedOpts.C ?? ''
        : pickField(rec, ['option_c', 'c', 'choix_c', 'prop_c']) ?? ''
    ).trim();
    const optD = String(
      nestedOpts
        ? nestedOpts.d ?? nestedOpts.D ?? ''
        : pickField(rec, ['option_d', 'd', 'choix_d', 'prop_d']) ?? ''
    ).trim();

    if (nestedOpts) {
      const extraKeys = Object.keys(nestedOpts).filter(
        (k) => !['a', 'b', 'c', 'd', 'A', 'B', 'C', 'D'].includes(k)
      );
      if (extraKeys.length > 0) {
        issues.push({
          row,
          field: 'options',
          message: `Strictement 4 propositions (a, b, c, d) autorisées. Clé(s) en trop : ${extraKeys.join(', ')}.`,
        });
        return;
      }
    }

    const optEntries: Array<[CadreAOptionKey, string]> = [
      ['a', optA],
      ['b', optB],
      ['c', optC],
      ['d', optD],
    ];
    for (const [key, val] of optEntries) {
      if (!val || val.length > CADRE_A_LIMITS.optionMax) {
        issues.push({
          row,
          field: `options.${key}`,
          message: `Proposition ${key.toUpperCase()} manquante ou > ${CADRE_A_LIMITS.optionMax} car.`,
        });
        return;
      }
    }

    const rawAnswer = pickField(rec, [
      'correctAnswer',
      'correct_answer',
      'bonne_reponse',
      'reponse',
      'answer',
    ]);
    if (Array.isArray(rawAnswer) && rawAnswer.length !== 1) {
      issues.push({
        row,
        field: 'correctAnswer',
        message: 'Une seule bonne réponse (a, b, c ou d) est autorisée.',
      });
      return;
    }
    const rawAnswerStr = String(
      Array.isArray(rawAnswer) ? rawAnswer[0] : rawAnswer ?? ''
    ).trim();
    if (/[,;\/|]/.test(rawAnswerStr) || rawAnswerStr.replace(/\s+/g, '').length > 1) {
      issues.push({
        row,
        field: 'correctAnswer',
        message: `Une seule bonne réponse attendue (reçu : « ${rawAnswerStr} »).`,
      });
      return;
    }
    const correctAnswer = normalizeAnswer(rawAnswerStr);
    if (!correctAnswer) {
      issues.push({
        row,
        field: 'correctAnswer',
        message: `Bonne réponse invalide (« ${rawAnswerStr || 'vide'} »). Attendu : a, b, c ou d.`,
      });
      return;
    }

    const rawExplanation = String(
      pickField(rec, ['explanation', 'explication', 'explication_pedagogique', 'commentaire']) ?? ''
    ).trim();
    const rawCorrection = String(
      pickField(rec, ['correction', 'correction_detaillee']) ?? ''
    ).trim();
    const explanation = (rawExplanation || rawCorrection).slice(
      0,
      CADRE_A_LIMITS.explanationMax
    );
    const correction = (rawCorrection || rawExplanation).slice(
      0,
      CADRE_A_LIMITS.correctionMax
    );

    if (explanation.length < CADRE_A_LIMITS.explanationMin) {
      issues.push({
        row,
        field: 'explanation',
        message: `Explication/correction requise (${CADRE_A_LIMITS.explanationMin} à ${CADRE_A_LIMITS.explanationMax} car.).`,
      });
      return;
    }

    const normKey = normalizeQuestionKey(question);
    if (seenInFile.has(normKey)) {
      duplicatesInFile++;
      issues.push({
        row,
        field: 'question',
        message: 'Question en doublon dans le fichier importé (ignorée).',
      });
      return;
    }
    if (existingKeys.has(normKey)) {
      duplicatesInBank++;
      issues.push({
        row,
        field: 'question',
        message: 'Question déjà présente dans la banque (ignorée).',
      });
      return;
    }
    seenInFile.add(normKey);

    const reference = String(
      pickField(rec, ['reference', 'source', 'texte_reference']) ?? ''
    )
      .trim()
      .slice(0, CADRE_A_LIMITS.referenceMax);
    const sourceUrl = sanitizeSourceUrl(
      pickField(rec, ['sourceUrl', 'source_url', 'url'])
    );
    const sourceYear = String(
      pickField(rec, ['sourceYear', 'source_year', 'annee']) ?? ''
    )
      .trim()
      .slice(0, CADRE_A_LIMITS.sourceYearMax);
    const provenance = normalizeProvenance(pickField(rec, ['provenance', 'origine']));
    const rawValidated = pickField(rec, ['validated', 'validee']);
    const validated =
      typeof rawValidated === 'boolean'
        ? rawValidated
        : String(rawValidated ?? 'true').toLowerCase() !== 'false';
    const rawId = pickField(rec, ['id']);
    const id =
      typeof rawId === 'string' && /^[a-zA-Z0-9_-]{2,80}$/.test(rawId.trim())
        ? rawId.trim()
        : undefined;

    valid.push({
      id,
      subject,
      chapter,
      question,
      options: { a: optA, b: optB, c: optC, d: optD },
      correctAnswer,
      correction,
      explanation,
      keywords: normalizeKeywords(pickField(rec, ['keywords', 'mots_cles', 'tags'])),
      difficulty: normalizeDifficulty(pickField(rec, ['difficulty', 'difficulte'])),
      reference,
      sourceUrl,
      sourceYear,
      provenance,
      validated,
      status: normalizeStatus(pickField(rec, ['status', 'statut']), defaultStatus),
    });
  });

  const chunks: CadreAQuestionDraft[][] = [];
  for (let i = 0; i < valid.length; i += CADRE_A_BATCH_SIZE) {
    chunks.push(valid.slice(i, i + CADRE_A_BATCH_SIZE));
  }

  return {
    valid,
    issues,
    duplicatesInFile,
    duplicatesInBank,
    chunks,
  };
}
