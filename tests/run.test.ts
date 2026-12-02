// 7.7 完了条件2: 6種のノード（戦闘・強敵・休憩・商店・出来事・ボス）が機能する
import { describe, expect, it } from 'vitest';
import { setAutoFreeze } from 'immer';
import { dispatch } from '../src/core/engine';
import { availableNodes, newGame, restHealAmount } from '../src/core/run/run';
import type { Command, GameState, NodeType } from '../src/core/model/types';
import { CARDS } from '../src/core/data/cards';
import { BALANCE } from '../src/core/data/balance';
import { EVENTS } from '../src/core/data/events';

setAutoFreeze(false);

function ok(s: GameState, c: Command): GameState {
  const r = dispatch(s, c);
  if (r.rejected) throw new Error(`${JSON.stringify(c)} → ${r.rejected}`);
  return r.state;
}

/** 指定した種別のノードに立った状態を作る（マップ上の位置は 1階の先頭ノードを書き換える） */
function at(type: NodeType, seed = 'RUN', floor = 6): GameState {
  const s = newGame(seed);
  const from = availableNodes(s)[0];
  s.run.map.nodes['t'] = { id: 't', floor, col: from.col, type, next: [] };
  from.next = ['t'];
  s.run.nodeId = from.id;
  return ok(s, { type: 'ChooseNode', nodeId: 't' });
}

function killAll(s: GameState): GameState {
  for (const e of s.combat!.enemies) { e.hp = 1; e.block = 0; }
  s.combat!.hand.push({ uid: 'kill', defId: 'hyakkigiri', upgraded: false });
  s.combat!.player.energy = 3;
  return ok(s, { type: 'PlayCard', uid: 'kill' });
}

