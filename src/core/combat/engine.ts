// 2.3〜2.6 戦闘エンジン。すべての状態変化をアクションに分け、両端キューで1つずつ実行する。
// トリガが生んだアクションは、原因になったアクションの直後（キューの先頭）に入る（割り込み型、2.4.1）。
import { BALANCE } from '../data/balance';
import { CARDS, cardView } from '../data/cards';
import { ENEMIES } from '../data/enemies';
import { POWERS } from '../data/powers';
import { RELICS } from '../data/relics';
import { STATUSES } from '../data/statuses';
import type {
  CardInst, CombatState, Effect, EffectCtx, EnemyState, GameEvent, GameState, QAction, StatusId, TargetSel, TriggerDef, UnitId, Zone, EventKind,
} from '../model/types';
import { GENERATES } from '../model/types';
import { stream } from '../rng';
import { decideIntent } from '../ai/ai';
import { computeBlock, computeDamage } from './damage';
import { evalCond, evalValue, matchesFilter } from '../effects/eval';
import { aliveEnemies, enemyById, isAlive, PLAYER, setBlock, blockOf, statusesOf } from './units';
import { CUSTOM_HANDLERS } from '../effects/custom';

export class ActionLimitError extends Error {}

/** 開発ビルドとテストでは上限超過で例外、本番ではキューを破棄してログを残す（2.4.1-6） */
export const ENGINE_CONFIG = { strict: true };

export interface Eng {
  s: GameState;
  out: GameEvent[];
  actions: number;
  triggered: QAction[] | null;
  front: QAction[] | null;
}

export function makeEng(s: GameState, out: GameEvent[]): Eng {
  return { s, out, actions: 0, triggered: null, front: null };
}

const C = (eng: Eng): CombatState => eng.s.combat!;

function newUid(eng: Eng, prefix: string): string {
  const c = C(eng);
  c.generated++;
  return `${prefix}${eng.s.run.nextUid++}`;
}

// ------------------------------------------------------------
// キュー処理
// ------------------------------------------------------------

export function runQueue(eng: Eng): void {
  const c = C(eng);
  while (c.queue.length > 0 && !eng.s.pending && !c.result) {
    if (++eng.actions > BALANCE.maxActionsPerCommand) {
      if (ENGINE_CONFIG.strict) throw new ActionLimitError('1コマンドのアクション数が上限を超えた');
      c.queue = [];
      eng.out.push({ type: 'log', message: 'アクション上限に達したためキューを破棄した' });
      break;
    }
    const a = c.queue.shift()!;
    eng.triggered = [];
    eng.front = [];
    execAction(eng, a);
    const t = eng.triggered;
    const f = eng.front;
    eng.triggered = null;
    eng.front = null;
    if (f.length) c.queue.unshift(...f);
    if (t.length) c.queue.unshift(...t);
    checkEnd(eng);
  }
}

/** 2.4.5 勝敗の判定。敵の全滅を先に見るので、相打ちはプレイヤーの勝利になる */
function checkEnd(eng: Eng): void {
  const c = C(eng);
  if (c.result) return;
  if (c.enemies.every((e) => !e.alive)) {
    c.queue = [];
    c.result = 'victory';
    c.phase = 'over';
    eng.out.push({ type: 'victory' });
    // 「戦闘終了時」トリガはキュー破棄の後に別途解決する
    const saved = eng.triggered;
    eng.triggered = [];
    fire(eng, 'combatEnd', {});
    const acts = eng.triggered;
    eng.triggered = saved;
    for (const a of acts) {
      if (a.t === 'effect') execEffect(eng, a.eff, a.ctx);
    }
    if (eng.s.run.hp > eng.s.run.maxHp) eng.s.run.hp = eng.s.run.maxHp;
    return;
  }
  if (eng.s.run.hp <= 0) {
    eng.s.run.hp = 0;
    c.queue = [];
    c.result = 'defeat';
    c.phase = 'over';
    eng.out.push({ type: 'defeat' });
  }
}

function pushFront(eng: Eng, acts: QAction[]): void {
  if (eng.front) eng.front.push(...acts);
  else C(eng).queue.unshift(...acts);
}

