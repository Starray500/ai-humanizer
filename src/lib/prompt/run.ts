import type { ChatFn } from '../humanize';
import { stripEmphasis } from '../text';
import { normalizeChars, type CharFix, type CharProblem } from './ascii';
import { mapChecklist, parseChecklist } from './checklist';
import { fixWordDashes, type DashFix } from './code';
import { applyOps, changePairs, classifyEdit, type ChangePair, type EditOp } from './edits';
import { guardEdit, protectedItems } from './guard';
import {
  countStreamed,
  DRAFT_FORMAT,
  DRAFT_SYSTEM,
  draftMessage,
  EDITS_FORMAT,
  FIX_SYSTEM,
  fixMessage,
  FROZEN_SYSTEM,
  frozenMessage,
  readEdits,
  readSentences,
  type DraftItem,
} from './llm';
import { isMd5, md5 } from './md5';
import { REQUIREMENTS_MAX, VAGUE, WORDS_MAX, type ModeId } from './rules';
import { findBadPunctuation, findBanned, findFirstPerson, findHedges, findLabels, findNotJust, findVivid, isCommand } from './scan';
import { assemble, countWords, joinSentences, normalizeBody, parseStatement, splitSentences, type Sentence } from './statement';
import { validateFile, type Validation } from './validate';
import { parseVerdict, VERDICT_KINDS, type Verdict } from './verdict';

/*
 * One run of the task-prompt humanizer, start to finish:
 * 1. clean the characters and the format (no AI),
 * 2. do what the mode asks (draft, frozen or fix),
 * 3. validate the output and build the report (section 13).
 */

export interface PromptInput {
  /** The statement file: header, blank line, body. */
  file: string;
  mode: ModeId;
  /** Frozen and fix mode: the change to make, in plain words. Empty = no change. */
  change: string;
  /** Fix mode: the pasted panel output. */
  verdict: string;
  /** One line per behaviour the hidden tests pin. */
  checklist: string;
  /** The body that last passed the detector, or its md5. */
  passing: string;
  /** A repo's own terms that look like banned words, comma or line separated. */
  allow: string;
}

export interface Prepared {
  header: string[] | null;
  /** The body before cleaning, and after. */
  rawBody: string;
  body: string;
  charFixes: CharFix[];
  dashFixes: DashFix[];
  formatNotes: string[];
  unknown: CharProblem[];
}

export interface KeptSentence {
  sentence: string;
  reasons: string[];
}

export interface PassingInfo {
  given: boolean;
  how: 'text' | 'md5' | null;
  /** Is the input body the one that passed? null when nothing was given. */
  matches: boolean | null;
  /** The passing body, cleaned (when the text was given). */
  body?: string;
}

export interface PromptResult {
  mode: ModeId;
  file: string;
  prepared: Prepared;
  /** The cleaned input body, and the output body. */
  before: string;
  after: string;
  /** What the changes are measured against: the input body, or the last passing body when fix mode went back to it. */
  changesFrom: string;
  changes: ChangePair[];
  kept: KeptSentence[];
  /** What happened, in order. */
  notes: string[];
  /** Things for the user to check or decide. */
  flags: string[];
  inputCheck: Validation;
  outputCheck: Validation;
  passing: PassingInfo;
  verdict: Verdict | null;
  /** No hard failures: the file can be used. */
  final: boolean;
  modelCalls: number;
  seconds: number;
}

export interface PromptProgress {
  label: string;
  done?: number;
  total?: number;
}

export interface PromptHooks {
  signal?: AbortSignal;
  onProgress?: (p: PromptProgress) => void;
}

export const parseAllow = (text: string): string[] =>
  text
    .split(/[\n,]/)
    .map((t) => t.trim())
    .filter(Boolean);

/** Cleans a body: characters through the table, dashes between words, then the house format. */
export function cleanBody(text: string): {
  body: string;
  charFixes: CharFix[];
  dashFixes: DashFix[];
  formatNotes: string[];
  unknown: CharProblem[];
} {
  const chars = normalizeChars(text);
  const dashes = fixWordDashes(chars.text);
  const fmt = normalizeBody(dashes.text);
  return { body: fmt.text, charFixes: chars.fixes, dashFixes: dashes.fixes, formatNotes: fmt.notes, unknown: chars.unknown };
}

