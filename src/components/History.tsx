import { STRENGTHS, STYLES } from '../lib/prompts';
import { joinParts } from '../lib/humanize';
import type { HistoryItem } from '../lib/storage';
import { formatWhen, preview } from '../lib/format';
import { countWords } from '../lib/text';
import { Button } from './Button';
import { TrashIcon } from './icons';
import styles from './History.module.css';

interface Props {
  items: HistoryItem[];
  activeId: string | null;
  onOpen: (item: HistoryItem) => void;
  onDelete: (id: string) => void;
  onClear: () => void;
}

/** Your last rewrites, saved in this browser only. */
export function History({ items, activeId, onOpen, onDelete, onClear }: Props) {
  return (
    <section className={styles.history} aria-labelledby="history-title">
      <div className={styles.head}>
        <h2 id="history-title">History</h2>
        <p>{items.length > 1 ? `Your last ${items.length} rewrites` : 'Your rewrites'}, saved in this browser only.</p>
        {items.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            className={styles.clear}
            onClick={() => {
              if (window.confirm('Delete all your saved rewrites from this browser?')) onClear();
            }}
          >
            Clear all
          </Button>
        )}
      </div>
      {items.length === 0 ? (
        <p className={styles.empty}>Nothing yet. Each rewrite you make is saved here, so you can open it again later.</p>
      ) : (
        <ul className={styles.list}>
          {items.map((item) => {
            const before = joinParts(item.parts, 'before');
            return (
              <li key={item.id} className={item.id === activeId ? styles.active : undefined}>
                <button type="button" className={styles.open} onClick={() => onOpen(item)}>
                  <span className={styles.meta}>
                    {formatWhen(item.date)} · {STYLES[item.style].label} · {STRENGTHS[item.strength].label} · {countWords(before)} words
                  </span>
                  <span className={styles.preview}>{preview(before)}</span>
                </button>
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<TrashIcon />}
                  onClick={() => onDelete(item.id)}
                  aria-label={`Delete the rewrite from ${formatWhen(item.date)}`}
                />
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
