import { describe, expect, it } from 'vitest';
import { initialRun, runReducer } from './useHumanizer';

const parts = [{ before: 'a', after: 'b', sep: '\n\n' }];

describe('runReducer', () => {
  it('goes from writing to done', () => {
    let s = runReducer(initialRun, { type: 'start', phase: 'writing', startedAt: 1 });
    expect(s.phase).toBe('writing');
    s = runReducer(s, { type: 'progress', part: 0, parts: 2, output: 'Hel' });
    expect(s).toMatchObject({ live: 'Hel', partCount: 2 });
    s = runReducer(s, { type: 'finish', parts, seconds: 9 });
    expect(s).toMatchObject({ phase: 'done', parts, live: '', seconds: 9 });
  });

  it('keeps the last result when a new run is stopped', () => {
    const done = runReducer(initialRun, { type: 'load', parts, seconds: 3 });
    const running = runReducer(done, { type: 'start', phase: 'polishing', startedAt: 1 });
    expect(runReducer(running, { type: 'cancel' })).toMatchObject({ phase: 'done', parts });
    expect(runReducer(runReducer(initialRun, { type: 'start', phase: 'writing', startedAt: 1 }), { type: 'cancel' }).phase).toBe('idle');
  });

  it('remembers errors with their code', () => {
    const s = runReducer(initialRun, { type: 'fail', error: 'Failed to fetch', code: 'down' });
    expect(s).toMatchObject({ phase: 'error', error: 'Failed to fetch', errorCode: 'down' });
  });
});
