// 7.3 札40種＋穢の札2種。名前・コスト・属性・数値は DESIGN.md の表が正本。
// 強化値は DESIGN.md 12章 未決事項2 の方針（本体の数値を3割前後上げる）で Phase 2 に決めた。
// 枚数など整数で3割を表せない値は「+1」またはコスト−1 にした。一覧は DESIGN.md 13章（Phase 2 追記）。
import type { CardDef, Cond, Effect, Value } from '../model/types';

const P = (name: string): Value => ({ param: name });
const CH: Cond = { chained: true };
const ch = (normal: string, chained: string): Value => ({ if: CH, then: P(chained), else: P(normal) });
const ifChained = (...then: Effect[]): Effect => ({ op: 'if', cond: CH, then });

type Def = Omit<CardDef, 'keywords' | 'upgrade'> & { keywords?: CardDef['keywords']; upgrade: CardDef['upgrade'] };
const card = (d: Def): CardDef => ({ keywords: [], ...d });

export const CARD_LIST: CardDef[] = [
  // ---- 基本 ----
  card({ id: 'uchifu', name: '打ち符', type: 'attack', rarity: 'starter', element: 'metal', cost: 1, target: 'enemy',
    params: { d: 6, dc: 9 }, effects: [{ op: 'damage', amount: ch('d', 'dc') }],
    upgrade: { params: { d: 9, dc: 12 } }, text: '{d:dmg}ダメージ。連：{dc:dmg}ダメージ' }),
  card({ id: 'mamorifu', name: '守り符', type: 'skill', rarity: 'starter', element: 'earth', cost: 1, target: 'self',
    params: { b: 5, bc: 8 }, effects: [{ op: 'block', amount: ch('b', 'bc') }],
    upgrade: { params: { b: 8, bc: 11 } }, text: '結界{b:blk}。連：結界{bc:blk}' }),
  card({ id: 'hidane', name: '火種', type: 'attack', rarity: 'starter', element: 'fire', cost: 1, target: 'enemy',
    params: { d: 4, v: 1, vc: 2 }, effects: [{ op: 'damage', amount: P('d') }, { op: 'applyStatus', status: 'vuln', amount: ch('v', 'vc') }],
    upgrade: { params: { d: 6 } }, text: '{d:dmg}ダメージ、綻{v}。連：綻{vc}' }),
  card({ id: 'wakaba', name: '若葉の符', type: 'skill', rarity: 'starter', element: 'wood', cost: 0, target: 'self',
    params: { n: 1, nc: 2 }, effects: [{ op: 'draw', count: ch('n', 'nc') }],
    upgrade: { params: { n: 2, nc: 3 } }, text: '{n}枚引く。連：{nc}枚引く' }),

  // ---- 並 ----
  card({ id: 'eijinfu', name: '鋭刃符', type: 'attack', rarity: 'common', element: 'metal', cost: 1, target: 'enemy',
    params: { d: 9, dc: 13 }, effects: [{ op: 'damage', amount: ch('d', 'dc') }],
    upgrade: { params: { d: 12, dc: 17 } }, text: '{d:dmg}ダメージ。連：{dc:dmg}ダメージ' }),
  card({ id: 'sojinfu', name: '双刃符', type: 'attack', rarity: 'common', element: 'metal', cost: 1, target: 'enemy',
    params: { d: 4, t: 2, tc: 3 }, effects: [{ op: 'damage', amount: P('d'), times: ch('t', 'tc') }],
    upgrade: { params: { d: 5 } }, text: '{d:dmg}ダメージ×{t}。連：×{tc}' }),
  card({ id: 'kamakaze', name: '鎌風', type: 'attack', rarity: 'common', element: 'metal', cost: 1, target: 'allEnemies',
    params: { d: 5, v: 1 }, effects: [{ op: 'damage', amount: P('d') }, ifChained({ op: 'applyStatus', status: 'vuln', amount: P('v') })],
    upgrade: { params: { d: 7 } }, text: '全体に{d:dmg}ダメージ。連：全体に綻{v}' }),
  card({ id: 'endan', name: '炎弾', type: 'attack', rarity: 'common', element: 'fire', cost: 2, target: 'enemy',
    params: { d: 14, e: 1 }, effects: [{ op: 'damage', amount: P('d') }, ifChained({ op: 'gainEnergy', amount: P('e') })],
    upgrade: { params: { d: 18 } }, text: '{d:dmg}ダメージ。連：霊力{e}を得る' }),
  card({ id: 'kitsunebi', name: '狐火', type: 'attack', rarity: 'common', element: 'fire', cost: 1, target: 'allEnemies',
    params: { d: 3, v: 1, d2: 3 },
    effects: [{ op: 'damage', amount: P('d') }, { op: 'applyStatus', status: 'vuln', amount: P('v') }, ifChained({ op: 'damage', amount: P('d2') })],
    upgrade: { params: { d: 4, d2: 4 } }, text: '全体に{d:dmg}ダメージ、綻{v}。連：全体に{d2:dmg}ダメージをもう一度' }),
  card({ id: 'kogashi', name: '焦がし', type: 'attack', rarity: 'common', element: 'fire', cost: 0, target: 'enemy', keywords: ['exhaust'],
    params: { d: 3, e: 1 }, effects: [{ op: 'damage', amount: P('d') }, ifChained({ op: 'gainEnergy', amount: P('e') })],
    upgrade: { params: { d: 5 } }, text: '{d:dmg}ダメージ。連：霊力{e}を得る' }),
  card({ id: 'ishikabe', name: '石壁', type: 'skill', rarity: 'common', element: 'earth', cost: 1, target: 'self',
    params: { b: 8, bc: 12 }, effects: [{ op: 'block', amount: ch('b', 'bc') }],
    upgrade: { params: { b: 11, bc: 15 } }, text: '結界{b:blk}。連：結界{bc:blk}' }),
  card({ id: 'iwaotoshi', name: '岩落とし', type: 'attack', rarity: 'common', element: 'earth', cost: 1, target: 'enemy',
    params: { d: 5, dc: 7, b: 5, bc: 7 }, effects: [{ op: 'damage', amount: ch('d', 'dc') }, { op: 'block', amount: ch('b', 'bc'), target: 'self' }],
    upgrade: { params: { d: 7, dc: 9, b: 7, bc: 9 } }, text: '{d:dmg}ダメージ、結界{b:blk}。連：どちらも+2（{dc:dmg}ダメージ、結界{bc:blk}）' }),
  card({ id: 'sajin', name: '砂塵', type: 'skill', rarity: 'common', element: 'earth', cost: 1, target: 'enemy',
    params: { b: 6, w: 1, wc: 2 }, effects: [{ op: 'block', amount: P('b'), target: 'self' }, { op: 'applyStatus', status: 'weak', amount: ch('w', 'wc') }],
    upgrade: { params: { b: 8 } }, text: '結界{b:blk}、敵1体に衰{w}。連：衰{wc}' }),
  card({ id: 'nehari', name: '根張り', type: 'skill', rarity: 'common', element: 'wood', cost: 1, target: 'self',
    params: { b: 4, n: 1, s: 1 },
    effects: [{ op: 'block', amount: P('b') }, { op: 'draw', count: P('n') }, ifChained({ op: 'applyStatus', status: 'dex', amount: P('s'), target: 'player' })],
    upgrade: { params: { b: 6 } }, text: '結界{b:blk}、{n}枚引く。連：この戦闘の間、堅+{s}' }),
  card({ id: 'dokuzuta', name: '毒蔦', type: 'skill', rarity: 'common', element: 'wood', cost: 1, target: 'enemy',
    params: { p: 3, pc: 6 }, effects: [{ op: 'applyStatus', status: 'poison', amount: ch('p', 'pc') }],
    upgrade: { params: { p: 4, pc: 8 } }, text: '敵1体に祟{p}。連：祟{pc}' }),
  card({ id: 'mebuki', name: '芽吹き', type: 'skill', rarity: 'common', element: 'wood', cost: 1, target: 'self',
    params: { n: 2, e: 1 }, effects: [{ op: 'draw', count: P('n') }, ifChained({ op: 'gainEnergy', amount: P('e') })],
    upgrade: { params: { n: 3 } }, text: '{n}枚引く。連：霊力{e}を得る' }),
  card({ id: 'mizukagami', name: '水鏡', type: 'skill', rarity: 'common', element: 'water', cost: 1, target: 'self',
    params: { b: 5, bc: 8, n: 1 }, effects: [{ op: 'block', amount: ch('b', 'bc') }, { op: 'applyStatus', status: 'nextDraw', amount: P('n'), target: 'player' }],
    upgrade: { params: { b: 7, bc: 10 } }, text: '結界{b:blk}、次のターン{n}枚多く引く。連：結界{bc:blk}' }),
  card({ id: 'kirigakure', name: '霧隠れ', type: 'skill', rarity: 'common', element: 'water', cost: 1, target: 'self', keywords: ['retain'],
    params: { b: 7, n: 1 }, effects: [{ op: 'block', amount: P('b') }, ifChained({ op: 'draw', count: P('n') })],
    upgrade: { params: { b: 10 } }, text: '結界{b:blk}。連：{n}枚引く' }),
  card({ id: 'suiryuuchi', name: '水流打ち', type: 'attack', rarity: 'common', element: 'water', cost: 1, target: 'enemy',
    params: { d: 5, w: 1, wc: 2 }, effects: [{ op: 'damage', amount: P('d') }, { op: 'applyStatus', status: 'weak', amount: ch('w', 'wc') }],
    upgrade: { params: { d: 7 } }, text: '{d:dmg}ダメージ、衰{w}。連：衰{wc}' }),
  card({ id: 'kiyomemizu', name: '清め水', type: 'skill', rarity: 'common', element: 'water', cost: 1, target: 'self',
    params: { min: 1, b: 4 },
    effects: [
      { op: 'moveCards', from: 'hand', to: 'exhaust', filter: { type: 'curse' }, count: 'all' },
      { op: 'draw', count: { max: [{ ref: 'lastCount' }, P('min')] } },
      ifChained({ op: 'block', amount: P('b') }),
    ],
    upgrade: { params: { min: 2 } }, text: '手札の穢をすべて祓い、祓った枚数だけ引く（最低{min}枚）。連：結界{b:blk}' }),
  card({ id: 'nagefu', name: '投げ符', type: 'attack', rarity: 'common', element: null, cost: 0, target: 'enemy',
    params: { d: 3, n: 1 }, effects: [{ op: 'damage', amount: P('d') }, { op: 'draw', count: P('n') }],
    upgrade: { params: { d: 4 } }, text: '{d:dmg}ダメージ、{n}枚引く' }),
  card({ id: 'mikiri', name: '見切り', type: 'skill', rarity: 'common', element: null, cost: 1, target: 'enemy',
    params: { b: 5, b2: 4 },
    effects: [{ op: 'block', amount: P('b'), target: 'self' }, { op: 'if', cond: { intentIs: 'attack' }, then: [{ op: 'block', amount: P('b2'), target: 'self' }] }],
    upgrade: { params: { b: 7, b2: 5 } }, text: '結界{b:blk}。対象の敵の予告が攻撃なら、さらに結界{b2:blk}' }),

  // ---- 良 ----
  card({ id: 'inwomusubu', name: '印を結ぶ', type: 'skill', rarity: 'uncommon', element: null, cost: 0, target: 'none', keywords: ['neutral', 'exhaust'],
    params: { n: 0 }, effects: [{ op: 'setChainWildcard' }, { op: 'draw', count: P('n') }],
    // 祓を外すと毎ターン使い回せて連が常時出るため、強化は1枚ドローの追加にした
    upgrade: { params: { n: 1 }, text: '次に使う属性札を連にする。{n}枚引く' }, text: '次に使う属性札を連にする' }),
  card({ id: 'kenbu', name: '剣舞', type: 'attack', rarity: 'uncommon', element: 'metal', cost: 2, target: 'enemy',
    params: { d: 3 }, effects: [{ op: 'damage', amount: P('d'), times: { add: [{ ref: 'chainCount' }, 2] } }],
    upgrade: { params: { d: 4 } }, text: '{d:dmg}ダメージ×（連鎖数＋2）回' }),
  card({ id: 'tetsunoshiki', name: '鉄の式', type: 'power', rarity: 'uncommon', element: 'metal', cost: 2, target: 'none',
    params: { s: 1 }, effects: [{ op: 'applyPower', power: 'tetsu', amount: P('s') }],
    upgrade: { cost: 1 }, text: 'ターン開始時、気+{s}' }),
  card({ id: 'kasha', name: '火車', type: 'attack', rarity: 'uncommon', element: 'fire', cost: 'X', target: 'randomEnemy',
    params: { d: 7 }, effects: [{ op: 'damage', amount: P('d'), times: { add: [{ ref: 'x' }, { if: CH, then: 1, else: 0 }] } }],
    upgrade: { params: { d: 9 } }, text: 'ランダムな敵に{d:dmg}ダメージ×X回。連：回数+1' }),
  card({ id: 'gokanoshiki', name: '業火の式', type: 'power', rarity: 'uncommon', element: 'fire', cost: 1, target: 'none',
    params: { d: 3 }, effects: [{ op: 'applyPower', power: 'goka', amount: P('d') }],
    upgrade: { params: { d: 4 } }, text: '敵に綻を与えるたび、その敵に{d}ダメージ' }),
  card({ id: 'yamanoshiki', name: '山の式', type: 'power', rarity: 'uncommon', element: 'earth', cost: 1, target: 'none',
    params: { b: 3, bc: 5 }, effects: [{ op: 'applyPower', power: 'yama', amount: P('b') }, ifChained({ op: 'block', amount: P('bc'), target: 'player' })],
    upgrade: { params: { b: 4, bc: 7 } }, text: 'ターン終了時、結界{b}。連：使ったときに結界{bc:blk}' }),
  card({ id: 'kenrou', name: '堅牢', type: 'skill', rarity: 'uncommon', element: 'earth', cost: 2, target: 'self',
    params: { b: 15, s: 1 }, effects: [{ op: 'block', amount: P('b') }, ifChained({ op: 'applyStatus', status: 'dex', amount: P('s'), target: 'player' })],
    upgrade: { params: { b: 20 } }, text: '結界{b:blk}。連：この戦闘の間、堅+{s}' }),
  card({ id: 'kodamanoshiki', name: '木霊の式', type: 'power', rarity: 'uncommon', element: 'wood', cost: 1, target: 'none',
    params: { n: 1 }, effects: [{ op: 'applyPower', power: 'kodama', amount: P('n') }],
    upgrade: { cost: 0 }, text: '連が出るたびに{n}枚引く（1ターン2回まで）' }),
  card({ id: 'fushoku', name: '腐蝕', type: 'skill', rarity: 'uncommon', element: 'wood', cost: 1, target: 'enemy', keywords: ['exhaust'],
    params: {}, effects: [{ op: 'applyStatus', status: 'poison', amount: { status: 'poison', of: 'target' } }, ifChained({ op: 'cancelExhaust' })],
    upgrade: { cost: 0 }, text: '敵1体の祟を2倍にする。連：祓を外す' }),
  card({ id: 'shionomichihiki', name: '潮の満ち引き', type: 'skill', rarity: 'uncommon', element: 'water', cost: 0, target: 'none',
    params: { n: 0, e: 1 },
    effects: [
      { op: 'moveCards', from: 'hand', to: 'discard', count: 'all' },
      { op: 'draw', count: { add: [{ ref: 'lastCount' }, P('n')] } },
      ifChained({ op: 'gainEnergy', amount: P('e') }),
    ],
    upgrade: { params: { n: 1 }, text: '手札をすべて捨て、同じ枚数＋{n}枚を引く。連：霊力{e}を得る' },
    text: '手札をすべて捨て、同じ枚数を引く。連：霊力{e}を得る' }),
  card({ id: 'amagoi', name: '雨乞い', type: 'skill', rarity: 'uncommon', element: 'water', cost: 1, target: 'none',
    params: { e: 2 },
    effects: [{ op: 'gainEnergy', amount: P('e') }, { op: 'if', cond: CH, then: [], else: [{ op: 'addCard', card: 'kegare', to: 'discard' }] }],
    upgrade: { params: { e: 3 } }, text: '霊力{e}を得る。穢れ1枚を捨て札に加える。連：穢れを加えない' }),
  card({ id: 'migawari', name: '身代わり人形', type: 'skill', rarity: 'uncommon', element: null, cost: 1, target: 'self', keywords: ['ethereal'],
    params: { b: 10 }, effects: [{ op: 'block', amount: P('b') }],
    upgrade: { params: { b: 14 } }, text: '結界{b:blk}' }),

  // ---- 秘 ----
  // R1 五行循環: custom にせず moveCards（属性フィルタ）を5つ並べて表した（未決事項3の判断）
  card({ id: 'gogyoujunkan', name: '五行循環', type: 'skill', rarity: 'rare', element: null, cost: 1, target: 'none', keywords: ['exhaust'],
    params: {}, effects: (['wood', 'fire', 'earth', 'metal', 'water'] as const).map((el) => ({ op: 'moveCards', from: 'draw', to: 'hand', filter: { element: el }, count: 1, choose: 'random' }) as Effect),
    upgrade: { cost: 0 }, text: '山札から属性の異なる札を最大5枚（各属性1枚）手札に加える' }),
  card({ id: 'hyakkigiri', name: '百鬼斬り', type: 'attack', rarity: 'rare', element: 'metal', cost: 3, target: 'allEnemies',
    params: { d: 20, v: 2 }, effects: [{ op: 'damage', amount: P('d') }, ifChained({ op: 'applyStatus', status: 'vuln', amount: P('v') })],
    upgrade: { params: { d: 26 } }, text: '全体に{d:dmg}ダメージ。連：全体に綻{v}' }),
  card({ id: 'rekkanoshiki', name: '烈火の式', type: 'power', rarity: 'rare', element: 'fire', cost: 2, target: 'none',
    params: { d: 5 }, effects: [{ op: 'applyPower', power: 'rekka', amount: P('d') }],
    upgrade: { params: { d: 7 } }, text: 'ターン終了時、全体に綻1と{d}ダメージ' }),
  card({ id: 'fudoukekkai', name: '不動結界', type: 'power', rarity: 'rare', element: 'earth', cost: 2, target: 'none',
    params: {}, effects: [{ op: 'applyPower', power: 'fudou', amount: 1 }],
    upgrade: { cost: 1 }, text: '結界がターン開始時に0に戻らなくなる' }),
  card({ id: 'sennenjunoshiki', name: '千年樹の式', type: 'power', rarity: 'rare', element: 'wood', cost: 2, target: 'none',
    params: { p: 2 }, effects: [{ op: 'applyPower', power: 'sennen', amount: P('p') }],
    upgrade: { params: { p: 3 } }, text: 'ターン開始時、全体に祟{p}、1枚引く' }),
  card({ id: 'sakamakuuzu', name: '逆巻く渦', type: 'skill', rarity: 'rare', element: 'water', cost: 1, target: 'none', keywords: ['exhaust'],
    params: { n: 2, nc: 3 }, effects: [{ op: 'moveCards', from: 'discard', to: 'hand', count: ch('n', 'nc'), choose: 'player', setCostZero: true }],
    upgrade: { cost: 0 }, text: '捨て札から札を{n}枚選んで手札に戻し、このターンそのコストを0にする。連：{nc}枚' }),

  // ---- 穢（40種の外） ----
  card({ id: 'kegare', name: '穢れ', type: 'curse', rarity: 'special', element: null, cost: null, target: 'none', keywords: ['unplayable'],
    params: {}, effects: [], upgrade: {}, text: '使用不可' }),
  card({ id: 'tatarime', name: '祟り目', type: 'curse', rarity: 'special', element: null, cost: null, target: 'none', keywords: ['unplayable'],
    params: { h: 2 }, effects: [], upgrade: {}, text: '使用不可。引いたとき HP を{h}失う',
    triggers: [{ on: 'cardDrawn', filter: { eventCardIsSelf: true }, effects: [{ op: 'loseHp', amount: P('h'), target: 'player' }] }] }),
];

export const CARDS: Record<string, CardDef> = Object.fromEntries(CARD_LIST.map((c) => [c.id, c]));
export const PLAYABLE_POOL = CARD_LIST.filter((c) => c.rarity === 'common' || c.rarity === 'uncommon' || c.rarity === 'rare');

export const STARTER_DECK: string[] = ['uchifu', 'uchifu', 'uchifu', 'uchifu', 'mamorifu', 'mamorifu', 'mamorifu', 'mamorifu', 'hidane', 'wakaba'];

/** 強化を反映した定義を返す */
export function cardView(defId: string, upgraded: boolean): CardDef {
  const def = CARDS[defId];
  if (!upgraded) return def;
  const up = def.upgrade;
  let keywords = [...def.keywords, ...(up.addKeywords ?? [])];
  if (up.removeKeywords) keywords = keywords.filter((k) => !up.removeKeywords!.includes(k));
  return {
    ...def,
    name: def.name + '＋',
    cost: up.cost !== undefined ? up.cost : def.cost,
    params: { ...def.params, ...(up.params ?? {}) },
    keywords,
    text: up.text ?? def.text,
  };
}

export function canUpgrade(defId: string): boolean {
  const d = CARDS[defId];
  return d.type !== 'curse';
}
