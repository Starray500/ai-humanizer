import { describe, expect, it } from 'vitest';
import type { ChatFn, ChatRequest } from '../humanize';
import { fileOf, HEADER, TELEGRAF_V2, TELEGRAF_V4 } from './fixtures';
import { needsModel, runPrompt, type PromptInput } from './run';

/** A fake AI: returns `answer(request)` as JSON, and remembers every request. */
function fakeChat(answer: (req: ChatRequest) => unknown) {
  const calls: ChatRequest[] = [];
  const chat: ChatFn = async (req) => {
    calls.push(req);
    const a = answer(req);
    return typeof a === 'string' ? a : JSON.stringify(a);
  };
  return { chat, calls };
}

/** The sentences the draft request sent, by id. */
const sentSentences = (req: ChatRequest): { id: number; text: string }[] =>
  JSON.parse(req.messages[1].content.slice(req.messages[1].content.indexOf('[')));

const input = (over: Partial<PromptInput> = {}): PromptInput => ({
  file: fileOf(TELEGRAF_V4),
  mode: 'frozen',
  change: '',
  verdict: '',
  checklist: '',
  passing: '',
  allow: '',
  ...over,
});

describe('frozen mode', () => {
  it('returns the file byte-identical when no edit is asked for, without the AI (acceptance test 2)', async () => {
    const r = await runPrompt(input(), null);
    expect(r.file).toBe(fileOf(TELEGRAF_V4));
    expect(r.final).toBe(true);
    expect(r.modelCalls).toBe(0);
    expect(r.changes).toEqual([]);
  });

  it('deletes only the failover clause (acceptance test 3)', async () => {
    const { chat, calls } = fakeChat(() => ({ edits: [{ op: 'delete', text: '; a failover server list counts as one destination' }] }));
    const r = await runPrompt(input({ change: 'delete the failover clause' }), chat);
    expect(r.file).toBe(fileOf(TELEGRAF_V4.replace('; a failover server list counts as one destination', '')));
    expect(r.changes).toEqual([{ old: '; a failover server list counts as one destination', new: '' }]);
    expect(r.final).toBe(true);
    expect(calls[0].messages[1].content).toContain('delete the failover clause');
    expect(calls[0].format).toBeDefined();
  });

  it('returns the body unchanged, and says why, when the edit goes beyond frozen limits', async () => {
    const { chat } = fakeChat(() => ({
      edits: [
        { op: 'replace', old: 'Accepted metrics will not be resent.', new: 'Accepted metrics are never resent.' },
        { op: 'replace', old: 'in batch formats too', new: 'also in batch formats' },
      ],
    }));
    const r = await runPrompt(input({ change: 'tighten the wording' }), chat);
    expect(r.after).toBe(TELEGRAF_V4);
    expect(r.notes.join(' ')).toMatch(/unchanged: the change needs 2 rewordings/);
  });

  it('reports too many requirements instead of deleting any (acceptance test 8)', async () => {
    const names = Array.from({ length: 42 }, (_, i) => `plugin_${i}`);
    const body = `Outputs should report partial writes. This applies to ${names.slice(0, -1).join(', ')} and ${names.at(-1)}.`;
    const r = await runPrompt(input({ file: fileOf(body) }), null);
    expect(r.after).toBe(body);
    expect(r.flags.join(' ')).toMatch(/About \d+ requirements.*nothing was deleted/);
    expect(r.flags.join(' ')).toMatch(/one rule plus exclusions/);
  });
});

describe('characters and format', () => {
  it('removes an em dash, a no-break space and a zero-width space, and reports them (acceptance test 9)', async () => {
    const r = await runPrompt(input({ file: fileOf('Outputs keep metrics—always. Retries​ wait.') }), null);
    expect(r.after).toBe('Outputs keep metrics, always. Retries wait.');
    expect(r.prepared.charFixes.map((f) => f.code)).toEqual(['U+2014', 'U+00A0', 'U+200B']);
    expect(r.inputCheck.failures.filter((f) => f.code === 'non-ascii')).toHaveLength(3);
    expect(r.outputCheck.failures).toEqual([]);
  });

  it('stops before any edit when a character is not in the table', async () => {
    const { chat, calls } = fakeChat(() => ({}));
    const r = await runPrompt(input({ mode: 'draft', file: fileOf('A body with ж in it.') }), chat);
    expect(calls).toHaveLength(0);
    expect(r.final).toBe(false);
    expect(r.notes[0]).toMatch(/Stopped before any edit/);
  });

  it('never changes the header, even when it has a problem', async () => {
    const header = [...HEADER.slice(0, 2), 'Title: Don’t resend metrics', HEADER[3]];
    const r = await runPrompt(input({ file: fileOf('Fine.', header) }), null);
    expect(r.file.split('\n').slice(0, 4)).toEqual(header);
    expect(r.outputCheck.failures.map((f) => f.code)).toEqual(['non-ascii']);
  });
});

