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

| Folder                   | What's in it                                                                                                                                                                                                                                                            |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/`               | Pure logic, no React: `prompts.ts` (what we ask the model), `humanize.ts` (split → rewrite part by part → polish), `text.ts` (robotic-phrase checker, stats, fact check, splitting, cleaning answers), `diff.ts` (word diff), `storage.ts` (reading saved data safely). |
| `src/services/ollama.ts` | Talks to Ollama: list models, warm up, stream answers.                                                                                                                                                                                                                  |
| `src/hooks/`             | `useOllama` (connection and model), `useHumanizer` (a run, as a reducer), `useLocalStorage`.                                                                                                                                                                            |
| `src/components/`        | The page, one component per part of the screen.                                                                                                                                                                                                                         |

The logic talks to the AI through a small `ChatFn` type, so the tests pass a fake AI instead of the real one. Run `npm test` to see every rule in action.

Always read the result before you send it. You are the writer; the AI is your editor.
