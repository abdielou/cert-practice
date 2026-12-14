// Backup check with a mock API: export saves a file, import reads a file and asks before it replaces data. No key and no network.
// Run: node io-mock.mjs
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'exam-coach-io-'));
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, acceptDownloads: true });
const page = await ctx.newPage();
const errors = []; page.on('pageerror', e => errors.push(String(e)));
await ctx.addInitScript(() => localStorage.setItem('exam-coach.settings.v1', JSON.stringify({ v: 1, provider: 'anthropic', baseUrl: '', model: 'mock', remember: true, key: 'mock-secret-key', ground: false, gate: { model: 'mock', provider: 'anthropic', score: 16 }, size: 'm' })));
await ctx.route(/fonts\./, r => r.abort());
await ctx.route('http://app.test/', r => r.fulfill({ contentType: 'text/html', body: html }));
const reply = t => ({ content: [{ type: 'text', text: t }], stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 10 } });
await ctx.route('https://api.anthropic.com/**', async r => {
  const b = JSON.parse(r.request().postData()); const task = (b.system[0].text.match(/TASK: (\w+)/) || [])[1];
  let t = 'ok';
  if (task === 'generate') t = JSON.stringify({ items: [0, 1, 2, 3].map(i => ({ stem: `A fixed workflow runs five steps in order (${i}). Which architecture fits best?`, opts: ['RIGHT Application code that runs the steps in order.', 'An agent loop with five turns.', 'One subagent per step.', 'A single agent loop with all tools.'], ok: [0], pick: 1, why: 'Code owns a fixed path.', source: 'https://platform.claude.com/docs/en/agent-sdk/agent-loop' })) });
  if (task === 'solve') t = JSON.stringify({ answers: b.messages[0].content.split('\n\n').map(q => ({ choose: [q.split('\n').slice(1).findIndex(l => /^\d\) RIGHT/.test(l))], sound: true, problem: '' })) });
  await r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(reply(t)) });
});
const res = {};
const counts = () => page.evaluate(() => new Promise(done => { const q = indexedDB.open('exam-coach'); q.onsuccess = () => { const d = q.result, tx = d.transaction(['items', 'attempts']), a = tx.objectStore('items').count(), b = tx.objectStore('attempts').count(); tx.oncomplete = () => { d.close(); done([a.result, b.result]); }; }; }));
const home = () => page.waitForFunction(() => !document.getElementById('view-home').hidden);
await page.goto('http://app.test/'); await home();
// make some data: one group, one answer
await page.click('#btn-go');
await page.waitForFunction(() => !document.getElementById('view-quiz').hidden, null, { timeout: 20000 });
await page.tap('#q-opts .opt-l'); await page.tap('#btn-sure'); await page.tap('#btn-stop'); await home();
await page.waitForTimeout(300);
res.before = await counts();
// export saves a file
const [dl] = await Promise.all([page.waitForEvent('download'), page.tap('#btn-export')]);
res.fileName = dl.suggestedFilename();
const file = path.join(tmp, res.fileName); await dl.saveAs(file);
const text = fs.readFileSync(file, 'utf8'), j = JSON.parse(text);
res.fileCounts = [j.items.length, j.attempts.length];
res.noKeyInFile = !text.includes('mock-secret-key');
res.exportMsg = await page.$eval('#home-msg', el => el.textContent);
// a wrong file is refused and nothing changes
const bad = path.join(tmp, 'bad.json'); fs.writeFileSync(bad, '{"hello":1}');
let [fc] = await Promise.all([page.waitForEvent('filechooser'), page.tap('#btn-import')]);
await fc.setFiles(bad); await page.waitForTimeout(300);
res.badMsg = await page.$eval('#home-msg', el => el.textContent);
res.badPanelHidden = await page.$eval('#io-wrap', el => el.hidden);
res.afterBad = await counts();
// a smaller backup: cancel keeps the data, confirm replaces it
const small = path.join(tmp, 'small.json'); fs.writeFileSync(small, JSON.stringify({ ...j, items: j.items.slice(0, 2), attempts: [] }));
[fc] = await Promise.all([page.waitForEvent('filechooser'), page.tap('#btn-import')]);
await fc.setFiles(small); await page.waitForFunction(() => !document.getElementById('io-wrap').hidden);
res.info = await page.$eval('#io-info', el => el.textContent);
await page.screenshot({ path: path.join(tmp, 'import.png') });
await page.tap('#btn-io-cancel'); await page.waitForTimeout(300);
res.afterCancel = await counts();
[fc] = await Promise.all([page.waitForEvent('filechooser'), page.tap('#btn-import')]);
await fc.setFiles(small); await page.waitForFunction(() => !document.getElementById('io-wrap').hidden);
await page.tap('#btn-io-apply'); await page.waitForTimeout(400);
res.afterApply = await counts();
res.applyMsg = await page.$eval('#home-msg', el => el.textContent);
// the full backup restores everything, and it is still there after a reload
[fc] = await Promise.all([page.waitForEvent('filechooser'), page.tap('#btn-import')]);
await fc.setFiles(file); await page.waitForFunction(() => !document.getElementById('io-wrap').hidden);
await page.tap('#btn-io-apply'); await page.waitForTimeout(400);
await page.reload(); await home(); await page.waitForTimeout(300);
res.afterRestoreAndReload = await counts();
res.overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
res.errors = errors; res.shot = path.join(tmp, 'import.png');
console.log(JSON.stringify(res, null, 1));
await browser.close();
