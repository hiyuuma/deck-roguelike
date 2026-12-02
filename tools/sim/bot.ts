// 9.7 自動プレイ用のボット。コアだけを使い、1ランを最後まで遊ぶ。
// 戦闘は貪欲法: 致死ダメージを防げるなら結界を優先し、それ以外は1霊力あたりの価値が最大の札から使う。
import { CARDS, cardView } from '../../src/core/data/cards';
import { EVENTS } from '../../src/core/data/events';
import { RELICS } from '../../src/core/data/relics';
import { computeBlock, computeDamage } from '../../src/core/combat/damage';
import { effectiveCost, canPlay } from '../../src/core/combat/engine';
import { evalCond, evalValue } from '../../src/core/effects/eval';
import { intentView } from '../../src/core/ai/intent';
import { availableNodes, removePrice, runCondOk } from '../../src/core/run/run';
import type { Command, Effect, EffectCtx, EnemyState, GameState, CardInst } from '../../src/core/model/types';
import { GENERATES } from '../../src/core/model/types';
import { makeRng, initStream, sfc32Next, type Rng } from '../../src/core/rng';

/** 報酬・商店での札の評価（大きいほど欲しい）。手で決めた目安 */
const CARD_SCORE: Record<string, number> = {
  hyakkigiri: 9, sennenjunoshiki: 8, rekkanoshiki: 8, tetsunoshiki: 7, kenbu: 7, fudoukekkai: 5, endan: 7, eijinfu: 7,
  kitsunebi: 6, kamakaze: 6, sojinfu: 6, ishikabe: 6, iwaotoshi: 6, kenrou: 6, dokuzuta: 5, gokanoshiki: 5,
  yamanoshiki: 5, mizukagami: 5, sajin: 5, suiryuuchi: 5, nehari: 5, kasha: 5, mebuki: 4, kirigakure: 5,
  migawari: 5, mikiri: 5, nagefu: 4, kogashi: 3, inwomusubu: 3, amagoi: 3, kodamanoshiki: 3, fushoku: 3,
  shionomichihiki: 2, kiyomemizu: 2, gogyoujunkan: 3, sakamakuuzu: 4,
};

export function botRng(seed: string): Rng {
  const s = initStream(seed, 'bot');
  return makeRng(() => sfc32Next(s));
}

function incomingDamage(s: GameState): number {
  let total = 0;
  for (const e of s.combat!.enemies) {
    const v = intentView(s, e);
    if (v?.damage !== undefined) total += v.damage * (v.times ?? 1);
  }
  // 祟は結界を無視するが、次のターン開始時なのでここでは数えない
  return total;
}

function enemyIncoming(s: GameState, e: EnemyState): number {
  const v = intentView(s, e);
  return v?.damage !== undefined ? v.damage * (v.times ?? 1) : 0;
}

interface Estimate { dmg: number; kills: number; killValue: number; block: number; draw: number; energy: number; debuff: number; power: number }

function predictChain(s: GameState, card: CardInst): { chained: boolean; count: number } {
  const c = s.combat!;
  const v = cardView(card.defId, card.upgraded);
  if (v.keywords.includes('neutral') || v.element === null) return { chained: false, count: c.chain.count };
  if (c.chain.wildcard) return { chained: true, count: Math.max(c.chain.count, 1) + 1 };
  if (c.chain.last && GENERATES[c.chain.last] === v.element) return { chained: true, count: c.chain.count + 1 };
  return { chained: false, count: 1 };
}