function execAction(eng: Eng, a: QAction): void {
  switch (a.t) {
    case 'effect': execEffect(eng, a.eff, a.ctx); break;
    case 'hit': execHit(eng, a); break;
    case 'emit': fire(eng, a.ev.type as EventKind, a.ev as any); break;
    case 'finishCard': finishCard(eng, a.uid, a.ctx); break;
    case 'step': execStep(eng, a.step, a.enemy); break;
  }
}

// ------------------------------------------------------------
// イベントとトリガ（2.6）
// ------------------------------------------------------------

type EvInfo = NonNullable<EffectCtx['event']>;

function emit(eng: Eng, kind: EventKind | string, info: EvInfo & Record<string, unknown>): void {
  eng.out.push({ type: kind, ...info });
  fire(eng, kind as EventKind, info);
}

function tryTrigger(eng: Eng, key: string, t: TriggerDef, ctx: EffectCtx, acc: QAction[]): void {
  const c = C(eng);
  if (t.filter && !evalCond(eng.s, t.filter, ctx)) return;
  if (t.limit) {
    const k = `${t.limit}:${key}`;
    const used = c.counters[k] ?? 0;
    if (used >= (t.limitCount ?? 1)) return;
    c.counters[k] = used + 1;
  }
  for (const eff of t.effects) acc.push({ t: 'effect', eff, ctx });
}

/** トリガを集め、順序を保ったまま1つのまとまりとして先頭に入れる */
function fire(eng: Eng, kind: EventKind, info: EvInfo): void {
  const s = eng.s;
  const c = C(eng);
  const acc: QAction[] = [];
  const ev = { ...info };
  // プレイヤー側: レリック(10) → 式(20) → 状態(30、Phase 2 は無し) → 札(40)
  s.run.relics.forEach((rid, i) => {
    const r = RELICS[rid];
    r.triggers?.forEach((t, j) => { if (t.on === kind) tryTrigger(eng, `relic:${i}:${rid}:${j}`, t, { owner: PLAYER, event: ev }, acc); });
  });
  [...c.player.powers].sort((a, b) => a.order - b.order).forEach((p) => {
    POWERS[p.id].triggers.forEach((t, j) => {
      if (t.on === kind) tryTrigger(eng, `power:${p.id}:${j}`, t, { owner: PLAYER, powerAmount: p.amount, event: ev }, acc);
    });
  });
  for (const card of c.hand) {
    const def = CARDS[card.defId];
    def.triggers?.forEach((t, j) => {
      if (t.on === kind) tryTrigger(eng, `card:${card.uid}:${j}`, t, { owner: PLAYER, cardUid: card.uid, params: cardView(card.defId, card.upgraded).params, event: ev }, acc);
    });
  }
  // 敵側: 左から順
  for (const e of c.enemies) {
    if (!e.alive) continue;
    ENEMIES[e.defId].passives?.forEach((t, j) => {
      if (t.on === kind) tryTrigger(eng, `enemy:${e.uid}:${j}`, t, { owner: e.uid, event: ev }, acc);
    });
  }
  if (acc.length === 0) return;
  if (eng.triggered) eng.triggered.push(...acc);
  else c.queue.unshift(...acc);
}

// ------------------------------------------------------------
// 状態異常
// ------------------------------------------------------------

export function addStatus(eng: Eng, unit: UnitId, id: StatusId, amount: number, source: UnitId): void {
  if (amount === 0 || !isAlive(eng.s, unit)) return;
  const c = C(eng);
  const list = statusesOf(eng.s, unit);
  const def = STATUSES[id];
  let inst = list.find((x) => x.id === id);
  if (!inst) {
    if (def.value === 'duration' && amount < 0) return;
    inst = { id, value: 0, fresh: false, order: ++c.seq };
    list.push(inst);
  }
  inst.value += amount;
  // 2.2: 敵ターン中に付与された持続は、そのラウンドの終了時には減らさない（付与直後フラグ）
  if (def.value === 'duration' && c.phase === 'enemy') inst.fresh = true;
  if (inst.value === 0 || (def.value === 'duration' && inst.value < 0)) list.splice(list.indexOf(inst), 1);
  emit(eng, 'statusApplied', { target: unit, source, status: id, amount });
}

// ------------------------------------------------------------
// ダメージの適用（DM6〜DM8）
// ------------------------------------------------------------

