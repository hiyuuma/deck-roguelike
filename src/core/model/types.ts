// 3.4 / 5.1 / 6.1 / 6.3 / 8.2 の型。定義データとゲーム状態。
import type { RngState } from '../rng';

export type Element = 'wood' | 'fire' | 'earth' | 'metal' | 'water';
export const ELEMENTS: Element[] = ['wood', 'fire', 'earth', 'metal', 'water'];
/** 相生: 木→火→土→金→水→木。GENERATES[x] は x が生む属性 */
export const GENERATES: Record<Element, Element> = { wood: 'fire', fire: 'earth', earth: 'metal', metal: 'water', water: 'wood' };

export type Keyword = 'exhaust' | 'ethereal' | 'retain' | 'innate' | 'unplayable' | 'neutral';
export type CardType = 'attack' | 'skill' | 'power' | 'curse';
export type Rarity = 'starter' | 'common' | 'uncommon' | 'rare' | 'special';
export type CardTarget = 'enemy' | 'allEnemies' | 'randomEnemy' | 'self' | 'none';
export type Zone = 'draw' | 'hand' | 'discard' | 'exhaust';

export type StatusId = 'vuln' | 'weak' | 'frail' | 'poison' | 'strength' | 'dex' | 'nextDraw';
export type IntentKind = 'attack' | 'defend' | 'buff' | 'debuff' | 'summon' | 'special' | 'unknown';

/** 効果の対象。省略時は札の target（敵の行動ならプレイヤー）から決まる */
export type TargetSel = 'target' | 'self' | 'player' | 'allEnemies' | 'randomEnemy' | 'eventTarget' | 'eventSource';

export type Value =
  | number
  | { param: string }
  | { ref: 'x' | 'chainCount' | 'handSize' | 'cardsPlayedThisTurn' | 'lastCount' | 'powerAmount' | 'lastPlayerAttack' | 'eventAmount' }
  | { status: StatusId; of: TargetSel }
  | { count: Zone; filter?: CardFilter }
  | { add: Value[] } | { mul: Value[] } | { max: Value[] }
  | { if: Cond; then: Value; else: Value };

export interface CardFilter { type?: CardType; element?: Element; notId?: string }

export type Cond =
  | { chained: true }
  | { targetHas: StatusId }
  | { selfHpBelowPct: number }
  | { intentIs: IntentKind }
  | { round: number }
  | { chainCount: number }
  | { eventStatus: StatusId }
  | { eventTargetIsEnemy: true }
  | { eventTargetIsOwner: true }
  | { eventSourceIsPlayer: true }
  | { eventCardIsSelf: true }
  | { eventCardType: CardType }
  | { and: Cond[] } | { or: Cond[] } | { not: Cond };

export type Effect =
  // 戦闘中の op
  | { op: 'damage'; amount: Value; times?: Value; target?: TargetSel; kind?: 'attack' | 'thorns' }
  | { op: 'block'; amount: Value; target?: TargetSel; raw?: boolean }
  | { op: 'applyStatus'; status: StatusId; amount: Value; target?: TargetSel }
  | { op: 'draw'; count: Value }
  | { op: 'gainEnergy'; amount: Value }
  | { op: 'addCard'; card: string; to: Zone; count?: Value }
  | { op: 'moveCards'; from: Zone; to: Zone; filter?: CardFilter; count: Value | 'all'; choose?: 'player' | 'random' | 'top'; setCostZero?: boolean }
  | { op: 'applyPower'; power: string; amount: Value }
  | { op: 'setChainWildcard' }
  | { op: 'cancelExhaust' }
  | { op: 'summon'; enemy: string; max: number }
  | { op: 'removeDebuffs'; target?: TargetSel }
  | { op: 'setPhase'; phase: string }
  // 両方の文脈で使える op
  | { op: 'loseHp'; amount: Value; target?: TargetSel }
  | { op: 'heal'; amount: Value }
  // ラン中（戦闘外）の op
  | { op: 'gainGold'; amount: Value }
  | { op: 'gainMaxHp'; amount: Value }
  | { op: 'addCardToDeck'; card: string }
  | { op: 'chooseDeckCards'; action: 'remove' | 'upgrade' | 'transform'; count: number }
  | { op: 'gainRelic'; rarity: Exclude<RelicRarity, 'starter' | 'boss' | 'shop'> }
  | { op: 'offerCards'; rarity: Rarity; count: number }
  // 制御
  | { op: 'if'; cond: Cond; then: Effect[]; else?: Effect[] }
  | { op: 'repeat'; times: Value; effects: Effect[] }
  | { op: 'custom'; handler: string; params?: Record<string, unknown> };

export type EffectOp = Effect['op'];

export interface CardPatch {
  params?: Record<string, number>;
  cost?: number | 'X' | null;
  addKeywords?: Keyword[];
  removeKeywords?: Keyword[];
  text?: string;
}

