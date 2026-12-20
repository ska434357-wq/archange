import type { SubjectMeta, SubjectSlug } from '../types/bank';

export const SUBJECTS: SubjectMeta[] = [
  {
    slug: 'actualites-burkina',
    label: 'Burkina Faso & Actualités Nationales',
    shortLabel: 'Burkina & Actu',
    description:
      'Actualités nationales 2023–2026, réforme territoriale 2025, figures historiques (Thomas Sankara, Norbert Zongo), institutions, géographie et démographie.',
    pageRange: 'Pages 5 – 33',
    accentText: 'text-sky-700',
    accentBar: 'bg-sky-700',
  },
  {
    slug: 'afrique-monde',
    label: 'Afrique & Actualités Internationales',
    shortLabel: 'Afrique & Monde',
    description:
      'CEDEAO, AES, UEMOA, histoire des indépendances, figures panafricaines et actualités géopolitiques 2023–2026 (Afrique de l’Ouest et Monde).',
    pageRange: 'Pages 34 – 48',
    accentText: 'text-teal-700',
    accentBar: 'bg-teal-700',
  },
  {
    slug: 'histoire-geo',
    label: 'Histoire & Géographie',
    shortLabel: 'Histoire-Géo',
    description:
      'Grands conflits mondiaux, relations internationales, organisations mondiales et repères géographiques.',
    pageRange: 'Pages 49 – 56',
    accentText: 'text-indigo-700',
    accentBar: 'bg-indigo-700',
  },
  {
    slug: 'connaissances-generales',
    label: 'Connaissances Générales',
    shortLabel: 'Culture Générale',
    description:
      'Inventions et inventeurs célèbres, prix Nobel 2025–2026, espace, IA, records mondiaux, patrimoine UNESCO et synthèses d’actualité.',
    pageRange: 'Pages 57 – 68',
    accentText: 'text-slate-700',
    accentBar: 'bg-slate-700',
  },
  {
    slug: 'francais',
    label: 'Français & Littérature',
    shortLabel: 'Français',
    description:
      'Littérature burkinabè, africaine et française, prix littéraires 2025–2026, poésie, figures de style, grammaire, orthographe et conjugaison.',
    pageRange: 'Pages 69 – 117',
    accentText: 'text-blue-700',
    accentBar: 'bg-blue-700',
  },
  {
    slug: 'mathematiques',
    label: 'Mathématiques',
    shortLabel: 'Maths',
    description:
      'Calcul numérique, encadrements, algèbre, statistiques descriptives, dénombrement et probabilités.',
    pageRange: 'Pages 118 – 140',
    accentText: 'text-cyan-700',
    accentBar: 'bg-cyan-700',
  },
  {
    slug: 'physique-chimie',
    label: 'Physique-Chimie',
    shortLabel: 'Physique-Chimie',
    description:
      'Mécanique, électricité, loi d’Ohm, chimie organique, fonctions chimiques et réactions nucléaires.',
    pageRange: 'Pages 141 – 152',
    accentText: 'text-amber-700',
    accentBar: 'bg-amber-700',
  },
  {
    slug: 'svt',
    label: 'Sciences de la Vie et de la Terre',
    shortLabel: 'SVT',
    description:
      'Physiologie humaine, système nerveux et musculaire, organes des sens, immunologie et pathologies.',
    pageRange: 'Pages 153 – 167',
    accentText: 'text-emerald-700',
    accentBar: 'bg-emerald-700',
  },
  {
    slug: 'eco-droit-socio',
    label: 'Économie, Droit, Psycho & Socio',
    shortLabel: 'Éco-Droit-Socio',
    description:
      'Institutions judiciaires, droit civil et administratif, OHADA, concepts et actualités économiques 2025–2026, sociologie.',
    pageRange: 'Pages 168 – 174',
    accentText: 'text-violet-700',
    accentBar: 'bg-violet-700',
  },
  {
    slug: 'psychotechnique',
    label: 'Tests Psychotechniques',
    shortLabel: 'Psychotechnique',
    description:
      'Suites logiques alphanumériques, codages, analogies verbales, intrus et raisonnement déductif.',
    pageRange: 'Pages 175 – 179',
    accentText: 'text-rose-700',
    accentBar: 'bg-rose-700',
  },
];

export const SUBJECT_MAP: Record<SubjectSlug, SubjectMeta> = Object.fromEntries(
  SUBJECTS.map((s) => [s.slug, s])
) as Record<SubjectSlug, SubjectMeta>;
