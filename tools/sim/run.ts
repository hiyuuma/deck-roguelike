// 9.7 自動プレイ1000ランの集計。`npm run sim -- [ラン数] [出力先]` で実行し、SIM_REPORT.md の集計部分を出力する。
import { writeFileSync } from 'node:fs';
import { setAutoFreeze } from 'immer';
import { playRun } from './play';
import { CARDS } from '../../src/core/data/cards';
import { BALANCE } from '../../src/core/data/balance';

setAutoFreeze(false);

const N = Number(process.argv[2] ?? 1000);
const OUT = process.argv[3] ?? 'tools/sim/last-result.md';

interface Agg {
  wins: number;
  reached: Record<number, number>;           // 到達した最高階 → ラン数
  deathFloor: Record<number, number>;
  deathKind: Record<string, number>;
  hpSum: Record<number, number>; hpCnt: Record<number, number>;
  dmgSum: Record<number, number>;            // 階ごとの被ダメ合計（その階に到達したラン数で割る）
  turns: Record<string, { sum: number; n: number }>;
  bossHpAfter: number[];
  hpBeforeBoss: number[];
  bossDamage: number[];
  deckSize: number[];
  picked: Record<string, number>;           // 札ごとの「最終デッキに1枚以上ある」ラン数
  commands: number[];
}

const a: Agg = { wins: 0, reached: {}, deathFloor: {}, deathKind: {}, hpSum: {}, hpCnt: {}, dmgSum: {}, turns: {}, bossHpAfter: [], hpBeforeBoss: [], bossDamage: [], deckSize: [], picked: {}, commands: [] };
const inc = (o: Record<string | number, number>, k: string | number, v = 1) => { o[k] = (o[k] ?? 0) + v; };

const t0 = Date.now();
for (let i = 0; i < N; i++) {
  const seed = `SIM-${i}`;
  const { state, commands } = playRun(seed);
  const r = state.run;
  const st = r.stats;
  a.commands.push(commands.length);
  inc(a.reached, r.floor);
  if (state.screen === 'victory') {
    a.wins++;
    a.bossHpAfter.push(st.bossHpAfter ?? r.hp);
  } else {
    inc(a.deathFloor, r.floor);
    const last = st.turnsByCombat[st.turnsByCombat.length - 1];
    inc(a.deathKind, last?.floor === r.floor ? last.kind : 'other');
  }
  for (const [f, hp] of Object.entries(st.hpByFloor)) { inc(a.hpSum, f, hp); inc(a.hpCnt, f); }
  for (const [f, d] of Object.entries(st.damageTakenByFloor)) inc(a.dmgSum, f, d);
  for (const tc of st.turnsByCombat) { const k = tc.kind; a.turns[k] ??= { sum: 0, n: 0 }; a.turns[k].sum += tc.turns; a.turns[k].n++; }
  if (r.floor === 15) {
    const dmg = st.damageTakenByFloor[15] ?? 0;
    a.bossDamage.push(dmg);
    a.hpBeforeBoss.push((state.screen === 'victory' ? (st.bossHpAfter ?? r.hp) : 0) + dmg);
  }
  a.deckSize.push(r.deck.length);
  for (const id of new Set(r.deck.map((c) => c.defId))) inc(a.picked, id);
  if ((i + 1) % 100 === 0) process.stderr.write(`${i + 1}/${N} (${((Date.now() - t0) / 1000).toFixed(0)}s)\n`);
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((x, y) => x + y, 0) / xs.length : NaN);
const pct = (x: number, n: number) => `${((100 * x) / n).toFixed(1)}%`;
const f1 = (x: number) => (Number.isFinite(x) ? x.toFixed(1) : '―');
const median = (xs: number[]) => { if (!xs.length) return NaN; const s = [...xs].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

// 階 f に到達したラン数（被ダメの平均の分母）
const reachedAtLeast = (f: number) => Object.entries(a.reached).reduce((n, [k, v]) => n + (Number(k) >= f ? v : 0), 0);

const L: string[] = [];
L.push(`- ラン数: ${N}（シード SIM-0〜SIM-${N - 1}）／所要 ${((Date.now() - t0) / 1000).toFixed(0)} 秒`);
L.push(`- 調整値: 師の数珠の回復 ${BALANCE.juzuHeal}、休憩の回復率 ${Math.round(BALANCE.restHealPct * 100)}%`);
L.push(`- 勝率: **${pct(a.wins, N)}**（${a.wins}勝）`);
L.push(`- ボス撃破後の残りHP: 平均 **${f1(avg(a.bossHpAfter))}**、中央値 ${median(a.bossHpAfter)}（勝利ランのみ）`);
L.push(`- ボス戦開始時のHP: 平均 ${f1(avg(a.hpBeforeBoss))}／ボス戦の被ダメ: 平均 ${f1(avg(a.bossDamage))}（15階に到達したランのみ）`);
L.push(`- 最終デッキ枚数: 平均 ${f1(avg(a.deckSize))}／1ランのコマンド数: 平均 ${f1(avg(a.commands))}`);
L.push('');
L.push('### 階ごとの集計');
L.push('');
L.push('| 階 | 到達ラン | その階で敗北 | 平均被ダメ（到達ランあたり） | 階を出た時点の平均HP |');
L.push('|---|---|---|---|---|');
for (let f = 1; f <= 15; f++) {
  const n = reachedAtLeast(f);
  L.push(`| ${f} | ${n} | ${a.deathFloor[f] ?? 0} | ${f1((a.dmgSum[f] ?? 0) / (n || 1))} | ${f1((a.hpSum[f] ?? 0) / (a.hpCnt[f] || 1))} |`);
}
L.push('');
L.push('### 戦闘ごとの平均ターン数');
L.push('');
L.push('| 種別 | 戦闘数 | 平均ターン |');
L.push('|---|---|---|');
for (const k of ['normal', 'elite', 'boss']) if (a.turns[k]) L.push(`| ${{ normal: '通常戦', elite: '強敵', boss: 'ボス' }[k]} | ${a.turns[k].n} | ${f1(a.turns[k].sum / a.turns[k].n)} |`);
L.push('');
L.push('### 敗北の内訳');
L.push('');
L.push('| 倒された戦闘 | ラン数 |');
L.push('|---|---|');
for (const [k, v] of Object.entries(a.deathKind)) L.push(`| ${{ normal: '通常戦', elite: '強敵', boss: 'ボス', other: 'その他' }[k] ?? k} | ${v} |`);
L.push('');
L.push('### 札の採用率（最終デッキに1枚以上入っていたランの割合、基本札を除く）');
L.push('');
L.push('| 札 | 採用率 |');
L.push('|---|---|');
const pickedRows = Object.entries(a.picked).filter(([id]) => CARDS[id].rarity !== 'starter').sort((x, y) => y[1] - x[1]);
for (const [id, v] of pickedRows) L.push(`| ${CARDS[id].name} | ${pct(v, N)} |`);

writeFileSync(OUT, L.join('\n') + '\n');
console.log(L.slice(0, 7).join('\n'));
console.error(`→ ${OUT}`);