/** Step 1, with no AI: split the file, keep the header as it is, clean the body. */
export function prepare(file: string): Prepared {
  const notes: string[] = [];
  if (file.startsWith('\uFEFF')) notes.push('Removed the byte-order mark at the start of the file.');
  if (file.includes('\r')) notes.push('Changed Windows line endings (CRLF) to LF.');
  const text = file.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const st = parseStatement(text);
  const c = cleanBody(st.body);
  const shift = (line: number) => line + st.bodyLine - 1;
  return {
    header: st.header,
    rawBody: st.body,
    body: c.body,
    charFixes: c.charFixes.map((f) => ({ ...f, line: shift(f.line) })),
    dashFixes: c.dashFixes.map((f) => ({ ...f, line: shift(f.line) })),
    formatNotes: [...notes, ...c.formatNotes],
    unknown: c.unknown.map((u) => ({ ...u, line: shift(u.line) })),
  };
}

export function comparePassing(passing: string, body: string, rawBody: string): PassingInfo {
  const p = passing.trim();
  if (!p) return { given: false, how: null, matches: null };
  if (isMd5(p)) {
    const hash = p.toLowerCase();
    const candidates = [body, `${body}\n`, rawBody, rawBody.trim(), `${rawBody.trim()}\n`];
    return { given: true, how: 'md5', matches: candidates.some((c) => md5(c) === hash) };
  }
  const st = parseStatement(p.replace(/\r\n?/g, '\n'));
  const passingBody = cleanBody(st.header ? st.body : p).body;
  return { given: true, how: 'text', matches: passingBody === body, body: passingBody };
}

/** Does this input need the AI at all? (Frozen with no change is a pure check.) */
export function needsModel(input: Pick<PromptInput, 'mode' | 'change' | 'verdict'>): boolean {
  if (input.mode === 'draft') return true;
  if (input.mode === 'frozen') return !!input.change.trim();
  const kinds = parseVerdict(input.verdict).kinds;
  return !!input.change.trim() || kinds.some((k) => k !== 'requirements');
}

/* ---------- Draft: edit sentence by sentence, keep any sentence whose edit fails the guard ---------- */

/** What looks like an AI tell in a sentence, for the AI to fix. */
function tellsIn(sentence: string, i: number, allow: string[]): string[] {
  const notes: string[] = [];
  if (i > 0 && isCommand(sentence)) notes.push('it is a command: state what must hold instead');
  for (const m of findBanned(sentence, allow)) if (!VAGUE.includes(m.label ?? '')) notes.push(`"${m.text}" is a banned word (${m.tip})`);
  for (const m of findVivid(sentence)) notes.push(`"${m.text}" is vivid or idiomatic: use an ordinary word`);
  for (const m of findHedges(sentence)) notes.push(`"${m.text}" is a hedge: state it plainly`);
  for (const m of findLabels(sentence)) notes.push(`"${m.text}" is a label: write a plain sentence`);
  for (const m of findNotJust(sentence)) notes.push(`"${m.text}" is a "not just X, but Y" pattern`);
  for (const m of findFirstPerson(sentence)) notes.push(`"${m.text}" is first person`);
  for (const m of findBadPunctuation(sentence)) notes.push(`"${m.text}" isn't allowed`);
  return notes;
}

