import { CADRE_A_BUNDLED_QUESTIONS } from '../data/cadreABank';
import { CADRE_A_SUBJECT_MAP } from '../data/cadreASubjects';
import { STUDY_SHEETS } from '../data/studySheets';
import { SUBJECT_MAP } from '../data/subjects';
import type { AiRetrievedSnippet, AiScope } from '../types/ai';
import { allQuestions } from './bankStore';

const FRENCH_STOPWORDS = new Set([
  'dans', 'pour', 'avec', 'sans', 'sous', 'vers', 'entre', 'chez', 'plus', 'moins',
  'tres', 'tout', 'tous', 'toute', 'toutes', 'quel', 'quelle', 'quels', 'quelles',
  'quoi', 'comment', 'pourquoi', 'quand', 'est', 'sont', 'etre', 'avoir', 'fait',
  'faire', 'peut', 'peuvent', 'doit', 'doivent', 'selon', 'donc', 'mais', 'elle',
  'elles', 'nous', 'vous', 'leur', 'leurs', 'cette', 'cela', 'ceux', 'celui',
  'une', 'des', 'les', 'aux', 'par', 'sur', 'pas', 'qui', 'que', 'mon', 'ton',
  'son', 'notre', 'votre', 'moi', 'toi', 'lui', 'explique', 'expliquer', 'donne',
  'donner', 'definir', 'definition', 'difference', 'cours', 'question', 'reponse',
  'concours', 'burkina', 'faso', 'aide', 'aider', 'resume', 'resumer', 'exemple',
]);

function normalize(text: string): string {
  return (text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, ' ');
}

function extractTokens(query: string): string[] {
  const parts = normalize(query)
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !FRENCH_STOPWORDS.has(w));
  return Array.from(new Set(parts)).slice(0, 12);
}

function scoreMatch(haystackNorm: string, tokens: string[]): number {
  let score = 0;
  for (const t of tokens) {
    if (haystackNorm.includes(t)) {
      score += t.length >= 6 ? 2 : 1;
    }
  }
  return score;
}

function truncate(text: string, maxLen = 480): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trim()}…`;
}

/**
 * Lightweight client-side keyword retrieval over the bundled Concours+ banks
 * (11 study sheets, 3,100 general QCM, and 1,000 Cadre A QCM).
 */
export function buildRetrievedContext(
  query: string,
  scope: AiScope,
  maxSnippets = 4
): AiRetrievedSnippet[] {
  const tokens = extractTokens(query);
  if (tokens.length === 0) return [];

  const candidates: Array<{ score: number; snippet: AiRetrievedSnippet }> = [];

  // 1. Study Sheets (General Concours)
  if (scope === 'general' || scope === 'all') {
    for (const sheet of STUDY_SHEETS) {
      const factsText = sheet.keyFacts.map((f) => `${f.label} : ${f.detail}`).join(' | ');
      const haystack = normalize(`${sheet.title} ${sheet.summary} ${factsText}`);
      const score = scoreMatch(haystack, tokens) + (scoreMatch(normalize(sheet.title), tokens) * 2);
      if (score >= 2) {
        const subjectLabel = SUBJECT_MAP[sheet.subject]?.shortLabel || sheet.subject;
        candidates.push({
          score: score + 1.5, // Prefer concise study sheets slightly
          snippet: {
            sourceLabel: `Fiche — ${sheet.title} (${sheet.bookPages})`,
            subject: subjectLabel,
            excerpt: truncate(`${sheet.summary} ${factsText}`),
          },
        });
      }
    }
  }

  // 2. Cadre A Verified Bank (1,000 QCM + official references)
  if (scope === 'cadre-a' || scope === 'all') {
    for (const q of CADRE_A_BUNDLED_QUESTIONS) {
      const kw = q.keywords.join(' ');
      const haystack = normalize(`${q.chapter} ${q.question} ${q.correction} ${q.explanation} ${kw} ${q.reference || ''}`);
      const score = scoreMatch(haystack, tokens);
      if (score >= 3) {
        const subjectLabel = CADRE_A_SUBJECT_MAP[q.subject]?.shortLabel || q.subject;
        const refPart = q.reference ? ` Réf. : ${q.reference}${q.sourceYear ? ` (${q.sourceYear})` : ''}.` : '';
        candidates.push({
          score,
          snippet: {
            sourceLabel: `Cadre A · ${subjectLabel} — ${q.chapter}`,
            subject: subjectLabel,
            excerpt: truncate(`Q: ${q.question} | ${q.correction} ${q.explanation}${refPart}`),
          },
        });
      }
    }
  }

  // 3. General Bank (3,100 QCM)
  if (scope === 'general' || scope === 'all') {
    for (const q of allQuestions) {
      const haystack = normalize(`${q.chapter} ${q.subtopic} ${q.question} ${q.explanation}`);
      const score = scoreMatch(haystack, tokens);
      if (score >= 3) {
        const subjectLabel = SUBJECT_MAP[q.subject]?.shortLabel || q.subject;
        const answerText = q.correctAnswers
          .map((k) => `${k.toUpperCase()}) ${q.options[k] || ''}`)
          .join(' ; ');
        const pageRef = q.bookPage > 0 ? ` (p. ${q.bookPage})` : '';
        candidates.push({
          score,
          snippet: {
            sourceLabel: `Grand Livre · ${subjectLabel}${pageRef}`,
            subject: subjectLabel,
            excerpt: truncate(`Q: ${q.question} | Réponse : ${answerText}. ${q.explanation}`),
          },
        });
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score);

  const selected: AiRetrievedSnippet[] = [];
  const seenLabels = new Set<string>();
  for (const item of candidates) {
    if (seenLabels.has(item.snippet.excerpt.slice(0, 80))) continue;
    seenLabels.add(item.snippet.excerpt.slice(0, 80));
    selected.push(item.snippet);
    if (selected.length >= maxSnippets) break;
  }

  return selected;
}
