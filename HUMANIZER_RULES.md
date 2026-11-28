# Olympus prompt humanizer: rules for the build

This file is for the agent that builds the humanizer. It lists everything the humanizer has to know about
Olympus task prompts: what it may change, what it must never change, how the result has to read, and which
characters and formatting the result must not contain.

Sources: every Task Prompt Quality verdict archived on our Olympus submissions from 2026-10-05 to 2026-11-27
(arviz, amaranth, doit, sfepy, pandapower, telegraf) and our prompt guides (`guides/format.md`,
`guides/2-prompt/*.md`). Where a rule rests on only a few data points, it says so. Written 2026-11-28.

---------------------------------------------------------------------------

## 1. What the humanizer is for

Every Olympus (Shipd) task has a statement file: `problem.md` (older tasks use `problem.txt`; the CLI layout
uses `description.md`). It holds a few header lines, one blank line, then the body. The body is the prompt a
coding agent receives. Hidden tests then grade that agent against it.

Several platform checks read the body:

- **Task Prompt Quality** (blocking). It runs an AI-detection window over the text and blocks text that scores
  as machine-written (comment category `ai_generated`, verdict often "Task prompt is too prescriptive"). It
  also blocks on "Too many requirements" (`requirementCount`) and on step-by-step framing (`directive_list`).
- **Only necessary information.** It lists clauses to remove. A HIGH item blocks, and three or more
  suggestions of any priority also fail it.
- **Problem and tests aligned.** It warns when a test expects something the body doesn't state.
- **Problem and tests good quality.** It checks for test leakage and for behaviour (not implementation) focus.

The humanizer takes a body that fails the detector, or might, and returns a body that reads as plain human
writing, with every requirement unchanged. It also checks characters and format, and it reports every change.

**Design around this fact.** So far every body that Claude rewrote from scratch failed the detector. The
user's own plainer rewrites passed. An external humanizer once scored 99% human but corrupted the content (see
section 4). So build the humanizer as a careful editor of the user's draft that makes the smallest changes
that remove AI tells. It should not generate new prose. A from-scratch rewrite is the riskiest thing it can
do.

---------------------------------------------------------------------------

## 2. Priority order

When rules pull against each other, this order wins:

1. **Meaning.** Every tested behaviour stays exactly as stated. A body that passes the detector but changes or
   drops a requirement is a failed task.
2. **Characters and format.** ASCII only, header untouched, one line per paragraph (sections 5 and 10).
3. **Platform gates.** Length, requirement count, necessary information only, not prescriptive, no test
   leakage (sections 6 and 7).
4. **Voice.** Plain human register (sections 8 and 9).

If making a sentence plainer would put its meaning at risk, keep the sentence and flag it for the user.

---------------------------------------------------------------------------

## 3. Inputs and modes

Inputs:

- **The statement file** (required): header, blank line, body.
- **Mode** (required). If it's missing, use frozen.
- **Fact checklist** (optional): one line per behaviour the hidden tests pin. When given, every line must still
  map to a sentence of the output. Report the mapping.
- **Panel verdict** (optional): the pasted Task Prompt Quality or necessary-information output, for fix mode.
- **Last passing body** (optional): the text, or its md5, that the detector last accepted.

Modes:

- **draft**: no version of this body has passed yet. The humanizer may reshape sentences. All other rules
  still apply.
- **frozen**: a version has already passed the detector. The humanizer must not rewrite it. Allowed edits:
  delete words or clauses, insert one short plain sentence when a new requirement can't be avoided, or replace
  one fragment to correct a wrong fact. Not allowed: reordering, synonym swaps, merging or splitting
  sentences, tone changes, "improving". Evidence: rewrites of a passing body scored 1.0 (fail) every time,
  single-sentence insertions failed about half the time, and pure deletions always passed. If the requested
  change can't be made within those limits, return the body unchanged and say why.
- **fix**: a panel verdict was given. Follow section 11. If the body passed before and failed only after an
  edit, go back to the passing version and make a smaller edit. Don't rewrite.

Why frozen is the default: rewriting a passing text is the costliest mistake. Any edit stales every finished
check and rollout, and each rerun costs tokens that are not refunded.

---------------------------------------------------------------------------

## 4. Meaning: what must never change

**What went wrong before (arviz, 2026-10-11).** The user ran an external humanizer over a prompt. The detector
scored the output 99% human, but the humanizer had:

- changed "exact PSIS inversion" to "approximate";
- squashed formulas into `Nmean(d)` and garbled "sample from seed argument";
- dropped half the requirements (ELPDData rows, repr, compare, update, reloo);
- turned one sentence into "The approximation to log mean exp (lpd) is mean (log mean exp)". A platform solver
  later read that literally, computed lpd as a single scalar instead of one value per observation, and failed
  the task.