function execHit(eng: Eng, a: Extract<QAction, { t: 'hit' }>): void {
  const s = eng.s;
  const c = C(eng);
  let target = a.target;
  if (target === '?random') {
    const alive = aliveEnemies(c);
    if (alive.length === 0) return;
    target = stream(s, 'misc').pick(alive).uid;
  }
  if (!isAlive(s, target)) return; // 2.4.4 対象を失った
  if (a.kind === 'attack' && a.source !== PLAYER && !isAlive(s, a.source)) return;
  const dmg = computeDamage(s, a.kind === 'hpLoss' ? null : a.source, a.kind === 'hpLoss' ? null : target, a.amount, a.kind);
  let blocked = 0;
  if (a.kind !== 'hpLoss') {
    const b = blockOf(s, target);
    blocked = Math.min(b, dmg); // DM6
    setBlock(s, target, b - blocked);
  }
  const loss = dmg - blocked;
  eng.out.push({ type: 'damage', source: a.source, target, amount: dmg, blocked, loss, kind: a.kind });
  if (a.kind === 'attack') fire(eng, 'attacked', { target, source: a.source, amount: dmg });
  if (loss > 0) {
    if (target === PLAYER) {
      s.run.hp -= loss;
      c.hpLostThisCombat += loss;
    } else {
      const e = enemyById(c, target)!;
      e.hp -= loss;
    }
    fire(eng, 'hpLost', { target, source: a.source, amount: loss }); // DM7
    if (a.kind !== 'hpLoss') fire(eng, 'damageDealt', { target, source: a.source, amount: loss });
  }
  if (target !== PLAYER) {
    const e = enemyById(c, target)!;
    if (e.hp <= 0) {
      e.hp = 0;
      e.alive = false; // DM8
      e.block = 0;
      e.intent = null;
      emit(eng, 'enemyDied', { target, source: a.source });
    }
  }
}

// ------------------------------------------------------------
// 効果の解決
// ------------------------------------------------------------

function defaultSel(ctx: EffectCtx, forBlock: boolean): TargetSel {
  if (forBlock) return 'self';
  if (ctx.owner !== PLAYER) return 'player';
  return ctx.defaultSel ?? 'self';
}

/** 対象を解決する。'?random' は実行時に選ぶことを表す */
function resolveTargets(eng: Eng, sel: TargetSel, ctx: EffectCtx): UnitId[] {
  const c = C(eng);
  switch (sel) {
    case 'target': return ctx.target && isAlive(eng.s, ctx.target) ? [ctx.target] : [];
    case 'self': return [ctx.owner];
    case 'player': return [PLAYER];
    case 'allEnemies': return aliveEnemies(c).map((e) => e.uid);
    case 'randomEnemy': return ['?random'];
    case 'eventTarget': return ctx.event?.target ? [ctx.event.target] : [];
    case 'eventSource': return ctx.event?.source ? [ctx.event.source] : [];
  }
}

function pickRandomAlive(eng: Eng): UnitId[] {
  const alive = aliveEnemies(C(eng));
  if (!alive.length) return [];
  return [stream(eng.s, 'misc').pick(alive).uid];
}

