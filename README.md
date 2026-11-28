# AI Humanizer

Rewrite stiff, AI-sounding text so it reads like a person wrote it. Reports, emails and articles.

**Live:** https://starray500.github.io/ai-humanizer/

- **Free and private.** The AI runs on your own computer with [Ollama](https://ollama.com). Your text never goes to an online service.
- **Three styles:** Report, Email, Article. **Three strengths:** Light (fix only robotic phrases), Medium, Strong (rewrite fresh).
- **More options:** tone, length, US/UK spelling, a sample of **your own writing** to copy your voice, and **your own rules** ("Say customers, not clients").
- **Checks before you use it:** robotic phrases and long dashes (before → after), sentence variety, reading grade, and a warning if a number or link went missing.
- **Changes view:** removed words in red, new words in green.
- **Fix leftovers:** one click asks the AI to replace only the phrases that still sound robotic, and nothing else.
- **History:** your last 25 rewrites, saved in this browser only.

Long texts are split into parts of about 300 words. Each part takes about 20–40 seconds with `gemma3:27b` on an M1 Max. Keep the Mac plugged in: on battery it is much slower.

## Task prompt tool

A second tool, for Olympus task prompts (`problem.md`: header lines, one blank line, the body). It follows the house rules in `HUMANIZER_RULES.md`: it edits your draft as little as possible and never writes new prose.

- **Three modes.** _Frozen_ (the default) is for a body that already passed: only deletions, plus one short new sentence or one fragment fix. _Draft_ is for a body that hasn't passed yet: the AI edits sentence by sentence. _Fix_ takes a pasted panel verdict.
- **The program applies every edit, not the AI.** In frozen and fix mode the AI only names the exact words to delete or replace, so everything else stays byte for byte. In draft mode, a sentence whose edit loses a name, number, formula, list item or qualifier ("only", "too", "at least") goes back to your wording, and the report says why.
- **Characters and format.** Printable ASCII only, through an explicit table (`N²` becomes `N^2`, never `N2`). Characters not in the table stop the run with their line and column. One line per paragraph, and the header is never changed.
- **The validator** runs on the input and on the result: word limit (160), banned words, dashes between words, Markdown, links, first person, test leakage, the fact checklist, and frozen-mode limits. A result with a hard failure is marked _Not final_.
- **The report** lists every change as a before/after pair, every replaced character with its position, the checklist mapping, and anything to check (vague words kept, too many requirements, look-alike letters).

A check with no change asked for needs no AI and works without Ollama.

## Use it on another computer

The website works anywhere, but the AI runs on the computer you are using. On a new computer:

1. Install Ollama from https://ollama.com/download.
2. Download a model: `ollama pull gemma3:27b` (needs 32 GB of memory), or `gemma3:12b` / `gemma3:4b` on smaller computers.
3. Allow the website to talk to Ollama. The page shows the exact command for Mac (Homebrew or app) and Windows when it can't connect.

## Develop

Needs Node 22.22 or newer.

```sh
npm install
npm run dev        # http://localhost:5173 (Ollama always allows localhost)
npm run check      # type check + lint + tests
npm run deploy     # check, build, and publish to the gh-pages branch
```

## How the code is organised

| Folder                   | What's in it                                                                                                                                                                                                                                                                             |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/`               | Pure logic, no React: `prompts.ts` (what we ask the model), `humanize.ts` (split → rewrite part by part → polish), `text.ts` (robotic-phrase checker, stats, fact check, splitting, cleaning answers), `diff.ts` (word diff), `storage.ts` (reading saved data safely).                  |
| `src/lib/prompt/`        | The Task prompt tool, also pure logic: `ascii.ts` (the character table), `statement.ts` (header, format, sentences), `validate.ts` (the validator), `guard.ts` (what an edit must keep), `edits.ts` (exact edits), `llm.ts` (what the AI is asked), `run.ts` (one run, start to finish). |
| `src/services/ollama.ts` | Talks to Ollama: list models, warm up, stream answers.                                                                                                                                                                                                                                   |
| `src/hooks/`             | `useOllama` (connection and model), `useHumanizer` (a run, as a reducer), `useLocalStorage`.                                                                                                                                                                                             |
| `src/components/`        | The page, one component per part of the screen.                                                                                                                                                                                                                                          |

The logic talks to the AI through a small `ChatFn` type, so the tests pass a fake AI instead of the real one. Run `npm test` to see every rule in action.

Always read the result before you send it. You are the writer; the AI is your editor.
