import { useId } from 'react';
import { LENGTHS, SPELLINGS, STRENGTHS, STYLES, TONES, VOICE_MAX_WORDS, type Options } from '../lib/prompts';
import { countWords } from '../lib/text';
import { Segmented } from './Segmented';
import styles from './OptionsBar.module.css';

interface Props {
  options: Options;
  onChange: (options: Options) => void;
  disabled?: boolean;
}

/** A <select> built from one of the option tables in prompts.ts. */
function Select<K extends string>({
  label,
  value,
  table,
  onChange,
}: {
  label: string;
  value: K;
  table: Record<K, { label: string }>;
  onChange: (v: K) => void;
}) {
  const id = useId();
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value as K)}>
        {(Object.keys(table) as K[]).map((k) => (
          <option key={k} value={k}>
            {table[k].label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function OptionsBar({ options, onChange, disabled }: Props) {
  const voiceId = useId();
  const rulesId = useId();
  // A helper that changes one option and keeps the rest.
  const set = <K extends keyof Options>(key: K, value: Options[K]) => onChange({ ...options, [key]: value });

  const extras = [
    options.tone !== 'auto',
    options.length !== 'same',
    options.spelling !== 'keep',
    !!options.voice.trim(),
    !!options.rules.trim(),
  ].filter(Boolean).length;
  const voiceWords = countWords(options.voice);

  return (
    <section className={styles.bar} aria-label="How to rewrite">
      <div className={styles.main}>
        <Segmented legend="Style" value={options.style} choices={STYLES} onChange={(v) => set('style', v)} disabled={disabled} />
        <Segmented
          legend="Strength"
          value={options.strength}
          choices={STRENGTHS}
          onChange={(v) => set('strength', v)}
          disabled={disabled}
        />
      </div>

      <details className={styles.more}>
        <summary>More options{extras > 0 && <span className={styles.badge}>{extras} on</span>}</summary>
        <fieldset className={styles.moreBody} disabled={disabled}>
          <div className={styles.selects}>
            <Select label="Tone" value={options.tone} table={TONES} onChange={(v) => set('tone', v)} />
            <Select label="Length" value={options.length} table={LENGTHS} onChange={(v) => set('length', v)} />
            <Select label="Spelling" value={options.spelling} table={SPELLINGS} onChange={(v) => set('spelling', v)} />
          </div>
          <div className={styles.texts}>
            <div className={styles.field}>
              <label htmlFor={voiceId}>Your voice (optional)</label>
              <p className={styles.help}>
                Paste a few paragraphs you wrote yourself. The result will copy your style: your sentence length, your words, your warmth.
              </p>
              <textarea
                id={voiceId}
                rows={5}
                value={options.voice}
                onChange={(e) => set('voice', e.target.value)}
                placeholder="For example, a past email or report that sounds like you."
              />
              <p className={styles.count} aria-live="polite">
                {voiceWords > VOICE_MAX_WORDS ? `${voiceWords} words. Only the first ${VOICE_MAX_WORDS} are used.` : `${voiceWords} words`}
              </p>
            </div>
            <div className={styles.field}>
              <label htmlFor={rulesId}>Your rules (optional)</label>
              <p className={styles.help}>Anything the AI must always do. These win over everything else.</p>
              <textarea
                id={rulesId}
                rows={5}
                value={options.rules}
                onChange={(e) => set('rules', e.target.value)}
                placeholder={'Say "customers", not "clients".\nOur product is called Bloom (always with a capital B).'}
              />
            </div>
          </div>
        </fieldset>
      </details>
    </section>
  );
}
