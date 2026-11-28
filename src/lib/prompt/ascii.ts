/*
 * The ASCII rules (HUMANIZER_RULES.md, section 10a): every character outside
 * printable ASCII is mapped through an explicit table. No blanket folding
 * (NFKC, unidecode): that turns N² into N2 and drops µ and ×.
 *
 * - Visible characters are replaced, or deleted only where the table says so,
 *   and every change is reported with its position.
 * - Invisible characters are deleted and reported.
 * - Anything not in the table is left in place and reported as a problem, so
 *   the run stops instead of guessing.
 */

export interface CharFix {
  /** Position in the text that was cleaned (0-based index, 1-based line and column). */
  index: number;
  line: number;
  col: number;
  /** "U+2014" */
  code: string;
  char: string;
  name: string;
  /** What it became ('' = deleted). */
  to: string;
  invisible: boolean;
  /** A look-alike letter (Cyrillic "а" for "a"): maybe a trick to fool a detector. */
  suspicious?: boolean;
  /** The right replacement depends on the sentence (a dash, an arrow): read it again. */
  review?: boolean;
}

export interface CharProblem {
  index: number;
  line: number;
  col: number;
  code: string;
  char: string;
  name: string;
}

export const codeOf = (ch: string): string => `U+${ch.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`;

/* ---------- The table ---------- */

type Kind =
  | 'plain' // replace as is
  | 'word' // a word: add spaces so it doesn't glue to its neighbours
  | 'connective' // a dash used between words: a comma, or nothing at a line edge
  | 'bullet' // deleted, with the space after it at the start of a line
  | 'super' // superscript: ^2, and ^10 for a run
  | 'sub'; // subscript: _0

interface Entry {
  name: string;
  to: string;
  kind?: Kind;
  invisible?: boolean;
  suspicious?: boolean;
  review?: boolean;
}

const TABLE = new Map<string, Entry>();
const put = (chars: string, entry: Entry) => {
  for (const ch of chars) TABLE.set(ch, entry);
};
const cp = (...codes: number[]) => String.fromCodePoint(...codes);

// Dashes and hyphens. The en dash (U+2013) is handled in code: "3-5" in ranges, a comma between words.
put('‐', { name: 'hyphen', to: '-' });
put('‑', { name: 'non-breaking hyphen', to: '-' });
put('‒', { name: 'figure dash', to: '-' });
put('−', { name: 'minus sign', to: '-' });
put('﹣', { name: 'small hyphen-minus', to: '-' });
put('—', { name: 'em dash', to: ', ', kind: 'connective', review: true });
put('―', { name: 'horizontal bar', to: ', ', kind: 'connective', review: true });
put('⸺⸻', { name: 'long dash', to: ', ', kind: 'connective', review: true });
put('﹘', { name: 'small em dash', to: ', ', kind: 'connective', review: true });
put('­', { name: 'soft hyphen', to: '', invisible: true });

// Quotes and apostrophes.
put('‘’', { name: 'curly single quote', to: "'" });
put('‚‛', { name: 'low or reversed single quote', to: "'" });
put('“”', { name: 'curly double quote', to: '"' });
put('„‟', { name: 'low or reversed double quote', to: '"' });
put('«»‹›', { name: 'guillemet', to: '"' });
put('′', { name: 'prime', to: "'" });
put('″', { name: 'double prime', to: '"' });
put('ʼ', { name: 'modifier apostrophe', to: "'" });
put('´', { name: 'acute accent', to: "'" });

// Ellipsis, arrows and bullets.
put('…', { name: 'ellipsis', to: '...', review: true });
put('⋯', { name: 'midline ellipsis', to: '...', review: true });
put('→⟶⇒⟹↦➝', { name: 'arrow', to: 'to', kind: 'word', review: true });
put('←⟵⇐', { name: 'left arrow', to: 'from', kind: 'word', review: true });
put('↔⇔⟷⟺', { name: 'two-way arrow', to: 'to and from', kind: 'word', review: true });
put('↑', { name: 'up arrow', to: 'up', kind: 'word', review: true });
put('↓', { name: 'down arrow', to: 'down', kind: 'word', review: true });
put('➜➔►▶', { name: 'pointer arrow', to: '', kind: 'bullet' });
put('•‣◦▪●⁃', { name: 'bullet', to: '', kind: 'bullet' });