/** Cleans one sentence from the AI: plain spacing, no Markdown emphasis, ASCII only. */
function cleanSentence(text: string, original: string): { text: string; problem: string | null } {
  let t = stripEmphasis(text.replace(/\s+/g, ' ').trim());
  if (/^["“].*["”]$/.test(t) && !/^["“]/.test(original)) t = t.slice(1, -1).trim();
  const chars = normalizeChars(t);
  if (chars.unknown.length)
    return { text: original, problem: `it used characters outside the table (${chars.unknown.map((u) => u.code).join(', ')})` };
  return { text: fixWordDashes(chars.text).text, problem: null };
}

const vagueCount = (s: string, w: string) => (s.toLowerCase().match(new RegExp(`(?<![\\w-])${w.replace('.', '\\.')}`, 'g')) ?? []).length;

async function draftRewrite(
  body: string,
  chat: ChatFn,
  allow: string[],
  hooks: PromptHooks,
): Promise<{ body: string; kept: KeptSentence[]; notes: string[] }> {
  const sentences = splitSentences(body);
  const items: DraftItem[] = sentences.map((s, i) => ({ id: i + 1, text: s.text, notes: tellsIn(s.text, i, allow) }));
  hooks.onProgress?.({ label: 'Editing sentences', done: 0, total: items.length });
  const raw = await chat({
    messages: [
      { role: 'system', content: DRAFT_SYSTEM },
      { role: 'user', content: draftMessage(body, items, allow) },
    ],
    temperature: 0.3,
    format: DRAFT_FORMAT,
    signal: hooks.signal,
    onText: (t) => hooks.onProgress?.({ label: 'Editing sentences', done: Math.min(countStreamed(t), items.length), total: items.length }),
  });
  const answer = readSentences(raw);
  const kept: KeptSentence[] = [];
  const out: Sentence[] = sentences.map((s, i) => {
    const proposed = answer.get(i + 1);
    if (proposed === undefined) {
      if (items[i].notes.length) kept.push({ sentence: s.text, reasons: ['the AI skipped it'] });
      return s;
    }
    const { text, problem } = cleanSentence(proposed, s.text);
    if (problem) {
      kept.push({ sentence: s.text, reasons: [problem] });
      return s;
    }
    if (text === s.text) return s;
    const reasons = guardEdit(s.text, text, { mode: 'draft', context: body, allow });
    for (const w of VAGUE) {
      if (vagueCount(text, w) < vagueCount(s.text, w)) reasons.push(`it replaced "${w}", but the concrete rule isn't in your text`);
    }
    if (reasons.length) {
      kept.push({ sentence: s.text, reasons });
      return s;
    }
    return { ...s, text };
  });

  // Never push a body over the word limit: undo the edits that grew the most.
  const notes: string[] = [];
  const limit = Math.max(WORDS_MAX, countWords(body));
  const growth = out.map((s, i) => ({ i, grew: countWords(s.text) - countWords(sentences[i].text) })).sort((a, b) => b.grew - a.grew);
  for (const g of growth) {
    if (countWords(joinSentences(out)) <= limit || g.grew <= 0) break;
    kept.push({ sentence: sentences[g.i].text, reasons: [`the edit made the body longer than ${WORDS_MAX} words`] });
    out[g.i] = sentences[g.i];
  }
  const result = joinSentences(out);
  if (result === body) notes.push('The AI found nothing it could change safely, so the body is unchanged.');
  return { body: result, kept, notes };
}

/* ---------- Frozen and fix: the AI names exact edits, the program applies them ---------- */

const describe = (op: EditOp) =>
  op.op === 'delete' ? `delete "${op.text}"` : op.op === 'replace' ? `replace "${op.old}" with "${op.new}"` : `insert "${op.text}"`;

async function askEdits(system: string, message: string, chat: ChatFn, hooks: PromptHooks) {
  hooks.onProgress?.({ label: 'Finding the exact words to change' });
  const raw = await chat({
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: message },
    ],
    temperature: 0.1,
    format: EDITS_FORMAT,
    signal: hooks.signal,
  });
  return readEdits(raw);
}

/** Frozen mode: deletions, plus at most one inserted sentence or one fragment fix. All or nothing. */
async function frozenEdit(
  body: string,
  change: string,
  chat: ChatFn,
  hooks: PromptHooks,
): Promise<{ body: string; notes: string[]; flags: string[] }> {
  const { edits, note } = await askEdits(FROZEN_SYSTEM, frozenMessage(body, change), chat, hooks);
  const unchanged = (why: string) => ({ body, notes: [`The body is unchanged: ${why}`], flags: [] });
  if (!edits.length) return unchanged(note || "the AI found no edit that fits frozen mode's limits.");
  const other = edits.filter((e) => e.op !== 'delete');
  if (other.length > 1)
    return unchanged(`the change needs ${other.length} rewordings or insertions, and frozen mode allows one. ${note}`.trim());
  const applied = applyOps(body, edits);
  if (applied.errors.length) return unchanged(applied.errors.join(' '));
  const shape = classifyEdit(body, applied.body);
  if (!shape.ok) return unchanged(shape.reason);
  const flags: string[] = [];
  for (const e of edits) {
    if (e.op !== 'delete') continue;
    const lost = protectedItems(e.text).filter((p) => p.kind !== 'list item');
    if (lost.length) flags.push(`The deletion removed ${lost.map((p) => p.text).join(', ')}. Check that no test needs it.`);
  }
  if (other[0])
    flags.push(
      `Frozen mode allows one ${other[0].op === 'insert' ? 'new sentence' : 'fragment fix'}, and it was used: ${describe(other[0])}. Insertions failed the detector about half the time; pure deletions always passed.`,
    );
  return { body: applied.body, notes: [`Applied: ${edits.map(describe).join('; ')}.${note ? ` ${note}` : ''}`], flags };
}

