// 9.2 ダメージ計算の表テスト（DM1〜DM8）
import { describe, expect, it } from 'vitest';
import { computeBlock, computeDamage } from '../src/core/combat/damage';
import { scenario } from './helpers/scenario';
import type { StatusId } from '../src/core/model/types';

function board(player: Partial<Record<StatusId, number>>, enemy: Partial<Record<StatusId, number>>) {
  const sc = scenario('表').status('strength', 0).enemy('dummy', { statuses: enemy });
  for (const [k, v] of Object.entries(player)) sc.status(k as StatusId, v!);
  return sc.build();
}

describe('DM1〜DM5 攻撃ダメージ', () => {
  const rows: [string, number, Partial<Record<StatusId, number>>, Partial<Record<StatusId, number>>, number][] = [
    ['基本のみ', 6, {}, {}, 6],
    ['気+2', 6, { strength: 2 }, {}, 8],
    ['衰', 6, { weak: 1 }, {}, 4],          // 4.5 → 4
    ['綻', 6, {}, { vuln: 1 }, 9],
    ['設計書の例: 基本6・気+2・衰・綻', 6, { strength: 2, weak: 1 }, { vuln: 1 }, 9],
    ['気が負', 3, { strength: -5 }, {}, 0],  // 0未満は0
    ['切り捨ては最後に1回', 5, { weak: 1 }, { vuln: 1 }, 5], // 5×0.75×1.5=5.625 → 5
    ['奇数×綻', 7, {}, { vuln: 2 }, 10],    // 10.5 → 10
  ];
  for (const [name, base, p, e, want] of rows) {
    it(name, () => {
      const sc = board(p, e);
      expect(computeDamage(sc.state, 'P', sc.enemyUid(0), base, 'attack')).toBe(want);
    });
  }

  it('反撃は気と衰を無視し、綻だけ掛かる', () => {
    const sc = board({ strength: 3, weak: 1 }, { vuln: 1 });
    expect(computeDamage(sc.state, 'P', sc.enemyUid(0), 4, 'thorns')).toBe(6);
  });
  it('HP 喪失は修正を受けない', () => {
    const sc = board({ strength: 3 }, { vuln: 1 });
    expect(computeDamage(sc.state, null, null, 4, 'hpLoss')).toBe(4);
  });
});

describe('結界の計算', () => {
  it('基本 → 堅 → 竦 → 切り捨て', () => {
    const sc = scenario('結界').status('dex', 2).status('frail', 1).enemy('dummy').build();
    expect(computeBlock(sc.state, 'P', 5)).toBe(5); // (5+2)×0.75=5.25 → 5
    expect(computeBlock(sc.state, 'P', 10, true)).toBe(10); // レリックは修正なし
  });
  it('堅が負なら減り、0未満は0', () => {
    const sc = scenario('結界').status('dex', -9).enemy('dummy').build();
    expect(computeBlock(sc.state, 'P', 5)).toBe(0);
  });
});

describe('DM6〜DM8 結界の吸収と HP', () => {
  it('結界10に12 → 結界0・HP−2', () => {
    scenario('吸収').hand('eijinfu').enemy('dummy', { block: 10, hp: 30 })
      .play('eijinfu', 0) // 9ダメージ（連でない）
      .expectEnemyHp(0, 30);
    const sc = scenario('吸収2').hand('endan').enemy('dummy', { block: 10, hp: 30 }).play('endan', 0);
    expect(sc.combat.enemies[0].block).toBe(0);
    sc.expectEnemyHp(0, 26);
  });
  it('プレイヤーの結界で敵の攻撃を吸収する', () => {
    scenario('被弾').hand().block(4).hp(50).enemy('puncher').endTurn().expectPlayerHp(44);
  });
  it('複数回攻撃は1回ごとに DM を通し、気は毎回加算される', () => {
    scenario('多段').hand('sojinfu').status('strength', 2).enemy('dummy', { hp: 40 })
      .play('sojinfu', 0).expectEnemyHp(0, 40 - 6 * 2);
  });
  it('倒れた敵は enemyDied を発行して場から除かれる', () => {
    const sc = scenario('撃破').hand('uchifu', 'uchifu').enemy('dummy', { hp: 6 }).enemy('dummy', { hp: 30 }).play('uchifu', 0);
    sc.expectEvents(['enemyDied', { target: sc.enemyUid(0) }]);
    expect(sc.combat.enemies[0].alive).toBe(false);
    expect(sc.combat.result).toBeNull();
  });
});
