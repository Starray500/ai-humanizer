import { maskCode } from './code';
import { HEADER_KEYS, TASK_TYPES } from './rules';

/*
 * The statement file (problem.md): a few header lines, one blank line, then
 * the body. The header is never changed; the body is what the checks and the
 * AI work on.
 */

export interface Statement {
  /** Header lines exactly as written. null when the file has no header. */
  header: string[] | null;
  /** Blank lines between the header and the body (the rules want exactly 1). */
  blankLines: number;
  body: string;
  /** The file line where the body starts (1-based). */
  bodyLine: number;
}

const HEADER_LINE = /^([A-Za-z][A-Za-z ]*):(?: (.*))?$/;
const isKnownHeaderLine = (l: string) => {
  const m = HEADER_LINE.exec(l);
  return !!m && (HEADER_KEYS as readonly string[]).includes(m[1]);
};

/** Splits a file into header and body. Expects LF line endings (the cleaner converts them first). */
export function parseStatement(file: string): Statement {
  const lines = file.split('\n');
  const firstBlank = lines.findIndex((l) => l.trim() === '');
  const block = firstBlank === -1 ? lines : lines.slice(0, firstBlank);
  // It's a header if one of its lines is a known "Key: value" field.
  if (firstBlank !== 0 && block.some(isKnownHeaderLine)) {
    if (firstBlank === -1) return { header: block, blankLines: 0, body: '', bodyLine: lines.length + 1 };
    let k = firstBlank;
    while (k < lines.length && lines[k].trim() === '') k++;
    return { header: block, blankLines: k - firstBlank, body: lines.slice(k).join('\n'), bodyLine: k + 1 };
  }
  let k = 0;
  while (k < lines.length && lines[k].trim() === '') k++;
  return { header: null, blankLines: 0, body: lines.slice(k).join('\n'), bodyLine: k + 1 };
}

/** The file: header, one blank line, body, one final newline. */
export function assemble(header: string[] | null, body: string): string {
  return (header ? `${header.join('\n')}\n\n` : '') + `${body.trim()}\n`;
}

/** Problems with the header (section 5). The header itself is never changed. */
export function checkHeader(header: string[] | null): { failures: string[]; warnings: string[] } {
  const failures: string[] = [];
  const warnings: string[] = [];
  if (!header) {
    failures.push('The header is missing. The file must start with URL:, Commit:, Title: and Type: lines, then one blank line.');
    return { failures, warnings };
  }
  const seen = new Map<string, string>();
  header.forEach((l, i) => {
    const m = HEADER_LINE.exec(l);
    if (!m) {
      failures.push(`Header line ${i + 1} isn't a "Field: value" line: "${l}".`);
      return;
    }
    const [, key, value = ''] = m;
    if (!(HEADER_KEYS as readonly string[]).includes(key)) warnings.push(`Header line ${i + 1} has an unknown field "${key}".`);
    if (seen.has(key)) failures.push(`The header has "${key}:" twice.`);
    if (!value.trim()) failures.push(`The header field "${key}:" is empty.`);
    seen.set(key, value.trim());
  });
  for (const key of ['Title', 'Type', 'Commit']) if (!seen.has(key)) failures.push(`The header has no "${key}:" line.`);
  if (!seen.has('URL') && !seen.has('Repository')) failures.push('The header has no "URL:" (or "Repository:") line.');
  const type = seen.get('Type');
  if (type && !(TASK_TYPES as readonly string[]).includes(type)) {
    failures.push(`"Type: ${type}" isn't one of ${TASK_TYPES.join(', ')}.`);
  }
  const commit = seen.get('Commit');
  if (commit && !/^[0-9a-f]{7,40}$/i.test(commit)) warnings.push(`"Commit: ${commit}" doesn't look like a commit hash.`);
  return { failures, warnings };
}

/* ---------- Format (section 10b) ---------- */