describe('ノード', () => {
  it('マップ: 1階のノードからしか始められず、辺のない先には進めない', () => {
    const s = newGame('MAP');
    expect(availableNodes(s).every((n) => n.floor === 1)).toBe(true);
    expect(dispatch(s, { type: 'ChooseNode', nodeId: 'boss' }).rejected).toBeTruthy();
  });

  it('戦闘: 勝つと銭（10〜20）と札3択の報酬、札を取ってマップへ戻る', () => {
    let s = at('battle', 'B', 2);
    expect(s.screen).toBe('combat');
    const gold = s.run.gold;
    s = killAll(s);
    expect(s.screen).toBe('reward');
    expect(s.reward!.cards).toHaveLength(3);
    expect(s.run.gold - gold).toBeGreaterThanOrEqual(10);
    expect(s.run.gold - gold).toBeLessThanOrEqual(20);
    const before = s.run.deck.length;
    s = ok(s, { type: 'TakeRewardCard', index: 0 });
    expect(s.run.deck).toHaveLength(before + 1);
    expect(dispatch(s, { type: 'TakeRewardCard', index: 1 }).rejected).toBeTruthy();
    s = ok(s, { type: 'LeaveReward' });
    expect(s.screen).toBe('map');
  });

  it('強敵: 強敵の遭遇が出て、報酬にレリックが付く', () => {
    let s = at('elite');
    expect(['ushioni', 'kageboushi', 'raijuu']).toContain(s.combat!.enemies[0].defId);
    s = killAll(s);
    expect(s.reward!.relic).toBeTruthy();
    expect(s.run.relics).toContain(s.reward!.relic);
    expect(s.run.gold).toBeGreaterThanOrEqual(BALANCE.startGold + 25);
  });

  it('古びた硯で札の報酬が4択になる', () => {
    let s = at('battle', 'S', 2);
    s.run.relics.push('furubitasuzuri');
    s = killAll(s);
    expect(s.reward!.cards).toHaveLength(4);
  });

  it('休憩: 休むと最大 HP の30%（火鉢で+15）回復、鍛えると札1枚を強化', () => {
    let s = at('rest');
    s.run.hp = 10;
    expect(restHealAmount(s)).toBe(21);
    s.run.relics.push('hibachi');
    expect(restHealAmount(s)).toBe(36);
    s = ok(s, { type: 'RestHeal' });
    expect(s.run.hp).toBe(46);
    expect(s.screen).toBe('map');
    let t = at('rest');
    t = ok(t, { type: 'RestUpgrade' });
    expect(t.pending?.kind).toBe('deckPick');
    const uid = t.run.deck[0].uid;
    t = ok(t, { type: 'ResolvePending', uids: [uid] });
    expect(t.run.deck[0].upgraded).toBe(true);
    expect(t.screen).toBe('map');
  });

  it('休憩: 鍛えるのを取り消すと休憩所に戻る', () => {
    let t = ok(at('rest'), { type: 'RestUpgrade' });
    t = ok(t, { type: 'ResolvePending', uids: [] });
    expect(t.screen).toBe('rest');
  });

  it('商店: 札5枚・レリック2つが並び、購入と除去（75銭、以後+25）ができる', () => {
    let s = at('shop');
    s.run.gold = 1000;
    const shop = s.shop!;
    expect(shop.cards).toHaveLength(5);
    expect(shop.relics).toHaveLength(2);
    for (const c of shop.cards) {
      const [lo, hi] = BALANCE.cardPrice[CARDS[c.defId].rarity];
      expect(c.price).toBeGreaterThanOrEqual(lo);
      expect(c.price).toBeLessThanOrEqual(hi);
    }
    s = ok(s, { type: 'ShopBuyCard', index: 0 });
    expect(s.run.gold).toBe(1000 - shop.cards[0].price);
    expect(dispatch(s, { type: 'ShopBuyCard', index: 0 }).rejected).toBeTruthy();
    const g = s.run.gold;
    s = ok(s, { type: 'ShopBuyRelic', index: 0 });
    expect(s.run.relics).toContain(shop.relics[0].id);
    expect(s.run.gold).toBe(g - shop.relics[0].price);
    const g2 = s.run.gold;
    const n = s.run.deck.length;
    s = ok(s, { type: 'ShopRemove' });
    s = ok(s, { type: 'ResolvePending', uids: [s.run.deck[0].uid] });
    expect(s.run.deck).toHaveLength(n - 1);
    expect(s.run.gold).toBe(g2 - 75);
    expect(s.run.removeCount).toBe(1);
    expect(dispatch(s, { type: 'ShopRemove' }).rejected).toBeTruthy();
    s = ok(s, { type: 'LeaveShop' });
    expect(s.screen).toBe('map');
  });

  it('商店: 銭が足りなければ買えない', () => {
    const s = at('shop');
    s.run.gold = 0;
    expect(dispatch(s, { type: 'ShopBuyCard', index: 0 }).rejected).toBeTruthy();
    expect(dispatch(s, { type: 'ShopRemove' }).rejected).toBeTruthy();
  });

  it('御神酒の徳利は取得時に最大 HP+10', () => {
    let s = at('shop');
    s.run.gold = 999;
    s.shop!.relics[0] = { id: 'omikinotokkuri', price: 150, sold: false };
    s = ok(s, { type: 'ShopBuyRelic', index: 0 });
    expect(s.run.maxHp).toBe(80);
  });

  it('ボス: 塔守・百骸を倒すと勝利画面', () => {
    let s = at('boss', 'BOSS', 15);
    expect(s.combat!.enemies[0].defId).toBe('hyakugai');
    expect(s.combat!.enemies[0].hp).toBe(250);
    s = killAll(s);
    expect(s.screen).toBe('victory');
    expect(s.run.stats.bossHpAfter).toBe(s.run.hp);
  });

  it('敗北: HP が0になると敗北画面', () => {
    const s = at('battle', 'D', 2);
    s.run.hp = 1;
    s.combat!.hand = [];
    let t = s;
    for (let i = 0; i < 10 && t.screen === 'combat'; i++) t = ok(t, { type: 'EndTurn' });
    expect(t.screen).toBe('defeat');
    expect(t.run.hp).toBe(0);
  });
});

