// Home screen check: one progress list, domains with their skills inside. No key and no network.
// Run: node home-mock.mjs [output-folder]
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
await ctx.addInitScript(() => localStorage.getItem('exam-coach.settings.v1') || localStorage.setItem('exam-coach.settings.v1', JSON.stringify({ v: 1, provider: 'anthropic', baseUrl: '', model: 'mock', remember: true, key: 'mock', ground: false, gate: { model: 'mock', provider: 'anthropic', score: 16 }, size: 'm' })));
await ctx.route(/fonts\./, r => r.abort());
await ctx.route('http://app.test/', r => r.fulfill({ contentType: 'text/html', body: html }));
await page.goto('http://app.test/');
await page.waitForFunction(() => !document.getElementById('view-home').hidden);
const res = {};
const state = () => page.$$eval('#home-domains details', els => els.map(d => d.open));
res.domains = await page.$$eval('#home-domains details', els => els.length);
res.skills = await page.$$eval('#home-domains .skill', els => els.length);
res.skillBars = await page.$$eval('#home-domains .skill .lane-bar', els => els.length);
res.openAtStart = await state();
res.nextTagInOpenDomain = await page.$$eval('#home-domains details[open] .tag.next', els => els.length);
res.firstDomainText = await page.$eval('#home-domains summary', el => el.innerText.replace(/\s+/g, ' '));
res.oldSkillsListGone = await page.$('#home-skills') === null;
await page.tap('#home-domains li:nth-child(3) summary'); await page.waitForTimeout(200);
res.afterTap = await state();
await page.evaluate(() => document.getElementById('home-domains').scrollIntoView());
await page.screenshot({ path: path.join(outDir, 'shot-home.png') });
// the chat model setting saves without a new model check, and survives a reload
const tasks = []; await ctx.route('https://api.anthropic.com/**', r => { tasks.push((r.request().postData().match(/TASK: (\w+)/) || [])[1]); r.abort(); });
await page.tap('#btn-settings'); await page.fill('#f-chat-model', 'mock-chat'); await page.tap('#btn-gate'); await page.waitForTimeout(300);
res.backHomeNoCheck = await page.$eval('#view-home', el => !el.hidden) && tasks.every(x => x === 'generate');   // only the background write of the next group, no model check
res.usageLine = (await page.$eval('#home-usage', el => el.textContent)).slice(0, 80);
await page.reload(); await page.waitForFunction(() => !document.getElementById('view-home').hidden);
await page.tap('#btn-settings'); res.chatModelKept = await page.inputValue('#f-chat-model');
await page.screenshot({ path: path.join(outDir, 'shot-setup.png'), fullPage: true });
res.overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
res.errors = errors;
console.log(JSON.stringify(res));
await browser.close();
