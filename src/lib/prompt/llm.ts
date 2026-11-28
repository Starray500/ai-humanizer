import type { EditOp } from './edits';
import { BANNED, VAGUE } from './rules';

/*
 * What the AI is asked to do in each mode, and how its answers are read.
 * The answers are JSON (Ollama enforces the shape), so the program, not the
 * model, decides what ends up in the file.
 */

// Vague words stay: the concrete rule isn't in the text, and the model must never invent one.
const BANNED_LIST = BANNED.filter((b) => !VAGUE.includes(b.label))
  .map((b) => b.label.replace(/ \(the verb\)$/, ''))
  .join(', ');

/** Sentence pairs from the user's own passing rewrites (Appendix B): the shape of the change, not words to copy. */
const EXAMPLES = [
  [
    'Reject a metric that produces nothing writable, in batch formats too.',
    'Metrics which cannot be outputted should be rejected, in batch formats too.',
  ],
  ['Never send an accepted metric again.', 'Accepted metrics will not be resent.'],
  ['DC grids break a lot of pandapower.', "DC networks aren't handled correctly."],
  [
    'When the toolbox renumbers or drops buses, DC elements and converters still point at the old ones.',
    'When the toolbox renumbers or removes buses, DC components and converters still reference the old ones.',
  ],
  [
    'Make the power flow, topology, toolbox and diagnostic agree on which buses are supplied.',
    'The power flow, topology, toolbox and diagnostic must agree on which buses are supplied.',
  ],
];

export const DRAFT_SYSTEM = `You are a careful copy editor for task prompts: short statements of what a code change must do. A detector blocks text that reads as machine-written. You make the smallest changes that remove AI tells from the user's draft, one sentence at a time. You never write new prose.

NEVER CHANGE
- The meaning of any requirement. A sentence that reads better but means something different is a failure.
- Anything in backticks, every name (plugins, functions, options, columns, error types), numbers, units, status codes, defaults and formulas. Copy them character for character. Keep every operator and parenthesis: "N * mean(d)", never "Nmean(d)".
- These words, wherever they are: exactly, exact, only, every, each, all, any, never, not, no, always, at least, at most, including, except, too, also, still, both, either, without, unless, once, before, after, per, default, can, may, cannot. Keep each one attached to the same clause.
- Never add a requirement, example, default, reason or background. Never add "every", "all", "always", "never" or "only".
- Never swap a technical word for a synonym. If the text says "renumbered", write "renumbered".
- Never turn "must" into "can", or "can" into "must".
- Plain or slightly clunky wording is fine. Leave it alone.
- Keep vague words (${VAGUE.join(', ')}) exactly as they are. Never replace one with a rule you made up.

CHANGE, ONLY WHERE A SENTENCE HAS THE PROBLEM
- A command after the first sentence ("Reject a metric...", "Never send...") becomes a statement of what must hold ("Metrics which ... should be rejected", "Accepted metrics will not be resent"). The first sentence may stay a direct ask.
- Vivid, idiomatic or compressed words become ordinary ones: "break" to "aren't handled correctly", "drops" to "removes", "point at" to "reference".
- A sentence that joins two unrelated rules with ", and" may become two sentences.
- Remove these words: ${BANNED_LIST}.

NEVER ADD
Casual tone, slang, jokes, first person (I, we, our), questions, exclamation marks, "please", filler, a list of three for rhythm, "not just X but Y", colons, semicolons, dashes between words, arrows, "&", Markdown, invisible characters or look-alike letters.

EXAMPLES OF THE CHANGE (before, then after)
${EXAMPLES.map(([a, b]) => `- ${a}\n  ${b}`).join('\n')}

OUTPUT
JSON only: {"sentences":[{"id":1,"text":"..."}]}, one entry for every id you were given, in order. "text" is the edited sentence (two sentences if you split one). If a sentence has no problem, return it exactly as it is.`;

export interface DraftItem {
  id: number;
  text: string;
  /** What looks like an AI tell in this sentence. */
  notes: string[];
}

export function draftMessage(body: string, items: DraftItem[], allow: string[]): string {
  const keep = allow.length ? `\nThese are the repo's own terms. Keep them as they are: ${allow.join(', ')}.\n` : '';
  const list = items.map((i) => ({ id: i.id, text: i.text, ...(i.notes.length ? { notes: i.notes } : {}) }));
  return `The whole body, for context:\n<body>\n${body}\n</body>\n${keep}\nEdit these sentences. The notes say what looks like an AI tell; a sentence without notes usually needs no change.\n${JSON.stringify(list, null, 1)}`;
}

export const DRAFT_FORMAT = {
  type: 'object',
  properties: {
    sentences: {
      type: 'array',
      items: { type: 'object', properties: { id: { type: 'integer' }, text: { type: 'string' } }, required: ['id', 'text'] },
    },
  },
  required: ['sentences'],
};

