import { limitWords } from './text';

/*
 * What we ask the AI model to do. Each choice on the page (style, strength,
 * tone…) adds one line to the instructions.
 */

export type StyleId = 'report' | 'email' | 'article';
export type StrengthId = 'light' | 'medium' | 'strong';
export type ToneId = 'auto' | 'formal' | 'relaxed';
export type LengthId = 'same' | 'shorter';
export type SpellingId = 'keep' | 'us' | 'uk';

export interface Options {
  style: StyleId;
  strength: StrengthId;
  tone: ToneId;
  length: LengthId;
  spelling: SpellingId;
  /** A sample of the user's own writing, so the result sounds like them. */
  voice: string;
  /** Extra rules in the user's words, e.g. "Our company is called Acme." */
  rules: string;
}

export const DEFAULT_OPTIONS: Options = {
  style: 'report',
  strength: 'medium',
  tone: 'auto',
  length: 'same',
  spelling: 'keep',
  voice: '',
  rules: '',
};

interface Choice {
  label: string;
  hint: string;
  guide: string;
}

export const STYLES: Record<StyleId, Choice> = {
  report: {
    label: 'Report',
    hint: 'Reports, proposals and documents. Clear and professional, not stiff.',
    guide:
      'This is a report or work document. Write like an experienced professional explaining things to a busy colleague: clear, calm and confident. Lead each paragraph with its main point. Keep the technical terms the reader needs. Use contractions only now and then.',
  },
  email: {
    label: 'Email',
    hint: 'Emails and work messages. Warm, polite and to the point.',
    guide:
      'This is an email or work message. Write like a real person writing to a colleague or client: warm, polite and to the point. Put the main point or the request early. Use contractions (I\'m, we\'ll, don\'t). Keep a greeting and a sign-off if the text has them, but make them simple (Hi Sam, / Thanks, / Best,). Never write "I hope this email finds you well" or "Please don\'t hesitate to reach out".',
  },
  article: {
    label: 'Article',
    hint: 'Articles and blog posts. A natural flow and a personal voice.',
    guide:
      'This is an article or blog post. Write like a thoughtful writer with their own voice, talking to one reader. Use contractions. Give it rhythm. Open directly, without a scene-setting cliché. Make claims concrete, using only the details already in the text.',
  },
};

export const STRENGTHS: Record<StrengthId, Choice & { temperature: number }> = {
  light: {
    label: 'Light',
    hint: 'Fix only the robotic words and phrases.',
    temperature: 0.4,
    guide: 'Edit lightly. Keep most sentences as they are. Change only the words and phrases that sound robotic, stiff, wordy or generic.',
  },
  medium: {
    label: 'Medium',
    hint: 'Rewrite the stiff sentences, keep the good ones.',
    temperature: 0.65,
    guide: 'Rewrite every sentence that sounds stiff, generic or machine-made. Keep sentences that already sound natural.',
  },
  strong: {
    label: 'Strong',
    hint: 'Rewrite it fresh, in new words.',
    temperature: 0.8,
    guide:
      'Rewrite it freely in fresh words, as if you were writing it yourself from the same notes. You may split, merge or reorder sentences inside a paragraph.',
  },
};

export const TONES: Record<ToneId, Omit<Choice, 'hint'>> = {
  auto: { label: 'Right for the style', guide: '' },
  formal: { label: 'A bit more formal', guide: 'Make the tone a little more formal than usual for this kind of text.' },
  relaxed: { label: 'A bit more relaxed', guide: 'Make the tone a little more relaxed and friendly than usual for this kind of text.' },
};

export const LENGTHS: Record<LengthId, Omit<Choice, 'hint'>> = {
  same: { label: 'About the same', guide: 'Keep the length close to the original (within about 10%).' },
  shorter: { label: 'Shorter', guide: 'Make it about 20% shorter by cutting filler and repetition. Never cut content.' },
};

export const SPELLINGS: Record<SpellingId, Omit<Choice, 'hint'>> = {
  keep: { label: 'Keep as it is', guide: 'Keep the spelling style (US or UK) that the text uses.' },
  us: { label: 'American (US)', guide: 'Use American spelling.' },
  uk: { label: 'British (UK)', guide: 'Use British spelling.' },
};

/* Long samples and rules would crowd out the text itself. */
export const VOICE_MAX_WORDS = 350;
export const RULES_MAX_CHARS = 1200;

/* The words the model is told not to use. Kept short on purpose: a very long list makes a model think about those words more. */
const BANNED =
  'delve, tapestry, realm, landscape, robust, seamless, pivotal, crucial, comprehensive, foster, elevate, empower, embark, harness, unlock, navigate, testament, showcase, underscore, myriad, plethora, meticulous, holistic, synergy, game-changer, cutting-edge, ever-evolving, transformative, vibrant, leverage, utilize';

const KEEP_RULES = [
  'Keep the meaning. Keep every fact, number, date, name, product, quote and link exactly as written.',
  'Never invent anything: no new facts, examples, stories, numbers or opinions.',
  'Never drop a point that the text makes.',
  'Keep the structure: the same paragraphs, headings and lists, in the same order. Keep Markdown symbols (#, -, *, 1.) if the text uses them.',
  "Don't add formatting the text doesn't have: no bold, italics, headings or bullet points.",
  'Write in the same language as the text.',
];

