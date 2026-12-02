// 8.2 単一ストア。dispatch のたびに状態を localStorage に保存し（8.6）、演出キューにイベントを渡す。
import { useEffect, useState } from 'preact/hooks';
import { dispatch } from '../core/engine';
import type { Command, GameEvent, GameState } from '../core/model/types';
import { clearRun, loadMeta, loadRun, saveMeta, saveRun, type KV } from '../core/save/save';
import { pushEvents } from './anim/fx';

export interface Store {
  state: GameState | null;
  /** 読み込みに失敗したときの通知 */
  notice: string | null;
}

const kv: KV = (() => {
  try { localStorage.setItem('fusatsu:probe', '1'); localStorage.removeItem('fusatsu:probe'); return localStorage; } catch {
    const m = new Map<string, string>();
    return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
  }
})();

let store: Store = { state: null, notice: null };
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export function getStore(): Store { return store; }

export function useStore(): Store {
  const [, set] = useState(0);
  useEffect(() => { const f = () => set((n) => n + 1); subs.add(f); return () => void subs.delete(f); }, []);
  return store;
}

/** 保存済みのランがあるか（タイトルの「続きから」用） */
export function savedRunInfo(): { floor: number; hp: number; maxHp: number; seed: string } | null {
  const r = loadRun(kv);
  if (!r.ok || r.state.screen === 'victory' || r.state.screen === 'defeat') return null;
  return { floor: r.state.run.floor, hp: r.state.run.hp, maxHp: r.state.run.maxHp, seed: r.state.seed };
}

export function resume(): void {
  const r = loadRun(kv);
  if (r.ok) store = { state: r.state, notice: r.from === 'prev' ? '最新の保存が壊れていたため、1つ前の状態から再開した。' : null };
  else store = { state: null, notice: r.reason === 'broken' ? '保存データが壊れていて再開できない。新しく始めてほしい。' : null };
  emit();
}

export function send(cmd: Command): GameEvent[] {
  const r = dispatch(store.state, cmd);
  if (r.rejected) { emit(); return r.events; }
  const before = store.state?.screen;
  store = { state: r.state, notice: null };
  try { saveRun(kv, r.state, Date.now()); } catch { /* 容量不足などは無視して続行 */ }
  if (before !== r.state.screen && (r.state.screen === 'victory' || r.state.screen === 'defeat')) {
    const m = loadMeta(kv);
    saveMeta(kv, { ...m, runs: m.runs + 1, wins: m.wins + (r.state.screen === 'victory' ? 1 : 0) });
  }
  pushEvents(r.events);
  emit();
  return r.events;
}

export function toTitle(clear: boolean): void {
  if (clear) clearRun(kv);
  store = { state: null, notice: null };
  emit();
}

export function meta() { return loadMeta(kv); }

export function randomSeed(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  const buf = new Uint32Array(8);
  crypto.getRandomValues(buf);
  for (const x of buf) s += chars[x % chars.length];
  return s;
}
