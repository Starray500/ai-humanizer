import { afterEach, describe, expect, it, vi } from 'vitest';
import { ndjson, streamResponse } from '../test/fakeOllama';
import { chatBody, chooseModel, createChat, isLocalUrl, listModels, OllamaError, readStream, toOllamaError } from './ollama';

afterEach(() => vi.unstubAllGlobals());

describe('chooseModel', () => {
  it('prefers the user’s choice when it is installed', () => {
    expect(chooseModel(['gemma3:4b', 'llama3:8b'], 'llama3:8b')).toBe('llama3:8b');
    expect(chooseModel(['gemma3:4b'], 'llama3:8b')).toBe('gemma3:4b');
  });
  it('otherwise picks the best known writer', () => {
    expect(chooseModel(['qwen3:4b-instruct', 'gemma3:4b', 'gemma3:27b'])).toBe('gemma3:27b');
    expect(chooseModel(['mistral'])).toBe('mistral');
    expect(chooseModel([])).toBeUndefined();
  });
});

describe('listModels', () => {
  it('lists chat models and leaves out embedding models', async () => {
    vi.stubGlobal('fetch', async () =>
      Response.json({
        models: [
          { name: 'gemma3:27b' },
          { name: 'nomic-embed-text:latest' },
          { model: 'qwen3:4b' },
          { name: 'x', details: { family: 'nomic-bert' } },
        ],
      }),
    );
    await expect(listModels('http://localhost:11434/')).resolves.toEqual(['gemma3:27b', 'qwen3:4b']);
  });
  it('says "down" when Ollama can’t be reached', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(listModels('http://localhost:11434')).rejects.toMatchObject({ code: 'down' });
  });
});

describe('chatBody', () => {
  it('turns off thinking for Qwen3 only', () => {
    expect(chatBody('qwen3:4b', [], 0.5)).toMatchObject({ think: false, stream: true, options: { num_ctx: 8192 } });
    expect(chatBody('gemma3:27b', [], 0.5)).not.toHaveProperty('think');
  });
});

describe('readStream', () => {
  it('joins the streamed pieces, even when a line is split across chunks', async () => {
    const lines = ndjson('Hello, world. This is a test.');
    const joined = lines.join('');
    const chunks = [joined.slice(0, 15), joined.slice(15, 40), joined.slice(40)]; // cuts lines in the middle
    const seen: string[] = [];
    const text = await readStream(streamResponse(chunks).body!, (t) => seen.push(t));
    expect(text).toBe('Hello, world. This is a test.');
    expect(seen.at(-1)).toBe(text);
    expect(seen.length).toBeGreaterThan(1);
  });

  it('throws the model’s error', async () => {
    await expect(readStream(streamResponse(['{"error":"model \\"x\\" not found"}\n']).body!)).rejects.toMatchObject({ code: 'nomodel' });
  });
});

describe('createChat', () => {
  it('posts to /api/chat and streams the answer', async () => {
    const fetchMock = vi.fn(async () => streamResponse(ndjson('We grew.')));
    vi.stubGlobal('fetch', fetchMock);
    const chat = createChat('http://localhost:11434/', 'gemma3:27b');
    await expect(chat({ messages: [{ role: 'user', content: 'Hi' }], temperature: 0.4 })).resolves.toBe('We grew.');
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://localhost:11434/api/chat');
    expect(JSON.parse(String(init.body))).toMatchObject({ model: 'gemma3:27b', options: { temperature: 0.4 } });
  });

  it('reports a missing model', async () => {
    vi.stubGlobal('fetch', async () => new Response('model not found', { status: 404 }));
    await expect(createChat('http://localhost:11434', 'x')({ messages: [], temperature: 0 })).rejects.toMatchObject({ code: 'nomodel' });
  });
});

describe('errors and addresses', () => {
  it('names the kind of error', () => {
    expect(toOllamaError(new DOMException('x', 'TimeoutError')).code).toBe('timeout');
    expect(toOllamaError(new DOMException('x', 'AbortError')).code).toBe('cancelled');
    expect(toOllamaError(new TypeError('Failed to fetch')).code).toBe('down');
    const e = new OllamaError('model', 'boom');
    expect(toOllamaError(e)).toBe(e);
  });

  it('knows which addresses are on this computer', () => {
    expect(isLocalUrl('http://localhost:11434')).toBe(true);
    expect(isLocalUrl('http://127.0.0.1:11434/')).toBe(true);
    expect(isLocalUrl('http://192.168.1.20:11434')).toBe(false);
  });
});
