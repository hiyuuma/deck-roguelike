// 9.6 定義データの検証。エラーの一覧を返す（空なら合格）。
import { CARD_LIST, cardView } from './data/cards';
import { ENEMY_LIST, ENEMIES, ENCOUNTERS } from './data/enemies';
import { EVENT_LIST } from './data/events';
import { POWERS } from './data/powers';
import { RELIC_LIST } from './data/relics';
import { STATUSES } from './data/statuses';
import { CUSTOM_HANDLERS } from './effects/custom';
import type { AiSpec, Cond, Effect, EffectOp, Value } from './model/types';

export const COMBAT_OPS: EffectOp[] = ['damage', 'block', 'applyStatus', 'draw', 'gainEnergy', 'addCard', 'moveCards', 'applyPower', 'setChainWildcard', 'cancelExhaust', 'summon', 'removeDebuffs', 'setPhase', 'loseHp', 'heal', 'if', 'repeat', 'custom'];
export const RUN_OPS: EffectOp[] = ['loseHp', 'heal', 'gainGold', 'gainMaxHp', 'addCardToDeck', 'chooseDeckCards', 'gainRelic', 'offerCards'];

const CARD_IDS = new Set(CARD_LIST.map((c) => c.id));

function walkValue(v: Value, params: Set<string>, errs: string[], where: string): void {
  if (typeof v === 'number') return;
  if ('param' in v) { if (!params.has(v.param)) errs.push(`${where}: param '${v.param}' が params にない`); return; }
  if ('status' in v) { if (!STATUSES[v.status]) errs.push(`${where}: 状態 ${v.status} がない`); return; }
  if ('add' in v) v.add.forEach((x) => walkValue(x, params, errs, where));
  if ('mul' in v) v.mul.forEach((x) => walkValue(x, params, errs, where));
  if ('max' in v) v.max.forEach((x) => walkValue(x, params, errs, where));
  if ('if' in v) { walkCond(v.if, errs, where); walkValue(v.then, params, errs, where); walkValue(v.else, params, errs, where); }
}

function walkCond(c: Cond, errs: string[], where: string): void {
  if ('targetHas' in c && !STATUSES[c.targetHas]) errs.push(`${where}: 状態 ${c.targetHas} がない`);
  if ('and' in c) c.and.forEach((x) => walkCond(x, errs, where));
  if ('or' in c) c.or.forEach((x) => walkCond(x, errs, where));
  if ('not' in c) walkCond(c.not, errs, where);
}

export function walkEffects(effs: Effect[], ctx: 'combat' | 'run', params: Set<string>, errs: string[], where: string): void {
  const allowed = ctx === 'combat' ? COMBAT_OPS : RUN_OPS;
  for (const e of effs) {
    if (!allowed.includes(e.op)) errs.push(`${where}: op '${e.op}' は${ctx === 'combat' ? '戦闘中' : 'ラン中'}の文脈で使えない`);
    const vals: Value[] = [];
    switch (e.op) {
      case 'damage': vals.push(e.amount); if (e.times !== undefined) vals.push(e.times); break;
      case 'block': case 'gainEnergy': case 'loseHp': case 'heal': case 'gainGold': case 'gainMaxHp': vals.push(e.amount); break;
      case 'applyStatus': vals.push(e.amount); if (!STATUSES[e.status]) errs.push(`${where}: 状態 ${e.status} がない`); break;
      case 'draw': vals.push(e.count); break;
      case 'addCard': if (!CARD_IDS.has(e.card)) errs.push(`${where}: 札 ${e.card} がない`); if (e.count !== undefined) vals.push(e.count); break;
      case 'addCardToDeck': if (!CARD_IDS.has(e.card)) errs.push(`${where}: 札 ${e.card} がない`); break;
      case 'moveCards': if (e.count !== 'all') vals.push(e.count); break;
      case 'applyPower': vals.push(e.amount); if (!POWERS[e.power]) errs.push(`${where}: 式 ${e.power} がない`); break;
      case 'summon': if (!ENEMIES[e.enemy]) errs.push(`${where}: 敵 ${e.enemy} がない`); break;
      case 'if': walkCond(e.cond, errs, where); walkEffects(e.then, ctx, params, errs, where); if (e.else) walkEffects(e.else, ctx, params, errs, where); break;
      case 'repeat': vals.push(e.times); walkEffects(e.effects, ctx, params, errs, where); break;
      case 'custom': if (!CUSTOM_HANDLERS[e.handler]) errs.push(`${where}: custom ハンドラ ${e.handler} が未登録`); break;
      case 'offerCards': if (!CARD_LIST.some((c) => c.rarity === e.rarity)) errs.push(`${where}: レアリティ ${e.rarity} の札がない`); break;
      default: break;
    }
    for (const v of vals) walkValue(v, params, errs, where);
  }
}

const PLACEHOLDER = /\{(\w+)(?::(dmg|blk))?\}/g;

export function templateSlots(text: string): { name: string; kind?: string }[] {
  return [...text.matchAll(PLACEHOLDER)].map((m) => ({ name: m[1], kind: m[2] }));
}

function collectMoves(spec: AiSpec, out: Set<string>): void {
  if (spec.kind === 'sequence') spec.order.forEach((m) => out.add(m));
  else if (spec.kind === 'weighted') spec.table.forEach((t) => out.add(t.move));
  else { spec.rules.forEach((r) => (typeof r.use === 'string' ? out.add(r.use) : collectMoves(r.use, out))); collectMoves(spec.fallback, out); }
}

