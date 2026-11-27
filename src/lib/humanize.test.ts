import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_OPTIONS } from './prompts';
import {
  EmptyAnswerError,
  estimateSeconds,
  humanize,
  joinParts,
  leftovers,
  polish,
  type ChatFn,
  type ChatRequest,
  type Part,
} from './humanize';

/** A fake AI: it streams its answer in two pieces, like Ollama does. */
function fakeChat(answer: (req: ChatRequest) => string): ChatFn & { calls: ChatRequest[] } {
  const calls: ChatRequest[] = [];
  const fn = async (req: ChatRequest) => {
    calls.push(req);
    const text = answer(req);
    req.onText?.(text.slice(0, 3));
    req.onText?.(text);
    return text;
  };
  return Object.assign(fn, { calls });
}

const textIn = (req: ChatRequest) => /<text>\n([\s\S]*)\n<\/text>/.exec(req.messages[1].content)?.[1] ?? '';

describe('humanize', () => {
  it('rewrites a short text in one request and cleans the answer', async () => {
    const chat = fakeChat(() => "Here's the new version:\n\nWe grew a lot.");
    const parts = await humanize('We experienced significant growth.', DEFAULT_OPTIONS, chat);
    expect(parts).toEqual([{ before: 'We experienced significant growth.', after: 'We grew a lot.', sep: '\n\n' }]);
    expect(chat.calls).toHaveLength(1);
    expect(chat.calls[0].temperature).toBe(0.65);
    expect(chat.calls[0].messages[0].role).toBe('system');
  });

  it('rewrites long texts part by part and reports progress', async () => {
    const para = (w: string) => Array.from({ length: 200 }, () => w).join(' ') + '.';
    const input = [para('a'), para('b')].join('\n\n');
    const chat = fakeChat((req) => textIn(req).toUpperCase());
    const onProgress = vi.fn();
    const parts = await humanize(input, DEFAULT_OPTIONS, chat, { onProgress });

    expect(parts).toHaveLength(2);
    expect(joinParts(parts, 'after')).toBe(input.toUpperCase());
    // The second request gets the end of the first answer as context.
    expect(chat.calls[1].messages[1].content).toMatch(/part 2 of 2/);
    expect(chat.calls[1].messages[1].content).toMatch(/<before>\nA A A/);
    expect(onProgress).toHaveBeenLastCalledWith({ part: 1, parts: 2, output: input.toUpperCase() });
  });

  it('fails clearly on an empty answer', async () => {
    await expect(
      humanize(
        'Hello there.',
        DEFAULT_OPTIONS,
        fakeChat(() => '  '),
      ),
    ).rejects.toBeInstanceOf(EmptyAnswerError);
  });

  it('stops when the request is cancelled', async () => {
    const chat: ChatFn = async () => {
      throw new DOMException('Stopped', 'AbortError');
    };
    await expect(humanize('Hello there.', DEFAULT_OPTIONS, chat)).rejects.toThrow('Stopped');
  });
});

describe('polish', () => {
  const parts: Part[] = [
    { before: 'x', after: 'This is crucial — really.', sep: '\n\n' },
    { before: 'y', after: 'This part is fine.', sep: '\n\n' },
  ];

  it('finds leftovers', () => {
    expect(leftovers(parts[0].after)).toEqual({ phrases: ['crucial'], dashes: ['This is crucial — really.'] });
    expect(leftovers(parts[1].after)).toEqual({ phrases: [], dashes: [] });
  });

  it('only sends the parts that need it', async () => {
    const chat = fakeChat(() => 'This is key, really.');
    const out = await polish(parts, chat);
    expect(chat.calls).toHaveLength(1);
    expect(chat.calls[0].temperature).toBe(0.3);
    expect(out[0].after).toBe('This is key, really.');
    expect(out[1]).toEqual(parts[1]);
  });

  it('keeps the part when the answer looks wrong (much shorter)', async () => {
    const out = await polish(
      parts,
      fakeChat(() => 'Key.'),
    );
    expect(out[0].after).toBe(parts[0].after);
  });
});

describe('estimateSeconds', () => {
  it('grows with the length', () => {
    expect(estimateSeconds(100)).toBeLessThan(estimateSeconds(1000));
    expect(estimateSeconds(300)).toBeGreaterThan(30);
  });
});
