import { describe, expect, it } from 'vitest';
import { DEFAULT_OPTIONS } from './prompts';
import { addToHistory, DEFAULT_SETTINGS, HISTORY_MAX, reviveHistory, reviveSettings, type HistoryItem } from './storage';

describe('reviveSettings', () => {
  it('uses the defaults for missing or broken data', () => {
    expect(reviveSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(reviveSettings('nonsense')).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps good fields and fixes bad ones one by one', () => {
    const s = reviveSettings({
      url: 'javascript:alert(1)',
      model: 'gemma3:4b',
      options: { style: 'email', strength: 'extreme', voice: 'Hi!', tone: 'toString' },
    });
    expect(s.url).toBe(DEFAULT_SETTINGS.url);
    expect(s.model).toBe('gemma3:4b');
    expect(s.options).toEqual({ ...DEFAULT_OPTIONS, style: 'email', voice: 'Hi!' });
  });
});

describe('history', () => {
  const item = (id: string): HistoryItem => ({
    id,
    date: '2026-11-27T10:00:00.000Z',
    style: 'report',
    strength: 'medium',
    model: 'gemma3:27b',
    seconds: 12,
    parts: [{ before: 'a', after: 'b', sep: '\n\n' }],
  });

  it('drops broken items', () => {
    expect(reviveHistory([item('1'), { id: '2', parts: [] }, { id: '3', parts: [{ before: 1 }] }, 'x'])).toEqual([item('1')]);
    expect(reviveHistory({})).toEqual([]);
  });

  it('adds new items on top and keeps the newest ones', () => {
    let list: HistoryItem[] = [];
    for (let i = 0; i < HISTORY_MAX + 3; i++) list = addToHistory(list, item(String(i)));
    expect(list).toHaveLength(HISTORY_MAX);
    expect(list[0].id).toBe(String(HISTORY_MAX + 2));
  });
});
