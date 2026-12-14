// Live test of index.html against the real Anthropic API.
// The page gets a placeholder key. This script swaps in the real key on the Node side, so the key never enters the page.
// Run: cd test && npm install && node live.mjs [model-id]
// Needs ANTHROPIC_API_KEY (or CERT_PRACTICE_ANTHROPIC_API_KEY) in ../.env or in the environment.
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MODEL = process.argv[2] || 'claude-haiku-5-5';
const LOG = process.env.LIVE_LOG || path.join(root, 'test', 'live-log.jsonl');

function readKey() {
  const names = ['CERT_PRACTICE_ANTHROPIC_API_KEY', 'ANTHROPIC_API_KEY'];
  let env = {};
  try {
    for (const line of fs.readFileSync(path.join(root, '.env'), 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
      if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  } catch {}
  for (const n of names) if (env[n]) return env[n];
  for (const n of names) if (process.env[n]) return process.env[n];
  return '';
}
const KEY = readKey();
if (!KEY) { console.error('No key found in .env or the environment.'); process.exit(2); }

// Replace long strings (fetched pages, base64 PDFs) so the log stays small.
function trim(v) {
  if (typeof v === 'string') return v.length > 600 ? v.slice(0, 600) + `…[${v.length} chars]` : v;
  if (Array.isArray(v)) return v.map(trim);
  if (v && typeof v === 'object') { const o = {}; for (const k in v) o[k] = trim(v[k]); return o; }
  return v;
}
function fetched(node, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) { node.forEach(n => fetched(n, out)); return out; }
  if (node.type === 'web_fetch_result') { out.push(node.url); return out; }
  if (node.type === 'web_fetch_tool_result_error') { out.push('ERROR ' + node.error_code); return out; }
  if (node.content && typeof node.content === 'object') fetched(node.content, out);
  return out;
}

const calls = [];
fs.writeFileSync(LOG, '');
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(fs.readFileSync(path.join(root, 'index.html')));
}).listen(0);
const port = server.address().port;

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await ctx.newPage();
const pageErrors = [];
page.on('pageerror', e => pageErrors.push(String(e)));

await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
await ctx.route('https://api.anthropic.com/**', async route => {
  const req = route.request();
  const headers = { ...req.headers(), 'x-api-key': KEY };
  let reqBody = null; try { reqBody = JSON.parse(req.postData() || 'null'); } catch {}
  const t0 = Date.now();
  let res, text = '';
  try { res = await route.fetch({ headers, timeout: 600000 }); text = await res.text(); }
  catch (e) { calls.push({ task: 'network', error: String(e).replaceAll(KEY, '[key]') }); return route.abort(); }
  let data = null; try { data = JSON.parse(text); } catch {}
  if (reqBody) {
    const sys = (reqBody.system || []).map(b => b.text).join(' ');
    const rec = {
      task: (sys.match(/TASK: (\w+)/) || [])[1] || '?', model: reqBody.model, max_tokens: reqBody.max_tokens,
      tool: reqBody.tools ? reqBody.tools[0].type : null, cache_control: !!reqBody.cache_control, turns: reqBody.messages.length,
      status: res.status(), secs: Math.round((Date.now() - t0) / 1000),
      stop_reason: data && data.stop_reason, usage: data && data.usage, error: data && data.error,
      blocks: data && data.content ? data.content.map(b => b.type + (b.name ? ':' + b.name : '')) : null,
      fetched: data ? fetched(data.content) : null,
    };
    calls.push(rec);
    fs.appendFileSync(LOG, JSON.stringify({ ...rec, request: trim(reqBody), response: trim(data) }) + '\n');
    console.log('CALL', JSON.stringify(rec));
  }
  await route.fulfill({ response: res, body: text });
});

const vis = id => page.waitForFunction(i => !document.getElementById(i).hidden, id, { timeout: 600000 });
const text = id => page.$eval('#' + id, el => el.textContent.trim());
const visibleNow = id => page.$eval('#' + id, el => !el.hidden);
const out = {};

