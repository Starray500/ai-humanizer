import { useEffect, useId, useMemo, useState, type KeyboardEvent } from 'react';
import { PROMPT_SAMPLE } from '../../data/samples';
import { useLocalStorage } from '../../hooks/useLocalStorage';
import { usePromptRun } from '../../hooks/usePromptRun';
import { copyText, downloadText } from '../../lib/clipboard';
import { diffText } from '../../lib/diff';
import { ERROR_HELP } from '../../lib/errorHelp';
import type { ChatFn } from '../../lib/humanize';
import { parseChecklist } from '../../lib/prompt/checklist';
import { MODES, WORDS_MAX } from '../../lib/prompt/rules';
import { needsModel, parseAllow, type PromptInput } from '../../lib/prompt/run';
import { validateFile } from '../../lib/prompt/validate';
import { DEFAULT_PROMPT_INPUT, KEYS, revivePromptInput } from '../../lib/storage';
import type { OllamaErrorCode } from '../../services/ollama';
import { Button } from '../Button';
import { DiffView } from '../DiffView';
import { Elapsed } from '../Elapsed';
import { CheckIcon, CopyIcon, DownloadIcon, RefreshIcon, SparkIcon, StopIcon, TrashIcon } from '../icons';
import { Segmented } from '../Segmented';
import panel from '../Panel.module.css';
import { PromptReport } from './PromptReport';
import styles from './Prompt.module.css';

interface Props {
  chat: ChatFn;
  /** Is Ollama ready to answer? Checks without the AI work either way. */
  connected: boolean;
  onError?: (code: OllamaErrorCode | null) => void;
}

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.userAgent);

/** A labelled text box for one of the extra inputs. */
function Field({
  label,
  help,
  value,
  onChange,
  rows = 3,
  placeholder,
}: {
  label: string;
  help: string;
  value: string;
  onChange: (v: string) => void;
  rows?: number;
  placeholder?: string;
}) {
  const id = useId();
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{label}</label>
      <p className={styles.help} id={`${id}-help`}>
        {help}
      </p>
      <textarea
        id={id}
        rows={rows}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-describedby={`${id}-help`}
        spellCheck={false}
      />
    </div>
  );
}

/** Copy and Download buttons that say "Copied" for a moment. */
function useFlash(): [boolean, () => void] {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!on) return;
    const t = setTimeout(() => setOn(false), 2000);
    return () => clearTimeout(t);
  }, [on]);
  return [on, () => setOn(true)];
}

