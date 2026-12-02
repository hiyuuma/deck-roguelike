import { restHealAmount, upgradableUids } from '../../core/run/run';
import type { GameState } from '../../core/model/types';
import { send } from '../store';

export function Rest({ s }: { s: GameState }) {
  const heal = Math.min(restHealAmount(s), s.run.maxHp - s.run.hp);
  const canUp = upgradableUids(s).length > 0;
  return (
    <div class="page">
      <h2>休憩所</h2>
      <p>結界の張られた小部屋に、まだ温かい炭が残っている。</p>
      <div class="choice-list">
        <button type="button" class="btn btn-choice" onClick={() => send({ type: 'RestHeal' })}>
          休む<span class="btn-sub">HP を {restHealAmount(s)} 回復する（今は +{heal}）</span>
        </button>
        <button type="button" class="btn btn-choice" disabled={!canUp} onClick={() => send({ type: 'RestUpgrade' })}>
          鍛える<span class="btn-sub">{canUp ? '札を1枚選んで強化する' : '強化できる札がない'}</span>
        </button>
      </div>
      <div class="page-actions">
        <button type="button" class="btn btn-ghost" onClick={() => send({ type: 'LeaveRest' })}>何もせずに進む</button>
      </div>
    </div>
  );
}