/** Fix mode edits for the panel items: each edit is checked on its own, and skipped if it would lose meaning. */
async function fixEdits(
  body: string,
  input: PromptInput,
  checklist: string[],
  allow: string[],
  chat: ChatFn,
  hooks: PromptHooks,
): Promise<{ body: string; notes: string[]; flags: string[] }> {
  const { edits, note } = await askEdits(FIX_SYSTEM, fixMessage(body, input.verdict, checklist, input.change), chat, hooks);
  const notes: string[] = [];
  const flags: string[] = [];
  let current = body;
  const mapped = (text: string) =>
    new Set(
      mapChecklist(checklist, text)
        .filter((m) => m.mapped)
        .map((m) => m.line),
    );
  for (const e of edits) {
    if (e.op === 'replace') {
      const problems = guardEdit(e.old, e.new, { mode: 'fix', context: body, allow });
      if (problems.length) {
        flags.push(`Skipped "${e.old}" to "${e.new}": ${problems.join('; ')}.`);
        continue;
      }
    }
    if (e.op === 'insert') {
      const problems = guardEdit('', e.text, { mode: 'fix', context: body, allow }).filter((p) => p !== 'the new text is empty');
      if (problems.length) {
        flags.push(`Skipped the new sentence "${e.text}": ${problems.join('; ')}.`);
        continue;
      }
    }
    const next = applyOps(current, [e]);
    if (next.errors.length) {
      flags.push(`Skipped an edit: ${next.errors.join(' ')}`);
      continue;
    }
    if (e.op === 'delete' && checklist.length) {
      const was = mapped(current);
      const lostLines = [...was].filter((l) => !mapped(next.body).has(l));
      if (lostLines.length) {
        flags.push(`Kept "${e.text}": the checklist line "${lostLines[0]}" needs it.`);
        continue;
      }
    }
    if (e.op === 'delete') {
      const lost = protectedItems(e.text).filter((p) => p.kind !== 'list item');
      if (lost.length) flags.push(`Deleted "${e.text}", which named ${lost.map((p) => p.text).join(', ')}. Check that no test needs it.`);
    }
    current = next.body;
    notes.push(`Applied: ${describe(e)}${e.reason ? ` (${e.reason})` : ''}.`);
  }
  if (!edits.length) notes.push(`The AI found no exact edit for the panel items.${note ? ` ${note}` : ''}`);
  else if (note) notes.push(note);
  return { body: current, notes, flags };
}

/* ---------- The whole run ---------- */

