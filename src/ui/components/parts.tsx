// 札・ユニット・予告・状態など、複数の画面で使う部品
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { cardView } from '../../core/data/cards';
import { POWERS } from '../../core/data/powers';
import { RELICS } from '../../core/data/relics';
import { STATUSES } from '../../core/data/statuses';
import { intentView } from '../../core/ai/intent';
import { effectiveCost } from '../../core/combat/engine';
import { cardText, ELEMENT_LABEL, keywordLabels, RARITY_LABEL, TYPE_LABEL } from '../../core/text';
import type { CardInst, EnemyState, GameState, PowerInst, StatusInst } from '../../core/model/types';
import { currentFx, shakeKey, subscribeFx } from '../anim/fx';

export const KEYWORD_HELP: Record<string, string> = {
  祓: '使うと祓い札に置かれ、この戦闘では戻らない',
  泡沫: 'ターン終了時に手札にあると祓われる',
  留: 'ターン終了時に捨てずに手札に残る',
  初手: '戦闘開始時に必ず手札に来る',
  中立: '属性を持たず、連の流れを途切れさせない',
};

export function useFx(): void {
  const [, set] = useState(0);
  useEffect(() => subscribeFx(() => set((n) => n + 1)), []);
}

export function FxLayer({ unit }: { unit: string }) {
  const list = currentFx().filter((f) => f.unit === unit);
  return (
    <div class="fx-layer" aria-hidden="true">
      {list.map((f) => <span key={f.id} class={`fx fx-${f.kind}`} style={{ animationDelay: `${f.delay}ms` }}>{f.text}</span>)}
    </div>
  );
}

/** 長押しで詳細を出すためのハンドラ。長押しした後の click は無視する */
export function useLongPress(onLong: () => void, ms = 450) {
  const timer = useRef<number | null>(null);
  const fired = useRef(false);
  const clear = () => { if (timer.current !== null) { clearTimeout(timer.current); timer.current = null; } };
  return {
    onPointerDown: () => { fired.current = false; clear(); timer.current = window.setTimeout(() => { fired.current = true; onLong(); }, ms); },
    onPointerUp: clear, onPointerLeave: clear, onPointerCancel: clear,
    onContextMenu: (e: Event) => e.preventDefault(),
    wasLong: () => { const f = fired.current; fired.current = false; return f; },
  };
}

interface CardProps {
  card: CardInst;
  s?: GameState | null;
  target?: string;
  selected?: boolean;
  disabled?: boolean;
  chainNext?: boolean;
  size?: 'hand' | 'list' | 'big';
  onClick?: () => void;
  onLong?: () => void;
  style?: Record<string, string | number>;
}

export function Card({ card, s, target, selected, disabled, chainNext, size = 'list', onClick, onLong, style }: CardProps) {
  const v = cardView(card.defId, card.upgraded);
  const cost = s?.combat ? effectiveCost(card) : (v.cost);
  const lp = useLongPress(() => onLong?.());
  const el = v.element ?? 'none';
  const kws = keywordLabels(card.defId, card.upgraded);
  return (
    <button
      type="button"
      data-uid={card.uid}
      class={`card card-${size} el-${el} type-${v.type}${selected ? ' selected' : ''}${disabled ? ' disabled' : ''}${chainNext ? ' chain-next' : ''}${card.upgraded ? ' upgraded' : ''}`}
      style={style}
      onPointerDown={onLong ? lp.onPointerDown : undefined}
      onPointerUp={lp.onPointerUp}
      onPointerLeave={lp.onPointerLeave}
      onPointerCancel={lp.onPointerCancel}
      onContextMenu={onLong ? (e) => { e.preventDefault(); onLong(); } : undefined}
      onClick={() => { if (lp.wasLong()) return; onClick?.(); }}
      aria-label={`${v.name}、${cost === null ? '使えない札' : `霊力${cost}`}`}
    >
      <span class="card-cost">{cost === null ? '' : cost}</span>
      <span class="card-el">{v.element ? ELEMENT_LABEL[v.element] : '－'}</span>
      <span class="card-name">{v.name}</span>
      <span class="card-type">{TYPE_LABEL[v.type]}{size !== 'hand' && <> ・{RARITY_LABEL[v.rarity]}</>}</span>
      <span class="card-text">
        {kws.length > 0 && <span class="card-kw">{kws.join('・')}。</span>}
        {cardText(s ?? null, card, target).map((p, i) => <span key={i} class={p.change ? `num-${p.change}` : undefined}>{p.text}</span>)}
      </span>
    </button>
  );
}

