// 9.8 煙テスト: 固定シードでタイトル → マップ → 最初の戦闘 → 報酬。再読み込み後に同じ手札から再開できる。
import { expect, test, type Page } from '@playwright/test';

const handNames = (page: Page) => page.locator('.hand .card .card-name').allTextContents();

test('タイトルから最初の戦闘を経て報酬まで進み、再読み込みで再開できる', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByLabel('シード（空欄なら自動）').fill('E2E-SMOKE');
  await page.getByRole('button', { name: '新しく始める' }).click();
  await expect(page.locator('.map-svg')).toBeVisible();
  await page.locator('g.node-avail').first().click();
  await expect(page.locator('.combat')).toBeVisible();

  // 再読み込みしても同じ手札・同じ敵の HP から再開できる（8.6）
  await page.locator('.hand .card:not(.disabled)').first().click();
  await page.locator('.hand .card.selected').click();
  if (await page.locator('.enemy.targetable').count()) await page.locator('.enemy.targetable > div').first().click();
  const before = { hand: await handNames(page), hp: await page.locator('.enemy .hpbar-text').allTextContents() };
  await page.reload();
  await expect(page.locator('.combat')).toBeVisible();
  expect(await handNames(page)).toEqual(before.hand);
  expect(await page.locator('.enemy .hpbar-text').allTextContents()).toEqual(before.hp);

  // 戦闘を最後まで進める: 使える札を左から使い、なくなったらターン終了
  for (let guard = 0; guard < 200 && (await page.locator('.combat').count()); guard++) {
    const playable = page.locator('.hand .card:not(.disabled)');
    if (await playable.count()) {
      await playable.first().click();
      await page.locator('.hand .card.selected').click();
      if (await page.locator('.enemy.targetable').count()) await page.locator('.enemy.targetable > div').first().click();
    } else {
      await page.getByRole('button', { name: 'ターン終了' }).click();
    }
  }
  await expect(page.getByRole('heading', { name: /祓った/ })).toBeVisible();
  await page.locator('.card-grid .card').first().click();
  await page.getByRole('button', { name: '先へ進む' }).click();
  await expect(page.locator('.map-svg')).toBeVisible();
});
