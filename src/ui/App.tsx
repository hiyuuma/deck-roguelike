import { useEffect, useState } from 'preact/hooks';
import { resume, send, toTitle, useStore } from './store';
import { Title } from './screens/Title';
import { MapScreen } from './screens/MapScreen';
import { Combat } from './screens/Combat';
import { Reward } from './screens/Reward';
import { Rest } from './screens/Rest';
import { Shop } from './screens/Shop';
import { EventScreen } from './screens/EventScreen';
import { RunEnd } from './screens/RunEnd';
import { PendingOverlay } from './screens/Pending';
import { PilesOverlay, type PileKind } from './screens/Piles';
import { Overlay, Relics } from './components/parts';
import type { GameState } from '../core/model/types';

export function App() {
  const { state, notice } = useStore();
  useEffect(() => { resume(); }, []);
  if (!state) return <Title notice={notice} />;
  return <Run s={state} />;
}

function Run({ s }: { s: GameState }) {
  const [pile, setPile] = useState<PileKind | null>(null);
  const [menu, setMenu] = useState(false);
  const ended = s.screen === 'victory' || s.screen === 'defeat';
  return (
    <div class={`app screen-${s.screen}`}>
      {!ended && <TopBar s={s} onDeck={() => setPile('deck')} onMenu={() => setMenu(true)} />}
      <main class="main">
        {s.screen === 'map' && <MapScreen s={s} />}
        {s.screen === 'combat' && <Combat s={s} onPile={setPile} />}
        {s.screen === 'reward' && <Reward s={s} />}
        {s.screen === 'rest' && <Rest s={s} />}
        {s.screen === 'shop' && <Shop s={s} />}
        {s.screen === 'event' && <EventScreen s={s} />}
        {ended && <RunEnd s={s} />}
      </main>
      {s.pending && <PendingOverlay s={s} />}
      {pile && <PilesOverlay s={s} kind={pile} onClose={() => setPile(null)} />}
      {menu && <Menu s={s} onClose={() => setMenu(false)} />}
    </div>
  );
}

function TopBar({ s, onDeck, onMenu }: { s: GameState; onDeck: () => void; onMenu: () => void }) {
  const r = s.run;
  return (
    <header class="topbar">
      <div class="topbar-row">
        <span class="stat stat-hp" aria-label="HP">HP <b>{r.hp}</b>/{r.maxHp}</span>
        <span class="stat" aria-label="銭">銭 <b>{r.gold}</b></span>
        <span class="stat" aria-label="階">{r.floor === 0 ? '塔の入口' : `${r.floor}階`}</span>
        <span class="spacer" />
        <button type="button" class="btn btn-small" onClick={onDeck}>デッキ {r.deck.length}</button>
        <button type="button" class="btn btn-small" onClick={onMenu} aria-label="メニュー">≡</button>
      </div>
      <Relics ids={r.relics} />
    </header>
  );
}

function Menu({ s, onClose }: { s: GameState; onClose: () => void }) {
  const [confirm, setConfirm] = useState(false);
  return (
    <Overlay title="メニュー" onClose={onClose}>
      <p>シード：<code class="seed">{s.seed}</code></p>
      <p class="muted">同じシードで始めると、同じ塔に挑める。</p>
      <div class="stack">
        <button type="button" class="btn" onClick={() => toTitle(false)}>中断してタイトルへ</button>
        <p class="muted">状態は自動で保存されている。タイトルの「続きから」で再開できる。</p>
        {!confirm
          ? <button type="button" class="btn btn-danger" onClick={() => setConfirm(true)}>このランを諦める</button>
          : <button type="button" class="btn btn-danger" onClick={() => { send({ type: 'Abandon' }); onClose(); }}>本当に諦める（敗北になる）</button>}
      </div>
    </Overlay>
  );
}
