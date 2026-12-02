// 3.4 説明文: テンプレートに値を差し込む。戦闘中は気・衰・綻などを反映した実効値にし、基本値から変わった数字に印を付ける。
import { cardView } from './data/cards';
import { computeBlock, computeDamage } from './combat/damage';
import type { CardInst, GameState, Keyword, UnitId } from './model/types';

export interface TextPart { text: string; change?: 'up' | 'down' }

const KEYWORD_LABEL: Record<Keyword, string | null> = {
  exhaust: '祓', ethereal: '泡沫', retain: '留', innate: '初手', unplayable: null, neutral: '中立',
};

export function keywordLabels(defId: string, upgraded: boolean): string[] {
  return cardView(defId, upgraded).keywords.map((k) => KEYWORD_LABEL[k]).filter((x): x is string => !!x);
}

export function cardText(s: GameState | null, card: CardInst, target?: UnitId): TextPart[] {
  const v = cardView(card.defId, card.upgraded);
  const parts: TextPart[] = [];
  const re = /\{(\w+)(?::(dmg|blk))?\}/g;
  let last = 0;
  for (const m of v.text.matchAll(re)) {
    if (m.index! > last) parts.push({ text: v.text.slice(last, m.index) });
    const base = v.params[m[1]];
    let val = base;
    if (s?.combat && m[2] === 'dmg') val = computeDamage(s, 'P', target ?? null, base, 'attack');
    if (s?.combat && m[2] === 'blk') val = computeBlock(s, 'P', base);
    parts.push({ text: String(val), change: val > base ? 'up' : val < base ? 'down' : undefined });
    last = m.index! + m[0].length;
  }
  if (last < v.text.length) parts.push({ text: v.text.slice(last) });
  return parts;
}

export const ELEMENT_LABEL: Record<string, string> = { wood: '木', fire: '火', earth: '土', metal: '金', water: '水' };
export const TYPE_LABEL: Record<string, string> = { attack: '攻', skill: '術', power: '式', curse: '穢' };
export const RARITY_LABEL: Record<string, string> = { starter: '基', common: '並', uncommon: '良', rare: '秘', special: '―' };
