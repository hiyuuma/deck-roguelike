// 8.6 セーブ方針。保存形式は { schemaVersion, savedAt, state }。読み込み時に移行関数を順に適用する。
import type { GameState } from '../model/types';
import { SCHEMA_VERSION } from '../run/run';
import { CARDS } from '../data/cards';
import { RELICS } from '../data/relics';

export const KEY_RUN = 'fusatsu:run';
export const KEY_PREV = 'fusatsu:run:prev';
export const KEY_META = 'fusatsu:meta';

export interface KV { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }

export interface SaveFile { schemaVersion: number; savedAt: number; state: GameState }

/** v(n) → v(n+1) の移行関数。Phase 2 は v1 のみ */
export const MIGRATIONS: Record<number, (state: any) => any> = {};

export function serialize(state: GameState, now: number): string {
  const f: SaveFile = { schemaVersion: state.schemaVersion, savedAt: now, state };
  return JSON.stringify(f);
}

export function validateState(s: any): s is GameState {
  if (!s || typeof s !== 'object') return false;
  if (typeof s.seed !== 'string' || typeof s.screen !== 'string' || !s.run || !s.rng) return false;
  if (!Array.isArray(s.run.deck) || s.run.deck.some((c: any) => !CARDS[c.defId])) return false;
  if (!Array.isArray(s.run.relics) || s.run.relics.some((r: string) => !RELICS[r])) return false;
  if (!s.run.map || !s.run.map.nodes || !s.run.map.nodes.boss) return false;
  if (s.screen === 'combat' && !s.combat) return false;
  return true;
}

export function deserialize(text: string): GameState {
  const f = JSON.parse(text) as SaveFile;
  let v = f.schemaVersion;
  let state: any = f.state;
  while (v < SCHEMA_VERSION) {
    const m = MIGRATIONS[v];
    if (!m) throw new Error(`v${v} からの移行関数がない`);
    state = m(state);
    v++;
    state.schemaVersion = v;
  }
  if (v > SCHEMA_VERSION) throw new Error('新しい版のセーブは読めない');
  if (!validateState(state)) throw new Error('セーブの検証に失敗した');
  return state;
}

export function saveRun(kv: KV, state: GameState, now: number): void {
  const cur = kv.getItem(KEY_RUN);
  if (cur) kv.setItem(KEY_PREV, cur);
  kv.setItem(KEY_RUN, serialize(state, now));
}

export type LoadResult = { ok: true; state: GameState; from: 'run' | 'prev' } | { ok: false; reason: 'none' | 'broken' };

export function loadRun(kv: KV): LoadResult {
  const cur = kv.getItem(KEY_RUN);
  const prev = kv.getItem(KEY_PREV);
  if (!cur && !prev) return { ok: false, reason: 'none' };
  if (cur) { try { return { ok: true, state: deserialize(cur), from: 'run' }; } catch { /* :prev を試す */ } }
  if (prev) { try { return { ok: true, state: deserialize(prev), from: 'prev' }; } catch { /* 読めない */ } }
  return { ok: false, reason: 'broken' };
}

export function clearRun(kv: KV): void {
  kv.removeItem(KEY_RUN);
  kv.removeItem(KEY_PREV);
}

export interface Meta { wins: number; runs: number }
export function loadMeta(kv: KV): Meta {
  try { return { wins: 0, runs: 0, ...JSON.parse(kv.getItem(KEY_META) ?? '{}') }; } catch { return { wins: 0, runs: 0 }; }
}
export function saveMeta(kv: KV, m: Meta): void { kv.setItem(KEY_META, JSON.stringify(m)); }
