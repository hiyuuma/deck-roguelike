// 7.6 イベント5種。選択肢と結果の数値は DESIGN.md の表が正本。本文と結果の文章は Phase 2 で書いた。
import type { EventDef } from '../model/types';

const LEAVE = { label: '立ち去る', outcomes: [{ weight: 1, text: '関わらずに先へ進んだ。', effects: [] }] };

export const EVENT_LIST: EventDef[] = [
  { id: 'mayoigo', title: '迷い子の霊',
    body: '階段の踊り場で、小さな霊が膝を抱えてすすり泣いている。灯が近づくと、霊は顔を上げないまま袖をつかんだ。',
    choices: [
      { label: '成仏させる（HP−6、デッキから札1枚を除去）', outcomes: [{ weight: 1,
        text: '経を唱えると、霊は淡い光になって消えた。体の芯がまだ冷えている。',
        effects: [{ op: 'loseHp', amount: 6 }, { op: 'chooseDeckCards', action: 'remove', count: 1 }] }] },
      { label: '取り込む（最大 HP+6、穢れ1枚を得る）', outcomes: [{ weight: 1,
        text: '霊は灯の影に溶け込んだ。力が満ちると同時に、胸の奥に重いものが残った。',
        effects: [{ op: 'gainMaxHp', amount: 6 }, { op: 'addCardToDeck', card: 'kegare' }] }] },
      { label: '立ち去る', outcomes: [{ weight: 1, text: '灯は袖をそっとほどき、先へ進んだ。', effects: [] }] },
    ] },
  { id: 'saisenbako', title: '苔むした賽銭箱',
    body: '誰もいない祠の前に、苔に覆われた賽銭箱が置かれている。箱の奥で何かが鈍く光った。',
    choices: [
      { label: '50銭を納める', condition: { goldAtLeast: 50 }, disabledLabel: '50銭を納める（銭が足りない）', outcomes: [
        { weight: 50, text: '鈴が鳴り、箱の上に小さな品が現れた。', effects: [{ op: 'gainGold', amount: -50 }, { op: 'gainRelic', rarity: 'common' }] },
        { weight: 50, text: '銭は箱の底に落ちていった。何も起こらない。', effects: [{ op: 'gainGold', amount: -50 }] },
      ] },
      { label: '中身を盗む（銭+80、祟り目1枚を得る）', outcomes: [{ weight: 1,
        text: '箱をこじ開けると銭がこぼれ出た。背後で誰かが舌打ちした気がする。',
        effects: [{ op: 'gainGold', amount: 80 }, { op: 'addCardToDeck', card: 'tatarime' }] }] },
      LEAVE,
    ] },
  { id: 'furuido', title: '古井戸',
    body: '崩れかけた井戸の底から、かすかな風が吹き上げてくる。耳を澄ますと、誰かが呼ぶ声が聞こえる。',
    choices: [
      { label: '覗き込む（60%で秘の札を得る、40%で HP−10）', outcomes: [
        { weight: 60, text: '水面に古い札が三枚浮かんでいる。一枚だけ手が届きそうだ。', effects: [{ op: 'offerCards', rarity: 'rare', count: 3 }] },
        { weight: 40, text: '冷たい手に髪をつかまれ、井戸の縁に頭を打ちつけた。', effects: [{ op: 'loseHp', amount: 10 }] },
      ] },
      { label: '小石を落とす（銭+20）', outcomes: [{ weight: 1,
        text: '小石が水面を打つと、なぜか銭が何枚か浮かび上がってきた。', effects: [{ op: 'gainGold', amount: 20 }] }] },
      LEAVE,
    ] },
  { id: 'tanukichaya', title: '化け狸の茶屋',
    body: '塔の中に、なぜか茶屋がある。店番の娘は愛想よく笑っているが、着物の裾から太い尻尾がのぞいている。',
    choices: [
      { label: '茶を飲む（HP+15）', outcomes: [{ weight: 1,
        text: '温かい茶が体に染みわたる。お代はいらないそうだ。', effects: [{ op: 'heal', amount: 15 }] }] },
      { label: '札を取り替える（札1枚を同じレアリティの別の札に変える）', outcomes: [{ weight: 1,
        text: '娘は札を袖に隠し、別の札を差し出してにやりと笑った。', effects: [{ op: 'chooseDeckCards', action: 'transform', count: 1 }] }] },
      LEAVE,
    ] },
  { id: 'tsukumogami', title: '付喪神の鍛冶場',
    body: '古い金槌と鞴がひとりでに動いている。付喪神になった道具たちが、札を鍛えてやろうと言う。',
    choices: [
      { label: '銭で頼む（60銭、札2枚を強化）', condition: { goldAtLeast: 60 }, disabledLabel: '銭で頼む（銭が足りない）', outcomes: [{ weight: 1,
        text: '金槌の音が響き、札に新しい力が宿った。', effects: [{ op: 'gainGold', amount: -60 }, { op: 'chooseDeckCards', action: 'upgrade', count: 2 }] }] },
      { label: '血で頼む（HP−8、札1枚を強化）', outcomes: [{ weight: 1,
        text: '指先の血を一滴落とすと、鞴が大きく息を吐いた。', effects: [{ op: 'loseHp', amount: 8 }, { op: 'chooseDeckCards', action: 'upgrade', count: 1 }] }] },
      LEAVE,
    ] },
];

export const EVENTS: Record<string, EventDef> = Object.fromEntries(EVENT_LIST.map((e) => [e.id, e]));