export function CardDetail({ card, s, onClose }: { card: CardInst; s?: GameState | null; onClose: () => void }) {
  const kws = keywordLabels(card.defId, card.upgraded);
  const showUp = !card.upgraded && cardView(card.defId, false).type !== 'curse';
  return (
    <Overlay onClose={onClose} title="札の詳細">
      <div class="detail-cards">
        <Card card={card} s={s} size="big" />
        {showUp && <Card card={{ ...card, upgraded: true }} size="big" />}
      </div>
      {showUp && <p class="muted center">右は強化後</p>}
      {kws.length > 0 && <dl class="help">{kws.map((k) => <><dt>{k}</dt><dd>{KEYWORD_HELP[k]}</dd></>)}</dl>}
    </Overlay>
  );
}

export function Overlay({ title, children, onClose, footer }: { title: string; children: ComponentChildren; onClose?: () => void; footer?: ComponentChildren }) {
  return (
    <div class="overlay" role="dialog" aria-modal="true" aria-label={title}>
      <div class="overlay-head">
        <h2>{title}</h2>
        {onClose && <button type="button" class="btn btn-ghost" onClick={onClose}>閉じる</button>}
      </div>
      <div class="overlay-body">{children}</div>
      {footer && <div class="overlay-foot">{footer}</div>}
    </div>
  );
}

export function HpBar({ hp, maxHp, block = 0 }: { hp: number; maxHp: number; block?: number }) {
  return (
    <div class="hpbar" role="meter" aria-valuenow={hp} aria-valuemax={maxHp} aria-label="HP">
      <div class="hpbar-fill" style={{ width: `${Math.max(0, (100 * hp) / maxHp)}%` }} />
      <span class="hpbar-text">{hp} / {maxHp}</span>
      {block > 0 && <span class="block-badge" aria-label={`結界${block}`}>{block}</span>}
    </div>
  );
}

export function Statuses({ list, powers = [] }: { list: StatusInst[]; powers?: PowerInst[] }) {
  const [open, setOpen] = useState(false);
  const shown = list.filter((x) => !STATUSES[x.id].hidden && x.id !== 'nextDraw');
  if (!shown.length && !powers.length) return <div class="statuses empty" />;
  return (
    <div class="statuses" onClick={(e) => { e.stopPropagation(); setOpen(!open); }}>
      {shown.map((x) => <span key={x.id} class={`chip chip-${STATUSES[x.id].kind}`}>{STATUSES[x.id].name}{x.value}</span>)}
      {powers.map((p) => <span key={p.id} class="chip chip-power">{POWERS[p.id].name}{p.id === 'fudou' ? '' : p.amount}</span>)}
      {open && (
        <div class="tip" role="tooltip">
          {shown.map((x) => <div key={x.id}><b>{STATUSES[x.id].name}{x.value}</b>：{STATUSES[x.id].text}</div>)}
          {powers.map((p) => <div key={p.id}><b>{POWERS[p.id].name}</b>：{POWERS[p.id].text.replace('{amount}', String(p.amount))}</div>)}
        </div>
      )}
    </div>
  );
}

const INTENT_LABEL: Record<string, string> = { attack: '攻', defend: '防', buff: '強', debuff: '弱', summon: '召', special: '特', unknown: '？' };

export function Intent({ s, enemy }: { s: GameState; enemy: EnemyState }) {
  const [open, setOpen] = useState(false);
  const v = intentView(s, enemy);
  if (!v) return <div class="intent empty" />;
  return (
    <div class="intent" onClick={(e) => { e.stopPropagation(); setOpen(!open); }}>
      {v.kinds.map((k) => <span key={k} class={`intent-k intent-${k}`}>{INTENT_LABEL[k]}</span>)}
      {v.damage !== undefined && <span class="intent-dmg">{v.damage}{(v.times ?? 1) > 1 ? `×${v.times}` : ''}</span>}
      {open && <div class="tip" role="tooltip">{v.moveName}</div>}
    </div>
  );
}

export function Relics({ ids }: { ids: string[] }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div class="relics">
      {ids.map((id) => (
        <button type="button" key={id} class="relic" onClick={() => setOpen(open === id ? null : id)} aria-label={RELICS[id].name}>
          {RELICS[id].name.slice(0, 1)}
        </button>
      ))}
      {open && <div class="tip tip-wide" role="tooltip" onClick={() => setOpen(null)}><b>{RELICS[open].name}</b>：{RELICS[open].text}</div>}
    </div>
  );
}

export function Shakeable({ unit, children, class: cls }: { unit: string; children: ComponentChildren; class?: string }) {
  const k = shakeKey(unit);
  return <div key={`${unit}-${k}`} class={`${cls ?? ''}${k ? ' shake' : ''}`}>{children}</div>;
}
