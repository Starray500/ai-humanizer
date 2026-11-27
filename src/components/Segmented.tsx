import { useId } from 'react';
import styles from './Segmented.module.css';

interface Choice {
  label: string;
  hint?: string;
}

interface Props<K extends string> {
  legend: string;
  value: K;
  choices: Record<K, Choice>;
  onChange: (value: K) => void;
  disabled?: boolean;
}

/**
 * A row of choices where exactly one is picked. It uses real radio buttons,
 * so the keyboard (arrow keys) and screen readers work without extra code.
 * The hint of the picked choice is shown underneath.
 */
export function Segmented<K extends string>({ legend, value, choices, onChange, disabled }: Props<K>) {
  const name = useId();
  const keys = Object.keys(choices) as K[];
  const hint = choices[value].hint;
  return (
    <fieldset className={styles.group} disabled={disabled}>
      <legend className={styles.legend}>{legend}</legend>
      <div className={styles.track}>
        {keys.map((k) => (
          <label key={k} className={styles.option}>
            <input type="radio" name={name} value={k} checked={k === value} onChange={() => onChange(k)} />
            <span>{choices[k].label}</span>
          </label>
        ))}
      </div>
      {hint && <p className={styles.hint}>{hint}</p>}
    </fieldset>
  );
}
