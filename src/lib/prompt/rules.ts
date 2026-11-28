/*
 * The fixed rules for Olympus task prompts (HUMANIZER_RULES.md), as data.
 * Every check in this folder reads its words and limits from here, so a rule
 * changes in one place.
 */

export type ModeId = 'draft' | 'frozen' | 'fix';

export const MODES: Record<ModeId, { label: string; hint: string }> = {
  draft: {
    label: 'Draft',
    hint: 'No version has passed yet. The AI may reshape sentences, one at a time, and keeps every name, number and qualifier.',
  },
  frozen: {
    label: 'Frozen',
    hint: 'A version already passed. Only deletions, one short new sentence, or one fragment fix. Nothing is reworded.',
  },
  fix: {
    label: 'Fix',
    hint: 'Paste the panel verdict. It deletes or reframes only what the panel flagged, and never rewrites a passing text.',
  },
};

/** Section 6: about 150 words is the target, 151 to 160 is a warning, more than 160 fails. */
export const WORDS_TARGET = 150;
export const WORDS_MAX = 160;
export const REQUIREMENTS_MAX = 12;
export const SENTENCE_WARN_WORDS = 50;
export const MAX_COLONS = 2;
export const MAX_SEMICOLONS = 2;
export const MAX_PARENS = 3;

/* ---------- Header (section 5) ---------- */

export const HEADER_KEYS = ['URL', 'Commit', 'Title', 'Type', 'Repository', 'Language'] as const;
export const TASK_TYPES = ['feature', 'bugfix', 'optimization', 'refactor', 'enhancement'] as const;

/* ---------- Banned words and phrases (section 9) ---------- */

export interface Banned {
  /** The word as the rules list it. */
  label: string;
  /** A regular expression source (case-insensitive, whole words only). */
  src: string;
  /** What to do instead. */
  tip: string;
}

const B = (label: string, src: string, tip: string): Banned => ({ label, src, tip });