describe('draft mode', () => {
  const V3: Record<number, string> = {
    1: 'Most outputs are all-or-nothing: unwritable metrics are still considered successfully written, and an error in a batch can re-transmit what was already output or discard what was not.',
    2: 'Metrics which cannot be outputted should be rejected, in batch formats too.',
    3: 'Only accept metrics once all their derived outputs have been delivered; a failover server list counts as one destination.',
    4: 'For transient errors (network issues, timeouts, throttling, 408, 429 and 5xx), affected metrics are retained; all other refusals, including failed items in a batch response, reject them.',
    5: 'Accepted metrics will not be resent.',
  };

  it('moves telegraf v2 toward v3 and keeps every name, status code and qualifier (acceptance test 6)', async () => {
    const { chat, calls } = fakeChat((req) => ({ sentences: sentSentences(req).map((s) => ({ id: s.id, text: V3[s.id] })) }));
    const r = await runPrompt(input({ mode: 'draft', file: fileOf(TELEGRAF_V2) }), chat);
    // Commands became statements.
    expect(r.after).not.toMatch(/Reject a metric|Never send/);
    expect(r.after).toContain('Metrics which cannot be outputted should be rejected, in batch formats too.');
    expect(r.after).toContain('Accepted metrics will not be resent.');
    // The sentence that swapped "network errors" for "network issues" was kept as it was.
    expect(r.kept).toHaveLength(1);
    expect(r.kept[0].reasons).toContain('it lost the list item "network errors"');
    for (const keep of ['408', '429', '5xx', 'network errors', 'too', 'Only accept metrics once', 'including'])
      expect(r.after).toContain(keep);
    // The AI was told which sentences are commands.
    expect(calls[0].messages[1].content).toContain('it is a command');
    expect(r.final).toBe(true);
  });

  it('keeps every sentence whose edit damages meaning (acceptance test 5)', async () => {
    const body =
      'Use the exact PSIS inversion. The estimate is `N * mean(d)` with lowercase `waic`. Raise `ValueError` for empty input. Sampling uses the seed argument, default 315.';
    const damage: Record<number, string> = {
      1: 'Use the approximate PSIS inversion.',
      2: 'The estimate is `Nmean(d)` with lowercase `WAIC`.',
      3: 'Raise an error for empty input.',
      4: 'Sampling uses the seed argument, default 42.',
    };
    const { chat } = fakeChat((req) => ({ sentences: sentSentences(req).map((s) => ({ id: s.id, text: damage[s.id] })) }));
    const r = await runPrompt(input({ mode: 'draft', file: fileOf(body) }), chat);
    expect(r.after).toBe(body);
    expect(r.kept).toHaveLength(4);
    for (const keep of ['exact', '`N * mean(d)`', '`ValueError`', 'default 315', '`waic`']) expect(r.after).toContain(keep);
  });

  it('runs frozen instead when the body is the one that last passed', async () => {
    const { chat, calls } = fakeChat(() => ({ sentences: [] }));
    const r = await runPrompt(input({ mode: 'draft', passing: TELEGRAF_V4 }), chat);
    expect(r.mode).toBe('frozen');
    expect(calls).toHaveLength(0);
    expect(r.file).toBe(fileOf(TELEGRAF_V4));
  });

  it('recognises the last passing body by its md5', async () => {
    const r = await runPrompt(input({ mode: 'draft', passing: '11ba1ba1e0ddb2edec2a3c3e9ed0f8bb' }), null).catch((e: Error) => e);
    // A wrong md5 doesn't match, so draft mode needs the AI.
    expect(r).toBeInstanceOf(Error);
  });
});

describe('fix mode', () => {
  it('deletes the fragments the necessary-information panel flagged', async () => {
    const body = 'The runner should report each task, however the task came to run. Failed tasks are retried once.';
    const { chat } = fakeChat(() => ({
      edits: [{ op: 'delete', text: ', however the task came to run', reason: 'necessary information' }],
    }));
    const r = await runPrompt(
      input({ mode: 'fix', file: fileOf(body), verdict: 'Only necessary information: FAIL\nMEDIUM "however the task came to run"' }),
      chat,
    );
    expect(r.after).toBe('The runner should report each task. Failed tasks are retried once.');
    expect(r.notes.join(' ')).toMatch(/Applied: delete/);
  });

  it('keeps a flagged clause that a checklist line needs', async () => {
    const body = 'Results are written to disk. The 1D case works on one-dimensional meshes too.';
    const { chat } = fakeChat(() => ({ edits: [{ op: 'delete', text: 'The 1D case works on one-dimensional meshes too.' }] }));
    const r = await runPrompt(
      input({
        mode: 'fix',
        file: fileOf(body),
        verdict: 'Only necessary information: LOW "on one-dimensional meshes too"',
        checklist: 'works on one-dimensional meshes',
      }),
      chat,
    );
    expect(r.after).toBe(body);
    expect(r.flags.join(' ')).toMatch(/Kept .*checklist line/);
  });

  it('skips a reframing edit that would lose a name', async () => {
    const body = 'The class is internal, so rename it to `InternalPort`.';
    const { chat } = fakeChat(() => ({
      edits: [{ op: 'replace', old: 'so rename it to `InternalPort`', new: 'so after this change it is internal' }],
    }));
    const r = await runPrompt(input({ mode: 'fix', file: fileOf(body), verdict: 'directive_list (major, presentationOnly)' }), chat);
    expect(r.after).toBe(body);
    expect(r.flags[0]).toMatch(/Skipped .*lost the code `InternalPort`/);
  });

  it('goes back to the last passing text after an AI-generated verdict', async () => {
    const edited = `${TELEGRAF_V4} Retries use exponential backoff with jitter for every destination.`;
    const r = await runPrompt(
      input({ mode: 'fix', file: fileOf(edited), verdict: 'ai_generated (major): too prescriptive', passing: TELEGRAF_V4 }),
      null,
    );
    expect(r.after).toBe(TELEGRAF_V4);
    expect(r.notes.join(' ')).toMatch(/Went back to the last passing text/);
  });

  it('needs no AI for a requirement-count verdict alone', () => {
    expect(needsModel({ mode: 'fix', change: '', verdict: 'requirementCount: Too many requirements' })).toBe(false);
    expect(needsModel({ mode: 'fix', change: '', verdict: 'ai_generated' })).toBe(true);
    expect(needsModel({ mode: 'frozen', change: '', verdict: '' })).toBe(false);
  });
});