// Math. The middle dot, ×, √, µ, ° and Å are handled in code (they depend on their neighbours).
put('÷', { name: 'division sign', to: '/' });
put('∕', { name: 'division slash', to: '/' });
put('∗', { name: 'asterisk operator', to: '*' });
put('≤', { name: 'less-than or equal', to: '<=' });
put('≥', { name: 'greater-than or equal', to: '>=' });
put('≠', { name: 'not equal', to: '!=' });
put('≈≅', { name: 'approximately equal', to: 'about', kind: 'word', review: true });
put('≡', { name: 'identical to', to: '==' });
put('∼', { name: 'tilde operator', to: '~' });
put('±', { name: 'plus-minus', to: '+/-' });
put('∞', { name: 'infinity', to: 'inf', kind: 'word' });
put('∑', { name: 'sum sign', to: 'sum', kind: 'word', review: true });
put('∏', { name: 'product sign', to: 'prod', kind: 'word', review: true });
put('∫', { name: 'integral', to: 'integral', kind: 'word', review: true });
put('∂', { name: 'partial', to: 'd' });
put('∇', { name: 'nabla', to: 'grad', kind: 'word', review: true });
put('∈', { name: 'element of', to: 'in', kind: 'word' });
put('∉', { name: 'not an element of', to: 'not in', kind: 'word' });
put('∀', { name: 'for all', to: 'for every', kind: 'word', review: true });
put('∃', { name: 'there exists', to: 'there is', kind: 'word', review: true });
put('∧', { name: 'logical and', to: 'and', kind: 'word' });
put('∨', { name: 'logical or', to: 'or', kind: 'word' });
put('¬', { name: 'not sign', to: 'not', kind: 'word' });
put('⊂⊆', { name: 'subset', to: 'subset of', kind: 'word', review: true });
put('∪', { name: 'union', to: 'union', kind: 'word', review: true });
put('∩', { name: 'intersection', to: 'intersection', kind: 'word', review: true });
put('∅', { name: 'empty set', to: 'empty set', kind: 'word', review: true });

// Superscripts and subscripts.
const SUPERS: Record<string, string> = { '¹': '1', '²': '2', '³': '3', '⁰': '0', ⁱ: 'i', ⁿ: 'n' };
for (let d = 4; d <= 9; d++) SUPERS[cp(0x2070 + d)] = String(d);
Object.assign(SUPERS, { '⁺': '+', '⁻': '-', '⁼': '=', '⁽': '(', '⁾': ')' });
for (const [ch, to] of Object.entries(SUPERS)) put(ch, { name: 'superscript', to, kind: 'super' });
const SUBS: Record<string, string> = {};
for (let d = 0; d <= 9; d++) SUBS[cp(0x2080 + d)] = String(d);
'+-=()aeoxehklmnpst'.split('').forEach((c, i) => (SUBS[cp(0x208a + i)] = c));
for (const [ch, to] of Object.entries(SUBS)) put(ch, { name: 'subscript', to, kind: 'sub' });

// Fractions.
const FRACTIONS: Record<string, string> = { '½': '1/2', '¼': '1/4', '¾': '3/4' };
['1/7', '1/9', '1/10', '1/3', '2/3', '1/5', '2/5', '3/5', '4/5', '1/6', '5/6', '1/8', '3/8', '5/8', '7/8'].forEach(
  (f, i) => (FRACTIONS[cp(0x2150 + i)] = f),
);
for (const [ch, to] of Object.entries(FRACTIONS)) put(ch, { name: 'fraction', to });

// Greek letters: the word (alpha, lambda). Σ, Δ and Ω follow the table: sum, delta, ohm.
const GREEK =
  'alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho sigma sigma tau upsilon phi chi psi omega'.split(
    ' ',
  );
