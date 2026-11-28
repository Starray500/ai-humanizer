import { describe, expect, it } from 'vitest';
import { applyOps, changePairs, classifyEdit, deleteAt, locate } from './edits';
import { TELEGRAF_V4 } from './fixtures';

describe('locate', () => {
  it('finds a fragment once, forgiving quotes and end punctuation', () => {
    expect(locate('It said "no" here.', 'It said “no” here')).toEqual({ index: 0, length: 17 });
    expect(locate('a b a b', 'a b')).toHaveProperty('error');
    expect(locate('abc', 'xyz')).toHaveProperty('error');
  });
});

describe('deleteAt', () => {
  it('tidies the seam after a deletion', () => {
    const del = (s: string, f: string) => deleteAt(s, s.indexOf(f), f.length);
    expect(del('One. Two. Three.', 'Two.')).toBe('One. Three.');
    expect(del('Kept, cut, kept.', 'cut')).toBe('Kept, kept.');
    expect(del('Done; the rest.', 'the rest')).toBe('Done.');
    expect(del('A value (a note) here.', 'a note')).toBe('A value here.');
    expect(del('Last one. Cut me.', 'Cut me.')).toBe('Last one.');
  });
});

describe('applyOps', () => {
  it('deletes only the failover clause and leaves everything else byte-identical (acceptance test 3)', () => {
    const r = applyOps(TELEGRAF_V4, [{ op: 'delete', text: '; a failover server list counts as one destination' }]);
    expect(r.errors).toEqual([]);
    expect(r.body).toBe(TELEGRAF_V4.replace('; a failover server list counts as one destination', ''));
    expect(r.body).toContain('have been delivered. For transient errors');
  });

  it('reports an edit it can’t place exactly, and skips it', () => {
    const r = applyOps('Keep this.', [{ op: 'delete', text: 'not here' }]);
    expect(r.body).toBe('Keep this.');
    expect(r.errors[0]).toMatch(/isn't in the text/);
  });

  it('inserts one sentence after the one named', () => {
    expect(applyOps('One. Two.', [{ op: 'insert', after: 'One.', text: 'New one.' }]).body).toBe('One. New one. Two.');
  });
});

describe('classifyEdit', () => {
  const base = 'Metrics are kept. Accepted metrics will not be resent. Errors are logged.';
  it('allows deletions plus one insertion or one fragment fix', () => {
    expect(classifyEdit(base, base).ok).toBe(true);
    expect(classifyEdit(base, 'Metrics are kept. Errors are logged.')).toMatchObject({ ok: true, deletions: 1 });
    expect(classifyEdit(base, `${base} Retries use backoff.`)).toMatchObject({ ok: true, insertions: 1 });
    expect(classifyEdit(base, base.replace('logged', 'printed'))).toMatchObject({ ok: true, replacements: 1 });
  });

  it('rejects rewording in two places and long rewrites', () => {
    expect(classifyEdit(base, base.replace('kept', 'held').replace('logged', 'printed')).ok).toBe(false);
    expect(
      classifyEdit(base, 'Every metric is held until a destination confirms it, and accepted ones never go out again. Errors are logged.')
        .ok,
    ).toBe(false);
  });
});

describe('changePairs', () => {
  it('lists each change as an (old, new) pair', () => {
    expect(changePairs('Reject a metric now. Keep the rest.', 'Metrics should be rejected now. Keep the rest.')).toEqual([
      { old: 'Reject a metric', new: 'Metrics should be rejected' },
    ]);
    expect(changePairs(TELEGRAF_V4, TELEGRAF_V4.replace('; a failover server list counts as one destination', ''))).toEqual([
      { old: '; a failover server list counts as one destination', new: '' },
    ]);
  });
});
