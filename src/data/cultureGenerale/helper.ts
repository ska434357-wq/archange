import type {
  CgCategorySlug,
  CgDifficulty,
  CgOptionKey,
  CgQuestion,
} from '../../types/cultureGenerale';

export type CgQuestionTuple = [
  subcategory: string,
  question: string,
  a: string,
  b: string,
  c: string,
  d: string,
  correct: CgOptionKey,
  explanation: string,
  difficulty: CgDifficulty,
  source: string,
];

const OPTION_KEYS: CgOptionKey[] = ['a', 'b', 'c', 'd'];

export function buildCgBank(
  category: CgCategorySlug,
  prefix: string,
  rows: CgQuestionTuple[]
): CgQuestion[] {
  return rows.map((r, index) => {
    const rawOpts: Record<CgOptionKey, string> = {
      a: r[2],
      b: r[3],
      c: r[4],
      d: r[5],
    };
    const originalCorrectText = rawOpts[r[6]];
    const targetKey = OPTION_KEYS[index % 4];
    // Swap the correct option into the deterministic target slot so every
    // category has an exact 25/25/25/25 A/B/C/D distribution.
    const nextOpts = { ...rawOpts };
    if (r[6] !== targetKey) {
      nextOpts[targetKey] = originalCorrectText;
      nextOpts[r[6]] = rawOpts[targetKey];
    }

    return {
      id: `${prefix}-${String(index + 1).padStart(3, '0')}`,
      category,
      subcategory: r[0],
      question: r[1],
      options: nextOpts,
      correctAnswer: targetKey,
      explanation: r[7],
      difficulty: r[8],
      source: r[9],
    };
  });
}
