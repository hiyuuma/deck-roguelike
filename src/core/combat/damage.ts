// 2.4.3 ダメージ計算（DM1〜DM5）と結界の計算。副作用のない純粋関数で、予告の表示にも使う。
// 修正は「修正子レジストリ」に登録した関数だけが行う（トリガからは書き換えない）。
import type { GameState, UnitId } from '../model/types';
import { statusValue } from './units';

export type DamageKind = 'attack' | 'thorns' | 'hpLoss';

interface AddModifier { id: string; kinds: DamageKind[]; apply: (s: GameState, source: UnitId) => number }
interface MulModifier { id: string; kinds: DamageKind[]; apply: (s: GameState, unit: UnitId) => number }

/** DM2: 与える側の加算修正 */
export const OUTGOING_ADD: AddModifier[] = [
  { id: 'strength', kinds: ['attack'], apply: (s, src) => statusValue(s, src, 'strength') },
];
/** DM3: 与える側の乗算修正 */
export const OUTGOING_MUL: MulModifier[] = [
  { id: 'weak', kinds: ['attack'], apply: (s, src) => (statusValue(s, src, 'weak') > 0 ? 0.75 : 1) },
];
/** DM4: 受ける側の乗算修正 */
export const INCOMING_MUL: MulModifier[] = [
  { id: 'vuln', kinds: ['attack', 'thorns'], apply: (s, tgt) => (statusValue(s, tgt, 'vuln') > 0 ? 1.5 : 1) },
];

/**
 * DM1〜DM5。target が null のときは受ける側の修正を掛けない（札の説明文で対象未選択のとき）。
 */
export function computeDamage(s: GameState, source: UnitId | null, target: UnitId | null, base: number, kind: DamageKind): number {
  let v = base; // DM1
  if (source) {
    for (const m of OUTGOING_ADD) if (m.kinds.includes(kind)) v += m.apply(s, source); // DM2
    for (const m of OUTGOING_MUL) if (m.kinds.includes(kind)) v *= m.apply(s, source); // DM3
  }
  if (target) for (const m of INCOMING_MUL) if (m.kinds.includes(kind)) v *= m.apply(s, target); // DM4
  v = Math.floor(v + 1e-9); // DM5: 切り捨ては最後に1回だけ
  return v < 0 ? 0 : v;
}

/** 結界: 基本値 → 堅を加算 → 竦 ×0.75 → 切り捨て → 0未満は0。raw はレリックなど札以外の結界 */
export function computeBlock(s: GameState, unit: UnitId, base: number, raw = false): number {
  if (raw) return Math.max(0, Math.floor(base));
  let v = base + statusValue(s, unit, 'dex');
  if (statusValue(s, unit, 'frail') > 0) v *= 0.75;
  v = Math.floor(v + 1e-9);
  return v < 0 ? 0 : v;
}
