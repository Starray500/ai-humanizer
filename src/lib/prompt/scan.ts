import { maskCode } from './code';
import { BANNED, COMMAND_VERBS, LABELS, LEAKAGE_ANYWHERE, LEAKAGE_PROSE, VIVID } from './rules';

/*
 * Finders for the things a body must not contain. Each returns every match
 * with its index, so the validator can report a position and the AI can be
 * pointed at the exact words.
 */

export interface Match {
  index: number;
  text: string;
  /** What to do instead (banned words). */
  tip?: string;
  label?: string;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Whole words only, and not part of an identifier: "robust" but not "robust_fit" or "foo.robust".
const wrap = (src: string) => new RegExp(`(?<![\\w.\\-/])(?:${src})(?![\\w\\-]|\\.\\w)`, 'gi');
const BANNED_RE = BANNED.map((b) => ({ ...b, re: wrap(b.src) }));

/** Banned words and phrases outside code. `allow` lists a repo's own terms ("unlock" for a mutex), which never count. */
export function findBanned(text: string, allow: string[] = []): Match[] {
  const masked = maskCode(text);
  const allowed: [number, number][] = [];
  for (const term of allow.map((t) => t.trim()).filter(Boolean)) {
    for (const m of masked.matchAll(wrap(escape(term)))) allowed.push([m.index, m.index + m[0].length]);
  }
  const hits: Match[] = [];
  for (const b of BANNED_RE) {
    for (const m of masked.matchAll(b.re)) {
      const end = m.index + m[0].length;
      if (allowed.some(([a, z]) => m.index >= a && end <= z)) continue;
      hits.push({ index: m.index, text: m[0], tip: b.tip, label: b.label });
    }
  }
  // Longest first at the same place, never overlapping ("this feature introduces" beats "this feature").
  hits.sort((a, b) => a.index - b.index || b.text.length - a.text.length);
  const out: Match[] = [];
  for (const h of hits) if (!out.length || h.index >= out[out.length - 1].index + out[out.length - 1].text.length) out.push(h);
  return out;
}

const all = (re: RegExp, text: string): Match[] => [...text.matchAll(re)].map((m) => ({ index: m.index, text: m[0] }));

/** First person: I, me, my, we, us, our. "US" (the acronym), "10 us" (microseconds) and "I/O" don't count. */
export function findFirstPerson(text: string): Match[] {
  const masked = maskCode(text);
  const words = all(
    /(?<![\w'/-])(?:we|us|our|ours|ourselves|me|my|mine|myself)(?![\w'/-])|(?<![\w'/-])(?:we|i)['’](?:re|ve|d|ll|m)\b/gi,
    masked,
  ).filter(
    (m) =>
      !(m.text === m.text.toUpperCase() && m.text.length > 1) &&
      !(m.text.toLowerCase() === 'us' && /\d\s*$/.test(masked.slice(0, m.index))),
  );
  const i = all(/(?<![\w'/.-])I(?![\w'/.=-])/g, masked).filter((m) => !/=\s*$/.test(masked.slice(0, m.index)));
  return [...words, ...i].sort((a, b) => a.index - b.index);
}

/** Test names, test files, fixtures and "the tests". */
export function findLeakage(text: string): Match[] {
  const masked = maskCode(text);
  const g = (re: RegExp) => new RegExp(re.source, re.flags + 'g');
  const out = [...LEAKAGE_ANYWHERE.flatMap((re) => all(g(re), text)), ...LEAKAGE_PROSE.flatMap((re) => all(g(re), masked))];
  return out.sort((a, b) => a.index - b.index);
}

export const findLinks = (text: string): Match[] => all(/\bhttps?:\/\/\S+|\bwww\.\S+|\[[^\]\n]+\]\([^)\n]*\)/gi, maskCode(text));

