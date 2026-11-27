import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { OllamaStatus } from '../hooks/useOllama';
import { DEFAULT_OLLAMA_URL, isLocalUrl, isValidUrl } from '../services/ollama';
import { Button } from './Button';
import { CloseIcon, LockIcon, RefreshIcon } from './icons';
import styles from './Settings.module.css';

interface Props {
  open: boolean;
  onClose: () => void;
  url: string;
  onUrlChange: (url: string) => void;
  models: string[];
  model: string;
  onModelChange: (model: string) => void;
  status: OllamaStatus;
  onCheck: () => void;
}

/**
 * The settings window. It uses the browser's own <dialog>, which already
 * handles the Esc key, focus and the dark background behind it.
 */
export function SettingsDialog({ open, onClose, ...rest }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog ref={ref} className={styles.dialog} onClose={onClose} aria-labelledby="settings-title">
      {/* The form is only mounted while the window is open, so it always starts from the saved values. */}
      {open && <SettingsForm onClose={onClose} {...rest} />}
    </dialog>
  );
}

function SettingsForm({ onClose, url, onUrlChange, models, model, onModelChange, status, onCheck }: Omit<Props, 'open'>) {
  const urlId = useId();
  const modelId = useId();
  const [draft, setDraft] = useState(url);
  const [problem, setProblem] = useState('');

  const save = (e: FormEvent) => {
    e.preventDefault();
    const u = draft.trim().replace(/\/+$/, '');
    if (!isValidUrl(u)) {
      setProblem('That doesn’t look like a web address. It is usually http://localhost:11434');
      return;
    }
    setProblem('');
    if (u !== url) onUrlChange(u);
    else onCheck();
  };

  const statusText: Record<OllamaStatus, string> = {
    checking: 'Looking for Ollama…',
    waking: `Connected. Loading ${model}…`,
    ready: `Connected. Using ${model}.`,
    down: 'Can’t reach Ollama at this address.',
    nomodel: 'Connected, but no AI model is installed yet.',
  };

  return (
    <div className={styles.body}>
      <div className={styles.top}>
        <h2 id="settings-title">Settings</h2>
        <Button variant="ghost" size="sm" icon={<CloseIcon />} onClick={onClose} aria-label="Close settings" />
      </div>

      <form className={styles.field} onSubmit={save}>
        <label htmlFor={urlId}>Ollama address</label>
        <div className={styles.inline}>
          <input
            id={urlId}
            type="url"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            spellCheck={false}
            autoComplete="off"
            aria-describedby={`${urlId}-help`}
          />
          <Button type="submit" icon={<RefreshIcon />}>
            Save and check
          </Button>
        </div>
        <p id={`${urlId}-help`} className={problem ? styles.problem : styles.help} role={problem ? 'alert' : undefined}>
          {problem || (
            <>
              Normally <code>{DEFAULT_OLLAMA_URL}</code>. {statusText[status]}
            </>
          )}
        </p>
      </form>

      {models.length > 0 && (
        <div className={styles.field}>
          <label htmlFor={modelId}>AI model</label>
          <select id={modelId} value={model} onChange={(e) => onModelChange(e.target.value)}>
            {models.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          <p className={styles.help}>
            {/27b|32b|70b/i.test(model)
              ? 'A big model: the best writing. Keep your Mac plugged in, so it stays fast.'
              : 'Tip: bigger models write more naturally. gemma3:27b is the best choice on a Mac with 32 GB of memory or more.'}
          </p>
        </div>
      )}

      <div className={styles.privacy}>
        <LockIcon />
        <p>
          {isLocalUrl(url)
            ? 'Private: your text goes only to Ollama on this computer. Settings and history are saved in this browser only.'
            : 'Your text goes to the Ollama address above. Settings and history are saved in this browser only.'}
        </p>
      </div>
    </div>
  );
}
