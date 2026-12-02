// 1.3 / 6章 ランの進行: ノード進入、報酬、休憩、商店、出来事。戦闘外の効果は run.queue で解決する。
import { BALANCE } from '../data/balance';
import { CARDS, CARD_LIST, STARTER_DECK, canUpgrade } from '../data/cards';
import { ENCOUNTERS } from '../data/enemies';
import { EVENTS, EVENT_LIST } from '../data/events';
import { RELICS, RELIC_LIST } from '../data/relics';
import type { CardInst, Effect, GameState, MapNode, Rarity, RelicRarity, RunCond } from '../model/types';
import { type Rng, stream } from '../rng';
import { BOSS_ID, generateMap } from '../map/map';
import { makeEng, startCombat, type Eng } from '../combat/engine';

export const SCHEMA_VERSION = 1;

export function newGame(seed: string): GameState {
  const s: GameState = {
    schemaVersion: SCHEMA_VERSION, seed, rng: {}, screen: 'map',
    run: {
      hp: BALANCE.maxHp, maxHp: BALANCE.maxHp, gold: BALANCE.startGold, deck: [], relics: [],
      map: { nodes: {}, pathAttempt: 0, assignAttempt: 0 }, floor: 0, nodeId: null, visited: [], nextUid: 1,
      lastEncounter: null, seenEvents: [], removeCount: 0,
      stats: { damageTakenByFloor: {}, hpByFloor: {}, turnsByCombat: [], bossHpAfter: null }, queue: [],
    },
    log: [],
  };
  s.run.map = generateMap(s);
  s.run.deck = STARTER_DECK.map((defId) => ({ uid: `c${s.run.nextUid++}`, defId, upgraded: false }));
  s.run.relics = ['shinojuzu'];
  return s;
}

export function availableNodes(s: GameState): MapNode[] {
  const nodes = s.run.map.nodes;
  if (!s.run.nodeId) return Object.values(nodes).filter((n) => n.floor === 1).sort((a, b) => a.col - b.col);
  return nodes[s.run.nodeId].next.map((id) => nodes[id]);
}

function newCard(s: GameState, defId: string): CardInst {
  return { uid: `c${s.run.nextUid++}`, defId, upgraded: false };
}

// ------------------------------------------------------------
// ノード進入
// ------------------------------------------------------------

export function chooseNode(eng: Eng, nodeId: string): void {
  const s = eng.s;
  const node = s.run.map.nodes[nodeId];
  s.run.nodeId = nodeId;
  s.run.floor = node.floor;
  s.run.visited.push(nodeId);
  eng.out.push({ type: 'enterNode', nodeId, nodeType: node.type, floor: node.floor });
  enterNodeType(eng, node.type === 'boss' ? 'boss' : node.type);
}

function enterNodeType(eng: Eng, type: MapNode['type']): void {
  const s = eng.s;
  const floor = s.run.floor;
  switch (type) {
    case 'battle':
    case 'elite':
    case 'boss': {
      const pool = type === 'boss' ? ENCOUNTERS.boss : type === 'elite' ? ENCOUNTERS.elite : floor <= 4 ? ENCOUNTERS.early : ENCOUNTERS.mid;
      const cands = pool.filter((e) => e.id !== s.run.lastEncounter);
      const enc = stream(s, `enc:${floor}`).pick(cands.length ? cands : pool);
      s.run.lastEncounter = enc.id;
      s.screen = 'combat';
      const kind = type === 'battle' ? 'normal' : type;
      startCombat(eng, kind, enc.id, enc.enemies, floor);
      afterCombatCommand(eng);
      break;
    }
    case 'rest': s.screen = 'rest'; break;
    case 'shop': s.shop = generateShop(s); s.screen = 'shop'; break;
    case 'event': {
      const cands = EVENT_LIST.filter((e) => !s.run.seenEvents.includes(e.id) && (!e.floors || (floor >= e.floors[0] && floor <= e.floors[1])));
      if (!cands.length) { enterNodeType(eng, 'battle'); return; } // 出尽くしたら戦闘（12章 未決事項8 の暫定仕様）
      const ev = stream(s, `event:${floor}`).pick(cands);
      s.run.seenEvents.push(ev.id);
      s.event = { id: ev.id, resultText: null, chosen: null };
      s.screen = 'event';
      break;
    }
  }
}

