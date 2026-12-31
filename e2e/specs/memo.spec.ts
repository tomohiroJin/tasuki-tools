/**
 * メモ（#956）。
 *
 * - `@core` — 2 人が足した 1 件が、両方の画面に同じ順で出ること。
 *   **本番にメモが入った後の `pnpm e2e:prod` が見る前提**で、配布の前の本番に当てると落ちる（`/memo/` がまだ無い。`deploy/memo`）。
 *   タグは describe のタイトルの先頭に置く（`e2e/tests/spec-tags.test.ts`）。
 * - タグ無し — ほかの人の操作で自分の入力欄が変わらないこと・変換の確定の Enter で送らないこと・途中を読んでいる位置・狭い画面の組み方。
 */
import { expect, test } from '../fixtures/test';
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