export interface CardDef {
  id: string;
  name: string;
  type: CardType;
  rarity: Rarity;
  element: Element | null;
  cost: number | 'X' | null;
  target: CardTarget;
  keywords: Keyword[];
  params: Record<string, number>;
  effects: Effect[];
  upgrade: CardPatch;
  /** 説明文。{名前} は params の値、{名前:dmg} は攻撃の実効値、{名前:blk} は結界の実効値 */
  text: string;
  /** 札が手札・山札にあるときの反応（層40） */
  triggers?: TriggerDef[];
}

export type EventKind =
  | 'combatStart' | 'combatEnd' | 'turnStart' | 'turnEnd' | 'enemyTurnEnd'
  | 'cardPlayed' | 'cardResolved' | 'chainReached' | 'cardDrawn' | 'cardExhausted'
  | 'damageDealt' | 'attacked' | 'hpLost' | 'statusApplied' | 'enemyDied' | 'shuffled';

export interface TriggerDef {
  on: EventKind;
  filter?: Cond;
  effects: Effect[];
  limit?: 'turn' | 'combat';
  /** 1ターン（1戦闘）あたりの回数。省略時 1 */
  limitCount?: number;
}

export interface PowerDef {
  id: string;
  name: string;
  text: string;           // {amount} を差し込む
  triggers: TriggerDef[];
  flags?: { retainBlock?: boolean };
}

export interface StatusDef {
  id: StatusId;
  name: string;
  kind: 'debuff' | 'buff';
  /** duration: 持続（ラウンド終了で1減る）／intensity: 強度 */
  value: 'duration' | 'intensity';
  text: string;
  hidden?: boolean;
}

// ---- 敵 ----
export interface MoveDef {
  name: string;
  effects: Effect[];
  fallback?: string;
  intentOverride?: IntentKind;
}

export type AiSpec =
  | { kind: 'sequence'; order: string[]; loopFrom?: number }
  | { kind: 'weighted'; table: { move: string; weight: number }[]; maxRepeat?: number; maxRepeatMove?: Record<string, number>; cooldown?: Record<string, number> }
  | { kind: 'rules'; rules: { when: AiCond; use: string | AiSpec }[]; fallback: AiSpec };

export type AiCond =
  | { turn: number }
  | { selfHpBelowPct: number }
  | { selfHpAtMostPct: number }
  | { allyCount: { lt?: number; gte?: number; id?: string } }
  | { lastMoveIs: string }
  | { usedCount: { move: string; lt: number } }
  | { phase: string }
  | { and: AiCond[] } | { or: AiCond[] } | { not: AiCond };

export interface EnemyDef {
  id: string;
  name: string;
  hp: [number, number];
  moves: Record<string, MoveDef>;
  ai: AiSpec;
  passives?: TriggerDef[];
  passiveText?: string;
  boss?: boolean;
}

// ---- レリック・イベント ----
export type RelicRarity = 'starter' | 'common' | 'uncommon' | 'rare' | 'boss' | 'shop';

export interface RelicDef {
  id: string;
  name: string;
  rarity: RelicRarity;
  text: string;
  triggers?: TriggerDef[];
  onPickup?: Effect[];
  /** 戦闘外の数値修正（6.1 の modifiers の Phase 2 で使う分だけ） */
  modifiers?: { restHealBonus?: number; cardRewardChoices?: number };
}

export type RunCond = { goldAtLeast: number } | { hpAbove: number };

export interface EventDef {
  id: string;
  title: string;
  body: string;
  floors?: [number, number];
  choices: {
    label: string;
    condition?: RunCond;
    disabledLabel?: string;
    outcomes: { weight: number; text: string; effects: Effect[] }[];
  }[];
}

// ---- ゲーム状態 ----
export interface CardInst { uid: string; defId: string; upgraded: boolean; tempCostZero?: boolean }

export interface StatusInst { id: StatusId; value: number; fresh: boolean; order: number }
export interface PowerInst { id: string; amount: number; order: number }

export interface PlayerCombat {
  block: number;
  energy: number;
  maxEnergy: number;
  statuses: StatusInst[];
  powers: PowerInst[];
}

export interface EnemyState {
  uid: string;
  defId: string;
  hp: number;
  maxHp: number;
  block: number;
  statuses: StatusInst[];
  alive: boolean;
  intent: string | null;
  ai: { seq: Record<string, number>; history: string[]; used: Record<string, number>; cooldown: Record<string, number>; phase: string | null };
}

export type UnitId = string; // 'P' はプレイヤー、それ以外は敵の uid