const HUMAN_RULES = [
  "Mix sentence lengths. Put some short sentences next to longer ones. Don't start several sentences in a row the same way.",
  'Use plain, concrete words. Say "use", not "leverage" or "utilize"; "help", not "facilitate"; "also", not "furthermore", "moreover" or "additionally".',
  'Cut filler: "It is important to note that", "In today\'s fast-paced world", "When it comes to", "In order to".',
  `Don't use these words, unless one is a name or the real topic: ${BANNED}.`,
  "Don't use long dashes (— or –) between words. Use a period, a comma, a colon or parentheses instead.",
  'Avoid stock patterns: "not only… but also", "It\'s not just X, it\'s Y", groups of three adjectives, rhetorical questions, and closing lines that sum up or praise ("In conclusion", "Overall", "Ultimately").',
  'Prefer the active voice: say who does what.',
  'Be direct. Use normal confidence: no hype and no extra hedging.',
];

const OUTPUT_RULE =
  'OUTPUT\nReply with the rewritten text only. No title, no intro like "Here is", no notes, and no quotation marks around it.';

/* A short checklist at the very end: models follow the last thing they read best. */
const FINAL_CHECK =
  'BEFORE YOU ANSWER, CHECK\n- No — or – between words.\n- No words from the "don\'t use" list.\n- No *asterisks*, bold or italics that the original text doesn\'t have.\n- Every number and name from the text is still there.';

const list = (lines: string[]) => lines.map((l) => `- ${l}`).join('\n');

/**
 * The instructions for the model. They depend only on the options, so they
 * are the same for every part of a long text, and Ollama can reuse them from
 * memory instead of reading them again for each part.
 */
export function systemPrompt(options: Options): string {
  const job = [
    STYLES[options.style].guide,
    STRENGTHS[options.strength].guide,
    TONES[options.tone].guide,
    LENGTHS[options.length].guide,
    SPELLINGS[options.spelling].guide,
  ].filter(Boolean);

  const parts = [
    'You are a skilled human editor. You rewrite text so it reads as if a thoughtful person wrote it: clear, natural and specific, never stiff or generic.',
    `THE JOB\n${list(job)}`,
    `ALWAYS\n${list(KEEP_RULES)}`,
    `SOUND HUMAN\n${list(HUMAN_RULES)}`,
  ];

  const voice = limitWords(options.voice.trim(), VOICE_MAX_WORDS);
  if (voice) {
    parts.push(
      `MATCH MY VOICE\nHere is a sample of my own writing. Copy its voice: sentence length, word choice, warmth and punctuation habits. Don't copy its content or facts.\n<sample>\n${voice}\n</sample>`,
    );
  }
  const rules = options.rules.trim().slice(0, RULES_MAX_CHARS);
  if (rules) parts.push(`MY RULES (these win over the rules above)\n${rules}`);

  parts.push(OUTPUT_RULE, FINAL_CHECK);
  return parts.join('\n\n');
}

/** The message for one part of the text. `before` is the end of the part before it (already rewritten), so the parts join smoothly. */
export function userMessage(text: string, { index = 0, count = 1, before = '' } = {}): string {
  if (count <= 1) return `Rewrite this text:\n\n<text>\n${text}\n</text>`;
  let m = `This is part ${index + 1} of ${count} of a longer text. Rewrite only this part.\n\n`;
  if (before) m += `For context, the part before it ends like this. Don't rewrite or repeat it:\n<before>\n${before}\n</before>\n\n`;
  return `${m}Rewrite this part:\n\n<text>\n${text}\n</text>`;
}

/* The second pass makes small, exact fixes, so it gets its own short instructions instead of "rewrite". */
export const POLISH_SYSTEM = [
  'You are a careful copy editor. You make only the changes you are asked for, and leave every other word as it is.',
  `ALWAYS\n${list(KEEP_RULES)}`,
  OUTPUT_RULE.replace('rewritten', 'edited'),
].join('\n\n');

/** Asks for a few exact fixes: robotic phrases that are still there, and long dashes (quoted with the words around them). */
export function polishMessage(text: string, phrases: string[], dashes: string[] = []): string {
  const asks: string[] = [];
  const unique = [...new Set(phrases.map((p) => p.toLowerCase()))];
  if (unique.length) {
    asks.push(
      `These phrases still sound robotic: ${unique.map((p) => `"${p}"`).join(', ')}. Replace each one with plain words that fit the sentence, or cut it if the sentence works without it.`,
    );
  }
  if (dashes.length) {
    asks.push(
      `Remove the long dash in each of these places: ${dashes.map((d) => `"${d}"`).join(', ')}. Rewrite just that sentence so it reads naturally without the dash: use a comma, a colon or parentheses, or make two full sentences (the second one starts with a capital letter).`,
    );
  }
  return `${asks.join(' ')} Change nothing else.\n\n<text>\n${text}\n</text>`;
}
