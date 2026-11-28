import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChatFn } from '../lib/humanize';
import { runPrompt, type PromptInput, type PromptProgress, type PromptResult } from '../lib/prompt/run';
import { OllamaError, type OllamaErrorCode } from '../services/ollama';

export interface PromptRunState {
  phase: 'idle' | 'running' | 'done' | 'error';
  progress: PromptProgress | null;
  result: PromptResult | null;
  startedAt: number;
  error: string;
  errorCode: OllamaErrorCode | null;
}

const IDLE: PromptRunState = { phase: 'idle', progress: null, result: null, startedAt: 0, error: '', errorCode: null };

/** Runs the task-prompt humanizer and keeps track of its progress. `stop()` cancels the request to Ollama. */
export function usePromptRun(chat: ChatFn, onError?: (code: OllamaErrorCode | null) => void) {
  const [state, setState] = useState<PromptRunState>(IDLE);
  const ctrlRef = useRef<AbortController | null>(null);

  // If the page closes mid-run, stop the request.
  useEffect(() => () => ctrlRef.current?.abort(), []);

  const run = useCallback(
    async (input: PromptInput) => {
      ctrlRef.current?.abort();
      const ctrl = new AbortController();
      ctrlRef.current = ctrl;
      setState((s) => ({ ...s, phase: 'running', progress: null, startedAt: Date.now(), error: '', errorCode: null }));
      try {
        const result = await runPrompt(input, chat, {
          signal: ctrl.signal,
          onProgress: (progress) => setState((s) => ({ ...s, progress })),
        });
        if (ctrl.signal.aborted) return;
        setState((s) => ({ ...s, phase: 'done', progress: null, result }));
      } catch (e) {
        if (ctrl.signal.aborted) {
          // Stopping keeps the last finished result, if there is one.
          setState((s) => ({ ...s, phase: s.result ? 'done' : 'idle', progress: null }));
          return;
        }
        const code = e instanceof OllamaError ? e.code : null;
        setState((s) => ({ ...s, phase: 'error', progress: null, error: e instanceof Error ? e.message : String(e), errorCode: code }));
        onError?.(code);
      } finally {
        if (ctrlRef.current === ctrl) ctrlRef.current = null;
      }
    },
    [chat, onError],
  );

  const stop = useCallback(() => ctrlRef.current?.abort(), []);
  return { state, run, stop };
}
