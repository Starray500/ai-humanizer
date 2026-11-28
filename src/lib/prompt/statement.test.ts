import { describe, expect, it } from 'vitest';
import { PANDAPOWER_V7, SFEPY_R6, TELEGRAF_V4 } from './fixtures';
import { assemble, checkHeader, countWords, joinSentences, normalizeBody, parseStatement, splitSentences } from './statement';

describe('parseStatement', () => {
  it('splits the header from the body at the first blank line', () => {
    const st = parseStatement('URL: https://x.test/r\nCommit: abc1234\nTitle: T\nType: bugfix\n\nThe body.\n');
    expect(st.header).toEqual(['URL: https://x.test/r', 'Commit: abc1234', 'Title: T', 'Type: bugfix']);
    expect(st.blankLines).toBe(1);
    expect(st.body).toBe('The body.\n');
    expect(st.bodyLine).toBe(6);
  });

  it('counts extra blank lines after the header', () => {
    expect(parseStatement('Title: T\n\n\nBody.').blankLines).toBe(2);
  });

  it('treats a file without header fields as body only', () => {
    const st = parseStatement('Just a body. Nothing else.');
    expect(st.header).toBeNull();
    expect(st.body).toBe('Just a body. Nothing else.');
  });
});

describe('checkHeader', () => {
  it('accepts the current fields', () => {
    expect(checkHeader(['URL: https://x.test/r', 'Commit: 3f2a9c1', 'Title: Fix it', 'Type: feature'])).toEqual({
      failures: [],
      warnings: [],
    });
  });

  it('fails a missing header, missing fields and a wrong type', () => {
    expect(checkHeader(null).failures[0]).toMatch(/header is missing/);
    const r = checkHeader(['Title: Fix it', 'Type: chore']);
    expect(r.failures).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/no "Commit:"/),
        expect.stringMatching(/no "URL:"/),
        expect.stringMatching(/"Type: chore"/),
      ]),
    );
  });
});

describe('normalizeBody', () => {
  it('puts each paragraph on one line and removes extra spacing', () => {
    const r = normalizeBody('First line\nwrapped here.  Two spaces.   \n\n\n  Second paragraph.\n');
    expect(r.text).toBe('First line wrapped here. Two spaces.\n\nSecond paragraph.');
    expect(r.notes).toHaveLength(5);
  });

  it('leaves spacing inside code alone and leaves Markdown lines unwrapped', () => {
    expect(normalizeBody('Use `a  b` here.').text).toBe('Use `a  b` here.');
    expect(normalizeBody('- one\n- two').text).toBe('- one\n- two');
  });
});

describe('words and sentences', () => {
  it('counts words the way the archived table does', () => {
    expect([TELEGRAF_V4, PANDAPOWER_V7, SFEPY_R6].map(countWords)).toEqual([134, 157, 142]);
  });

  it('splits sentences without breaking code, abbreviations or identifiers', () => {
    expect(splitSentences(PANDAPOWER_V7)).toHaveLength(13);
    expect(splitSentences(TELEGRAF_V4)).toHaveLength(6);
    expect(splitSentences('Use e.g. `x.y` here. Then `runpp` runs. Done.').map((s) => s.text)).toEqual([
      'Use e.g. `x.y` here.',
      'Then `runpp` runs.',
      'Done.',
    ]);
  });

  it('gives the body back exactly when the sentences are joined', () => {
    for (const b of [TELEGRAF_V4, PANDAPOWER_V7, SFEPY_R6, 'One. Two.\n\nThree.']) expect(joinSentences(splitSentences(b))).toBe(b);
  });

  it('assembles header, one blank line, body and one final newline', () => {
    expect(assemble(['Title: T'], 'Body.\n\n')).toBe('Title: T\n\nBody.\n');
    expect(assemble(null, 'Body.')).toBe('Body.\n');
  });
});
