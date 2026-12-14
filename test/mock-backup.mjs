// Writes mock-backup.json: sample progress for a look at the home screen. Import it with the Import button.
// The questions in it are placeholders marked as used, so the app never serves them.
// Run: node mock-backup.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
// skill id -> [groups finished, mastery 0..1, verdict]. Skills not listed stay unseen.
const plan = {
  'apps.0': [3, 0.86, 'retire'], 'apps.1': [2, 0.64, 'recall'], 'apps.2': [1, 0.41, 'reinforce'], 'apps.3': [2, 0.72, 'recall'],
  'agents.0': [3, 0.91, 'retire'], 'agents.1': [2, 0.55, 'recall'], 'agents.2': [1, 0.24, 'reinforce'],
  'prompt.0': [2, 0.68, 'recall'], 'prompt.1': [1, 0.47, 'reinforce'], 'prompt.2': [2, 0.79, 'retire'],
  'model.0': [1, 0.52, 'recall'], 'model.1': [1, 0.33, 'reinforce'],
  'eval.0': [2, 0.74, 'recall'],
  'tools.0': [1, 0.60, 'recall'], 'tools.1': [1, 0.18, 'reinforce'],
  'sec.0': [1, 0.82, 'retire']
};
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const items = [], attempts = [], mastery = {}; let group = 0, n = 0; const t0 = Date.UTC(2026, 11, 1);
for (const [skillId, [groups, m, verdict]] of Object.entries(plan)) {
  for (let g = 0; g < groups; g++, group++) {
    for (let q = 0; q < 4; q++, n++) {
      const id = 'mock' + n, ok = rnd() < m, sure = rnd() < 0.75, assisted = rnd() < 0.15, ts = t0 + group * 3600e3 + q * 120e3;
      items.push({ id, skillId, d: skillId.split('.')[0], stem: 'Mock question ' + (n + 1) + '. Sample data only.', opts: ['Mock option A', 'Mock option B', 'Mock option C', 'Mock option D'], ok: [0], pick: 1, why: 'Sample data only.', source: '', grounded: false, status: 'used', created: ts, model: 'mock' });
      attempts.push({ id: 'mocka' + n, itemId: id, skillId, d: skillId.split('.')[0], groupId: 'mockg' + group, sel: [ok ? 0 : 1], ok, sure, assisted, secs: 60 + Math.floor(rnd() * 110), asked: [], ts });
    }
    mastery[skillId] = { m, seen: g + 1, last: group, verdict, note: '' };
  }
}
const out = { app: 'exam-coach', v: 1, items, attempts, kv: { mastery, groups: group, dropped: 5, usage: { calls: group * 3, inTok: group * 21000, outTok: group * 6500, cacheRead: group * 12000, cacheWrite: group * 4000, fetches: group * 2 } } };
const file = path.join(here, 'mock-backup.json'); fs.writeFileSync(file, JSON.stringify(out));
console.log(file, items.length + ' questions', attempts.length + ' answers', group + ' groups');
