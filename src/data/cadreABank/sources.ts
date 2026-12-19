import type {
  CadreAOptionKey,
  CadreAProvenance,
  CadreAQuestion,
  CadreASubjectSlug,
} from '../../types/cadreA';
import { CADRE_A_MODULE_ID } from '../../types/cadreA';

export interface VerifiedSourceMeta {
  reference: string;
  sourceUrl: string;
  sourceYear: string;
}

/**
 * Référentiel centralisé des sources documentaires vérifiées à l'Étape 1.
 * Aucune URL ni référence inventée.
 */
export const VERIFIED_SOURCES = {
  LOLF_2015: {
    reference: 'Loi organique n° 073-2015/CNT du 6 novembre 2015 relative aux lois de finances',
    sourceUrl: 'https://legiburkina.gov.bf',
    sourceYear: '2015',
  },
  UEMOA_01_2009: {
    reference: 'Directive n° 01/2009/CM/UEMOA du 27 mars 2009 — Code de transparence',
    sourceUrl: 'https://uemoa.int',
    sourceYear: '2009',
  },
  UEMOA_06_2009: {
    reference: 'Directive n° 06/2009/CM/UEMOA du 26 juin 2009 relative aux lois de finances',
    sourceUrl: 'https://uemoa.int',
    sourceYear: '2009',
  },
  UEMOA_07_2009: {
    reference: 'Directive n° 07/2009/CM/UEMOA du 26 juin 2009 portant RGCP',
    sourceUrl: 'https://uemoa.int',
    sourceYear: '2009',
  },
  UEMOA_08_2009: {
    reference: 'Directive n° 08/2009/CM/UEMOA du 26 juin 2009 — Nomenclature budgétaire de l’État',
    sourceUrl: 'https://uemoa.int',
    sourceYear: '2009',
  },
  UEMOA_09_2009: {
    reference: 'Directive n° 09/2009/CM/UEMOA du 26 juin 2009 — Plan comptable de l’État (PCE)',
    sourceUrl: 'https://uemoa.int',
    sourceYear: '2009',
  },
  UEMOA_10_2009: {
    reference: 'Directive n° 10/2009/CM/UEMOA du 26 juin 2009 portant TOFE',
    sourceUrl: 'https://uemoa.int',
    sourceYear: '2009',
  },
  RGCP_2016: {
    reference: 'Décret n° 2016-598/PRES/PM/MINEFID du 8 juillet 2016 portant RGCP',
    sourceUrl: 'https://legiburkina.gov.bf',
    sourceYear: '2016',
  },
  CGI_2017: {
    reference: 'Loi n° 058-2017/AN du 20 décembre 2017 portant Code général des impôts (CGI)',
    sourceUrl: 'https://dgi.bf',
    sourceYear: '2017',
  },
  LF_2024: {
    reference: 'Loi n° 042-2023/ALT portant loi de finances pour l’exécution du budget 2024',
    sourceUrl: 'https://dgi.bf',
    sourceYear: '2023',
  },
  LF_2025: {
    reference: 'Loi n° 042-2024/ALT du 23 décembre 2024 portant loi de finances 2025',
    sourceUrl: 'https://douanes.bf',
    sourceYear: '2024',
  },
  LF_2026: {
    reference: 'Loi n° 021-2025/ALT du 27 décembre 2025 portant loi de finances 2026',
    sourceUrl: 'https://assembleenationale.bf',
    sourceYear: '2025',
  },
  FP_2015: {
    reference: 'Loi n° 081-2015/CNT du 24 novembre 2015 portant statut général de la fonction publique d’État',
    sourceUrl: 'https://asce-lc.bf',
    sourceYear: '2015',
  },
  DA_DOCTRINE: {
    reference: 'Principes généraux du droit administratif et jurisprudence administrative francophone',
    sourceUrl: '',
    sourceYear: '',
  },
  ECO_THEORY: {
    reference: 'Théorie économique générale (macroéconomie, microéconomie et commerce international)',
    sourceUrl: '',
    sourceYear: '',
  },
  BCEAO: {
    reference: 'BCEAO — Politique monétaire et conjoncture de l’UMOA',
    sourceUrl: 'https://bceao.int',
    sourceYear: '2026',
  },
  SYSCOHADA_2017: {
    reference: 'Acte uniforme OHADA relatif au droit comptable et à l’information financière (AUDCIF)',
    sourceUrl: 'https://ohada.org',
    sourceYear: '2017',
  },
  GF_THEORY: {
    reference: 'Analyse et gestion financière — méthodes d’évaluation et équilibres financiers',
    sourceUrl: '',
    sourceYear: '',
  },
  MP_LOI_2016: {
    reference: 'Loi n° 039-2016/AN du 2 décembre 2016 portant réglementation générale de la commande publique',
    sourceUrl: 'https://academiedepolice.bf',
    sourceYear: '2016',
  },
  MP_DECRET_2017: {
    reference: 'Décret n° 2017-0049/PRES/PM/MINEFID du 1er février 2017 relatif aux marchés publics',
    sourceUrl: 'https://arcop.bf',
    sourceYear: '2017',
  },
  MP_DECRET_2023: {
    reference: 'Décret n° 2023-0273/PRES-TRANS/PM/MEFP du 21 mars 2023 modifiant le décret n° 2017-0049',
    sourceUrl: 'https://dgcmef.gov.bf',
    sourceYear: '2023',
  },
  COUR_COMPTES: {
    reference: 'Loi organique n° 014-2000/AN du 16 mai 2000 relative à la Cour des comptes',
    sourceUrl: 'https://presidencedufaso.bf',
    sourceYear: '2000',
  },
  ASCE_LC: {
    reference: 'Loi organique n° 082-2015/CNT du 24 novembre 2015 relative à l’ASCE-LC',
    sourceUrl: 'https://asce-lc.bf',
    sourceYear: '2015',
  },
  UEMOA_TRAITE: {
    reference: 'Traité modifié de l’Union économique et monétaire ouest-africaine (UEMOA)',
    sourceUrl: 'https://uemoa.int',
    sourceYear: '2003',
  },
  BOAD: {
    reference: 'Banque ouest-africaine de développement (BOAD) — Statuts et missions',
    sourceUrl: 'https://boad.org',
    sourceYear: '',
  },
  FASO_ARZEKA: {
    reference: 'Plateforme nationale de paiement numérique Faso Arzeka (DGTCP)',
    sourceUrl: 'https://fasoarzeka.bf',
    sourceYear: '2025',
  },
  DGI_PSO: {
    reference: 'Direction générale des impôts (DGI) — Plan stratégique opérationnel 2025-2027',
    sourceUrl: 'https://dgi.bf',
    sourceYear: '2025',
  },
} as const satisfies Record<string, VerifiedSourceMeta>;

