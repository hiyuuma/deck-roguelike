// 9.3 プロパティテスト（不変条件）: ランダムなデッキ・盤面・合法なコマンド列で、各コマンドの後に不変条件を確かめる
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { setAutoFreeze } from 'immer';
import { dispatch } from '../src/core/engine';
import { newGame } from '../src/core/run/run';
import { makeEng, startCombat, canPlay } from '../src/core/combat/engine';
import { CARD_LIST } from '../src/core/data/cards';
import { ENCOUNTERS } from '../src/core/data/enemies';
import type { Command, GameState } from '../src/core/model/types';

setAutoFreeze(false);

const POOL = CARD_LIST.filter((c) => c.type !== 'curse').map((c) => c.id).concat(['kegare', 'tatarime']);
const ALL_ENC = [...ENCOUNTERS.early, ...ENCOUNTERS.mid, ...ENCOUNTERS.elite, ...ENCOUNTERS.boss];

function legalCommands(s: GameState): Command[] {
  const c = s.combat!;
  if (s.pending?.kind === 'combatPick') {
    const p = s.pending;
    return [{ type: 'ResolvePending', uids: p.uids.slice(0, p.count) }, { type: 'ResolvePending', uids: p.uids.slice(-p.count) }];
  }
  const out: Command[] = [{ type: 'EndTurn' }];
  for (const card of c.hand) {
    for (const e of c.enemies) if (!canPlay(s, card.uid, e.uid)) out.push({ type: 'PlayCard', uid: card.uid, target: e.uid });
    if (!canPlay(s, card.uid)) out.push({ type: 'PlayCard', uid: card.uid });
  }
  return out;
}

function cardCount(s: GameState): number {
  const c = s.combat!;
  return c.hand.length + c.draw.length + c.discard.length + c.exhaust.length + c.limbo.length + c.powerCards.length;
}

describe('不変条件（9.3）', () => {
  it('札の保存・数値の範囲・アクション上限・不正コマンドの拒否', () => {
    fc.assert(fc.property(
      fc.array(fc.tuple(fc.constantFrom(...POOL), fc.boolean()), { minLength: 5, maxLength: 22 }),
      fc.constantFrom(...ALL_ENC),
      fc.array(fc.nat(), { minLength: 10, maxLength: 120 }),
      fc.string({ maxLength: 6 }),
      (deck, enc, choices, seed) => {
        const s0 = newGame(`prop-${seed}`);
        s0.run.deck = deck.map(([defId, upgraded], i) => ({ uid: `d${i}`, defId, upgraded }));
        s0.screen = 'combat';
        s0.run.floor = 7;
        s0.run.hp = 999; s0.run.maxHp = 999; // 長く戦えるように
        startCombat(makeEng(s0, []), 'normal', enc.id, enc.enemies, 7);
        let s: GameState = s0;
        const initial = s.run.deck.length;
        for (const k of choices) {
          if (!s.combat || s.screen !== 'combat') break;
          // 4. 不正なコマンドは拒否され、状態が変わらない
          const bad: Command[] = [{ type: 'PlayCard', uid: 'no-such-card' }, { type: 'LeaveShop' }, { type: 'ChooseNode', nodeId: 'boss' }];
          const rb = dispatch(s, bad[k % bad.length]);
          expect(rb.rejected).toBeTruthy();
          expect(rb.state).toBe(s);
          const unaffordable = s.combat.hand.find((x) => { const why = canPlay(s, x.uid, s.combat!.enemies.find((e) => e.alive)?.uid); return why === '霊力が足りない'; });
          if (unaffordable && !s.pending) expect(dispatch(s, { type: 'PlayCard', uid: unaffordable.uid, target: s.combat.enemies.find((e) => e.alive)?.uid }).state).toBe(s);

          const cmds = legalCommands(s);
          const r = dispatch(s, cmds[k % cmds.length]); // 3. 上限超過は例外になりテストが落ちる
          expect(r.rejected).toBeUndefined();
          s = r.state;
          if (!s.combat) break;
          const c = s.combat;
          // 1. 札の保存
          expect(cardCount(s)).toBe(initial + c.generated);
          // 2. 数値の範囲
          expect(s.run.hp).toBeGreaterThanOrEqual(0);
          expect(s.run.hp).toBeLessThanOrEqual(s.run.maxHp);
          expect(c.player.energy).toBeGreaterThanOrEqual(0);
          expect(c.player.block).toBeGreaterThanOrEqual(0);
          expect(c.hand.length).toBeLessThanOrEqual(10);
          for (const e of c.enemies) {
            expect(e.hp).toBeGreaterThanOrEqual(0);
            expect(e.hp).toBeLessThanOrEqual(e.maxHp);
            expect(e.block).toBeGreaterThanOrEqual(0);
          }
          if (!s.pending) expect(c.limbo).toHaveLength(0);
        }
      },
    ), { numRuns: 300 });
  });
});
