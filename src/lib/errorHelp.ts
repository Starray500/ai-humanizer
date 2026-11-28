/** What to tell people when Ollama fails in the middle of a run, by error code. */
export const ERROR_HELP: Record<string, string> = {
  down: 'Ollama stopped answering. Check that it is running (see the help box at the top), then try again.',
  nomodel: 'That AI model is not installed any more. Choose another one in Settings.',
  timeout: 'Ollama took too long to answer. If your Mac is on battery, plug it in and try again.',
};
