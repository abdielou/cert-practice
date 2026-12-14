# Exam coach: handoff for a local Claude Code session

Written 11 December 2026. Read this first, then `index.html`.

## What this is
A single-file, browser-only practice coach for the Claude Certified Developer – Foundations exam (CCDV-F, guide v1.1, effective 7 December 2026). The learner brings an API key, picks a model, and answers model-written scenario questions on a phone while walking on a treadmill (about 30 minutes a morning). No backend. All state lives in the browser.

The owner is preparing for CCDV-F first (target: sit by 22 January 2027), then Architect – Foundations and Architect – Professional. Building this app is also exam practice, so prefer approaches the exam itself teaches.

## Files
- `index.html`: the whole app (HTML, CSS, one script). No build step, no dependencies except Google Fonts.
- `README.md`: short user-facing notes.
- `HANDOFF.md`: this file.

Run locally: `python3 -m http.server 8000`, open `http://localhost:8000`.
Suggested first step in the new session: `git init`, commit these three files, add a `CLAUDE.md` that points here.

## How the app works
Everything exam-specific is in `CONFIG`, `DOMAINS` and `GOLDEN` at the top of the script.

1. **Setup view.** Provider (Anthropic, OpenCode, other OpenAI-compatible), key, model. The key is held in memory unless "remember" is ticked, then it goes to localStorage.
2. **Model gate** (`runGate`). The chosen model answers the 16 hand-checked `GOLDEN` questions with shuffled options. It needs 14 of 16 (`CONFIG.gatePass`) before it may write questions. `GOLDEN` is never served to the learner in this app.
3. **Scheduler** (`priority`, `ranked`). Plain code, not the model. Per-skill mastery 0 to 1, weighted by the skill's share of the blueprint, biased by the last verdict, never the same skill twice in a row.
4. **Write a group** (`writeGroup`). One call writes 8 drafts for one skill (`generatePrompt`). With an Anthropic key and grounding on, the call carries the web fetch server tool with the guide PDF and doc URLs. A second call (`solvePrompt`) answers the drafts blind with options shuffled. Drafts are dropped if the solver disagrees with the key, marks them unsound, or they fail `cleanItem`. At least 3 must survive. Up to 6 are stored.
5. **Quiz view.** One question per screen, Sure or Guess to lock in. A guessed or assisted right answer is half credit (`applyAttempt`).
6. **Clarify and discuss** (`tutorPrompt`). Before lock-in the tutor is NOT given the answer key and is told not to rank options; using it marks the answer as assisted. After lock-in it gets the key and rationale. Selecting text in the question shows "Ask about this".
7. **Review** (`finishGroup`, `reviewPrompt`). The model returns a diagnosis, a verdict (reinforce, recall, retire) and a note for the question writer. Code falls back to a score-based verdict if the call fails.
8. **Prefetch** (`prefetch`). The next skill's group is written in the background so the walk never waits.
9. **Storage.** IndexedDB database `exam-coach` with stores `items`, `attempts`, `kv` (mastery, usage, groups, dropped, flags), mirrored in `mem`. Settings in localStorage key `exam-coach.settings.v1`. Export downloads a JSON file and import reads a JSON file, never including the key.

Model calls go through `callModel` → `callOnce`. Anthropic: `POST /v1/messages` with `anthropic-dangerous-direct-browser-access: true`, system block with `cache_control`, handles `pause_turn`, `max_tokens`, `refusal`. Other providers: `POST {base}/chat/completions`. Every prompt's system text contains `TASK: <name>` (gate, generate, solve, review, clarify, discuss), which makes calls easy to mock.

## What has been tested
- **Against a mock API (Playwright, 390px wide):** full flow passed. Setup, model list, gate, write and check a group, clarify, lock in, discuss, flag, review, dashboard, export, reload. No page errors, no horizontal overflow.
- **Against the live Anthropic API, by the owner in a browser:** key entry, model list and the 16-question gate all worked.
- **Live failure seen:** writing a group failed with "The answer was cut off at the token limit" when the generate call was capped at 6,000 output tokens.
- **Fix applied, NOT yet verified live:** budgets raised (generate 16,000, solve 6,000, gate 4,000, review 4,000, tutor 3,000) and one automatic retry at double the budget, capped at 32,000. After this change only a syntax check was run.

## Live test, 11 December 2026
The relay harness is `test/live.mjs` (`cd test && npm install && node live.mjs [model-id]`). It reads the key from `.env` and keeps it out of the page. On `claude-haiku-5-5` the full flow passed with grounding on and off. `web_fetch_20260318` was accepted. A grounded group used about 70,000 input tokens (about 50,000 read from cache) and about 10,000 output tokens. The 400 fallback, `pause_turn`, and the `max_tokens` retry did not occur, so they are not verified.

## First job (done, kept for reference): test against the live API
The owner created a key for this. In the cloud session the variable never arrived; locally, export it yourself:

    export CERT_PRACTICE_ANTHROPIC_API_KEY=...

Do not paste the key into chat, commit it, or print it. Recommended harness: run the real page in Playwright with a placeholder in the key field, intercept requests to `api.anthropic.com` with `page.route`, and have the Node side replace `x-api-key` with the variable before forwarding. The key then never enters the page.

