import type { CadreASubjectMeta, CadreASubjectSlug } from '../types/cadreA';

export const CADRE_A_SUBJECTS: CadreASubjectMeta[] = [
  {
    slug: 'finances-publiques',
    label: 'Finances publiques',
    shortLabel: 'Finances publiques',
    description:
      'LOLF, directives UEMOA (cadre harmonisé 2009), principes budgétaires, loi de finances, budget-programme, exécution et contrôle parlementaire.',
    targetCount: 180,
    targetShare: 'Objectif · 180 QCM',
    chapters: [
      'Cadre juridique & directives UEMOA',
      'Principes budgétaires',
      'Loi de finances (élaboration, vote & types)',
      'Budget-programme & performance',
      'Exécution budgétaire des dépenses et recettes',
      'Contrôles budgétaires et juridictionnels',
    ],
    accentText: 'text-sky-700',
    accentBar: 'bg-sky-700',
  },
  {
    slug: 'comptabilite-publique',
    label: 'Comptabilité publique',
    shortLabel: 'Comptabilité publique',
    description:
      'RGCP (Décret n° 2016-598), séparation ordonnateurs/comptables, PCE, nomenclature budgétaire, TOFE, trésorerie et responsabilité.',
    targetCount: 150,
    targetShare: 'Objectif · 150 QCM',
    chapters: [
      'Principes généraux de la comptabilité publique (RGCP)',
      'Ordonnateurs et comptables publics',
      'Comptabilité budgétaire & comptabilité générale (PCE)',
      'Gestion de trésorerie & Compte Unique du Trésor',
      'TOFE & statistiques de finances publiques',
      'Responsabilité personnelle et pécuniaire',
    ],
    accentText: 'text-teal-700',
    accentBar: 'bg-teal-700',
  },
  {
    slug: 'droit-budgetaire-fiscal',
    label: 'Droit budgétaire et fiscal',
    shortLabel: 'Droit budg. & fiscal',
    description:
      'Code général des impôts (Loi n° 058-2017/AN), TVA, IS, IUTS, IBICA, IBNC, procédures de contrôle, contentieux fiscal et innovations des lois de finances.',
    targetCount: 130,
    targetShare: 'Objectif · 130 QCM',
    chapters: [
      'Système fiscal burkinabè & CGI',
      'Impôt sur les sociétés (IS) & impôts directs',
      'IUTS, IBICA & IBNC',
      'TVA & impôts indirects',
      'Contrôle fiscal, reprise & contentieux',
      'Innovations des lois de finances 2025-2026',
    ],
    accentText: 'text-emerald-700',
    accentBar: 'bg-emerald-700',
  },
  {
    slug: 'economie-generale',
    label: 'Économie générale',
    shortLabel: 'Économie générale',
    description:
      'Agrégats macroéconomiques, politique budgétaire, politique monétaire BCEAO/UMOA, inflation, croissance, balance des paiements et dette.',
    targetCount: 100,
    targetShare: 'Objectif · 100 QCM',
    chapters: [
      'Comptabilité nationale & agrégats macroéconomiques',
      'Politique budgétaire & multiplicateurs',
      'Monnaie, inflation & BCEAO / UMOA',
      'Marchés, microéconomie & élasticités',
      'Commerce international, balance des paiements & dette',
    ],
    accentText: 'text-cyan-700',
    accentBar: 'bg-cyan-700',
  },
  {
    slug: 'droit-administratif',
    label: 'Droit administratif',
    shortLabel: 'Droit administratif',
    description:
      'Organisation administrative, actes administratifs unilatéraux, contrats administratifs, service public, statut général de la fonction publique (Loi n° 081-2015/CNT) et contentieux.',
    targetCount: 100,
    targetShare: 'Objectif · 100 QCM',
    chapters: [
      'Organisation administrative du Burkina Faso',
      'Actes administratifs unilatéraux & contrats',
      'Service public & police administrative',
      'Statut général de la fonction publique d’État',
      'Responsabilité & contentieux administratif',
    ],
    accentText: 'text-indigo-700',
    accentBar: 'bg-indigo-700',
  },
  {
    slug: 'gestion-financiere',
    label: 'Gestion financière',
    shortLabel: 'Gestion financière',
    description:
      'SYSCOHADA révisé (AUDCIF 2017), analyse du bilan et du compte de résultat, TFT, CAF, BFR, ratios financiers, seuil de rentabilité et choix d’investissement (VAN, TRI).',
    targetCount: 100,
    targetShare: 'Objectif · 100 QCM',
    chapters: [
      'SYSCOHADA révisé & états financiers (TFT, bilan, annexes)',
      'Équilibre financier (FR, BFR, TN)',
      'Soldes intermédiaires de gestion & CAF',
      'Ratios de rentabilité, solvabilité & liquidité',
      'Choix d’investissement & calculs financiers (VAN, TRI)',
    ],
    accentText: 'text-purple-700',
    accentBar: 'bg-purple-700',
  },
  {
    slug: 'marches-publics',
    label: 'Marchés publics',
    shortLabel: 'Marchés publics',
    description:
      'Loi n° 039-2016/AN, Décret n° 2017-0049 et décret modificatif n° 2023-0273 : principes, seuils, modes de passation, exécution, DGCMEF et ARCOP.',
    targetCount: 80,
    targetShare: 'Objectif · 80 QCM',
    chapters: [
      'Principes & cadre légal de la commande publique',
      'Procédures & seuils de passation (Décret 2023-0273)',
      'Exécution financière, garanties & réception',
      'Contrôle, régulation & recours (DGCMEF / ARCOP)',
    ],
    accentText: 'text-amber-700',
    accentBar: 'bg-amber-700',
  },
  {
    slug: 'institutions-bf-uemoa',
    label: 'Institutions du Burkina Faso et UEMOA',
    shortLabel: 'Institutions BF/UEMOA',
    description:
      'Cour des comptes (Loi organique n° 014-2000/AN), ASCE-LC (Loi organique n° 082-2015/CNT), organisation constitutionnelle, Traité UEMOA, BCEAO et BOAD.',
    targetCount: 80,
    targetShare: 'Objectif · 80 QCM',
    chapters: [
      'Institutions constitutionnelles & décentralisation',
      'Cour des comptes du Burkina Faso',
      'ASCE-LC & lutte contre la corruption',
      'Organes et traité de l’UEMOA',
      'BCEAO, BOAD & institutions financières régionales',
    ],
    accentText: 'text-violet-700',
    accentBar: 'bg-violet-700',
  },
  {
    slug: 'actualite-eco-financiere',
    label: 'Actualité économique et financière',
    shortLabel: 'Actualité éco. & fin.',
    description:
      'Lois de finances 2024–2026 du Burkina Faso, décisions de politique monétaire BCEAO, digitalisation (Faso Arzeka, DGI), gouvernance financière et contexte AES/UEMOA.',
    targetCount: 80,
    targetShare: 'Objectif · 80 QCM',
    chapters: [
      'Lois de finances 2024, 2025 & 2026 du Burkina Faso',
      'Politique monétaire BCEAO & conjoncture UEMOA',
      'Modernisation des régies (Faso Arzeka, DGI, DGTCP)',
      'Souveraineté budgétaire & contexte régional (AES / CEDEAO)',
    ],
    accentText: 'text-rose-700',
    accentBar: 'bg-rose-700',
  },
];

