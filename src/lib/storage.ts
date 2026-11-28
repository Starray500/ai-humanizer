import { DEFAULT_OPTIONS, LENGTHS, SPELLINGS, STRENGTHS, STYLES, TONES, type Options, type StrengthId, type StyleId } from './prompts';
import type { Part } from './humanize';
import { MODES } from './prompt/rules';
import type { PromptInput } from './prompt/run';
import { DEFAULT_OLLAMA_URL, isValidUrl } from '../services/ollama';

/*
 * What the app saves in this browser (localStorage), and how to read it back
 * safely. Nothing is sent anywhere: your texts stay on this computer.
 */

export const KEYS = {
  settings: 'ai-humanizer-v1:settings',
  history: 'ai-humanizer-v1:history',
  draft: 'ai-humanizer-v1:draft',
  prompt: 'ai-humanizer-v1:prompt',
} as const;

/** The two tools: everyday text (reports, emails, articles) and Olympus task prompts. */
export type ToolId = 'text' | 'prompt';

export interface Settings {
  url: string;
  /** The model the user picked. Empty = choose the best one installed. */
  model: string;
  options: Options;
  tool: ToolId;
}

export const DEFAULT_SETTINGS: Settings = { url: DEFAULT_OLLAMA_URL, model: '', options: DEFAULT_OPTIONS, tool: 'text' };

export interface HistoryItem {
  id: string;
  /** ISO date and time. */
  date: string;
  style: StyleId;
  strength: StrengthId;
  model: string;
  seconds: number;
  /** The original and the new text, part by part (that's all we need to show both and the changes). */
  parts: Part[];
}

export const HISTORY_MAX = 25;

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const str = (x: unknown, fallback = ''): string => (typeof x === 'string' ? x : fallback);
/** The stored value if it's one of the table's keys, otherwise the fallback. */
const oneOf = <K extends string>(table: Record<K, unknown>, x: unknown, fallback: K): K =>
  typeof x === 'string' && Object.hasOwn(table, x) ? (x as K) : fallback;

export function reviveOptions(raw: unknown): Options {
  const o = isObject(raw) ? raw : {};
  const d = DEFAULT_OPTIONS;
  return {
    style: oneOf(STYLES, o.style, d.style),
    strength: oneOf(STRENGTHS, o.strength, d.strength),
    tone: oneOf(TONES, o.tone, d.tone),
    length: oneOf(LENGTHS, o.length, d.length),
    spelling: oneOf(SPELLINGS, o.spelling, d.spelling),
    voice: str(o.voice),
    rules: str(o.rules),
  };
}

export function reviveSettings(raw: unknown): Settings {
  const s = isObject(raw) ? raw : {};
  const url = str(s.url);
  return {
    url: isValidUrl(url) ? url : DEFAULT_OLLAMA_URL,
    model: str(s.model),
    options: reviveOptions(s.options),
    tool: s.tool === 'prompt' ? 'prompt' : 'text',
  };
}

/** Frozen is the default mode: rewriting a text that already passed is the costliest mistake. */
export const DEFAULT_PROMPT_INPUT: PromptInput = {
  file: '',
  mode: 'frozen',
  change: '',
  verdict: '',
  checklist: '',
  passing: '',
  allow: '',
};

export function revivePromptInput(raw: unknown): PromptInput {
  const o = isObject(raw) ? raw : {};
  return {
    file: str(o.file),
    mode: oneOf(MODES, o.mode, DEFAULT_PROMPT_INPUT.mode),
    change: str(o.change),
    verdict: str(o.verdict),
    checklist: str(o.checklist),
    passing: str(o.passing),
    allow: str(o.allow),
  };
}

function revivePart(raw: unknown): Part | null {
  if (!isObject(raw) || typeof raw.before !== 'string' || typeof raw.after !== 'string') return null;
  return { before: raw.before, after: raw.after, sep: str(raw.sep, '\n\n') };
}

export function reviveHistory(raw: unknown): HistoryItem[] {
  if (!Array.isArray(raw)) return [];
  const out: HistoryItem[] = [];
  for (const x of raw) {
    if (!isObject(x) || !Array.isArray(x.parts)) continue;
    const parts = x.parts.map(revivePart).filter((p): p is Part => p !== null);
    if (!parts.length) continue;
    out.push({
      id: str(x.id, `${out.length}-${str(x.date)}`),
      date: str(x.date),
      style: oneOf(STYLES, x.style, DEFAULT_OPTIONS.style),
      strength: oneOf(STRENGTHS, x.strength, DEFAULT_OPTIONS.strength),
      model: str(x.model),
      seconds: typeof x.seconds === 'number' && Number.isFinite(x.seconds) ? x.seconds : 0,
      parts,
    });
  }
  return out.slice(0, HISTORY_MAX);
}

export const reviveDraft = (raw: unknown): string => str(raw);

/** Adds a result to the top of the history and keeps the newest HISTORY_MAX. */
export const addToHistory = (list: HistoryItem[], item: HistoryItem): HistoryItem[] => [item, ...list].slice(0, HISTORY_MAX);

export const newId = (): string => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
