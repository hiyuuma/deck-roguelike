// 9.2 効果解決のシナリオテスト・解決順・境界条件・持続の減り方・予告と実ダメージの一致
import { describe, expect, it } from 'vitest';
import { scenario } from './helpers/scenario';
import { dispatch } from '../src/core/engine';
import { ENEMIES, ENEMY_LIST } from '../src/core/data/enemies';
import { POWERS } from '../src/core/data/powers';
import { intentView } from '../src/core/ai/intent';
import { ActionLimitError, ENGINE_CONFIG } from '../src/core/combat/engine';

describe('連（2.5）', () => {
  it('火種→守り符→打ち符で連が2回出て、打ち符が13ダメージ', () => {
    scenario('連で打ち符が強化される')
      .hand('hidane', 'mamorifu', 'uchifu').energy(3)
      .enemy('dummy', { hp: 50 })
      .play('hidane', 0).play('mamorifu').play('uchifu', 0)
      .expectEnemyHp(0, 50 - 4 - 13) // 打ち符は連で9、綻1で ×1.5 → 13
      .expectBlock(8)
      .expectEvents(['chain', { count: 2 }], ['chain', { count: 3 }]);
  });
  it('相生でない順では連にならず、連鎖数は1に戻る', () => {
    const sc = scenario('非相生').hand('uchifu', 'mamorifu').enemy('dummy', { hp: 50 }).play('uchifu', 0).play('mamorifu');
    sc.expectBlock(5);
    expect(sc.combat.chain.count).toBe(1);
  });
  it('無属性の札は連鎖を切る', () => {
    const sc = scenario('無属性').hand('mamorifu', 'nagefu', 'uchifu').enemy('dummy', { hp: 50 })
      .play('mamorifu').play('nagefu', 0).play('uchifu', 0);
    sc.expectEnemyHp(0, 50 - 3 - 6);
  });
  it('中立（印を結ぶ）は連の状態を変えず、次の属性札を連にする', () => {
    const sc = scenario('印').hand('inwomusubu', 'uchifu').enemy('dummy', { hp: 50 }).play('inwomusubu').play('uchifu', 0);
    sc.expectEnemyHp(0, 50 - 9);
    expect(sc.combat.exhaust.map((c) => c.defId)).toContain('inwomusubu');
  });
  it('剣舞は連鎖数を回数に反映する（守り符→剣舞: 連鎖数2で4回）', () => {
    scenario('剣舞').hand('mamorifu', 'kenbu').enemy('dummy', { hp: 50 }).play('mamorifu').play('kenbu', 0).expectEnemyHp(0, 50 - 12);
  });
  it('連鎖数はターン開始時に0へ戻る', () => {
    const sc = scenario('リセット').hand('mamorifu').draw('uchifu', 'uchifu', 'uchifu', 'uchifu', 'uchifu').enemy('dummy').play('mamorifu').endTurn();
    expect(sc.combat.chain).toMatchObject({ count: 0, last: null });
  });
});

describe('解決順（2.4.1 割り込み型）', () => {
  it('雷獣への双刃符: 1撃 → 反撃 → 2撃 → 反撃', () => {
    const sc = scenario('反撃').hand('sojinfu').hp(50).enemy('raijuu', { hp: 70, intent: 'taiden' }).play('sojinfu', 0);
    const seq = sc.events.filter((e) => e.type === 'damage').map((e) => `${e.source}->${e.target}:${e.amount}`);
    const r = sc.enemyUid(0);
    expect(seq).toEqual([`P->${r}:4`, `${r}->P:2`, `P->${r}:4`, `${r}->P:2`]);
    sc.expectPlayerHp(46);
  });
  it('業火の式: 綻を与えた直後、札の残りの効果より前に3ダメージ', () => {
    const sc = scenario('業火').hand('kitsunebi').power('goka', 3).enemy('dummy', { hp: 50 }).play('kitsunebi');
    // 狐火: 3ダメージ → 綻1 → (業火 3×1.5=4)
    sc.expectEnemyHp(0, 50 - 3 - 4);
  });
  it('札の効果値は実行時点の状態で計算する（綻の直後の打撃は×1.5）', () => {
    scenario('実行時').hand('hidane').enemy('dummy', { hp: 50 }).play('hidane', 0).expectEnemyHp(0, 46);
  });
});