function estimate(s: GameState, card: CardInst, target: string | undefined): Estimate {
  const c = s.combat!;
  const v = cardView(card.defId, card.upgraded);
  const { chained, count } = predictChain(s, card);
  const cost = effectiveCost(card);
  const ctx: EffectCtx = { owner: 'P', target, cardUid: card.uid, chained, chainCount: count, x: cost === 'X' ? c.player.energy : undefined, params: v.params };
  const est: Estimate = { dmg: 0, kills: 0, killValue: 0, block: 0, draw: 0, energy: 0, debuff: 0, power: 0 };
  const hpLeft = new Map(c.enemies.filter((e) => e.alive).map((e) => [e.uid, e.hp + e.block]));
  const hitUnit = (uid: string, amount: number) => {
    const left = hpLeft.get(uid);
    if (left === undefined || left <= 0) return;
    const dealt = Math.min(left, amount);
    est.dmg += dealt;
    hpLeft.set(uid, left - dealt);
    if (left - dealt <= 0) {
      est.kills++;
      est.killValue += enemyIncoming(s, c.enemies.find((e) => e.uid === uid)!);
    }
  };
  const walk = (effs: Effect[]) => {
    for (const e of effs) {
      switch (e.op) {
        case 'damage': {
          const base = evalValue(s, e.amount, ctx);
          const times = e.times !== undefined ? evalValue(s, e.times, ctx) : 1;
          const sel = e.target ?? (v.target === 'allEnemies' ? 'allEnemies' : v.target === 'randomEnemy' ? 'randomEnemy' : 'target');
          for (let i = 0; i < times; i++) {
            if (sel === 'allEnemies') for (const en of c.enemies.filter((x) => x.alive)) hitUnit(en.uid, computeDamage(s, 'P', en.uid, base, 'attack'));
            else if (sel === 'randomEnemy') {
              const alive = c.enemies.filter((x) => x.alive && (hpLeft.get(x.uid) ?? 0) > 0);
              if (alive.length) hitUnit(alive[i % alive.length].uid, computeDamage(s, 'P', alive[i % alive.length].uid, base, 'attack'));
            } else if (target) hitUnit(target, computeDamage(s, 'P', target, base, 'attack'));
          }
          break;
        }
        case 'block': est.block += computeBlock(s, 'P', evalValue(s, e.amount, ctx), e.raw); break;
        case 'draw': est.draw += evalValue(s, e.count, ctx); break;
        case 'gainEnergy': est.energy += evalValue(s, e.amount, ctx); break;
        case 'applyStatus': {
          const amt = evalValue(s, e.amount, ctx);
          const n = e.target === 'allEnemies' || v.target === 'allEnemies' ? c.enemies.filter((x) => x.alive).length : 1;
          if (e.status === 'vuln') est.debuff += 2.5 * amt * n;
          else if (e.status === 'weak') est.debuff += 2 * amt * n;
          else if (e.status === 'poison') est.debuff += 1.6 * amt * n;
          else if (e.status === 'dex' || e.status === 'strength') est.power += 4 * amt;
          else if (e.status === 'nextDraw') est.draw += 0.6 * amt;
          break;
        }
        case 'applyPower': est.power += 10; break;
        case 'setChainWildcard': est.power += 1; break;
        case 'moveCards': est.draw += e.from === 'draw' ? 3 : e.from === 'discard' ? 2 : 0; break;
        case 'if': walk(evalCond(s, e.cond, ctx) ? e.then : e.else ?? []); break;
        case 'repeat': for (let i = 0; i < evalValue(s, e.times, ctx); i++) walk(e.effects); break;
        default: break;
      }
    }
  };
  walk(v.effects);
  return est;
}

function chooseCombatCommand(s: GameState): Command {
  const c = s.combat!;
  const incoming = incomingDamage(s);
  const need = Math.max(0, incoming - c.player.block);
  const lethal = need >= s.run.hp;
  const alive = c.enemies.filter((e) => e.alive);
  const round = c.round;
  let best: { cmd: Command; score: number } | null = null;
  for (const card of c.hand) {
    const cost = effectiveCost(card);
    if (cost === null) continue;
    if (cost !== 'X' && cost > c.player.energy) continue;
    if (cost === 'X' && c.player.energy === 0) continue;
    const v = cardView(card.defId, card.upgraded);
    const targets = v.target === 'enemy' ? alive.map((e) => e.uid) : [undefined];
    for (const t of targets) {
      if (canPlay(s, card.uid, t)) continue;
      const est = estimate(s, card, t);
      const blockValue = Math.min(est.block, need) * (lethal ? 2.5 : 1.1) + Math.max(0, est.block - need) * 0.05;
      const powerValue = est.power * (round <= 2 ? 1.5 : round <= 4 ? 0.8 : 0.3) * (c.kind === 'normal' ? 0.6 : 1.2);
      const value = est.dmg + est.killValue * 1.2 + blockValue + est.draw * 2.2 + est.energy * 3.5 + est.debuff + powerValue;
      const eff = cost === 'X' ? c.player.energy : cost;
      const score = value / Math.max(eff, 0.6);
      if (value <= 0.5) continue;
      if (!best || score > best.score) best = { cmd: { type: 'PlayCard', uid: card.uid, target: t }, score };
    }
  }
  return best ? best.cmd : { type: 'EndTurn' };
}

function deckCardValue(card: CardInst): number {
  const d = CARDS[card.defId];
  if (d.type === 'curse') return -10;
  if (card.defId === 'uchifu') return 0.5;
  if (card.defId === 'mamorifu') return 1;
  if (card.defId === 'hidane' || card.defId === 'wakaba') return 2;
  return (CARD_SCORE[card.defId] ?? 3) + (card.upgraded ? 1 : 0);
}

