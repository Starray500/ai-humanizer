import { codeTexts } from './code';
import { splitSentences } from './statement';

/*
 * The fact checklist (section 3): one line per behaviour the hidden tests
 * pin. Every line must still map to a sentence of the output. The match is a
 * word overlap, so the report shows the sentence it picked for each line:
 * check it yourself.
 */

export interface ChecklistMatch {
  line: string;
  /** The closest sentence (or two neighbouring sentences), or null if nothing is close. */
  sentence: string | null;
  /** Share of the line's words found in that sentence, 0 to 1. */
  score: number;
  /** Names and numbers from the line that the sentence is missing. */
  missing: string[];
  /** Does the sentence cover the line? */
  mapped: boolean;
}

const STOP = new Set(
  (
    'a an the of to in on at by for from with as is are was were be been being it its this that these those and or but if then than so ' +
    'when which who whom whose what where while do does did has have had will would should shall must can could may might not no into ' +
    'their there they them he she his her we our you your i also each every all any only'
  ).split(' '),
);

const stem = (w: string) => w.replace(/(?:ies)$/, 'y').replace(/(?:ing|ed|es|s)$/, '');

/** The content words of a text, lightly stemmed. */
function contentWords(text: string): Set<string> {
  const words = text.toLowerCase().match(/[a-z0-9_]+/g) ?? [];
  return new Set(words.filter((w) => !STOP.has(w) && w.length > 1).map((w) => (w.length > 4 ? stem(w) : w)));
}

/** Names and numbers in a line that must appear as written: code, identifiers, numbers. */
function mustHave(line: string): string[] {
  const code = codeTexts(line).map((c) => c.replace(/^`+|`+$/g, ''));
  const rest = line.replace(/`[^`]*`/g, ' ');
  const tokens = rest.match(/[A-Za-z0-9_.()]+/g) ?? [];
  const ids = tokens.filter((t) => /\d|_|\(|[a-z][A-Z]|\w\.\w/.test(t)).map((t) => t.replace(/[.]+$/, ''));
  return [...new Set([...code, ...ids])].filter(Boolean);
}

/** Reads checklist lines from pasted text: one per line, list markers removed. */
export const parseChecklist = (text: string): string[] =>
  text
    .split('\n')
    .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim())
    .filter(Boolean);

export const MATCH_SCORE = 0.5;

/** Maps each checklist line to the sentence that covers it best. */
export function mapChecklist(lines: string[], body: string): ChecklistMatch[] {
  const sentences = splitSentences(body).map((s) => s.text);
  const candidates = [...sentences, ...sentences.slice(1).map((s, i) => `${sentences[i]} ${s}`)];
  return lines.map((line) => {
    const words = contentWords(line);
    const need = mustHave(line);
    let best: { cand: string; score: number; rank: number; missing: string[] } | null = null;
    for (const [i, cand] of candidates.entries()) {
      const have = contentWords(cand);
      const score = words.size ? [...words].filter((w) => have.has(w)).length / words.size : 0;
      const missing = need.filter((n) => !cand.includes(n));
      // A pair of sentences must do clearly better than one sentence alone.
      const rank = i >= sentences.length ? score - 0.1 : score;
      if (!best || missing.length < best.missing.length || (missing.length === best.missing.length && rank > best.rank)) {
        best = { cand, score, rank, missing };
      }
    }
    if (!best) return { line, sentence: null, score: 0, missing: need, mapped: false };
    const { cand, score, missing } = best;
    return { line, sentence: score >= MATCH_SCORE / 2 ? cand : null, score, missing, mapped: score >= MATCH_SCORE && !missing.length };
  });
}