export function execEffect(eng: Eng, eff: Effect, ctx: EffectCtx): void {
  const s = eng.s;
  const c = C(eng);
  const val = (v: Parameters<typeof evalValue>[1]) => evalValue(s, v, ctx);
  switch (eff.op) {
    case 'damage': {
      const base = val(eff.amount);
      const times = eff.times !== undefined ? val(eff.times) : 1;
      const sel = eff.target ?? defaultSel(ctx, false);
      const kind = eff.kind ?? 'attack';
      if (ctx.owner === PLAYER && ctx.cardUid && kind === 'attack') c.currentAttackMax = Math.max(c.currentAttackMax, base);
      const hits: QAction[] = [];
      for (let i = 0; i < times; i++) {
        // 全体効果は各回の実行時点の生存者に当てる
        const targets = sel === 'allEnemies' ? null : resolveTargets(eng, sel, ctx);
        if (sel === 'allEnemies') {
          for (const e of c.enemies) hits.push({ t: 'hit', source: ctx.owner, target: e.uid, amount: base, kind, ctx });
        } else {
          for (const t of targets!) hits.push({ t: 'hit', source: ctx.owner, target: t, amount: base, kind, ctx });
        }
      }
      pushFront(eng, hits);
      break;
    }
    case 'block': {
      const sel = eff.target ?? defaultSel(ctx, true);
      for (const u of resolveTargets(eng, sel, ctx)) {
        if (!isAlive(s, u)) continue;
        const amt = computeBlock(s, u, val(eff.amount), eff.raw);
        setBlock(s, u, blockOf(s, u) + amt);
        emit(eng, 'blockGained', { target: u, amount: amt });
      }
      break;
    }
    case 'applyStatus': {
      const sel = eff.target ?? defaultSel(ctx, false);
      let targets = resolveTargets(eng, sel, ctx);
      if (targets[0] === '?random') targets = pickRandomAlive(eng);
      const amt = val(eff.amount);
      for (const u of targets) addStatus(eng, u, eff.status, amt, ctx.owner);
      break;
    }
    case 'draw': {
      const n = val(eff.count);
      const steps: QAction[] = [];
      for (let i = 0; i < n; i++) steps.push({ t: 'step', step: 'drawOne' });
      pushFront(eng, steps);
      break;
    }
    case 'gainEnergy': {
      const n = val(eff.amount);
      c.player.energy += n;
      emit(eng, 'energyGained', { amount: n });
      break;
    }
    case 'addCard': {
      const n = eff.count !== undefined ? val(eff.count) : 1;
      for (let i = 0; i < n; i++) {
        const card: CardInst = { uid: newUid(eng, 'g'), defId: eff.card, upgraded: false };
        putInZone(eng, card, eff.to, true);
        eng.out.push({ type: 'cardAdded', card: eff.card, to: eff.to });
      }
      break;
    }
    case 'moveCards': {
      const from = c[eff.from];
      const cands = from.filter((x) => matchesFilter(x, eff.filter));
      const want = eff.count === 'all' ? cands.length : Math.min(val(eff.count), cands.length);
      if (eff.choose === 'player' && cands.length > want && want > 0) {
        // 効果の途中の入力: pending に選択肢を書いて止まる（8.2）
        s.pending = {
          kind: 'combatPick', from: eff.from, to: eff.to, uids: cands.map((x) => x.uid), count: want,
          setCostZero: !!eff.setCostZero, title: `${zoneName(eff.from)}から札を${want}枚選ぶ`,
        };
        break;
      }
      let picked: CardInst[];
      if (eff.choose === 'random') {
        const pool = [...cands];
        stream(s, 'misc').shuffle(pool);
        picked = pool.slice(0, want);
      } else if (eff.choose === 'top') {
        picked = cands.slice(-want);
      } else {
        picked = cands.slice(0, want);
      }
      moveCardList(eng, eff.from, eff.to, picked.map((x) => x.uid), !!eff.setCostZero);
      break;
    }
    case 'applyPower': {
      const amt = val(eff.amount);
      const ex = c.player.powers.find((p) => p.id === eff.power);
      if (ex) ex.amount += amt;
      else c.player.powers.push({ id: eff.power, amount: amt, order: ++c.seq });
      eng.out.push({ type: 'power', power: eff.power, amount: amt });
      break;
    }
    case 'setChainWildcard': c.chain.wildcard = true; eng.out.push({ type: 'wildcard' }); break;
    case 'cancelExhaust': c.cancelExhaust = true; break;
    case 'summon': {
      if (!canSummon(c, eff.enemy, eff.max)) break;
      const def = ENEMIES[eff.enemy];
      const e = makeEnemy(eng, def.id);
      c.enemies.push(e);
      eng.out.push({ type: 'summon', enemy: e.uid, defId: def.id });
      decideIntent(s, e); // 召喚された直後にその場で予告を決める
      break;
    }
    case 'removeDebuffs': {
      const sel = eff.target ?? 'self';
      for (const u of resolveTargets(eng, sel, ctx)) {
        const list = statusesOf(s, u);
        for (let i = list.length - 1; i >= 0; i--) {
          const d = STATUSES[list[i].id];
          if (d.kind === 'debuff' || ((list[i].id === 'strength' || list[i].id === 'dex') && list[i].value < 0)) list.splice(i, 1);
        }
        eng.out.push({ type: 'cleanse', target: u });
      }
      break;
    }
    case 'setPhase': {
      const e = enemyById(c, ctx.owner);
      if (e) e.ai.phase = eff.phase;
      eng.out.push({ type: 'phase', target: ctx.owner, phase: eff.phase });
      break;
    }
    case 'loseHp': {
      const sel = eff.target ?? 'player';
      for (const u of resolveTargets(eng, sel, ctx)) pushFront(eng, [{ t: 'hit', source: ctx.owner, target: u, amount: val(eff.amount), kind: 'hpLoss', ctx }]);
      break;
    }
    case 'heal': {
      const n = val(eff.amount);
      const before = s.run.hp;
      s.run.hp = Math.min(s.run.maxHp, s.run.hp + n);
      eng.out.push({ type: 'heal', target: PLAYER, amount: s.run.hp - before });
      break;
    }
    case 'if': {
      const branch = evalCond(s, eff.cond, ctx) ? eff.then : eff.else ?? [];
      pushFront(eng, branch.map((e) => ({ t: 'effect', eff: e, ctx })));
      break;
    }
    case 'repeat': {
      const n = val(eff.times);
      const acts: QAction[] = [];
      for (let i = 0; i < n; i++) for (const e of eff.effects) acts.push({ t: 'effect', eff: e, ctx });
      pushFront(eng, acts);
      break;
    }
    case 'custom': {
      const h = CUSTOM_HANDLERS[eff.handler];
      if (!h) throw new Error(`custom ハンドラ ${eff.handler} が未登録`);
      h(eng, ctx, eff.params ?? {});
      break;
    }
    default:
      throw new Error(`戦闘中に使えない op: ${eff.op}`);
  }
}

