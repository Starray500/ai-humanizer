import { describe, expect, it } from 'vitest';
import { mapChecklist, parseChecklist } from './checklist';
import { fileOf, PANDAPOWER_V7, SFEPY_R6, TELEGRAF_V4 } from './fixtures';
import { md5 } from './md5';
import { estimateRequirements, findLists } from './requirements';
import { parseVerdict } from './verdict';
import { validateFile } from './validate';

describe('requirements (section 6)', () => {
  it('keeps the passing bodies at or under about 12', () => {
    expect([TELEGRAF_V4, PANDAPOWER_V7, SFEPY_R6].map((b) => estimateRequirements(b).count)).toEqual([12, 12, 8]);
  });

  it("doesn't count exclusion lists as targets", () => {
    const lists = findLists(TELEGRAF_V4);
    expect(lists.filter((l) => l.exclusion).map((l) => l.items.length)).toEqual([4, 14]);
  });

  it('reports a body with too many requirements and suggests a criterion, without deleting anything (acceptance test 8)', () => {
    const names = Array.from({ length: 42 }, (_, i) => `plugin_${i}`);
    const body = `Outputs should report partial writes. This applies to ${names.slice(0, -1).join(', ')} and ${names.at(-1)}. Accepted metrics will not be resent.`;
    const r = estimateRequirements(body);
    expect(r.count).toBeGreaterThan(40);
    expect(r.longLists[0].items).toHaveLength(42);
    expect(r.shortest.length).toBeGreaterThan(0);
    expect(validateFile(fileOf(body)).warnings.map((w) => w.code)).toContain('requirements');
  });
});

describe('checklist', () => {
  it('reads lines and maps each one to a sentence', () => {
    const lines = parseChecklist('- Accepted metrics are never resent\n2. a failover server list counts as one destination\n\n');
    expect(lines).toEqual(['Accepted metrics are never resent', 'a failover server list counts as one destination']);
    const map = mapChecklist(lines, TELEGRAF_V4);
    expect(map.every((m) => m.mapped)).toBe(true);
    expect(map[0].sentence).toBe('Accepted metrics will not be resent.');
  });

  it('needs the names and numbers in a line to be in the sentence', () => {
    const [m] = mapChecklist(['transient errors include 503 and 429'], TELEGRAF_V4);
    expect(m.mapped).toBe(false);
    expect(m.missing).toEqual(['503']);
  });
});

describe('md5', () => {
  it('matches the standard test vectors', () => {
    expect(md5('')).toBe('d41d8cd98f00b204e9800998ecf8427e');
    expect(md5('abc')).toBe('900150983cd24fb0d6963f7d28e17f72');
    expect(md5('The quick brown fox jumps over the lazy dog')).toBe('9e107d9d372bb6826bd81d3542a419d6');
    expect(md5('a'.repeat(1000))).toBe('cabe45dcc9ae5b66ba86600cca6b8ba8');
  });
});

describe('parseVerdict', () => {
  it('finds the failed checks and the quoted fragments', () => {
    const v = parseVerdict(
      'Task Prompt Quality: FAIL\nai_generated (major): "Constructed from an AI-detection window" fractionAi: 1.0\nrequirementCount (blocking): Too many requirements\nOnly necessary information:\nHIGH "however the task came to run"\nLOW "today\'s behaviour as it stands"',
    );
    expect(v.kinds).toEqual(['ai', 'requirements', 'necessary']);
    expect(v.fractionAi).toBe(1);
    expect(v.items.map((i) => i.priority)).toEqual(['HIGH', 'LOW']);
    expect(v.quotes).toContain('however the task came to run');
  });
});
