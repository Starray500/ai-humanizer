import { diffWords, type DiffOp } from '../diff';
import { countWords } from './statement';

/*
 * Small, exact edits. In frozen and fix mode the AI never writes the body:
 * it names the exact words to delete or replace, and this code applies them.
 * So every other character stays byte-for-byte the same.
 */

export type EditOp =
  | { op: 'delete'; text: string; reason?: string }
  | { op: 'replace'; old: string; new: string; reason?: string }
  | { op: 'insert'; after: string; text: string; reason?: string };

export interface ChangePair {
  old: string;
  new: string;
}

const straight = (s: string) => s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"');

/** Finds a fragment in the body. It must appear exactly once; small differences (quotes, end punctuation, spaces) are forgiven. */
export function locate(body: string, fragment: string): { index: number; length: number } | { error: string } {
  const tries = [
    fragment,
    straight(fragment).trim(),
    straight(fragment)
      .trim()
      .replace(/[.,;:]+$/, ''),
    straight(fragment).replace(/\s+/g, ' ').trim(),
  ];
  for (const f of [...new Set(tries)].filter(Boolean)) {
    const first = body.indexOf(f);
    if (first === -1) continue;
    if (body.indexOf(f, first + 1) !== -1) return { error: `"${f}" appears more than once, so it's not clear which one to change` };
    return { index: first, length: f.length };
  }
  return { error: `"${fragment.trim()}" isn't in the text` };
}

/** Removes text and tidies the seam: no double spaces, no space before punctuation, no "; ." or empty "()". */
export function deleteAt(body: string, index: number, length: number): string {
  let b = body.slice(0, index);
  let a = body.slice(index + length);
  for (let pass = 0; pass < 2; pass++) {
    if (/\($/.test(b) && /^\s*\)/.test(a)) {
      b = b.slice(0, -1);
      a = a.replace(/^\s*\)/, '');
    }
    if (/ $/.test(b) && /^ /.test(a)) a = a.slice(1);
    if (/ $/.test(b) && /^[.,;:)]/.test(a)) b = b.slice(0, -1);
    if (/[,;:]$/.test(b) && /^[.,;:]/.test(a)) b = b.slice(0, -1);
    if (/^ *$|\n$/.test(b)) a = a.replace(/^ +/, '');
    if (/^ *(?:\n|$)/.test(a)) b = b.replace(/ +$/, '');
  }
  return b + a;
}

export interface Applied {
  body: string;
  done: (EditOp & { ok: true })[];
  errors: string[];
}

/** Applies edits one after another. An edit that can't be placed exactly is skipped and reported. */
export function applyOps(body: string, ops: EditOp[]): Applied {
  let out = body;
  const done: (EditOp & { ok: true })[] = [];
  const errors: string[] = [];
  for (const op of ops) {
    const target = op.op === 'delete' ? op.text : op.op === 'replace' ? op.old : op.after;
    if (!target?.trim()) {
      errors.push(`An edit had no text to find (${op.op}).`);
      continue;
    }
    const at = locate(out, target);
    if ('error' in at) {
      errors.push(`Couldn't ${op.op === 'insert' ? 'insert after' : op.op} ${at.error}.`);
      continue;
    }
    if (op.op === 'delete') out = deleteAt(out, at.index, at.length);
    else if (op.op === 'replace') out = out.slice(0, at.index) + op.new.trim() + out.slice(at.index + at.length);
    else {
      const end = at.index + at.length;
      out = `${out.slice(0, end)} ${op.text.trim()}${out.slice(end).replace(/^ (?=\S)/, ' ')}`.replace(/ {2,}/g, ' ');
    }
    done.push({ ...op, ok: true });
  }
  return { body: out, done, errors };
}

/* ---------- What changed ---------- */

interface Hunk {
  del: string;
  add: string;
  /** The unchanged text between the previous change and this one. */
  gap: string;
}

const hasWord = (s: string) => /[A-Za-z0-9]/.test(s);

/** The changed stretches of a diff, in order. */
function rawHunks(ops: DiffOp[]): Hunk[] {
  const out: Hunk[] = [];
  let cur: Hunk | null = null;
  let gap = '';
  for (const o of ops) {
    if (o.op === 'same') {
      if (cur) out.push(cur);
      cur = null;
      gap += o.text;
      continue;
    }
    if (!cur) {
      cur = { del: '', add: '', gap };
      gap = '';
    }
    if (o.op === 'del') cur.del += o.text;
    else cur.add += o.text;
  }
  if (cur) out.push(cur);
  return out.filter((h) => h.del.trim() !== h.add.trim());
}

/** Joins changes that are only a word or two apart in the same sentence, when `when` agrees. */
function merge(hs: Hunk[], when: (a: Hunk, b: Hunk) => boolean): Hunk[] {
  const out: Hunk[] = [];
  for (const h of hs) {
    const last = out[out.length - 1];
    if (last && countWords(h.gap) <= 2 && !/[.!?]\s/.test(h.gap) && when(last, h)) {
      last.del += h.gap + h.del;
      last.add += h.gap + h.add;
    } else out.push({ ...h });
  }
  return out;
}

const hunks = (before: string, after: string) => rawHunks(diffWords(before, after));

/** Every change as an (old fragment, new fragment) pair. */
export function changePairs(before: string, after: string): ChangePair[] {
  return merge(hunks(before, after), () => true)
    .map((h) => ({ old: h.del.trim(), new: h.add.trim() }))
    .filter((p) => p.old !== p.new);
}

export interface EditShape {
  ok: boolean;
  deletions: number;
  insertions: number;
  replacements: number;
  reason: string;
}

/**
 * Frozen mode allows any number of deletions plus at most one inserted short
 * sentence or one replaced fragment. Anything else (rewording, reordering,
 * synonym swaps) is a rewrite.
 */
export function classifyEdit(before: string, after: string): EditShape {
  const shape: EditShape = { ok: true, deletions: 0, insertions: 0, replacements: 0, reason: '' };
  // Two rewordings a word apart are one fragment fix; deletions stay separate.
  for (const h of merge(hunks(before, after), (a, b) => hasWord(a.add) && hasWord(b.add))) {
    if (!hasWord(h.add)) shape.deletions++;
    else if (!hasWord(h.del)) {
      shape.insertions++;
      const s = h.add.trim();
      if (countWords(s) > 30 || !/[.]$/.test(s) || !/^[A-Z`"(0-9]/.test(s)) {
        shape.ok = false;
        shape.reason = `"${s}" was added, and it isn't one short full sentence.`;
      }
    } else {
      shape.replacements++;
      if (countWords(h.del) > 15 || countWords(h.add) > 15) {
        shape.ok = false;
        shape.reason = `"${h.del.trim()}" became "${h.add.trim()}": that's a rewrite, not a fragment fix.`;
      }
    }
  }
  if (shape.insertions + shape.replacements > 1) {
    shape.ok = false;
    shape.reason = `${shape.insertions + shape.replacements} places were reworded or added. Frozen mode allows deletions plus one new sentence or one fragment fix.`;
  }
  return shape;
}