function zoneName(z: Zone): string {
  return { draw: '山札', hand: '手札', discard: '捨て札', exhaust: '祓い札' }[z];
}

/** 札を領域に置く。手札が上限なら捨て札へ。山札へはランダムな位置に差し込む */
function putInZone(eng: Eng, card: CardInst, to: Zone, randomInsert = false): void {
  const c = C(eng);
  if (to === 'hand' && c.hand.length >= BALANCE.handMax) {
    c.discard.push(card);
    return;
  }
  if (to === 'draw' && randomInsert) {
    const pos = stream(eng.s, `shuffle:${c.floor}`).int(c.draw.length + 1);
    c.draw.splice(pos, 0, card);
    return;
  }
  c[to].push(card);
  if (to === 'exhaust') emit(eng, 'cardExhausted', { cardUid: card.uid, cardType: CARDS[card.defId].type });
}

export function moveCardList(eng: Eng, from: Zone, to: Zone, uids: string[], setCostZero: boolean): void {
  const c = C(eng);
  let moved = 0;
  for (const uid of uids) {
    const i = c[from].findIndex((x) => x.uid === uid);
    if (i < 0) continue;
    const [card] = c[from].splice(i, 1);
    if (setCostZero) card.tempCostZero = true;
    putInZone(eng, card, to);
    moved++;
  }
  c.counters['lastCount'] = moved;
  eng.out.push({ type: 'moveCards', from, to, count: moved });
}

export function canSummon(c: CombatState, enemyId: string, max: number): boolean {
  const alive = aliveEnemies(c);
  return alive.filter((e) => e.defId === enemyId).length < max && alive.length < BALANCE.maxEnemies;
}

function makeEnemy(eng: Eng, defId: string): EnemyState {
  const c = C(eng);
  const def = ENEMIES[defId];
  const hp = stream(eng.s, `ai:${c.floor}`).range(def.hp[0], def.hp[1]);
  return {
    uid: `e${++c.seq}`, defId, hp, maxHp: hp, block: 0, statuses: [], alive: true, intent: null,
    ai: { seq: {}, history: [], used: {}, cooldown: {}, phase: null },
  };
}

// ------------------------------------------------------------
// ドロー（2.4.6）
// ------------------------------------------------------------

function drawOne(eng: Eng): void {
  const c = C(eng);
  if (c.draw.length === 0) {
    if (c.discard.length === 0) return;
    c.draw = c.discard;
    c.discard = [];
    stream(eng.s, `shuffle:${c.floor}`).shuffle(c.draw);
    emit(eng, 'shuffled', {});
  }
  const card = c.draw.pop()!; // 配列の末尾を山札の一番上とする
  if (c.hand.length >= BALANCE.handMax) {
    c.discard.push(card);
    eng.out.push({ type: 'drawOverflow', cardUid: card.uid });
    return;
  }
  c.hand.push(card);
  emit(eng, 'cardDrawn', { cardUid: card.uid, cardType: CARDS[card.defId].type });
}

