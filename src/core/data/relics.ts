// 7.5 レリック10種
import type { RelicDef } from '../model/types';
import { BALANCE } from './balance';

export const RELIC_LIST: RelicDef[] = [
  { id: 'shinojuzu', name: '師の数珠', rarity: 'starter', text: `戦闘終了時に HP を${BALANCE.juzuHeal}回復`,
    triggers: [{ on: 'combatEnd', effects: [{ op: 'heal', amount: BALANCE.juzuHeal }] }] },
  { id: 'oninotsuno', name: '鬼の角', rarity: 'common', text: '戦闘開始時に気+1',
    triggers: [{ on: 'combatStart', effects: [{ op: 'applyStatus', status: 'strength', amount: 1, target: 'player' }] }] },
  { id: 'kitsunenosuzu', name: '狐の鈴', rarity: 'common', text: '各戦闘の1ターン目に2枚多く引く',
    triggers: [{ on: 'combatStart', effects: [{ op: 'applyStatus', status: 'nextDraw', amount: 2, target: 'player' }] }] },
  { id: 'warekagami', name: '割れ鏡', rarity: 'common', text: '戦闘開始時に結界10',
    triggers: [{ on: 'combatStart', effects: [{ op: 'block', amount: 10, target: 'player', raw: true }] }] },
  { id: 'omikinotokkuri', name: '御神酒の徳利', rarity: 'common', text: '取得時に最大 HP+10',
    onPickup: [{ op: 'gainMaxHp', amount: 10 }] },
  { id: 'goshikinoito', name: '五色の糸', rarity: 'uncommon', text: '連鎖数が3に達するたびに霊力1を得る（1ターン1回）',
    triggers: [{ on: 'chainReached', filter: { chainCount: 3 }, limit: 'turn', effects: [{ op: 'gainEnergy', amount: 1 }] }] },
  { id: 'furubitasuzuri', name: '古びた硯', rarity: 'uncommon', text: '札の報酬が4択になる', modifiers: { cardRewardChoices: 4 } },
  { id: 'hibachi', name: '火鉢', rarity: 'uncommon', text: '休憩所で休むときの回復量+15', modifiers: { restHealBonus: 15 } },
  { id: 'fuujibako', name: '封じ箱', rarity: 'uncommon', text: '札を祓うたびに結界3',
    triggers: [{ on: 'cardExhausted', effects: [{ op: 'block', amount: 3, target: 'player', raw: true }] }] },
  { id: 'sakasasuzu', name: '逆さ鈴', rarity: 'rare', text: '3ターン目の開始時に霊力2を得る',
    triggers: [{ on: 'turnStart', filter: { round: 3 }, effects: [{ op: 'gainEnergy', amount: 2 }] }] },
];

export const RELICS: Record<string, RelicDef> = Object.fromEntries(RELIC_LIST.map((r) => [r.id, r]));