/** A line that is Markdown structure: a heading, a list item, a quote, a table row or a code fence. */
export const isMarkdownLine = (l: string) => /^\s*(?:#{1,6}\s|[-*+]\s|\d+[.)]\s|>|\||```|~~~)/.test(l);

/**
 * Puts the body in house format: one line per paragraph, one blank line
 * between paragraphs, no trailing spaces or indentation, single spaces
 * between words. Returns a note for each kind of fix.
 */
export function normalizeBody(body: string): { text: string; notes: string[] } {
  const notes: string[] = [];
  let trailing = 0;
  let indented = 0;
  const lines = body.split('\n').map((l) => {
    let x = l;
    if (/ +$/.test(x)) {
      trailing++;
      x = x.replace(/ +$/, '');
    }
    if (/^ +/.test(x) && !isMarkdownLine(x)) {
      indented++;
      x = x.replace(/^ +/, '');
    }
    return x;
  });

  const paras: string[][] = [];
  let cur: string[] = [];
  let blankRun = 0;
  let extraBlanks = 0;
  for (const l of lines) {
    if (l === '') {
      if (cur.length) {
        paras.push(cur);
        cur = [];
        blankRun = 0;
      }
      if (paras.length && ++blankRun === 2) extraBlanks++;
      continue;
    }
    blankRun = 0;
    cur.push(l);
  }
  if (cur.length) paras.push(cur);

  let unwrapped = 0;
  let doubled = 0;
  const out = paras.map((p) => {
    let text = p.join('\n');
    if (p.length > 1 && !p.some(isMarkdownLine)) {
      unwrapped += p.length - 1;
      text = p.join(' ');
    }
    // Single spaces between words (code spans keep their own spacing).
    const masked = maskCode(text);
    let fixed = '';
    let last = 0;
    for (const m of masked.matchAll(/(?<=\S) {2,}(?=\S)/g)) {
      fixed += text.slice(last, m.index) + ' ';
      last = m.index + m[0].length;
      doubled++;
    }
    return fixed + text.slice(last);
  });

  const s = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  if (unwrapped) notes.push(`Joined ${s(unwrapped, 'hard line break', 'hard line breaks')} so each paragraph is one line.`);
  if (extraBlanks) notes.push(`Removed ${s(extraBlanks, 'extra blank line', 'extra blank lines')} between paragraphs.`);
  if (trailing) notes.push(`Removed trailing spaces on ${s(trailing, 'line', 'lines')}.`);
  if (indented) notes.push(`Removed the indentation on ${s(indented, 'line', 'lines')}.`);
  if (doubled) notes.push(`Changed ${s(doubled, 'double space', 'double spaces')} to single spaces.`);
  return { text: out.join('\n\n'), notes };
}

/* ---------- Words and sentences ---------- */

/** Words as the rules count them: every whitespace-separated token with a letter or digit in it. */
export const countWords = (text: string): number => text.split(/\s+/).filter((t) => /[A-Za-z0-9]/.test(t)).length;

const ABBREVIATION = /(?:\b(?:e\.g|i\.e|etc|vs|cf|approx|incl|min|max|no|fig|eq|al|mr|mrs|ms|dr|st)|\b[A-Z])\.$/i;

export interface Sentence {
  text: string;
  /** What follows it: " " inside a paragraph, "\n\n" between paragraphs, "" at the end. */
  sep: string;
}

/** Splits a body into sentences, keeping every character, so joining text + sep gives the body back exactly. */
export function splitSentences(body: string): Sentence[] {
  const out: Sentence[] = [];
  const paras = body.split(/(\n\s*\n)/);
  for (let p = 0; p < paras.length; p += 2) {
    const para = paras[p];
    const paraSep = paras[p + 1] ?? '';
    if (!para.trim()) continue;
    const masked = maskCode(para);
    let start = 0;
    for (const m of masked.matchAll(/[.!?]["')\]]*(\s+)(?=[A-Z0-9`"'([])/g)) {
      const end = m.index + m[0].length - m[1].length;
      if (ABBREVIATION.test(masked.slice(start, end).replace(/["')\]]+$/, ''))) continue;
      out.push({ text: para.slice(start, end), sep: m[1] });
      start = m.index + m[0].length;
    }
    out.push({ text: para.slice(start), sep: paraSep });
  }
  if (out.length) out[out.length - 1].sep = '';
  return out;
}

export const joinSentences = (ss: Sentence[]): string => ss.map((s) => s.text + s.sep).join('');
