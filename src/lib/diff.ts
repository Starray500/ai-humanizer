import { countWords } from './text';

/*
 * A word-by-word diff ("what changed?") between the original and the new text.
 * It uses the classic longest-common-subsequence method: find the longest run
 * of tokens both texts share in order; everything else was removed or added.
 */

export interface DiffOp {
  op: 'same' | 'del' | 'add';
  text: string;
}

// Words, single punctuation marks and runs of spaces are separate tokens.
const TOKEN_RE = /[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*|\s+|[^\s\p{L}\p{N}]/gu;
// Any run of spaces counts as one space (or one line break), so spacing changes don't show up as edits.
const keyOf = (t: string) => (/^\s+$/.test(t) ? (t.includes('\n') ? '\n' : ' ') : t);
// The table needs (a × b) cells; this keeps it under about 24 MB.
const MAX_CELLS = 6_000_000;

export function diffWords(a: string, b: string): DiffOp[] {
  const A = a.match(TOKEN_RE) ?? [];
  const B = b.match(TOKEN_RE) ?? [];
  const ops: DiffOp[] = [];

  // Skip the parts that are the same at the start and the end: cheap, and it makes the table much smaller.
  let s = 0;
  while (s < A.length && s < B.length && keyOf(A[s]) === keyOf(B[s])) s++;
  let ea = A.length;
  let eb = B.length;
  while (ea > s && eb > s && keyOf(A[ea - 1]) === keyOf(B[eb - 1])) {
    ea--;
    eb--;
  }
  for (let i = 0; i < s; i++) ops.push({ op: 'same', text: B[i] });

  const a2 = A.slice(s, ea);
  const b2 = B.slice(s, eb);
  const n = a2.length;
  const m = b2.length;
  if (n && m && (n + 1) * (m + 1) <= MAX_CELLS) {
    // L[i][j] = length of the longest common subsequence of a2[i..] and b2[j..], in one flat array.
    const W = m + 1;
    const L = new Uint32Array((n + 1) * W);
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        L[i * W + j] = keyOf(a2[i]) === keyOf(b2[j]) ? L[(i + 1) * W + j + 1] + 1 : Math.max(L[(i + 1) * W + j], L[i * W + j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (keyOf(a2[i]) === keyOf(b2[j])) {
        ops.push({ op: 'same', text: b2[j] });
        i++;
        j++;
      } else if (L[(i + 1) * W + j] >= L[i * W + j + 1]) ops.push({ op: 'del', text: a2[i++] });
      else ops.push({ op: 'add', text: b2[j++] });
    }
    while (i < n) ops.push({ op: 'del', text: a2[i++] });
    while (j < m) ops.push({ op: 'add', text: b2[j++] });
  } else {
    // Too big to compare word by word: show it as one big change.
    for (const t of a2) ops.push({ op: 'del', text: t });
    for (const t of b2) ops.push({ op: 'add', text: t });
  }
  for (let i = eb; i < B.length; i++) ops.push({ op: 'same', text: B[i] });
  return tidy(ops);
}

/**
 * Makes the diff easy to read. Neighbouring tokens of the same kind are joined,
 * a lone space between two changes becomes part of the change, and inside
 * each changed stretch the removed words come first, then the new ones.
 */
function tidy(ops: DiffOp[]): DiffOp[] {
  type Run = { op: DiffOp['op'] | 'both'; text: string };
  const runs: Run[] = [];
  for (const o of ops) {
    const last = runs[runs.length - 1];
    if (last && last.op === o.op) last.text += o.text;
    else runs.push({ ...o });
  }
  for (let i = 1; i < runs.length - 1; i++) {
    const r = runs[i];
    if (r.op === 'same' && /^[ \t]+$/.test(r.text) && runs[i - 1].op !== 'same' && runs[i + 1].op !== 'same') r.op = 'both';
  }
  const out: DiffOp[] = [];
  let del = '';
  let add = '';
  const push = () => {
    if (del) out.push({ op: 'del', text: del });
    if (add) out.push({ op: 'add', text: add });
    del = add = '';
  };
  for (const r of runs) {
    if (r.op === 'same') {
      push();
      out.push({ op: 'same', text: r.text });
    } else if (r.op === 'del') del += r.text;
    else if (r.op === 'add') add += r.text;
    else {
      del += r.text;
      add += r.text;
    }
  }
  push();
  return out;
}

const PARA_RE = /\n[ \t]*\n+/;

/** Compares paragraph by paragraph when both texts have the same paragraphs, which keeps the diff small and clear. */
export function diffText(a: string, b: string): DiffOp[] {
  const pa = a.trim().split(PARA_RE);
  const pb = b.trim().split(PARA_RE);
  if (pa.length > 1 && pa.length === pb.length) {
    return pa.flatMap((p, i) => (i ? [{ op: 'same' as const, text: '\n\n' }, ...diffWords(p, pb[i])] : diffWords(p, pb[i])));
  }
  return diffWords(a.trim(), b.trim());
}

/** How much of the original wording was changed, from 0 (nothing) to 1 (everything). */
export function changeShare(ops: DiffOp[]): number {
  let same = 0;
  let del = 0;
  for (const o of ops) {
    if (o.op === 'same') same += countWords(o.text);
    else if (o.op === 'del') del += countWords(o.text);
  }
  return same + del ? del / (same + del) : 0;
}
