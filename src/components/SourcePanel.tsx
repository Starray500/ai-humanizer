import { useId, useMemo, useRef, type KeyboardEvent } from 'react';
import { estimateSeconds } from '../lib/humanize';
import { countWords, findRobotic, groupHits } from '../lib/text';
import { formatDuration } from '../lib/format';
import { Button } from './Button';
import { SparkIcon, TrashIcon } from './icons';
import styles from './Panel.module.css';

interface Props {
  value: string;
  onChange: (text: string) => void;
  onSubmit: () => void;
  canSubmit: boolean;
  busy: boolean;
  submitLabel: string;
  /** Why the button is off, if it is (shown under it). */
  blockedReason?: string;
  onExample: () => void;
}

const MAX_CHIPS = 8;
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.userAgent);

export function SourcePanel({ value, onChange, onSubmit, canSubmit, busy, submitLabel, blockedReason, onExample }: Props) {
  const id = useId();
  const ref = useRef<HTMLTextAreaElement>(null);
  const words = countWords(value);
  // useMemo: only search again when the text changes, not on every render (the page re-renders while text streams in).
  const hits = useMemo(() => findRobotic(value), [value]);
  const groups = useMemo(() => groupHits(hits), [hits]);

  /** Selects the next place where this phrase appears, so it's easy to find in a long text. */
  const showPhrase = (phrase: string) => {
    const box = ref.current;
    if (!box) return;
    const all = hits.filter((h) => h.text.toLowerCase() === phrase);
    const next = all.find((h) => h.start >= box.selectionEnd) ?? all[0];
    if (!next) return;
    box.focus();
    box.setSelectionRange(next.start, next.end);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && canSubmit) {
      e.preventDefault();
      onSubmit();
    }
  };

  return (
    <section className={styles.panel} aria-labelledby={`${id}-title`}>
      <div className={styles.head}>
        <h2 id={`${id}-title`} className={styles.title}>
          <label htmlFor={id}>Your text</label>
        </h2>
        {value && (
          <Button variant="ghost" size="sm" icon={<TrashIcon />} onClick={() => onChange('')} disabled={busy}>
            Clear
          </Button>
        )}
      </div>

      <textarea
        id={id}
        ref={ref}
        className={styles.textarea}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        readOnly={busy}
        spellCheck
        placeholder="Paste the text you want to make sound more human: a report, an email, an article…"
      />

      {!value && (
        <p className={styles.emptyHint}>
          No text yet?{' '}
          <button type="button" className={styles.link} onClick={onExample}>
            Try an example
          </button>
        </p>
      )}

      {groups.length > 0 && (
        <div className={styles.chips}>
          <p className={styles.chipsLabel}>
            <strong>{hits.length}</strong> robotic {hits.length === 1 ? 'phrase' : 'phrases'} found. Click one to find it:
          </p>
          <ul>
            {groups.slice(0, MAX_CHIPS).map((g) => (
              <li key={g.text}>
                <button type="button" className={styles.chip} onClick={() => showPhrase(g.text)} title={`Try: ${g.tip}`}>
                  {g.text}
                  {g.count > 1 && <span className={styles.chipCount}>×{g.count}</span>}
                </button>
              </li>
            ))}
            {groups.length > MAX_CHIPS && <li className={styles.more}>+{groups.length - MAX_CHIPS} more</li>}
          </ul>
        </div>
      )}

      <div className={styles.foot}>
        <p className={styles.meta}>
          {words} {words === 1 ? 'word' : 'words'}
          {words > 0 && <> · about {formatDuration(estimateSeconds(words))}</>}
        </p>
        <div className={styles.submit}>
          <Button variant="primary" icon={<SparkIcon />} onClick={onSubmit} disabled={!canSubmit}>
            {submitLabel}
          </Button>
          <span className={styles.kbd} aria-hidden="true">
            {isMac ? '⌘' : 'Ctrl'} + Enter
          </span>
        </div>
      </div>
      {blockedReason && <p className={styles.blocked}>{blockedReason}</p>}
    </section>
  );
}
