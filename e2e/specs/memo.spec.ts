/**
 * メモ（#956）。
 *
 * - `@core` — 2 人が足した 1 件が、両方の画面に同じ順で出ること。
 *   **本番にメモが入った後の `pnpm e2e:prod` が見る前提**で、配布の前の本番に当てると落ちる（`/memo/` がまだ無い。`deploy/memo`）。
 *   タグは describe のタイトルの先頭に置く（`e2e/tests/spec-tags.test.ts`）。
 * - タグ無し — ほかの人の操作で自分の入力欄が変わらないこと・変換の確定の Enter で送らないこと・途中を読んでいる位置・狭い画面の組み方。
 */
import { expect, test } from '../fixtures/test';
import type { Page } from '@playwright/test';
import { addButton, addMemo, bodyField, joinMemoTool, keywordField, memoRegion, memoRows, openMemoTool } from '../support/memo';

const NAME_A = 'e2e-memo-a';
const NAME_B = 'e2e-memo-b';

test.describe('@core 全員で 1 つの一覧', () => {
  test('Given 同じルームの 2 人 / When それぞれ 1 件ずつ足す / Then 両方の画面に同じ順で出る', async ({ page, openPeer }) => {
    const url = await openMemoTool(page, NAME_A);
    const peer = await openPeer('memo-b');
    await joinMemoTool(peer.page, url, NAME_B);

    await addMemo(page, '認可', '確かめる');
    await expect(memoRows(peer.page)).toHaveCount(1);
    await addMemo(peer.page, '配布', '順を決める');

    for (const screen of [page, peer.page]) {
      await expect(memoRows(screen)).toHaveCount(2);
      await expect(memoRows(screen).nth(0)).toContainText('認可 … 確かめる');
      await expect(memoRows(screen).nth(0)).toContainText(NAME_A);
      await expect(memoRows(screen).nth(1)).toContainText('配布 … 順を決める');
      await expect(memoRows(screen).nth(1)).toContainText(NAME_B);
    }
  });
});

test.describe('入力欄は、ほかの人の操作で変わらない', () => {
  test('Given A が変換中の書きかけと選択範囲 / When B が 10 件足す / Then A の欄の位置・値・選択範囲・フォーカスは変わらない', async ({ page, openPeer }) => {
    const url = await openMemoTool(page, NAME_A);
    const peer = await openPeer('memo-draft-b');
    await joinMemoTool(peer.page, url, NAME_B);

    await keywordField(page).fill('書きかけ');
    const field = bodyField(page);
    await field.fill('まだ送らない内容');
    await field.evaluate((el: HTMLTextAreaElement) => {
      el.focus();
      el.setSelectionRange(2, 5);
      el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    });
    const boxes = async () => [await keywordField(page).boundingBox(), await field.boundingBox(), await addButton(page).boundingBox()];
    const before = await boxes();

    // 足す口の枠は 10 個まで続けて使える（同期サーバーの頻度の枠）
    for (let i = 1; i <= 10; i += 1) await addMemo(peer.page, `K${i}`, `B${i}`);
    await expect(memoRows(page)).toHaveCount(10);

    expect(await boxes()).toEqual(before);
    await expect(keywordField(page)).toHaveValue('書きかけ');
    await expect(field).toHaveValue('まだ送らない内容');
    await expect(field).toBeFocused();
    expect(await field.evaluate((el: HTMLTextAreaElement) => [el.selectionStart, el.selectionEnd])).toEqual([2, 5]);
  });

  test('Given 内容の欄 / When 変換を確定する Enter / Then 送らず、字は残る', async ({ page }) => {
    await openMemoTool(page, NAME_A);
    const field = bodyField(page);
    await field.fill('へんかん');
    await field.evaluate((el) => {
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true }));
    });
    await expect(field).toHaveValue('へんかん');
    await expect(memoRows(page)).toHaveCount(0);
    // 対照: ふつうの Enter は送る（上の「送らない」が、欄が死んでいるためではないこと）
    await field.press('Enter');
    await expect(memoRows(page)).toHaveCount(1);
  });
});

/** 入力欄の文書の中での位置（ページが送れる高さでも比べられるように、スクロール量を足す） */
async function composerBox(page: Page): Promise<{ x: number; y: number; width: number; height: number }> {
  return page.getByRole('form', { name: 'メモを足す' }).evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y + window.scrollY, width: r.width, height: r.height };
  });
}