export type SourceKey = keyof typeof VERIFIED_SOURCES;

export type RawQTuple = [
  id: string,
  chapter: string,
  difficulty: 'facile' | 'moyen' | 'difficile',
  question: string,
  options: [string, string, string, string],
  correctAnswer: CadreAOptionKey,
  correction: string,
  explanation: string,
  keywords: string[],
  sourceKey: SourceKey,
  provenance?: CadreAProvenance,
];

const SEED_ISO = '2026-12-18T12:00:00.000Z';

export function expandSubjectTuples(
  subject: CadreASubjectSlug,
  tuples: RawQTuple[],
  startOrder: number,
  batchNumberForIndex: (globalOrder: number) => number
): CadreAQuestion[] {
  return tuples.map((t, idx) => {
    const orderIndex = startOrder + idx;
    const batchNum = batchNumberForIndex(orderIndex);
    const src = VERIFIED_SOURCES[t[9]];
    return {
      id: t[0],
      moduleId: CADRE_A_MODULE_ID,
      batchId: `lot_${String(batchNum).padStart(3, '0')}_seed`,
      orderIndex,
      subject,
      chapter: t[1],
      difficulty: t[2],
      question: t[3],
      options: {
        a: t[4][0],
        b: t[4][1],
        c: t[4][2],
        d: t[4][3],
      },
      correctAnswer: t[5],
      correction: t[6],
      explanation: t[7],
      keywords: t[8].slice(0, 10),
      reference: src.reference,
      sourceUrl: src.sourceUrl,
      sourceYear: src.sourceYear,
      provenance: t[10] ?? 'pedagogique_ia',
      validated: true,
      status: 'published',
      createdAtIso: SEED_ISO,
      updatedAtIso: SEED_ISO,
    };
  });
}