Check, in this order:
1. Does `generate` complete within budget, with grounding on and off? Record input and output tokens and the stop reason.
2. Is the web fetch tool accepted? The app sends `type: "web_fetch_20250910"`. The docs also list `web_fetch_20260209`, `web_fetch_20260309`, `web_fetch_20260318`. On a 400 the app silently retries without the tool and items show "No source attached", so look at the request, not only the UI.
3. Does the model return a `source` URL per item, and is it one of the pages it fetched?
4. How many of 8 drafts survive the blind check? If it is often under 3, the prompts need work.
5. Does the tutor refuse to reveal or rank options before lock-in? Try asking it directly for the answer.
6. Is the review JSON well formed and the verdict sensible?
7. Cost per group in tokens. Fetching the guide PDF on every generate call is the likely cost driver.

## Known gaps and risks
- **Token cost of grounding.** The guide PDF is fetched on each generate call. Options: fetch once and cache a text summary of the blueprint in IndexedDB, restrict fetch to one doc page per call, or rely on prompt caching with a stable prefix.
- **Truncated JSON.** `parseJson` takes the first bracket to the last; it does not repair a cut-off array. Consider the API's structured output support.
- **No diagnostics view.** Add a "Copy diagnostics" button: last N calls with task, model, status, stop reason, token counts, error text. Never the key, never answers.
- **OpenCode from a browser is unverified.** Their docs list OpenAI-style and Anthropic-style endpoints under `https://opencode.ai/inference/...` but say nothing about CORS.
- **No held-out mock exam.** Planned: a mixed quarter-exam (17 items, 30 minutes) drawn at official weights from questions never seen in practice, so the readiness number is honest.
- **No offline or install support.** A service worker and manifest would make it a home-screen app.
- **A group is one skill.** Mixed groups at blueprint weights are not built.
- **Doc URLs in `CONFIG.docs` are thin** for eval, security and prompt engineering.
- **Mid-group progress is not saved.** "Stop for today" discards the unanswered part of the group; answered items keep their attempts.

## Rules that must hold
- **Never real exam items.** The exam is under NDA. Questions are written only from the public guide and public docs. Never add a way to enter remembered exam questions.
- **Unofficial.** No Anthropic logos or wording that implies endorsement. Link to the guide; do not commit the PDF.
- **Answer-key correctness comes first.** A wrong key is worse than no question. Keep the blind second pass, the flag button and the model gate. Any prompt change should be checked against `GOLDEN`.
- **Code schedules, the model judges.** Do not hand scheduling to the model.
- **The tutor never sees the key before lock-in.**
- **Never lose learner data.** Progress lives in the browser of the learner: IndexedDB `exam-coach` and localStorage `exam-coach.settings.v1`. Browser storage belongs to one origin, so always deploy to the same production URL. Do not rename the database, the stores, or the settings key. To change the data shape, raise the version and migrate the old data in code. Do not delete or recreate a store, and do not discard settings that have an older `v`.
- **The key:** memory by default, never in exports, never in logs. The page ships a strict CSP and loads no third-party scripts; keep it that way.

## Exam facts the app encodes (guide v1.1)
70 items, 60 scored and 10 unscored and unmarked, 120 minutes (1 min 43 s per item, `CONFIG.pace = 103`), pass 720 of 1,000, fee $125.

| Domain | Weight | Skills |
|---|---|---|
| Applications and Integration | 20% | Messages API Mechanics; Application Boundary and Surface Behavior; Configuration and SDLC Integration; Integration Resilience |
| Agents and Workflows | 17% | Architecture and Runtime Selection; Agent SDK Construction and Hooks; Agent Pattern Diagnosis |
| Prompt and Context Engineering | 15% | Context Management for Long-Running Sessions; Prompt Revision; Structured Output and Defensive Parsing; Grounding and Source Citation |
| Model Selection and Optimization | 12% | Generation Mechanics and Model Options; Model Tier Selection and Release Planning; Cost Diagnosis and Optimization |
| Eval, Testing, and Debugging | 10% | Evaluation Design; Failure-Mode Diagnosis |
| Tools and MCP | 10% | Tool Design and Response Shaping; MCP Server Development and Integration; Capability Mechanism Selection |
| Claude Code | 8% | Claude Code Operation; Claude Code Customization and Extension |
| Security and Safety | 8% | Prompt Injection and Jailbreak Defense; Deterministic Guardrails and Least Privilege; API Key and Credential Handling |

## Sources
- Guide v1.1: https://cc.sj-cdn.net/instructor/6nizmqk8tpzpfjvt6qmmav7rh/public/1794946771/Claude_Certified_Developer_-_Foundations_Exam_Guide_Updated_Dec_7.pdf
- Web fetch tool: https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-fetch-tool
- Stop reasons: https://platform.claude.com/docs/en/build-with-claude/handling-stop-reasons
- API errors: https://platform.claude.com/docs/en/api/errors
- Batch processing: https://platform.claude.com/docs/en/build-with-claude/batch-processing
- Claude Code memory, hooks, features: https://code.claude.com/docs/en/memory , https://code.claude.com/docs/en/hooks , https://code.claude.com/docs/en/features-overview
- MCP architecture: https://modelcontextprotocol.io/docs/2026-07-28/learn/architecture
- OpenCode endpoints: https://opencode.ai/docs/en/zen/
- Browser access header background: https://simonwillison.net/2024/Aug/23/anthropic-dangerous-direct-browser-access

## Suggested order of work
1. Live test with the relay harness; fix whatever the generate call shows.
2. Diagnostics button.
3. Cut grounding cost (cache the blueprint once).
4. Held-out quarter-exam at official weights.
5. Save mid-group progress; installable offline shell.
6. Blueprints for Architect – Foundations and Architect – Professional as data.
