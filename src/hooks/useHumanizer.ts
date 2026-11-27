import { useCallback, useEffect, useReducer, useRef } from 'react';
import { humanize, polish, type ChatFn, type Part, type Progress } from '../lib/humanize';
import type { Options } from '../lib/prompts';
import { OllamaError, type OllamaErrorCode } from '../services/ollama';

export type Phase = 'idle' | 'writing' | 'polishing' | 'done' | 'error';

export interface RunState {
  phase: Phase;
  /** The finished result (or the last one, while polishing). */
  parts: Part[];
  /** The text streaming in right now. */
  live: string;
  part: number;
  partCount: number;
  startedAt: number;
  seconds: number;
  error: string;
  errorCode: OllamaErrorCode | null;
}

type Action =
  | { type: 'start'; phase: 'writing' | 'polishing'; startedAt: number }
  | ({ type: 'progress' } & Progress)
  | { type: 'finish'; parts: Part[]; seconds: number }
  | { type: 'fail'; error: string; code: OllamaErrorCode | null }
  | { type: 'cancel' }
  | { type: 'load'; parts: Part[]; seconds: number }
  | { type: 'reset' };

export const initialRun: RunState = {
  phase: 'idle',
  parts: [],
  live: '',
  part: 0,
  partCount: 0,
  startedAt: 0,
  seconds: 0,
  error: '',
  errorCode: null,
};

/**
 * A reducer is a pure function: (old state, action) → new state.
 * All the ways a run can change are listed here in one place, which makes
 * them easy to follow and to test.
 */
export function runReducer(state: RunState, action: Action): RunState {
  switch (action.type) {
    case 'start':
      return { ...state, phase: action.phase, live: '', part: 0, partCount: 0, startedAt: action.startedAt, error: '', errorCode: null };
    case 'progress':
      return { ...state, live: action.output, part: action.part, partCount: action.parts };
    case 'finish':
      return { ...state, phase: 'done', parts: action.parts, live: '', seconds: action.seconds };
    case 'fail':
      return { ...state, phase: 'error', live: '', error: action.error, errorCode: action.code };
    case 'cancel':
      // Stopping keeps the last finished result, if there is one.
      return { ...state, phase: state.parts.length ? 'done' : 'idle', live: '' };
    case 'load':
      return { ...initialRun, phase: 'done', parts: action.parts, seconds: action.seconds };
    case 'reset':
      return initialRun;
  }
}

export interface Finished {
  parts: Part[];
  seconds: number;
}

export interface HumanizerEvents {
  onFinish?: (result: Finished, kind: 'write' | 'polish') => void;
  onError?: (code: OllamaErrorCode | null) => void;
}

/** Runs the humanizer and keeps track of its progress. `stop()` cancels the request to Ollama. */
export function useHumanizer(chat: ChatFn, { onFinish, onError }: HumanizerEvents = {}) {
  const [state, dispatch] = useReducer(runReducer, initialRun);
  const ctrlRef = useRef<AbortController | null>(null);

  // If the page closes mid-run, stop the request.
  useEffect(() => () => ctrlRef.current?.abort(), []);

  const go = useCallback(
    async (kind: 'write' | 'polish', task: (signal: AbortSignal, onProgress: (p: Progress) => void) => Promise<Part[]>) => {
      ctrlRef.current?.abort();
      const ctrl = new AbortController();
      ctrlRef.current = ctrl;
      const startedAt = Date.now();
      dispatch({ type: 'start', phase: kind === 'write' ? 'writing' : 'polishing', startedAt });
      try {
        const parts = await task(ctrl.signal, (p) => dispatch({ type: 'progress', ...p }));
        if (ctrl.signal.aborted) return;
        const seconds = Math.round((Date.now() - startedAt) / 1000);
        dispatch({ type: 'finish', parts, seconds });
        onFinish?.({ parts, seconds }, kind);
      } catch (e) {
        if (ctrl.signal.aborted) {
          dispatch({ type: 'cancel' });
          return;
        }
        const code = e instanceof OllamaError ? e.code : null;
        dispatch({ type: 'fail', error: e instanceof Error ? e.message : String(e), code });
        onError?.(code);
      } finally {
        if (ctrlRef.current === ctrl) ctrlRef.current = null;
      }
    },
    [onFinish, onError],
  );

  const run = useCallback(
    (input: string, options: Options) => go('write', (signal, onProgress) => humanize(input, options, chat, { signal, onProgress })),
    [go, chat],
  );
  const fixLeftovers = useCallback(
    () => go('polish', (signal, onProgress) => polish(state.parts, chat, { signal, onProgress })),
    [go, chat, state.parts],
  );
  const stop = useCallback(() => ctrlRef.current?.abort(), []);
  const load = useCallback((parts: Part[], seconds: number) => dispatch({ type: 'load', parts, seconds }), []);
  const reset = useCallback(() => {
    ctrlRef.current?.abort();
    dispatch({ type: 'reset' });
  }, []);

  return { state, run, fixLeftovers, stop, load, reset };
}
