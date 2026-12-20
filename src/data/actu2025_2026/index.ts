import type { Question } from '../../types/bank';
import { AFRIQUE_OUEST_2025_2026 } from './afriqueOuest';
import { BURKINA_2025_2026 } from './burkina';
import { CULTURE_GENERALE_2025_2026 } from './cultureGenerale';
import { ECONOMIE_2025_2026 } from './economie';
import { LITTERATURE_2025_2026 } from './litterature';
import { MONDE_2025_2026 } from './monde';

export const ACTU_2025_2026_QUESTIONS: Question[] = [
  ...BURKINA_2025_2026,
  ...AFRIQUE_OUEST_2025_2026,
  ...ECONOMIE_2025_2026,
  ...LITTERATURE_2025_2026,
  ...MONDE_2025_2026,
  ...CULTURE_GENERALE_2025_2026,
];

export {
  BURKINA_2025_2026,
  AFRIQUE_OUEST_2025_2026,
  ECONOMIE_2025_2026,
  LITTERATURE_2025_2026,
  MONDE_2025_2026,
  CULTURE_GENERALE_2025_2026,
};
