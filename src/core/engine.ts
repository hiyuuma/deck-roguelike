// 8.1 dispatch(state, command) → { state, events }。同じ状態に同じコマンドを渡せば常に同じ結果になる。
import { produce } from 'immer';
import type { Command, GameEvent, GameState } from './model/types';
import { canPlay, endTurn, makeEng, playCard, resolveCombatPick } from './combat/engine';
import {
  afterCombatCommand, applyDeckPick, availableNodes, backToMap, chooseNode, deckPickCandidates, eventChoose, grantRelic, newGame,
  removePrice, restHeal, runCondOk, runRunQueue, takeRewardCard, upgradableUids,
} from './run/run';
import { EVENTS } from './data/events';

export interface DispatchResult { state: GameState; events: GameEvent[]; rejected?: string }

class Reject extends Error {}
const reject = (why: string): never => { throw new Reject(why); };

export function dispatch(state: GameState | null, cmd: Command): DispatchResult {
  if (cmd.type === 'NewRun') {
    const s = newGame(cmd.seed);
    s.log.push({ c: cmd });
    return { state: s, events: [{ type: 'newRun', seed: cmd.seed }] };
  }
  if (!state) return { state: state as unknown as GameState, events: [], rejected: 'ランがない' };
  const events: GameEvent[] = [];
  try {
    const next = produce(state, (draft) => {
      apply(draft as GameState, cmd, events);
      (draft as GameState).log.push({ c: cmd });
    });
    return { state: next, events };
  } catch (e) {
    if (e instanceof Reject) return { state, events: [{ type: 'rejected', reason: e.message }], rejected: e.message };
    throw e;
  }
}

function apply(s: GameState, cmd: Command, out: GameEvent[]): void {
  const eng = makeEng(s, out);
  const p = s.pending;
  if (cmd.type === 'ResolvePending') {
    if (!p) reject('選択待ちではない');
    const uniq = new Set(cmd.uids);
    if (uniq.size !== cmd.uids.length) reject('同じ札を2回選んだ');
    if (p!.kind === 'combatPick') {
      if (cmd.uids.length !== p!.count || cmd.uids.some((u) => !p!.uids.includes(u))) reject('選択が不正');
      resolveCombatPick(eng, cmd.uids);
      afterCombatCommand(eng);
    } else if (p!.kind === 'deckPick') {
      const cancellable = p!.source !== 'event';
      const ok = (cmd.uids.length === p!.count || (cancellable && cmd.uids.length === 0)) && cmd.uids.every((u) => p!.uids.includes(u));
      if (!ok) reject('選択が不正');
      applyDeckPick(eng, cmd.uids);
    } else {
      if (cmd.uids.length > 1 || cmd.uids.some((u) => !p!.cards.includes(u))) reject('選択が不正');
      s.pending = undefined;
      if (cmd.uids[0]) {
        s.run.deck.push({ uid: `c${s.run.nextUid++}`, defId: cmd.uids[0], upgraded: false });
        out.push({ type: 'cardGained', defId: cmd.uids[0] });
      }
      runRunQueue(eng);
    }
    return;
  }
  if (p) reject('選択待ち');
  if (cmd.type === 'Abandon') {
    if (s.screen === 'victory' || s.screen === 'defeat') reject('ランは終わっている');
    s.screen = 'defeat';
    return;
  }
  switch (s.screen) {
    case 'map': {
      if (cmd.type !== 'ChooseNode') return reject('マップ画面のコマンドではない');
      if (!availableNodes(s).some((n) => n.id === cmd.nodeId)) reject('そのノードには進めない');
      chooseNode(eng, cmd.nodeId);
      return;
    }
    case 'combat': {
      if (cmd.type === 'PlayCard') {
        const why = canPlay(s, cmd.uid, cmd.target);
        if (why) reject(why);
        playCard(eng, cmd.uid, cmd.target);
      } else if (cmd.type === 'EndTurn') {
        const c = s.combat!;
        if (c.result || c.phase !== 'player') reject('行動フェイズではない');
        endTurn(eng);
      } else reject('戦闘画面のコマンドではない');
      afterCombatCommand(eng);
      return;
    }
    case 'reward': {
      const r = s.reward!;
      if (cmd.type === 'TakeRewardCard') {
        if (r.cardTaken || !r.cards[cmd.index]) reject('選べない');
        takeRewardCard(eng, cmd.index);
      } else if (cmd.type === 'SkipRewardCard') {
        if (r.cardTaken) reject('選択済み');
        r.cardTaken = true;
      } else if (cmd.type === 'LeaveReward') backToMap(s);
      else reject('報酬画面のコマンドではない');
      return;
    }
    case 'rest': {
      if (cmd.type === 'RestHeal') restHeal(eng);
      else if (cmd.type === 'RestUpgrade') {
        const uids = upgradableUids(s);
        if (!uids.length) reject('強化できる札がない');
        s.pending = { kind: 'deckPick', action: 'upgrade', uids, count: 1, title: '強化する札を1枚選ぶ', source: 'rest' };
      } else if (cmd.type === 'LeaveRest') backToMap(s);
      else reject('休憩所のコマンドではない');
      return;
    }
    case 'shop': {
      const shop = s.shop!;
      if (cmd.type === 'ShopBuyCard') {
        const item = shop.cards[cmd.index];
        if (!item || item.sold || s.run.gold < item.price) reject('買えない');
        s.run.gold -= item.price;
        item.sold = true;
        s.run.deck.push({ uid: `c${s.run.nextUid++}`, defId: item.defId, upgraded: false });
        out.push({ type: 'cardGained', defId: item.defId });
      } else if (cmd.type === 'ShopBuyRelic') {
        const item = shop.relics[cmd.index];
        if (!item || item.sold || s.run.gold < item.price) reject('買えない');
        s.run.gold -= item.price;
        item.sold = true;
        grantRelic(eng, item.id);
      } else if (cmd.type === 'ShopRemove') {
        if (shop.removeUsed || s.run.gold < removePrice(s) || s.run.deck.length === 0) reject('除去できない');
        s.pending = { kind: 'deckPick', action: 'remove', uids: deckPickCandidates(s, 'remove'), count: 1, title: '除去する札を1枚選ぶ', source: 'shop' };
      } else if (cmd.type === 'LeaveShop') backToMap(s);
      else reject('商店のコマンドではない');
      return;
    }
    case 'event': {
      const ev = s.event!;
      if (cmd.type === 'EventChoose') {
        if (ev.chosen !== null) reject('選択済み');
        const choice = EVENTS[ev.id].choices[cmd.index];
        if (!choice || !runCondOk(s, choice.condition)) reject('選べない');
        eventChoose(eng, cmd.index);
      } else if (cmd.type === 'LeaveEvent') {
        if (ev.chosen === null) reject('まだ選んでいない');
        backToMap(s);
      } else reject('出来事のコマンドではない');
      return;
    }
    default:
      reject('ランは終わっている');
  }
}

/** 画面などから参照する「今受け付けるコマンド」の判定に使う */
export { canPlay };