GREEK.forEach((g, i) => put(cp(0x3b1 + i), { name: `Greek ${g}`, to: g, kind: 'word' }));
GREEK.forEach((g, i) => {
  if (i === 17) return; // U+03A2 is unassigned
  const upper = g[0].toUpperCase() + g.slice(1);
  put(cp(0x391 + i), { name: `Greek capital ${g}`, to: upper, kind: 'word' });
});
put('Σ', { name: 'Greek capital sigma', to: 'sum', kind: 'word', review: true });
put('Δ', { name: 'Greek capital delta', to: 'delta', kind: 'word' });
put('ΩΩ', { name: 'ohm sign', to: 'ohm', kind: 'word' });
put('ϑ', { name: 'Greek theta symbol', to: 'theta', kind: 'word' });
put('ϕ', { name: 'Greek phi symbol', to: 'phi', kind: 'word' });
put('ϵ', { name: 'Greek epsilon symbol', to: 'epsilon', kind: 'word' });
put('Å', { name: 'angstrom sign', to: 'angstrom', kind: 'word' });

// Typographic signs, symbols and currency.
put('§', { name: 'section sign', to: 'section', kind: 'word' });
put('¶', { name: 'pilcrow', to: 'paragraph', kind: 'word' });
put('†‡', { name: 'dagger', to: '' });
put('©', { name: 'copyright sign', to: '' });
put('®', { name: 'registered sign', to: '' });
put('™', { name: 'trademark sign', to: '' });
put('№', { name: 'numero sign', to: 'no.', kind: 'word' });
put('€', { name: 'euro sign', to: 'EUR', kind: 'word' });
put('£', { name: 'pound sign', to: 'GBP', kind: 'word' });
put('¥', { name: 'yen sign', to: 'JPY', kind: 'word' });
put('℃', { name: 'degree Celsius', to: 'C', kind: 'word' });
put('℉', { name: 'degree Fahrenheit', to: 'F', kind: 'word' });

// Spaces, invisible characters and line breaks.
put(' ', { name: 'no-break space', to: ' ', invisible: true });
put('   ', { name: 'narrow or thin space', to: ' ', invisible: true });
put('          　', { name: 'wide space', to: ' ', invisible: true });
put('​', { name: 'zero-width space', to: '', invisible: true });
put('‌‍', { name: 'zero-width joiner', to: '', invisible: true });
put('⁠', { name: 'word joiner', to: '', invisible: true });
put('\uFEFF', { name: 'byte-order mark', to: '', invisible: true });
put('‎‏‪‫‬‭‮⁦⁧⁨⁩', { name: 'direction mark', to: '', invisible: true });
put('⁡⁢⁣⁤', { name: 'invisible operator', to: '', invisible: true });
put('᠎', { name: 'Mongolian vowel separator', to: '', invisible: true });
put('  \u0085', { name: 'line separator', to: '\n', invisible: true });
put('\t', { name: 'tab', to: ' ', invisible: true });
put('\u000B\u000C', { name: 'vertical tab or form feed', to: ' ', invisible: true });
put('⃣', { name: 'combining keycap', to: '', invisible: true });
for (let c = 0xfe00; c <= 0xfe0f; c++) put(cp(c), { name: 'variation selector', to: '', invisible: true });

// Status symbols.
put('✓✔✗✘✅❌⚠★☆', { name: 'check mark or status symbol', to: '' });

// Look-alike letters: Cyrillic letters that look Latin.
const CYRILLIC: Record<string, string> = {
  'а': 'a', 'е': 'e', 'о': 'o', 'р': 'p', 'с': 'c', 'х': 'x', 'у': 'y', 'і': 'i', 'ј': 'j',
  'ѕ': 's', 'һ': 'h', 'ԁ': 'd', 'ԛ': 'q', 'ԝ': 'w', 'А': 'A', 'В': 'B', 'Е': 'E', 'К': 'K',
  'М': 'M', 'Н': 'H', 'О': 'O', 'Р': 'P', 'С': 'C', 'Т': 'T', 'Х': 'X', 'У': 'Y', 'І': 'I',
  'Ј': 'J', 'Ѕ': 'S',
}; // prettier-ignore
for (const [ch, to] of Object.entries(CYRILLIC)) put(ch, { name: 'Cyrillic look-alike letter', to, suspicious: true });

