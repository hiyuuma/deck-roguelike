// 7.4 敵10種＋ボス。HP・行動・AI は DESIGN.md の表が正本。
// 表で重みが明示されていない箇所（牛鬼・影法師の weighted）は Phase 2 で決めた値をコメントに残す。
import type { EnemyDef } from '../model/types';

const dmg = (n: number, times?: number) => ({ op: 'damage' as const, amount: n, ...(times ? { times } : {}) });
const self = (status: 'strength', n: number) => ({ op: 'applyStatus' as const, status, amount: n, target: 'self' as const });
const onPlayer = (status: 'vuln' | 'weak' | 'frail' | 'poison', n: number) => ({ op: 'applyStatus' as const, status, amount: n, target: 'player' as const });
const block = (n: number) => ({ op: 'block' as const, amount: n, target: 'self' as const });

export const ENEMY_LIST: EnemyDef[] = [
  { id: 'onibi', name: '鬼火', hp: [12, 14],
    moves: { moeutsuri: { name: '燃え移り', effects: [dmg(4), onPlayer('poison', 2)] }, yurameki: { name: '揺らめき', effects: [block(6)] } },
    ai: { kind: 'weighted', table: [{ move: 'moeutsuri', weight: 60 }, { move: 'yurameki', weight: 40 }], maxRepeat: 2 } },
  { id: 'kooni', name: '小鬼', hp: [18, 22],
    moves: { kanabou: { name: '金棒', effects: [dmg(9)] }, ikaku: { name: '威嚇', effects: [self('strength', 2)] } },
    ai: { kind: 'rules', rules: [{ when: { turn: 1 }, use: 'ikaku' }],
      fallback: { kind: 'weighted', table: [{ move: 'kanabou', weight: 65 }, { move: 'ikaku', weight: 35 }] } } },
  { id: 'karakasa', name: '唐傘', hp: [15, 17],
    moves: { tsuki: { name: '突き', effects: [dmg(6)] }, mawarigasa: { name: '回り傘', effects: [dmg(3, 2)] } },
    ai: { kind: 'sequence', order: ['tsuki', 'mawarigasa'] } },
  { id: 'honenezumi', name: '骨鼠', hp: [7, 9],
    moves: { kajiru: { name: '齧る', effects: [dmg(3)] }, kegasu: { name: '穢す', effects: [{ op: 'addCard', card: 'kegare', to: 'discard' }] } },
    ai: { kind: 'weighted', table: [{ move: 'kajiru', weight: 70 }, { move: 'kegasu', weight: 30 }] } },
  { id: 'kappa', name: '河童', hp: [44, 48],
    moves: {
      hikikomi: { name: '引き込み', effects: [dmg(7), onPlayer('weak', 1)] },
      mizukaki: { name: '水かき', effects: [block(10)] },
      sara: { name: '頭の皿', effects: [self('strength', 2)] },
    },
    // 頭の皿は戦闘中2回まで: 使用回数が2未満の間だけ3択、以降は残り2つを同じ比で抽選
    ai: { kind: 'rules', rules: [{ when: { usedCount: { move: 'sara', lt: 2 } },
      use: { kind: 'weighted', table: [{ move: 'hikikomi', weight: 45 }, { move: 'mizukaki', weight: 30 }, { move: 'sara', weight: 25 }] } }],
      fallback: { kind: 'weighted', table: [{ move: 'hikikomi', weight: 45 }, { move: 'mizukaki', weight: 30 }] } } },
  { id: 'hitotsume', name: '一つ目入道', hp: [50, 54],
    moves: { nirami: { name: '睨み', effects: [onPlayer('vuln', 2)] }, daiken: { name: '大拳', effects: [dmg(14)] } },
    ai: { kind: 'sequence', order: ['nirami', 'daiken', 'daiken'] } },
  { id: 'chouchin', name: '提灯お化け', hp: [32, 36],
    moves: {
      yobibi: { name: '呼び火', effects: [{ op: 'summon', enemy: 'onibi', max: 2 }], fallback: 'enzetsu' },
      enzetsu: { name: '炎舌', effects: [dmg(8)] },
    },
    ai: { kind: 'rules', rules: [{ when: { allyCount: { lt: 2, id: 'onibi' } }, use: 'yobibi' }], fallback: { kind: 'sequence', order: ['enzetsu'] } } },

  // ---- 強敵 ----
  { id: 'ushioni', name: '牛鬼', hp: [90, 96],
    moves: {
      tosshin: { name: '突進', effects: [dmg(16)] },
      dokuga: { name: '毒牙', effects: [dmg(6), onPlayer('poison', 3)] },
      houkou: { name: '咆哮', effects: [self('strength', 3), onPlayer('frail', 2)] },
    },
    // 重みは表に無いため Phase 2 で 突進45：毒牙35：咆哮20 とした（咆哮の気+3 が重なりすぎないよう低め）
    ai: { kind: 'rules', rules: [{ when: { turn: 1 }, use: 'houkou' }],
      fallback: { kind: 'weighted', table: [{ move: 'tosshin', weight: 45 }, { move: 'dokuga', weight: 35 }, { move: 'houkou', weight: 20 }], maxRepeatMove: { tosshin: 2 } } } },
  { id: 'kageboushi', name: '影法師', hp: [80, 86],
    moves: {
      // 写し身: 直前にプレイヤーが使った攻撃札の1撃の基本ダメージ（最低8）。基本値なので気などの修正は影法師側で改めて掛かる
      utsushimi: { name: '写し身', effects: [{ op: 'damage', amount: { max: [{ ref: 'lastPlayerAttack' }, 8] } }] },
      kagenui: { name: '影縫い', effects: [onPlayer('weak', 2), onPlayer('vuln', 1)] },
      yamimatoi: { name: '闇纏い', effects: [block(14)] },
    },
    passives: [{ on: 'turnEnd', effects: [{ op: 'applyStatus', status: 'strength', amount: { ref: 'handSize' }, target: 'self' }] }],
    passiveText: 'プレイヤーのターン終了時に手札が残っていれば、その枚数だけ気+1',
    // weighted 部分は表に無いため 写し身60：影縫い40、同じ行動は2回まで とした
    ai: { kind: 'rules', rules: [{ when: { and: [{ selfHpBelowPct: 50 }, { usedCount: { move: 'yamimatoi', lt: 1 } }] }, use: 'yamimatoi' }],
      fallback: { kind: 'weighted', table: [{ move: 'utsushimi', weight: 60 }, { move: 'kagenui', weight: 40 }], maxRepeat: 2 } } },
  { id: 'raijuu', name: '雷獣', hp: [70, 76],
    moves: {
      jinrai: { name: '迅雷', effects: [dmg(5, 3)] },
      taiden: { name: '帯電', effects: [self('strength', 2), block(8)] },
    },
    passives: [{ on: 'attacked', filter: { eventTargetIsOwner: true }, effects: [{ op: 'damage', amount: 2, target: 'eventSource', kind: 'thorns' }] }],
    passiveText: '攻撃を受けるたび、攻撃者に2ダメージ（反撃）',
    ai: { kind: 'sequence', order: ['taiden', 'jinrai', 'jinrai'] } },

  // ---- ボス ----
  { id: 'hyakugai', name: '塔守・百骸', hp: [250, 250], boss: true,
    moves: {
      honeyari: { name: '骨槍', effects: [dmg(12)] },
      munate: { name: '骸の盾', effects: [block(15), { op: 'summon', enemy: 'honenezumi', max: 2 }], fallback: 'munate_solo' },
      munate_solo: { name: '骸の盾', effects: [block(15)] },
      jubaku: { name: '呪縛', effects: [{ op: 'addCard', card: 'kegare', to: 'draw', count: 2 }, onPlayer('weak', 2)] },
      tensei: { name: '百骸転生', effects: [{ op: 'removeDebuffs', target: 'self' }, self('strength', 3), { op: 'setPhase', phase: 'two' }] },
      honearashi: { name: '骨嵐', effects: [dmg(5, 4)] },
      koushin: { name: '死者の行進', effects: [dmg(18)] },
    },
    ai: { kind: 'rules', rules: [
      { when: { phase: 'two' }, use: { kind: 'weighted', table: [{ move: 'honearashi', weight: 40 }, { move: 'koushin', weight: 35 }, { move: 'munate', weight: 25 }], maxRepeatMove: { honearashi: 2 } } },
      { when: { and: [{ selfHpAtMostPct: 50 }, { usedCount: { move: 'tensei', lt: 1 } }] }, use: 'tensei' },
    ], fallback: { kind: 'sequence', order: ['honeyari', 'munate', 'jubaku', 'honeyari'] } } },
];

