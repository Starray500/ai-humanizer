import { useMemo } from 'react';
import { joinParts, type Part } from '../lib/humanize';
import type { LengthId } from '../lib/prompts';
import { missingFacts, stats, varietyLabel, type TextStats } from '../lib/text';
import styles from './Checks.module.css';

interface Row {
  label: string;
  help: string;
  before: string;
  after: string;
  /** Did the new text get better (+1), worse (−1) or neither (0)? */
  trend: -1 | 0 | 1;
}

const fmt = (n: number | null, digits = 0) => (n === null ? '–' : n.toFixed(digits));
const compare = (a: number | null, b: number | null, better: 'lower' | 'higher'): -1 | 0 | 1 => {
  if (a === null || b === null || Math.abs(a - b) < 0.05) return 0;
  return (better === 'lower' ? b < a : b > a) ? 1 : -1;
};

function rows(a: TextStats, b: TextStats): Row[] {
  return [
    {
      label: 'Robotic phrases',
      help: 'Words and patterns that sound machine-made.',
      before: String(a.robotic),
      after: String(b.robotic),
      trend: compare(a.robotic, b.robotic, 'lower'),
    },
    {
      label: 'Long dashes (—)',
      help: 'Many long dashes are a common AI habit.',
      before: String(a.dashes),
      after: String(b.dashes),
      trend: compare(a.dashes, b.dashes, 'lower'),
    },
    {
      label: 'Sentence variety',
      help: 'People mix short and long sentences.',
      before: varietyLabel(a.variety),
      after: varietyLabel(b.variety),
      trend: compare(a.variety, b.variety, 'higher'),
    },
    {
      label: 'Average sentence',
      help: 'Words per sentence.',
      before: a.avg === null ? '–' : `${fmt(a.avg)} words`,
      after: b.avg === null ? '–' : `${fmt(b.avg)} words`,
      trend: 0,
    },
    {
      label: 'Reading grade',
      help: 'School grade needed to read it easily. Lower is easier.',
      before: fmt(a.grade, 1),
      after: fmt(b.grade, 1),
      trend: compare(a.grade, b.grade, 'lower'),
    },
    { label: 'Words', help: 'The length of the text.', before: String(a.words), after: String(b.words), trend: 0 },
  ];
}

const TREND = { 1: 'Better', 0: '', [-1]: 'Worse' } as const;

/** Before → after numbers, plus warnings for numbers or links that went missing. Read these before you use the text. */
export function Checks({ parts, length }: { parts: Part[]; length: LengthId }) {
  const { table, missing, ratio } = useMemo(() => {
    const before = joinParts(parts, 'before');
    const after = joinParts(parts, 'after');
    const a = stats(before);
    const b = stats(after);
    return { table: rows(a, b), missing: missingFacts(before, after), ratio: a.words ? b.words / a.words : 1 };
  }, [parts]);

  const warnings: string[] = [];
  if (missing.numbers.length) {
    warnings.push(
      `These numbers from your text are not in the new version: ${missing.numbers.join(', ')}. Check that no fact was changed or lost.`,
    );
  }
  if (missing.links.length) warnings.push(`These links or emails are missing from the new version: ${missing.links.join(', ')}.`);
  if (ratio < (length === 'shorter' ? 0.55 : 0.7))
    warnings.push(`The new version is ${Math.round((1 - ratio) * 100)}% shorter. Check that nothing important is missing.`);
  if (ratio > 1.4)
    warnings.push(`The new version is ${Math.round((ratio - 1) * 100)}% longer. Check that the AI didn't add things you didn't say.`);

  return (
    <section className={styles.checks} aria-labelledby="checks-title">
      <div className={styles.head}>
        <h2 id="checks-title">Checks</h2>
        <p>A quick before-and-after. These numbers are a guide: always read the text yourself.</p>
      </div>

      {warnings.length > 0 ? (
        <ul className={styles.warnings} role="alert">
          {warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      ) : (
        <p className={styles.ok}>All numbers and links from your text are still there.</p>
      )}

      <div className={styles.scroll}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Check</th>
              <th scope="col">Before</th>
              <th scope="col">After</th>
            </tr>
          </thead>
          <tbody>
            {table.map((r) => (
              <tr key={r.label}>
                <th scope="row">
                  {r.label}
                  <span className={styles.help}>{r.help}</span>
                </th>
                <td>{r.before}</td>
                <td>
                  <span className={r.trend === 1 ? styles.better : r.trend === -1 ? styles.worse : undefined}>{r.after}</span>
                  {r.trend !== 0 && <span className={styles.trend}>{TREND[r.trend]}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