export async function runPrompt(input: PromptInput, chat: ChatFn | null, hooks: PromptHooks = {}): Promise<PromptResult> {
  const started = Date.now();
  let modelCalls = 0;
  const counted: ChatFn | null = chat
    ? (req) => {
        modelCalls++;
        return chat(req);
      }
    : null;
  const needChat = (): ChatFn => {
    if (!counted) throw new Error('This needs the AI model. Connect Ollama first.');
    return counted;
  };

  hooks.onProgress?.({ label: 'Checking characters and format' });
  const prep = prepare(input.file);
  const allow = parseAllow(input.allow);
  const checklist = parseChecklist(input.checklist);
  const inputCheck = validateFile(input.file, { checklist, allow });
  const before = prep.body;
  const passing = comparePassing(input.passing, before, prep.rawBody);
  const verdict = input.mode === 'fix' ? parseVerdict(input.verdict) : null;

  let mode = input.mode;
  let after = before;
  let changesFrom = before;
  let frozenBase: string | undefined;
  let kept: KeptSentence[] = [];
  const notes: string[] = [];
  const flags: string[] = [];

  if (mode === 'draft' && passing.matches) {
    mode = 'frozen';
    notes.push('This body is the one that last passed the detector, so it was not rewritten: it ran in frozen mode instead of draft.');
  }

  if (prep.unknown.length) {
    notes.push(
      `Stopped before any edit: ${prep.unknown.length} character${prep.unknown.length === 1 ? '' : 's'} aren't in the ASCII table. Replace them (see the positions below) and run it again.`,
    );
  } else if (!before.trim()) {
    notes.push('The body is empty, so there was nothing to edit.');
  } else if (mode === 'frozen') {
    frozenBase = before;
    if (!input.change.trim()) notes.push('No change was asked for, so the body is unchanged apart from the character and format fixes.');
    else {
      const r = await frozenEdit(before, input.change, needChat(), hooks);
      after = r.body;
      notes.push(...r.notes);
      flags.push(...r.flags);
    }
  } else if (mode === 'draft') {
    const r = await draftRewrite(before, needChat(), allow, hooks);
    after = r.body;
    kept = r.kept;
    notes.push(...r.notes);
  } else {
    const v = verdict ?? parseVerdict(input.verdict);
    if (!input.verdict.trim()) notes.push('Fix mode needs the panel verdict. Paste it and run again.');
    else if (!v.kinds.length) notes.push("Couldn't tell which check failed from the verdict. Paste the panel's full output.");
    for (const k of v.kinds) notes.push(`${VERDICT_KINDS[k].label}: ${VERDICT_KINDS[k].action}`);

    if (v.kinds.includes('ai') && passing.how === 'text' && passing.body && !passing.matches) {
      // The body passed before and failed only after an edit: go back to the passing text, and make a smaller edit.
      after = changesFrom = frozenBase = passing.body;
      notes.push('Went back to the last passing text, because rewrites of a passing text failed every time.');
      if (input.change.trim()) {
        const r = await frozenEdit(passing.body, input.change, needChat(), hooks);
        after = r.body;
        notes.push(...r.notes);
        flags.push(...r.flags);
      } else
        flags.push('Make your change again as a smaller edit: write it in "Change to make" (frozen limits apply), or use frozen mode.');
      const others = v.kinds.filter((k) => k !== 'ai' && k !== 'requirements');
      if (others.length) flags.push('The other panel items were about the failed version. Re-check them on this one.');
    } else {
      let current = before;
      const editKinds = v.kinds.filter((k) => k === 'directive' || k === 'inferable' || k === 'necessary' || k === 'alignment');
      if (editKinds.length || input.change.trim()) {
        const r = await fixEdits(current, input, checklist, allow, needChat(), hooks);
        current = r.body;
        notes.push(...r.notes);
        flags.push(...r.flags);
      }
      if (v.kinds.includes('ai')) {
        if (passing.matches) {
          flags.push("This body is the one that passed before. The detector's score can vary, so it wasn't rewritten.");
        } else {
          if (passing.how === 'md5')
            flags.push("The last passing md5 doesn't match this body. Paste the passing text itself to go back to it.");
          const r = await draftRewrite(current, needChat(), allow, hooks);
          current = r.body;
          kept = r.kept;
          notes.push('Made a plainer draft of the whole body, one sentence at a time.', ...r.notes);
        }
      }
      after = current;
    }
    if (v.items.length)
      notes.push(
        `The panel listed ${v.items.length} necessary-information item${v.items.length === 1 ? '' : 's'}. Three or more fail the check, so aim for 2 or fewer.`,
      );
  }

  hooks.onProgress?.({ label: 'Checking the result' });
  const file = assemble(prep.header, after);
  const outputCheck = validateFile(file, {
    originalHeader: prep.header,
    mode: frozenBase !== undefined ? 'frozen' : mode,
    frozenBase,
    checklist,
    allow,
  });

  // Things for the user to check or decide.
  for (const w of VAGUE) {
    if (vagueCount(after, w)) flags.push(`"${w}" stands in for a rule. Say what exactly should happen; the humanizer won't invent it.`);
  }
  const req = outputCheck.requirements;
  if (req.count > REQUIREMENTS_MAX) {
    flags.push(`About ${req.count} requirements. Rewording doesn't lower the count, so nothing was deleted for it.`);
    for (const l of req.longLists)
      flags.push(`This list of ${l.items.length} targets could become one rule plus exclusions: ${l.items.slice(0, 6).join(', ')}...`);
    if (req.shortest.length)
      flags.push(`The shortest requirement clauses, if you need to cut: ${req.shortest.map((s) => `"${s}"`).join('; ')}.`);
  }
  if (prep.charFixes.some((f) => f.suspicious))
    flags.push(
      'Look-alike letters (Cyrillic or Greek that look Latin) were replaced. They are sometimes used to trick detectors: check where they came from.',
    );
  const review = prep.charFixes.filter((f) => f.review).length + prep.dashFixes.length;
  if (review)
    flags.push(
      `${review} dash, arrow or symbol replacement${review === 1 ? ' depends' : 's depend'} on the sentence. Read ${review === 1 ? 'it' : 'them'} again.`,
    );

  return {
    mode,
    file,
    prepared: prep,
    before,
    after,
    changesFrom,
    changes: changePairs(changesFrom, after),
    kept,
    notes,
    flags,
    inputCheck,
    outputCheck,
    passing,
    verdict,
    final: outputCheck.failures.length === 0,
    modelCalls,
    seconds: Math.round((Date.now() - started) / 1000),
  };
}
