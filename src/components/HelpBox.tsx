import type { OllamaStatus } from '../hooks/useOllama';
import { Button } from './Button';
import { CommandBox } from './CommandBox';
import { RefreshIcon } from './icons';
import styles from './Help.module.css';

interface Props {
  status: Extract<OllamaStatus, 'down' | 'nomodel'>;
  error: string | null;
  onCheck: () => void;
}

/** Step-by-step help to start Ollama on this computer, or to set it up on a new one. */
export function HelpBox({ status, error, onCheck }: Props) {
  const origin = window.location.origin;
  const brew = [
    'P=~/Library/LaunchAgents/sh.brew.ollama.plist',
    `/usr/libexec/PlistBuddy -c "Set :EnvironmentVariables:OLLAMA_ORIGINS ${origin}" $P 2>/dev/null || /usr/libexec/PlistBuddy -c "Add :EnvironmentVariables:OLLAMA_ORIGINS string ${origin}" $P`,
    'launchctl bootout gui/$(id -u) $P; launchctl bootstrap gui/$(id -u) $P',
  ].join('\n');
  const nomodel = status === 'nomodel';

  return (
    <section className={styles.help} aria-labelledby="help-title">
      <p className={styles.eyebrow}>Setup</p>
      <h2 id="help-title">{nomodel ? 'Download an AI model' : 'Let’s connect to Ollama'}</h2>
      <p className={styles.lede}>
        AI Humanizer uses Ollama, a free program that runs the AI on your own computer. It is free, private and has no limits.{' '}
        {nomodel
          ? 'Ollama is running, but it has no AI model yet.'
          : 'This page can’t reach Ollama right now. Open the Terminal app and follow these steps.'}
      </p>

      <ol className={styles.steps}>
        {!nomodel && (
          <li>
            <p>
              <strong>Start Ollama.</strong> If you installed it with Homebrew:
            </p>
            <CommandBox label="start Ollama" command="brew services start ollama" />
            <p className={styles.note}>
              Using the Ollama app instead? Just open it. Not installed yet? Download it free from{' '}
              <a href="https://ollama.com/download" target="_blank" rel="noreferrer">
                ollama.com
              </a>
              .
            </p>
          </li>
        )}
        <li>
          <p>
            <strong>Download the AI model</strong> (only once). The best one needs about 17 GB of disk and a computer with 32 GB of memory:
          </p>
          <CommandBox label="download gemma3:27b" command="ollama pull gemma3:27b" />
          <p className={styles.note}>
            On a smaller computer, use <code>ollama pull gemma3:12b</code> (8 GB, 16 GB of memory) or <code>ollama pull gemma3:4b</code> (3
            GB). Smaller models are faster but write less well.
          </p>
        </li>
        {!nomodel && (
          <li>
            <p>
              <strong>Allow this website to talk to Ollama.</strong> Ollama only answers websites you allow.
            </p>
            <details className={styles.os} open>
              <summary>Mac, Ollama from Homebrew</summary>
              <CommandBox label="allow this website (Homebrew)" command={brew} />
              <p className={styles.note}>After an Ollama update you may need to do this again.</p>
            </details>
            <details className={styles.os}>
              <summary>Mac, Ollama app</summary>
              <CommandBox label="allow this website (Mac app)" command={`launchctl setenv OLLAMA_ORIGINS "${origin}"`} />
              <p className={styles.note}>Then quit Ollama from the menu bar and open it again. Do this again after you restart the Mac.</p>
            </details>
            <details className={styles.os}>
              <summary>Windows</summary>
              <CommandBox label="allow this website (Windows)" command={`setx OLLAMA_ORIGINS "${origin}"`} />
              <p className={styles.note}>Run it in PowerShell. Then quit Ollama from the taskbar and open it again.</p>
            </details>
          </li>
        )}
        {!nomodel && (
          <li>
            <p>
              <strong>In Chrome or Edge:</strong> if the browser asks to let this site use apps or devices on your local network, choose{' '}
              <strong>Allow</strong>. Safari can block it; if so, use Chrome.
            </p>
          </li>
        )}
      </ol>

      <div className={styles.row}>
        <Button variant="primary" icon={<RefreshIcon />} onClick={onCheck}>
          Check again
        </Button>
        {error && <p className={styles.detail}>Details: {error}</p>}
      </div>
    </section>
  );
}
