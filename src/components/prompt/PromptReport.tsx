import { useEffect, useState, type ReactNode } from 'react';
import { copyText } from '../../lib/clipboard';
import { formatReport } from '../../lib/prompt/report';
import { MODES, REQUIREMENTS_MAX, WORDS_MAX } from '../../lib/prompt/rules';
import type { PromptResult } from '../../lib/prompt/run';
import type { Issue } from '../../lib/prompt/validate';
import { Button } from '../Button';
import { CheckIcon, CopyIcon } from '../icons';
import panel from '../Panel.module.css';
import styles from './Prompt.module.css';

const where = (i: Issue) => (i.line ? `${i.line}:${i.col ?? 1}` : '');
const show = (s: string) => (s === ' ' ? '(space)' : s === '\n' ? '(line break)' : s === '' ? '(deleted)' : `"${s}"`);

function Block({ title, children, count }: { title: string; children: ReactNode; count?: number }) {
  return (
    <section className={styles.block}>
      <h3>
        {title}
        {count !== undefined && <span className={styles.count}>{count}</span>}
      </h3>
      {children}
    </section>
  );
}

function IssueList({ items, tone }: { items: Issue[]; tone: 'bad' | 'warn' }) {
  return (
    <ul className={`${styles.issues} ${tone === 'bad' ? styles.issuesBad : styles.issuesWarn}`}>
      {items.map((i, k) => (
        <li key={k}>
          {where(i) && <span className={styles.pos}>{where(i)}</span>}
          {i.message}
        </li>
      ))}
    </ul>
  );
}