describe('出来事（7.6）', () => {
  function atEvent(id: string, seed = 'EV'): GameState {
    const s = at('event', seed);
    s.event = { id, resultText: null, chosen: null };
    return s;
  }
  it('出来事ノードは未出現のイベントから選び、出尽くしたら戦闘になる', () => {
    const s = at('event');
    expect(s.screen).toBe('event');
    expect(s.run.seenEvents).toEqual([s.event!.id]);
    const t = newGame('EXHAUST');
    t.run.seenEvents = Object.keys(EVENTS);
    const node = availableNodes(t)[0];
    node.type = 'event';
    expect(ok(t, { type: 'ChooseNode', nodeId: node.id }).screen).toBe('combat');
  });
  it('迷い子の霊: 成仏させる → HP−6 と札1枚の除去（取り消し不可）', () => {
    let s = atEvent('mayoigo');
    const hp = s.run.hp, n = s.run.deck.length;
    s = ok(s, { type: 'EventChoose', index: 0 });
    expect(s.run.hp).toBe(hp - 6);
    expect(dispatch(s, { type: 'ResolvePending', uids: [] }).rejected).toBeTruthy();
    s = ok(s, { type: 'ResolvePending', uids: [s.run.deck[0].uid] });
    expect(s.run.deck).toHaveLength(n - 1);
    s = ok(s, { type: 'LeaveEvent' });
    expect(s.screen).toBe('map');
  });
  it('迷い子の霊: 取り込む → 最大 HP+6、穢れ1枚', () => {
    const s = ok(atEvent('mayoigo'), { type: 'EventChoose', index: 1 });
    expect(s.run.maxHp).toBe(76);
    expect(s.run.deck.some((c) => c.defId === 'kegare')).toBe(true);
  });
  it('賽銭箱: 銭が50未満なら納められない。盗むと銭+80と祟り目', () => {
    const s = atEvent('saisenbako');
    s.run.gold = 10;
    expect(dispatch(s, { type: 'EventChoose', index: 0 }).rejected).toBeTruthy();
    const t = ok(s, { type: 'EventChoose', index: 1 });
    expect(t.run.gold).toBe(90);
    expect(t.run.deck.some((c) => c.defId === 'tatarime')).toBe(true);
  });
  it('賽銭箱: 納めると50銭減り、半々で並のレリック', () => {
    let got = 0;
    for (let i = 0; i < 40; i++) {
      const s = ok(atEvent('saisenbako', `SB${i}`), { type: 'EventChoose', index: 0 });
      expect(s.run.gold).toBe(50);
      if (s.run.relics.length > 1) got++;
    }
    expect(got).toBeGreaterThan(8);
    expect(got).toBeLessThan(32);
  });
  it('古井戸: 覗き込むと秘の札3枚から1枚を選ぶか、HP−10', () => {
    let offers = 0;
    for (let i = 0; i < 20; i++) {
      let s = ok(atEvent('furuido', `FI${i}`), { type: 'EventChoose', index: 0 });
      if (s.pending?.kind === 'offer') {
        offers++;
        expect(s.pending.cards.every((id) => CARDS[id].rarity === 'rare')).toBe(true);
        const pick = s.pending.cards[0];
        s = ok(s, { type: 'ResolvePending', uids: [pick] });
        expect(s.run.deck.some((c) => c.defId === pick)).toBe(true);
      } else expect(s.run.hp).toBe(60);
    }
    expect(offers).toBeGreaterThan(5);
  });
  it('化け狸の茶屋: 札を取り替えると同じレアリティの別の札になる', () => {
    let s = ok(atEvent('tanukichaya'), { type: 'EventChoose', index: 1 });
    const target = s.run.deck.find((c) => c.defId === 'uchifu')!;
    s = ok(s, { type: 'ResolvePending', uids: [target.uid] });
    const after = s.run.deck.find((c) => c.uid === target.uid)!;
    expect(after.defId).not.toBe('uchifu');
    expect(CARDS[after.defId].rarity).toBe('starter');
  });
  it('付喪神の鍛冶場: 60銭で札2枚を強化、血で頼むと HP−8 で1枚', () => {
    let s = ok(atEvent('tsukumogami'), { type: 'EventChoose', index: 0 });
    expect(s.run.gold).toBe(40);
    s = ok(s, { type: 'ResolvePending', uids: [s.run.deck[0].uid, s.run.deck[1].uid] });
    expect(s.run.deck.filter((c) => c.upgraded)).toHaveLength(2);
    const t = ok(atEvent('tsukumogami'), { type: 'EventChoose', index: 1 });
    expect(t.run.hp).toBe(62);
  });
  it('戦闘外で HP が0になっても敗北', () => {
    const s = atEvent('tsukumogami');
    s.run.hp = 5;
    expect(ok(s, { type: 'EventChoose', index: 1 }).screen).toBe('defeat');
  });
});

describe('戦闘開始', () => {
  it('初期デッキ10枚で5枚引き、霊力3、HP70', () => {
    const s = at('battle', 'START', 1);
    expect(s.combat!.hand).toHaveLength(5);
    expect(s.combat!.player.energy).toBe(3);
    expect(s.run.hp).toBe(70);
    expect(s.combat!.round).toBe(1);
    expect(s.combat!.enemies.every((e) => e.intent)).toBe(true);
  });
  it('序盤（1〜4階）は序盤の遭遇、同じ組み合わせは2戦続かない', () => {
    for (let i = 0; i < 30; i++) {
      const s = newGame(`ENC${i}`);
      const from = availableNodes(s)[0];
      s.run.map.nodes['t'] = { id: 't', floor: 3, col: from.col, type: 'battle', next: [] };
      from.next = ['t'];
      s.run.nodeId = from.id;
      s.run.lastEncounter = 'e_kooni';
      const t = ok(s, { type: 'ChooseNode', nodeId: 't' });
      expect(['e_onibi2', 'e_karakasa', 'e_nezumi3']).toContain(t.combat!.encounterId);
    }
    const mid = at('battle', 'MID', 8);
    expect(['m_kappa', 'm_hitotsume', 'm_chouchin', 'm_kooni_karakasa', 'm_onibi2_nezumi']).toContain(mid.combat!.encounterId);
  });
});
