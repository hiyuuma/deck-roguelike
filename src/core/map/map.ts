// 4章 マップ生成: 格子（7列×14行）上の経路6本の和集合＋15階のボス。
import type { MapData, MapNode, NodeType } from '../model/types';
import { type Rng, type RngHost, stream } from '../rng';

export const COLS = 7;
export const ROWS = 14;
export const BOSS_ID = 'boss';
const PATHS = 6;

export const nodeId = (floor: number, col: number) => `${floor}-${col}`;

type Edge = [number, number];

export function crosses(a: Edge, b: Edge): boolean {
  return (a[0] - b[0]) * (a[1] - b[1]) < 0;
}

/** 4.2 の手順1〜5。edges[f] は f階→f+1階の辺 */
export function generatePaths(rng: Rng): { edges: Edge[][]; starts: number[] } {
  const edges: Edge[][] = Array.from({ length: ROWS + 1 }, () => []);
  const starts: number[] = [];
  for (let p = 0; p < PATHS; p++) {
    let col = rng.int(COLS);
    if (p === 1) while (col === starts[0]) col = rng.int(COLS);
    starts.push(col);
    for (let f = 1; f < ROWS; f++) {
      const remaining = [col - 1, col, col + 1].filter((x) => x >= 0 && x < COLS);
      let chosen: number | null = null;
      while (remaining.length) {
        const pick = rng.pick(remaining);
        if (!edges[f].some((e) => crosses(e, [col, pick]))) { chosen = pick; break; }
        remaining.splice(remaining.indexOf(pick), 1);
      }
      if (chosen === null) {
        // 手順4: 既存の辺をたどる（既存の辺どうしは交差しない）
        const out = edges[f].filter((e) => e[0] === col);
        if (!out.length) throw new Error('経路が行き詰まった');
        chosen = rng.pick(out)[1];
      }
      if (!edges[f].some((e) => e[0] === col && e[1] === chosen)) edges[f].push([col, chosen]);
      col = chosen;
    }
  }
  return { edges, starts };
}

function buildNodes(edges: Edge[][], starts: number[]): Record<string, MapNode> {
  const nodes: Record<string, MapNode> = {};
  const ensure = (f: number, c: number) => {
    const id = nodeId(f, c);
    if (!nodes[id]) nodes[id] = { id, floor: f, col: c, type: 'battle', next: [] };
    return nodes[id];
  };
  for (const c of starts) ensure(1, c);
  for (let f = 1; f < ROWS; f++) {
    for (const [a, b] of edges[f]) {
      const n = ensure(f, a);
      ensure(f + 1, b);
      const to = nodeId(f + 1, b);
      if (!n.next.includes(to)) n.next.push(to);
    }
  }
  nodes[BOSS_ID] = { id: BOSS_ID, floor: ROWS + 1, col: 3, type: 'boss', next: [] };
  for (const n of Object.values(nodes)) {
    if (n.floor === ROWS) n.next = [BOSS_ID];
    n.next.sort();
  }
  return nodes;
}

export function parentsOf(nodes: Record<string, MapNode>): Record<string, string[]> {
  const parents: Record<string, string[]> = {};
  for (const n of Object.values(nodes)) parents[n.id] = parents[n.id] ?? [];
  for (const n of Object.values(nodes)) for (const t of n.next) (parents[t] = parents[t] ?? []).push(n.id);
  return parents;
}

export function sortedNodes(nodes: Record<string, MapNode>): MapNode[] {
  return Object.values(nodes).sort((a, b) => a.floor - b.floor || a.col - b.col);
}

// 4.3 種別の割り当て
const WEIGHTS: { type: NodeType; weight: number }[] = [
  { type: 'battle', weight: 50 }, { type: 'event', weight: 22 }, { type: 'rest', weight: 12 }, { type: 'elite', weight: 10 }, { type: 'shop', weight: 6 },
];
const NO_REPEAT: NodeType[] = ['elite', 'rest', 'shop'];

export function floorAllows(type: NodeType, floor: number): boolean {
  if (type === 'rest') return floor >= 5 && floor <= 12;
  if (type === 'elite') return floor >= 5;
  if (type === 'shop') return floor >= 3;
  return true;
}

