import type { GameState } from '../../core/model/types';
import { toTitle } from '../store';

export function RunEnd({ s }: { s: GameState }) {
  const win = s.screen === 'victory';
  const r = s.run;
  const fights = r.stats.turnsByCombat.length;
  const dmg = Object.values(r.stats.damageTakenByFloor).reduce((a, b) => a + b, 0);
  return (
    <div class={`page run-end ${win ? 'win' : 'lose'}`}>
      <div class="end-mark" aria-hidden="true">{win ? '封' : '散'}</div>
      <h2>{win ? '塔守を封じた' : '灯は力尽きた'}</h2>
      <p>{win ? '百骸の骨が崩れ落ち、逆月塔の第一の階層に静けさが戻った。' : `${r.floor}階で札が尽きた。師の数珠だけが、冷たい床に転がっている。`}</p>
      <dl class="end-stats">
        <dt>到達</dt><dd>{r.floor}階</dd>
        <dt>残りHP</dt><dd>{r.hp} / {r.maxHp}</dd>
        <dt>戦闘</dt><dd>{fights}回</dd>
        <dt>受けたダメージ</dt><dd>{dmg}</dd>
        <dt>デッキ</dt><dd>{r.deck.length}枚</dd>
        <dt>レリック</dt><dd>{r.relics.length}個</dd>
        <dt>シード</dt><dd><code class="seed">{s.seed}</code></dd>
      </dl>
      <div class="page-actions">
        <button type="button" class="btn btn-primary" onClick={() => toTitle(true)}>タイトルへ</button>
      </div>
    </div>
  );
}
