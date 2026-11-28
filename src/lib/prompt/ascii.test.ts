import { describe, expect, it } from 'vitest';
import { findNonAscii, normalizeChars } from './ascii';

const clean = (s: string) => normalizeChars(s).text;

describe('normalizeChars (section 10a)', () => {
  it('replaces dashes: ranges get "-", dashes between words become commas', () => {
    expect(clean('works—mostly')).toBe('works, mostly');
    expect(clean('works — mostly')).toBe('works, mostly');
    expect(clean('works – mostly')).toBe('works, mostly');
    expect(clean('pages 3–5 and 3 – 5')).toBe('pages 3-5 and 3-5');
    expect(clean('Mann–Whitney')).toBe('Mann-Whitney');
    expect(clean('x − y, a‐b, a‑b, 2‒3')).toBe('x - y, a-b, a-b, 2-3');
    expect(clean('— a list item')).toBe('a list item');
    expect(clean('done—.')).toBe('done.');
  });

  it('straightens quotes, primes and guillemets', () => {
    expect(clean('“quoted” ‘single’ it’s „low‟ «guillemets» 5′ 6″')).toBe('"quoted" \'single\' it\'s "low" "guillemets" 5\' 6"');
  });

  it('keeps meaning in math: N² is N^2, never N2', () => {
    expect(clean('N²')).toBe('N^2');
    expect(clean('x⁻¹ and 10⁻³')).toBe('x^-1 and 10^-3');
    expect(clean('x₀ and a₁₂')).toBe('x_0 and a_12');
    expect(clean('a ≤ b ≥ c ≠ d')).toBe('a <= b >= c != d');
    expect(clean('x≈5')).toBe('x about 5');
    expect(clean('±1, ∞, √x, √(x+1)')).toBe('+/-1, inf, sqrt(x), sqrt(x+1)');
    expect(clean('3×3 matrix, a × b')).toBe('3x3 matrix, a * b');
    expect(clean('a·b and Ready · model')).toBe('a*b and Ready, model');
    expect(clean('½ and 1½')).toBe('1/2 and 1 1/2');
  });

  it('spells out Greek letters and units', () => {
    expect(clean('α = 0.5, λ, σ_x')).toBe('alpha = 0.5, lambda, sigma_x');
    expect(clean('Σ and Δ and 5 Ω')).toBe('sum and delta and 5 ohm');
    expect(clean('10 µs, 3µm, μ_0')).toBe('10 us, 3um, mu_0');
    expect(clean('20°C and 90°')).toBe('20 C and 90 degrees');
    expect(clean('5 Å, Ångström')).toBe('5 angstrom, Angstrom');
  });

  it('turns accented letters, ligatures and fullwidth forms into plain letters', () => {
    expect(clean('Schrödinger, Müller, façade, naïve, Straße')).toBe('Schrodinger, Muller, facade, naive, Strasse');
    expect(clean('ﬁle ﬂow')).toBe('file flow');
    expect(clean('（a）：b')).toBe('(a):b');
  });

  it('replaces symbols with words and deletes decorations, reporting each one', () => {
    const r = normalizeChars('§ 3, € 5, №1 © ✓ 😀 •');
    expect(r.text.replace(/ +/g, ' ').trim()).toBe('section 3, EUR 5, no. 1');
    const deleted = r.fixes.filter((f) => f.to === '');
    expect(deleted.map((f) => f.name)).toEqual(['copyright sign', 'check mark or status symbol', 'emoji or symbol', 'bullet']);
  });

  it('removes invisible characters and reports them (acceptance test 9)', () => {
    const r = normalizeChars('a—b c​d');
    expect(r.text).toBe('a, b cd');
    expect(r.fixes.map((f) => [f.code, f.name, f.to])).toEqual([
      ['U+2014', 'em dash', ', '],
      ['U+00A0', 'no-break space', ' '],
      ['U+200B', 'zero-width space', ''],
    ]);
    expect(r.fixes.filter((f) => f.invisible)).toHaveLength(2);
  });

  it('flags look-alike letters as suspicious', () => {
    const r = normalizeChars('pаssword'); // Cyrillic а
    expect(r.text).toBe('password');
    expect(r.fixes[0]).toMatchObject({ code: 'U+0430', suspicious: true });
    expect(clean('ΤΗΕ')).toBe('THE'); // Greek capitals inside Latin-looking text
  });

  it('reports a character it does not know, with its position, and keeps it', () => {
    const r = normalizeChars('ok\nsee ж here');
    expect(r.unknown).toEqual([{ index: 7, line: 2, col: 5, code: 'U+0436', char: 'ж', name: 'Cyrillic letter' }]);
    expect(r.text).toContain('ж');
  });

  it('changes CRLF to LF and tabs to spaces', () => {
    expect(clean('a\r\nb\rc\td')).toBe('a\nb\nc d');
  });

  it('never deletes a visible character without reporting it (acceptance test 4)', () => {
    // One of each glyph from the tables in section 10a.
    const seeded =
      '— – ‒ ― ‐ ‑ − ­ ‘ ’ ‚ ‛ “ ” „ ‟ « » ‹ › ′ ″ ʼ ´ … → ← ↑ ↓ ↔ ⇒ ⇐ ⇔ ⟶ ↦ ➜ ➔ ► ▶ • ‣ ◦ ▪ ● ∙ · × ÷ ≤ ≥ ≠ ≈ ≅ ≡ ± ∞ √ ∑ ∏ ∫ ∂ ∇ ∈ ∉ ∀ ∃ ∧ ∨ ¬ ⊂ ⊆ ∪ ∩ ∅ ² ³ ¹ ⁰ ⁹ ⁿ ₀ ₉ ½ ¼ ¾ ⅓ ' +
      'α β γ δ ε θ λ π σ ω Σ Δ Ω µ μ ° ℃ Å Ω § ¶ † ‡ © ® ™ № € £ ¥ ✓ ✔ ✗ ✘ ✅ ❌ ⚠ ★ ☆ 😀 ️ ─ │ ┌ ┐ └ ┘ ├ ┤ ┬ ┴ ┼ ═ ║ █ ▓ ▒ ░ ■ □ ▲ ▼ ◆ ○ ' +
      '                　 ​ ‌ ‍ ⁠ \uFEFF ‎ ‏ ‪ ‮ ⁦ ⁩ ⁡ ⁤ ᠎     \u0085 \t \u000B \u000C \r ' +
      'é è ü ö ñ ç ø å ß ﬁ ﬂ ﬀ ﬃ （ ） ， ： ； ！ ？ а е о р с х і';
    const r = normalizeChars(seeded);
    expect(r.unknown).toEqual([]);
    expect(findNonAscii(r.text)).toEqual([]);
    // Every non-ASCII character in the input has a fix: none disappeared silently.
    const nonAscii = findNonAscii(seeded).length;
    expect(r.fixes).toHaveLength(nonAscii);
    for (const f of r.fixes.filter((x) => x.to === '' && !x.invisible)) expect(f.name).not.toBe('');
  });
});