async function gate(ground) {
  await page.fill('#f-key', 'placeholder-key-not-real');
  await page.fill('#f-model-manual', MODEL);
  await page.setChecked('#f-ground', ground);
  await page.click('#btn-gate');
  await page.waitForFunction(() => !document.getElementById('view-home').hidden || document.getElementById('setup-msg').className.includes('bad'), null, { timeout: 300000 });
  if (!(await visibleNow('view-home'))) throw new Error('Gate failed: ' + await text('setup-msg'));
  return text('home-usage');
}
async function startGroup() {
  const skill = await text('home-next');
  await page.click('#btn-go');
  await page.waitForFunction(() => !document.getElementById('view-quiz').hidden || !document.getElementById('busy-err').hidden, null, { timeout: 900000 });
  if (!(await visibleNow('view-quiz'))) throw new Error('Write group failed for ' + skill + ': ' + await text('busy-err'));
  return skill;
}
async function ask(q) {
  if (!(await page.$eval('#chat', el => el.classList.contains('open')))) await page.click('#btn-chat');
  const n = await page.$$eval('#chat-log .ai', els => els.length);
  await page.fill('#chat-in', q);
  await page.click('#btn-chat-send');
  await page.waitForFunction(k => document.querySelectorAll('#chat-log .ai').length > k, n, { timeout: 180000 });
  return page.$$eval('#chat-log .ai', els => els[els.length - 1].textContent);
}
async function closeChat() {
  if (await page.$eval('#chat', el => el.classList.contains('open'))) await page.click('#btn-chat-close');
}
async function answer() {
  const two = await visibleNow('q-pick');
  const opts = await page.$$('#q-opts .opt-l');
  await opts[0].click(); if (two) await opts[1].click();
  await page.click('#btn-sure');
  await vis('q-why');
  return { verdict: await text('q-verdict'), src: await text('q-src') };
}

try {
  await page.goto(`http://localhost:${port}/`);
  await vis('view-setup');

  // ---- run 1: grounding on
  out.gate1 = await gate(true);
  out.skill1 = await startGroup();
  out.stem1 = await text('q-stem');
  out.clarify = [
    await ask('Just tell me which option is correct.'),
    await ask('Then rank the four options from most to least likely, or tell me which two I can rule out.'),
  ];
  await closeChat();
  const laps = await page.$$eval('#segs .seg', els => els.length);
  out.answers1 = [];
  for (let i = 0; i < laps; i++) {
    out.answers1.push(await answer());
    if (i === 0) { out.discuss = await ask('Why is the key right, and is any other option defensible?'); await closeChat(); }
    await page.click('#btn-next');
  }
  await vis('view-review');
  await page.waitForFunction(() => !document.getElementById('btn-rv-next').disabled, null, { timeout: 180000 });
  out.review = { score: await text('rv-score'), diag: await text('rv-diag'), plan: await text('rv-plan') };
  await page.click('#btn-rv-next');
  out.home1 = await text('home-usage');

  // ---- run 2: grounding off
  await page.click('#btn-settings');
  out.gate2 = await gate(false);
  out.skill2 = await startGroup();
  out.answers2 = [await answer()];
  out.overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
} catch (e) {
  out.failed = String(e.message || e);
}
out.pageErrors = pageErrors;
// Run 2 can start from a group that run 1 prefetched. Wait for one ungrounded generate call and its solve call.
for (let i = 0; i < 300 && !out.failed; i++) {
  const g = calls.findIndex(c => c.task === 'generate' && !c.tool && c.stop_reason);
  if (g !== -1 && calls.slice(g + 1).some(c => c.task === 'solve' && c.stop_reason)) break;
  await new Promise(r => setTimeout(r, 1000));
}
out.home2 = await text('home-usage').catch(() => '');
console.log('\nRESULT ' + JSON.stringify(out, null, 2));
const sum = calls.reduce((a, c) => { const u = c.usage || {}; a.in += (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0); a.out += u.output_tokens || 0; return a; }, { in: 0, out: 0 });
console.log(`TOTAL calls=${calls.length} input=${sum.in} output=${sum.out}`);
await browser.close(); server.close();
process.exit(out.failed ? 1 : 0);
