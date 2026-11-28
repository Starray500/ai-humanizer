import type { ToolId } from '../lib/storage';
import styles from './ToolSwitch.module.css';

const TOOLS: Record<ToolId, { label: string; hint: string }> = {
  text: { label: 'Everyday text', hint: 'Reports, emails and articles' },
  prompt: { label: 'Task prompt', hint: 'Olympus problem.md files' },
};

/** Picks the tool: everyday writing, or Olympus task prompts with their own rules. */
export function ToolSwitch({ value, onChange, disabled }: { value: ToolId; onChange: (t: ToolId) => void; disabled?: boolean }) {
  return (
    <nav className={styles.switch} aria-label="Tool">
      {(Object.keys(TOOLS) as ToolId[]).map((t) => (
        <button key={t} type="button" aria-pressed={value === t} onClick={() => onChange(t)} disabled={disabled && value !== t}>
          <span className={styles.label}>{TOOLS[t].label}</span>
          <span className={styles.hint}>{TOOLS[t].hint}</span>
        </button>
      ))}
    </nav>
  );
}
