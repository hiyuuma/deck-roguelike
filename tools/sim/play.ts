// ボットで1ランを最後まで遊ぶ。テスト（ゴールデン実行）と集計ハーネスの両方から使う。
import { dispatch } from '../../src/core/engine';
import type { Command, GameState } from '../../src/core/model/types';
import { botRng, chooseCommand } from './bot';

export interface PlayResult { state: GameState; commands: Command[] }

export function playRun(seed: string, maxCommands = 5000): PlayResult {
  const rng = botRng(seed);
  const commands: Command[] = [{ type: 'NewRun', seed }];
  let state = dispatch(null, commands[0]).state;
  while (state.screen !== 'victory' && state.screen !== 'defeat') {
    if (commands.length > maxCommands) throw new Error(`コマンド数が上限を超えた: ${seed}`);
    const cmd = chooseCommand(state, rng);
    const r = dispatch(state, cmd);
    if (r.rejected) throw new Error(`ボットのコマンドが拒否された (${seed}): ${JSON.stringify(cmd)} → ${r.rejected} / screen=${state.screen}`);
    commands.push(cmd);
    state = r.state;
  }
  return { state, commands };
}