function checkSpec(spec: AiSpec, moves: Record<string, unknown>, errs: string[], where: string): void {
  if (spec.kind === 'sequence') {
    if (!spec.order.length) errs.push(`${where}: sequence が空`);
    if (spec.loopFrom !== undefined && (spec.loopFrom < 0 || spec.loopFrom >= spec.order.length)) errs.push(`${where}: loopFrom が範囲外`);
    spec.order.forEach((m) => { if (!moves[m]) errs.push(`${where}: 行動 ${m} がない`); });
  } else if (spec.kind === 'weighted') {
    if (!spec.table.length) errs.push(`${where}: weighted が空`);
    spec.table.forEach((t) => { if (!moves[t.move]) errs.push(`${where}: 行動 ${t.move} がない`); if (!(t.weight > 0)) errs.push(`${where}: 重みが0以下`); });
    // 連続上限で候補が0になる状態を作らない: 上限付きの行動しかない表は、表の行動が2つ以上必要
    if (spec.maxRepeat !== undefined && (spec.maxRepeat < 1 || spec.table.length < 2)) errs.push(`${where}: maxRepeat で選べる行動が0になりうる`);
    for (const [m, n] of Object.entries(spec.maxRepeatMove ?? {})) {
      if (!spec.table.some((t) => t.move === m)) errs.push(`${where}: maxRepeatMove の ${m} が表にない`);
      if (n < 1 || spec.table.length < 2) errs.push(`${where}: maxRepeatMove で選べる行動が0になりうる`);
    }
  } else {
    spec.rules.forEach((r, i) => {
      if (typeof r.use === 'string') { if (!moves[r.use]) errs.push(`${where}: 行動 ${r.use} がない`); }
      else checkSpec(r.use, moves, errs, `${where}.rules[${i}]`);
    });
    checkSpec(spec.fallback, moves, errs, `${where}.fallback`);
  }
}

export function validateData(): string[] {
  const errs: string[] = [];
  // ID の重複
  const dup = (kind: string, ids: string[]) => {
    const seen = new Set<string>();
    for (const id of ids) { if (seen.has(id)) errs.push(`${kind} の ID ${id} が重複`); seen.add(id); }
  };
  dup('札', CARD_LIST.map((c) => c.id));
  dup('敵', ENEMY_LIST.map((e) => e.id));
  dup('レリック', RELIC_LIST.map((r) => r.id));
  dup('イベント', EVENT_LIST.map((e) => e.id));

  // 札
  for (const c of CARD_LIST) {
    for (const up of [false, true]) {
      const v = cardView(c.id, up);
      const params = new Set(Object.keys(v.params));
      const where = `札 ${c.id}${up ? '+' : ''}`;
      walkEffects(v.effects, 'combat', params, errs, where);
      for (const slot of templateSlots(v.text)) if (!params.has(slot.name)) errs.push(`${where}: 説明文の {${slot.name}} が解決できない`);
      if (v.target === 'enemy' && !v.effects.length) errs.push(`${where}: 対象を取るのに効果がない`);
      c.triggers?.forEach((t) => walkEffects(t.effects, 'combat', params, errs, `${where} のトリガ`));
    }
    for (const k of Object.keys(c.upgrade.params ?? {})) if (!(k in c.params)) errs.push(`札 ${c.id}: 強化の param ${k} が本体にない`);
    if (c.type !== 'curse' && !c.upgrade.params && c.upgrade.cost === undefined && !c.upgrade.addKeywords && !c.upgrade.removeKeywords) errs.push(`札 ${c.id}: 強化版の差分がない`);
  }
  // 式
  for (const p of Object.values(POWERS)) p.triggers.forEach((t) => walkEffects(t.effects, 'combat', new Set(), errs, `式 ${p.id}`));
  // 敵
  for (const e of ENEMY_LIST) {
    const where = `敵 ${e.id}`;
    if (e.hp[0] > e.hp[1] || e.hp[0] <= 0) errs.push(`${where}: HP の範囲が不正`);
    for (const [mid, m] of Object.entries(e.moves)) {
      walkEffects(m.effects, 'combat', new Set(), errs, `${where}.${mid}`);
      if (m.fallback && !e.moves[m.fallback]) errs.push(`${where}.${mid}: fallback ${m.fallback} がない`);
    }
    checkSpec(e.ai, e.moves, errs, `${where}.ai`);
    // 到達できない行動がない（AI から直接選ばれるか、fallback として参照される）
    const reach = new Set<string>();
    collectMoves(e.ai, reach);
    for (const m of [...reach]) { const fb = e.moves[m]?.fallback; if (fb) reach.add(fb); }
    for (const mid of Object.keys(e.moves)) if (!reach.has(mid)) errs.push(`${where}: 行動 ${mid} に到達できない`);
    e.passives?.forEach((t) => walkEffects(t.effects, 'combat', new Set(), errs, `${where} の特性`));
  }
  for (const [band, list] of Object.entries(ENCOUNTERS)) for (const enc of list) for (const id of enc.enemies) if (!ENEMIES[id]) errs.push(`遭遇 ${band}/${enc.id}: 敵 ${id} がない`);
  // レリック
  for (const r of RELIC_LIST) {
    r.triggers?.forEach((t) => walkEffects(t.effects, 'combat', new Set(), errs, `レリック ${r.id}`));
    if (r.onPickup) walkEffects(r.onPickup, 'run', new Set(), errs, `レリック ${r.id} の取得時`);
  }
  // イベント
  for (const ev of EVENT_LIST) {
    if (!ev.choices.length) errs.push(`イベント ${ev.id}: 選択肢がない`);
    ev.choices.forEach((ch, i) => {
      if (!ch.outcomes.length) errs.push(`イベント ${ev.id}[${i}]: 結果がない`);
      ch.outcomes.forEach((o) => walkEffects(o.effects, 'run', new Set(), errs, `イベント ${ev.id}[${i}]`));
    });
  }
  return errs;
}
