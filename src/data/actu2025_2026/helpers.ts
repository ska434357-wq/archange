import type { OptionKey, Question, SubjectSlug } from '../../types/bank';

export type RawActuTuple = [
  question: string,
  a: string,
  b: string,
  c: string,
  d: string,
  correct: Exclude<OptionKey, 'e'>,
  explanation: string,
  subtopic?: string,
];

const OPTION_KEYS: Exclude<OptionKey, 'e'>[] = ['a', 'b', 'c', 'd'];

// All 24 permutations of [0, 1, 2, 3] for balanced deterministic shuffling
const PERMUTATIONS: number[][] = [
  [0, 1, 2, 3], [0, 1, 3, 2], [0, 2, 1, 3], [0, 2, 3, 1],
  [0, 3, 1, 2], [0, 3, 2, 1], [1, 0, 2, 3], [1, 0, 3, 2],
  [1, 2, 0, 3], [1, 2, 3, 0], [1, 3, 0, 2], [1, 3, 2, 0],
  [2, 0, 1, 3], [2, 0, 3, 1], [2, 1, 0, 3], [2, 1, 3, 0],
  [2, 3, 0, 1], [2, 3, 1, 0], [3, 0, 1, 2], [3, 0, 2, 1],
  [3, 1, 0, 2], [3, 1, 2, 0], [3, 2, 0, 1], [3, 2, 1, 0],
];

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function referencesLetterOrPosition(values: string[]): boolean {
  const pattern = /\b(r[eé]ponse|option|proposition|choix)\s*[abcd]\b|\btoutes les (r[eé]ponses|propositions)\b|\baucune (des|de ces)\b|\bles deux\b|\bci-dessus\b|\bci-dessous\b|\ba et b\b|\bb et c\b|\ba et c\b/i;
  return values.some((v) => pattern.test(v));
}

export function buildActuQuestions(params: {
  prefix: string;
  subject: SubjectSlug;
  chapter: string;
  defaultSubtopic: string;
  items: RawActuTuple[];
}): Question[] {
  return params.items.map((item, idx) => {
    const num = idx + 1;
    const id = `${params.prefix}-${String(num).padStart(3, '0')}`;
    const [question, a, b, c, d, correct, explanation, subtopic] = item;
    const origValues = [a, b, c, d];
    const origCorrectIdx = OPTION_KEYS.indexOf(correct);

    let shuffledValues = origValues;
    let mappedCorrect: Exclude<OptionKey, 'e'> = correct;

    if (!referencesLetterOrPosition(origValues) && origCorrectIdx >= 0) {
      const perm = PERMUTATIONS[(hashString(id) + idx * 7) % PERMUTATIONS.length];
      shuffledValues = perm.map((p) => origValues[p]);
      const newCorrectIdx = perm.indexOf(origCorrectIdx);
      mappedCorrect = OPTION_KEYS[newCorrectIdx];
    }

    return {
      id,
      sourceType: 'thematique',
      sourceBook: 'Actualités 2025–2026',
      examNumber: null,
      number: num,
      subject: params.subject,
      chapter: params.chapter,
      subtopic: subtopic || params.defaultSubtopic,
      question,
      options: {
        a: shuffledValues[0],
        b: shuffledValues[1],
        c: shuffledValues[2],
        d: shuffledValues[3],
      },
      correctAnswers: [mappedCorrect],
      explanation,
      bookPage: 0,
    };
  });
}
