// 3.4 Value と Cond の評価。副作用なし（乱数も引かない）。
import type { Cond, EffectCtx, GameState, TargetSel, UnitId, Value, CardFilter, CardInst } from '../model/types';
import { CARDS } from '../data/cards';
import { enemyById, hpOf, PLAYER, statusValue } from '../combat/units';
import { intentKindsOf } from '../ai/intent';

export function matchesFilter(card: CardInst, f?: CardFilter): boolean {
  if (!f) return true;
  const d = CARDS[card.defId];
  if (f.type && d.type !== f.type) return false;
  if (f.element && d.element !== f.element) return false;
  if (f.notId && d.id === f.notId) return false;
  return true;
}

/** 単一ユニットを指す対象だけ解決する（Value の status 参照用） */
export function singleUnit(sel: TargetSel, ctx: EffectCtx): UnitId | undefined {
  switch (sel) {
    case 'target': return ctx.target;
    case 'self': return ctx.owner;
    case 'player': return PLAYER;
    case 'eventTarget': return ctx.event?.target;
    case 'eventSource': return ctx.event?.source;
    default: return undefined;
  }
}

export function evalValue(s: GameState, v: Value, ctx: EffectCtx): number {
  if (typeof v === 'number') return v;
  if ('param' in v) {
    const p = ctx.params?.[v.param];
    if (p === undefined) throw new Error(`param ${v.param} が未定義`);
    return p;
  }
  if ('ref' in v) {
    const c = s.combat;
    switch (v.ref) {
      case 'x': return ctx.x ?? 0;
      case 'chainCount': return ctx.chainCount ?? 0;
      case 'handSize': return c?.hand.length ?? 0;
      case 'cardsPlayedThisTurn': return c?.cardsPlayedThisTurn ?? 0;
      case 'lastCount': return c ? (c.counters['lastCount'] ?? 0) : 0;
      case 'powerAmount': return ctx.powerAmount ?? 0;
      case 'lastPlayerAttack': return c?.lastPlayerAttack ?? 0;
      case 'eventAmount': return ctx.event?.amount ?? 0;
    }
  }
  if ('status' in v) {
    const u = singleUnit(v.of, ctx);
    return u && s.combat ? statusValue(s, u, v.status) : 0;
  }
  if ('count' in v) {
    const c = s.combat;
    if (!c) return 0;
    const zone = c[v.count];
    return zone.filter((x) => matchesFilter(x, v.filter)).length;
  }
  if ('add' in v) return v.add.reduce<number>((a, b) => a + evalValue(s, b, ctx), 0);
  if ('mul' in v) return v.mul.reduce<number>((a, b) => a * evalValue(s, b, ctx), 1);
  if ('max' in v) return Math.max(...v.max.map((x) => evalValue(s, x, ctx)));
  if ('if' in v) return evalCond(s, v.if, ctx) ? evalValue(s, v.then, ctx) : evalValue(s, v.else, ctx);
  throw new Error('不明な Value');
}

export function evalCond(s: GameState, c: Cond, ctx: EffectCtx): boolean {
  if ('chained' in c) return !!ctx.chained;
  if ('targetHas' in c) return ctx.target ? statusValue(s, ctx.target, c.targetHas) > 0 : false;
  if ('selfHpBelowPct' in c) { const h = hpOf(s, ctx.owner); return h.hp * 100 < c.selfHpBelowPct * h.maxHp; }
  if ('intentIs' in c) {
    const e = ctx.target ? enemyById(s.combat!, ctx.target) : undefined;
    return !!e && intentKindsOf(e).includes(c.intentIs);
  }
  if ('round' in c) return s.combat?.round === c.round;
  if ('chainCount' in c) return ctx.event?.count === c.chainCount;
  if ('eventStatus' in c) return ctx.event?.status === c.eventStatus;
  if ('eventTargetIsEnemy' in c) return !!ctx.event?.target && ctx.event.target !== PLAYER;
  if ('eventTargetIsOwner' in c) return ctx.event?.target === ctx.owner;
  if ('eventSourceIsPlayer' in c) return ctx.event?.source === PLAYER;
  if ('eventCardIsSelf' in c) return !!ctx.cardUid && ctx.event?.cardUid === ctx.cardUid;
  if ('eventCardType' in c) return ctx.event?.cardType === c.eventCardType;
  if ('and' in c) return c.and.every((x) => evalCond(s, x, ctx));
  if ('or' in c) return c.or.some((x) => evalCond(s, x, ctx));
  if ('not' in c) return !evalCond(s, c.not, ctx);
  throw new Error('不明な Cond');
}
