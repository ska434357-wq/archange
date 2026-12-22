import type { CgCategorySlug, CgQuestion } from '../../types/cultureGenerale';
import { LITTERATURE_AFRICAINE_QCM } from './litteratureAfricaine';
import { MYTHOLOGIE_GRECQUE_QCM } from './mythologieGrecque';
import { EXPRESSIONS_FRANCAISES_QCM } from './expressionsFrancaises';
import { CIVILISATIONS_AFRICAINES_QCM } from './civilisationsAfricaines';
import { HISTOIRE_GENERALE_QCM } from './histoireGenerale';
import { GEOGRAPHIE_MONDIALE_QCM } from './geographieMondiale';
import { LANGUE_FRANCAISE_QCM } from './langueFrancaise';
import { SCIENCES_TECHNOLOGIES_QCM } from './sciencesTechnologies';
import { BURKINA_HISTOIRE_INSTITUTIONS_QCM } from './burkinaHistoireInstitutions';
import { ORGANISATIONS_INTERNATIONALES_QCM } from './organisationsInternationales';

export const ALL_CG_QUESTIONS: CgQuestion[] = [
  ...LITTERATURE_AFRICAINE_QCM,
  ...MYTHOLOGIE_GRECQUE_QCM,
  ...EXPRESSIONS_FRANCAISES_QCM,
  ...CIVILISATIONS_AFRICAINES_QCM,
  ...HISTOIRE_GENERALE_QCM,
  ...GEOGRAPHIE_MONDIALE_QCM,
  ...LANGUE_FRANCAISE_QCM,
  ...SCIENCES_TECHNOLOGIES_QCM,
  ...BURKINA_HISTOIRE_INSTITUTIONS_QCM,
  ...ORGANISATIONS_INTERNATIONALES_QCM,
];

export const CG_QUESTION_BY_ID: Record<string, CgQuestion> = ALL_CG_QUESTIONS.reduce(
  (acc, q) => {
    acc[q.id] = q;
    return acc;
  },
  {} as Record<string, CgQuestion>
);

export const CG_QUESTIONS_BY_CATEGORY: Record<CgCategorySlug, CgQuestion[]> = {
  'litterature-africaine': LITTERATURE_AFRICAINE_QCM,
  'mythologie-grecque': MYTHOLOGIE_GRECQUE_QCM,
  'expressions-francaises': EXPRESSIONS_FRANCAISES_QCM,
  'civilisations-africaines': CIVILISATIONS_AFRICAINES_QCM,
  'histoire-generale': HISTOIRE_GENERALE_QCM,
  'geographie-mondiale': GEOGRAPHIE_MONDIALE_QCM,
  'langue-francaise': LANGUE_FRANCAISE_QCM,
  'sciences-technologies': SCIENCES_TECHNOLOGIES_QCM,
  'burkina-histoire-institutions': BURKINA_HISTOIRE_INSTITUTIONS_QCM,
  'organisations-internationales': ORGANISATIONS_INTERNATIONALES_QCM,
};

export function getCgQuestionsByCategory(category: CgCategorySlug): CgQuestion[] {
  return CG_QUESTIONS_BY_CATEGORY[category] || [];
}
