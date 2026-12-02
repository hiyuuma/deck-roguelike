import type { StatusDef, StatusId } from '../model/types';

export const STATUSES: Record<StatusId, StatusDef> = {
  vuln: { id: 'vuln', name: '綻', kind: 'debuff', value: 'duration', text: '受ける攻撃ダメージ×1.5' },
  weak: { id: 'weak', name: '衰', kind: 'debuff', value: 'duration', text: '与える攻撃ダメージ×0.75' },
  frail: { id: 'frail', name: '竦', kind: 'debuff', value: 'duration', text: '得る結界×0.75' },
  poison: { id: 'poison', name: '祟', kind: 'debuff', value: 'intensity', text: 'ターン開始時に値だけ HP を失い、値が1減る' },
  strength: { id: 'strength', name: '気', kind: 'buff', value: 'intensity', text: '攻撃ダメージに値を加算' },
  dex: { id: 'dex', name: '堅', kind: 'buff', value: 'intensity', text: '札から得る結界に値を加算' },
  // 水鏡・狐の鈴用の内部状態。次のプレイヤーターン開始時（PS6）のドロー枚数に加算して消える
  nextDraw: { id: 'nextDraw', name: '次ターンのドロー', kind: 'buff', value: 'intensity', text: '次のターン、値だけ多く引く' },
};