**Keep byte-for-byte:**

- identifiers and anything in backticks; every name in a list (plugin, function, option, column names), with
  its spelling and case (`waic` stays lowercase);
- numbers, units, ranges, HTTP status codes (`408`, `429`, `5xx`), defaults (`seed 315`), tuple and shape
  notation such as `("bus_dc", i)`;
- formulas. Keep every operator and parenthesis explicit: `N * mean(d)`, never `Nmean(d)`;
- exception and error types (`ValueError`, `TypeError`, `internal.PartialWriteError`);
- scope criteria and exclusion lists ("except the ones that already do", the named exclusions).

**Keep the words that carry test meaning:** exactly, only, every, each, all, never, always, at least, at most,
in order, including, except, too, also, still, both, either, without, unless, once, before, after, per.
Evidence (sfepy, 2026-11-03): a conciseness edit deleted "on one-dimensional meshes too". The 1D test then
failed in 67% of fresh runs (16% before), and the whole batch went 0 of 15. Restoring the phrase brought the
task back to approval.

**Never:**

- add a requirement, example, default, motivation or backstory that isn't in the input;
- add a universal word (every, never, always, all) or remove a qualifier. Each universal word is a promise the
  solution has to keep on every code path;
- broaden a phrase. A blanket statement that the tests only partly support triggers an alignment warning;
- swap a technical term for a synonym, or use two words for the same thing. If the input says "renumbered"
  three times, the output says "renumbered" three times. A solver reads a different word as a different
  operation;
- move a qualifier so that it attaches to another clause. In "all other refusals, including failed items in a
  batch response, reject them", the "including" part belongs to "all other refusals" and must stay there;
- turn a requirement into an option ("must" to "can") or an option into a requirement;
- "fix" grammar that is only plain or clunky. "Metrics which cannot be outputted should be rejected" passed;
  leave such phrasing alone.

---------------------------------------------------------------------------

## 5. Header

