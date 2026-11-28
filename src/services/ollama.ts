import type { ChatFn, ChatMessage } from '../lib/humanize';

/*
 * The client for Ollama, the free program that runs the AI model on your own
 * computer. Nothing here leaves the computer: the page talks to
 * http://localhost:11434 directly.
 *
 * Ollama only answers websites it trusts. localhost is always trusted; the
 * GitHub Pages site must be added with OLLAMA_ORIGINS (see the help box).
 */

export const DEFAULT_OLLAMA_URL = 'http://localhost:11434';
/** How much text the model can see at once (tokens). Every request uses the same size, so Ollama never has to reload the model. */
const NUM_CTX = 8192;
/** Keep the model in memory for 30 minutes after the last request, so the next one starts fast. */
const KEEP_ALIVE = '30m';

export type OllamaErrorCode = 'down' | 'nomodel' | 'http' | 'model' | 'timeout' | 'cancelled';

export class OllamaError extends Error {
  readonly code: OllamaErrorCode;
  constructor(code: OllamaErrorCode, message: string) {
    super(message);
    this.name = 'OllamaError';
    this.code = code;
  }
}

export const cleanUrl = (url: string) => url.trim().replace(/\/+$/, '');
export const isValidUrl = (url: string) => /^https?:\/\/[^\s"'<>]+$/.test(url.trim());
export const isLocalUrl = (url: string) => /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/|$)/i.test(url.trim());

/** Turns any error from fetch or the stream into an OllamaError with a clear code. */
export function toOllamaError(e: unknown, signal?: AbortSignal): OllamaError {
  if (e instanceof OllamaError) return e;
  if (e instanceof DOMException && e.name === 'TimeoutError') return new OllamaError('timeout', 'Ollama took too long to answer.');
  if (signal?.aborted || (e instanceof DOMException && e.name === 'AbortError')) return new OllamaError('cancelled', 'Stopped.');
  return new OllamaError('down', e instanceof Error ? e.message : String(e));
}

/** fetch with a time limit. It also stops early if the caller aborts. */
export async function fetchWithTimeout(url: string, init: RequestInit = {}, ms = 5000, signal?: AbortSignal): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(new DOMException('Timed out', 'TimeoutError')), ms);
  const onAbort = () => ctrl.abort(signal?.reason);
  if (signal?.aborted) onAbort();
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

interface TagsResponse {
  models?: { name?: string; model?: string; details?: { family?: string } }[];
}

/** The installed chat models. Embedding models (they can't write) are left out. */
export async function listModels(baseUrl: string, signal?: AbortSignal): Promise<string[]> {
  let res: Response;
  try {
    res = await fetchWithTimeout(`${cleanUrl(baseUrl)}/api/tags`, {}, 5000, signal);
  } catch (e) {
    throw toOllamaError(e, signal);
  }
  if (!res.ok) throw new OllamaError('http', `Ollama answered ${res.status}.`);
  const data = (await res.json()) as TagsResponse;
  return (data.models ?? [])
    .filter((m) => !/bert/i.test(m.details?.family ?? ''))
    .map((m) => m.name ?? m.model ?? '')
    .filter((n) => n && !/embed|bge|minilm|rerank/i.test(n));
}

/** The user's choice if it's installed, otherwise the best writer we know. */
export function chooseModel(models: string[], preferred = ''): string | undefined {
  if (preferred && models.includes(preferred)) return preferred;
  const find = (re: RegExp) => models.find((n) => re.test(n));
  return find(/^gemma3:27b/i) ?? find(/^gemma3:12b/i) ?? find(/^gemma3/i) ?? find(/^qwen3.*instruct/i) ?? find(/^qwen3/i) ?? models[0];
}

/** The JSON body for /api/chat. */
export function chatBody(model: string, messages: ChatMessage[], temperature: number, stream = true, extra: Record<string, number> = {}) {
  return {
    model,
    messages,
    stream,
    keep_alive: KEEP_ALIVE,
    options: { temperature, top_p: 0.9, num_ctx: NUM_CTX, ...extra },
    // Qwen3 models "think" out loud before answering unless we turn it off. Other models don't know this option.
    ...(/^qwen3/i.test(model) ? { think: false } : {}),
  };
}

/**
 * Reads Ollama's streamed answer. It arrives as one JSON object per line:
 * {"message":{"content":"Hel"}} {"message":{"content":"lo"}} … {"done":true}
 */
export async function readStream(
  body: ReadableStream<Uint8Array>,
  onText?: (soFar: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let pending = '';
  let text = '';
  const handle = (line: string) => {
    if (!line.trim()) return;
    let data: { error?: unknown; message?: { content?: string } };
    try {
      data = JSON.parse(line) as typeof data;
    } catch {
      return;
    }
    if (data.error) throw new OllamaError(/not found/i.test(String(data.error)) ? 'nomodel' : 'model', String(data.error));
    const piece = data.message?.content;
    if (piece) {
      text += piece;
      onText?.(text);
    }
  };
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      pending += decoder.decode(value, { stream: true });
      let nl: number;
      while ((nl = pending.indexOf('\n')) >= 0) {
        handle(pending.slice(0, nl));
        pending = pending.slice(nl + 1);
      }
    }
    handle(pending + decoder.decode());
  } catch (e) {
    throw toOllamaError(e, signal);
  }
  return text;
}

/** A ChatFn that sends messages to a model in Ollama and streams the answer back. */
export function createChat(baseUrl: string, model: string): ChatFn {
  const url = `${cleanUrl(baseUrl)}/api/chat`;
  return async ({ messages, temperature, signal, onText, format }) => {
    let res: Response;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...chatBody(model, messages, temperature), ...(format ? { format } : {}) }),
        signal,
      });
    } catch (e) {
      throw toOllamaError(e, signal);
    }
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new OllamaError(res.status === 404 ? 'nomodel' : 'http', detail || `Ollama answered ${res.status}.`);
    }
    if (!res.body) throw new OllamaError('http', 'Ollama sent an empty answer.');
    return readStream(res.body, onText, signal);
  };
}

/**
 * Loads the model into memory before the first real request, and reads the
 * instructions once, so the first rewrite starts quickly. It asks for just one token.
 */
export async function warmUp(baseUrl: string, model: string, system: string, signal?: AbortSignal): Promise<void> {
  const messages: ChatMessage[] = [
    { role: 'system', content: system },
    { role: 'user', content: 'Rewrite this text:\n\n<text>\nHello.\n</text>' },
  ];
  const res = await fetchWithTimeout(
    `${cleanUrl(baseUrl)}/api/chat`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(chatBody(model, messages, 0.5, false, { num_predict: 1 })),
    },
    180_000,
    signal,
  );
  await res.text();
}
