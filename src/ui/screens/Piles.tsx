// 札の一覧（山札・捨て札・祓い札・デッキ）。山札は順番が分からないよう並べ替えて表示する。
import { useState } from 'preact/hooks';
import { CARDS } from '../../core/data/cards';
import type { CardInst, GameState } from '../../core/model/types';
import { Card, CardDetail, Overlay } from '../components/parts';

export type PileKind = 'deck' | 'draw' | 'discard' | 'exhaust';
const TITLE: Record<PileKind, string> = { deck: 'デッキ', draw: '山札', discard: '捨て札', exhaust: '祓い札' };

const byName = (a: CardInst, b: CardInst) =>
  CARDS[a.defId].name.localeCompare(CARDS[b.defId].name, 'ja') || Number(a.upgraded) - Number(b.upgraded);

export function PilesOverlay({ s, kind, onClose }: { s: GameState; kind: PileKind; onClose: () => void }) {
  const [tab, setTab] = useState<PileKind>(kind);
  const [detail, setDetail] = useState<CardInst | null>(null);
  const c = s.combat;
  const tabs: PileKind[] = c ? ['deck', 'draw', 'discard', 'exhaust'] : ['deck'];
  const list = tab === 'deck' ? [...s.run.deck].sort(byName) : tab === 'draw' ? [...c!.draw].sort(byName) : [...c![tab]];
  return (
    <Overlay title={TITLE[tab]} onClose={onClose}>
      {tabs.length > 1 && (
        <div class="tabs" role="tablist">
          {tabs.map((t) => <button type="button" role="tab" aria-selected={t === tab} key={t} class={`tab${t === tab ? ' on' : ''}`} onClick={() => setTab(t)}>{TITLE[t]} {t === 'deck' ? s.run.deck.length : c![t].length}</button>)}
        </div>
      )}
      {tab === 'draw' && <p class="muted">順番は伏せて、名前順に並べている。</p>}
      {list.length === 0 ? <p class="muted center">札はない</p> : (
        <div class="card-grid">{list.map((x) => <Card key={x.uid} card={x} onClick={() => setDetail(x)} />)}</div>
      )}
      {detail && <CardDetail card={detail} onClose={() => setDetail(null)} />}
    </Overlay>
  );
}