export function assignTypes(nodes: Record<string, MapNode>, rng: Rng): void {
  const parents = parentsOf(nodes);
  const assigned = new Set<string>();
  for (const n of sortedNodes(nodes)) {
    if (n.id === BOSS_ID) continue;
    if (n.floor === 1) { n.type = 'battle'; assigned.add(n.id); continue; }
    if (n.floor === ROWS) { n.type = 'rest'; assigned.add(n.id); continue; }
    const parentTypes = parents[n.id].map((p) => nodes[p].type);
    let cands = WEIGHTS.filter((w) => floorAllows(w.type, n.floor) && !(NO_REPEAT.includes(w.type) && parentTypes.includes(w.type)));
    // 同じ親から分かれる子は、可能な限り異なる種別にする
    const siblingTypes = new Set<NodeType>();
    for (const p of parents[n.id]) for (const sib of nodes[p].next) if (sib !== n.id && assigned.has(sib)) siblingTypes.add(nodes[sib].type);
    const distinct = cands.filter((w) => !siblingTypes.has(w.type));
    if (distinct.length) cands = distinct;
    n.type = rng.weighted(cands.map((w) => ({ item: w.type, weight: w.weight })));
    assigned.add(n.id);
  }
}

// 4.4 検証規則
export type MapRule = 'V1' | 'V2' | 'V3' | 'V4' | 'V5' | 'V6' | 'V7';

export function validateMap(nodes: Record<string, MapNode>): MapRule[] {
  const failed: MapRule[] = [];
  const list = sortedNodes(nodes);
  const parents = parentsOf(nodes);
  // V1 到達可能性
  const fromStart = new Set<string>();
  for (const n of list) if (n.floor === 1 || parents[n.id].some((p) => fromStart.has(p))) fromStart.add(n.id);
  const toBoss = new Set<string>([BOSS_ID]);
  for (const n of [...list].reverse()) if (n.next.some((t) => toBoss.has(t))) toBoss.add(n.id);
  if (list.some((n) => !fromStart.has(n.id) || !toBoss.has(n.id))) failed.push('V1');
  // V2 交差なし
  const byFloor: Edge[][] = Array.from({ length: ROWS + 1 }, () => []);
  for (const n of list) if (n.floor < ROWS) for (const t of n.next) byFloor[n.floor].push([n.col, nodes[t].col]);
  if (byFloor.some((es) => es.some((a, i) => es.some((b, j) => j > i && crosses(a, b))))) failed.push('V2');
  // V3 開始ノードが2つ以上
  if (list.filter((n) => n.floor === 1).length < 2) failed.push('V3');
  // V4 固定階と局所制約
  const v4 = list.every((n) => {
    if (n.id === BOSS_ID) return n.type === 'boss';
    if (n.floor === 1 && n.type !== 'battle') return false;
    if (n.floor === ROWS && n.type !== 'rest') return false;
    if (n.floor > 1 && n.floor < ROWS && !floorAllows(n.type, n.floor)) return false;
    if (n.type === 'boss') return false;
    if (n.floor < ROWS && NO_REPEAT.includes(n.type) && n.next.some((t) => nodes[t].type === n.type)) return false;
    return true;
  });
  if (!v4) failed.push('V4');
  // V5 / V6: 動的計画法で各ノードまでの最小休憩数・最大強敵数
  const minRest: Record<string, number> = {};
  const maxElite: Record<string, number> = {};
  for (const n of list) {
    const ps = parents[n.id];
    const restHere = n.type === 'rest' && n.floor !== ROWS ? 1 : 0;
    const eliteHere = n.type === 'elite' ? 1 : 0;
    minRest[n.id] = (ps.length ? Math.min(...ps.map((p) => minRest[p])) : 0) + restHere;
    maxElite[n.id] = (ps.length ? Math.max(...ps.map((p) => maxElite[p])) : 0) + eliteHere;
  }
  if (minRest[BOSS_ID] < 1) failed.push('V5');
  if (maxElite[BOSS_ID] > 3 || maxElite[BOSS_ID] < 1) failed.push('V6');
  // V7 商店が2つ以上
  if (list.filter((n) => n.type === 'shop').length < 2) failed.push('V7');
  return failed;
}

/** 4.2 手順7: 検証を通らなければ種別の割り当てだけやり直し、50回失敗したら経路から作り直す */
export function generateMap(host: RngHost): MapData {
  for (let p = 0; p < 1000; p++) {
    const { edges, starts } = generatePaths(stream(host, `map:${p}`));
    const nodes = buildNodes(edges, starts);
    for (let a = 0; a < 50; a++) {
      assignTypes(nodes, stream(host, `map:${p}:${a}`));
      if (validateMap(nodes).length === 0) {
        // 生成に使った一時ストリームは状態に残さない（保存量を抑える）
        for (const k of Object.keys(host.rng)) if (k.startsWith('map:')) delete host.rng[k];
        return { nodes, pathAttempt: p, assignAttempt: a };
      }
    }
  }
  throw new Error('マップを生成できなかった');
}
