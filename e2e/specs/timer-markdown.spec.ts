import { expect, test } from '../fixtures/test';
import { expectScreenAcrossWidths } from '../support/a11y';
import { createRoom, currentDriverRow, joinAsDriver, lobbyRotationRow } from '../support/timer';

test('完了画面と保存済み履歴から同じ Markdown をコピーできる（#408）', async ({ page, context, openPeer }) => {
  const host = 'Markdown Host';
  const guest = 'Markdown Guest';
  const code = await createRoom(page, host);
  const peer = await openPeer('timer-markdown-guest');
  await joinAsDriver(peer.page, code, guest);
  await expect(lobbyRotationRow(page, host, 1)).toHaveCount(1);
  await expect(lobbyRotationRow(page, guest, 2)).toHaveCount(1);

  await page.getByRole('button', { name: 'セッションを開始' }).click();
  await expect(currentDriverRow(page)).toContainText(host);
  await page.getByRole('button', { name: 'スキップ', exact: true }).click();
  await expect(currentDriverRow(page)).toContainText(guest);
  await page.getByRole('button', { name: '完成!', exact: true }).click();
  await page.getByRole('button', { name: '完成として記録する' }).click();

  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(page.url()).origin });
  // 履歴からのコピーが空振りしても、完了画面でコピーした値が残っていると通ってしまう。
  // 両方の操作の前にクリップボードを別の値にしておく。
  const prepareClipboard = () => page.evaluate(() => navigator.clipboard.writeText('コピー前'));
  const readClipboard = () => page.evaluate(() => navigator.clipboard.readText());

  const completeCopy = page.getByRole('button', { name: 'Markdown をコピー', exact: true });
  const copied = page.getByText('コピーしました', { exact: true });
  await expect(completeCopy).toBeVisible();
  await expectScreenAcrossWidths(page, 'timer 完了画面', 3, '.summary');
  // 保存の説明文は並びのすぐ下、持ち帰りの帯はその下（帯が保存とその説明の間に入らない・#766 の 7 回目）
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const newSessionBottom = await page.getByRole('button', { name: /新しいセッション/ }).evaluate((el) => el.getBoundingClientRect().bottom);
    const hint = await page.locator('.summary-hint').evaluate((el) => el.getBoundingClientRect());
    const put = await page.getByRole('button', { name: '持ち帰りに入れる', exact: true }).evaluate((el) => el.getBoundingClientRect().top);
    expect(hint.top, `${String(width)}px: 説明文が並びのすぐ下`).toBeGreaterThanOrEqual(newSessionBottom - 1);
    expect(hint.top - newSessionBottom, `${String(width)}px: 説明文と並びの間に帯が入らない`).toBeLessThan(40);
    expect(put, `${String(width)}px: 帯は説明文より下`).toBeGreaterThanOrEqual(hint.bottom - 1);
  }
  const nextSession = page.getByRole('button', { name: /新しいセッション/ });
  const nextSessionPosition = () => nextSession.evaluate((button) => {
    const rect = button.getBoundingClientRect();
    return { x: rect.x + window.scrollX, y: rect.y + window.scrollY, width: rect.width, height: rect.height };
  });
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(copied).toBeHidden();
    if (width === 1280) {
      const saveRecord = page.getByRole('button', { name: '記録を保存' });
      const top = (button: Element) => button.getBoundingClientRect().top;
      expect(await completeCopy.evaluate(top)).toBe(await saveRecord.evaluate(top));
    }
    await prepareClipboard();
    const before = await nextSessionPosition();
    await completeCopy.click();
    await expect(copied).toBeVisible();
    expect(await nextSessionPosition()).toEqual(before);
  }
  const markdown = await readClipboard();
  expect(markdown.split('\n')).toEqual([
    'セッションまとめ',
    '',
    '- お題：お題なし',
    expect.stringMatching(/^- 所要時間：\d+分\d{2}秒$/),
    '- 交代回数：1回',
    '- 周回数：0周',
    '- 参加者（2人）',
    '  - 「Markdown Host」（担当1回）',
    '  - 「Markdown Guest」（担当0回）',
  ]);

  await page.goto('/');
  await page.getByRole('button', { name: '記録を見る' }).click();
  await page.getByRole('link', { name: 'TDD Mob Pro Timer の記録' }).click();
  // 完了記録がもう持っているドライバー別の回数と周回数を出す（#671）
  await expect(page.getByText('ドライバー別の回数').locator('xpath=following-sibling::dd')).toContainText('Markdown Host 1回');
  await expect(page.getByText('周回数').locator('xpath=following-sibling::dd')).toHaveText('0周');
  const historyCopy = page.getByRole('button', { name: /Markdown をコピー.*お題なし/ });
  await expect(historyCopy).toBeVisible();
  await expectScreenAcrossWidths(page, 'timer 履歴の記録', 3, '.history');
  await prepareClipboard();
  await historyCopy.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText('コピーしました', { exact: true })).toBeVisible();
  expect(await readClipboard()).toBe(markdown);

  // ブラウザーの両方のコピー経路が使えないときも、手動で同じ内容を取り出せる。
  await page.clock.install();
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
    document.execCommand = () => false;
  });
  await historyCopy.click();
  await expect(page.getByText('コピーできませんでした', { exact: true })).toBeVisible();
  const manual = page.getByRole('textbox', { name: '手動コピー用の Markdown' });
  await page.clock.fastForward(3_000);
  await expect(manual).toHaveValue(markdown);
  await manual.focus();
  expect(await manual.evaluate((field: HTMLTextAreaElement) =>
    field.value.slice(field.selectionStart, field.selectionEnd),
  )).toBe(markdown);

  // 端末の記録は、確かめてからすべて消せる（#671）。やめれば残り、消すと空の案内になる
  await page.getByRole('button', { name: 'すべて消す' }).click();
  await page.getByRole('button', { name: 'やめる' }).click();
  await expect(historyCopy).toBeVisible();
  await page.getByRole('button', { name: 'すべて消す' }).click();
  await page.getByRole('button', { name: 'はい、すべて消す' }).click();
  await expect(page.getByText('まだ記録がありません', { exact: false })).toBeVisible();
});
