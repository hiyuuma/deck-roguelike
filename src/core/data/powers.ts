import type { PowerDef } from '../model/types';

const AMT = { ref: 'powerAmount' } as const;

// 式（パワー）の持続効果。同じ式を重ねて使うと amount が加算される。
export const POWERS: Record<string, PowerDef> = {
  tetsu: { id: 'tetsu', name: '鉄の式', text: 'ターン開始時、気+{amount}', triggers: [
    { on: 'turnStart', effects: [{ op: 'applyStatus', status: 'strength', amount: AMT, target: 'player' }] },
  ] },
  // 業火の式・烈火の式のダメージは「反撃」と同じ扱い（気・衰は乗らず、綻は乗る）。式から出る固定ダメージとして読みやすくするため
  goka: { id: 'goka', name: '業火の式', text: '敵に綻を与えるたび、その敵に{amount}ダメージ', triggers: [
    { on: 'statusApplied', filter: { and: [{ eventStatus: 'vuln' }, { eventTargetIsEnemy: true }] },
      effects: [{ op: 'damage', amount: AMT, target: 'eventTarget', kind: 'thorns' }] },
  ] },
  yama: { id: 'yama', name: '山の式', text: 'ターン終了時、結界{amount}', triggers: [
    { on: 'turnEnd', effects: [{ op: 'block', amount: AMT, target: 'player' }] },
  ] },
  kodama: { id: 'kodama', name: '木霊の式', text: '連が出るたびに{amount}枚引く（1ターン2回まで）', triggers: [
    { on: 'chainReached', limit: 'turn', limitCount: 2, effects: [{ op: 'draw', count: AMT }] },
  ] },
  rekka: { id: 'rekka', name: '烈火の式', text: 'ターン終了時、全体に綻1と{amount}ダメージ', triggers: [
    { on: 'turnEnd', effects: [
      { op: 'applyStatus', status: 'vuln', amount: 1, target: 'allEnemies' },
      { op: 'damage', amount: AMT, target: 'allEnemies', kind: 'thorns' },
    ] },
  ] },
  // R4 不動結界: custom ハンドラにせず、PS2 が参照するフラグとして実装した（未決事項3の判断）
  fudou: { id: 'fudou', name: '不動結界', text: '結界がターン開始時に0に戻らない', triggers: [], flags: { retainBlock: true } },
  sennen: { id: 'sennen', name: '千年樹の式', text: 'ターン開始時、全体に祟{amount}、1枚引く', triggers: [
    { on: 'turnStart', effects: [
      { op: 'applyStatus', status: 'poison', amount: AMT, target: 'allEnemies' },
      { op: 'draw', count: 1 },
    ] },
  ] },
};
