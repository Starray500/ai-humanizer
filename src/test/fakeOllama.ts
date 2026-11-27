import { vi } from 'vitest';

/** A Response whose body streams these lines, one chunk at a time, like Ollama's /api/chat. */
export function streamResponse(lines: string[], status = 200): Response {
  const enc = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(ctrl) {
      for (const l of lines) ctrl.enqueue(enc.encode(l));
      ctrl.close();
    },
  });
  return new Response(body, { status, headers: { 'Content-Type': 'application/x-ndjson' } });
}

/** Ollama's streamed answer for a text, split into small pieces. */
export const ndjson = (text: string): string[] => {
  const pieces = text.match(/.{1,7}/gs) ?? [];
  return [
    ...pieces.map((p) => JSON.stringify({ message: { role: 'assistant', content: p }, done: false }) + '\n'),
    JSON.stringify({ done: true }) + '\n',
  ];
};

interface FakeOptions {
  models?: string[];
  /** The rewrite the fake model "writes", from the text it was sent. */
  write?: (text: string) => string;
  down?: boolean;
}

/** Replaces fetch with a fake Ollama server. Returns the mock, so tests can look at the requests. */
export function fakeOllama({ models = ['gemma3:27b', 'nomic-embed-text:latest'], write = (t) => t, down = false }: FakeOptions = {}) {
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    if (down) throw new TypeError('Failed to fetch');
    const url = String(input);
    if (url.endsWith('/api/tags')) return Response.json({ models: models.map((name) => ({ name })) });
    if (url.endsWith('/api/chat')) {
      const body = JSON.parse(String(init?.body)) as { stream: boolean; messages: { content: string }[] };
      if (!body.stream) return Response.json({ message: { content: 'H' }, done: true }); // the warm-up
      const text = /<text>\n([\s\S]*)\n<\/text>/.exec(body.messages[1].content)?.[1] ?? '';
      return streamResponse(ndjson(write(text)));
    }
    return new Response('not found', { status: 404 });
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}
