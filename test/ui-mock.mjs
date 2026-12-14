// UI check with a mock API: selection icon and chat sheet. No key and no network.
// Run: node ui-mock.mjs [output-folder]
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = process.argv[2] || path.join(root, 'test');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
const page = await ctx.newPage();
const errors = []; page.on('pageerror', e => errors.push(String(e)));
await ctx.addInitScript(() => localStorage.setItem('exam-coach.settings.v1', JSON.stringify({ v: 1, provider: 'anthropic', baseUrl: '', model: 'mock', chatModel: 'mock-chat', remember: true, key: 'mock', ground: false, gate: { model: 'mock', provider: 'anthropic', score: 16 }, size: 'm' })));
await ctx.route(/fonts\./, r => r.abort());
await ctx.route('http://app.test/', r => r.fulfill({ contentType: 'text/html', body: html }));
const reply = t => ({ content: [{ type: 'text', text: t }], stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 10 } });
await ctx.route('https://api.anthropic.com/**', async r => {
  const b = JSON.parse(r.request().postData()); const task = (b.system[0].text.match(/TASK: (\w+)/) || [])[1]; (res.models = res.models || {})[task] = b.model; if (task === 'discuss') res.discussSystem = (b.system[0].text.match(/The learner chose: [^.]*\./) || [''])[0];
  let t = 'A fixed workflow means that code controls the order of the steps. I cannot say which option is right, but I can define a term for you.';
  if (task === 'generate') t = JSON.stringify({ items: [0, 1, 2, 3].map(i => ({ stem: `An insurer's claims intake always runs the same five steps in a fixed order: extract fields, validate against policy, score, route, log. Auditors require identical step order on every claim (${i}). Which architecture fits best?`, opts: ['RIGHT Application code that runs the five steps in order and calls Claude only inside steps.', 'An agent loop with `max_turns` set to five.', 'An orchestrator agent that spawns one subagent per step.', 'A single agent loop given all five tools.'], ok: [0], pick: 1, why: 'Code owns a fixed path.', source: 'https://platform.claude.com/docs/en/agent-sdk/agent-loop' })) });
  if (task === 'solve') t = JSON.stringify({ answers: b.messages[0].content.split('\n\n').map(q => ({ choose: [q.split('\n').slice(1).findIndex(l => /^\d\) RIGHT/.test(l))], sound: true, problem: '' })) });
  if (task === 'review') t = JSON.stringify({ diagnosis: 'Good.', verdict: 'recall', note: '' });
  await new Promise(x => setTimeout(x, 150));
  await r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(reply(t)) });
});
const res = {};
await page.goto('http://app.test/');
await page.waitForFunction(() => !document.getElementById('view-home').hidden, null, { timeout: 5000 }).catch(async () => { console.log('DEBUG-HOME', await page.evaluate(() => ({ url: location.href, ls: localStorage.getItem('exam-coach.settings.v1'), views: [...document.querySelectorAll('.view')].map(v => v.id + ':' + v.hidden) })), errors); process.exit(1); });
await page.click('#btn-go');
await page.waitForFunction(() => !document.getElementById('view-quiz').hidden, null, { timeout: 20000 });
// while the mouse button is down the icon stays hidden; it appears when the button is released
const box = await page.$eval('#q-stem', el => { const b = el.getBoundingClientRect(); return { x: b.left + 5, y: b.top + 12 }; });
await page.mouse.move(box.x, box.y); await page.mouse.down();
await page.evaluate(() => { const n = document.getElementById('q-stem').firstChild, i = n.data.indexOf('extract fields'); const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + 14); const s = getSelection(); s.removeAllRanges(); s.addRange(r); });
await page.mouse.move(box.x + 120, box.y + 30, { steps: 5 });
await page.waitForTimeout(150);
res.hiddenWhileDragging = await page.$eval('#ask-float', el => el.hidden) && (await page.evaluate(() => String(getSelection()).length)) > 2;
await page.mouse.up();
await page.waitForFunction(() => !document.getElementById('ask-float').hidden, null, { timeout: 4000 }).catch(async () => { console.log('DEBUG', await page.evaluate(() => ({ sel: String(getSelection()), rc: getSelection().rangeCount, rects: getSelection().rangeCount && getSelection().getRangeAt(0).getClientRects().length, stem: document.getElementById('q-stem').innerHTML.slice(0, 80), hidden: document.getElementById('ask-float').hidden })), errors); process.exit(1); });
res.icon = await page.$eval('#ask-float', el => { const b = el.getBoundingClientRect(), r = getSelection().getRangeAt(0).getBoundingClientRect(); return { icon: [Math.round(b.left), Math.round(b.top), Math.round(b.width)], selEnd: [Math.round(r.right), Math.round(r.top)], onScreen: b.left >= 0 && b.right <= innerWidth }; });
await page.screenshot({ path: path.join(outDir, 'shot-1-icon.png') });
await page.tap('#ask-float');
await page.waitForFunction(() => document.getElementById('chat').classList.contains('open'));
await page.waitForTimeout(350);
res.prefill = await page.inputValue('#chat-in');
res.iconHiddenWhenOpen = await page.$eval('#ask-float', el => el.hidden);
await page.type('#chat-in', 'what does this mean?');
await page.tap('#btn-chat-send');
await page.waitForFunction(() => document.querySelectorAll('#chat-log .ai').length === 1);
await page.screenshot({ path: path.join(outDir, 'shot-2-sheet.png') });
res.sheet = await page.$eval('#chat', el => { const b = el.getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom), vh: innerHeight }; });
await page.tap('#btn-chat-close'); await page.waitForTimeout(350);
res.closed = await page.$eval('#chat', el => !el.classList.contains('open') && getComputedStyle(el).visibility === 'hidden');
// options must be usable again, and the answer is marked assisted
// a tap on the option text must not pick it, and option text can be selected to ask about it
await page.tap('#q-opts .opt-t');
res.textTapDoesNotPick = await page.$eval('#btn-sure', el => el.disabled);
await page.evaluate(() => { const n = document.querySelector('#q-opts .opt-t').firstChild; const r = document.createRange(); r.setStart(n, 0); r.setEnd(n, 12); const s = getSelection(); s.removeAllRanges(); s.addRange(r); });
await page.waitForTimeout(100);
res.iconOnOptionText = await page.$eval('#ask-float', el => !el.hidden);
res.optionOrigin = await page.$eval('#ask-float', el => el.getAttribute('data-from'));
await page.screenshot({ path: path.join(outDir, 'shot-3-option.png') });
await page.evaluate(() => getSelection().removeAllRanges());
await page.tap('#q-opts .opt-l'); await page.tap('#btn-sure');
res.verdict = await page.$eval('#q-verdict', el => el.textContent);
// after the answer, text in the explanation can be selected and sent to the coach in discuss mode
await page.evaluate(() => { const n = document.getElementById('q-why-text').firstChild; const r = document.createRange(); r.setStart(n, 0); r.setEnd(n, 9); const s = getSelection(); s.removeAllRanges(); s.addRange(r); });
await page.waitForTimeout(100);
res.iconOnExplanation = await page.$eval('#ask-float', el => !el.hidden);
await page.tap('#ask-float'); await page.waitForTimeout(350);
res.explanationPrefill = await page.inputValue('#chat-in');
await page.type('#chat-in', 'why?'); await page.tap('#btn-chat-send'); await page.waitForFunction(() => document.querySelectorAll('#chat-log .ai').length >= 1);
res.explanationAsk = [await page.$eval('#chat-label', el => el.textContent), await page.inputValue('#chat-in')];
await page.tap('#btn-chat-close'); await page.waitForTimeout(350);
await page.tap('#btn-chat'); await page.waitForTimeout(350);
res.discussLabel = await page.$eval('#chat-label', el => el.textContent);
res.logKept = await page.$$eval('#chat-log p', els => els.length);
await page.waitForTimeout(300); await page.touchscreen.tap(195, 40); await page.waitForTimeout(350);   // tap the backdrop
res.backdropCloses = await page.$eval('#chat', el => !el.classList.contains('open'));
await page.tap('#btn-next');
res.lap2 = await page.$eval('#ro-lap', el => el.textContent);
res.overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
res.errors = errors;
console.log(JSON.stringify(res, null, 1));
await browser.close();
