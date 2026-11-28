import { findNonAscii } from './ascii';
import { mapChecklist, type ChecklistMatch } from './checklist';
import { findArrows, findWordDashes, lineCol, unmatchedBackticks } from './code';
import { classifyEdit } from './edits';
import { estimateRequirements, type RequirementEstimate } from './requirements';
import {
  ACRONYMS,
  EMPHASIS_WORDS,
  MAX_COLONS,
  MAX_PARENS,
  MAX_SEMICOLONS,
  REQUIREMENTS_MAX,
  SENTENCE_WARN_WORDS,
  WORDS_MAX,
  WORDS_TARGET,
  type ModeId,
} from './rules';
import {
  findBadPunctuation,
  findBanned,
  findCaps,
  findColons,
  findFirstPerson,
  findGreetings,
  findHedges,
  findIssueRefs,
  findLabels,
  findLeakage,
  findLinks,
  findMarkdown,
  findNotJust,
  findPointers,
  findProseParens,
  findSemicolons,
  type Match,
} from './scan';
import { checkHeader, countWords, parseStatement, splitSentences } from './statement';

/*
 * The validator (section 12). It runs on the input (to report) and on the
 * output (to gate): output with a hard failure is never "final".
 */

export interface Issue {
  /** A short stable name, e.g. "non-ascii", "banned". */
  code: string;
  message: string;
  /** Position in the file (1-based), when there is one. */
  line?: number;
  col?: number;
}

export interface Validation {
  failures: Issue[];
  warnings: Issue[];
  words: number;
  requirements: RequirementEstimate;
  checklist: ChecklistMatch[];
}

export interface ValidateContext {
  /** The header the output must keep, exactly (from the input file). */
  originalHeader?: string[] | null;
  mode?: ModeId;
  /** Frozen mode: the body the output may only delete from (plus one new sentence or one fragment fix). */
  frozenBase?: string;
  checklist?: string[];
  /** A repo's own terms that look like banned words ("unlock" for a mutex). */
  allow?: string[];
}

const quote = (s: string, max = 60) => `"${s.length > max ? `${s.slice(0, max - 1)}…` : s}"`;