export const BANNED: readonly Banned[] = [
  B('ensure', 'ensur(?:e|es|ed|ing)', 'state the result instead'),
  B('robust', 'robust(?:ly|ness)?', 'cut it, or say what it must survive'),
  B('seamless', 'seamless(?:ly)?', 'cut it'),
  B('comprehensive', 'comprehensive(?:ly)?', 'cut it'),
  B('leverage', 'leverag(?:e|es|ed|ing)', 'use'),
  B('utilize', 'utili[sz](?:e|es|ed|ing|ation)', 'use'),
  B('facilitate', 'facilitat(?:e|es|ed|ing)', 'help, allow'),
  B('in order to', 'in order to', 'to'),
  B('it is important to note', "it(?: is|['’]s) important to note(?: that)?", 'cut it'),
  B("it's worth noting", "it(?: is|['’]s) worth noting(?: that)?", 'cut it'),
  B('additionally', 'additionally', 'cut it'),
  B('furthermore', 'furthermore', 'cut it'),
  B('moreover', 'moreover', 'cut it'),
  B('notably', 'notably', 'cut it'),
  B('delve', 'delv(?:e|es|ed|ing)', 'cut it'),
  B('streamline', 'streamlin(?:e|es|ed|ing)', 'simplify'),
  B('crucial', 'crucial(?:ly)?', 'cut it'),
  B('pivotal', 'pivotal', 'cut it'),
  B('paramount', 'paramount', 'cut it'),
  B('meticulous', 'meticulous(?:ly)?', 'cut it'),
  B('myriad', 'myriad', 'many'),
  B('plethora', 'plethora', 'many'),
  B('foster', 'foster(?:s|ed|ing)?', 'help'),
  B('bolster', 'bolster(?:s|ed|ing)?', 'strengthen'),
  B('underscore (the verb)', 'underscor(?:es|ed|ing)|to underscore', 'show'),
  B('showcase', 'showcas(?:e|es|ed|ing)', 'show'),
  B('elevate', 'elevat(?:e|es|ed|ing)', 'raise'),
  B('empower', 'empower(?:s|ed|ing|ment)?', 'let'),
  B('holistic', 'holistic(?:ally)?', 'cut it'),
  B('intricate', 'intricate(?:ly)?', 'cut it'),
  B('nuanced', 'nuanced', 'cut it'),
  B('tapestry', 'tapestr(?:y|ies)', 'cut it'),
  B('landscape', 'landscapes?', 'cut it'),
  B('realm', 'realms?', 'area'),
  B('cutting-edge', 'cutting[- ]edge', 'cut it'),
  B('state-of-the-art', 'state[- ]of[- ]the[- ]art', 'cut it'),
  B('harness', 'harness(?:es|ed|ing)?', 'use'),
  B('embark', 'embark(?:s|ed|ing)?', 'start'),
  B('unlock', 'unlock(?:s|ed|ing)?', 'allow'),
  B('a wide range of', 'an? wide range of', 'cut it'),
  B('a variety of', 'an? variety of', 'cut it'),
  B('plays a key role', 'plays? an? key role', 'say what it does'),
  B('serves as', 'serv(?:e|es|ed|ing) as', 'is'),
  B('is designed to', '(?:is|are) designed to', 'say what it does'),
  B('aims to', 'aims? to', 'say what it does'),
  B('seeks to', 'seeks? to', 'say what it does'),
  B('should be able to', 'should be able to', 'should'),
  B('in summary', 'in summary', 'cut it'),
  B('in conclusion', 'in conclusion', 'cut it'),
  B('overall', 'overall', 'cut it'),
  B('this feature introduces', 'this feature introduces', 'open with the problem or the ask'),
  B('this task', 'this task', 'open with the problem or the ask'),
  B('this feature', 'this feature', 'name the behaviour'),
  B('the goal is', 'the goal is', 'state the ask'),
  B('note that', 'note that', 'cut it'),
  B('please', 'please', 'cut it'),
  B('make sure', 'mak(?:e|es|ing) sure', 'state the result instead'),
  B('gracefully', 'gracefully', 'say exactly what happens'),
  B('appropriately', 'appropriately', 'say exactly what happens'),
  B('as expected', 'as expected', 'say exactly what happens'),
  B('etc.', 'etc\\.?', 'name every item'),
  B('and/or', 'and/or', 'pick "and" or "or"'),
];

/** Words that stand in for a rule (section 7). If the input has one, the humanizer keeps it and flags it: it never invents the rule. */
export const VAGUE = ['gracefully', 'appropriately', 'as expected', 'etc.'];

/* ---------- Words that carry test meaning (section 4) ---------- */

/**
 * Groups of words whose count must not change when a sentence is edited.
 * Inside a group the words may trade places ("never send" becomes "will not
 * be resent"), but the group's total must stay the same. That keeps every
 * qualifier and never adds a new promise.
 */
export interface GuardGroup {
  name: string;
  /** Regular expression sources, matched case-insensitively as whole words. */
  words: string[];
  /** Fix mode may add words of this group (a qualifying insertion), but never remove them. */
  mayGrowInFix: boolean;
}

const single = (w: string): GuardGroup => ({ name: w, words: [w], mayGrowInFix: true });

export const GUARD_GROUPS: readonly GuardGroup[] = [
  { name: 'negation (not, never, no)', words: ['not', "n['’]t", 'never', 'no', 'none', 'nothing', 'nor', 'cannot'], mayGrowInFix: false },
  {
    name: 'universal (every, all, each, always, any)',
    words: ['every', 'each', 'all', 'always', 'any', 'everything', 'anything'],
    mayGrowInFix: false,
  },
  { name: 'option (can, may, optional)', words: ["can(?!['’]t)", 'may', 'optional', 'optionally'], mayGrowInFix: false },
  ...[
    'exactly',
    'exact',
    'approximately',
    'approximate',
    'only',
    'at least',
    'at most',
    'in order',
    'including',
    'except',
    'too',
    'also',
    'still',
    'both',
    'either',
    'without',
    'unless',
    'once',
    'before',
    'after',
    'per',
    'default',
  ].map(single),
  ...['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'].map((w) => ({
    ...single(w),
    mayGrowInFix: false,
  })),
];

