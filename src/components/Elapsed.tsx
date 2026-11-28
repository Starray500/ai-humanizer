import { useEffect, useState } from 'react';
import { clock } from '../lib/format';
import styles from './Panel.module.css';

/** Counts the seconds since `startedAt`, once a second. */
export function Elapsed({ startedAt }: { startedAt: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return <span className={styles.timer}>{clock((now - startedAt) / 1000)}</span>;
}
