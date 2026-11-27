/*
 * Text tools: counting words and sentences, the "sounds robotic" checker,
 * the fact check (numbers and links), splitting long texts into parts, and
 * cleaning the model's answer.
 *
 * Everything here is a pure function (no React, no fetch, no storage), so it
 * is fast and easy to test.
 */

/* ---------- Words and sentences ---------- */

const WORD_RE = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu;

export const words = (text: string): string[] => text.match(WORD_RE) ?? [];
export const countWords = (text: string): number => words(text).length;

/** The first `max` words of a text, keeping its spacing. */
export function limitWords(text: string, max: number): string {
  let n = 0;
  let out = '';
  for (const piece of text.split(/(\s+)/)) {
    if (/\S/.test(piece) && ++n > max) break;
    out += piece;
  }
  return out.trim();
}

const ABBREV =
  /(?:\b(?:e\.g|i\.e|etc|vs|mr|mrs|ms|dr|prof|inc|ltd|no|fig|approx|dept|est|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)|\b[A-Z](?:\.[A-Z])*)\.$/i;
const SENTENCE_END = /[.!?…]["'”’)\]]*$/;

/**
 * The real sentences of a text. Headings, greetings ("Hi Sam,") and short
 * labels are left out, so they don't skew the numbers.
 */
export function sentences(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split(/\n+/)) {
    const line = raw.trim().replace(/^(?:[-*•]|\d+[.)])\s+/, '');
    if (!line || line.startsWith('#')) continue;
    const merged: string[] = [];
    for (const piece of line.split(/(?<=[.!?…])["'”’)\]]*\s+(?=["'“‘([]?[\p{Lu}\p{N}])/u)) {
      const last = merged.length - 1;
      if (last >= 0 && ABBREV.test(merged[last])) merged[last] += ' ' + piece;
      else merged.push(piece);
    }
    for (const s of merged) {
      const n = countWords(s);
      if (n === 0 || (n < 4 && !SENTENCE_END.test(s))) continue;
      out.push(s);
    }
  }
  return out;
}

/** A rough syllable count for English words, good enough for a reading grade. */
export function syllables(word: string): number {
  let w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return 0;
  if (w.length <= 3) return 1;
  w = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '');
  return Math.max(1, w.match(/[aeiouy]{1,2}/g)?.length ?? 1);
}

/**
 * How much sentence lengths vary: the spread divided by the average.
 * People mix short and long sentences, so their writing scores higher.
 * `null` when there are too few sentences to tell.
 */
export function variety(lengths: number[]): number | null {
  if (lengths.length < 4) return null;
  const mean = lengths.reduce((a, b) => a + b, 0) / lengths.length;
  if (!mean) return null;
  const sd = Math.sqrt(lengths.reduce((a, b) => a + (b - mean) ** 2, 0) / lengths.length);
  return sd / mean;
}

export function varietyLabel(v: number | null): string {
  if (v === null) return 'Too short to tell';
  if (v < 0.35) return 'Flat';
  if (v < 0.5) return 'Some';
  return 'Good';
}

const DASH_RE = /—|\s–\s/g;

/** Long dashes between words (— or a spaced –). Ranges like 2019–2021 don't count. */
export const countDashes = (text: string): number => text.match(DASH_RE)?.length ?? 0;

