// 10章 バランス設計の初期値。自動プレイの結果で調整するのは juzuHeal と restHealPct だけ（10.5 節）。
export const BALANCE = {
  maxHp: 70,
  startGold: 100,
  energy: 3,
  drawPerTurn: 5,
  handMax: 10,
  maxEnemies: 5,
  /** L1 師の数珠の戦闘後回復量 */
  juzuHeal: 6,
  /** 休憩所で休むときの回復率（最大HPに対する割合） */
  restHealPct: 0.3,
  goldNormal: [10, 20] as [number, number],
  goldElite: [25, 35] as [number, number],
  cardPrice: { common: [45, 55], uncommon: [70, 80], rare: [140, 160] } as Record<string, [number, number]>,
  relicPrice: { common: 150, uncommon: 200, rare: 260 } as Record<string, number>,
  removeBase: 75,
  removeStep: 25,
  rewardRarity: {
    normal: { common: 60, uncommon: 33, rare: 7 },
    elite: { common: 50, uncommon: 40, rare: 10 },
  },
  relicRarity: { common: 60, uncommon: 30, rare: 10 },
  maxActionsPerCommand: 1000,
};
