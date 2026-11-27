import type { DiffOp } from '../lib/diff';
import styles from './Panel.module.css';

/** Shows what changed: removed words crossed out in red, new words in green. */
export function DiffView({ ops }: { ops: DiffOp[] }) {
  return (
    <div className={styles.output}>
      {ops.map((o, i) =>
        o.op === 'same' ? (
          o.text
        ) : o.op === 'del' ? (
          <del key={i} className={styles.del}>
            <span className="visually-hidden">Removed: </span>
            {o.text}
          </del>
        ) : (
          <ins key={i} className={styles.ins}>
            <span className="visually-hidden">Added: </span>
            {o.text}
          </ins>
        ),
      )}
    </div>
  );
}