- The header is every line before the first blank line. The current fields are `URL:`, `Commit:`, `Title:` and
  `Type:`; older files may have `Repository:` or `Language:`. Copy them byte-for-byte. Never reorder them and
  never rephrase the title (it has to match the platform's title field).
- `Type:` is one of `feature`, `bugfix`, `optimization`, `refactor`, `enhancement`.
- A missing or broken header is a hard failure. Never invent a commit hash or URL.
- Exactly one blank line between the header and the body.

---------------------------------------------------------------------------

## 6. Length and requirement count

- **Words.** Count every word after the first blank line. Target about 150. 151 to 160 is a warning, and more
  than 160 fails. Never add words to "sound human".
- **Requirements.** At most about 12 distinct requirements. Every name in a list counts as one. Items inside
  parentheses count. Scope units count too: a body covering "three RFCs" was counted by scope, not by
  sentences.
- **Evidence (telegraf, 2026-11-27).** A 149-word body that named 42 plugins failed "Too many requirements".
  The same scope written as one rule passed with the same behaviour rules: "every output plugin ..., except the
  ones that already do, the ones that never send metrics anywhere (4 named), and <14 named>".
- **Rewording does not lower the count.** In amaranth (2026-10-12) the sentences were re-merged with the same
  requirements, and the counter still blocked. So the humanizer can't fix a requirement-count failure on its
  own. It should report the failure, point at any list of targets that could become a criterion plus
  exclusions, and list the shallowest clauses the user might delete. It must never delete a requirement by
  itself.

---------------------------------------------------------------------------

## 7. Content the body must not contain

- **Implementation details:** internal helper names, file paths, module placement, algorithm names,
  step-by-step recipes, maps of where to change things, lists of operations to perform. The body states what
  is observable after the change. (Instructors, 2026-11-24: prompts that list every step make the solving runs
  short, which hurts the sequence-length bar.)
- **Step commands** framed as instructions, such as "so rename it to `InternalPort`" (flagged
  `directive_list`). State the end state instead: "so after this change the class lives under `InternalPort`"
  passed.
- **An opening that defines the data model.** Pandapower opened with "pandapower DC buses (`net.bus_dc`) carry
  DC lines, loads and sources and join AC buses through `vsc`, `vsc_bipolar` and `vsc_stacked` converters." It
  was flagged `ai_generated` and too prescriptive. Open with the problem or the ask.
- **Obvious defaults and blanket fillers.** "Networks without a DC grid behave as before" was flagged
  `inferable`. If a test pins something specific there, state that one thing ("Without DC buses, graph nodes
  are integer indices").
- **Filler and repeated motivation.** "however the task came to run" and ", today's behaviour" were both
  flagged.
- **Pointers to documents the solver can't read.** "as described in tsd-008" was flagged; the rule has to be
  stated inline. No links in the body and no issue or PR numbers. The only URL is the one in the header.
- **Test leakage:** no test names, test file names, fixtures or helpers, no "the tests", and no literal values
  that only the tests explain.
- **First person, questions, greetings, sign-offs, "please"**, or notes to the reader.
- **Hedges:** "should be able to", "is designed to", "aims to", "try to", "ideally". A plain "should", "must" or
  "will" is fine; all three appear in passing bodies.
- **Vague words that stand in for a rule:** "gracefully", "appropriately", "as expected", "etc.". If the input
  uses one and the concrete rule isn't in the input, keep the word and flag it. Never invent the rule.

Every phrase the humanizer adds that a test doesn't need is a candidate for the necessary-information panel,
and three suggestions fail it. So the humanizer should remove, never add.

---------------------------------------------------------------------------

## 8. Voice

The sample is small: three bodies with documented passes and two sentence-by-sentence fail/pass pairs
(Appendix B). Treat these as strong hints, not laws.

**What passed:**

- An opener that plainly states the problem ("Most outputs are all-or-nothing: ...", "DC networks aren't
  handled correctly.") or gives one direct ask ("Make `tr()` on mirror regions give correct traces for ...").
- After the opener, statements of what must hold rather than commands: "The power flow, topology, toolbox and
  diagnostic must agree on ...", "Metrics which cannot be outputted should be rejected", "Accepted metrics will
  not be resent", "A bus is supplied if ...". The passive voice is common and fine.
- Ordinary, common words. Slightly wordy is fine.
- Uneven sentence lengths: the passing bodies ran from 5 to 48 words per sentence.
- Inline lists joined with commas and a final "and" or "or". The user's passing bodies never use the serial
  (Oxford) comma. That's house style; nobody has shown that it matters to the detector.
- Contractions are optional: telegraf had none, pandapower five, sfepy four.
- One line per paragraph, with one paragraph as the house default. Two or three short paragraphs have also
  passed (arviz).

**What failed:**

- Chains of crisp commands: "Reject a metric ...", "Accept a metric only once ...", "Never send an accepted
  metric again." (telegraf v2).
- Vivid, idiomatic or compressed wording: "DC grids break a lot of pandapower", "the metrics they hit", "a
  failure partway", "drops the rest", "point at the old ones".
- Polished, rhythmic rewrites (pandapower v4 and v6, both Claude's).
- A casual first-person maintainer voice ("I want it fixed", "While there"), which scored 100% AI (2026-10-05).
- A six-paragraph "maintainer issue" register, also 100% AI (arviz).
- A single compressed checklist paragraph. The detector's own words were "compressed checklist rather than a
  problem narrative" (arviz, 192 words, fractionAi 1.0).
- The platform's own suggested rewrite, which scored fractionAi 1.0 on the platform's own detector (amaranth,
  2026-10-12). Use a panel suggestion only to learn what to delete. Never paste its prose in.

**Punctuation counts don't separate passing from failing text.** These are the archived bodies:

| Body | Result | Words | Sentence length | Colons | Semicolons | Parentheses | Contractions |
|------|--------|-------|-----------------|--------|------------|-------------|--------------|
| telegraf v4 | PASS | 134 | 6-42 | 1 | 2 | 2 | 0 |
| pandapower v7 | PASS | 157 | 5-24 | 0 | 0 | 1 | 5 |
| sfepy round 6 | PASS | 142 | 5-48 | 1 | 0 | 3 | 4 |
| pandapower v1 | FAIL | 158 | 8-51 | 2 | 1 | 2 | 0 |
| pandapower v4 | FAIL | 159 | 4-55 | 1 | 0 | 1 | 0 |
| pandapower v6 | FAIL | 159 | 5-25 | 0 | 0 | 1 | 4 |
| telegraf v2 | FAIL | 149 | 6-56 | 2 | 2 | 1 | 0 |

pandapower v6 (fail) and v7 (pass) are nearly identical on every count. What differs is word choice and
sentence shape. So the humanizer can't count its way past the detector. Use the counts only as guard rails.

**Moves the humanizer may use (draft mode only):**

- Turn a chain of commands into statements of what must hold.
- Replace vivid, idiomatic or compressed words with ordinary ones. Technical terms stay as they are.
- Split a sentence that joins two unrelated rules with ", and". Keep closely related rules together.
- Break a parallel run ("X means A, Y means B, Z means C") by phrasing one item differently.
- Remove the AI-tell words and structures in section 9.

**Moves it must never use:**

- adding casualness, slang, jokes, fake typos, first person, anecdotes or rhetorical questions;
- adding filler to vary the rhythm;
- rotating synonyms;
- invisible characters, look-alike letters (Cyrillic "а" for Latin "a") or odd spacing to fool the detector.
  These break the ASCII rule, the validator must catch them, and using them is cheating, not humanizing.

---------------------------------------------------------------------------

## 9. Banned words and structures

**Words and phrases.** Remove or replace them unless they sit inside backticks or are part of a repo's own term
(a dict "key", the "underscore" character, a method called `robust_fit`):

ensure, ensures, robust, seamless, seamlessly, comprehensive, leverage, utilize, facilitate, in order to, it is
important to note, it's worth noting, additionally, furthermore, moreover, notably, delve, streamline, crucial,
pivotal, paramount, meticulous, myriad, plethora, foster, bolster, underscore (the verb), showcase, elevate,
empower, holistic, intricate, nuanced, tapestry, landscape, realm, cutting-edge, state-of-the-art, harness,
embark, unlock, a wide range of, a variety of, plays a key role, serves as, is designed to, aims to, seeks to,
should be able to, in summary, in conclusion, overall, this task, this feature, this feature introduces, the
goal is, note that, please, make sure, gracefully, appropriately, as expected, etc., and/or.

**Structures:**

- "not just X, but Y" and "not only X but also Y";
- runs of the same shape ("X means A, Y means B, Z means C");
- lists of three added for rhythm when the input didn't need three;
- "both X and Y" or "either X or Y" over and over;
- a colon-led definition in every sentence. House guard rail: at most 2 colons and 2 semicolons per body;
- openers such as "This feature introduces ...", "This task ...", "The goal is ...", and closers such as
  "Overall ..." or "In summary ...";
- labels such as "Note:", "Important:", "Requirements:", "Edge cases:";
- dashes used as connectives: the em dash, and also its ASCII stand-ins " -- " and " - " between words.

---------------------------------------------------------------------------

## 10. Characters and formatting (the ASCII rules)

**Allowed:** printable ASCII only (0x20 to 0x7E), plus LF line endings. That covers both the header and the
body. No tabs, no CR (no CRLF), no byte-order mark, no control characters.

**Don't use blanket ASCII folding (NFKC, unidecode) to clean text.** It can change meaning: it turns `N²` into
`N2` and drops `µ` and `×`. Map characters through an explicit table like the one below. For any other
non-ASCII character, fail and report its position. Never silently delete a visible character. Invisible ones
are deleted and reported.

### 10a. Characters that must not appear, and what to use instead

Dashes and hyphens

| Glyph | Code point | Name | Use instead |
|-------|------------|------|-------------|
| — | U+2014 | em dash | comma, period or parentheses (never " -- ") |
| – | U+2013 | en dash | `-` in ranges (`3-5`), otherwise "to" |
| ‒ | U+2012 | figure dash | `-` |
| ― | U+2015 | horizontal bar | comma or period |
| ‐ | U+2010 | hyphen | `-` |
| ‑ | U+2011 | non-breaking hyphen | `-` |
| − | U+2212 | minus sign | `-` |
| (invisible) | U+00AD | soft hyphen | delete |

Quotes and apostrophes

| Glyph | Code point | Name | Use instead |
|-------|------------|------|-------------|
| ‘ ’ | U+2018, U+2019 | curly single quotes | `'` |
| ‚ ‛ | U+201A, U+201B | low and reversed single quotes | `'` |
| “ ” | U+201C, U+201D | curly double quotes | `"` |
| „ ‟ | U+201E, U+201F | low and reversed double quotes | `"` |
| « » ‹ › | U+00AB, U+00BB, U+2039, U+203A | guillemets | `"` |
| ′ ″ | U+2032, U+2033 | prime, double prime | `'`, `"` |
| ʼ ´ | U+02BC, U+00B4 | modifier apostrophe, acute accent | `'` |

Ellipsis, arrows and bullets

| Glyph | Code point | Name | Use instead |
|-------|------------|------|-------------|
| … | U+2026 | ellipsis | `...`, or better, finish the sentence |
| → ← ↑ ↓ ↔ | U+2192, U+2190, U+2191, U+2193, U+2194 | arrows | words: "to", "becomes", "gives", "maps to" |
| ⇒ ⇐ ⇔ ⟶ ↦ | U+21D2, U+21D0, U+21D4, U+27F6, U+21A6 | double and long arrows | words |
| ➜ ➔ ► ▶ | U+279C, U+2794, U+25BA, U+25B6 | pointer arrows | delete or use words |
| • ‣ ◦ ▪ ● ∙ | U+2022, U+2023, U+25E6, U+25AA, U+25CF, U+2219 | bullets | delete (the body has no lists) |
| · | U+00B7 | middle dot | comma, or `*` in a formula |

Math, Greek letters and units

| Glyph | Code point | Name | Use instead |
|-------|------------|------|-------------|
| × | U+00D7 | multiplication sign | `*`, or `x` in sizes such as `3x3` |
| ÷ | U+00F7 | division sign | `/` |
| ≤ ≥ | U+2264, U+2265 | less or equal, greater or equal | `<=`, `>=` (or "at most", "at least") |
| ≠ | U+2260 | not equal | `!=`, or "not equal to" |
| ≈ ≅ | U+2248, U+2245 | approximately | "about" |
| ≡ | U+2261 | identical to | "equals", or `==` |
| ± | U+00B1 | plus-minus | `+/-` |
| ∞ | U+221E | infinity | `inf`, "infinity" |
| √ | U+221A | square root | `sqrt(...)` |
| ∑ ∏ ∫ ∂ ∇ | U+2211, U+220F, U+222B, U+2202, U+2207 | sum, product, integral, partial, nabla | `sum(...)`, `prod(...)`, or words |
| ∈ ∉ ∀ ∃ | U+2208, U+2209, U+2200, U+2203 | set and logic signs | "in", "not in", "for every", "there is" |
| ∧ ∨ ¬ | U+2227, U+2228, U+00AC | and, or, not | "and", "or", "not" |
| ⊂ ⊆ ∪ ∩ ∅ | U+2282, U+2286, U+222A, U+2229, U+2205 | subset, union, intersection, empty set | words |
| ² ³ ¹ | U+00B2, U+00B3, U+00B9 | superscript digits | `^2`, `^3` (`N^2`, never `N2`) |
| ⁰-⁹ ⁿ | U+2070 to U+207F | other superscripts | `^n` |
| ₀-₉ | U+2080 to U+209F | subscripts | `_0`, `x0`, or the identifier used in the code |
| ½ ¼ ¾ ⅓ | U+00BD, U+00BC, U+00BE, U+2153 | fractions | `1/2`, `1/4`, `3/4`, `1/3` |
| α β γ δ ε θ λ π σ ω | U+03B1 to U+03C9 | Greek lowercase | the code's own name (`alpha`, `lam`), or the word |
| Σ Δ Ω | U+03A3, U+0394, U+03A9 | Greek uppercase | "sum", "delta", "ohm" |
| µ μ | U+00B5, U+03BC | micro sign, Greek mu | `u` (`us`, `um`) or "micro" |
| ° ℃ | U+00B0, U+2103 | degree, Celsius | "deg", "degrees", "C" |
| Å Ω | U+212B, U+2126 (and the letters U+00C5, U+03A9) | angstrom sign, ohm sign | "angstrom", "ohm" |

Typographic signs, symbols and emoji

| Glyph | Code point | Name | Use instead |
|-------|------------|------|-------------|
| § ¶ | U+00A7, U+00B6 | section, pilcrow | "section", "paragraph" |
| † ‡ | U+2020, U+2021 | daggers | delete |
| © ® ™ | U+00A9, U+00AE, U+2122 | copyright, registered, trademark | delete |
| № | U+2116 | numero | "no." or "number" |
| € £ ¥ | U+20AC, U+00A3, U+00A5 | currency | `EUR`, `GBP`, `JPY` |
| ✓ ✔ ✗ ✘ | U+2713, U+2714, U+2717, U+2718 | check and cross marks | delete |
| ✅ ❌ ⚠ ★ ☆ | U+2705, U+274C, U+26A0, U+2605, U+2606 | status symbols | delete |
| any emoji | U+1F300 and above | emoji | delete |
| (invisible) | U+FE0F, U+FE0E | variation selectors (follow emoji) | delete |

Box drawing and shapes (ASCII art and diagrams)

| Glyph | Code point | Name | Use instead |
|-------|------------|------|-------------|
| ─ │ ┌ ┐ └ ┘ ├ ┤ ┬ ┴ ┼ ═ ║ | U+2500 to U+257F | box drawing | delete; no diagrams or tables in the body |
| █ ▓ ▒ ░ | U+2580 to U+259F | block elements | delete |
| ■ □ ▲ ▼ ◆ ○ | U+25A0 to U+25FF | geometric shapes | delete |

Spaces and invisible characters (often pasted in from LLM output, Word, Google Docs, Slack and PDFs)

| Glyph | Code point | Name | Use instead |
|-------|------------|------|-------------|
| (looks like a space) | U+00A0 | no-break space | normal space |
| (looks like a space) | U+202F, U+2009, U+200A | narrow, thin, hair space | normal space |
| (looks like a space) | U+2002, U+2003, U+2007, U+205F, U+3000 | en, em, figure, math, ideographic space | normal space |
| (invisible) | U+200B, U+200C, U+200D, U+2060 | zero-width space, non-joiner, joiner, word joiner | delete |
| (invisible) | U+FEFF | byte-order mark, zero-width no-break space | delete |
| (invisible) | U+200E, U+200F, U+202A to U+202E, U+2066 to U+2069 | direction marks and overrides | delete |
| (invisible) | U+2061 to U+2064, U+180E | invisible operators, Mongolian vowel separator | delete |
| (line break) | U+2028, U+2029, U+0085 | line and paragraph separators, next line | normal LF, or a space inside a paragraph |
| (control) | U+0009, U+000B, U+000C, U+000D | tab, vertical tab, form feed, carriage return | space, or delete |

Letters that look like ASCII but are not

| Glyph | Code point | Name | Use instead |
|-------|------------|------|-------------|
| é è ü ö ñ ç ø å ß | Latin-1 and Latin Extended | accented letters | the ASCII spelling (`Schrodinger`, `Muller`) unless the repo spells the identifier differently |
| ﬁ ﬂ ﬀ ﬃ | U+FB01, U+FB02, U+FB00, U+FB03 | ligatures (common in PDF copy) | `fi`, `fl`, `ff`, `ffi` |
| （ ） ， ： ； ！ ？ | U+FF01 to U+FF5E | fullwidth forms | the ASCII character |
| а е о р с х і | U+0430, U+0435, U+043E, U+0440, U+0441, U+0445, U+0456 | Cyrillic look-alikes | the Latin letter; flag it, since it may be a deliberate evasion trick |

Where these come from: macOS smart quotes and smart dashes (System Settings > Keyboard > Text Input), copy and
paste from Docs, Notes, Word, Slack or a chat window, LLM output itself (em dashes, curly quotes, arrows,
no-break spaces), and PDF copy (ligatures, soft hyphens). Normalize the input before the model sees it, and
validate the output again after the model writes it.

### 10b. ASCII that is still not allowed in the body

- Markdown of any kind: headings (`#`), bullet or numbered lists (`-`, `*`, `1.`), block quotes (`>`), tables
  (`|`), bold or italics (`**`, `__`, `*word*`), code fences, links (`[text](url)`), HTML tags.
- Backticks only around code identifiers and literal values, never for emphasis. In frozen mode, never add or
  remove backticks. Passing bodies used both styles (telegraf none, pandapower and sfepy several), so follow
  whatever the input does.
- Prose arrows: `->`, `=>`, `<-`, `<->`. Use words. They're fine inside backticks as code.
- A spaced hyphen or a double hyphen used as a dash between words (`word - word`, `word -- word`). A minus sign
  between math operands is fine (`1 - m/N`, `e - a`), and so are CLI flags inside backticks (`--network`).
- `&` for "and", exclamation marks, question marks, emoticons.
- ALL-CAPS words used for emphasis. Acronyms and identifiers are fine (HTTP, DC, AC, RFC, PSIS-LOO).
- Hard line wraps inside a paragraph (lines broken at about 70 to 85 characters). Each paragraph is one line.
- More than one blank line between paragraphs, trailing spaces, leading indentation.
- The file must end with exactly one newline.

---------------------------------------------------------------------------

## 11. Handling a panel verdict (fix mode)

| Panel output | What it means | What the humanizer does |
|--------------|---------------|-------------------------|
| Task Prompt Quality, `ai_generated` major, "Constructed from an AI-detection window", verdict "too prescriptive" | The voice of the whole text scored as machine-written. The quoted span only marks where the window starts. | Draft mode: plainer version of the whole body (section 8). Don't just edit the quoted sentence. Frozen history: go back to the last passing text and make a smaller edit. Report that the user's own wording has the best record. |
| Task Prompt Quality, `requirementCount` blocking, "Too many requirements" | Too many separate requirements. Not a voice problem. | Don't reword. Report it, point at lists that could become a criterion plus exclusions, and list deletion candidates for the user (section 6). |
| `directive_list` major (`presentationOnly`) | Step commands ("so rename it to X"). | Reframe each command as an end state with a fragment edit ("after this change the class lives under X"). |
| `inferable` minor | The clause restates a default or something the repo shows, or points at a document the solver can't read. | Delete the clause, or fold the one pinned fact into another sentence. Report it. |
| Necessary information, HIGH, MEDIUM or LOW items | Clauses the panel wants removed. HIGH blocks, and 3 or more items of any priority also fail. | Delete the quoted fragments that no test needs (check the fact checklist). Aim for 2 or fewer items left. Never delete a load-bearing clause without telling the user. |
| Alignment WARNING | A blanket phrase that the tests qualify. | The smallest possible qualifying insertion (for example "when every element is a number"). Never broaden. |

Detector numbers seen so far: fractionAi 1.0 blocked; 0.40 ("Mixed") and 0.23 passed. `fractionAiAssisted`
(0.79 to 0.81 in our passes) doesn't count. The cut-off looks like 0.5, but that's inferred, not documented.

---------------------------------------------------------------------------

## 12. Validator: hard failures and warnings

The humanizer has to run this on the input (to report) and on its own output (to gate). Output that has a
hard failure must not be returned as final.

Hard failures:

- any character outside printable ASCII plus LF (report the line, column, code point and name);
- BOM, CR, tabs, control characters, trailing spaces, file not ending in exactly one newline;
- header missing, changed, or not followed by exactly one blank line;
- a newline inside a paragraph, or more than one blank line between paragraphs;
- Markdown or HTML in the body (section 10b);
- a prose arrow, a dash between words, an exclamation mark, a question mark, `&`;
- a link, an issue or PR number, first person, or test leakage words in the body;
- a banned word or phrase (section 9) outside backticks;
- more than 160 words;
- in frozen mode, any change other than a deletion, one inserted sentence, or one fragment fix;
- when a fact checklist is given, any checklist line with no matching sentence.

Warnings (report, don't block):

- 151 to 160 words;
- a sentence longer than 50 words;
- more than 2 colons or 2 semicolons, or more than 3 parenthesized groups outside formulas;
- an estimated requirement count above 12;
- an ALL-CAPS word that isn't a known acronym or identifier.

Calibration traps found by running these checks over our real passing bodies:

- arviz passed the detector at fractionAi 0.40, but a naive dash rule flags its math (`1 - m/N`,
  `Nmean(lpd - e)`). Exempt minus signs between formula operands.
- A naive caps rule flags acronyms (PSIS-LOO, HTTP, DC). Treat caps as a warning, never a failure.
- Parentheses in formulas shouldn't count toward the parentheses guard rail.

---------------------------------------------------------------------------

## 13. Output contract

The humanizer returns two separate things:

1. **The file:** header unchanged, one blank line, body, one final newline. Nothing else goes in the file.
2. **A report:**
   - the mode used;
   - word count before and after, and the estimated requirement count;
   - every change as a pair (old fragment, new fragment), so the user can check accuracy line by line;
   - each character replaced, with its position and code point;
   - the fact-checklist mapping, when a checklist was given;
   - flags: sentences left alone because changing them risked meaning, vague words kept, and issues it can't
     fix (requirement count);
   - the validator results for the output.

---------------------------------------------------------------------------

## 14. Acceptance tests for the build

1. Run the three passing bodies in Appendix A through the validator. None may get a hard failure.
2. Frozen mode on Appendix A1 with no edit requested must return the file byte-identical.
3. Frozen mode on A1 with "delete the failover clause" must remove only "; a failover server list counts as
   one destination" (the sentence then ends at "delivered.") and leave everything else byte-identical.
4. A body seeded with one of each glyph from section 10a: every glyph is replaced as the table says, or the run
   fails with its position. No visible character is deleted silently.
5. Meaning regression, modelled on the arviz damage: an input containing "exact", `N * mean(d)`, `ValueError`,
   "default 315" and lowercase `waic` keeps all five byte-identical in the output.
6. Draft mode on telegraf v2 (Appendix B1, left column) should move toward the shape of the right column
   (statements instead of commands, ordinary words) and keep every plugin name, status code and qualifier.
7. Any change to a header line in the output is a hard failure.
8. A body with more than 12 requirements is reported, not "fixed" by deleting requirements.
9. A body with an em dash, a no-break space and a zero-width space comes back with all three gone and
   reported.

---------------------------------------------------------------------------

## Appendix A: bodies that passed (verbatim)

A1. telegraf, v4, passed Task Prompt Quality 2026-11-27 (written by the user):

```text
Most outputs are all-or-nothing: unwritable metrics are still considered successfully written, and an error in a batch can re-transmit what was already output or discard what was not. Every output plugin should report partial writes through internal.PartialWriteError, except the ones that already do, the ones that never send metrics anywhere (discard, health, heartbeat, prometheus_client), and azure_data_explorer, cratedb, elasticsearch, event_hubs, iotdb, microsoft_fabric, mongodb, newrelic, opentelemetry, stackdriver, stomp, warp10, wavefront and zabbix. Metrics which cannot be outputted should be rejected, in batch formats too. Only accept metrics once all their derived outputs have been delivered; a failover server list counts as one destination. For transient errors (network issues, timeouts, throttling, 408, 429 and 5xx), affected metrics are retained; all other refusals, including failed items in a batch response, reject them. Accepted metrics will not be resent.
```

A2. pandapower, v7, passed 2026-11-23 (the user's rewrite, with requirement fixes only):

```text
DC networks aren't handled correctly. `create_nxgraph` ignores `include_vsc` and `include_line_dc`. The diagnostic doesn't check DC bus references. When the toolbox renumbers or removes buses, DC components and converters still reference the old ones. The power flow, topology, toolbox and diagnostic must agree on which buses are supplied. A bus is supplied if it reaches an external grid, slack generator or DC source. Converters only pass supply to their DC side if they control DC voltage, and only to their AC side if they're the AC slack. `runpp` should isolate unsupplied buses like an AC area with no slack. DC buses are indexed separately. Everything attached to a bus follows it when it's renumbered, removed, merged or copied, and goes out of service when it's isolated. In graphs and `unsupplied_buses`, DC bus `i` is `("bus_dc", i)`. Without DC buses, graph nodes are integer indices. `select_subnet` keeps converters whose AC bus it keeps, plus the DC section they reach.
```

A3. sfepy, round 6, approved 2026-11-03:

```text
Make `tr()` on mirror regions give correct traces for Lagrange fields of approximation order above 1. A traced variable evaluates to the other side's values at the quadrature points of the term region, on one-dimensional meshes too, including fields on a lower-dimensional interface mesh traced into a facet region or the other way round. Results depend on geometry only. Traced variables of volume fields are also valid in `facet_extra` terms: `ev_grad`, `ev_surface_flux` and `dw_surface_flux` with a `tr()` argument use the other side's gradient at those points, including when the trace is the term's only state, though assembling such a term's matrix on its own is not required. An interface-mesh field has no gradient inside the volume cells, so it can only be traced by value. Prism (`3_6`) meshes are out of scope, since sfepy cannot create their Lagrange fields above order 1.
```

---------------------------------------------------------------------------

## Appendix B: the same rules, failed and passed

B1. telegraf. Left: v2, Claude's wording, flagged "too prescriptive". Right: v3, the user's wording, which got
past the detector (v3 failed only on requirement count, which v4 then fixed).

| Failed (v2) | Passed the detector (v3) |
|-------------|--------------------------|
| Most outputs still treat a batch as all or nothing: metrics that can never be written are counted as written, and a failure partway re-sends delivered data or drops the rest. | Most outputs are all-or-nothing: unwritable metrics are still considered successfully written, and an error in a batch can re-transmit what was already output or discard what was not. |
| Reject a metric that produces nothing writable, in batch formats too. | Metrics which cannot be outputted should be rejected, in batch formats too. |
| Accept a metric only once everything made from it was delivered; a failover server list is one destination. | Only accept metrics once all their derived outputs have been delivered; a failover server list counts as one destination. |
| Temporary failures (network errors, timeouts, throttling, 408, 429, 5xx) keep the metrics they hit; any other refusal, including a failed item in a bulk reply, rejects them. | For transient errors (network issues, timeouts, throttling, 408, 429 and 5xx), affected metrics are retained; all other refusals, including failed items in a batch response, reject them. |
| Never send an accepted metric again. | Accepted metrics will not be resent. |

B2. pandapower. Left: v6, Claude's rewrite, failed. Right: v7, the user's rewrite, passed.

| Failed (v6) | Passed (v7) |
|-------------|-------------|
| DC grids break a lot of pandapower. | DC networks aren't handled correctly. |
| When the toolbox renumbers or drops buses, DC elements and converters still point at the old ones. | When the toolbox renumbers or removes buses, DC components and converters still reference the old ones. |
| Make the power flow, topology, toolbox and diagnostic agree on which buses are supplied. | The power flow, topology, toolbox and diagnostic must agree on which buses are supplied. |
| Supply starts at external grids, slack generators and DC sources. | A bus is supplied if it reaches an external grid, slack generator or DC source. |
| DC buses have their own index space. | DC buses are indexed separately. |
| Graphs and `unsupplied_buses` call DC bus `i` `("bus_dc", i)`, and without DC, graph nodes stay plain integers. | In graphs and `unsupplied_buses`, DC bus `i` is `("bus_dc", i)`. Without DC buses, graph nodes are integer indices. |

What both pairs share: commands became statements of what must hold; vivid or idiomatic verbs (break, drops,
point at, hit, call) became ordinary ones (handled, removes, reference, affected, is); compressed phrasing
became plain and a little longer; one sentence holding two facts was split in two. The passing side is not more
casual than the failing side. It's flatter.

---------------------------------------------------------------------------

## Appendix C: openers and bodies that failed for content reasons

- Data-model opener, `ai_generated` and too prescriptive (pandapower v1): "pandapower DC buses (`net.bus_dc`)
  carry DC lines, loads and sources and join AC buses through `vsc`, `vsc_bipolar` and `vsc_stacked`
  converters."
- A list of 42 target names, "Too many requirements" (telegraf v3): "This applies to amqp,
  application_insights, arc, bigquery, ... websocket and yandex_cloud_monitoring." Fixed by the criterion plus
  exclusions in A1.
- A pointer to an unreadable document, `inferable` (telegraf v3): "Outputs should indicate partial writes
  using internal.PartialWriteError as described in tsd-008."
- A blanket default, `inferable` (pandapower v4): "Networks without a DC grid behave as before."
- Filler, flagged by the necessary-information panel (doit): "however the task came to run" and ", today's
  behaviour".