/* ---------- Things a body must not contain (section 7) ---------- */

/** Test leakage. Checked on the whole body, including code: a backticked test name still leaks. */
export const LEAKAGE_ANYWHERE = [
  /\btest_\w+/,
  /\b\w+_test\b/,
  /\btests?\/[\w./-]*/,
  /\bconftest\b/,
  /\bpytest\b/i,
  /\b\w+\.(?:test|spec)\.[jt]sx?\b/,
];
/** Test leakage in prose (outside code). */
export const LEAKAGE_PROSE = [
  /\bthe tests?\b/i,
  /\b(?:hidden|unit|integration|regression) tests?\b/i,
  /\btest (?:file|case|suite|helper|name)s?\b/i,
  /\bfixtures?\b/i,
];

/** Known acronyms, so the caps check doesn't flag them (section 12, calibration traps). */
export const ACRONYMS = new Set(
  (
    'HTTP HTTPS DC AC RFC RFCS API APIS JSON XML YAML TOML CSV TSV SQL URL URLS URI ID IDS IO CPU GPU RAM TCP UDP IP TLS SSL DNS CLI GUI UI UX OS ' +
    'PDF PNG SVG HTML CSS JS TS UTF ASCII UUID GUID AWS GCP CI CD PR SDK JWT REST RPC GRPC MQTT AMQP SMTP IMAP FTP SSH NAN NA PSIS LOO WAIC ELPD ' +
    'LPD MCMC NUTS HMC ODE PDE FFT GC KB MB GB TB NTP UTC ISO EOF NULL TRUE FALSE NONE AST VM JVM GIL ORM DB CRUD HMAC SHA MD AES RSA OAUTH SAML ' +
    'LDAP CORS CSRF XSS DOM SSE WS RSS ATOM MIME BOM CRLF LF TTL QOS SLA SLO RMS RMSE MSE MAE GPS LTS ABI FPS RGB RGBA HDF NETCDF IEEE IEC MIT BSD GPL'
  ).split(' '),
);

/** Ordinary words written in caps for emphasis. */
export const EMPHASIS_WORDS = new Set(
  (
    'MUST NOT NEVER ALWAYS ONLY ALL EVERY EACH ANY NO DO DONT SHOULD WILL SHALL IMPORTANT NOTE WARNING EXACTLY BEFORE AFTER WITHOUT CANNOT ' +
    'REQUIRED OPTIONAL MAY AND OR BUT THE THIS THAT ALSO STILL BOTH EITHER UNLESS ONCE PER NEW OLD YES'
  ).split(' '),
);

/** Labels that make a body read like a template (section 9). */
export const LABELS =
  /(?:^|(?<=[.:;]\s))(?:Note|Notes|Important|Requirements?|Edge cases?|Example|Examples|Summary|Goal|Context|Background|Constraints?|Acceptance criteria|Expected behaviou?r|Warning|TODO)\s*:/gi;

/* ---------- Hints for the AI (draft mode) ---------- */

/** Verbs that start a command ("Reject a metric ..."). A chain of commands failed the detector (section 8). */
export const COMMAND_VERBS = new Set(
  (
    'accept add allow avoid call change convert create delete do emit expose fix handle ignore implement keep let make move never always parse preserve ' +
    'provide raise read reject remove rename replace report retain return send skip store support throw treat update use validate write ensure give'
  ).split(' '),
);

/** Vivid or idiomatic words that failed the detector (section 8, Appendix B). */
export const VIVID = [
  'break',
  'breaks',
  'broke',
  'drop',
  'drops',
  'dropped',
  'point at',
  'points at',
  'hit',
  'hits',
  'partway',
  'the rest',
  'blow up',
  'blows up',
  'choke',
  'chokes',
  'swallow',
  'swallows',
  'bail',
  'bails',
  'kick off',
  'kicks off',
  'bubble up',
  'bubbles up',
  'spin up',
  'wire up',
  'hook up',
  'trip over',
  'a lot of',
];
