import { describe, expect, it } from 'vitest';
import { guardEdit, protectedItems } from './guard';

const draft = (a: string, b: string) => guardEdit(a, b, { mode: 'draft' });

describe('protectedItems', () => {
  it('finds code, names, numbers, formulas, error types and list items', () => {
    const items = protectedItems(
      'Raise `ValueError` when N * mean(d) exceeds 315, per internal.PartialWriteError; retry on timeouts, throttling and 5xx.',
    ).map((p) => `${p.kind}:${p.text}`);
    expect(items).toEqual(
      expect.arrayContaining([
        'code:`ValueError`',
        'formula:N * mean(d)',
        'number:315',
        'name:internal.PartialWriteError',
        // The first item of a list keeps the short words before it: stricter, never looser.
        'list item:retry on timeouts',
        'list item:throttling',
        'name:5xx',
      ]),
    );
  });
});

describe('guardEdit', () => {
  it('rejects the arviz damage: every meaning token stays byte for byte (acceptance test 5)', () => {
    const before =
      'Use the exact PSIS inversion: compute N * mean(d) with `waic`, raise `ValueError` otherwise, and seed it with default 315.';
    expect(
      draft(
        before,
        'Use the approximate PSIS inversion: compute N * mean(d) with `waic`, raise `ValueError` otherwise, and seed it with default 315.',
      ),
    ).toEqual(['it removed a qualifier: exact (1 to 0)', 'it added a qualifier: approximate (0 to 1)']);
    expect(
      draft(
        before,
        'Use the exact PSIS inversion: compute Nmean(d) with `waic`, raise `ValueError` otherwise, and seed it with default 315.',
      )[0],
    ).toMatch(/lost the formula "N \* mean\(d\)"/);
    expect(
      draft(
        before,
        'Use the exact PSIS inversion: compute N * mean(d) with `WAIC`, raise `ValueError` otherwise, and seed it with default 315.',
      ),
    ).toEqual(expect.arrayContaining(['it lost the code `waic`']));
    expect(
      draft(
        before,
        'Use the exact PSIS inversion: compute N * mean(d) with `waic`, raise an error otherwise, and seed it with default 315.',
      ),
    ).toEqual(expect.arrayContaining(['it lost the code `ValueError`']));
    expect(
      draft(
        before,
        'Use the exact PSIS inversion: compute N * mean(d) with `waic`, raise `ValueError` otherwise, and seed it with default 300.',
      ),
    ).toEqual(['it lost the number "315"', 'it added the number "300", which isn\'t in your text']);
  });

  it('accepts the user’s own passing rewrites from Appendix B', () => {
    expect(
      draft(
        'Reject a metric that produces nothing writable, in batch formats too.',
        'Metrics which cannot be outputted should be rejected, in batch formats too.',
      ),
    ).toEqual([]);
    expect(draft('Never send an accepted metric again.', 'Accepted metrics will not be resent.')).toEqual([]);
    expect(
      draft(
        'Accept a metric only once everything made from it was delivered; a failover server list is one destination.',
        'Only accept metrics once all their derived outputs have been delivered; a failover server list counts as one destination.',
      ),
    ).toEqual([]);
    expect(draft('DC grids break a lot of pandapower.', "DC networks aren't handled correctly.")).toEqual([]);
  });

  it('rejects a dropped qualifier, a new promise and a swapped list item', () => {
    expect(draft('The 1D test runs on one-dimensional meshes too.', 'The 1D test runs on one-dimensional meshes.')).toEqual([
      'it removed a qualifier: too (1 to 0)',
    ]);
    expect(draft('Metrics are retained.', 'All metrics are always retained.')[0]).toMatch(/added a qualifier: universal/);
    expect(draft('It must reject them.', 'It can reject them.')).toEqual(['it added a qualifier: option (can, may, optional) (0 to 1)']);
    expect(draft('The diagnostic doesn’t check DC bus references.', 'The diagnostic checks DC bus references.')[0]).toMatch(
      /removed a qualifier: negation/,
    );
    expect(
      draft(
        'Temporary failures (network errors, timeouts, throttling) keep metrics.',
        'Temporary failures (network issues, timeouts, throttling) keep metrics.',
      ),
    ).toEqual(['it lost the list item "network errors"']);
  });

  it('rejects edits that add banned words, first person, punctuation or length', () => {
    expect(draft('It keeps the order.', 'It will ensure the order is kept.')).toContain('it added a banned word');
    expect(draft('It keeps the order.', 'We keep the order.')).toContain('it added a first person');
    expect(draft('It keeps the order.', 'Does it keep the order?')).toContain('it added a "!", "?" or "&"');
    // A real gemma3:27b edit: the comma became a semicolon, over the house limit of 2.
    expect(
      draft(
        'The runner treats a batch as all or nothing, a failure partway re-runs jobs.',
        'The runner treats a batch as all or nothing; a failure midway re-runs jobs.',
      ),
    ).toEqual(['it added a semicolon']);
    expect(
      draft('It keeps the order.', 'It keeps the order of every single item that it was ever handed by the caller in the first place.')[0],
    ).toMatch(/added a qualifier|grew/);
  });

  it('lets fix mode add a narrowing qualifier but never a universal one', () => {
    expect(guardEdit('Values are summed.', 'Values are summed only when every element is a number.', { mode: 'fix' })).toEqual([
      'it added a qualifier: universal (every, all, each, always, any) (0 to 1)',
    ]);
    expect(guardEdit('Values are summed.', 'Values are summed when the elements are numbers.', { mode: 'fix' })).toEqual([]);
  });
});
