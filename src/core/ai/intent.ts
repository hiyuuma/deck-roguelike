// 5.4 予告の表示: 種類は MoveDef の効果から自動で導く。数値は DM1〜DM5 を副作用なしで呼ぶ。
import { ENEMIES } from '../data/enemies';
import { STATUSES } from '../data/statuses';
import type { Effect, EnemyState, GameState, IntentKind, MoveDef } from '../model/types';
import { computeDamage } from '../combat/damage';
import { evalValue } from '../effects/eval';
import { PLAYER } from '../combat/units';

const ORDER: IntentKind[] = ['attack', 'defend', 'buff', 'debuff', 'summon', 'special', 'unknown'];

function walk(effs: Effect[], out: Set<IntentKind>): void {
  for (const e of effs) {
    switch (e.op) {
      case 'damage': out.add('attack'); break;
      case 'block': out.add('defend'); break;
      case 'applyStatus': {
        const toPlayer = e.target === 'player' || e.target === undefined;
        out.add(STATUSES[e.status].kind === 'debuff' && toPlayer ? 'debuff' : 'buff');
        break;
      }
      case 'addCard': out.add('debuff'); break;
      case 'summon': out.add('summon'); break;
      case 'removeDebuffs': out.add('buff'); break;
      case 'setPhase': out.add('special'); break;
      case 'if': walk(e.then, out); if (e.else) walk(e.else, out); break;
      case 'repeat': walk(e.effects, out); break;
      default: break;
    }
  }
}

export function intentKindsOfMove(m: MoveDef): IntentKind[] {
  if (m.intentOverride) return [m.intentOverride];
  const set = new Set<IntentKind>();
  walk(m.effects, set);
  const kinds = ORDER.filter((k) => set.has(k));
  // 段階移行の「特殊」は強化と併せて出すと読みにくいので、特殊を優先表示する
  if (kinds.includes('special')) return ['special'];
  return kinds.length ? kinds : ['unknown'];
}

export function intentKindsOf(enemy: EnemyState): IntentKind[] {
  if (!enemy.intent) return [];
  return intentKindsOfMove(ENEMIES[enemy.defId].moves[enemy.intent]);
}

export interface IntentView { kinds: IntentKind[]; moveName: string; damage?: number; times?: number }

/** 予告の表示値。実際の行動と同じ関数で計算する（2.7 節） */
export function intentView(s: GameState, enemy: EnemyState): IntentView | null {
  if (!enemy.intent || !enemy.alive) return null;
  const move = ENEMIES[enemy.defId].moves[enemy.intent];
  const view: IntentView = { kinds: intentKindsOfMove(move), moveName: move.name };
  const dmg = move.effects.find((e) => e.op === 'damage') as Extract<Effect, { op: 'damage' }> | undefined;
  if (dmg) {
    const ctx = { owner: enemy.uid };
    const base = evalValue(s, dmg.amount, ctx);
    view.damage = computeDamage(s, enemy.uid, PLAYER, base, dmg.kind ?? 'attack');
    view.times = dmg.times !== undefined ? evalValue(s, dmg.times, ctx) : 1;
  }
  return view;
}