export const CADRE_A_SUBJECT_MAP: Record<CadreASubjectSlug, CadreASubjectMeta> =
  Object.fromEntries(
    CADRE_A_SUBJECTS.map((s) => [s.slug, s])
  ) as Record<CadreASubjectSlug, CadreASubjectMeta>;

export function isValidCadreASubjectSlug(value: string): value is CadreASubjectSlug {
  return value in CADRE_A_SUBJECT_MAP;
}

export function normalizeCadreASubject(raw: string): CadreASubjectSlug | null {
  const cleaned = (raw || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (isValidCadreASubjectSlug(cleaned)) return cleaned;

  const aliases: Array<[string[], CadreASubjectSlug]> = [
    [['finances publiques', 'finance publique', 'lolf', 'budget programme'], 'finances-publiques'],
    [['comptabilite publique', 'tresor', 'rgcp', 'tofe', 'pce'], 'comptabilite-publique'],
    [['droit budgetaire', 'droit fiscal', 'fiscalite', 'impots', 'cgi', 'tva', 'droit-fiscal-douanier'], 'droit-budgetaire-fiscal'],
    [['economie generale', 'economie', 'macroeconomie', 'microeconomie'], 'economie-generale'],
    [['droit administratif', 'fonction publique', 'contentieux administratif'], 'droit-administratif'],
    [['gestion financiere', 'syscohada', 'analyse financiere', 'van', 'tri', 'bfr', 'caf'], 'gestion-financiere'],
    [['marches publics', 'commande publique', 'marche public', 'arcop', 'dgcmef'], 'marches-publics'],
    [['institutions', 'uemoa', 'cour des comptes', 'asce', 'bceao', 'boad', 'droit-constitutionnel'], 'institutions-bf-uemoa'],
    [['actualite', 'faso arzeka', 'aes', 'loi de finances 2026', 'culture-pro-mef'], 'actualite-eco-financiere'],
  ];

  for (const [terms, slug] of aliases) {
    if (terms.some((t) => cleaned.includes(t))) return slug;
  }
  return null;
}

export const CADRE_A_JSON_TEMPLATE = {
  batchLabel: 'Lot 01 — Exemple de structure (100 QCM max par lot)',
  source: 'CONCOURS PROFESSIONNELS – CADRE A (MEF Burkina Faso)',
  questions: [
    {
      id: 'FP-001',
      subject: 'finances-publiques',
      chapter: 'Principes budgétaires',
      difficulty: 'moyen',
      question:
        'Quel principe budgétaire interdit l’affectation d’une recette particulière à une dépense particulière ?',
      options: {
        a: 'Le principe de l’annualité',
        b: 'Le principe de l’universalité',
        c: 'Le principe de la spécialité',
        d: 'Le principe de la sincérité',
      },
      correctAnswer: 'b',
      correction:
        'La bonne réponse est B : le principe de l’universalité budgétaire comprend la règle de non-contraction et la règle de non-affectation.',
      explanation:
        'Ce principe permet d’éviter les caisses parallèles et garantit l’unité de la masse budgétaire, sauf dérogations expresses prévues par la LOLF (budgets annexes, comptes spéciaux du Trésor, fonds de concours).',
      keywords: ['universalité', 'non-affectation', 'LOLF'],
      reference: 'Loi organique n° 073-2015/CNT du 6 novembre 2015 relative aux lois de finances',
      sourceUrl: 'https://legiburkina.gov.bf',
      sourceYear: '2015',
      provenance: 'pedagogique_ia',
      validated: true,
      status: 'published',
    },
  ],
};

export const CADRE_A_CSV_TEMPLATE = [
  'subject;chapter;difficulty;question;option_a;option_b;option_c;option_d;correct_answer;correction;explanation;keywords;reference;source_url;source_year;provenance;status',
  'finances-publiques;Principes budgétaires;facile;Quel principe impose l’inscription de toutes les recettes et dépenses dans un document unique ?;Annualité;Unité;Spécialité;Équilibre;b;Réponse B : principe de l’unité.;Le principe de l’unité exige que l’ensemble des ressources et charges de l’État figure dans une loi de finances unique.;unité,LOLF,budget;Loi organique n° 073-2015/CNT;https://legiburkina.gov.bf;2015;pedagogique_ia;published',
].join('\n');