export interface EffectCtx {
  owner: UnitId;              // 効果の持ち主（札ならプレイヤー、敵の行動なら敵）
  target?: UnitId;            // 札の対象
  cardUid?: string;
  chained?: boolean;
  chainCount?: number;
  x?: number;
  params?: Record<string, number>;
  powerAmount?: number;
  event?: { target?: UnitId; source?: UnitId; amount?: number; status?: StatusId; cardUid?: string; cardType?: CardType; count?: number };
  /** 単体対象の札で、対象が倒れたら残りを不発にする */
  singleTarget?: boolean;
  /** 札の target から決まる既定の対象 */
  defaultSel?: TargetSel;
}

export type QAction =
  | { t: 'effect'; eff: Effect; ctx: EffectCtx }
  | { t: 'hit'; source: UnitId; target: UnitId; amount: number; kind: 'attack' | 'thorns' | 'hpLoss'; ctx: EffectCtx }
  | { t: 'emit'; ev: GameEvent }
  | { t: 'finishCard'; uid: string; ctx: EffectCtx }
  | { t: 'step'; step: string; enemy?: string };

export interface CombatState {
  floor: number;
  kind: 'normal' | 'elite' | 'boss';
  encounterId: string;
  round: number;
  phase: 'player' | 'enemy' | 'over';
  player: PlayerCombat;
  enemies: EnemyState[];
  draw: CardInst[];
  hand: CardInst[];
  discard: CardInst[];
  exhaust: CardInst[];
  limbo: CardInst[];
  powerCards: CardInst[];
  generated: number;
  chain: { count: number; last: Element | null; wildcard: boolean };
  queue: QAction[];
  actionCount: number;
  cardsPlayedThisTurn: number;
  lastPlayerAttack: number;
  /** 現在解決中の札の最大の1撃（写し身用に札の解決後に lastPlayerAttack へ移す） */
  currentAttackMax: number;
  cancelExhaust: boolean;
  counters: Record<string, number>;
  result: 'victory' | 'defeat' | null;
  hpLostThisCombat: number;
  seq: number;
}

export type NodeType = 'battle' | 'elite' | 'rest' | 'shop' | 'event' | 'boss';
export interface MapNode { id: string; floor: number; col: number; type: NodeType; next: string[] }
export interface MapData { nodes: Record<string, MapNode>; pathAttempt: number; assignAttempt: number }

export interface RewardState {
  gold: number;
  relic: string | null;
  cards: string[];
  cardTaken: boolean;
  kind: 'normal' | 'elite' | 'boss';
}

export interface ShopState {
  cards: { defId: string; price: number; sold: boolean }[];
  relics: { id: string; price: number; sold: boolean }[];
  removeUsed: boolean;
}

export interface EventState { id: string; resultText: string | null; chosen: number | null }

export interface RunState {
  hp: number;
  maxHp: number;
  gold: number;
  deck: CardInst[];
  relics: string[];
  map: MapData;
  floor: number;            // 0 は開始前。現在いるノードの階
  nodeId: string | null;
  visited: string[];
  nextUid: number;
  lastEncounter: string | null;
  seenEvents: string[];
  removeCount: number;
  stats: { damageTakenByFloor: Record<number, number>; hpByFloor: Record<number, number>; turnsByCombat: { floor: number; kind: string; turns: number }[]; bossHpAfter: number | null };
  queue: { eff: Effect }[];
}

export type Screen = 'title' | 'map' | 'combat' | 'reward' | 'rest' | 'shop' | 'event' | 'victory' | 'defeat';

export type PendingChoice =
  | { kind: 'combatPick'; from: Zone; uids: string[]; count: number; setCostZero: boolean; to: Zone; title: string }
  | { kind: 'deckPick'; action: 'remove' | 'upgrade' | 'transform'; uids: string[]; count: number; title: string; source: 'rest' | 'shop' | 'event' }
  | { kind: 'offer'; cards: string[]; title: string };

export interface CommandRecord { c: Command }

export interface GameState {
  schemaVersion: number;
  seed: string;
  rng: Record<string, RngState>;
  screen: Screen;
  run: RunState;
  combat?: CombatState;
  reward?: RewardState;
  shop?: ShopState;
  event?: EventState;
  pending?: PendingChoice;
  log: CommandRecord[];
}

export type Command =
  | { type: 'NewRun'; seed: string }
  | { type: 'ChooseNode'; nodeId: string }
  | { type: 'PlayCard'; uid: string; target?: UnitId }
  | { type: 'EndTurn' }
  | { type: 'ResolvePending'; uids: string[] }
  | { type: 'TakeRewardCard'; index: number }
  | { type: 'SkipRewardCard' }
  | { type: 'LeaveReward' }
  | { type: 'RestHeal' }
  | { type: 'RestUpgrade' }
  | { type: 'LeaveRest' }
  | { type: 'ShopBuyCard'; index: number }
  | { type: 'ShopBuyRelic'; index: number }
  | { type: 'ShopRemove' }
  | { type: 'LeaveShop' }
  | { type: 'EventChoose'; index: number }
  | { type: 'LeaveEvent' }
  | { type: 'Abandon' };

export type GameEvent = { type: string; [k: string]: unknown };