const EDIT_RULES = `Reply with JSON only: {"edits":[...],"note":"..."}. Each edit is one of:
- {"op":"delete","text":"<exact words to remove>","reason":"..."}: for a clause, include the comma or semicolon before it.
- {"op":"replace","old":"<exact words>","new":"<new words>","reason":"..."}
- {"op":"insert","after":"<exact end of the sentence to insert after>","text":"<one short plain sentence>","reason":"..."}
"text", "old" and "after" must be copied exactly from the body, character for character. Keep every name, number, code span and qualifier (only, every, too, at least...). Never add banned words, first person, questions, dashes between words or Markdown.`;

export const FROZEN_SYSTEM = `You make one small, exact change to a task prompt that has already passed an AI detector. Any rewording makes it fail again, so you never reword it. You only say which exact words to delete or replace; a program applies your edit.

ALLOWED
- Delete words, a clause or a sentence. As many deletes as the change needs.
- At most ONE of these: insert one short plain sentence (only when the user asks for a new requirement), or replace one short fragment (only to correct a wrong fact).
NOT ALLOWED
Reordering, synonym swaps, merging or splitting sentences, tone changes, or "improving" anything else.
If the change can't be made within these limits, return {"edits":[]} and say why in "note".

${EDIT_RULES}`;

export function frozenMessage(body: string, change: string): string {
  return `The body:\n<body>\n${body}\n</body>\n\nThe change to make: ${change.trim()}`;
}

export const FIX_SYSTEM = `You fix a task prompt after a review panel flagged it. You never rewrite it: you say which exact words to delete or replace, and a program applies the edits.

- "Only necessary information" items and "inferable" clauses: delete the quoted fragment. If it holds a fact that a checklist line needs, fold that one fact into a nearby sentence with a "replace" instead, or leave it and say why in "note".
- Step commands ("directive_list"), such as "so rename it to X": replace the command with the end state, such as "so after this change the class lives under X". Keep every name.
- An alignment warning about a blanket phrase: the smallest qualifying insertion, done as a "replace" of the fragment with the same fragment plus the qualifier. Never broaden anything.
- "Too many requirements" and "AI-generated" voice: don't edit for these here.

${EDIT_RULES}`;

export function fixMessage(body: string, verdict: string, checklist: string[], change: string): string {
  const facts = checklist.length
    ? `\n\nThe fact checklist (behaviour the tests pin, which must stay):\n${checklist.map((l) => `- ${l}`).join('\n')}`
    : '';
  const extra = change.trim() ? `\n\nThe user also asks: ${change.trim()}` : '';
  return `The body:\n<body>\n${body}\n</body>\n\nThe panel verdict:\n<verdict>\n${verdict.trim()}\n</verdict>${facts}${extra}`;
}

export const EDITS_FORMAT = {
  type: 'object',
  properties: {
    edits: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          op: { type: 'string', enum: ['delete', 'replace', 'insert'] },
          text: { type: 'string' },
          old: { type: 'string' },
          new: { type: 'string' },
          after: { type: 'string' },
          reason: { type: 'string' },
        },
        required: ['op'],
      },
    },
    note: { type: 'string' },
  },
  required: ['edits'],
};

/* ---------- Reading the answers ---------- */

export class ModelAnswerError extends Error {
  constructor(detail: string) {
    super(`The AI's answer couldn't be read (${detail}). Nothing was changed. Try again.`);
    this.name = 'ModelAnswerError';
  }
}

/** Parses JSON, also when the model wrapped it in a code fence or a sentence. */
export function parseJson(raw: string): unknown {
  const t = raw.trim();
  try {
    return JSON.parse(t);
  } catch {
    const a = t.indexOf('{');
    const b = t.lastIndexOf('}');
    if (a !== -1 && b > a) {
      try {
        return JSON.parse(t.slice(a, b + 1));
      } catch {
        /* fall through */
      }
    }
    throw new ModelAnswerError('not JSON');
  }
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null;
const str = (x: unknown) => (typeof x === 'string' ? x : '');

export function readSentences(raw: string): Map<number, string> {
  const data = parseJson(raw);
  const list = isObj(data) && Array.isArray(data.sentences) ? data.sentences : null;
  if (!list) throw new ModelAnswerError('no "sentences" list');
  const out = new Map<number, string>();
  for (const s of list) if (isObj(s) && typeof s.id === 'number' && typeof s.text === 'string') out.set(s.id, s.text);
  return out;
}

export function readEdits(raw: string): { edits: EditOp[]; note: string } {
  const data = parseJson(raw);
  if (!isObj(data) || !Array.isArray(data.edits)) throw new ModelAnswerError('no "edits" list');
  const edits: EditOp[] = [];
  for (const e of data.edits) {
    if (!isObj(e)) continue;
    const reason = str(e.reason) || undefined;
    if (e.op === 'delete' && str(e.text)) edits.push({ op: 'delete', text: str(e.text), reason });
    else if (e.op === 'replace' && str(e.old)) edits.push({ op: 'replace', old: str(e.old), new: str(e.new), reason });
    else if (e.op === 'insert' && str(e.after) && str(e.text)) edits.push({ op: 'insert', after: str(e.after), text: str(e.text), reason });
  }
  return { edits, note: str(data.note) };
}

/** How many sentences the streamed JSON has finished, for the progress line. */
export const countStreamed = (soFar: string): number => (soFar.match(/"text"\s*:\s*"(?:[^"\\]|\\.)*"/g) ?? []).length;