/** 戦闘コマンドの後に呼ぶ。勝敗が付いていれば画面を進める */
export function afterCombatCommand(eng: Eng): void {
  const s = eng.s;
  const c = s.combat;
  if (!c || !c.result) return;
  const floor = s.run.floor;
  s.run.stats.damageTakenByFloor[floor] = (s.run.stats.damageTakenByFloor[floor] ?? 0) + c.hpLostThisCombat;
  s.run.stats.turnsByCombat.push({ floor, kind: c.kind, turns: c.round });
  if (c.result === 'defeat') {
    s.screen = 'defeat';
    return;
  }
  const kind = c.kind;
  s.combat = undefined;
  if (kind === 'boss') {
    s.run.stats.bossHpAfter = s.run.hp;
    s.run.stats.hpByFloor[floor] = s.run.hp;
    s.screen = 'victory';
    eng.out.push({ type: 'runVictory' });
    return;
  }
  s.reward = generateReward(eng, kind);
  s.screen = 'reward';
}

export function backToMap(s: GameState): void {
  s.run.stats.hpByFloor[s.run.floor] = s.run.hp;
  s.screen = 'map';
  s.reward = undefined;
  s.shop = undefined;
  s.event = undefined;
}

// ------------------------------------------------------------
// 報酬
// ------------------------------------------------------------

function rollRarity(rng: Rng, table: Record<string, number>): Rarity {
  return rng.weighted(Object.entries(table).map(([item, weight]) => ({ item: item as Rarity, weight })));
}

export function rollCardChoices(rng: Rng, table: Record<string, number>, n: number, exclude: string[] = []): string[] {
  const out: string[] = [];
  let guard = 0;
  while (out.length < n && guard++ < 200) {
    const r = rollRarity(rng, table);
    const pool = CARD_LIST.filter((c) => c.rarity === r && !out.includes(c.id) && !exclude.includes(c.id));
    if (pool.length) out.push(rng.pick(pool).id);
  }
  return out;
}

function rollRelic(s: GameState, rng: Rng, rarity?: RelicRarity): string | null {
  const owned = new Set(s.run.relics);
  const order: RelicRarity[] = rarity ? [rarity] : [];
  if (!rarity) {
    const first = rng.weighted(Object.entries(BALANCE.relicRarity).map(([item, weight]) => ({ item: item as RelicRarity, weight })));
    order.push(first, ...(['common', 'uncommon', 'rare'] as RelicRarity[]).filter((r) => r !== first));
  }
  for (const r of order) {
    const pool = RELIC_LIST.filter((x) => x.rarity === r && !owned.has(x.id));
    if (pool.length) return rng.pick(pool).id;
  }
  return null;
}

function cardChoiceCount(s: GameState): number {
  return Math.max(3, ...s.run.relics.map((r) => RELICS[r].modifiers?.cardRewardChoices ?? 0));
}

function generateReward(eng: Eng, kind: 'normal' | 'elite'): GameState['reward'] {
  const s = eng.s;
  const rng = stream(s, `reward:${s.run.floor}`);
  const gold = rng.range(...(kind === 'elite' ? BALANCE.goldElite : BALANCE.goldNormal));
  const cards = rollCardChoices(rng, BALANCE.rewardRarity[kind], cardChoiceCount(s));
  const relic = kind === 'elite' ? rollRelic(s, rng) : null;
  s.run.gold += gold;
  if (relic) grantRelic(eng, relic);
  return { gold, relic, cards, cardTaken: false, kind };
}

export function grantRelic(eng: Eng, id: string): void {
  const s = eng.s;
  if (s.run.relics.includes(id)) return;
  s.run.relics.push(id);
  eng.out.push({ type: 'relic', id });
  const on = RELICS[id].onPickup;
  if (on) { s.run.queue.unshift(...on.map((eff) => ({ eff }))); runRunQueue(eng); }
}