// ------------------------------------------------------------
// ターン進行（CS / PS / PE / ET / RE）
// ------------------------------------------------------------

const PS_STEPS = ['PS1', 'PS2', 'PS3', 'PS4', 'PS5', 'PS6', 'PS7', 'PS8', 'PS9'];

function steps(names: string[]): QAction[] {
  return names.map((step) => ({ t: 'step', step }));
}

function execStep(eng: Eng, step: string, enemyUid?: string): void {
  const s = eng.s;
  const c = C(eng);
  switch (step) {
    case 'CS3': fire(eng, 'combatStart', {}); break;
    case 'CS4': for (const e of c.enemies) if (e.alive) decideIntent(s, e); emitIntents(eng); break;
    case 'PS1':
      c.round++;
      c.phase = 'player';
      for (const k of Object.keys(c.counters)) if (k.startsWith('turn:')) delete c.counters[k];
      c.cardsPlayedThisTurn = 0;
      eng.out.push({ type: 'turnStart', round: c.round });
      break;
    case 'PS2':
      if (!c.player.powers.some((p) => POWERS[p.id].flags?.retainBlock)) c.player.block = 0;
      break;
    case 'PS3': c.player.energy = c.player.maxEnergy; break;
    case 'PS4': processPoison(eng, PLAYER); break;
    case 'PS5': fire(eng, 'turnStart', {}); break;
    case 'PS6': {
      const extra = c.player.statuses.find((x) => x.id === 'nextDraw');
      const n = BALANCE.drawPerTurn + (extra?.value ?? 0);
      if (extra) c.player.statuses.splice(c.player.statuses.indexOf(extra), 1);
      pushFront(eng, Array.from({ length: n }, () => ({ t: 'step', step: 'drawOne' }) as QAction));
      break;
    }
    case 'PS7': break; // 「ドロー後」トリガ: Phase 2 の定義には無い
    case 'PS8': c.chain = { count: 0, last: null, wildcard: c.chain.wildcard }; break;
    case 'PS9': c.phase = 'player'; break;
    case 'drawOne': drawOne(eng); break;
    case 'PE1': fire(eng, 'turnEnd', {}); break;
    case 'PE2': {
      const hand = c.hand;
      c.hand = [];
      for (const card of hand) {
        const kw = cardView(card.defId, card.upgraded).keywords;
        if (kw.includes('ethereal')) { c.exhaust.push(card); emit(eng, 'cardExhausted', { cardUid: card.uid, cardType: CARDS[card.defId].type }); }
        else if (kw.includes('retain')) c.hand.push(card);
        else c.discard.push(card);
      }
      break;
    }
    case 'PE3':
      for (const z of ['draw', 'hand', 'discard', 'exhaust'] as Zone[]) for (const card of c[z]) delete card.tempCostZero;
      break;
    case 'ET0':
      c.phase = 'enemy';
      eng.out.push({ type: 'enemyTurn' });
      pushFront(eng, aliveEnemies(c).map((e) => ({ t: 'step', step: 'ET1', enemy: e.uid }) as QAction));
      break;
    case 'ET1': {
      const e = enemyById(c, enemyUid!);
      if (!e || !e.alive) break;
      e.block = 0; // ET1a
      processPoison(eng, e.uid); // ET1b
      pushFront(eng, [{ t: 'step', step: 'ET1c', enemy: e.uid }, { t: 'step', step: 'ET1d', enemy: e.uid }]);
      break;
    }
    case 'ET1c': break; // 敵の「ターン開始時」トリガ: Phase 2 の定義には無い
    case 'ET1d': {
      const e = enemyById(c, enemyUid!);
      if (!e || !e.alive || !e.intent) break;
      executeMove(eng, e);
      break;
    }
    case 'ET2': fire(eng, 'enemyTurnEnd', {}); break;
    case 'RE1': {
      const units: UnitId[] = [PLAYER, ...aliveEnemies(c).map((e) => e.uid)];
      for (const u of units) {
        const list = statusesOf(s, u);
        for (let i = list.length - 1; i >= 0; i--) {
          const st = list[i];
          if (STATUSES[st.id].value !== 'duration') continue;
          if (st.fresh) { st.fresh = false; continue; }
          st.value--;
          if (st.value <= 0) list.splice(i, 1);
        }
      }
      break;
    }
    case 'RE2':
      for (const e of c.enemies) if (e.alive) decideIntent(s, e);
      emitIntents(eng);
      break;
    case 'RE3': pushFront(eng, steps(PS_STEPS)); break;
    default: throw new Error(`不明な手順 ${step}`);
  }
}

