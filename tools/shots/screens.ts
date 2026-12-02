// 開発用: ボットの1ランから各画面の状態を取り出し、390×844 で撮る。`npx vite preview` を起動した状態で実行する。
import { chromium } from '@playwright/test';
import { setAutoFreeze } from 'immer';
import { dispatch } from '../../src/core/engine';
import { botRng, chooseCommand } from '../sim/bot';
import { serialize } from '../../src/core/save/save';
import type { GameState } from '../../src/core/model/types';

setAutoFreeze(false);
const out = process.argv[2] ?? '/tmp/shots';
const seed = process.argv[3] ?? 'FULL-8';
const rng = botRng(seed);
let s = dispatch(null, { type: 'NewRun', seed }).state;
const picks: Record<string, GameState> = {};
while (s.screen !== 'victory' && s.screen !== 'defeat') {
  const key = s.pending ? `pending-${s.pending.kind}` : s.screen === 'combat' ? `combat-${s.combat!.kind}-${s.combat!.enemies.filter((e) => e.alive).length}` : s.screen;
  if (!picks[key] || (s.combat && s.combat.hand.length > (picks[key].combat?.hand.length ?? 0))) picks[key] = s;
  s = dispatch(s, chooseCommand(s, rng)).state;
}
const b = await chromium.launch();
const page = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
await page.goto('http://localhost:4173/');
for (const [k, st] of Object.entries(picks)) {
  await page.evaluate((t) => { localStorage.clear(); localStorage.setItem('fusatsu:run', t); }, serialize(st, 0));
  await page.reload();
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${out}/s-${k}.png`, fullPage: k === 'shop' });
}
console.log(Object.keys(picks).join('\n'));
await b.close();
