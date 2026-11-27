import type { OllamaStatus } from '../hooks/useOllama';
import { Button } from './Button';
import { SettingsIcon } from './icons';
import styles from './Header.module.css';

interface Props {
  status: OllamaStatus;
  model: string;
  onOpenSettings: () => void;
}

const STATUS_TEXT: Record<OllamaStatus, (model: string) => string> = {
  checking: () => 'Looking for Ollama…',
  waking: (m) => `Loading ${m}…`,
  ready: (m) => `Ready · ${m}`,
  down: () => 'Can’t reach Ollama',
  nomodel: () => 'No AI model yet',
};

export function Header({ status, model, onOpenSettings }: Props) {
  const tone = status === 'ready' ? styles.ok : status === 'down' || status === 'nomodel' ? styles.bad : styles.wait;
  return (
    <header className={styles.header}>
      <div className={styles.brand}>
        <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={40} height={40} />
        <div>
          <h1 className={styles.title}>AI Humanizer - noahStarRay</h1>
          <p className={styles.tagline}>Turn stiff, AI-sounding text into writing that sounds like you.</p>
        </div>
      </div>
      <div className={styles.side}>
        <p className={`${styles.status} ${tone}`} role="status">
          <span className={styles.dot} aria-hidden="true" />
          {STATUS_TEXT[status](model)}
        </p>
        <Button variant="ghost" size="sm" icon={<SettingsIcon />} onClick={onOpenSettings}>
          Settings
        </Button>
      </div>
    </header>
  );
}
