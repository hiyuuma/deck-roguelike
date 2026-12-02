// 9.5 シード再現性のテスト
import { describe, expect, it } from 'vitest';
import { setAutoFreeze } from 'immer';
import { dispatch } from '../src/core/engine';
import { playRun } from '../tools/sim/play';
import { botRng, chooseCommand } from '../tools/sim/bot';
import { cyrb128 } from '../src/core/rng';
import { deserialize, serialize } from '../src/core/save/save';
import type { Command, GameState } from '../src/core/model/types';
import { availableNodes } from '../src/core/run/run';

setAutoFreeze(false);

function replay(commands: Command[], reloadAt: Set<number> = new Set()): GameState {
  let s: GameState | null = null;
  commands.forEach((c, i) => {
    if (s && reloadAt.has(i)) s = deserialize(serialize(s, 0));
    const r = dispatch(s, c);
    if (r.rejected) throw new Error(`拒否: ${r.rejected}`);
    s = r.state;
  });
  return s!;
}

describe('シード再現性（9.5）', () => {
  it('1. 同じシードと同じコマンド列から、完全に同じ最終状態ができる', () => {
    const a = playRun('REPRO-1');
    const b = replay(a.commands);
    expect(b).toEqual(a.state);
    expect(playRun('REPRO-1').state).toEqual(a.state);
  });

  it('2. 途中で JSON にして読み込み直しても最終状態が一致する', () => {
    for (const seed of ['REPRO-2', 'REPRO-3', 'REPRO-4']) {
      const a = playRun(seed);
      const n = a.commands.length;
      const points = new Set<number>();
      for (let i = 1; i < n; i += Math.max(1, Math.floor(n / 23))) points.add(i);
      expect(replay(a.commands, points)).toEqual(a.state);
    }
  });

  it('3. 戦闘中の行動を変えても、報酬・次の階の敵・マップは変わらない（ストリーム分離）', () => {
    const seed = 'STREAM';
    const start = dispatch(null, { type: 'NewRun', seed }).state;
    const node = availableNodes(start)[0].id;
    const fight = (passFirstTurn: boolean) => {
      const rng = botRng(seed);
      let s = dispatch(start, { type: 'ChooseNode', nodeId: node }).state;
      if (passFirstTurn) s = dispatch(s, { type: 'EndTurn' }).state;
      while (s.screen === 'combat') s = dispatch(s, chooseCommand(s, rng)).state;
      return s;
    };
    const a = fight(false);
    const b = fight(true);
    expect(a.screen).toBe('reward');
    expect(b.screen).toBe('reward');
    expect(a.run.hp).not.toBe(b.run.hp); // 戦い方は確かに違う
    expect(b.reward).toEqual(a.reward);
    expect(b.run.map).toEqual(a.run.map);
    const next = (s: GameState) => {
      let t = dispatch(s, { type: 'SkipRewardCard' }).state;
      t = dispatch(t, { type: 'LeaveReward' }).state;
      return dispatch(t, { type: 'ChooseNode', nodeId: availableNodes(t)[0].id }).state;
    };
    const na = next(a), nb = next(b);
    expect(nb.screen).toBe(na.screen);
    if (na.combat) expect(nb.combat!.enemies.map((e) => [e.defId, e.hp])).toEqual(na.combat.enemies.map((e) => [e.defId, e.hp]));
  });

  it('4. ゴールデン実行: 固定シードの自動プレイ1ランの最終状態ハッシュ', () => {
    // 乱数の消費順を意図して変えたときは、理由をコミットメッセージに書いてスナップショットを更新する
    const a = playRun('GOLDEN');
    const hash = cyrb128(JSON.stringify(a.state)).map((x) => x.toString(16).padStart(8, '0')).join('');
    expect({ screen: a.state.screen, floor: a.state.run.floor, hp: a.state.run.hp, commands: a.commands.length, hash }).toMatchSnapshot();
  });
});
