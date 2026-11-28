import { describe, expect, it } from 'vitest';
import { fileOf, HEADER, PANDAPOWER_V7, SFEPY_R6, TELEGRAF_V4 } from './fixtures';
import { validateFile } from './validate';

const codes = (file: string, ctx = {}) => validateFile(file, ctx).failures.map((f) => f.code);
const warnCodes = (file: string) => validateFile(file).warnings.map((w) => w.code);
const body = (b: string) => codes(fileOf(b));

describe('validateFile', () => {
  it('gives the three passing bodies no hard failure (acceptance test 1)', () => {
    for (const b of [TELEGRAF_V4, PANDAPOWER_V7, SFEPY_R6]) expect(validateFile(fileOf(b)).failures).toEqual([]);
  });

  it('only warns about pandapower v7 being over 150 words', () => {
    expect(warnCodes(fileOf(PANDAPOWER_V7))).toEqual(['words']);
    expect(warnCodes(fileOf(TELEGRAF_V4))).toEqual([]);
    expect(warnCodes(fileOf(SFEPY_R6))).toEqual([]);
  });

  it("doesn't flag minus signs in formulas or acronyms (calibration traps)", () => {
    const arviz =
      'The estimate is N * mean(d), and the weight is 1 - m/N with Nmean(lpd - e) per observation. PSIS-LOO, HTTP and DC stay as they are.';
    expect(body(arviz)).toEqual([]);
    expect(warnCodes(fileOf(arviz))).not.toContain('caps');
  });

  it('fails characters, line endings, spacing and the final newline', () => {
    expect(body('It works — mostly.')).toEqual(['non-ascii']);
    expect(codes(`\uFEFF${fileOf('Fine.')}`)).toContain('bom');
    expect(codes(fileOf('Fine.').replace(/\n/g, '\r\n'))).toContain('cr');
    expect(body('Fine.\tTabbed.')).toContain('tab');
    expect(body('Trailing. ')).toContain('trailing-space');
    expect(codes(fileOf('Fine.').trimEnd())).toContain('final-newline');
    expect(codes(`${fileOf('Fine.')}\n`)).toContain('final-newline');
  });

  it('fails a missing or changed header and a missing blank line (acceptance test 7)', () => {
    expect(codes('Just a body.\n')).toContain('header');
    const changed = fileOf('Fine.', [...HEADER.slice(0, 2), 'Title: Something else', HEADER[3]]);
    expect(codes(changed, { originalHeader: HEADER })).toContain('header-changed');
    expect(codes(fileOf('Fine.'), { originalHeader: HEADER })).not.toContain('header-changed');
    expect(codes(`${HEADER.join('\n')}\n\n\nFine.\n`)).toContain('header-blank');
  });

  it('fails hard-wrapped paragraphs and extra blank lines', () => {
    expect(body('One line\nwrapped.')).toContain('hard-wrap');
    expect(body('One.\n\n\nTwo.')).toContain('blank-lines');
    expect(body('One.\n\nTwo.')).toEqual([]);
  });

  it('fails Markdown, arrows, dashes, "!", "?" and "&"', () => {
    expect(body('**Bold** text.')).toContain('markdown');
    expect(body('- a list item.')).toContain('markdown');
    expect(body('A [link](x) here.')).toContain('markdown');
    expect(body('A maps -> B.')).toContain('arrow');
    expect(body('It works - mostly.')).toContain('dash');
    expect(body('It works -- mostly.')).toContain('dash');
    expect(body('Really! Why? Cats & dogs.')).toEqual(['punctuation', 'punctuation', 'punctuation']);
    expect(body('Use `a -> b`, `--network` and `x != y`.')).toEqual([]);
  });

  it('fails links, issue numbers, first person, greetings and test leakage', () => {
    expect(body('See https://example.com for it.')).toContain('link');
    expect(body('This was reported in #123.')).toContain('issue-ref');
    expect(body('We want it fixed.')).toContain('first-person');
    expect(body('I want it fixed.')).toContain('first-person');
    expect(body('Times are in 10 us and the US format.')).toEqual([]);
    expect(body('Hi, the parser fails.')).toContain('greeting');
    expect(body('The tests check `test_parse_empty`.')).toEqual(['leakage', 'leakage']);
  });

  it('fails banned words outside code, but not identifiers or allowed terms', () => {
    expect(body('It should ensure a robust result.')).toEqual(['banned', 'banned']);
    expect(body('Call `ensure()` and robust_fit, then foo.robust.')).toEqual([]);
    expect(codes(fileOf('The mutex must unlock on exit.'), { allow: ['unlock'] })).toEqual([]);
    expect(body('The mutex must unlock on exit.')).toEqual(['banned']);
  });

  it('fails a body over 160 words and warns from 151', () => {
    expect(body(Array(161).fill('word').join(' ') + '.')).toContain('words');
    expect(validateFile(fileOf(Array(155).fill('word').join(' ') + '.')).warnings.map((w) => w.code)).toContain('words');
  });

  it('fails frozen-mode output that rewords instead of deleting', () => {
    const base = 'Metrics are kept. Accepted metrics will not be resent.';
    expect(codes(fileOf('Accepted metrics will not be resent.'), { mode: 'frozen', frozenBase: base })).toEqual([]);
    expect(codes(fileOf('Metrics stay. Accepted metrics are never resent.'), { mode: 'frozen', frozenBase: base })).toContain('frozen');
  });

  it('fails when a checklist line has no matching sentence', () => {
    const file = fileOf(TELEGRAF_V4);
    expect(codes(file, { checklist: ['accepted metrics are not resent', 'a failover server list counts as one destination'] })).toEqual([]);
    expect(codes(file, { checklist: ['metrics are compressed with gzip before sending'] })).toEqual(['checklist']);
  });

  it('warns about caps, colons, long sentences and unmatched backticks', () => {
    const w = warnCodes(fileOf('Values MUST be kept: a: b: c. One `tick here.'));
    expect(w).toEqual(expect.arrayContaining(['caps', 'colons', 'backticks']));
    expect(warnCodes(fileOf(`${Array(55).fill('word').join(' ')}.`))).toContain('long-sentence');
  });

  it('reports positions as file lines and columns', () => {
    const f = validateFile(fileOf('Fine here. It works — mostly.')).failures[0];
    expect(f).toMatchObject({ code: 'non-ascii', line: 6, col: 21 });
  });
});
