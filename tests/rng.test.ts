import { describe, expect, it } from 'vitest';
import { cyrb128, initStream, stream, sfc32Next } from '../src/core/rng';

describe('sfc32 / cyrb128（8.3）', () => {
  it('同じシードとキーからは同じ列が出る', () => {
    const a = initStream('ABC', 'map:0');
    const b = initStream('ABC', 'map:0');
    const xs = Array.from({ length: 20 }, () => sfc32Next(a));
    const ys = Array.from({ length: 20 }, () => sfc32Next(b));
    expect(xs).toEqual(ys);
  });
  it('キーが違えば別の列になる', () => {
    expect(initStream('ABC', 'map:0')).not.toEqual(initStream('ABC', 'map:1'));
    expect(cyrb128('a')).not.toEqual(cyrb128('b'));
  });
  it('既知の値に固定する（ブラウザ間で一致させるため整数演算だけで計算する）', () => {
    const s = initStream('SEED', 'misc');
    expect(Array.from({ length: 3 }, () => Math.floor(sfc32Next(s) * 1e6))).toMatchSnapshot();
  });
  it('[0,1) に収まり、偏りが小さい', () => {
    const host = { seed: 'x', rng: {} as any };
    const r = stream(host, 'test');
    const buckets = new Array(10).fill(0);
    for (let i = 0; i < 100000; i++) { const v = r.next(); expect(v >= 0 && v < 1).toBe(true); buckets[Math.floor(v * 10)]++; }
    for (const b of buckets) expect(Math.abs(b - 10000)).toBeLessThan(500);
  });
  it('ストリームの状態は host に保存され、続きの乱数が出る', () => {
    const host = { seed: 'x', rng: {} as any };
    stream(host, 'k').next();
    const saved = JSON.parse(JSON.stringify(host));
    expect(stream(host, 'k').next()).toBe(stream(saved, 'k').next());
  });
  it('Fisher–Yates は順列を返す', () => {
    const host = { seed: 'y', rng: {} as any };
    const arr = stream(host, 's').shuffle([1, 2, 3, 4, 5, 6, 7, 8]);
    expect([...arr].sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });
});