function choosePending(s: GameState): Command {
  const p = s.pending!;
  if (p.kind === 'combatPick') {
    const cards = p.uids.map((u) => s.combat![p.from].find((x) => x.uid === u)!);
    cards.sort((a, b) => (Number(cardView(b.defId, b.upgraded).cost) || 0) - (Number(cardView(a.defId, a.upgraded).cost) || 0));
    return { type: 'ResolvePending', uids: cards.slice(0, p.count).map((x) => x.uid) };
  }
  if (p.kind === 'offer') {
    const best = [...p.cards].sort((a, b) => (CARD_SCORE[b] ?? 0) - (CARD_SCORE[a] ?? 0))[0];
    return { type: 'ResolvePending', uids: [best] };
  }
  const cards = p.uids.map((u) => s.run.deck.find((x) => x.uid === u)!);
  if (p.action === 'upgrade') cards.sort((a, b) => deckCardValue(b) - deckCardValue(a));
  else cards.sort((a, b) => deckCardValue(a) - deckCardValue(b));
  return { type: 'ResolvePending', uids: cards.slice(0, p.count).map((x) => x.uid) };
}

function chooseNodeCmd(s: GameState, rng: Rng): Command {
  const nodes = availableNodes(s);
  const hpPct = s.run.hp / s.run.maxHp;
  const score = (t: string) => {
    switch (t) {
      case 'rest': return hpPct < 0.55 ? 8 : 3;
      case 'elite': return hpPct > 0.75 ? 5 : hpPct > 0.55 ? 1 : -6;
      case 'shop': return s.run.gold >= 140 ? 5 : 0;
      case 'event': return 3;
      case 'battle': return hpPct > 0.4 ? 4 : 1;
      default: return 0;
    }
  };
  let best = nodes[0];
  let bestScore = -Infinity;
  for (const n of nodes) {
    const sc = score(n.type) + rng.next();
    if (sc > bestScore) { best = n; bestScore = sc; }
  }
  return { type: 'ChooseNode', nodeId: best.id };
}

function chooseEvent(s: GameState): Command {
  const ev = s.event!;
  if (ev.chosen !== null) return { type: 'LeaveEvent' };
  const def = EVENTS[ev.id];
  const hp = s.run.hp;
  const pickIdx = (() => {
    switch (ev.id) {
      case 'mayoigo': return hp > 30 ? 0 : 2;
      case 'saisenbako': return s.run.gold >= 50 ? 0 : 2;
      case 'furuido': return hp > 35 ? 0 : 1;
      case 'tanukichaya': return hp < s.run.maxHp - 12 ? 0 : 1;
      case 'tsukumogami': return s.run.gold >= 60 ? 0 : hp > 30 ? 1 : 2;
      default: return def.choices.length - 1;
    }
  })();
  const idx = runCondOk(s, def.choices[pickIdx].condition) ? pickIdx : def.choices.length - 1;
  return { type: 'EventChoose', index: idx };
}

function chooseShop(s: GameState): Command {
  const shop = s.shop!;
  const gold = s.run.gold;
  const hasCurse = s.run.deck.some((c) => CARDS[c.defId].type === 'curse');
  if (!shop.removeUsed && gold >= removePrice(s) && (hasCurse || s.run.deck.filter((c) => c.defId === 'uchifu').length >= 3)) return { type: 'ShopRemove' };
  const ri = shop.relics.findIndex((r) => !r.sold && r.price <= gold && RELICS[r.id].rarity !== 'shop');
  if (ri >= 0) return { type: 'ShopBuyRelic', index: ri };
  let bi = -1, bs = 4.5;
  shop.cards.forEach((c, i) => { if (!c.sold && c.price <= gold && (CARD_SCORE[c.defId] ?? 0) > bs) { bs = CARD_SCORE[c.defId]; bi = i; } });
  if (bi >= 0) return { type: 'ShopBuyCard', index: bi };
  return { type: 'LeaveShop' };
}

export function chooseCommand(s: GameState, rng: Rng): Command {
  if (s.pending) return choosePending(s);
  switch (s.screen) {
    case 'map': return chooseNodeCmd(s, rng);
    case 'combat': return chooseCombatCommand(s);
    case 'reward': {
      const r = s.reward!;
      if (!r.cardTaken && r.cards.length) {
        const deckSize = s.run.deck.length;
        let bi = -1, bs = deckSize > 22 ? 6.5 : deckSize > 16 ? 5 : 3.5;
        r.cards.forEach((id, i) => { if ((CARD_SCORE[id] ?? 0) > bs) { bs = CARD_SCORE[id]; bi = i; } });
        return bi >= 0 ? { type: 'TakeRewardCard', index: bi } : { type: 'SkipRewardCard' };
      }
      return { type: 'LeaveReward' };
    }
    case 'rest': return s.run.hp / s.run.maxHp < 0.6 || s.run.map.nodes[s.run.nodeId!].floor === 14 ? { type: 'RestHeal' } : { type: 'RestUpgrade' };
    case 'shop': return chooseShop(s);
    case 'event': return chooseEvent(s);
    default: throw new Error(`ボットが扱えない画面 ${s.screen}`);
  }
}