function emitIntents(eng: Eng): void {
  eng.out.push({ type: 'intents', intents: C(eng).enemies.map((e) => [e.uid, e.intent]) });
}

function processPoison(eng: Eng, unit: UnitId): void {
  const list = statusesOf(eng.s, unit);
  const p = list.find((x) => x.id === 'poison');
  if (!p || p.value <= 0) return;
  const amount = p.value;
  p.value--;
  if (p.value <= 0) list.splice(list.indexOf(p), 1);
  // 祟は結界を無視する HP 喪失（DM の HP 喪失の経路を通す）
  execHit(eng, { t: 'hit', source: unit, target: unit, amount, kind: 'hpLoss', ctx: { owner: unit } });
}

/** 5.3-4: 実行時に成り立たない行動は fallback を実行する */
function executeMove(eng: Eng, e: EnemyState): void {
  const c = C(eng);
  const def = ENEMIES[e.defId];
  let moveId: string | undefined = e.intent!;
  let move = def.moves[moveId];
  const feasible = (m: typeof move) => m.effects.every((x) => x.op !== 'summon' || canSummon(c, x.enemy, x.max));
  if (!feasible(move)) {
    moveId = move.fallback;
    if (!moveId) return;
    move = def.moves[moveId];
  }
  eng.out.push({ type: 'enemyMove', enemy: e.uid, move: moveId, name: move.name });
  const ctx: EffectCtx = { owner: e.uid };
  pushFront(eng, move.effects.map((eff) => ({ t: 'effect', eff, ctx }) as QAction));
}

// ------------------------------------------------------------
// 札を使う（PC1〜PC9）
// ------------------------------------------------------------

export function effectiveCost(card: CardInst): number | 'X' | null {
  const v = cardView(card.defId, card.upgraded);
  if (v.cost === null || v.keywords.includes('unplayable')) return null;
  if (v.cost === 'X') return 'X';
  return card.tempCostZero ? 0 : Math.max(0, v.cost);
}

/** PC1 の検証。理由の文字列を返す（使えるなら null） */
export function canPlay(s: GameState, uid: string, target?: UnitId): string | null {
  const c = s.combat;
  if (!c || c.result || c.phase !== 'player') return '行動フェイズではない';
  if (s.pending) return '選択待ち';
  const card = c.hand.find((x) => x.uid === uid);
  if (!card) return '手札にない';
  const cost = effectiveCost(card);
  if (cost === null) return '使用不可';
  if (cost !== 'X' && cost > c.player.energy) return '霊力が足りない';
  const v = cardView(card.defId, card.upgraded);
  if (v.target === 'enemy') {
    if (!target) return '対象が必要';
    const e = enemyById(c, target);
    if (!e || !e.alive) return '対象がいない';
  }
  return null;
}

export function playCard(eng: Eng, uid: string, target?: UnitId): void {
  const c = C(eng);
  const card = c.hand.find((x) => x.uid === uid)!;
  const v = cardView(card.defId, card.upgraded);
  // PC2 コスト確定
  const cost = effectiveCost(card)!;
  const x = cost === 'X' ? c.player.energy : undefined;
  // PC3 支払い
  c.player.energy -= cost === 'X' ? c.player.energy : cost;
  // PC4 移動
  c.hand.splice(c.hand.indexOf(card), 1);
  c.limbo.push(card);
  // PC5 連判定
  let chained = false;
  let count = c.chain.count;
  if (v.keywords.includes('neutral')) {
    // 中立: 連の状態を変えない
  } else if (v.element === null) {
    count = 0;
    c.chain.count = 0;
    c.chain.last = null;
  } else {
    if (c.chain.wildcard) {
      chained = true;
      count = Math.max(c.chain.count, 1) + 1;
      c.chain.wildcard = false;
    } else if (c.chain.last && GENERATES[c.chain.last] === v.element) {
      chained = true;
      count = c.chain.count + 1;
    } else {
      count = 1;
    }
    c.chain.count = count;
    c.chain.last = v.element;
  }
  c.cardsPlayedThisTurn++;
  c.currentAttackMax = 0;
  c.cancelExhaust = false;
  eng.out.push({ type: 'cardPlayed', cardUid: uid, defId: card.defId, target, chained, chainCount: count, x });
  const sel: TargetSel = v.target === 'enemy' ? 'target' : v.target === 'allEnemies' ? 'allEnemies' : v.target === 'randomEnemy' ? 'randomEnemy' : 'self';
  const ctx: EffectCtx = { owner: PLAYER, target, cardUid: uid, chained, chainCount: count, x, params: v.params, singleTarget: v.target === 'enemy', defaultSel: sel };
  const acts: QAction[] = [];
  if (chained) acts.push({ t: 'emit', ev: { type: 'chainReached', count } });
  // PC6 使用時トリガ
  acts.push({ t: 'emit', ev: { type: 'cardPlayed', cardUid: uid, cardType: v.type } });
  // PC7 効果解決
  for (const eff of v.effects) acts.push({ t: 'effect', eff, ctx });
  // PC8・PC9
  acts.push({ t: 'finishCard', uid, ctx });
  c.queue.push(...acts);
  if (chained) eng.out.push({ type: 'chain', count });
  runQueue(eng);
}