export function takeRewardCard(eng: Eng, index: number): void {
  const s = eng.s;
  const r = s.reward!;
  s.run.deck.push(newCard(s, r.cards[index]));
  r.cardTaken = true;
  eng.out.push({ type: 'cardGained', defId: r.cards[index] });
}

// ------------------------------------------------------------
// 休憩
// ------------------------------------------------------------

export function restHealAmount(s: GameState): number {
  const bonus = s.run.relics.reduce((a, r) => a + (RELICS[r].modifiers?.restHealBonus ?? 0), 0);
  return Math.floor(s.run.maxHp * BALANCE.restHealPct) + bonus;
}

export function restHeal(eng: Eng): void {
  const s = eng.s;
  const before = s.run.hp;
  s.run.hp = Math.min(s.run.maxHp, s.run.hp + restHealAmount(s));
  eng.out.push({ type: 'heal', target: 'P', amount: s.run.hp - before });
  backToMap(s);
}

export function upgradableUids(s: GameState): string[] {
  return s.run.deck.filter((c) => !c.upgraded && canUpgrade(c.defId)).map((c) => c.uid);
}

// ------------------------------------------------------------
// 商店
// ------------------------------------------------------------

function generateShop(s: GameState): GameState['shop'] {
  const rng = stream(s, `shop:${s.run.floor}`);
  const slots: Rarity[] = ['common', 'common', 'uncommon', 'uncommon', 'rare'];
  const used: string[] = [];
  const cards = slots.map((r) => {
    const pool = CARD_LIST.filter((c) => c.rarity === r && !used.includes(c.id));
    const def = rng.pick(pool);
    used.push(def.id);
    const [lo, hi] = BALANCE.cardPrice[r];
    return { defId: def.id, price: rng.range(lo, hi), sold: false };
  });
  const relics: NonNullable<GameState['shop']>['relics'] = [];
  for (let i = 0; i < 2; i++) {
    const id = rollRelic({ ...s, run: { ...s.run, relics: [...s.run.relics, ...relics.map((x) => x.id)] } }, rng);
    if (!id) break;
    const base = BALANCE.relicPrice[RELICS[id].rarity];
    const price = Math.round(base * (0.9 + rng.next() * 0.2));
    relics.push({ id, price, sold: false });
  }
  return { cards, relics, removeUsed: false };
}

export function removePrice(s: GameState): number {
  return BALANCE.removeBase + BALANCE.removeStep * s.run.removeCount;
}

// ------------------------------------------------------------
// 出来事と戦闘外の効果
// ------------------------------------------------------------

export function runCondOk(s: GameState, c?: RunCond): boolean {
  if (!c) return true;
  if ('goldAtLeast' in c) return s.run.gold >= c.goldAtLeast;
  if ('hpAbove' in c) return s.run.hp > c.hpAbove;
  return true;
}

export function eventChoose(eng: Eng, index: number): void {
  const s = eng.s;
  const ev = EVENTS[s.event!.id];
  const choice = ev.choices[index];
  const outcome = stream(s, `event:${s.run.floor}`).weighted(choice.outcomes.map((o) => ({ item: o, weight: o.weight })));
  s.event!.chosen = index;
  s.event!.resultText = outcome.text;
  eng.out.push({ type: 'eventOutcome', text: outcome.text });
  s.run.queue.push(...outcome.effects.map((eff) => ({ eff })));
  runRunQueue(eng);
}

export function deckPickCandidates(s: GameState, action: 'remove' | 'upgrade' | 'transform'): string[] {
  if (action === 'upgrade') return upgradableUids(s);
  if (action === 'transform') return s.run.deck.filter((c) => CARDS[c.defId].type !== 'curse').map((c) => c.uid);
  return s.run.deck.map((c) => c.uid);
}

const ACTION_TITLE = { remove: '除去する札', upgrade: '強化する札', transform: '取り替える札' };

