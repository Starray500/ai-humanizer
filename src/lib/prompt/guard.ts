import { codeSpans, codeTexts, findArrows, findWordDashes, maskCode } from './code';
import { findLists } from './requirements';
import { GUARD_GROUPS } from './rules';
import {
  findBadPunctuation,
  findColons,
  findBanned,
  findFirstPerson,
  findGreetings,
  findIssueRefs,
  findLabels,
  findLeakage,
  findLinks,
  findMarkdown,
  findNotJust,
  findSemicolons,
} from './scan';
import { countWords } from './statement';

/*
 * The meaning guard (section 4). An edit of a sentence is accepted only if
 * everything that carries test meaning survives it byte for byte: code,
 * names, numbers, formulas, error types, list items, and the words that
 * qualify a rule (only, every, too, at least...). It must not add a new
 * name, number, promise or banned word either. When an edit fails, the
 * humanizer keeps the original sentence and says why.
 */

export type ProtectedKind = 'code' | 'number' | 'name' | 'formula' | 'list item';

export interface ProtectedItem {
  text: string;
  kind: ProtectedKind;
  count: number;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const boundary = (s: string) => new RegExp(`(?<![A-Za-z0-9_.])${escape(s)}(?![A-Za-z0-9_]|\\.\\w)`, 'g');
const countIn = (text: string, item: ProtectedItem): number => {
  if (item.kind === 'code' || item.kind === 'formula') return text.split(item.text).length - 1;
  if (item.kind === 'list item') return (maskCode(text).match(new RegExp(`(?<![\\w-])${escape(item.text)}(?![\\w-])`, 'gi')) ?? []).length;
  return (text.match(boundary(item.text)) ?? []).length;
};

/** Prose with the code spans blanked out (same positions). */
const prose = (text: string) => maskCode(text, ' ');

/** A token that names something: has a digit, an underscore, a dot or call inside, camelCase, or is in capitals. */
const isNameToken = (t: string) =>
  /\d/.test(t) ||
  /_/.test(t) ||
  /\w\.\w/.test(t) ||
  /\w\(/.test(t) ||
  /[a-z][A-Z]/.test(t) ||
  /^[A-Z][A-Z0-9-]+$/.test(t) ||
  /^[A-Z]\w*(?:Error|Exception|Warning)$/.test(t);

/** Everything in a text that must survive an edit unchanged. */
export function protectedItems(text: string): ProtectedItem[] {
  const found = new Map<string, ProtectedItem>();
  const add = (t: string, kind: ProtectedKind) => {
    const key = `${kind}:${kind === 'list item' ? t.toLowerCase() : t}`;
    if (!found.has(key)) found.set(key, { text: t, kind, count: 0 });
  };
  for (const c of codeTexts(text)) add(c, 'code');
  const p = prose(text);
  // Formulas written out with spaces: "N * mean(d)", "1 - m/N".
  for (const m of p.matchAll(/[A-Za-z0-9_.^()[\]]+(?: [-+*/] [A-Za-z0-9_.^()[\]]+)+/g)) {
    if (/ [+*/] /.test(m[0]) || !findWordDashes(m[0]).length) add(m[0].replace(/[.,;:]+$/, ''), 'formula');
  }
  for (const raw of p.split(/\s+/)) {
    const t = raw
      .replace(/^[("'[]+/, '')
      .replace(/[)"'\],;:!?]+$/, '')
      .replace(/\.+$/, '');
    if (!t || !/[A-Za-z0-9]/.test(t) || !isNameToken(t)) continue;
    add(t, /^\d+(?:[.,]\d+)*$/.test(t) ? 'number' : 'name');
  }
  for (const list of findLists(text)) {
    for (const item of list.items) if (!item.includes('`') && countWords(item) <= 4 && /[A-Za-z]/.test(item)) add(item, 'list item');
  }
  const items = [...found.values()];
  for (const item of items) item.count = countIn(text, item);
  return items.filter((i) => i.count > 0);
}

/* ---------- Words that carry test meaning ---------- */

// Words inside hyphenated compounds count too: "all-or-nothing" still says "all" and "nothing".
const groupRes = GUARD_GROUPS.map((g) => ({
  ...g,
  res: g.words.map((w) =>
    w.startsWith('n[') ? new RegExp(`${w}(?![\\w])`, 'gi') : new RegExp(`(?<![\\w'’])${w.replace(/ /g, '\\s+')}(?![\\w'’])`, 'gi'),
  ),
}));

/**
 * Verbs that already say "not": "DC grids break" means "DC networks aren't
 * handled correctly". Swapping one for "not" plus an ordinary verb keeps the
 * meaning, so it may add one negation per verb it removes.
 */
const NEGATIVE_VERB =
  /\b(?:break|breaks|broke|broken|fail|fails|failed|ignore|ignores|ignored|drop|drops|dropped|miss|misses|missed|lose|loses|lost|lack|lacks|skip|skips|skipped|omit|omits|omitted)\b/gi;
const negativeVerbs = (text: string) => (prose(text).match(NEGATIVE_VERB) ?? []).length;
const NEGATION = GUARD_GROUPS[0].name;

/** How often each group of meaning words appears in the prose ("in order to" isn't "in order"). */
export function guardCounts(text: string): Map<string, number> {
  const p = prose(text).replace(/\bin order to\b/gi, ' ');
  const out = new Map<string, number>();
  for (const g of groupRes)
    out.set(
      g.name,
      g.res.reduce((a, re) => a + (p.match(re) ?? []).length, 0),
    );
  return out;
}

/* ---------- Things an edit must not add ---------- */

const SCANS: [string, (t: string, allow: string[]) => { text: string }[]][] = [
  ['banned word', (t, allow) => findBanned(t, allow)],
  ['first person', findFirstPerson],
  ['"!", "?" or "&"', findBadPunctuation],
  ['dash between words', findWordDashes],
  ['prose arrow', findArrows],
  ['Markdown', findMarkdown],
  ['link', findLinks],
  ['issue or PR number', findIssueRefs],
  ['test leakage', findLeakage],
  ['greeting or sign-off', findGreetings],
  ['label', findLabels],
  ['"not just X, but Y"', findNotJust],
  // The house guard rail is 2 colons and 2 semicolons per body, so an edit never adds one.
  ['colon', findColons],
  ['semicolon', findSemicolons],
];

export interface GuardOptions {
  mode: 'draft' | 'fix';
  /** The whole body, so a name that appears elsewhere in it doesn't count as new. */
  context?: string;
  allow?: string[];
}

/**
 * Checks one edit. Returns the reasons it can't be accepted (empty = accepted).
 * Draft mode: every meaning word keeps its count. Fix mode: qualifying words
 * may be added (a narrowing insertion), but never removed, and universal
 * words never grow.
 */
export function guardEdit(before: string, after: string, { mode, context = before, allow = [] }: GuardOptions): string[] {
  const problems: string[] = [];
  if (!after.trim()) return ['the new text is empty'];

  const lost = protectedItems(before).filter((item) => countIn(after, item) < item.count);
  for (const item of lost) problems.push(`it lost the ${item.kind} ${item.kind === 'code' ? item.text : `"${item.text}"`}`);

  const known = `${context}\n${before}`;
  const added = protectedItems(after).filter((item) => item.kind !== 'list item' && countIn(known, item) === 0);
  for (const item of added)
    problems.push(`it added the ${item.kind} ${item.kind === 'code' ? item.text : `"${item.text}"`}, which isn't in your text`);

  const a = guardCounts(before);
  const b = guardCounts(after);
  const swappedVerbs = Math.max(0, negativeVerbs(before) - negativeVerbs(after));
  for (const g of GUARD_GROUPS) {
    const x = a.get(g.name) ?? 0;
    const y = b.get(g.name) ?? 0;
    const allowed = g.name === NEGATION ? swappedVerbs : 0;
    if (y < x) problems.push(`it removed a qualifier: ${g.name} (${x} to ${y})`);
    else if (y > x + allowed && !(mode === 'fix' && g.mayGrowInFix)) problems.push(`it added a qualifier: ${g.name} (${x} to ${y})`);
  }

  const wordsBefore = countWords(before);
  const limit = mode === 'draft' ? Math.ceil(wordsBefore * 1.3) + 3 : wordsBefore + 15;
  if (countWords(after) > limit) problems.push(`it grew from ${wordsBefore} to ${countWords(after)} words`);

  for (const [label, scan] of SCANS) {
    const x = scan(before, allow).length;
    const y = scan(after, allow).length;
    if (y > x) problems.push(`it added a ${label}`);
  }
  if (codeSpans(after).length < codeSpans(before).length) problems.push('it removed backticks');
  return [...new Set(problems)];
}
