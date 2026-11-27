import { describe, expect, it } from 'vitest';
import {
  cleanOutput,
  countWords,
  stripEmphasis,
  dashSnippets,
  factsIn,
  findRobotic,
  groupHits,
  missingFacts,
  sentences,
  splitChunks,
  stats,
  tailOf,
  variety,
  varietyLabel,
} from './text';

describe('words and sentences', () => {
  it('counts words with apostrophes and hyphens as one word', () => {
    expect(countWords("We'll ship the follow-up on Monday.")).toBe(6);
    expect(countWords('')).toBe(0);
  });

  it('splits sentences but keeps abbreviations together', () => {
    expect(sentences('We met Dr. Okafor at 9. It went well! Did it?')).toEqual(['We met Dr. Okafor at 9.', 'It went well!', 'Did it?']);
  });

  it('leaves out headings, greetings and list labels', () => {
    const text = '## Results\n\nHi Sam,\n\nThe launch went well and sales are up.\n- Next steps\n- We hire two people in May.';
    expect(sentences(text)).toEqual(['The launch went well and sales are up.', 'We hire two people in May.']);
  });

  it('measures how much sentence lengths vary', () => {
    expect(variety([10, 10, 10])).toBeNull(); // too few sentences
    expect(variety([10, 10, 10, 10])).toBe(0);
    expect(varietyLabel(0.2)).toBe('Flat');
    expect(varietyLabel(0.6)).toBe('Good');
    expect(varietyLabel(null)).toBe('Too short to tell');
  });

  it('gives stats for a text', () => {
    const s = stats('It is important to note that we grew. Furthermore — sales rose. Teams worked hard. We are proud of everyone.');
    expect(s.sentences).toBe(4);
    expect(s.robotic).toBe(2);
    expect(s.dashes).toBe(1);
    expect(s.grade).toBeNull(); // under 30 words
  });
});

describe('findRobotic', () => {
  it('finds phrases in order, whole words only', () => {
    const hits = findRobotic('We leverage robust tools. Robustness is fine. Moreover, it is crucial.');
    expect(hits.map((h) => h.text)).toEqual(['leverage', 'robust', 'Moreover', 'crucial']);
    expect(hits[0].tip).toBe('use');
  });

  it('prefers the longer match when two overlap', () => {
    expect(findRobotic('In today’s fast-paced world, we ship.').map((h) => h.text)).toEqual(['In today’s fast-paced world']);
  });

  it('catches stock patterns', () => {
    const t = 'It is not only fast but also cheap. It’s not just a tool, it’s a partner. We can not only survive, but thrive.';
    expect(findRobotic(t).map((h) => h.text)).toEqual(['not only fast but also', 'It’s not just a tool, it’s', 'not only survive, but']);
  });

  it('groups hits by phrase, most frequent first', () => {
    const g = groupHits(findRobotic('Crucial. Moreover, crucial. CRUCIAL.'));
    expect(g[0]).toMatchObject({ text: 'crucial', count: 3 });
    expect(g[1]).toMatchObject({ text: 'moreover', count: 1 });
  });
});

describe('facts', () => {
  it('finds numbers and links, ignoring thousands separators', () => {
    const f = factsIn('We had 12,480 tickets (14%) — see https://example.com/report. Email me at a.b@example.org.');
    expect(f.numbers).toEqual(['12480', '14']);
    expect(f.links).toEqual(['https://example.com/report', 'a.b@example.org']);
  });

  it('reports what went missing', () => {
    expect(missingFacts('Budget: $48,500 for 2 weeks. www.acme.com', 'The budget is $48500 for two weeks.')).toEqual({
      numbers: ['2'],
      links: ['www.acme.com'],
    });
  });
});

describe('splitChunks', () => {
  const para = (n: number, word = 'word') => Array.from({ length: n }, () => word).join(' ') + '.';

  it('keeps a short text in one part', () => {
    expect(splitChunks('Hello there.\n\nSecond paragraph.')).toEqual([{ text: 'Hello there.\n\nSecond paragraph.', sep: '\n\n' }]);
    expect(splitChunks('  ')).toEqual([]);
  });

  it('splits long texts at paragraph breaks', () => {
    const text = [para(200), para(200), para(50)].join('\n\n');
    const parts = splitChunks(text, 300);
    expect(parts).toHaveLength(2);
    expect(countWords(parts[0].text)).toBe(200);
    expect(countWords(parts[1].text)).toBe(250);
  });

  it('keeps a heading with the paragraph under it', () => {
    const text = [para(250), '## Next steps', para(100)].join('\n\n');
    const parts = splitChunks(text, 300);
    expect(parts[1].text.startsWith('## Next steps')).toBe(true);
  });

  it('splits one very long paragraph between sentences, joined by a space', () => {
    const sentence = 'This is one sentence of ten words in a row. ';
    const text = sentence.repeat(60).trim(); // 600 words, no blank lines
    const parts = splitChunks(text, 300);
    expect(parts.length).toBe(2);
    expect(parts[0].sep).toBe(' ');
    expect(parts.map((p) => p.text).join(' ')).toBe(text);
  });
});

describe('dashSnippets', () => {
  it('quotes each long dash with a few words around it', () => {
    const t = 'This quarter, our team resolved 12,480 tickets – a 14% increase from Q2. It is here — for good.\nYears 2019–2021 are fine.';
    expect(dashSnippets(t)).toEqual(['team resolved 12,480 tickets – a 14% increase from Q2.', 'It is here — for good.']);
  });
});

describe('tailOf', () => {
  it('takes the last sentences up to a word limit', () => {
    expect(tailOf('One. Two two. Three three three.', 5)).toBe('Two two. Three three three.');
  });
});

describe('cleanOutput', () => {
  it('removes an intro line, tags and notes', () => {
    expect(cleanOutput("Here's the rewritten text:\n\n<text>\nHi Sam, thanks!\n</text>\n\nNote: I kept it short.")).toBe('Hi Sam, thanks!');
    expect(cleanOutput('Sure! Here is a more natural version:\n\nWe grew.')).toBe('We grew.');
  });

  it('removes a code fence and wrapping quotes', () => {
    expect(cleanOutput('```\nWe grew.\n```')).toBe('We grew.');
    expect(cleanOutput('"We grew a lot."', 'We grew significantly.')).toBe('We grew a lot.');
  });

  it('keeps straight quotes when the writer uses them', () => {
    expect(cleanOutput('I’m sure it’s “fine”.', "I'm sure")).toBe('I\'m sure it\'s "fine".');
    expect(cleanOutput('I’m sure.', 'I’m certain.')).toBe('I’m sure.');
  });

  it('removes bold and italics the writer didn’t use, and keeps them when they did', () => {
    expect(cleanOutput("It's less about *where* we work and **how**.", 'It is about where we work.')).toBe(
      "It's less about where we work and how.",
    );
    expect(cleanOutput('We *really* mean it.', 'We *truly* mean it.')).toBe('We *really* mean it.');
    expect(stripEmphasis('* item one\n* item two with user_id and 2*3*4')).toBe('* item one\n* item two with user_id and 2*3*4');
    expect(stripEmphasis('_Note_ this')).toBe('Note this');
  });

  it('does not eat real text that starts like an intro', () => {
    expect(cleanOutput('Okay team,\n\nWe ship on Friday.')).toBe('Okay team,\n\nWe ship on Friday.');
    expect(cleanOutput('Notes: bring laptops.', 'Notes: bring your laptops.')).toBe('Notes: bring laptops.');
  });
});