export function PromptTool({ chat, connected, onError }: Props) {
  const fileId = useId();
  const [input, setInput] = useLocalStorage<PromptInput>(KEYS.prompt, DEFAULT_PROMPT_INPUT, revivePromptInput);
  const { state, run, stop } = usePromptRun(chat, onError);
  const [view, setView] = useState<'file' | 'changes'>('file');
  const [copied, flashCopied] = useFlash();
  const set = <K extends keyof PromptInput>(key: K, value: PromptInput[K]) => setInput((x) => ({ ...x, [key]: value }));

  const busy = state.phase === 'running';
  const result = state.phase === 'done' ? state.result : null;
  const hasFile = input.file.trim().length > 0;
  const ai = needsModel(input);

  // The input check runs as you type: it's fast and needs no AI.
  const live = useMemo(
    () => (hasFile ? validateFile(input.file, { checklist: parseChecklist(input.checklist), allow: parseAllow(input.allow) }) : null),
    [hasFile, input.file, input.checklist, input.allow],
  );
  const ops = useMemo(() => (result ? diffText(result.changesFrom, result.after) : []), [result]);

  const blocked = !hasFile
    ? undefined
    : input.mode === 'fix' && !input.verdict.trim()
      ? 'Paste the panel verdict first.'
      : ai && !connected
        ? 'This needs the AI model. Connect Ollama first (see the steps at the top).'
        : undefined;
  const canRun = hasFile && !busy && !blocked;
  const label = !ai ? 'Check' : input.mode === 'fix' ? 'Fix' : input.mode === 'frozen' ? 'Make the change' : 'Humanize';

  const start = () => {
    if (!canRun) return;
    setView('file');
    void run(input);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && canRun) {
      e.preventDefault();
      start();
    }
  };

  return (
    <div className={styles.tool}>
      <section className={styles.bar} aria-label="Mode">
        <Segmented legend="Mode" value={input.mode} choices={MODES} onChange={(m) => set('mode', m)} disabled={busy} />
        <p className={styles.intro}>
          For Olympus task prompts. It checks the whole statement file against the house rules and makes only the smallest edits that remove
          AI tells. The header is never changed, and every name, number and qualifier is kept.
        </p>
      </section>

      <div className={styles.workspace}>
        <section className={panel.panel} aria-labelledby={`${fileId}-title`}>
          <div className={panel.head}>
            <h2 id={`${fileId}-title`} className={panel.title}>
              <label htmlFor={fileId}>Statement file</label>
            </h2>
            {hasFile && (
              <Button variant="ghost" size="sm" icon={<TrashIcon />} onClick={() => set('file', '')} disabled={busy}>
                Clear
              </Button>
            )}
          </div>
          <textarea
            id={fileId}
            className={`${panel.textarea} ${styles.mono}`}
            value={input.file}
            onChange={(e) => set('file', e.target.value)}
            onKeyDown={onKeyDown}
            readOnly={busy}
            spellCheck={false}
            placeholder={
              'URL: https://github.com/owner/repo\nCommit: 1a2b3c4\nTitle: ...\nType: feature\n\nThe body: the prompt the coding agent receives.'
            }
          />
          {!hasFile && (
            <p className={panel.emptyHint}>
              Paste the whole problem.md: header, one blank line, body.{' '}
              <button type="button" className={panel.link} onClick={() => setInput((x) => ({ ...x, file: PROMPT_SAMPLE, mode: 'draft' }))}>
                Try an example
              </button>
            </p>
          )}
          {live && (
            <p className={styles.live} role="status">
              <span>
                {live.words} of {WORDS_MAX} words · about {live.requirements.count} requirements
              </span>
              <span className={live.failures.length ? styles.bad : styles.good}>
                {live.failures.length
                  ? `${live.failures.length} problem${live.failures.length === 1 ? '' : 's'} in your file`
                  : 'No hard problems'}
              </span>
            </p>
          )}

          <div className={styles.fields}>
            {input.mode !== 'draft' && (
              <Field
                label="Change to make (optional)"
                help={
                  input.mode === 'frozen'
                    ? 'In plain words. Empty: the file is only checked and cleaned, nothing is reworded.'
                    : 'Something to change on top of the panel items. Frozen limits apply when it goes back to a passing text.'
                }
                value={input.change}
                onChange={(v) => set('change', v)}
                rows={2}
                placeholder="For example: delete the failover clause."
              />
            )}
            {input.mode === 'fix' && (
              <Field
                label="Panel verdict"
                help="Paste the Task Prompt Quality or necessary-information output as it is."
                value={input.verdict}
                onChange={(v) => set('verdict', v)}
                rows={4}
              />
            )}
            <details className={styles.more}>
              <summary>
                More inputs
                {[input.checklist, input.passing, input.allow].filter((x) => x.trim()).length > 0 && (
                  <span className={styles.count}>{[input.checklist, input.passing, input.allow].filter((x) => x.trim()).length} on</span>
                )}
              </summary>
              <div className={styles.moreBody}>
                <Field
                  label="Fact checklist"
                  help="One line per behaviour the hidden tests pin. Every line must still match a sentence of the result."
                  value={input.checklist}
                  onChange={(v) => set('checklist', v)}
                  rows={4}
                  placeholder={'Accepted metrics are not resent\nA failover server list counts as one destination'}
                />
                <Field
                  label="Last passing body"
                  help="The text the detector last accepted, or its md5. A body that already passed is never rewritten."
                  value={input.passing}
                  onChange={(v) => set('passing', v)}
                  rows={3}
                />
                <Field
                  label="Your repo's own terms"
                  help="Words that look banned but are real names here, comma separated. For example: unlock, harness."
                  value={input.allow}
                  onChange={(v) => set('allow', v)}
                  rows={1}
                />
              </div>
            </details>
          </div>

          <div className={panel.foot}>
            <p className={panel.meta}>{ai ? 'Uses the AI model on your computer.' : 'No AI needed: a check and a clean-up.'}</p>
            <div className={panel.submit}>
              <Button variant="primary" icon={ai ? <SparkIcon /> : <CheckIcon />} onClick={start} disabled={!canRun}>
                {label}
              </Button>
              <span className={panel.kbd} aria-hidden="true">
                {isMac ? '⌘' : 'Ctrl'} + Enter
              </span>
            </div>
          </div>
          {blocked && !busy && <p className={panel.blocked}>{blocked}</p>}
        </section>

        <section className={`${panel.panel} ${panel.result}`} aria-labelledby={`${fileId}-result`} aria-busy={busy}>
          <div className={panel.head}>
            <h2 id={`${fileId}-result`} className={panel.title}>
              Result
            </h2>
            {result && (
              <div className={styles.headRight}>
                <span className={result.final ? styles.ready : styles.notFinal}>{result.final ? 'Ready' : 'Not final'}</span>
                <div className={panel.tabs} role="group" aria-label="Show">
                  <button type="button" aria-pressed={view === 'file'} onClick={() => setView('file')}>
                    File
                  </button>
                  <button type="button" aria-pressed={view === 'changes'} onClick={() => setView('changes')}>
                    Changes
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className={panel.body}>
            {busy && (
              <div className={styles.working}>
                <p className={styles.workingTitle}>{state.progress?.label ?? 'Starting'}…</p>
                {state.progress?.total ? (
                  <p>
                    {state.progress.done ?? 0} of {state.progress.total} sentences
                  </p>
                ) : null}
                <p className={panel.meta}>
                  A big local model takes about 20 to 60 seconds. <Elapsed startedAt={state.startedAt} />
                </p>
              </div>
            )}
            {state.phase === 'idle' && (
              <div className={panel.empty}>
                <p className={panel.emptyTitle}>The checked file will appear here.</p>
                <ul>
                  <li>Frozen (the default) for a text that already passed: only deletions or one small fix.</li>
                  <li>Draft for a text that hasn't passed yet: plainer sentences, same meaning.</li>
                  <li>Fix when a panel flagged it: paste the verdict.</li>
                </ul>
              </div>
            )}
            {state.phase === 'error' && (
              <div className={panel.error} role="alert">
                <p className={panel.errorTitle}>Something went wrong. Your file was not changed.</p>
                <p>{(state.errorCode && ERROR_HELP[state.errorCode]) || state.error}</p>
                <Button size="sm" icon={<RefreshIcon />} onClick={start} disabled={!canRun}>
                  Try again
                </Button>
              </div>
            )}
            {result && (view === 'file' ? <pre className={styles.file}>{result.file}</pre> : <DiffView ops={ops} />)}
          </div>

          <div className={panel.foot}>
            {busy ? (
              <>
                <p className={panel.meta} role="status">
                  Working…
                </p>
                <Button icon={<StopIcon />} onClick={stop}>
                  Stop
                </Button>
              </>
            ) : result ? (
              <>
                <p className={panel.meta}>
                  {result.changes.length
                    ? `${result.changes.length} change${result.changes.length === 1 ? '' : 's'}`
                    : 'No wording changed'}{' '}
                  · {result.outputCheck.words} words
                </p>
                <div className={panel.actions}>
                  <Button icon={<DownloadIcon />} onClick={() => downloadText(result.file, 'problem.md')}>
                    Download
                  </Button>
                  <Button
                    variant="primary"
                    icon={copied ? <CheckIcon /> : <CopyIcon />}
                    onClick={() => void copyText(result.file).then((ok) => ok && flashCopied())}
                  >
                    {copied ? 'Copied' : 'Copy file'}
                  </Button>
                </div>
              </>
            ) : null}
          </div>
        </section>
      </div>

      {result && <PromptReport result={result} />}
    </div>
  );
}