/** Greek letters that look Latin. Inside a Latin word they are a look-alike, not a symbol. */
const GREEK_LOOKALIKE: Record<string, string> = {
  'Α': 'A', 'Β': 'B', 'Ε': 'E', 'Ζ': 'Z', 'Η': 'H', 'Ι': 'I', 'Κ': 'K', 'Μ': 'M', 'Ν': 'N',
  'Ο': 'O', 'Ρ': 'P', 'Τ': 'T', 'Υ': 'Y', 'Χ': 'X', 'ο': 'o', 'α': 'a', 'ι': 'i', 'κ': 'k',
  'ν': 'v', 'ρ': 'p', 'υ': 'u', 'χ': 'x',
}; // prettier-ignore

// Ligatures (from PDF copy).
['ff', 'fi', 'fl', 'ffi', 'ffl', 'st', 'st'].forEach((to, i) => put(cp(0xfb00 + i), { name: 'ligature', to }));

// Accented Latin letters: the plain letter ("Schrodinger", "Muller"). Built once for a fixed range, plus the letters with no accent to strip.
const LATIN_SPECIAL: Record<string, string> = {
  ß: 'ss', æ: 'ae', Æ: 'AE', œ: 'oe', Œ: 'OE', ø: 'o', Ø: 'O', ð: 'd', Ð: 'D', þ: 'th', Þ: 'Th', ł: 'l', Ł: 'L', đ: 'd', Đ: 'D', ı: 'i',
  ħ: 'h', Ħ: 'H', ŋ: 'ng', Ŋ: 'NG', ĸ: 'k', ſ: 's', ŀ: 'l', Ŀ: 'L', ŉ: 'n', ƒ: 'f',
}; // prettier-ignore
for (let c = 0xc0; c <= 0x24f; c++) {
  const ch = cp(c);
  if (TABLE.has(ch) || c === 0xd7 || c === 0xf7 || c === 0xc5) continue;
  const base = LATIN_SPECIAL[ch] ?? ch.normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (/^[A-Za-z]+$/.test(base)) put(ch, { name: 'accented letter', to: base });
}

const isGreek = (ch: string | undefined) => !!ch && ch >= 'Ͱ' && ch <= 'Ͽ';

/**
 * A Greek letter is a look-alike when it sits in a Latin word ("pΑss"), or in
 * a run of Greek letters that all look Latin ("ΤΗΕ"). A lone α is just alpha.
 */
function isLookalikeRun(chars: string[], k: number): boolean {
  let a = k;
  let b = k;
  while (isGreek(chars[a - 1])) a--;
  while (isGreek(chars[b + 1])) b++;
  const run = chars.slice(a, b + 1);
  if (!run.every((c) => GREEK_LOOKALIKE[c])) return false;
  return run.length >= 2 || isLatin(chars[a - 1]) || isLatin(chars[b + 1]);
}

/** The name of a character, for reports. */
export function charName(ch: string): string {
  const e = TABLE.get(ch);
  if (e) return e.name;
  const c = ch.codePointAt(0)!;
  if (c === 0x0d) return 'carriage return';
  if (c < 0x20 || (c >= 0x7f && c <= 0x9f)) return 'control character';
  if (c === 0x00d7) return 'multiplication sign';
  if (c === 0x00b7 || c === 0x2219 || c === 0x22c5) return 'middle dot';
  if (c === 0x221a) return 'square root';
  if (c === 0x00b5) return 'micro sign';
  if (c === 0x00b0) return 'degree sign';
  if (c === 0x2013) return 'en dash';
  if (c === 0x00c5) return 'A with ring';
  if (c >= 0x0300 && c <= 0x036f) return 'combining accent';
  if (c >= 0x2500 && c <= 0x257f) return 'box drawing';
  if (c >= 0x2580 && c <= 0x259f) return 'block element';
  if (c >= 0x25a0 && c <= 0x25ff) return 'geometric shape';
  if (c >= 0xff01 && c <= 0xff5e) return 'fullwidth form';
  if ((c >= 0x2600 && c <= 0x27bf) || (c >= 0x2b00 && c <= 0x2bff) || c >= 0x1f000) return 'emoji or symbol';
  if (c >= 0xe0000 && c <= 0xe007f) return 'tag character';
  if (c >= 0x0400 && c <= 0x04ff) return 'Cyrillic letter';
  return 'unknown character';
}

const isAlnum = (ch: string | undefined) => !!ch && /[A-Za-z0-9]/.test(ch);
const isLatin = (ch: string | undefined) => !!ch && /[A-Za-z]/.test(ch);
const isDigit = (ch: string | undefined) => !!ch && /[0-9]/.test(ch);