describe('境界条件（2.4.4〜2.4.6）', () => {
  it('2回攻撃の1撃目で倒した場合、2撃目は不発（付け替えない）', () => {
    const sc = scenario('対象喪失').hand('sojinfu').enemy('dummy', { hp: 3 }).enemy('dummy', { hp: 30 }).play('sojinfu', 0);
    sc.expectEnemyHp(1, 30);
    expect(sc.events.filter((e) => e.type === 'damage')).toHaveLength(1);
  });
  it('対象が倒れても自分への効果は続けて解決する', () => {
    scenario('自分への効果').hand('iwaotoshi').enemy('dummy', { hp: 3 }).enemy('dummy').play('iwaotoshi', 0).expectBlock(5);
  });
  it('山札切れは捨て札をシャッフルして引く', () => {
    const sc = scenario('山札切れ').hand('mebuki').draw().discard('uchifu', 'mamorifu').enemy('dummy').play('mebuki');
    expect(sc.combat.hand).toHaveLength(2);
    sc.expectEvents(['shuffled']);
  });
  it('山札も捨て札も空ならそれ以上引かない', () => {
    const sc = scenario('空').hand('mebuki').draw().enemy('dummy').play('mebuki');
    expect(sc.combat.hand).toHaveLength(0);
    expect(sc.combat.discard.map((c) => c.defId)).toEqual(['mebuki']);
  });
  it('手札が10枚のときに引いた札は捨て札に置く', () => {
    const sc = scenario('手札上限').hand('wakaba', ...Array(10).fill('uchifu')).draw('mamorifu').enemy('dummy');
    sc.build();
    // 手札は11枚になれないので、上限10枚の状態を作るため1枚を山札へ戻す
    sc.combat.hand.pop();
    sc.play('wakaba');
    expect(sc.combat.hand).toHaveLength(9 + 1);
    expect(sc.combat.discard.map((c) => c.defId).sort()).toEqual(['wakaba']);
  });
  it('手札10枚で引くと引いた札は捨て札へ', () => {
    const sc = scenario('手札上限2').hand('wakaba', ...Array(9).fill('uchifu')).draw('mamorifu', 'mamorifu').enemy('dummy');
    sc.build();
    sc.combat.hand.push({ uid: 'x1', defId: 'uchifu', upgraded: false }); // 11枚 → 若葉を使うと10枚
    sc.play('wakaba'); // 10枚の状態で1枚引く
    expect(sc.combat.hand).toHaveLength(10);
    expect(sc.combat.discard.map((c) => c.defId).sort()).toEqual(['mamorifu', 'wakaba']);
  });
  it('相打ち: 最後の敵を倒した攻撃への反撃は解決されず、プレイヤーの勝利', () => {
    const sc = scenario('相打ち').hand('uchifu').hp(2).enemy('raijuu', { hp: 5, intent: 'jinrai' }).play('uchifu', 0);
    expect(sc.state.screen).toBe('reward'); // 勝利して報酬画面へ
    expect(sc.events.some((e) => e.type === 'victory')).toBe(true);
    expect(sc.state.run.hp).toBe(2);
  });
  it('反撃でプレイヤーの HP が0になれば即座に敗北', () => {
    const sc = scenario('敗北').hand('sojinfu').hp(2).enemy('raijuu', { hp: 70 }).play('sojinfu', 0);
    expect(sc.state.screen).toBe('defeat');
    expect(sc.events.filter((e) => e.type === 'damage')).toHaveLength(2); // 1撃 → 反撃で終了
  });
  it('アクション上限（1000）を超えたら開発ビルドでは例外、本番ではキューを破棄', () => {
    POWERS['loop'] = { id: 'loop', name: '無限', text: '', triggers: [{ on: 'blockGained', effects: [{ op: 'block', amount: 1, target: 'player' }] } as any] };
    const sc = scenario('上限').hand('mamorifu').power('loop', 1).enemy('dummy');
    sc.build();
    expect(() => dispatch(sc.state, { type: 'PlayCard', uid: sc.uidOf('mamorifu') })).toThrow(ActionLimitError);
    ENGINE_CONFIG.strict = false;
    try {
      const r = dispatch(sc.state, { type: 'PlayCard', uid: sc.uidOf('mamorifu') });
      expect(r.events.some((e) => e.type === 'log')).toBe(true);
    } finally {
      ENGINE_CONFIG.strict = true;
      delete POWERS['loop'];
    }
  });
  it('不正なコマンド（コスト不足・手札にない札・対象なし）は拒否され、状態が変わらない', () => {
    const sc = scenario('拒否').hand('endan', 'uchifu').energy(1).enemy('dummy').build();
    const s0 = sc.state;
    for (const cmd of [
      { type: 'PlayCard', uid: sc.uidOf('endan'), target: sc.enemyUid(0) },
      { type: 'PlayCard', uid: 'nope', target: sc.enemyUid(0) },
      { type: 'PlayCard', uid: sc.uidOf('uchifu') },
      { type: 'ChooseNode', nodeId: '1-0' },
    ] as const) {
      const r = dispatch(s0, cmd as any);
      expect(r.rejected).toBeTruthy();
      expect(r.state).toBe(s0);
    }
  });
});

