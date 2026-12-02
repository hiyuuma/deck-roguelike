import { RELICS } from '../../core/data/relics';
import { removePrice } from '../../core/run/run';
import type { GameState } from '../../core/model/types';
import { send } from '../store';
import { Card } from '../components/parts';

export function Shop({ s }: { s: GameState }) {
  const shop = s.shop!;
  const gold = s.run.gold;
  const rp = removePrice(s);
  return (
    <div class="page">
      <h2>商店</h2>
      <p class="muted">塔に棲みついた狸の行商。所持金 {gold} 銭。</p>
      <h3>札</h3>
      <div class="card-grid">
        {shop.cards.map((it, i) => (
          <div key={i} class={`shop-item${it.sold ? ' sold' : ''}`}>
            <Card card={{ uid: `s${i}`, defId: it.defId, upgraded: false }} disabled={it.sold || gold < it.price}
              onClick={() => { if (!it.sold && gold >= it.price) send({ type: 'ShopBuyCard', index: i }); }} />
            <span class={`price${gold < it.price && !it.sold ? ' short' : ''}`}>{it.sold ? '売り切れ' : `${it.price}銭`}</span>
          </div>
        ))}
      </div>
      <h3>レリック</h3>
      <div class="stack">
        {shop.relics.map((it, i) => (
          <button type="button" key={i} class="btn btn-choice" disabled={it.sold || gold < it.price} onClick={() => send({ type: 'ShopBuyRelic', index: i })}>
            {RELICS[it.id].name}　{it.sold ? '売り切れ' : `${it.price}銭`}
            <span class="btn-sub">{RELICS[it.id].text}</span>
          </button>
        ))}
        {shop.relics.length === 0 && <p class="muted">品切れ</p>}
      </div>
      <h3>札の除去</h3>
      <button type="button" class="btn btn-choice" disabled={shop.removeUsed || gold < rp} onClick={() => send({ type: 'ShopRemove' })}>
        デッキから札を1枚除去する　{shop.removeUsed ? '利用済み' : `${rp}銭`}
      </button>
      <div class="page-actions">
        <button type="button" class="btn btn-primary" onClick={() => send({ type: 'LeaveShop' })}>店を出る</button>
      </div>
    </div>
  );
}
