// 8.1 演出: コアが返したイベント列から、数値のポップと振動を作る。状態には触らない。
import type { GameEvent } from '../../core/model/types';

export interface Fx { id: number; unit: string; text: string; kind: 'dmg' | 'block' | 'heal' | 'status'; delay: number }

let seq = 0;
let fxs: Fx[] = [];
let shake: Record<string, number> = {};
const subs = new Set<() => void>();

export function subscribeFx(f: () => void): () => void { subs.add(f); return () => void subs.delete(f); }
export function currentFx(): Fx[] { return fxs; }
export function shakeKey(unit: string): number { return shake[unit] ?? 0; }

const LIFE = 1100;
const STEP = 90;

export function pushEvents(events: GameEvent[]): void {
  let delay = 0;
  const add: Fx[] = [];
  for (const e of events) {
    const unit = String(e.target ?? 'P');
    if (e.type === 'damage') {
      const hp = Number(e.loss ?? 0);
      const blocked = Number(e.blocked ?? 0);
      if (hp > 0) { add.push({ id: ++seq, unit, text: `-${hp}`, kind: 'dmg', delay }); shake = { ...shake, [unit]: (shake[unit] ?? 0) + 1 }; }
      else if (blocked > 0) add.push({ id: ++seq, unit, text: '防', kind: 'block', delay });
      delay += STEP;
    } else if (e.type === 'heal' && Number(e.amount) > 0) {
      add.push({ id: ++seq, unit, text: `+${e.amount}`, kind: 'heal', delay }); delay += STEP;
    }
  }
  if (!add.length) return;
  fxs = [...fxs, ...add];
  subs.forEach((f) => f());
  const ids = new Set(add.map((x) => x.id));
  setTimeout(() => { fxs = fxs.filter((x) => !ids.has(x.id)); subs.forEach((f) => f()); }, LIFE + delay);
}
