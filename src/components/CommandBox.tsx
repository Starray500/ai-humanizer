import { useState } from 'react';
import { CheckIcon, CopyIcon } from './icons';
import styles from './Help.module.css';

/** A Terminal command with a Copy button. */
export function CommandBox({ command, label }: { command: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard.writeText(command).then(
      () => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      },
      () => setCopied(false),
    );
  };
  return (
    <div className={styles.cmd}>
      <pre>{command}</pre>
      <button type="button" onClick={copy} aria-label={copied ? 'Copied' : `Copy the command: ${label}`}>
        {copied ? <CheckIcon /> : <CopyIcon />}
      </button>
    </div>
  );
}