test.describe('知らせが出ても、一覧と入力欄は保たれる', () => {
  for (const viewport of [
    { width: 320, height: 568 },
    { width: 390, height: 640 },
  ]) {
    test(`Given ${viewport.width}×${viewport.height} / When 呼びかけ・断られた 1 件・送る前の理由が出る / Then 面は入力欄に重ならず、一覧は面の半分以上、入力欄は動かない`, async ({
      page,
      openPeer,
    }) => {
      await page.setViewportSize(viewport);
      const url = await openMemoTool(page, NAME_A);
      const caller = await openPeer(`memo-call-${viewport.width}`);
      await caller.page.goto(url);
      await caller.page.getByLabel('あなたの名前').fill(NAME_B);
      await caller.page.getByRole('button', { name: '参加する' }).click();
      await expect(caller.page.getByRole('list', { name: 'ツール' })).toBeVisible();
      await addMemo(page, 'K0', 'B0');
      await expect(memoRows(page)).toHaveCount(1);
      const before = await composerBox(page);

      // 断られた 1 件: 頻度の枠（続けて 10 件・1 秒に 1 件戻る）を使い切るまで足す
      const restore = page.getByRole('button', { name: '欄に戻す' });
      for (let i = 1; i <= 40 && (await restore.count()) === 0; i += 1) await addMemo(page, `K${i}`, `B${i}`);
      await expect(restore.first()).toBeVisible();
      await caller.page.getByLabel('呼ぶ道具').selectOption({ label: 'Planning Poker' });
      await caller.page.getByRole('button', { name: '呼んで移る' }).click();
      await expect(page.locator('.ui-call')).toBeVisible();
      await bodyField(page).press('Enter');
      await expect(page.getByRole('alert').filter({ hasText: 'キーワードか内容' })).toHaveCount(1);

      const after = await composerBox(page);
      expect(after).toEqual(before);
      const stage = await page.locator('.memo-stage').evaluate((el) => ({
        height: el.getBoundingClientRect().height,
        bottoms: [...el.children].map((child) => child.getBoundingClientRect().bottom + window.scrollY),
        list: el.querySelector('.memo-scroll')!.getBoundingClientRect().height,
      }));
      expect(stage.bottoms).toHaveLength(2);
      for (const bottom of stage.bottoms) expect(bottom).toBeLessThanOrEqual(after.y + 0.5);
      // 端数の丸めを 1px まで許す
      expect(stage.list).toBeGreaterThanOrEqual(stage.height / 2 - 1);
    });
  }
});

test.describe('一覧の位置と狭い画面', () => {
  test('Given 途中を読んでいる A / When B が 1 件足す / Then A の読んでいる位置は動かない', async ({ page, openPeer }) => {
    await page.setViewportSize({ width: 390, height: 640 });
    const url = await openMemoTool(page, NAME_A);
    const peer = await openPeer('memo-scroll-b');
    await joinMemoTool(peer.page, url, NAME_B);

    for (let i = 1; i <= 9; i += 1) await addMemo(peer.page, `K${i}`, `長めの内容の ${i} 件目。折り返すくらいの字を書いておく`);
    await expect(memoRows(page)).toHaveCount(9);
    const region = memoRegion(page);
    // 前提: 一覧があふれている（あふれていないと、位置の判定が空振りする）
    expect(await region.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeGreaterThan(100);
    await region.evaluate((el) => {
      el.scrollTop = 0;
      el.dispatchEvent(new Event('scroll'));
    });

    await addMemo(peer.page, 'K10', 'B10');
    await expect(memoRows(page)).toHaveCount(10);
    expect(await region.evaluate((el) => el.scrollTop)).toBe(0);
  });

  test('Given 幅 320・高さ 568 / When 一覧があふれる / Then 入力欄は一覧を覆わない', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await openMemoTool(page, NAME_A);
    for (let i = 1; i <= 6; i += 1) await addMemo(page, `K${i}`, `長めの内容の ${i} 件目。折り返すくらいの字を書いておく`);
    await expect(memoRows(page)).toHaveCount(6);
    const list = await memoRegion(page).boundingBox();
    const composer = await keywordField(page).boundingBox();
    expect(list).not.toBeNull();
    expect(composer).not.toBeNull();
    expect(list!.y + list!.height).toBeLessThanOrEqual(composer!.y);
  });
});