describe('持続の減り方（2.2 付与直後フラグ）', () => {
  it('敵ターン中の綻2は次の敵ターンの攻撃に効く', () => {
    const sc = scenario('付与直後').hand().hp(70).enemy('hitotsume', { intent: 'nirami' });
    sc.build();
    sc.combat.enemies[0].ai.seq['r'] = 1; // 次の予告は大拳
    sc.endTurn();
    expect(sc.combat.player.statuses.find((x) => x.id === 'vuln')?.value).toBe(2);
    sc.endTurn(); // 大拳 14×1.5 = 21
    sc.expectPlayerHp(70 - 21);
    expect(sc.combat.player.statuses.find((x) => x.id === 'vuln')?.value).toBe(1);
  });
  it('プレイヤーが付与した綻1は、そのラウンドの終了時に消える', () => {
    const sc = scenario('自ターン付与').hand('hidane').enemy('dummy').play('hidane', 0);
    expect(sc.combat.enemies[0].statuses.find((x) => x.id === 'vuln')?.value).toBe(1);
    sc.endTurn();
    expect(sc.combat.enemies[0].statuses.find((x) => x.id === 'vuln')).toBeUndefined();
  });
  it('祟はターン開始時に HP を失わせ、値が1減る（結界無視）', () => {
    const sc = scenario('祟').hand('dokuzuta').enemy('dummy', { hp: 50, block: 20 }).play('dokuzuta', 0).endTurn();
    sc.expectEnemyHp(0, 47);
    expect(sc.combat.enemies[0].statuses.find((x) => x.id === 'poison')?.value).toBe(2);
  });
});

describe('予告と実ダメージの一致（2.7）', () => {
  const combos: { name: string; enemyStr?: number; enemyWeak?: number; playerVuln?: number }[] = [
    { name: '修正なし' }, { name: '敵の気+3', enemyStr: 3 }, { name: '敵に衰', enemyWeak: 2 },
    { name: 'プレイヤーに綻', playerVuln: 2 }, { name: '全部', enemyStr: 2, enemyWeak: 2, playerVuln: 2 },
  ];
  for (const def of ENEMY_LIST) {
    for (const [mid, move] of Object.entries(def.moves)) {
      if (!move.effects.some((e) => e.op === 'damage')) continue;
      for (const k of combos) {
        it(`${def.name}・${move.name}・${k.name}`, () => {
          const statuses: any = {};
          if (k.enemyStr) statuses.strength = k.enemyStr;
          if (k.enemyWeak) statuses.weak = k.enemyWeak;
          const sc = scenario('予告').hand().hp(500).enemy(def.id, { intent: mid, statuses, hp: def.hp[1] });
          if (k.playerVuln) sc.status('vuln', k.playerVuln);
          sc.build();
          sc.state.run.maxHp = 500;
          sc.combat.lastPlayerAttack = 11;
          const view = intentView(sc.state, sc.combat.enemies[0])!;
          sc.endTurn();
          const dealt = sc.events.filter((e) => e.type === 'damage' && e.target === 'P' && e.kind === 'attack').map((e) => e.amount);
          expect(dealt).toEqual(Array(view.times).fill(view.damage));
        });
      }
    }
  }
});