/** Each long dash with a few words around it, e.g. "12,480 tickets – a 14% increase", so we can point the model at it. */
export function dashSnippets(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(DASH_RE)) {
    const start = m.index;
    const end = start + m[0].length;
    const line0 = text.lastIndexOf('\n', start - 1) + 1;
    const line1 = text.indexOf('\n', end);
    const from = Math.max(line0, start - 32);
    const to = Math.min(line1 === -1 ? text.length : line1, end + 32);
    let pre = text.slice(from, start);
    let post = text.slice(end, to);
    // Stay inside the sentence, and never start or stop in the middle of a word.
    let cut = -1;
    for (const x of pre.matchAll(/[.!?…]["'”’)]*\s+/g)) cut = x.index + x[0].length;
    if (cut >= 0) pre = pre.slice(cut);
    else if (from > line0) pre = pre.replace(/^\S*\s+/, '');
    const stop = post.search(/[.!?…]/);
    if (stop >= 0) post = post.slice(0, stop + 1);
    else if (to < (line1 === -1 ? text.length : line1)) post = post.replace(/\s+\S*$/, '');
    out.push((pre + m[0] + post).trim());
  }
  return out;
}

export interface TextStats {
  words: number;
  sentences: number;
  /** Average words per sentence. */
  avg: number | null;
  variety: number | null;
  /** US school grade needed to read it easily (Flesch–Kincaid). */
  grade: number | null;
  robotic: number;
  dashes: number;
}

export function stats(text: string): TextStats {
  const ss = sentences(text);
  const lens = ss.map(countWords);
  const sWords = lens.reduce((a, b) => a + b, 0);
  const syl = words(ss.join(' ')).reduce((a, w) => a + syllables(w), 0);
  const grade = ss.length && sWords >= 30 ? 0.39 * (sWords / ss.length) + 11.8 * (syl / sWords) - 15.59 : null;
  return {
    words: countWords(text),
    sentences: ss.length,
    avg: ss.length ? sWords / ss.length : null,
    variety: variety(lens),
    grade: grade === null ? null : Math.max(0, grade),
    robotic: findRobotic(text).length,
    dashes: countDashes(text),
  };
}

/* ---------- Robotic phrases ---------- */

interface Pattern {
  src: string;
  tip: string;
}
const P = (src: string, tip: string): Pattern => ({ src, tip });

/**
 * Words and patterns that make text sound machine-made, each with a plainer
 * idea to try. It's a guide, not a judge: a few are fine in the right place.
 */
export const ROBOTIC: readonly Pattern[] = [
  P('delv(?:e|es|ed|ing)(?: into)?', 'look at, dig into'),
  P('(?:rich |vibrant )?tapestr(?:y|ies)', 'mix'),
  P(
    "in (?:today['’]s|the) (?:fast-paced|ever-changing|ever-evolving|modern|digital|current) (?:world|age|landscape|era|environment)",
    'cut it, or say when',
  ),
  P("it(?: is|['’]s) (?:important|worth|crucial|essential) (?:to note|noting|to remember|to mention|to highlight)(?: that)?", 'cut it'),
  P('(?:it should be noted|needless to say)(?: that)?', 'cut it'),
  P('furthermore', 'also'),
  P('moreover', 'also, and'),
  P('additionally', 'also'),
  P('in conclusion|in summary|to sum up', 'cut it'),
  P('leverag(?:e|es|ed|ing)', 'use'),
  P('utili[sz](?:e|es|ed|ing|ation)', 'use'),
  P('seamless(?:ly)?', 'smooth, easy'),
  P('robust', 'strong, solid'),
  P('(?:digital |business |competitive |ever-changing |evolving |current )?landscape', 'field, market'),
  P(
    'navigat(?:e|es|ed|ing)(?: (?:the|this|these|its|their|our|your))? (?:complexit(?:y|ies)|challenges?|landscape|world|waters|intricacies)',
    'handle, deal with',
  ),
  P('in the realm of', 'in'),
  P('realms?', 'area, field'),
  P('unlock(?:s|ed|ing)? (?:the |your |its |their |our )?(?:full )?(?:potential|power|value|benefits?|secrets?|possibilities)', 'get, use'),
  P('elevat(?:e|es|ed|ing)', 'improve, raise'),
  P('foster(?:s|ed|ing)?', 'build, encourage'),
  P('pivotal', 'key'),
  P('crucial(?:ly)?', 'key, important'),
  P('comprehensive', 'full, complete'),
  P('embark(?:s|ed|ing)? on', 'start'),
  P('(?:stands as a |serves as a |is a )?testament to', 'shows'),
  P('game[- ]chang(?:er|ers|ing)', 'big change'),
  P('cutting[- ]edge|state[- ]of[- ]the[- ]art', 'new, modern'),
  P('harness(?:es|ed|ing)? the (?:power|potential)', 'use'),
  P('streamlin(?:e|es|ed|ing)', 'simplify'),
  P('empower(?:s|ed|ing|ment)?', 'help, let'),
  P('paramount', 'most important'),
  P('myriad|plethora', 'many'),
  P('meticulous(?:ly)?', 'careful(ly)'),
  P('ever-(?:evolving|changing)', 'changing'),
  P('holistic(?:ally)?', 'whole, overall'),
  P('synerg(?:y|ies|istic)', 'work together'),
  P('underscor(?:e|es|ed|ing)', 'show, stress'),
  P('showcas(?:e|es|ed|ing)', 'show'),
  P('deep dive|div(?:e|es|ing) (?:deep )?into', 'look at'),
  P('i hope (?:this|my) (?:email|message|note) finds you well', 'cut it'),
  P("(?:please )?(?:do not|don['’]t) hesitate to", 'just, feel free to'),
  P('at the end of the day', 'in the end'),
  P('look no further', 'cut it'),
  P("whether you['’]?re an? [^,.!?\\n]{1,40} or an? ", 'cut it'),
  P('key takeaways?', 'main points'),
  P('in order to', 'to'),
  P('prior to', 'before'),
  P('commenc(?:e|es|ed|ing)', 'start'),
  P('facilitat(?:e|es|ed|ing)', 'help, run'),
  P('endeavou?r(?:s|ed|ing)?', 'try, effort'),
  P('subsequently', 'later, then'),
  P('firstly|secondly|thirdly', 'first, second'),
  P('not only\\b[^.!?\\n]{1,80}?\\bbut(?: also)?', 'say both plainly'),
  P("it(?:['’]s| is) not (?:just|only|merely|simply) (?:about )?[^.!?\\n]{1,60}?[,;—–] ?it(?:['’]s| is)", 'say it directly'),
  P('in the world of', 'in'),
  P('plays? an? (?:vital|crucial|key|pivotal|significant|important) role', 'matters, helps'),
  P('an? (?:wide|broad|diverse) (?:range|array|variety) of', 'many'),
  P('cannot be overstated', 'is big'),
  P('embrac(?:e|es|ed|ing)', 'accept, welcome'),
  P('bustling', 'busy'),
  P('intricac(?:y|ies)|intricate', 'detail(s), detailed'),
  P('resonat(?:e|es|ed|ing)', 'connect, matter'),
  P('transformative', 'big, major'),
  P('ever-growing|ever-increasing', 'growing'),
  P('when it comes to', 'for, with'),
];

// Built once. The lookarounds make sure we match whole words only ("robust" but not "robustness").
const ROBOTIC_RE = ROBOTIC.map((p) => ({ re: new RegExp(`(?<![\\p{L}\\p{N}])(?:${p.src})(?![\\p{L}\\p{N}])`, 'giu'), tip: p.tip }));

export interface Hit {
  start: number;
  end: number;
  text: string;
  tip: string;
}

/** Every robotic phrase in the text, in order and never overlapping. */
export function findRobotic(text: string): Hit[] {
  const hits: Hit[] = [];
  for (const { re, tip } of ROBOTIC_RE) {
    for (const m of text.matchAll(re)) hits.push({ start: m.index, end: m.index + m[0].length, text: m[0], tip });
  }
  hits.sort((a, b) => a.start - b.start || b.end - a.end);
  const out: Hit[] = [];
  for (const h of hits) if (!out.length || h.start >= out[out.length - 1].end) out.push(h);
  return out;
}

/** The robotic phrases grouped by what they say, most frequent first: [{text, tip, count}]. */
export function groupHits(hits: Hit[]): { text: string; tip: string; count: number }[] {
  const map = new Map<string, { text: string; tip: string; count: number }>();
  for (const h of hits) {
    const key = h.text.toLowerCase();
    const g = map.get(key);
    if (g) g.count++;
    else map.set(key, { text: key, tip: h.tip, count: 1 });
  }
  return [...map.values()].sort((a, b) => b.count - a.count);
}

/* ---------- Facts that must survive: numbers, links, emails ---------- */

const LINK_RE = /\bhttps?:\/\/[^\s<>()"']+|\bwww\.[^\s<>()"']+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+/gi;

export function factsIn(text: string): { numbers: string[]; links: string[] } {
  const links = (text.match(LINK_RE) ?? []).map((l) => l.replace(/[.,;:!?)\]]+$/, ''));
  const numbers = (text.replace(LINK_RE, ' ').match(/\d+(?:[.,:/]\d+)*/g) ?? []).map((n) => n.replace(/(\d),(?=\d{3}(?:\D|$))/g, '$1'));
  return { numbers: [...new Set(numbers)], links: [...new Set(links)] };
}

/** Numbers and links that were in the original but are missing from the new text. */
export function missingFacts(before: string, after: string): { numbers: string[]; links: string[] } {
  const a = factsIn(before);
  const b = factsIn(after);
  const numbers = new Set(b.numbers);
  const links = new Set(b.links.map((l) => l.toLowerCase()));
  return { numbers: a.numbers.filter((n) => !numbers.has(n)), links: a.links.filter((l) => !links.has(l.toLowerCase())) };
}

/* ---------- Splitting long texts ---------- */

/** One part of a long text, and how it joins the next part ("\n\n" between paragraphs, " " inside one). */
export interface Chunk {
  text: string;
  sep: string;
}

/** About one minute of work for a big local model. Small parts also keep the model careful. */
export const CHUNK_WORDS = 300;

const looksLikeHeading = (p: string) =>
  /^#{1,6}\s/.test(p) || (!p.includes('\n') && countWords(p) <= 10 && !/[.!?…:;,]["'”’)]*$/.test(p.trim()));

/** Splits a text into parts of about `max` words, at paragraph breaks where it can. */
export function splitChunks(text: string, max = CHUNK_WORDS): Chunk[] {
  const clean = text.replace(/\r\n?/g, '\n').trim();
  if (!clean) return [];
  const paras = clean
    .split(/\n[ \t]*\n+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const chunks: Chunk[] = [];
  let cur: string[] = [];
  let n = 0;

  const flush = (final = false) => {
    if (!cur.length) return;
    const carry: string[] = [];
    // Keep a heading together with the text under it.
    if (!final) while (cur.length > 1 && looksLikeHeading(cur[cur.length - 1])) carry.unshift(cur.pop()!);
    chunks.push({ text: cur.join('\n\n'), sep: '\n\n' });
    cur = carry;
    n = carry.reduce((a, p) => a + countWords(p), 0);
  };

  for (const p of paras) {
    const w = countWords(p);
    if (w > max * 1.5 && !p.includes('\n')) {
      // A very long paragraph: split it between sentences. Headings waiting in `cur` go with its first piece.
      if (cur.some((c) => !looksLikeHeading(c))) flush();
      let prefix = cur.length ? cur.join('\n\n') + '\n\n' : '';
      cur = [];
      n = 0;
      let piece: string[] = [];
      let pn = 0;
      for (const s of p.split(/(?<=[.!?…]["'”’)]*)\s+(?=["'“‘(]?[\p{Lu}\p{N}])/u)) {
        const sw = countWords(s);
        if (piece.length && pn + sw > max) {
          chunks.push({ text: prefix + piece.join(' '), sep: ' ' });
          prefix = '';
          piece = [];
          pn = 0;
        }
        piece.push(s);
        pn += sw;
      }
      if (piece.length) chunks.push({ text: prefix + piece.join(' '), sep: '\n\n' });
      continue;
    }
    if (cur.length && n + w > max) flush();
    cur.push(p);
    n += w;
  }
  flush(true);
  return chunks;
}

/** The last sentence or two of a text, so the next part can follow on smoothly. */
export function tailOf(text: string, maxWords = 60): string {
  const ss = text.trim().split(/(?<=[.!?…]["'”’)]*)\s+/);
  const out: string[] = [];
  let n = 0;
  for (let i = ss.length - 1; i >= 0; i--) {
    const w = countWords(ss[i]);
    if (out.length && n + w > maxWords) break;
    out.unshift(ss[i]);
    n += w;
  }
  return out.join(' ');
}

/* ---------- Cleaning the model's answer ---------- */

/** Removes Markdown **bold**, *italics* and _italics_, keeping the words. Bullet points ("* item") and snake_case stay. */
export function stripEmphasis(text: string): string {
  return text
    .replace(/(\*\*|__)(?=\S)([^\n]+?)(?<=\S)\1/g, '$2')
    .replace(/(?<![\p{L}\p{N}*])\*(?=[^\s*])([^*\n]+?)(?<=[^\s*])\*(?![\p{L}\p{N}*])/gu, '$1')
    .replace(/(?<![\p{L}\p{N}_])_(?=[^\s_])([^_\n]+?)(?<=[^\s_])_(?![\p{L}\p{N}_])/gu, '$1');
}

/**
 * Models sometimes wrap the answer: "Here is the rewritten text:", a code
 * fence, our own <text> tags, quotation marks, or notes at the end.
 * This removes the wrapping and keeps the text.
 */
export function cleanOutput(raw: string, input = ''): string {
  let t = raw.replace(/\r\n?/g, '\n');
  t = t.replace(/^\s*```[\w-]*\n([\s\S]*?)(?:\n```\s*)?$/, '$1');
  t = t.replace(/<\/?(?:text|before|sample)>/gi, '');
  t = t.replace(/^\s*(?:sure|okay|ok|certainly|of course|absolutely)\b[^\n]{0,100}\n+/i, (m) => (/[:!.]\s*\n/.test(m) ? '' : m));
  t = t.replace(/^\s*(?:here(?:'s|’s| is| are)|below is)\b[^\n]{0,140}:\s*\n+/i, '');
  t = t.replace(/^\s*\**(?:rewritten|revised|humani[sz]ed|edited)(?: text| version)?\**:?\**\s*\n+/i, '');
  if (!/\bnotes?:/i.test(input)) {
    t = t.replace(/\n\s*\n(?:[-*_]{3,}\s*\n+)?\s*\(?\**(?:notes?|changes(?: made)?|explanation)\**:[\s\S]*$/i, '');
  }
  // Keep the writer's quote style: if they type straight quotes, don't switch to curly ones.
  if (!/[‘’“”]/.test(input)) t = t.replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
  // Models like to add *italics* and **bold**. If the original had none, take them out again.
  if (!/[*_]/.test(input)) t = stripEmphasis(t);
  t = t.trim();
  if (/^["“][\s\S]*["”]$/.test(t) && !/^["“]/.test(input.trim())) t = t.slice(1, -1).trim();
  return t;
}
