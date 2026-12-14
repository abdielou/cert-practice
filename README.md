# Exam coach

A single-file, browser-only practice coach for Claude Certified Developer – Foundations (guide v1.1).
Unofficial. Not affiliated with Anthropic. It never contains real exam items.

## Run it
Serve the folder over HTTPS (GitHub Pages works) or locally: `python3 -m http.server` and open http://localhost:8000.

## How it works
1. You enter your own API key and choose a model. The key goes only to that provider and stays in memory unless you tick "remember".
2. The model must answer 14 of 16 hand-checked questions before it may write yours.
3. For the skill the scheduler picks, the model writes 8 draft questions (grounded with the API's web fetch tool on Anthropic keys),
   a blind second pass answers them, and anything disputed is dropped.
4. You answer with Sure or Guess. Clarify before answering (the coach is not given the key); discuss after.
5. After each group the model writes a diagnosis and a verdict (reinforce, recall, retire). Code decides what comes next.

## Updating
Everything exam-specific is in `CONFIG` and `DOMAINS` near the top of the script: guide URL, weights, skills, doc URLs.

## Testing
`test/live.mjs` runs the real page against the live Anthropic API through a relay that keeps the key out of the page. See `HANDOFF.md`.
OpenCode's browser access is not tested.

## Your data
Progress is stored in this browser only, for this site address. Export saves a backup file to your downloads. Import reads a backup file and replaces the data after you confirm. Make a backup before you clear site data or change browser.