/** Positions as people count them: line 1, column 1, one column per character. */
export function positions(text: string): { index: number; line: number; col: number; ch: string }[] {
  const out: { index: number; line: number; col: number; ch: string }[] = [];
  let line = 1;
  let col = 1;
  let index = 0;
  for (const ch of text) {
    out.push({ index, line, col, ch });
    index += ch.length;
    if (ch === '\n') {
      line++;
      col = 1;
    } else col++;
  }
  return out;
}

/** True for printable ASCII and LF: the only characters a statement file may hold. */
export const isAllowedChar = (ch: string) => ch === '\n' || (ch >= ' ' && ch <= '~');

/**
 * Cleans a text to printable ASCII through the table above.
 * Returns the new text, every change, and the characters it doesn't know.
 */
export function normalizeChars(text: string): { text: string; fixes: CharFix[]; unknown: CharProblem[] } {
  const chars = positions(text);
  const fixes: CharFix[] = [];
  const unknown: CharProblem[] = [];
  let out = '';
  let skipSpaces = false;

  const nextNonSpace = (k: number) => {
    for (let j = k + 1; j < chars.length; j++) if (chars[j].ch !== ' ') return chars[j].ch;
    return undefined;
  };
  const prevNonSpace = (k: number) => {
    for (let j = k - 1; j >= 0; j--) if (chars[j].ch !== ' ') return chars[j].ch;
    return undefined;
  };
  const atLineStart = () => out === '' || /\n *$/.test(out);
  /** A word between two words gets spaces around it: "x≈5" becomes "x about 5". */
  const asWord = (w: string, next: string | undefined) =>
    (/[A-Za-z0-9)\]]$/.test(out) ? ' ' : '') + w + (isAlnum(next) || next === '(' ? ' ' : '');
  /** A dash between words becomes a comma; at the start or end of a line, nothing. */
  const connective = (k: number) => {
    out = out.replace(/ +$/, '');
    skipSpaces = true;
    const next = nextNonSpace(k);
    if (atLineStart() || next === undefined || next === '\n') return '';
    if (/[,.;:)!?]/.test(next) || out.endsWith('(')) return '';
    if (/[,;:]$/.test(out)) return ' ';
    return ', ';
  };

  for (let k = 0; k < chars.length; k++) {
    const { ch, index, line, col } = chars[k];
    if (skipSpaces && ch === ' ') continue;
    skipSpaces = false;
    if (isAllowedChar(ch)) {
      out += ch;
      continue;
    }
    const prev = chars[k - 1]?.ch;
    const next = chars[k + 1]?.ch;
    const c = ch.codePointAt(0)!;
    const fix = (to: string, name: string, extra: Partial<CharFix> = {}) => {
      fixes.push({ index, line, col, code: codeOf(ch), char: ch, name, to, invisible: false, ...extra });
      out += to;
    };

    // Characters whose replacement depends on their neighbours.
    if (c === 0x0d) {
      fix(next === '\n' ? '' : '\n', 'carriage return', { invisible: true });
      continue;
    }
    if (c === 0x2013) {
      const before = prevNonSpace(k);
      const after = nextNonSpace(k);
      if (isDigit(before) && isDigit(after)) {
        out = out.replace(/ +$/, '');
        skipSpaces = true;
        fix('-', 'en dash');
      } else if (prev !== ' ' && next !== ' ') fix('-', 'en dash');
      else fix(connective(k), 'en dash', { review: true });
      continue;
    }
    if (c === 0x00d7) {
      fix(isDigit(prev) && isDigit(next) ? 'x' : '*', 'multiplication sign');
      continue;
    }
    if (c === 0x00b7 || c === 0x2219 || c === 0x22c5) {
      // In a formula ("a·b", "2 · x") it's a product; between words it's a separator.
      const before = prevNonSpace(k);
      const after = nextNonSpace(k);
      const operand = (x: string | undefined) => isDigit(x) || (prev !== ' ' && isAlnum(x));
      if (prev !== ' ' && next !== ' ' && isAlnum(prev) && isAlnum(next)) fix('*', charName(ch));
      else if (operand(before) && operand(after)) fix('*', charName(ch));
      else if (c === 0x2219) fix('', 'bullet operator');
      else fix(connective(k), charName(ch), { review: true });
      continue;
    }
    if (c === 0x221a) {
      // √x becomes sqrt(x); √(x) becomes sqrt(x).
      let operand = '';
      let j = k + 1;
      while (j < chars.length && /[A-Za-z0-9_.]/.test(chars[j].ch)) operand += chars[j++].ch;
      if (operand) {
        fix(`sqrt(${operand})`, 'square root', { review: true });
        k = j - 1;
      } else fix('sqrt', 'square root');
      continue;
    }
    if (c === 0x00b5 || c === 0x03bc) {
      // µs, µm: the unit prefix "u". On its own: "micro" (the micro sign) or "mu" (the Greek letter).
      const unit = !!next && /[smgAVFWlLHzJNC]/.test(next) && (isDigit(prevNonSpace(k)) || !isLatin(prev));
      if (unit) fix('u', c === 0x00b5 ? 'micro sign' : 'Greek mu');
      else fix(asWord(c === 0x00b5 ? 'micro' : 'mu', next), c === 0x00b5 ? 'micro sign' : 'Greek mu');
      continue;
    }
    if (c === 0x00b0) {
      // 20°C becomes "20 C"; 90° becomes "90 degrees".
      if (next === 'C' || next === 'F') fix(out.endsWith(' ') ? '' : ' ', 'degree sign');
      else fix(asWord('degrees', next), 'degree sign');
      continue;
    }
    if (c === 0x00c5) {
      // After a number it's the unit (5 Å); in a name it's the letter A.
      fix(isDigit(prevNonSpace(k)) ? asWord('angstrom', next) : 'A', 'A with ring');
      continue;
    }
    if (
      GREEK_LOOKALIKE[ch] &&
      isLookalikeRun(
        chars.map((x) => x.ch),
        k,
      )
    ) {
      fix(GREEK_LOOKALIKE[ch], 'Greek look-alike letter', { suspicious: true });
      continue;
    }

    const e = TABLE.get(ch);
    if (e) {
      const kind = e.kind ?? 'plain';
      const extra = { invisible: !!e.invisible, suspicious: e.suspicious, review: e.review };
      if (kind === 'plain') fix(e.to, e.name, extra);
      else if (kind === 'word') fix(e.to ? asWord(e.to, next) : '', e.name, extra);
      else if (kind === 'connective') fix(connective(k), e.name, extra);
      else if (kind === 'bullet') {
        if (atLineStart()) skipSpaces = true;
        fix('', e.name, extra);
      } else if (kind === 'super') fix((TABLE.get(prev ?? '')?.kind === 'super' ? '' : '^') + e.to, e.name, extra);
      else fix((TABLE.get(prev ?? '')?.kind === 'sub' ? '' : '_') + e.to, e.name, extra);
      if (FRACTIONS[ch] && isDigit(prev)) out = out.slice(0, -e.to.length) + ' ' + e.to;
      continue;
    }

    // Ranges from the table: deleted, and reported.
    if (c >= 0x0300 && c <= 0x036f) fix('', 'combining accent');
    else if (c >= 0xff01 && c <= 0xff5e) fix(String.fromCharCode(c - 0xfee0), 'fullwidth form');
    else if (c >= 0x2500 && c <= 0x25ff) fix('', charName(ch));
    else if ((c >= 0x2600 && c <= 0x27bf) || (c >= 0x2b00 && c <= 0x2bff) || c >= 0x1f000) fix('', 'emoji or symbol');
    else if (c >= 0xe0000 && c <= 0xe007f) fix('', 'tag character', { invisible: true });
    else if (c < 0x20 || (c >= 0x7f && c <= 0x9f)) fix('', 'control character', { invisible: true });
    else {
      unknown.push({ index, line, col, code: codeOf(ch), char: ch, name: charName(ch) });
      out += ch;
    }
  }
  return { text: out, fixes, unknown };
}

/** Every character that isn't printable ASCII or LF, with its position. */
export function findNonAscii(text: string): CharProblem[] {
  return positions(text)
    .filter((p) => !isAllowedChar(p.ch))
    .map((p) => ({ index: p.index, line: p.line, col: p.col, code: codeOf(p.ch), char: p.ch, name: charName(p.ch) }));
}
