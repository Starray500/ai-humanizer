import { maskCode } from './code';
import { REQUIREMENTS_MAX } from './rules';
import { countWords, splitSentences } from './statement';

/*
 * Inline lists ("a, b, c and d") and the requirement estimate (section 6).
 *
 * The platform's counter isn't public, so this is a guard rail: one per
 * requirement clause, plus the names in a long list of targets. Exclusion
 * lists ("except a, b and c") passed in telegraf v4, so they don't add.
 */

export interface InlineList {
  /** Items as written, without a leading "the", "a" or "and". */
  items: string[];
  /** After "except", "excluding", "other than"...: these narrow the scope, they don't add targets. */
  exclusion: boolean;
  /** Where the list starts in the text. */
  index: number;
}

const SHORT = 4;
const CONJ = /\s(?:and|or)\s/;
const EXCLUSION = /\b(?:except|excluding|other than|apart from|besides|but not|not including|out of scope)\b/i;
const tidyItem = (s: string) =>
  s
    .trim()
    .replace(/^(?:and|or)\s+/i, '')
    .replace(/^(?:the|a|an)\s+/i, '')
    .replace(/[.,;:]+$/, '')
    .trim();

/** Finds comma-separated lists of 3 or more short items in a text. */
export function findLists(text: string): InlineList[] {
  const masked = maskCode(text);
  const out: InlineList[] = [];
  // Segments: each parenthesized group on its own, and the prose between . ; and : with the groups blanked out.
  const groups = [...masked.matchAll(/\(([^()]*)\)/g)].map((m) => [m.index, m.index + m[0].length] as const);
  const blank = (s: string) => groups.reduce((acc, [a, b]) => acc.slice(0, a) + ' '.repeat(b - a) + acc.slice(b), s);
  const prose = { masked: blank(masked), text: blank(text) };
  const segments: { start: number; end: number; parens: boolean }[] = groups.map(([a, b]) => ({ start: a + 1, end: b - 1, parens: true }));
  let start = 0;
  for (const cut of [...[...masked.matchAll(/[.;:](?=\s|$)/g)].map((m) => m.index), masked.length]) {
    if (cut > start) segments.push({ start, end: cut, parens: false });
    start = cut + 1;
  }

  for (const seg of segments) {
    // Split on the masked text (commas inside `code` don't count) and read the items from the real text.
    const src = seg.parens ? { masked, text } : prose;
    const parts: { text: string; at: number }[] = [];
    let at = seg.start;
    for (const p of src.masked.slice(seg.start, seg.end).split(/(,\s+)/)) {
      if (!/^,\s+$/.test(p)) parts.push({ text: src.text.slice(at, at + p.length), at });
      at += p.length;
    }
    if (parts.length < 2) continue;

    let i = 0;
    while (i < parts.length) {
      // A run of short parts, maybe ending with a longer part that starts "x and y ...".
      let j = i;
      while (j < parts.length && countWords(tidyItem(parts[j].text)) <= SHORT && countWords(tidyItem(parts[j].text)) > 0) j++;
      const run = parts.slice(i, j);
      const items: string[] = [];
      let closed = false;
      for (const [k, p] of run.entries()) {
        const t = p.text.trim();
        const isLast = k === run.length - 1;
        if (isLast && CONJ.test(` ${t} `) && !/^(?:and|or)\s/i.test(t)) {
          items.push(...t.split(CONJ).map(tidyItem));
          closed = true;
        } else {
          if (/^(?:and|or)\s/i.test(t)) closed = true;
          items.push(tidyItem(t));
        }
      }
      // A longer last part whose first words finish the list: "toolbox and diagnostic must agree ...".
      const next = parts[j];
      if (!closed && next && run.length) {
        const m = /^\s*((?:\S+\s+){0,2}?\S+)\s+(?:and|or)\s+(\S+)/.exec(next.text);
        if (m) {
          items.push(tidyItem(m[1]), tidyItem(m[2]));
          closed = true;
        }
      }
      if ((closed || (seg.parens && run.length === parts.length)) && items.filter(Boolean).length >= 3) {
        const index = run.length ? run[0].at : seg.start;
        const sentenceStart = Math.max(masked.lastIndexOf('. ', index), 0);
        out.push({ items: items.filter(Boolean), exclusion: EXCLUSION.test(masked.slice(sentenceStart, index)), index });
      }
      i = Math.max(j, i + 1);
    }
  }
  return out.sort((a, b) => a.index - b.index);
}

const isIdentifier = (s: string) => /[_.()`]|\d|[a-z][A-Z]/.test(s);
const REQUIREMENT_WORD = /\b(?:must|should|will|shall|needs?|only|never|always|make|cannot|required?)\b/i;
const NUMBER_WORDS: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const SCOPE_RE =
  /\b(two|three|four|five|six|seven|eight|nine|ten|\d+) (?:RFCs?|specs?|standards?|formats?|protocols?|plugins?|backends?|drivers?|modules?|endpoints?|commands?|outputs?|inputs?)\b/gi;

export interface RequirementEstimate {
  count: number;
  /** One line per thing that added to the count. */
  parts: { text: string; adds: number }[];
  /** Lists of targets that could become one rule plus exclusions. */
  longLists: InlineList[];
  /** The shortest requirement clauses: the first ones to look at if the count is too high. */
  shortest: string[];
}

/** An estimate of the number of distinct requirements in a body. */
export function estimateRequirements(body: string): RequirementEstimate {
  const parts: { text: string; adds: number }[] = [];
  const clauses: string[] = [];
  splitSentences(body).forEach((s, i) => {
    const masked = maskCode(s.text);
    // An opener that only states the problem isn't a requirement of its own.
    if (i === 0 && !REQUIREMENT_WORD.test(masked)) return;
    let from = 0;
    for (const m of [...masked.matchAll(/;/g), { index: masked.length }]) {
      const clause = s.text.slice(from, m.index).trim();
      if (countWords(clause)) {
        clauses.push(clause);
        parts.push({ text: clause, adds: 1 });
      }
      from = m.index + 1;
    }
  });

  const longLists: InlineList[] = [];
  for (const list of findLists(body)) {
    if (list.exclusion) continue;
    const ids = list.items.filter(isIdentifier).length;
    if (list.items.length >= 6 || ids * 2 >= list.items.length) {
      parts.push({ text: `List: ${list.items.join(', ')}`, adds: list.items.length - 1 });
      if (list.items.length >= 6) longLists.push(list);
    }
  }
  for (const m of maskCode(body).matchAll(SCOPE_RE)) {
    const n = NUMBER_WORDS[m[1].toLowerCase()] ?? Number(m[1]);
    if (n > 1) parts.push({ text: `Scope: ${m[0]}`, adds: n - 1 });
  }

  const count = parts.reduce((a, p) => a + p.adds, 0);
  const shortest = [...clauses].sort((a, b) => countWords(a) - countWords(b)).slice(0, 5);
  return { count, parts, longLists, shortest: count > REQUIREMENTS_MAX ? shortest : [] };
}
