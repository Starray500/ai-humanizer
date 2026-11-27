import { useCallback, useEffect, useEffectEvent, useState } from 'react';
import { chooseModel, listModels, warmUp } from '../services/ollama';

export type OllamaStatus = 'checking' | 'waking' | 'ready' | 'down' | 'nomodel';

interface ModelList {
  /** Which check this answer belongs to, so an old answer never shows up as the new one. */
  key: string;
  models: string[];
  error: string | null;
}

const NO_MODELS: string[] = [];

/**
 * Finds Ollama, lists its models, picks one, and loads it into memory.
 *
 * The status is *derived* from the last answer instead of being stored
 * separately: if the address changes, the old answer no longer matches the
 * new key, so the status is "checking" again without any extra setState.
 */
export function useOllama(url: string, preferredModel: string, warmPrompt: string) {
  const [checkCount, setCheckCount] = useState(0);
  const [list, setList] = useState<ModelList | null>(null);
  const [warmed, setWarmed] = useState('');

  const key = `${url}#${checkCount}`;
  const current = list?.key === key ? list : null;
  const models = current?.models ?? NO_MODELS;
  const model = chooseModel(models, preferredModel) ?? '';
  const canWarm = current !== null && current.error === null && model !== '';

  let status: OllamaStatus;
  if (!current) status = 'checking';
  else if (current.error !== null) status = 'down';
  else if (!models.length) status = 'nomodel';
  else status = warmed === `${key}|${model}` ? 'ready' : 'waking';

  // 1. Ask Ollama for its models whenever the address changes or the user asks to check again.
  useEffect(() => {
    const ctrl = new AbortController();
    listModels(url, ctrl.signal).then(
      (found) => setList({ key, models: found, error: null }),
      (e: unknown) => {
        if (!ctrl.signal.aborted) setList({ key, models: [], error: e instanceof Error ? e.message : String(e) });
      },
    );
    // Cleanup: if the address changes before Ollama answers, cancel the old request.
    return () => ctrl.abort();
  }, [url, key]);

  // An Effect Event reads the latest prompt without making the warm-up run again each time the prompt changes.
  const readPrompt = useEffectEvent(() => warmPrompt);

  // 2. Load the chosen model into memory, so the first rewrite starts fast.
  useEffect(() => {
    if (!canWarm) return;
    const ctrl = new AbortController();
    const id = `${key}|${model}`;
    warmUp(url, model, readPrompt(), ctrl.signal)
      .catch(() => {
        // If warming up fails, the real request will show the error. Nothing to do here.
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setWarmed(id);
      });
    return () => ctrl.abort();
  }, [url, key, model, canWarm]);

  const check = useCallback(() => setCheckCount((n) => n + 1), []);

  return { status, models, model, error: current?.error ?? null, check };
}
