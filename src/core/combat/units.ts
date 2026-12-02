import type { CombatState, EnemyState, GameState, StatusId, StatusInst, UnitId } from '../model/types';

export const PLAYER: UnitId = 'P';

export function enemyById(c: CombatState, id: UnitId): EnemyState | undefined {
  return c.enemies.find((e) => e.uid === id);
}

export function aliveEnemies(c: CombatState): EnemyState[] {
  return c.enemies.filter((e) => e.alive);
}

export function statusesOf(s: GameState, id: UnitId): StatusInst[] {
  const c = s.combat!;
  if (id === PLAYER) return c.player.statuses;
  return enemyById(c, id)?.statuses ?? [];
}

export function statusValue(s: GameState, id: UnitId, st: StatusId): number {
  return statusesOf(s, id).find((x) => x.id === st)?.value ?? 0;
}

export function isAlive(s: GameState, id: UnitId): boolean {
  if (id === PLAYER) return s.run.hp > 0;
  return !!enemyById(s.combat!, id)?.alive;
}

export function hpOf(s: GameState, id: UnitId): { hp: number; maxHp: number } {
  if (id === PLAYER) return { hp: s.run.hp, maxHp: s.run.maxHp };
  const e = enemyById(s.combat!, id)!;
  return { hp: e.hp, maxHp: e.maxHp };
}

export function blockOf(s: GameState, id: UnitId): number {
  if (id === PLAYER) return s.combat!.player.block;
  return enemyById(s.combat!, id)?.block ?? 0;
}

export function setBlock(s: GameState, id: UnitId, v: number): void {
  if (id === PLAYER) s.combat!.player.block = v;
  else { const e = enemyById(s.combat!, id); if (e) e.block = v; }
}