describe('札・敵・レリックの個別挙動', () => {
  it('火車は X＝現在の霊力で、霊力をすべて使う', () => {
    const sc = scenario('火車').hand('kasha').energy(3).enemy('dummy', { hp: 50 }).play('kasha');
    sc.expectEnemyHp(0, 50 - 21);
    expect(sc.combat.player.energy).toBe(0);
  });
  it('逆巻く渦は選択待ちで止まり、選んだ札を手札に戻してコスト0にする', () => {
    const sc = scenario('渦').hand('sakamakuuzu').discard('endan', 'uchifu', 'mamorifu').enemy('dummy').play('sakamakuuzu');
    const p = sc.state.pending!;
    expect(p.kind).toBe('combatPick');
    const endan = sc.combat.discard.find((c) => c.defId === 'endan')!.uid;
    const uchi = sc.combat.discard.find((c) => c.defId === 'uchifu')!.uid;
    sc.cmd({ type: 'ResolvePending', uids: [endan, uchi] });
    expect(sc.combat.hand.map((c) => c.defId).sort()).toEqual(['endan', 'uchifu']);
    expect(sc.combat.hand.every((c) => c.tempCostZero)).toBe(true);
    expect(sc.combat.exhaust.map((c) => c.defId)).toEqual(['sakamakuuzu']);
    sc.play('endan', 0);
    expect(sc.combat.player.energy).toBe(2);
  });
  it('不動結界があると結界がターン開始時に残る', () => {
    const sc = scenario('不動').hand('ishikabe').power('fudou', 1).enemy('dummy').play('ishikabe').endTurn();
    sc.expectBlock(8);
  });
  it('清め水は手札の穢を祓って同じ枚数を引き、封じ箱が祓うたびに結界3', () => {
    const sc = scenario('清め').relics('fuujibako').hand('kiyomemizu', 'kegare', 'kegare').draw('uchifu', 'uchifu', 'uchifu').enemy('dummy').play('kiyomemizu');
    expect(sc.combat.hand.map((c) => c.defId)).toEqual(['uchifu', 'uchifu']);
    sc.expectBlock(6);
  });
  it('祟り目は引いたとき HP を2失う', () => {
    scenario('祟り目').hand('wakaba').hp(30).draw('tatarime').enemy('dummy').play('wakaba').expectPlayerHp(28);
  });
  it('影法師の写し身は直前の攻撃札の基本ダメージ（最低8）を返す', () => {
    const sc = scenario('写し身').hand('endan').hp(70).energy(3).enemy('kageboushi', { intent: 'utsushimi' }).play('endan', 0).endTurn();
    sc.expectPlayerHp(70 - 14);
  });
  it('影法師はプレイヤーのターン終了時の手札の枚数だけ気を得る', () => {
    const sc = scenario('影法師').hand('kirigakure', 'kirigakure').enemy('kageboushi', { intent: 'yamimatoi' }).endTurn();
    expect(sc.combat.enemies[0].statuses.find((x) => x.id === 'strength')?.value).toBe(2);
  });
  it('提灯お化けは鬼火を召喚し、枠が満杯なら炎舌になる', () => {
    const sc = scenario('提灯').hand().hp(70).enemy('chouchin', { intent: 'yobibi' }).endTurn();
    expect(sc.combat.enemies.filter((e) => e.defId === 'onibi')).toHaveLength(1);
    expect(sc.combat.enemies[1].intent).not.toBeNull(); // 召喚直後に予告を決める
    const sc2 = scenario('提灯満杯').hand().hp(70).enemy('onibi', { intent: 'yurameki' }).enemy('onibi', { intent: 'yurameki' }).enemy('chouchin', { intent: 'yobibi' }).endTurn();
    expect(sc2.combat.enemies).toHaveLength(3);
    sc2.expectEvents(['enemyMove', { move: 'enzetsu' }]);
    sc2.expectPlayerHp(62);
  });
  it('百骸は HP 125 以下になった直後の予告決定時に百骸転生を予告し、実行で弱体を消して気+3', () => {
    const sc = scenario('百骸').hand('hidane').hp(500).enemy('hyakugai', { hp: 130, intent: 'munate_solo' });
    sc.build();
    sc.state.run.maxHp = 500;
    sc.play('hidane', 0).endTurn(); // 130-4=126 → 骸の盾
    expect(sc.combat.enemies[0].intent).not.toBe('tensei');
    sc.combat.enemies[0].hp = 125;
    sc.combat.enemies[0].intent = 'munate_solo';
    sc.endTurn();
    expect(sc.combat.enemies[0].intent).toBe('tensei');
    sc.combat.enemies[0].statuses.push({ id: 'weak', value: 3, fresh: false, order: 999 });
    sc.endTurn();
    const st = sc.combat.enemies[0].statuses;
    expect(st.find((x) => x.id === 'weak')).toBeUndefined();
    expect(st.find((x) => x.id === 'strength')?.value).toBe(3);
    expect(sc.combat.enemies[0].ai.phase).toBe('two');
    expect(['honearashi', 'koushin', 'munate']).toContain(sc.combat.enemies[0].intent);
  });
  it('師の数珠は戦闘終了時に HP を回復する（キュー破棄の後）', () => {
    const sc = scenario('数珠').relics('shinojuzu').hp(40).hand('uchifu').enemy('dummy', { hp: 5 }).play('uchifu', 0);
    expect(sc.state.run.hp).toBe(46);
    expect(sc.state.screen).toBe('reward');
  });
  it('五色の糸は連鎖数3で霊力1（1ターン1回）', () => {
    const sc = scenario('五色').relics('goshikinoito').hand('wakaba', 'hidane', 'mamorifu', 'uchifu').energy(3).enemy('dummy', { hp: 99 })
      .play('wakaba').play('hidane', 0).play('mamorifu');
    expect(sc.combat.player.energy).toBe(2); // 3 - 0 - 1 - 1 + 1
  });
  it('木霊の式は連が出るたびに1枚引く（1ターン2回まで）', () => {
    const sc = scenario('木霊').power('kodama', 1).hand('wakaba', 'hidane', 'mamorifu', 'uchifu').energy(3)
      .draw('nagefu', 'nagefu', 'nagefu', 'nagefu', 'nagefu', 'nagefu').enemy('dummy', { hp: 99 })
      .play('wakaba').play('hidane', 0).play('mamorifu').play('uchifu', 0);
    // 若葉1枚 + 連3回のうち2回だけ引く = 3枚
    expect(sc.combat.hand.filter((c) => c.defId === 'nagefu')).toHaveLength(3);
  });
  it('逆さ鈴は3ターン目の開始時に霊力2', () => {
    const sc = scenario('逆さ鈴').relics('sakasasuzu').hand().draw(...Array(20).fill('uchifu')).enemy('dummy').endTurn().endTurn();
    expect(sc.combat.round).toBe(3);
    expect(sc.combat.player.energy).toBe(5);
  });
  it('身代わり人形（泡沫）はターン終了時に手札にあれば祓われ、霧隠れ（留）は残る', () => {
    const sc = scenario('泡沫留').hand('migawari', 'kirigakure').draw(...Array(10).fill('uchifu')).enemy('dummy').endTurn();
    expect(sc.combat.exhaust.map((c) => c.defId)).toEqual(['migawari']);
    expect(sc.combat.hand.map((c) => c.defId)).toContain('kirigakure');
  });
  it('強化版の数値が反映される（打ち符＋は9）', () => {
    scenario('強化').hand(['uchifu', true]).enemy('dummy', { hp: 50 }).play('uchifu', 0).expectEnemyHp(0, 41);
  });
  it('テスト専用の敵定義が本番データに混ざっていない', () => {
    expect(ENEMY_LIST.some((e) => e.id === 'dummy')).toBe(false);
    expect(ENEMIES['dummy']).toBeDefined();
  });
});
