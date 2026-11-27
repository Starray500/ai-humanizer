import { describe, expect, it } from 'vitest';
import { clock, formatDuration, formatWhen, preview } from './format';

describe('format', () => {
  it('formats durations and clocks', () => {
    expect(formatDuration(40)).toBe('40 s');
    expect(formatDuration(120)).toBe('2 min');
    expect(formatDuration(75)).toBe('1 min 15 s');
    expect(clock(75)).toBe('1:15');
  });

  it('formats dates relative to today', () => {
    const now = new Date(2026, 10, 27, 20, 0);
    expect(formatWhen(new Date(2026, 10, 27, 18, 40).toISOString(), now)).toBe('Today, 18:40');
    expect(formatWhen(new Date(2026, 10, 26, 9, 5).toISOString(), now)).toBe('Yesterday, 09:05');
    expect(formatWhen(new Date(2026, 10, 20, 9, 5).toISOString(), now)).toBe('20 Nov, 09:05');
    expect(formatWhen('not a date', now)).toBe('');
  });

  it('makes a short preview', () => {
    expect(preview('## Title\n\nSome   text here', 12)).toBe('Title Some…');
  });
});
