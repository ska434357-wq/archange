import type { SessionSubjectMeta } from '../components/SessionRunner';
import type { CgCategoryMeta, CgCategorySlug } from '../types/cultureGenerale';

export const CG_CATEGORIES: CgCategoryMeta[] = [
  {
    slug: 'litterature-africaine',
    order: 1,
    label: 'Littérature africaine',
    shortLabel: 'Littérature africaine',
    description:
      'Auteurs, œuvres majeures, personnages principaux, thèmes, dates de publication et prix littéraires.',
    accentText: 'text-indigo-700',
    accentBar: 'bg-indigo-600',
  },
  {
    slug: 'mythologie-grecque',
    order: 2,
    label: 'Mythologie grecque',
    shortLabel: 'Mythologie grecque',
    description:
      'Dieux, déesses, pouvoirs, attributs, héros, travaux d’Héraclès, épopées homériques et légendes.',
    accentText: 'text-amber-700',
    accentBar: 'bg-amber-600',
  },
  {
    slug: 'expressions-francaises',
    order: 3,
    label: 'Expressions françaises',
    shortLabel: 'Expressions françaises',
    description:
      'Expressions idiomatiques, références mythologiques, proverbes, citations célèbres, sens et origines.',
    accentText: 'text-rose-700',
    accentBar: 'bg-rose-600',
  },
  {
    slug: 'civilisations-africaines',
    order: 4,
    label: 'Civilisations et cultures africaines',
    shortLabel: 'Civilisations africaines',
    description:
      'Empires anciens, royaumes, arts, patrimoines UNESCO, langues, écritures et traditions d’Afrique.',
    accentText: 'text-orange-700',
    accentBar: 'bg-orange-600',
  },
  {
    slug: 'histoire-generale',
    order: 5,
    label: 'Histoire générale',
    shortLabel: 'Histoire générale',
    description:
      'Antiquité, Moyen Âge, révolutions, guerres mondiales, décolonisations et grandes dates mondiales.',
    accentText: 'text-stone-700',
    accentBar: 'bg-stone-600',
  },
  {
    slug: 'geographie-mondiale',
    order: 6,
    label: 'Géographie mondiale',
    shortLabel: 'Géographie mondiale',
    description:
      'Capitales, fleuves, montagnes, déserts, océans, détroits, reliefs et repères cartographiques.',
    accentText: 'text-emerald-700',
    accentBar: 'bg-emerald-600',
  },
  {
    slug: 'langue-francaise',
    order: 7,
    label: 'Langue française',
    shortLabel: 'Langue française',
    description:
      'Grammaire, orthographe, accords, conjugaison, vocabulaire, figures de style et syntaxe.',
    accentText: 'text-violet-700',
    accentBar: 'bg-violet-600',
  },
  {
    slug: 'sciences-technologies',
    order: 8,
    label: 'Sciences, inventions et technologies',
    shortLabel: 'Sciences & Tech',
    description:
      'Physique, chimie, biologie, astronomie, grandes inventions, médecine, énergie et numérique.',
    accentText: 'text-cyan-700',
    accentBar: 'bg-cyan-600',
  },
  {
    slug: 'burkina-histoire-institutions',
    order: 9,
    label: 'Histoire et institutions du Burkina Faso',
    shortLabel: 'Burkina Faso',
    description:
      'Royaumes, Haute-Volta, indépendance, républiques, Constitution, symboles, géographie et institutions.',
    accentText: 'text-green-700',
    accentBar: 'bg-green-600',
  },
  {
    slug: 'organisations-internationales',
    order: 10,
    label: 'Organisations internationales et africaines',
    shortLabel: 'Organisations int.',
    description:
      'ONU et agences, UA, CEDEAO, UEMOA, BCEAO, BAD, OIF, AES, sièges, sigles et traités fondateurs.',
    accentText: 'text-sky-700',
    accentBar: 'bg-sky-700',
  },
];

export const CG_CATEGORY_MAP: Record<CgCategorySlug, CgCategoryMeta> =
  Object.fromEntries(CG_CATEGORIES.map((c) => [c.slug, c])) as Record<
    CgCategorySlug,
    CgCategoryMeta
  >;

export const CG_SESSION_SUBJECT_MAP: Record<string, SessionSubjectMeta> =
  Object.fromEntries(
    CG_CATEGORIES.map((c) => [
      c.slug,
      {
        label: c.label,
        shortLabel: c.shortLabel,
        accentText: c.accentText,
        accentBar: c.accentBar,
      },
    ])
  );