/** Everything the run did and found (section 13), so each change can be checked line by line. */
export function PromptReport({ result: r }: { result: PromptResult }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  const out = r.outputCheck;
  const p = r.prepared;
  const chars = p.charFixes.length + p.dashFixes.length + p.unknown.length;
  const inputOnly = r.inputCheck.failures.length;

  return (
    <section className={styles.report} aria-labelledby="prompt-report">
      <div className={styles.reportHead}>
        <div>
          <h2 id="prompt-report">Report</h2>
          <p>
            {MODES[r.mode].label} mode · {r.inputCheck.words} to {out.words} words (limit {WORDS_MAX}) · about{' '}
            {r.inputCheck.requirements.count} to {out.requirements.count} requirements (limit about {REQUIREMENTS_MAX})
            {r.modelCalls > 0 && ` · ${r.modelCalls} AI ${r.modelCalls === 1 ? 'call' : 'calls'}, ${r.seconds}s`}
          </p>
        </div>
        <Button size="sm" icon={copied ? <CheckIcon /> : <CopyIcon />} onClick={() => void copyText(formatReport(r)).then(setCopied)}>
          {copied ? 'Copied' : 'Copy report'}
        </Button>
      </div>

      {r.final ? (
        <p className={styles.statusOk}>Ready: the result has no hard failures. Read the changes below before you use it.</p>
      ) : (
        <p className={styles.statusBad} role="alert">
          Not final: {out.failures.length} hard failure{out.failures.length === 1 ? '' : 's'} left. Fix{' '}
          {out.failures.length === 1 ? 'it' : 'them'} before you use this file.
        </p>
      )}

      {r.notes.length > 0 && (
        <Block title="What happened">
          <ul className={styles.list}>
            {r.notes.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        </Block>
      )}

      {out.failures.length > 0 && (
        <Block title="Hard failures in the result" count={out.failures.length}>
          <IssueList items={out.failures} tone="bad" />
        </Block>
      )}

      {(r.flags.length > 0 || r.kept.length > 0) && (
        <Block title="Check these">
          {r.flags.length > 0 && (
            <ul className={`${styles.issues} ${styles.issuesWarn}`}>
              {r.flags.map((f, i) => (
                <li key={i}>{f}</li>
              ))}
            </ul>
          )}
          {r.kept.length > 0 && (
            <>
              <p className={styles.sub}>Left as you wrote them, because the AI's edit would have changed the meaning:</p>
              <ul className={styles.kept}>
                {r.kept.map((k, i) => (
                  <li key={i}>
                    <q>{k.sentence}</q>
                    <span>{k.reasons.join('; ')}.</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Block>
      )}

      <Block title="Changes" count={r.changes.length}>
        {r.changes.length ? (
          <div className={styles.scroll}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Before</th>
                  <th scope="col">After</th>
                </tr>
              </thead>
              <tbody>
                {r.changes.map((c, i) => (
                  <tr key={i}>
                    <td>
                      <del className={panel.del}>{c.old || '(nothing)'}</del>
                    </td>
                    <td>{c.new ? <ins className={panel.ins}>{c.new}</ins> : <span className={styles.muted}>(deleted)</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className={styles.muted}>No wording changed.</p>
        )}
      </Block>

      {(chars > 0 || p.formatNotes.length > 0) && (
        <Block title="Characters and format" count={chars || undefined}>
          {chars > 0 && (
            <div className={styles.scroll}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Line:col</th>
                    <th scope="col">Character</th>
                    <th scope="col">Became</th>
                  </tr>
                </thead>
                <tbody>
                  {p.unknown.map((u, i) => (
                    <tr key={`u${i}`} className={styles.rowBad}>
                      <td className={styles.pos}>
                        {u.line}:{u.col}
                      </td>
                      <td>
                        <code>{u.code}</code> {u.name} <q>{u.char}</q>
                      </td>
                      <td>Not in the table: replace it yourself</td>
                    </tr>
                  ))}
                  {p.charFixes.map((f, i) => (
                    <tr key={`c${i}`}>
                      <td className={styles.pos}>
                        {f.line}:{f.col}
                      </td>
                      <td>
                        <code>{f.code}</code> {f.name}
                        {f.invisible ? (
                          ' (invisible)'
                        ) : (
                          <>
                            {' '}
                            <q>{f.char}</q>
                          </>
                        )}
                        {f.suspicious && <span className={styles.tag}>look-alike</span>}
                      </td>
                      <td>
                        <code>{show(f.to)}</code>
                        {f.review && <span className={styles.tag}>read again</span>}
                      </td>
                    </tr>
                  ))}
                  {p.dashFixes.map((f, i) => (
                    <tr key={`d${i}`}>
                      <td className={styles.pos}>
                        {f.line}:{f.col}
                      </td>
                      <td>
                        dash between words <code>{show(f.from)}</code>
                      </td>
                      <td>
                        <code>{show(f.to)}</code>
                        <span className={styles.tag}>read again</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {p.formatNotes.length > 0 && (
            <ul className={styles.list}>
              {p.formatNotes.map((n, i) => (
                <li key={i}>{n}</li>
              ))}
            </ul>
          )}
        </Block>
      )}

      {out.checklist.length > 0 && (
        <Block title="Fact checklist" count={out.checklist.length}>
          <ul className={styles.checklist}>
            {out.checklist.map((m, i) => (
              <li key={i} className={m.mapped ? styles.mapped : styles.unmapped}>
                <strong>{m.mapped ? 'Covered' : 'Missing'}:</strong> {m.line}
                {m.sentence && (
                  <span>
                    {m.mapped ? 'by' : 'closest'}: <q>{m.sentence}</q>
                    {m.missing.length > 0 && ` (missing ${m.missing.join(', ')})`}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </Block>
      )}

      {out.warnings.length > 0 && (
        <Block title="Warnings" count={out.warnings.length}>
          <IssueList items={out.warnings} tone="warn" />
        </Block>
      )}

      {inputOnly > 0 && (
        <details className={styles.inputIssues}>
          <summary>
            Your file before the clean-up had {inputOnly} hard failure{inputOnly === 1 ? '' : 's'}
          </summary>
          <IssueList items={r.inputCheck.failures} tone="bad" />
        </details>
      )}
    </section>
  );
}