export const findIssueRefs = (text: string): Match[] =>
  all(/(?<![\w&])#\d+\b|\b(?:PR|pull request|issue|ticket|bug)\s*#?\d+\b|\b(?:pull|issues)\/\d+\b|\bGH-\d+\b/gi, maskCode(text));

/** "!", "?" and "&" in prose. "!=" is an operator, not an exclamation mark. */
export const findBadPunctuation = (text: string): Match[] => all(/!(?!=)|\?|&/g, maskCode(text));

export const findGreetings = (text: string): Match[] =>
  all(/(?:^|(?<=\n))(?:hi|hello|hey|dear|greetings)\b|\b(?:thanks|thank you|cheers|best regards|kind regards|regards)\b/gi, maskCode(text));

export const findLabels = (text: string): Match[] => all(new RegExp(LABELS.source, LABELS.flags), maskCode(text));

/** "not just X, but Y" and "not only X but also Y". */
export const findNotJust = (text: string): Match[] => all(/\bnot (?:just|only|merely|simply)\b[^.;\n]{1,80}?\bbut\b/gi, maskCode(text));

/** Markdown and HTML in the body. */
export function findMarkdown(text: string): Match[] {
  const masked = maskCode(text);
  const out: Match[] = [];
  let index = 0;
  for (const line of masked.split('\n')) {
    const m = /^\s*(#{1,6}\s|[-*+]\s|\d+[.)]\s|>|\||```|~~~)/.exec(line);
    if (m) out.push({ index, text: m[1].trim(), label: 'Markdown line' });
    index += line.length + 1;
  }
  const inline: [RegExp, string][] = [
    [/\*\*[^*\n]+\*\*|__[^_\n]+__/g, 'bold'],
    [/(?<![\w*])\*(?=\S)[^*\n]+?(?<=\S)\*(?![\w*])/g, 'italics'],
    [/(?<![\w_])_(?=[^\s_])[^_\n]+?(?<=[^\s_])_(?![\w_])/g, 'italics'],
    [/\[[^\]\n]+\]\([^)\n]*\)/g, 'link'],
    [/<\/?[A-Za-z][\w-]*(?:\s[^<>\n]*)?\/?>/g, 'HTML tag'],
  ];
  for (const [re, label] of inline) for (const m of masked.matchAll(re)) out.push({ index: m.index, text: m[0], label });
  return out.sort((a, b) => a.index - b.index);
}

/** Hedges that aren't on the banned list (section 7). */
export const findHedges = (text: string): Match[] =>
  all(/\b(?:try to|tries to|ideally|if possible|where possible|as much as possible)\b/gi, maskCode(text));

/** Pointers to documents the solver can't read: "as described in tsd-008". */
export const findPointers = (text: string): Match[] =>
  all(/\bas (?:described|defined|specified|documented|explained|outlined|discussed) (?:in|by)\b[^.,;\n]*/gi, maskCode(text));

/** Vivid or idiomatic words (section 8). Only a hint for the AI: some are fine. */
export const findVivid = (text: string): Match[] =>
  VIVID.flatMap((v) => all(new RegExp(`(?<![\\w-])${escape(v)}(?![\\w-])`, 'gi'), maskCode(text))).sort((a, b) => a.index - b.index);

/** Does a sentence start with a command ("Reject a metric ...")? */
export function isCommand(sentence: string): boolean {
  const first = /^[("']*([A-Za-z]+)/.exec(maskCode(sentence).trim())?.[1];
  return !!first && first[0] === first[0].toUpperCase() && COMMAND_VERBS.has(first.toLowerCase());
}

/** ALL-CAPS words. Known acronyms are fine; ordinary words in caps are emphasis. */
export function findCaps(text: string, acronyms: Set<string>, emphasis: Set<string>): Match[] {
  return all(/(?<![\w.-])[A-Z][A-Z]+(?:-[A-Z]+)*(?![\w.-])/g, maskCode(text)).filter((m) =>
    m.text.split('-').some((part) => emphasis.has(part) || (part.length >= 6 && !acronyms.has(part))),
  );
}

/** Colons that punctuate prose (not times like 10:30, not code). */
export const findColons = (text: string): Match[] => all(/(?<!\d):(?!\d)/g, maskCode(text));
export const findSemicolons = (text: string): Match[] => all(/;/g, maskCode(text));

/** Parenthesized groups that aren't part of a formula or a call like mean(d). */
export const findProseParens = (text: string): Match[] =>
  all(/(?<![\w\])])\(([^()\n]*)\)/g, maskCode(text)).filter((m) => !/[=*/^+<>]|\d\s*-\s*\d/.test(m.text) && m.text !== '()');
