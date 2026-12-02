import { RELICS } from '../../core/data/relics';
import type { GameState } from '../../core/model/types';
import { send } from '../store';
import { Card } from '../components/parts';

export function Reward({ s }: { s: GameState }) {
  const r = s.reward!;
  return (
    <div class="page">
      <h2>{r.kind === 'elite' ? '強敵を祓った' : '妖を祓った'}</h2>
      <ul class="loot">
        <li>銭 +{r.gold}</li>
        {r.relic && <li>レリック「{RELICS[r.relic].name}」を得た：{RELICS[r.relic].text}</li>}
      </ul>
      {!r.cardTaken ? (
        <>
          <h3>札を1枚写し取る</h3>
          <div class="card-grid">
            {r.cards.map((id, i) => <Card key={i} card={{ uid: `r${i}`, defId: id, upgraded: false }} onClick={() => send({ type: 'TakeRewardCard', index: i })} />)}
          </div>
          <div class="page-actions">
            <button type="button" class="btn" onClick={() => send({ type: 'SkipRewardCard' })}>札を取らない</button>
          </div>
        </>
      ) : <p class="muted">札の報酬は選び終えた。</p>}
      <div class="page-actions">
        <button type="button" class={`btn ${r.cardTaken ? 'btn-primary' : ''}`} onClick={() => send({ type: 'LeaveReward' })}>先へ進む</button>
      </div>
    </div>
  );
}
