import { describe, expect, it } from 'vitest';
import { changeShare, diffText, diffWords } from './diff';

const render = (ops: ReturnType<typeof diffWords>) =>
  ops.map((o) => (o.op === 'same' ? o.text : o.op === 'del' ? `[-${o.text}]` : `[+${o.text}]`)).join('');

describe('diffWords', () => {
  it('shows nothing changed for the same text', () => {
    expect(diffWords('We grew fast.', 'We grew fast.')).toEqual([{ op: 'same', text: 'We grew fast.' }]);
  });

  it('marks replaced words, removed first then added', () => {
    expect(render(diffWords('We leverage robust tools.', 'We use strong tools.'))).toBe('We [-leverage robust][+use strong] tools.');
  });

  it('marks added and removed words', () => {
    expect(render(diffWords('It is very good.', 'It is good.'))).toBe('It is [-very ]good.');
    expect(render(diffWords('It is good.', 'It is really good.'))).toBe('It is [+really ]good.');
  });

  it('treats spacing changes as no change', () => {
    expect(diffWords('a  b', 'a b').every((o) => o.op === 'same')).toBe(true);
  });

  it('can rebuild both texts from the diff', () => {
    const a = 'In today’s world, teams must navigate many challenges.';
    const b = 'Teams face many challenges today.';
    const ops = diffWords(a, b);
    expect(
      ops
        .filter((o) => o.op !== 'add')
        .map((o) => o.text)
        .join(''),
    ).toBe(a);
    expect(
      ops
        .filter((o) => o.op !== 'del')
        .map((o) => o.text)
        .join(''),
    ).toBe(b);
  });
});

describe('diffText', () => {
  it('compares paragraph by paragraph when the paragraphs line up', () => {
    const ops = diffText('One two.\n\nThree four.', 'One 2.\n\nThree four.');
    expect(render(ops)).toBe('One [-two][+2].\n\nThree four.');
  });
});

describe('changeShare', () => {
  it('is the share of original words that changed', () => {
    expect(changeShare(diffWords('a b c d', 'a b c d'))).toBe(0);
    expect(changeShare(diffWords('a b c d', 'a b x y'))).toBe(0.5);
  });
});
