// 2章 戦闘画面。札は「タップで選ぶ → 対象の敵をタップで使う」。対象のいらない札はもう一度タップで使う（8.7）。
import { useEffect, useState } from 'preact/hooks';
import { cardView } from '../../core/data/cards';
import { ENEMIES } from '../../core/data/enemies';
import { canPlay } from '../../core/engine';
import { aliveEnemies } from '../../core/combat/units';
import { ELEMENT_LABEL } from '../../core/text';
import { ELEMENTS, GENERATES, type CardInst, type GameState } from '../../core/model/types';
import { send } from '../store';
import { Card, CardDetail, FxLayer, HpBar, Intent, Shakeable, Statuses, useFx } from '../components/parts';
import type { PileKind } from './Piles';

export function Combat({ s, onPile }: { s: GameState; onPile: (k: PileKind) => void }) {
  useFx();
  const c = s.combat!;
  const [sel, setSel] = useState<string | null>(null);
  const [detail, setDetail] = useState<CardInst | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const alive = aliveEnemies(c);
  const selCard = c.hand.find((x) => x.uid === sel) ?? null;
  const selNeedsTarget = selCard ? cardView(selCard.defId, selCard.upgraded).target === 'enemy' : false;

  useEffect(() => { if (sel && !c.hand.some((x) => x.uid === sel)) setSel(null); }, [c.hand, sel]);
  useEffect(() => { if (!msg) return; const t = setTimeout(() => setMsg(null), 1800); return () => clearTimeout(t); }, [msg]);

  const why = (card: CardInst) => {
    const v = cardView(card.defId, card.upgraded);
    return canPlay(s, card.uid, v.target === 'enemy' ? alive[0]?.uid : undefined);
  };
  const play = (uid: string, target?: string) => {
    setSel(null);
    const ev = send({ type: 'PlayCard', uid, target });
    const rej = ev.find((e) => e.type === 'rejected');
    if (rej) setMsg(String(rej.reason));
  };
  const tapCard = (card: CardInst) => {
    const reason = why(card);
    if (reason) { setMsg(reason); setSel(null); return; }
    const v = cardView(card.defId, card.upgraded);
    if (sel !== card.uid) { setSel(card.uid); return; }
    if (v.target === 'enemy') { if (alive.length === 1) play(card.uid, alive[0].uid); return; }
    play(card.uid);
  };
  const tapEnemy = (uid: string) => {
    if (selCard && selNeedsTarget) play(selCard.uid, uid);
  };
  const n = c.hand.length;
  const overlap = n > 5 ? Math.min(52, (n * 76 - 372) / (n - 1)) : 0;
  const playerTurn = c.phase === 'player' && !c.result;

  return (
    <div class="combat" onClick={() => setSel(null)}>
      <section class={`enemies n${c.enemies.filter((e) => e.alive).length}`} aria-label="敵">
        {c.enemies.filter((e) => e.alive).map((e) => {
          const def = ENEMIES[e.defId];
          const targetable = !!selCard && selNeedsTarget;
          return (
            <Shakeable key={e.uid} unit={e.uid} class={`enemy${targetable ? ' targetable' : ''}${def.boss ? ' boss' : ''}`}>
              <div data-uid={e.uid} role={targetable ? 'button' : undefined} tabIndex={targetable ? 0 : undefined}
                aria-label={targetable ? `${def.name}を対象にする` : def.name}
                onClick={(ev) => { ev.stopPropagation(); tapEnemy(e.uid); }}>
                <Intent s={s} enemy={e} />
                <div class="enemy-body" aria-hidden="true">{def.name.slice(0, 1)}</div>
                <div class="enemy-name">{def.name}</div>
                <HpBar hp={e.hp} maxHp={e.maxHp} block={e.block} />
                <Statuses list={e.statuses} />
                <FxLayer unit={e.uid} />
              </div>
            </Shakeable>
          );
        })}
      </section>

      <section class="player-area" aria-label="灯">
        <Shakeable unit="P" class="player">
          <div class="player-row">
            <div class="energy" aria-label={`霊力 ${c.player.energy}/${c.player.maxEnergy}`}><b>{c.player.energy}</b><small>/{c.player.maxEnergy}</small></div>
            <div class="player-main">
              <div class="player-name">灯 <span class="muted">{c.round}ターン目</span></div>
              <HpBar hp={s.run.hp} maxHp={s.run.maxHp} block={c.player.block} />
              <Statuses list={c.player.statuses} powers={c.player.powers} />
            </div>
            <Chain s={s} />
          </div>
          <FxLayer unit="P" />
        </Shakeable>
      </section>

      <div class="hint-line" aria-live="polite">
        {msg ?? (selCard ? (selNeedsTarget ? (alive.length === 1 ? 'もう一度タップか、敵をタップで使う' : '対象の敵をタップ') : 'もう一度タップで使う') : ' ')}
      </div>

      <section class="hand" aria-label="手札" style={{ '--overlap': `${overlap}px` }} onClick={(e) => e.stopPropagation()}>
        {c.hand.map((card, i) => (
          <Card key={card.uid} card={card} s={s} size="hand" selected={sel === card.uid} disabled={!playerTurn || !!why(card)}
            style={{ zIndex: sel === card.uid ? 50 : i }}
            onClick={() => tapCard(card)} onLong={() => setDetail(card)} />
        ))}
      </section>

      <footer class="combat-foot" onClick={(e) => e.stopPropagation()}>
        <button type="button" class="pile" onClick={() => onPile('draw')}>山札<b>{c.draw.length}</b></button>
        <button type="button" class="pile" onClick={() => onPile('discard')}>捨て札<b>{c.discard.length}</b></button>
        <button type="button" class="pile" onClick={() => onPile('exhaust')}>祓い<b>{c.exhaust.length}</b></button>
        <span class="spacer" />
        <button type="button" class="btn btn-primary end-turn" disabled={!playerTurn} onClick={() => { setSel(null); send({ type: 'EndTurn' }); }}>ターン終了</button>
      </footer>
      {detail && <CardDetail card={detail} s={s} onClose={() => setDetail(null)} />}
    </div>
  );
}

/** 2.5 連の状態。最後に使った属性と連鎖数、次に連になる属性を示す */
function Chain({ s }: { s: GameState }) {
  const ch = s.combat!.chain;
  const next = ch.wildcard ? null : ch.last ? GENERATES[ch.last] : null;
  return (
    <div class="chain" aria-label={`連鎖${ch.count}`}>
      <div class="chain-ring" aria-hidden="true">
        {ELEMENTS.map((el) => <span key={el} class={`ring-el el-${el}${ch.last === el ? ' last' : ''}${next === el || ch.wildcard ? ' next' : ''}`}>{ELEMENT_LABEL[el]}</span>)}
      </div>
      <div class="chain-count">{ch.count >= 2 ? `${ch.count}連` : ch.wildcard ? '次は何でも連' : ' '}</div>
    </div>
  );
}
