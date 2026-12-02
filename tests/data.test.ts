// 9.6 データの検証と 7.3〜7.6 の件数
import { describe, expect, it } from 'vitest';
import { validateData } from '../src/core/validate';
import { CARD_LIST, cardView } from '../src/core/data/cards';
import { ENEMY_LIST } from '../src/core/data/enemies';
import { RELIC_LIST } from '../src/core/data/relics';
import { EVENT_LIST } from '../src/core/data/events';
import { intentKindsOfMove } from '../src/core/ai/intent';
import { CUSTOM_HANDLERS } from '../src/core/effects/custom';
import { cardText } from '../src/core/text';
import { newGame } from '../src/core/run/run';

describe('定義データ', () => {
  it('検証エラーがない（ID 重複、参照先、説明文の差し込み、op の文脈、AiSpec）', () => {
    expect(validateData()).toEqual([]);
  });
  it('札40種（基本4＋並18＋良12＋秘6）と穢2種', () => {
    const by = (r: string) => CARD_LIST.filter((c) => c.rarity === r).length;
    expect([by('starter'), by('common'), by('uncommon'), by('rare')]).toEqual([4, 18, 12, 6]);
    expect(CARD_LIST.filter((c) => c.type === 'curse').map((c) => c.name)).toEqual(['穢れ', '祟り目']);
  });
  it('属性の内訳は 金7・火7・土7・木7・水7・無5', () => {
    const pool = CARD_LIST.filter((c) => c.type !== 'curse');
    const n = (el: string | null) => pool.filter((c) => c.element === el).length;
    expect([n('metal'), n('fire'), n('earth'), n('wood'), n('water'), n(null)]).toEqual([7, 7, 7, 7, 7, 5]);
  });
  it('全40種に強化版があり、強化で何かが変わる', () => {
    for (const c of CARD_LIST.filter((x) => x.type !== 'curse')) {
      expect(JSON.stringify(cardView(c.id, true)), c.id).not.toBe(JSON.stringify({ ...cardView(c.id, false), name: c.name + '＋' }));
    }
  });
  it('敵は通常7＋強敵3＋ボス1、レリック10、イベント5', () => {
    expect(ENEMY_LIST.filter((e) => !e.boss)).toHaveLength(10);
    expect(ENEMY_LIST.filter((e) => e.boss).map((e) => e.name)).toEqual(['塔守・百骸']);
    expect(RELIC_LIST).toHaveLength(10);
    expect(EVENT_LIST).toHaveLength(5);
  });
  it('custom ハンドラは0〜2個（3.4 の目標）', () => {
    expect(Object.keys(CUSTOM_HANDLERS).length).toBeLessThanOrEqual(2);
  });
  it('全敵・全行動の予告の種類（自動導出）のスナップショット', () => {
    const table = Object.fromEntries(ENEMY_LIST.map((e) => [e.id, Object.fromEntries(Object.entries(e.moves).map(([k, m]) => [k, intentKindsOfMove(m).join('+')]))]));
    expect(table).toMatchSnapshot();
  });
  it('全札の説明文（強化前後）が差し込みを解決できる', () => {
    const s = newGame('text');
    for (const c of CARD_LIST) for (const up of [false, true]) {
      const t = cardText(s, { uid: 'x', defId: c.id, upgraded: up }).map((p) => p.text).join('');
      expect(t, c.id).not.toMatch(/[{}]/);
    }
  });
});
