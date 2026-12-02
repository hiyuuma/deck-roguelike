// 7.7 完了条件1・2の確認: ボットの判断を画面のタップに置き換えて、ブラウザで1ランを最後まで遊ぶ。
// 1手ごとに、localStorage に保存された状態がコアの dispatch の結果と一致することを確かめる。
import { expect, test, type Page } from '@playwright/test';
import { dispatch } from '../src/core/engine';
import { botRng, chooseCommand } from '../tools/sim/bot';
import { deserialize } from '../src/core/save/save';
import type { Command, GameState } from '../src/core/model/types';

async function saved(page: Page): Promise<GameState> {
  const text = await page.evaluate(() => localStorage.getItem('fusatsu:run'));
  return deserialize(text!);
}

async function tap(page: Page, cmd: Command, s: GameState): Promise<void> {
  switch (cmd.type) {
    case 'ChooseNode': return page.locator(`g[data-node="${cmd.nodeId}"]`).click();
    case 'PlayCard': {
      const card = page.locator(`.hand [data-uid="${cmd.uid}"]`);
      await card.click();
      if (cmd.target && (await page.locator('.enemy.targetable').count())) return page.locator(`.enemy [data-uid="${cmd.target}"]`).click();
      return card.click();
    }
    case 'EndTurn': return page.getByRole('button', { name: 'ターン終了' }).click();
    case 'ResolvePending': {
      const p = s.pending!;
      const ov = page.locator('.overlay');
      if (cmd.uids.length === 0) return ov.getByRole('button', { name: /受け取らない|やめる/ }).click();
      if (p.kind === 'offer') return ov.locator(`[data-uid="${cmd.uids[0]}"]`).click();
      for (const u of cmd.uids) await ov.locator(`[data-uid="${u}"]`).click();
      return ov.getByRole('button', { name: '決定' }).click();
    }
    case 'TakeRewardCard': return page.locator('.card-grid .card').nth(cmd.index).click();
    case 'SkipRewardCard': return page.getByRole('button', { name: '札を取らない' }).click();
    case 'LeaveReward': case 'LeaveEvent': return page.getByRole('button', { name: '先へ進む' }).click();
    case 'RestHeal': return page.getByRole('button', { name: /^休む/ }).click();
    case 'RestUpgrade': return page.getByRole('button', { name: /^鍛える/ }).click();
    case 'LeaveRest': return page.getByRole('button', { name: '何もせずに進む' }).click();
    case 'ShopBuyCard': return page.locator('.shop-item .card').nth(cmd.index).click();
    case 'ShopBuyRelic': return page.locator('.page > .stack .btn').nth(cmd.index).click();
    case 'ShopRemove': return page.getByRole('button', { name: /デッキから札を1枚除去する/ }).click();
    case 'LeaveShop': return page.getByRole('button', { name: '店を出る' }).click();
    case 'EventChoose': return page.locator('.choice-list .btn').nth(cmd.index).click();
    default: throw new Error(`未対応のコマンド: ${cmd.type}`);
  }
}

for (const { seed, end } of [{ seed: 'FULL-8', end: 'victory' }, { seed: 'SIM-1', end: 'any' }]) {
  test(`画面操作だけで1ランを最後まで遊べる（${seed}）`, async ({ page }) => {
    test.setTimeout(300_000);
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.getByLabel('シード（空欄なら自動）').fill(seed);
    await page.getByRole('button', { name: '新しく始める' }).click();
    await expect(page.locator('.map-svg')).toBeVisible();
    const rng = botRng(seed);
    let expected = dispatch(null, { type: 'NewRun', seed }).state;
    const types = new Set<string>();
    let steps = 0;
    while (expected.screen !== 'victory' && expected.screen !== 'defeat') {
      const cmd = chooseCommand(expected, rng);
      if (cmd.type === 'ChooseNode') types.add(expected.run.map.nodes[cmd.nodeId].type);
      const r = dispatch(expected, cmd);
      expect(r.rejected, JSON.stringify(cmd)).toBeUndefined();
      await tap(page, cmd, expected);
      await expect.poll(async () => (await saved(page)).log.length, { timeout: 5000 }).toBe(r.state.log.length);
      expect(await saved(page), `${steps}手目 ${JSON.stringify(cmd)}`).toEqual(r.state);
      expected = r.state;
      steps++;
      if (steps % 40 === 0) { await page.reload(); await expect(page.locator('.main')).toBeVisible(); } // 再読み込みをはさんでも続けられる
    }
    if (end !== 'any') expect(expected.screen).toBe(end);
    await expect(page.getByRole('heading', { name: expected.screen === 'victory' ? '塔守を封じた' : '灯は力尽きた' })).toBeVisible();
    if (seed === 'FULL-8') expect([...types].sort()).toEqual(['battle', 'boss', 'elite', 'event', 'rest', 'shop']);
    await page.screenshot({ path: `test-results/end-${seed}.png` });
    await page.getByRole('button', { name: 'タイトルへ' }).click();
    await expect(page.getByRole('button', { name: '新しく始める' })).toBeVisible();
  });
}
