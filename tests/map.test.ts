// 9.4 マップ生成のテスト
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { generateMap, generatePaths, sortedNodes, validateMap, COLS, ROWS } from '../src/core/map/map';
import { makeRng, initStream, sfc32Next } from '../src/core/rng';
import type { NodeType } from '../src/core/model/types';

describe('マップ生成（4章）', () => {
  it('1万シードの全件が V1〜V7 を満たし、種別の全体比が想定の範囲に収まる', () => {
    const counts: Record<NodeType, number> = { battle: 0, elite: 0, rest: 0, shop: 0, event: 0, boss: 0 };
    let total = 0;
    for (let i = 0; i < 10000; i++) {
      const m = generateMap({ seed: `map-${i}`, rng: {} });
      const failed = validateMap(m.nodes);
      if (failed.length) throw new Error(`seed map-${i}: ${failed.join(',')}`);
      for (const n of Object.values(m.nodes)) {
        if (n.type === 'boss') continue;
        counts[n.type]++;
        total++;
      }
    }
    const pct = (t: NodeType) => (counts[t] / total) * 100;
    // 範囲は 1万シードの実測（戦闘44%・出来事21%・休憩19%・強敵8%・商店8% 前後）に幅を持たせて決めた。
    // 休憩は14階の固定分を含む。外れたら種別の割り当てか検証が意図せず変わっている
    expect(pct('battle')).toBeGreaterThan(38); expect(pct('battle')).toBeLessThan(50);
    expect(pct('event')).toBeGreaterThan(16); expect(pct('event')).toBeLessThan(26);
    expect(pct('rest')).toBeGreaterThan(15); expect(pct('rest')).toBeLessThan(24);
    expect(pct('elite')).toBeGreaterThan(5); expect(pct('elite')).toBeLessThan(11);
    expect(pct('shop')).toBeGreaterThan(5); expect(pct('shop')).toBeLessThan(11);
  });

  it('経路生成は行き詰まらず、辺が交差しない（プロパティテスト）', () => {
    fc.assert(fc.property(fc.string(), (seed) => {
      const s = initStream(seed, 'p');
      const { edges } = generatePaths(makeRng(() => sfc32Next(s)));
      for (let f = 1; f < ROWS; f++) {
        for (const [a, b] of edges[f]) {
          expect(Math.abs(a - b)).toBeLessThanOrEqual(1);
          expect(a >= 0 && a < COLS && b >= 0 && b < COLS).toBe(true);
          for (const [c, d] of edges[f]) expect((a - c) * (b - d) >= 0).toBe(true);
        }
      }
    }), { numRuns: 3000 });
  });

  it('同じシードからは常に同じマップができる', () => {
    expect(generateMap({ seed: 'same', rng: {} })).toEqual(generateMap({ seed: 'same', rng: {} }));
  });

  it('固定シードのマップのスナップショット', () => {
    for (const seed of ['ALPHA', 'BRAVO', 'CHARLIE']) {
      const m = generateMap({ seed, rng: {} });
      const rows = sortedNodes(m.nodes).map((n) => `${n.id}:${n.type}>${n.next.join(',')}`);
      expect(rows).toMatchSnapshot(seed);
    }
  });
});
