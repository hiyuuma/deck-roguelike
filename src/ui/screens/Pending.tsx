// 効果の途中の入力（8.2 の pending）。札を選んで ResolvePending を送る。
import { useState } from 'preact/hooks';
import type { CardInst, GameState } from '../../core/model/types';
import { send } from '../store';
import { Card, Overlay } from '../components/parts';

export function PendingOverlay({ s }: { s: GameState }) {
  const p = s.pending!;
  const [picked, setPicked] = useState<string[]>([]);
  if (p.kind === 'offer') {
    return (
      <Overlay title={p.title} footer={<button type="button" class="btn" onClick={() => send({ type: 'ResolvePending', uids: [] })}>受け取らない</button>}>
        <div class="card-grid">
          {p.cards.map((id) => <Card key={id} card={{ uid: id, defId: id, upgraded: false }} onClick={() => send({ type: 'ResolvePending', uids: [id] })} />)}
        </div>
      </Overlay>
    );
  }
  const pool: CardInst[] = p.kind === 'combatPick'
    ? p.uids.map((u) => (s.combat![p.from] as CardInst[]).find((c) => c.uid === u)!).filter(Boolean)
    : p.uids.map((u) => s.run.deck.find((c) => c.uid === u)!).filter(Boolean);
  const toggle = (uid: string) => {
    if (picked.includes(uid)) setPicked(picked.filter((x) => x !== uid));
    else if (p.count === 1) setPicked([uid]);
    else if (picked.length < p.count) setPicked([...picked, uid]);
  };
  const cancellable = p.kind === 'deckPick' && p.source !== 'event';
  const upgrade = p.kind === 'deckPick' && p.action === 'upgrade';
  const done = picked.length === p.count;
  return (
    <Overlay title={p.title} footer={
      <>
        {cancellable && <button type="button" class="btn btn-ghost" onClick={() => send({ type: 'ResolvePending', uids: [] })}>やめる</button>}
        <span class="muted">{picked.length} / {p.count}</span>
        <button type="button" class="btn btn-primary" disabled={!done} onClick={() => { send({ type: 'ResolvePending', uids: picked }); setPicked([]); }}>決定</button>
      </>
    }>
      {upgrade && <p class="muted">選んだ札は強化後の効果で表示される。</p>}
      <div class="card-grid">
        {pool.map((c) => (
          <Card key={c.uid} card={upgrade && picked.includes(c.uid) ? { ...c, upgraded: true } : c} s={p.kind === 'combatPick' ? s : null}
            selected={picked.includes(c.uid)} onClick={() => toggle(c.uid)} />
        ))}
      </div>
    </Overlay>
  );
}
