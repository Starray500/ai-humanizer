import { MODES, WORDS_MAX } from './rules';
import type { PromptResult } from './run';
import type { Issue } from './validate';

/*
 * The report as plain text (section 13), for "Copy report": the mode, the
 * counts, every change as an (old, new) pair, every character replaced, the
 * checklist mapping, the flags, and the validator results for the output.
 */

const where = (i: { line?: number; col?: number }) => (i.line ? `line ${i.line}${i.col ? `, col ${i.col}` : ''}: ` : '');
const issues = (list: Issue[]) => list.map((i) => `- ${where(i)}${i.message}`);
const section = (title: string, lines: string[]) => (lines.length ? [`${title}:`, ...lines, ''] : []);

export function formatReport(r: PromptResult): string {
  const out = r.outputCheck;
  const p = r.prepared;
  const lines = [
    'Task prompt report',
    `Mode: ${MODES[r.mode].label.toLowerCase()}`,
    `Status: ${r.final ? 'ready (no hard failures)' : `NOT FINAL (${out.failures.length} hard failure${out.failures.length === 1 ? '' : 's'})`}`,
    `Words: ${r.inputCheck.words} before, ${out.words} after (limit ${WORDS_MAX})`,
    `Requirements (estimate): ${r.inputCheck.requirements.count} before, ${out.requirements.count} after`,
    '',
    ...section(
      'What happened',
      r.notes.map((n) => `- ${n}`),
    ),
    ...section(
      'Check these',
      r.flags.map((f) => `- ${f}`),
    ),
    ...section(
      'Sentences left as they were',
      r.kept.map((k) => `- "${k.sentence}" (${k.reasons.join('; ')})`),
    ),
    ...section(
      'Changes (old, then new)',
      r.changes.map((c, i) => `${i + 1}. "${c.old}" became ${c.new ? `"${c.new}"` : 'nothing (deleted)'}`),
    ),
    ...section('Characters replaced', [
      ...p.charFixes.map(
        (f) =>
          `- line ${f.line}, col ${f.col}: ${f.code} ${f.name} became ${f.to ? `"${f.to}"` : 'nothing'}${f.suspicious ? ' (look-alike)' : ''}`,
      ),
      ...p.dashFixes.map((f) => `- line ${f.line}, col ${f.col}: dash "${f.from}" became "${f.to}"`),
      ...p.unknown.map((u) => `- line ${u.line}, col ${u.col}: ${u.code} ${u.name} is NOT in the table: replace it yourself`),
    ]),
    ...section(
      'Format',
      p.formatNotes.map((n) => `- ${n}`),
    ),
    ...section(
      'Fact checklist',
      out.checklist.map((m) => `- [${m.mapped ? 'ok' : 'MISSING'}] ${m.line}${m.sentence ? ` -> "${m.sentence}"` : ''}`),
    ),
    ...section('Hard failures (output)', issues(out.failures)),
    ...section('Warnings (output)', issues(out.warnings)),
  ];
  if (!out.failures.length && !out.warnings.length) lines.push('The validator found nothing in the output.');
  return lines.join('\n').trimEnd() + '\n';
}
