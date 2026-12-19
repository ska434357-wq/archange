import { CADRE_A_SUBJECTS } from '../cadreASubjects';
import {
  CADRE_A_BATCH_SIZE,
  CADRE_A_MODULE_ID,
  CADRE_A_TARGET_QUESTIONS,
  type CadreABatch,
  type CadreAModuleManifest,
  type CadreAOptionKey,
  type CadreAProvenance,
  type CadreAQuestion,
  type CadreASubjectSlug,
} from '../../types/cadreA';
import { expandSubjectTuples, VERIFIED_SOURCES, type RawQTuple } from './sources';
import { FINANCES_PUBLIQUES_1 } from './01_finances_publiques_a';
import { FINANCES_PUBLIQUES_2 } from './01_finances_publiques_b';
import { COMPTABILITE_PUBLIQUE_1 } from './02_comptabilite_publique_a';
import { COMPTABILITE_PUBLIQUE_2 } from './02_comptabilite_publique_b';
import { DROIT_BUDGETAIRE_FISCAL_1 } from './03_droit_budgetaire_fiscal_a';
import { DROIT_BUDGETAIRE_FISCAL_2 } from './03_droit_budgetaire_fiscal_b';
import { ECONOMIE_GENERALE } from './04_economie_generale';
import { DROIT_ADMINISTRATIF } from './05_droit_administratif';
import { GESTION_FINANCIERE } from './06_gestion_financiere';
import { MARCHES_PUBLICS } from './07_marches_publics';
import { INSTITUTIONS_BF_UEMOA } from './08_institutions_bf_uemoa';
import { ACTUALITE_ECO_FINANCIERE } from './09_actualite_eco_financiere';

const SEED_ISO = '2026-12-18T12:00:00.000Z';

const OPTION_KEYS: CadreAOptionKey[] = ['a', 'b', 'c', 'd'];

/**
 * Permute de façon déterministe la position des 4 propositions afin d'équilibrer
 * la répartition A / B / C / D autour de ~25 % chacune, sans altérer le sens.
 * Met à jour uniquement le préfixe exact « Réponse X : » de la correction.
 */
function rebalanceTupleOption(tuple: RawQTuple, index: number): RawQTuple {
  const targetKey = OPTION_KEYS[index % 4];
  const currentKey = tuple[5];
  if (currentKey === targetKey) return tuple;

  // Sécurité : si la correction ou l'explication cite explicitement une lettre
  // autre que le préfixe initial « Réponse X : », on évite de permuter.
  const restCorrection = tuple[6].replace(/^Réponse\s+[ABCD]\s*:\s*/i, '');
  const letterRefPattern = /\b(réponse|proposition|option)\s+[ABCD]\b/i;
  if (letterRefPattern.test(restCorrection) || letterRefPattern.test(tuple[7])) {
    return tuple;
  }

  const curIdx = OPTION_KEYS.indexOf(currentKey);
  const tgtIdx = OPTION_KEYS.indexOf(targetKey);
  const newOptions: [string, string, string, string] = [...tuple[4]];
  const tmp = newOptions[curIdx];
  newOptions[curIdx] = newOptions[tgtIdx];
  newOptions[tgtIdx] = tmp;

  const newCorrection = tuple[6].replace(
    /^Réponse\s+[ABCD]\s*:/i,
    `Réponse ${targetKey.toUpperCase()} :`
  );

  return [
    tuple[0],
    tuple[1],
    tuple[2],
    tuple[3],
    newOptions,
    targetKey,
    newCorrection,
    tuple[7],
    tuple[8],
    tuple[9],
    tuple[10],
  ];
}

const RAW_GROUPS: Array<[CadreASubjectSlug, RawQTuple[]]> = [
  ['finances-publiques', [...FINANCES_PUBLIQUES_1, ...FINANCES_PUBLIQUES_2]],
  ['comptabilite-publique', [...COMPTABILITE_PUBLIQUE_1, ...COMPTABILITE_PUBLIQUE_2]],
  ['droit-budgetaire-fiscal', [...DROIT_BUDGETAIRE_FISCAL_1, ...DROIT_BUDGETAIRE_FISCAL_2]],
  ['economie-generale', ECONOMIE_GENERALE],
  ['droit-administratif', DROIT_ADMINISTRATIF],
  ['gestion-financiere', GESTION_FINANCIERE],
  ['marches-publics', MARCHES_PUBLICS],
  ['institutions-bf-uemoa', INSTITUTIONS_BF_UEMOA],
  ['actualite-eco-financiere', ACTUALITE_ECO_FINANCIERE],
];

