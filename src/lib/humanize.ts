import { POLISH_SYSTEM, STRENGTHS, polishMessage, systemPrompt, userMessage, type Options } from './prompts';
import { cleanOutput, countWords, dashSnippets, findRobotic, splitChunks, tailOf } from './text';

/*
 * The humanizing steps, without any React or network code.
 * It talks to the AI through a `ChatFn`, so the page can pass the real
 * Ollama client and the tests can pass a fake one.
 */

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatRequest {
  messages: ChatMessage[];
  temperature: number;
  signal?: AbortSignal;
  /** Called while the answer streams in, with all the text so far. */
  onText?: (soFar: string) => void;
  /** A JSON schema the answer must follow (Ollama's structured outputs). */
  format?: object;
}

export type ChatFn = (req: ChatRequest) => Promise<string>;

/** One part of the text: the original, the new version, and how it joins the next part. */
export interface Part {
  before: string;
  after: string;
  sep: string;
}

export interface Progress {
  /** The part being written now (0-based) and how many there are. */
  part: number;
  parts: number;
  /** All the new text so far, including the part still being written. */
  output: string;
}

export interface RunHooks {
  signal?: AbortSignal;
  onProgress?: (p: Progress) => void;
}

export class EmptyAnswerError extends Error {
  constructor() {
    super('The AI model sent back an empty answer. Please try again.');
    this.name = 'EmptyAnswerError';
  }
}

/** Puts the parts back together: the originals (`before`) or the new versions (`after`). */
export function joinParts(parts: Part[], side: 'before' | 'after'): string {
  return parts.map((p, i) => p[side] + (i < parts.length - 1 ? p.sep : '')).join('');
}

/** Rewrites the text one part at a time. Long texts are split, so the model stays careful and you see progress. */
export async function humanize(input: string, options: Options, chat: ChatFn, hooks: RunHooks = {}): Promise<Part[]> {
  const parts: Part[] = splitChunks(input).map((c) => ({ before: c.text, after: '', sep: c.sep }));
  const system = systemPrompt(options);
  const temperature = STRENGTHS[options.strength].temperature;

  for (let i = 0; i < parts.length; i++) {
    const current = parts[i];
    const report = (after: string) =>
      hooks.onProgress?.({ part: i, parts: parts.length, output: joinParts([...parts.slice(0, i), { ...current, after }], 'after') });
    report('');
    const raw = await chat({
      messages: [
        { role: 'system', content: system },
        {
          role: 'user',
          content: userMessage(current.before, { index: i, count: parts.length, before: i ? tailOf(parts[i - 1].after) : '' }),
        },
      ],
      temperature,
      signal: hooks.signal,
      onText: (soFar) => report(cleanOutput(soFar, current.before)),
    });
    const after = cleanOutput(raw, current.before);
    if (!after) throw new EmptyAnswerError();
    parts[i] = { ...current, after };
  }
  return parts;
}

export interface Leftovers {
  phrases: string[];
  /** Each long dash with the words around it. */
  dashes: string[];
}

/** What still sounds robotic in a text: phrases from the list, and long dashes. */
export function leftovers(text: string): Leftovers {
  return { phrases: findRobotic(text).map((h) => h.text), dashes: dashSnippets(text) };
}

/**
 * A second, careful pass: in each part that still has robotic phrases or long
 * dashes, it asks the model to fix just those. If an answer looks wrong
 * (much shorter than the part), we keep the part as it was.
 */
export async function polish(parts: Part[], chat: ChatFn, hooks: RunHooks = {}): Promise<Part[]> {
  const out = parts.map((p) => ({ ...p }));
  const todo = out.map((p, i) => ({ i, left: leftovers(p.after) })).filter((t) => t.left.phrases.length || t.left.dashes.length);

  for (const { i, left } of todo) {
    const current = out[i];
    const report = (after: string) =>
      hooks.onProgress?.({
        part: i,
        parts: out.length,
        output: joinParts(
          out.map((p, k) => (k === i ? { ...p, after } : p)),
          'after',
        ),
      });
    const raw = await chat({
      messages: [
        { role: 'system', content: POLISH_SYSTEM },
        { role: 'user', content: polishMessage(current.after, left.phrases, left.dashes) },
      ],
      temperature: 0.3,
      signal: hooks.signal,
      onText: (soFar) => report(cleanOutput(soFar, current.after)),
    });
    const after = cleanOutput(raw, current.after);
    if (after && countWords(after) >= countWords(current.after) * 0.7) out[i] = { ...current, after };
    report(out[i].after);
  }
  return out;
}

/**
 * A rough time guess, so people know what to expect. A big local model writes
 * about 10 tokens a second, and English uses about 1.4 tokens per word.
 * Each part also needs a few seconds to read the instructions.
 */
export function estimateSeconds(words: number): number {
  const parts = Math.max(1, Math.ceil(words / 300));
  return Math.round(words * 0.14 + parts * 4);
}