export const ENEMIES: Record<string, EnemyDef> = Object.fromEntries(ENEMY_LIST.map((e) => [e.id, e]));

export interface Encounter { id: string; enemies: string[] }
export const ENCOUNTERS = {
  early: [
    { id: 'e_onibi2', enemies: ['onibi', 'onibi'] },
    { id: 'e_kooni', enemies: ['kooni'] },
    { id: 'e_karakasa', enemies: ['karakasa'] },
    { id: 'e_nezumi3', enemies: ['honenezumi', 'honenezumi', 'honenezumi'] },
  ],
  mid: [
    { id: 'm_kappa', enemies: ['kappa'] },
    { id: 'm_hitotsume', enemies: ['hitotsume'] },
    { id: 'm_chouchin', enemies: ['chouchin'] },
    { id: 'm_kooni_karakasa', enemies: ['kooni', 'karakasa'] },
    { id: 'm_onibi2_nezumi', enemies: ['onibi', 'onibi', 'honenezumi'] },
  ],
  elite: [
    { id: 'x_ushioni', enemies: ['ushioni'] },
    { id: 'x_kageboushi', enemies: ['kageboushi'] },
    { id: 'x_raijuu', enemies: ['raijuu'] },
  ],
  boss: [{ id: 'b_hyakugai', enemies: ['hyakugai'] }],
} satisfies Record<string, Encounter[]>;