function finishCard(eng: Eng, uid: string, _ctx: EffectCtx): void {
  const c = C(eng);
  const i = c.limbo.findIndex((x) => x.uid === uid);
  if (i < 0) return;
  const [card] = c.limbo.splice(i, 1);
  const v = cardView(card.defId, card.upgraded);
  delete card.tempCostZero;
  if (v.type === 'attack') c.lastPlayerAttack = c.currentAttackMax;
  // PC8 行き先
  if (v.type === 'power') c.powerCards.push(card);
  else if (v.keywords.includes('exhaust') && !c.cancelExhaust) {
    c.exhaust.push(card);
    emit(eng, 'cardExhausted', { cardUid: card.uid, cardType: v.type });
  } else c.discard.push(card);
  c.cancelExhaust = false;
  // PC9 解決後トリガ
  emit(eng, 'cardResolved', { cardUid: card.uid, cardType: v.type });
}

export function endTurn(eng: Eng): void {
  const c = C(eng);
  c.queue.push(...steps(['PE1', 'PE2', 'PE3', 'ET0', 'ET2', 'RE1', 'RE2', 'RE3']));
  runQueue(eng);
}

/** 効果の途中の選択（逆巻く渦）を確定して解決を再開する */
export function resolveCombatPick(eng: Eng, uids: string[]): void {
  const p = eng.s.pending;
  if (!p || p.kind !== 'combatPick') return;
  eng.s.pending = undefined;
  moveCardList(eng, p.from, p.to, uids, p.setCostZero);
  runQueue(eng);
}

// ------------------------------------------------------------
// 戦闘開始（CS1〜CS5）
// ------------------------------------------------------------

export function startCombat(eng: Eng, kind: CombatState['kind'], encounterId: string, enemyIds: string[], floor: number): void {
  const s = eng.s;
  const c: CombatState = {
    floor, kind, encounterId, round: 0, phase: 'player',
    player: { block: 0, energy: 0, maxEnergy: BALANCE.energy, statuses: [], powers: [] },
    enemies: [], draw: [], hand: [], discard: [], exhaust: [], limbo: [], powerCards: [], generated: 0,
    chain: { count: 0, last: null, wildcard: false }, queue: [], actionCount: 0, cardsPlayedThisTurn: 0,
    lastPlayerAttack: 0, currentAttackMax: 0, cancelExhaust: false, counters: {}, result: null, hpLostThisCombat: 0, seq: 0,
  };
  s.combat = c;
  // CS1
  const deck = s.run.deck.map((x) => ({ uid: x.uid, defId: x.defId, upgraded: x.upgraded }));
  stream(s, `shuffle:${floor}`).shuffle(deck);
  const innate = deck.filter((x) => cardView(x.defId, x.upgraded).keywords.includes('innate'));
  c.draw = [...deck.filter((x) => !innate.includes(x)), ...innate];
  // CS2
  for (const id of enemyIds) c.enemies.push(makeEnemy(eng, id));
  eng.out.push({ type: 'combatStart', kind, enemies: c.enemies.map((e) => e.defId) });
  // CS3〜CS5
  c.queue.push(...steps(['CS3', 'CS4', ...PS_STEPS]));
  runQueue(eng);
}