export function runRunQueue(eng: Eng): void {
  const s = eng.s;
  while (s.run.queue.length && !s.pending) {
    const { eff } = s.run.queue.shift()!;
    execRunEffect(eng, eff);
    if (s.run.hp <= 0) {
      s.run.hp = 0;
      s.run.queue = [];
      s.screen = 'defeat';
      eng.out.push({ type: 'defeat' });
      return;
    }
  }
}

function execRunEffect(eng: Eng, eff: Effect): void {
  const s = eng.s;
  const rng = () => stream(s, `event:${s.run.floor}`);
  switch (eff.op) {
    case 'loseHp': { const n = eff.amount as number; s.run.hp -= n; s.run.stats.damageTakenByFloor[s.run.floor] = (s.run.stats.damageTakenByFloor[s.run.floor] ?? 0) + n; eng.out.push({ type: 'hpLost', target: 'P', amount: n }); break; }
    case 'heal': { const before = s.run.hp; s.run.hp = Math.min(s.run.maxHp, s.run.hp + (eff.amount as number)); eng.out.push({ type: 'heal', target: 'P', amount: s.run.hp - before }); break; }
    case 'gainGold': s.run.gold = Math.max(0, s.run.gold + (eff.amount as number)); eng.out.push({ type: 'gold', amount: eff.amount }); break;
    // 最大 HP の増加は、同じだけ現在の HP も増やす
    case 'gainMaxHp': s.run.maxHp += eff.amount as number; s.run.hp += eff.amount as number; eng.out.push({ type: 'maxHp', amount: eff.amount }); break;
    case 'addCardToDeck': s.run.deck.push(newCard(s, eff.card)); eng.out.push({ type: 'cardGained', defId: eff.card }); break;
    case 'chooseDeckCards': {
      const uids = deckPickCandidates(s, eff.action);
      const count = Math.min(eff.count, uids.length);
      if (count > 0) s.pending = { kind: 'deckPick', action: eff.action, uids, count, title: `${ACTION_TITLE[eff.action]}を${count}枚選ぶ`, source: 'event' };
      break;
    }
    case 'gainRelic': { const id = rollRelic(s, rng(), eff.rarity); if (id) grantRelic(eng, id); break; }
    case 'offerCards': {
      const cards = rollCardChoices(rng(), { [eff.rarity]: 1 }, eff.count);
      if (cards.length) s.pending = { kind: 'offer', cards, title: '札を1枚選ぶ' };
      break;
    }
    default: throw new Error(`戦闘外で使えない op: ${eff.op}`);
  }
}

/** deckPick（除去・強化・変化）の確定 */
export function applyDeckPick(eng: Eng, uids: string[]): void {
  const s = eng.s;
  const p = s.pending;
  if (!p || p.kind !== 'deckPick') return;
  s.pending = undefined;
  if (p.source === 'shop' && uids.length) {
    s.run.gold -= removePrice(s);
    s.run.removeCount++;
    s.shop!.removeUsed = true;
  }
  for (const uid of uids) {
    const i = s.run.deck.findIndex((c) => c.uid === uid);
    if (i < 0) continue;
    const card = s.run.deck[i];
    if (p.action === 'remove') { s.run.deck.splice(i, 1); eng.out.push({ type: 'cardRemoved', defId: card.defId }); }
    else if (p.action === 'upgrade') { card.upgraded = true; eng.out.push({ type: 'cardUpgraded', defId: card.defId }); }
    else {
      const r = CARDS[card.defId].rarity;
      const pool = CARD_LIST.filter((c) => c.rarity === r && c.id !== card.defId);
      const to = stream(s, `event:${s.run.floor}`).pick(pool).id;
      s.run.deck[i] = { uid: card.uid, defId: to, upgraded: false };
      eng.out.push({ type: 'cardTransformed', from: card.defId, to });
    }
  }
  if (p.source === 'rest' && uids.length) backToMap(s);
  runRunQueue(eng);
}

export { BOSS_ID, makeEng };
