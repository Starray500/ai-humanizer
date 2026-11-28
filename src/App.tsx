import { useCallback, useMemo, useRef, useState } from 'react';
import { Checks } from './components/Checks';
import { Header } from './components/Header';
import { HelpBox } from './components/HelpBox';
import { History } from './components/History';
import { LockIcon } from './components/icons';
import { OptionsBar } from './components/OptionsBar';
import { ResultPanel, type View } from './components/ResultPanel';
import { SettingsDialog } from './components/SettingsDialog';
import { SourcePanel } from './components/SourcePanel';
import { PromptTool } from './components/prompt/PromptTool';
import { ToolSwitch } from './components/ToolSwitch';
import { SAMPLES } from './data/samples';
import { useHumanizer, type Finished } from './hooks/useHumanizer';
import { useLocalStorage } from './hooks/useLocalStorage';
import { useOllama, type OllamaStatus } from './hooks/useOllama';
import { joinParts } from './lib/humanize';
import { DRAFT_SYSTEM } from './lib/prompt/llm';
import { systemPrompt, type Options, type StrengthId, type StyleId } from './lib/prompts';
import { addToHistory, DEFAULT_SETTINGS, KEYS, newId, reviveDraft, reviveHistory, reviveSettings, type HistoryItem } from './lib/storage';
import { createChat, type OllamaErrorCode } from './services/ollama';
import styles from './App.module.css';

/** What we need to remember about a run while it's going, to save it in the history at the end. */
interface RunMeta {
  style: StyleId;
  strength: StrengthId;
  model: string;
  /** For a "fix leftovers" pass: the history item to update. */
  historyId: string | null;
}

const BLOCKED: Partial<Record<OllamaStatus, string>> = {
  checking: 'Looking for Ollama…',
  down: 'Connect Ollama first: follow the steps at the top of the page.',
  nomodel: 'Download an AI model first: follow the steps at the top of the page.',
};

const sameText = (a: string, b: string) => a.replace(/\s+/g, ' ').trim() === b.replace(/\s+/g, ' ').trim();

export function App() {
  const [settings, setSettings] = useLocalStorage(KEYS.settings, DEFAULT_SETTINGS, reviveSettings);
  const [draft, setDraft] = useLocalStorage(KEYS.draft, '', reviveDraft);
  const [history, setHistory] = useLocalStorage<HistoryItem[]>(KEYS.history, [], reviveHistory);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [view, setView] = useState<View>('text');
  const [activeId, setActiveId] = useState<string | null>(null);
  const runMeta = useRef<RunMeta | null>(null);

  const { options, tool } = settings;
  // The warm-up reads the same instructions the first rewrite will use, so they're ready in memory.
  const warmPrompt = useMemo(() => (tool === 'prompt' ? DRAFT_SYSTEM : systemPrompt(options)), [tool, options]);
  const ollama = useOllama(settings.url, settings.model, warmPrompt);
  const chat = useMemo(() => createChat(settings.url, ollama.model), [settings.url, ollama.model]);

  const onFinish = useCallback(
    ({ parts, seconds }: Finished, kind: 'write' | 'polish') => {
      const meta = runMeta.current;
      if (!meta) return;
      if (kind === 'write') {
        const item: HistoryItem = {
          id: newId(),
          date: new Date().toISOString(),
          style: meta.style,
          strength: meta.strength,
          model: meta.model,
          seconds,
          parts,
        };
        setHistory((h) => addToHistory(h, item));
        setActiveId(item.id);
      } else if (meta.historyId) {
        const id = meta.historyId;
        setHistory((h) => h.map((x) => (x.id === id ? { ...x, parts } : x)));
      }
    },
    [setHistory],
  );

  // If Ollama went away in the middle of a run, look for it again, so the help box shows up.
  const { check } = ollama;
  const onError = useCallback(
    (code: OllamaErrorCode | null) => {
      if (code === 'down' || code === 'nomodel') check();
    },
    [check],
  );

  const runner = useHumanizer(chat, { onFinish, onError });
  const { state: run } = runner;
  const busy = run.phase === 'writing' || run.phase === 'polishing';
  const connected = ollama.status === 'ready' || ollama.status === 'waking';
  const canRun = connected && !busy;
  const hasText = draft.trim().length > 0;
  const shownBefore = useMemo(() => joinParts(run.parts, 'before'), [run.parts]);
  const isRepeat = run.phase === 'done' && run.parts.length > 0 && sameText(shownBefore, draft);

  const start = () => {
    if (!canRun || !hasText) return;
    runMeta.current = { style: options.style, strength: options.strength, model: ollama.model, historyId: null };
    setView('text');
    void runner.run(draft, options);
  };

  const fixLeftovers = () => {
    if (!canRun) return;
    runMeta.current = { style: options.style, strength: options.strength, model: ollama.model, historyId: activeId };
    setView('text');
    void runner.fixLeftovers();
  };

  const openItem = (item: HistoryItem) => {
    if (busy) runner.stop();
    setDraft(joinParts(item.parts, 'before'));
    runner.load(item.parts, item.seconds);
    setActiveId(item.id);
    setView('text');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const deleteItem = (id: string) => {
    setHistory((h) => h.filter((x) => x.id !== id));
    if (activeId === id) setActiveId(null);
  };

  const setOptions = (o: Options) => setSettings((s) => ({ ...s, options: o }));

  return (
    <div className={styles.app}>
      <Header status={ollama.status} model={ollama.model} onOpenSettings={() => setSettingsOpen(true)} />

      <main className={styles.main}>
        {(ollama.status === 'down' || ollama.status === 'nomodel') && (
          <HelpBox status={ollama.status} error={ollama.error} onCheck={ollama.check} />
        )}

        <ToolSwitch value={tool} onChange={(t) => setSettings((s) => ({ ...s, tool: t }))} disabled={busy} />

        {tool === 'prompt' ? (
          <PromptTool chat={chat} connected={connected} onError={onError} />
        ) : (
          <>
            <OptionsBar options={options} onChange={setOptions} disabled={busy} />

            <div className={styles.workspace}>
              <SourcePanel
                value={draft}
                onChange={setDraft}
                onSubmit={start}
                canSubmit={canRun && hasText}
                busy={busy}
                submitLabel={isRepeat ? 'Try again' : 'Humanize'}
                blockedReason={hasText && !busy ? BLOCKED[ollama.status] : undefined}
                onExample={() => setDraft(SAMPLES[options.style])}
              />
              <ResultPanel
                run={run}
                view={view}
                onViewChange={setView}
                onStop={runner.stop}
                onRetry={start}
                onFix={fixLeftovers}
                canRun={canRun}
              />
            </div>

            {run.phase === 'done' && run.parts.length > 0 && <Checks parts={run.parts} length={options.length} />}

            <History
              items={history}
              activeId={activeId}
              onOpen={openItem}
              onDelete={deleteItem}
              onClear={() => {
                setHistory([]);
                setActiveId(null);
              }}
            />
          </>
        )}
      </main>

      <footer className={styles.footer}>
        <p>
          <LockIcon /> Free and private. The AI runs on your own computer with Ollama, and your texts are saved only in this browser.
        </p>
        <p>Always read the result before you send it. You are the writer; the AI is your editor.</p>
      </footer>

      <SettingsDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        url={settings.url}
        onUrlChange={(url) => setSettings((s) => ({ ...s, url }))}
        models={ollama.models}
        model={ollama.model}
        onModelChange={(model) => setSettings((s) => ({ ...s, model }))}
        status={ollama.status}
        onCheck={ollama.check}
      />
    </div>
  );
}
