// 9.2 シナリオテスト用の小さな DSL。盤面を宣言的に作り、コマンドを流して状態とイベント列を確かめる。
import { expect } from 'vitest';
import { setAutoFreeze } from 'immer';
import { dispatch } from '../../src/core/engine';
import { newGame } from '../../src/core/run/run';
import { makeEng, startCombat } from '../../src/core/combat/engine';
import { ENEMIES } from '../../src/core/data/enemies';
import type { CardInst, Command, GameEvent, GameState, StatusId } from '../../src/core/model/types';

setAutoFreeze(false);

// テスト専用の敵（定義データには含めない）
ENEMIES['dummy'] = { id: 'dummy', name: '木偶', hp: [50, 50], moves: { wait: { name: '待機', effects: [] } }, ai: { kind: 'sequence', order: ['wait'] } };
ENEMIES['puncher'] = { id: 'puncher', name: '殴り木偶', hp: [50, 50], moves: { punch: { name: '殴る', effects: [{ op: 'damage', amount: 10 }] } }, ai: { kind: 'sequence', order: ['punch'] } };

export interface EnemySpec { id: string; hp?: number; block?: number; statuses?: Partial<Record<StatusId, number>>; intent?: string }

export class Scenario {
  name: string;
  private handIds: (string | [string, boolean])[] = [];
  private drawIds: string[] = [];
  private discardIds: string[] = [];
  private enemySpecs: EnemySpec[] = [];
  private energyVal = 3;
  private hpVal: number | null = null;
  private playerStatuses: Partial<Record<StatusId, number>> = {};
  private relicIds: string[] | null = null;
  private powerList: { id: string; amount: number }[] = [];
  private blockVal = 0;
  state!: GameState;
  events: GameEvent[] = [];
  private built = false;

  constructor(name: string) { this.name = name; }
  hand(...ids: (string | [string, boolean])[]) { this.handIds = ids; return this; }
  draw(...ids: string[]) { this.drawIds = ids; return this; }
  discard(...ids: string[]) { this.discardIds = ids; return this; }
  energy(n: number) { this.energyVal = n; return this; }
  hp(n: number) { this.hpVal = n; return this; }
  block(n: number) { this.blockVal = n; return this; }
  status(st: StatusId, n: number) { this.playerStatuses[st] = n; return this; }
  relics(...ids: string[]) { this.relicIds = ids; return this; }
  power(id: string, amount: number) { this.powerList.push({ id, amount }); return this; }
  enemy(id: string, opts: Omit<EnemySpec, 'id'> = {}) { this.enemySpecs.push({ id, ...opts }); return this; }

  build(): this {
    if (this.built) return this;
    this.built = true;
    const s = newGame('scenario');
    s.run.relics = this.relicIds ?? [];
    if (this.hpVal !== null) s.run.hp = this.hpVal;
    s.screen = 'combat';
    s.run.floor = 1;
    const eng = makeEng(s, []);
    startCombat(eng, 'normal', 'test', this.enemySpecs.map((e) => e.id), 1);
    const c = s.combat!;
    let n = 0;
    const mk = (x: string | [string, boolean]): CardInst => {
      const [defId, upgraded] = Array.isArray(x) ? x : [x, false];
      return { uid: `t${++n}`, defId, upgraded };
    };
    c.hand = this.handIds.map(mk);
    c.draw = this.drawIds.map(mk);
    c.discard = this.discardIds.map(mk);
    c.player.energy = this.energyVal;
    c.player.block = this.blockVal;
    c.player.statuses = Object.entries(this.playerStatuses).map(([id, value], i) => ({ id: id as StatusId, value: value!, fresh: false, order: 100 + i }));
    c.player.powers = this.powerList.map((p, i) => ({ ...p, order: 200 + i }));
    this.enemySpecs.forEach((spec, i) => {
      const e = c.enemies[i];
      if (spec.hp !== undefined) { e.hp = spec.hp; e.maxHp = Math.max(e.maxHp, spec.hp); }
      if (spec.block !== undefined) e.block = spec.block;
      e.statuses = Object.entries(spec.statuses ?? {}).map(([id, value], j) => ({ id: id as StatusId, value: value!, fresh: false, order: 300 + j }));
      if (spec.intent) e.intent = spec.intent;
    });
    this.state = s;
    return this;
  }

  cmd(c: Command): this {
    this.build();
    const r = dispatch(this.state, c);
    if (r.rejected) throw new Error(`[${this.name}] コマンドが拒否された: ${JSON.stringify(c)} → ${r.rejected}`);
    this.state = r.state;
    this.events.push(...r.events);
    return this;
  }

  uidOf(defId: string): string {
    this.build();
    const card = this.state.combat!.hand.find((x) => x.defId === defId);
    if (!card) throw new Error(`[${this.name}] 手札に ${defId} がない`);
    return card.uid;
  }

  enemyUid(i: number): string { this.build(); return this.state.combat!.enemies[i].uid; }

  play(defId: string, target?: number): this {
    const uid = this.uidOf(defId);
    return this.cmd({ type: 'PlayCard', uid, target: target !== undefined ? this.enemyUid(target) : undefined });
  }

  endTurn(): this { return this.cmd({ type: 'EndTurn' }); }

  get combat() { this.build(); return this.state.combat!; }

  expectEnemyHp(i: number, hp: number): this { expect(this.combat.enemies[i].hp, `${this.name}: 敵${i}の HP`).toBe(hp); return this; }
  expectPlayerHp(hp: number): this { expect(this.state.run.hp, `${this.name}: プレイヤーの HP`).toBe(hp); return this; }
  expectBlock(b: number): this { expect(this.combat.player.block, `${this.name}: 結界`).toBe(b); return this; }

  /** 指定したイベントがこの順で現れる（間に別のイベントがあってもよい） */
  expectEvents(...specs: [string, Record<string, unknown>?][]): this {
    let i = 0;
    for (const ev of this.events) {
      if (i >= specs.length) break;
      const [type, fields] = specs[i];
      if (ev.type === type && Object.entries(fields ?? {}).every(([k, v]) => ev[k] === v)) i++;
    }
    expect(i, `${this.name}: イベント列 ${JSON.stringify(specs)} が見つからない`).toBe(specs.length);
    return this;
  }
}

export const scenario = (name: string) => new Scenario(name);
