/*
 * Backticked code in a body, and the punctuation rules that depend on it.
 * Most checks only look at prose, so they run on a "masked" copy where every
 * `code` span is replaced by zeros of the same length: positions stay the
 * same, and nothing inside backticks can trigger a rule.
 */

/** The `code` spans of a text, as [start, end) including the backticks. A span must close on the same line. */
export function codeSpans(text: string): [number, number][] {
  return [...text.matchAll(/(`+)[^\n]*?\1/g)].map((m) => [m.index, m.index + m[0].length]);
}

/** The text with every code span replaced by `fill`, keeping every position. */
export function maskCode(text: string, fill = '0'): string {
  let out = '';
  let last = 0;
  for (const [a, b] of codeSpans(text)) {
    out += text.slice(last, a) + fill.repeat(b - a);
    last = b;
  }
  return out + text.slice(last);
}

/** Backticks that don't close a span. */
export const unmatchedBackticks = (text: string): number => (maskCode(text).match(/`/g) ?? []).length;

/** Every `code` span's text, with its backticks. */
export const codeTexts = (text: string): string[] => codeSpans(text).map(([a, b]) => text.slice(a, b));

/** Line and column (1-based) of an index. */
export function lineCol(text: string, index: number): { line: number; col: number } {
  const before = text.slice(0, index);
  const line = before.split('\n').length;
  return { line, col: index - before.lastIndexOf('\n') };
}

/* ---------- Dashes between words ---------- */

/** Looks like part of a formula: a number, a single letter, an identifier or code. */
function isOperand(token: string): boolean {
  const core = token.replace(/^[("'[]+|[)"'\],.;:]+$/g, '');
  return /\d/.test(core) || /^[A-Za-z]$/.test(core) || /[_()^*/[\]=]/.test(core) || /^[a-z]+[A-Z]/.test(core);
}

/**
 * A spaced hyphen is a minus sign when it sits in a formula: "1 - m/N",
 * "Nmean(lpd - e)". Between two plain words ("works - mostly") it's a dash.
 */
function isMinus(masked: string, i: number): boolean {
  const left = /(\S+)$/.exec(masked.slice(Math.max(0, i - 40), i))?.[1] ?? '';
  const right = /^(\S+)/.exec(masked.slice(i + 3, i + 43))?.[1] ?? '';
  if (isOperand(left) || isOperand(right)) return true;
  return /[=*/^+<>]/.test(masked.slice(Math.max(0, i - 15), i + 18));
}

export interface Found {
  index: number;
  text: string;
}

/**
 * Dashes used to join words (section 10b): " -- ", "word--word", and a
 * spaced " - " that isn't a minus sign. CLI flags (`--network`) and code are fine.
 */
export function findWordDashes(text: string): Found[] {
  const masked = maskCode(text);
  const out: Found[] = [];
  for (const m of masked.matchAll(/(?<=\S) --? (?=\S)|(?<=[A-Za-z])--(?=[A-Za-z])/g)) {
    if (m[0] === ' - ' && isMinus(masked, m.index)) continue;
    out.push({ index: m.index, text: m[0] });
  }
  return out;
}

/** Prose arrows: ->, =>, <-, <->. Fine inside backticks. */
export function findArrows(text: string): Found[] {
  return [...maskCode(text).matchAll(/<->|<-(?!-)|->|=>/g)].map((m) => ({ index: m.index, text: m[0] }));
}

export interface DashFix {
  line: number;
  col: number;
  from: string;
  to: string;
}

/** Turns each dash between words into a comma, the same way the character table treats an em dash. */
export function fixWordDashes(text: string): { text: string; fixes: DashFix[] } {
  const found = findWordDashes(text);
  const fixes: DashFix[] = [];
  let out = text;
  for (const f of [...found].reverse()) {
    const before = out.slice(0, f.index);
    const after = out.slice(f.index + f.text.length);
    const to = /[,;:(]$/.test(before) ? ' ' : /^[,.;:)]/.test(after) ? '' : ', ';
    out = before + to + after;
    fixes.unshift({ ...lineCol(text, f.index), from: f.text, to });
  }
  return { text: out, fixes };
}