/** Checks a whole statement file. */
export function validateFile(file: string, ctx: ValidateContext = {}): Validation {
  const failures: Issue[] = [];
  const warnings: Issue[] = [];
  const fail = (code: string, message: string, pos?: { line: number; col: number }) =>
    failures.push(pos ? { code, message, line: pos.line, col: pos.col } : { code, message });
  const warn = (code: string, message: string, pos?: { line: number; col: number }) =>
    warnings.push(pos ? { code, message, line: pos.line, col: pos.col } : { code, message });

  /* Characters (section 10). */
  if (file.startsWith('\uFEFF')) fail('bom', 'The file starts with a byte-order mark (an invisible character).', { line: 1, col: 1 });
  const crLines = new Set<number>();
  for (const p of findNonAscii(file)) {
    if (p.index === 0 && p.char === '\uFEFF') continue;
    if (p.char === '\r') crLines.add(p.line);
    else if (p.char === '\t') fail('tab', 'Tab character. Use a space.', p);
    else if (p.name === 'control character') fail('control', `Control character ${p.code}.`, p);
    else
      fail(
        'non-ascii',
        `${/[\p{L}\p{N}\p{P}\p{S}]/u.test(p.char) ? `"${p.char}"` : 'An invisible character'} (${p.code}, ${p.name}) isn't plain ASCII.`,
        p,
      );
  }
  if (crLines.size)
    fail(
      'cr',
      `Windows line endings (CR) on ${crLines.size === 1 ? 'line' : 'lines'} ${[...crLines].slice(0, 8).join(', ')}. Use LF only.`,
    );

  const text = file.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  text.split('\n').forEach((l, i) => {
    if (/ +$/.test(l))
      fail('trailing-space', 'Trailing spaces at the end of the line.', { line: i + 1, col: l.replace(/ +$/, '').length + 1 });
  });
  if (!text.endsWith('\n')) fail('final-newline', 'The file must end with exactly one newline, and this one has none.');
  else if (/\n\s*\n$/.test(text)) fail('final-newline', 'The file must end with exactly one newline, and this one ends with blank lines.');

  /* Header (section 5). */
  const st = parseStatement(text);
  const head = checkHeader(st.header);
  head.failures.forEach((m) => fail('header', m));
  head.warnings.forEach((m) => warn('header', m));
  if (ctx.originalHeader !== undefined && JSON.stringify(ctx.originalHeader) !== JSON.stringify(st.header)) {
    fail('header-changed', 'The header is not the same as in your file. It must be copied byte for byte.');
  }
  if (st.header && st.body.trim() && st.blankLines !== 1) {
    fail('header-blank', `There must be exactly one blank line after the header; there are ${st.blankLines}.`, {
      line: st.header.length + 1,
      col: 1,
    });
  }

  /* Body format (section 10b). */
  const body = st.body.replace(/\n+$/, '');
  const at = (index: number) => {
    const p = lineCol(body, index);
    return { line: p.line + st.bodyLine - 1, col: p.col };
  };
  const each = (code: string, found: Match[], message: (m: Match) => string, warning = false) => {
    for (const m of found) (warning ? warn : fail)(code, message(m), at(m.index));
  };

  if (!body.trim()) fail('empty', 'The body is empty.');
  const lines = body.split('\n');
  let index = 0;
  let blankRun = 0;
  lines.forEach((l, i) => {
    if (l.trim() === '') {
      if (++blankRun === 2) fail('blank-lines', 'More than one blank line between paragraphs.', at(index));
    } else {
      if (i > 0 && lines[i - 1].trim() !== '')
        fail('hard-wrap', 'A line break inside a paragraph. Each paragraph must be one line.', at(index));
      if (/^\s+/.test(l)) fail('indent', 'The line is indented.', at(index));
      blankRun = 0;
    }
    index += l.length + 1;
  });

  each('markdown', findMarkdown(body), (m) => `Markdown or HTML (${m.label}): ${quote(m.text)}.`);
  each('arrow', findArrows(body), (m) => `Prose arrow ${quote(m.text)}. Use words ("to", "becomes"), or put code in backticks.`);
  each('dash', findWordDashes(body), (m) => `A dash between words (${quote(m.text)}). Use a comma, a period or parentheses.`);
  each('punctuation', findBadPunctuation(body), (m) => `${quote(m.text)} isn't allowed in the body.`);
  each('link', findLinks(body), (m) => `A link in the body: ${quote(m.text)}. The only URL belongs in the header.`);
  each('issue-ref', findIssueRefs(body), (m) => `An issue or PR number: ${quote(m.text)}.`);
  each('first-person', findFirstPerson(body), (m) => `First person: ${quote(m.text)}.`);
  each('greeting', findGreetings(body), (m) => `A greeting or sign-off: ${quote(m.text)}.`);
  each('leakage', findLeakage(body), (m) => `Test leakage: ${quote(m.text)}. Don't name tests, test files or fixtures.`);
  each('banned', findBanned(body, ctx.allow), (m) => `Banned word ${quote(m.text)}: ${m.tip}.`);
  each('label', findLabels(body), (m) => `A label like ${quote(m.text)}. Write it as a plain sentence.`);
  each('structure', findNotJust(body), (m) => `"Not just X, but Y" structure: ${quote(m.text)}.`);

  /* Length and requirements (section 6). */
  const words = countWords(body);
  if (words > WORDS_MAX)
    fail('words', `${words} words. The body must be ${WORDS_MAX} words or fewer (about ${WORDS_TARGET} is the target).`);
  else if (words > WORDS_TARGET) warn('words', `${words} words. More than ${WORDS_TARGET} is close to the ${WORDS_MAX}-word limit.`);
  const requirements = estimateRequirements(body);
  if (requirements.count > REQUIREMENTS_MAX) {
    warn(
      'requirements',
      `About ${requirements.count} requirements (the limit is about ${REQUIREMENTS_MAX}). Rewording won't lower this; see the suggestions.`,
    );
  }

  /* Frozen mode (section 3). */
  if (ctx.mode === 'frozen' && ctx.frozenBase !== undefined) {
    const shape = classifyEdit(ctx.frozenBase, body);
    if (!shape.ok) fail('frozen', `Frozen mode: ${shape.reason}`);
  }

  /* The fact checklist (section 3). */
  const checklist = ctx.checklist?.length ? mapChecklist(ctx.checklist, body) : [];
  for (const m of checklist) if (!m.mapped) fail('checklist', `No sentence covers this checklist line: ${quote(m.line, 80)}.`);

  /* Warnings. */
  for (const s of splitSentences(body)) {
    const n = countWords(s.text);
    if (n > SENTENCE_WARN_WORDS) warn('long-sentence', `A ${n}-word sentence: ${quote(s.text)}.`, at(body.indexOf(s.text)));
  }
  const colons = findColons(body).length;
  const semis = findSemicolons(body).length;
  const parens = findProseParens(body).length;
  if (colons > MAX_COLONS) warn('colons', `${colons} colons (the house limit is ${MAX_COLONS}).`);
  if (semis > MAX_SEMICOLONS) warn('semicolons', `${semis} semicolons (the house limit is ${MAX_SEMICOLONS}).`);
  if (parens > MAX_PARENS) warn('parens', `${parens} parenthesized groups outside formulas (the house limit is ${MAX_PARENS}).`);
  each('caps', findCaps(body, ACRONYMS, EMPHASIS_WORDS), (m) => `${quote(m.text)} in capitals. Don't use caps for emphasis.`, true);
  const ticks = unmatchedBackticks(body);
  if (ticks) warn('backticks', `${ticks} backtick${ticks === 1 ? '' : 's'} without a partner.`);
  each('hedge', findHedges(body), (m) => `A hedge: ${quote(m.text)}. State the rule plainly.`, true);
  each(
    'pointer',
    findPointers(body),
    (m) => `A pointer to a document the solver can't read: ${quote(m.text)}. State the rule inline.`,
    true,
  );
  const bothEither = (body.match(/\b(?:both|either)\b/gi) ?? []).length;
  if (bothEither >= 3) warn('both-either', `"both" or "either" ${bothEither} times. Repeated, it reads as a pattern.`);

  return { failures, warnings, words, requirements, checklist };
}
