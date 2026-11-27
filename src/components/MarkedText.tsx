import type { ReactNode } from 'react';
import type { Hit } from '../lib/text';
import styles from './Panel.module.css';

/** Shows a text with its robotic phrases highlighted. Hover a highlight to see a plainer idea. */
export function MarkedText({ text, hits }: { text: string; hits: Hit[] }) {
  const pieces: ReactNode[] = [];
  let at = 0;
  hits.forEach((h, i) => {
    if (h.start > at) pieces.push(text.slice(at, h.start));
    pieces.push(
      <mark key={i} className={styles.mark} title={`Sounds robotic. Try: ${h.tip}`}>
        {text.slice(h.start, h.end)}
      </mark>,
    );
    at = h.end;
  });
  if (at < text.length) pieces.push(text.slice(at));
  return <div className={styles.output}>{pieces}</div>;
}
