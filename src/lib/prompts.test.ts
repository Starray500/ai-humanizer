import { describe, expect, it } from 'vitest';
import { DEFAULT_OPTIONS, POLISH_SYSTEM, polishMessage, systemPrompt, userMessage, VOICE_MAX_WORDS } from './prompts';

describe('systemPrompt', () => {
  it('includes the chosen style and strength', () => {
    const p = systemPrompt({ ...DEFAULT_OPTIONS, style: 'email', strength: 'light' });
    expect(p).toMatch(/email or work message/);
    expect(p).toMatch(/Edit lightly/);
    expect(p).not.toMatch(/MATCH MY VOICE/);
    expect(p).toMatch(/Reply with the rewritten text only/);
    expect(p.trim().endsWith('Every number and name from the text is still there.')).toBe(true); // the checklist comes last
  });

  it('is the same for the same options (so Ollama can reuse it)', () => {
    expect(systemPrompt(DEFAULT_OPTIONS)).toBe(systemPrompt({ ...DEFAULT_OPTIONS }));
  });

  it('adds the voice sample (cut to the word limit) and the user’s rules', () => {
    const voice = Array.from({ length: VOICE_MAX_WORDS + 50 }, (_, i) => `w${i}`).join(' ');
    const p = systemPrompt({ ...DEFAULT_OPTIONS, voice, rules: 'Say "customers".' });
    expect(p).toMatch(/MATCH MY VOICE/);
    expect(p).toContain(`w${VOICE_MAX_WORDS - 1}`);
    expect(p).not.toContain(`w${VOICE_MAX_WORDS}`);
    expect(p).toMatch(/MY RULES[^\n]*\nSay "customers"\./);
  });
});

describe('userMessage', () => {
  it('wraps a single text in tags', () => {
    expect(userMessage('Hello.')).toBe('Rewrite this text:\n\n<text>\nHello.\n</text>');
  });

  it('gives context for later parts of a long text', () => {
    const m = userMessage('Part two.', { index: 1, count: 3, before: 'End of part one.' });
    expect(m).toMatch(/part 2 of 3/);
    expect(m).toMatch(/<before>\nEnd of part one\.\n<\/before>/);
  });
});

describe('polish', () => {
  it('asks only for the listed fixes', () => {
    const m = polishMessage('Text.', ['Crucial', 'crucial', 'moreover'], ['tickets – a 14% rise']);
    expect(m).toMatch(/"crucial", "moreover"/);
    expect(m).toMatch(/Remove the long dash in each of these places: "tickets – a 14% rise"/);
    expect(m).toMatch(/Change nothing else/);
    expect(POLISH_SYSTEM).toMatch(/only the changes you are asked for/);
  });
});
