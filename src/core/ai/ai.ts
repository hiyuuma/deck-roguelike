// 5.2 / 5.3 AiSpec の評価と予告の決定。敵AI用の乱数ストリーム（ai:階）だけを使う。
import { ENEMIES } from '../data/enemies';
import type { AiCond, AiSpec, CombatState, EnemyState, GameState } from '../model/types';
import { stream } from '../rng';

function evalAiCond(c: CombatState, e: EnemyState, cond: AiCond): boolean {
  if ('turn' in cond) return c.round + 1 === cond.turn;
  if ('selfHpBelowPct' in cond) return e.hp * 100 < cond.selfHpBelowPct * e.maxHp;
  if ('selfHpAtMostPct' in cond) return e.hp * 100 <= cond.selfHpAtMostPct * e.maxHp;
  if ('allyCount' in cond) {
    const n = c.enemies.filter((x) => x.alive && x.uid !== e.uid && (!cond.allyCount.id || x.defId === cond.allyCount.id)).length;
    if (cond.allyCount.lt !== undefined && !(n < cond.allyCount.lt)) return false;
    if (cond.allyCount.gte !== undefined && !(n >= cond.allyCount.gte)) return false;
    return true;
  }
  if ('lastMoveIs' in cond) return e.ai.history[e.ai.history.length - 1] === cond.lastMoveIs;
  if ('usedCount' in cond) return (e.ai.used[cond.usedCount.move] ?? 0) < cond.usedCount.lt;
  if ('phase' in cond) return e.ai.phase === cond.phase;
  if ('and' in cond) return cond.and.every((x) => evalAiCond(c, e, x));
  if ('or' in cond) return cond.or.some((x) => evalAiCond(c, e, x));
  if ('not' in cond) return !evalAiCond(c, e, cond.not);
  throw new Error('不明な AiCond');
}

function trailingRepeats(history: string[], move: string): number {
  let n = 0;
  for (let i = history.length - 1; i >= 0 && history[i] === move; i--) n++;
  return n;
}

function evalSpec(s: GameState, e: EnemyState, spec: AiSpec, path: string): string {
  const c = s.combat!;
  switch (spec.kind) {
    case 'sequence': {
      const idx = e.ai.seq[path] ?? 0;
      const move = spec.order[idx];
      const nxt = idx + 1;
      e.ai.seq[path] = nxt >= spec.order.length ? (spec.loopFrom ?? 0) : nxt;
      return move;
    }
    case 'weighted': {
      let cands = spec.table.filter(({ move }) => {
        const rep = trailingRepeats(e.ai.history, move);
        if (spec.maxRepeat !== undefined && rep >= spec.maxRepeat) return false;
        const per = spec.maxRepeatMove?.[move];
        if (per !== undefined && rep >= per) return false;
        if ((e.ai.cooldown[move] ?? 0) > 0) return false;
        return true;
      });
      if (cands.length === 0) cands = spec.table; // データ検証で起きないことを確かめている
      const move = stream(s, `ai:${c.floor}`).weighted(cands.map((t) => ({ item: t.move, weight: t.weight })));
      for (const k of Object.keys(e.ai.cooldown)) if (e.ai.cooldown[k] > 0) e.ai.cooldown[k]--;
      if (spec.cooldown?.[move]) e.ai.cooldown[move] = spec.cooldown[move];
      return move;
    }
    case 'rules': {
      for (let i = 0; i < spec.rules.length; i++) {
        const r = spec.rules[i];
        if (evalAiCond(c, e, r.when)) return typeof r.use === 'string' ? r.use : evalSpec(s, e, r.use, `${path}.${i}`);
      }
      return evalSpec(s, e, spec.fallback, `${path}.f`);
    }
  }
}

/** 予告を決めて敵の状態に保存する（CS4 / RE2 / 召喚直後） */
export function decideIntent(s: GameState, e: EnemyState): string {
  const def = ENEMIES[e.defId];
  const move = evalSpec(s, e, def.ai, 'r');
  e.intent = move;
  e.ai.history.push(move);
  e.ai.used[move] = (e.ai.used[move] ?? 0) + 1;
  return move;
}