function buildBundledBank(): CadreAQuestion[] {
  const all: CadreAQuestion[] = [];
  let cursor = 1;
  for (const [slug, tuples] of RAW_GROUPS) {
    const balanced = tuples.map((t, localIdx) =>
      rebalanceTupleOption(t, cursor + localIdx - 1)
    );
    const expanded = expandSubjectTuples(
      slug,
      balanced,
      cursor,
      (orderIndex) => Math.floor((orderIndex - 1) / CADRE_A_BATCH_SIZE) + 1
    );
    all.push(...expanded);
    cursor += expanded.length;
  }
  return all;
}

export const CADRE_A_BUNDLED_QUESTIONS: CadreAQuestion[] = buildBundledBank();

export const CADRE_A_BUNDLED_LOTS: CadreAQuestion[][] = (() => {
  const lots: CadreAQuestion[][] = [];
  for (let i = 0; i < CADRE_A_BUNDLED_QUESTIONS.length; i += CADRE_A_BATCH_SIZE) {
    lots.push(CADRE_A_BUNDLED_QUESTIONS.slice(i, i + CADRE_A_BATCH_SIZE));
  }
  return lots;
})();

export const CADRE_A_BUNDLED_BATCHES: CadreABatch[] = CADRE_A_BUNDLED_LOTS.map(
  (lot, idx) => {
    const subjects: Record<string, number> = {};
    for (const q of lot) {
      subjects[q.subject] = (subjects[q.subject] ?? 0) + 1;
    }
    const batchNumber = idx + 1;
    return {
      id: `lot_${String(batchNumber).padStart(3, '0')}_seed`,
      moduleId: CADRE_A_MODULE_ID,
      batchNumber,
      label: `Lot ${String(batchNumber).padStart(2, '0')} — Q${lot[0]?.orderIndex ?? 1} à Q${lot[lot.length - 1]?.orderIndex ?? lot.length}`,
      questionCount: lot.length,
      status: 'published',
      subjects,
      source: 'Banque vérifiée Cadre A — Administrateur des services financiers (MEF Burkina Faso)',
      importedBy: 'system_seed',
      createdAtIso: SEED_ISO,
    };
  }
);

export const CADRE_A_BUNDLED_MANIFEST: CadreAModuleManifest = (() => {
  const subjectCounts: Record<string, number> = {};
  for (const q of CADRE_A_BUNDLED_QUESTIONS) {
    subjectCounts[q.subject] = (subjectCounts[q.subject] ?? 0) + 1;
  }
  return {
    id: CADRE_A_MODULE_ID,
    code: 'CP-CADRE-A-MEF',
    title: 'CONCOURS PROFESSIONNELS – CADRE A',
    specialty: 'Administrateur des services financiers et inspecteur du Trésor',
    ministry: "Ministère de l'Économie et des Finances du Burkina Faso",
    targetQuestionCount: CADRE_A_TARGET_QUESTIONS,
    batchSize: CADRE_A_BATCH_SIZE,
    totalQuestions: CADRE_A_BUNDLED_QUESTIONS.length,
    publishedQuestions: CADRE_A_BUNDLED_QUESTIONS.length,
    totalBatches: CADRE_A_BUNDLED_BATCHES.length,
    version: 1,
    subjectCounts,
    updatedAtIso: SEED_ISO,
  };
})();

export const CADRE_A_BANK_STATS = (() => {
  const bySubject: Record<string, number> = {};
  const byDifficulty: Record<'facile' | 'moyen' | 'difficile', number> = {
    facile: 0,
    moyen: 0,
    difficile: 0,
  };
  const byProvenance: Record<CadreAProvenance, number> = {
    annale_authentique: 0,
    inspiree_annale: 0,
    pedagogique_ia: 0,
  };
  const byAnswer: Record<CadreAOptionKey, number> = {
    a: 0,
    b: 0,
    c: 0,
    d: 0,
  };

  for (const q of CADRE_A_BUNDLED_QUESTIONS) {
    bySubject[q.subject] = (bySubject[q.subject] ?? 0) + 1;
    byDifficulty[q.difficulty]++;
    byProvenance[q.provenance]++;
    byAnswer[q.correctAnswer]++;
  }

  return {
    total: CADRE_A_BUNDLED_QUESTIONS.length,
    lotsCount: CADRE_A_BUNDLED_LOTS.length,
    subjectsCount: CADRE_A_SUBJECTS.length,
    sourcesCount: Object.keys(VERIFIED_SOURCES).length,
    bySubject,
    byDifficulty,
    byProvenance,
    byAnswer,
  };
})();

export { VERIFIED_SOURCES };
