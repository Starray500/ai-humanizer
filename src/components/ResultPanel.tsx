import { useEffect, useId, useMemo, useState } from 'react';
import type { RunState } from '../hooks/useHumanizer';
import { changeShare, diffText, type DiffOp } from '../lib/diff';
import { joinParts, leftovers } from '../lib/humanize';
import { clock } from '../lib/format';
import { findRobotic } from '../lib/text';
import { Button } from './Button';
import { DiffView } from './DiffView';
import { CheckIcon, CopyIcon, RefreshIcon, StopIcon, WandIcon } from './icons';
import { MarkedText } from './MarkedText';
import styles from './Panel.module.css';

export type View = 'text' | 'changes';

interface Props {
  run: RunState;
  view: View;
  onViewChange: (v: View) => void;
  onStop: () => void;
  onRetry: () => void;
  onFix: () => void;
  canRun: boolean;
}

/** Counts the seconds since `startedAt`, once a second. */
function Elapsed({ startedAt }: { startedAt: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return <span className={styles.timer}>{clock((now - startedAt) / 1000)}</span>;
}

/** Copies text to the clipboard, with a fallback for browsers that block the Clipboard API. */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const box = document.createElement('textarea');
    box.value = text;
    box.style.position = 'fixed';
    box.style.opacity = '0';
    document.body.append(box);
    box.select();
    const ok = document.execCommand('copy');
    box.remove();
    return ok;
  }
}

const ERROR_HELP: Record<string, string> = {
  down: 'Ollama stopped answering. Check that it is running (see the help box at the top), then try again.',
  nomodel: 'That AI model is not installed any more. Choose another one in Settings.',
  timeout: 'Ollama took too long to answer. If your Mac is on battery, plug it in and try again.',
};

export function ResultPanel({ run, view, onViewChange, onStop, onRetry, onFix, canRun }: Props) {
  const id = useId();
  const [copied, setCopied] = useState(false);
  const busy = run.phase === 'writing' || run.phase === 'polishing';

  const output = useMemo(() => joinParts(run.parts, 'after'), [run.parts]);
  const hits = useMemo(() => findRobotic(output), [output]);
  const left = useMemo(() => leftovers(output), [output]);
  // The diff is made part by part (each part is small), then joined.
  const ops = useMemo<DiffOp[]>(
    () =>
      run.parts.flatMap((p, i) => [
        ...diffText(p.before, p.after),
        ...(i < run.parts.length - 1 ? [{ op: 'same' as const, text: p.sep }] : []),
      ]),
    [run.parts],
  );
  const share = useMemo(() => changeShare(ops), [ops]);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  const showResult = run.parts.length > 0 && !busy;
  const fixCount = left.phrases.length + left.dashes.length;

  return (
    <section className={`${styles.panel} ${styles.result}`} aria-labelledby={`${id}-title`} aria-busy={busy}>
      <div className={styles.head}>
        <h2 id={`${id}-title`} className={styles.title}>
          Human version
        </h2>
        {showResult && (
          <div className={styles.tabs} role="group" aria-label="Show">
            <button type="button" aria-pressed={view === 'text'} onClick={() => onViewChange('text')}>
              Text
            </button>
            <button type="button" aria-pressed={view === 'changes'} onClick={() => onViewChange('changes')}>
              Changes
            </button>
          </div>
        )}
      </div>

      <div className={styles.body}>
        {busy && (
          <>
            <div className={styles.output}>
              {run.live}
              <span className={styles.caret} aria-hidden="true" />
            </div>
          </>
        )}

        {!busy && run.phase === 'idle' && (
          <div className={styles.empty}>
            <p className={styles.emptyTitle}>Your new text will appear here.</p>
            <ul>
              <li>Pick a style and a strength above.</li>
              <li>Paste your text on the left and press Humanize.</li>
              <li>Then check the changes and the numbers below before you use it.</li>
            </ul>
          </div>
        )}

        {!busy && run.phase === 'error' && (
          <div className={styles.error} role="alert">
            <p className={styles.errorTitle}>Something went wrong.</p>
            <p>{(run.errorCode && ERROR_HELP[run.errorCode]) || run.error}</p>
            {run.errorCode && !ERROR_HELP[run.errorCode] && run.error && <p className={styles.errorDetail}>{run.error}</p>}
            <Button size="sm" icon={<RefreshIcon />} onClick={onRetry} disabled={!canRun}>
              Try again
            </Button>
          </div>
        )}

        {showResult && run.phase !== 'error' && (view === 'text' ? <MarkedText text={output} hits={hits} /> : <DiffView ops={ops} />)}
      </div>

      <div className={styles.foot}>
        {busy ? (
          <>
            <p className={styles.meta} role="status">
              {run.phase === 'polishing' ? 'Fixing the last robotic phrases' : 'Writing'}
              {run.partCount > 1 && ` part ${run.part + 1} of ${run.partCount}`}… <Elapsed startedAt={run.startedAt} />
            </p>
            <Button icon={<StopIcon />} onClick={onStop}>
              Stop
            </Button>
          </>
        ) : showResult && run.phase !== 'error' ? (
          <>
            <p className={styles.meta}>
              {view === 'changes' ? `About ${Math.round(share * 100)}% of your words changed` : `Done in ${clock(run.seconds)}`}
            </p>
            <div className={styles.actions}>
              {fixCount > 0 && (
                <Button
                  icon={<WandIcon />}
                  onClick={onFix}
                  disabled={!canRun}
                  title="Ask the AI to replace only these, and change nothing else"
                >
                  Fix {fixCount} {fixCount === 1 ? 'leftover' : 'leftovers'}
                </Button>
              )}
              <Button
                variant="primary"
                icon={copied ? <CheckIcon /> : <CopyIcon />}
                onClick={() => void copyText(output).then((ok) => setCopied(ok))}
              >
                {copied ? 'Copied' : 'Copy'}
              </Button>
            </div>
          </>
        ) : null}
      </div>
    </section>
  );
}
