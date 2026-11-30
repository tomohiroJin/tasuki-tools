/**
 * 進行役ルーレットの結果を端末に記録して見直す（#671）・前に使ったメンツから戻す（#672）。
 *
 * **タグを付けない（`local` 専用）。** 見るのは端末の保存（localStorage）と記録の画面・クリップボードで、本番の煙には要らない。
 * ルームは 1 つだけ作る（ゲストを足す → 回す → 記録の画面で読む・コピーする → ルームへ戻っても増えない →
 * ゲストを消して「戻す」で入れ直す → 記録をすべて消す）。
 */
import { expect, test } from '../fixtures/test';
import { addRouletteGuest, openRouletteTool, roulettePhrase, spinButton, SPIN_WAIT_MS } from '../support/roulette';

const NAME_A = 'rec-roulette-a';
const GUEST = 'Mika';
const HISTORY_LINK = 'この端末の記録を見る';
const MD_HEADING = /^## 進行役ルーレットの結果（\d{4}-\d{2}-\d{2} \d{2}:\d{2}）$/;

/**
 * @requirements #671 #672
 */
test.describe('ルーレットの結果を端末に残して見直し、前に使ったメンツから戻せる', () => {
  test('Given ゲストを足して回した / When 記録の画面を開く / Then 1 件出て、読める・コピーできる・戻っても増えない・戻す・消すができる', async ({
    page,
    consoleWatcher,
  }) => {
    test.setTimeout(test.info().timeout + 30_000);
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);

    // Given: A がルームを作り、ゲストを 1 人足して回す
    await openRouletteTool(page, NAME_A);
    const roomUrl = page.url();
    await addRouletteGuest(page, GUEST);
    await expect(page.getByRole('heading', { name: '前に使ったメンツ' })).toBeVisible();
    await expect(page.getByText('回すと、入れていた名前がここに残ります')).toBeVisible();
    await expect(page.getByRole('link', { name: HISTORY_LINK }), '結果が出るまで記録の道は出ない').toHaveCount(0);
    await spinButton(page).click();
    await expect(roulettePhrase(page), '結果が出る').toHaveText(/^次の進行役は (.+) さんです$/, { timeout: SPIN_WAIT_MS });

    // 回したゲストの名前が「前に使ったメンツ」に残る
    const restore = page.getByRole('button', { name: `${GUEST} を戻す` });
    await expect(restore).toBeVisible();
    await expect(restore).toContainText('1 回で決める・1 人');

    // When: 結果の近くの道から記録の画面へ。同じタブで移るとルームの接続が切れるので、新しいタブで開く
    const historyLink = page.getByRole('link', { name: HISTORY_LINK });
    await expect(historyLink).toHaveAttribute('target', '_blank');
    await expect(historyLink).toHaveAttribute('rel', /noopener/);
    const [hist] = await Promise.all([page.context().waitForEvent('page'), historyLink.click()]);
    await expect(hist.getByRole('heading', { level: 1, name: 'この端末の記録' })).toBeVisible();
    expect(new URL(hist.url()).searchParams.get('view')).toBe('history');
    await expect(roulettePhrase(page), 'ルームの画面はそのまま').toHaveText(/^次の進行役は (.+) さんです$/);

    // Then: 1 件。開くと Markdown が読めて、コピーできる
    const items = hist.locator('.roulette-history-item');
    await expect(items).toHaveCount(1);
    await expect(items.first()).toContainText('1 回で決める・1 人');
    await items.first().getByRole('button', { name: '開く' }).click();
    const field = hist.getByRole('textbox', { name: '記録の Markdown' });
    const markdown = await field.inputValue();
    const [head, ...rest] = markdown.split('\n');
    expect(head).toMatch(MD_HEADING);
    expect(rest.slice(0, 2)).toEqual(['', '- 決め方：1 回で決める']);
    expect(markdown, 'ルームのコードは記録に残さない').not.toContain(new URL(roomUrl).searchParams.get('room') ?? 'ルームのコードが無い');
    await hist.getByRole('button', { name: 'Markdown でコピー' }).click();
    await expect(hist.getByRole('status').filter({ hasText: 'コピーしました' })).toBeVisible();
    expect(await hist.evaluate(() => navigator.clipboard.readText())).toBe(markdown);
    await hist.close();

    // ルームの画面で同じ結果を見続けても、記録は増えない（もう一度新しいタブで開く）
    const [hist2] = await Promise.all([page.context().waitForEvent('page'), historyLink.click()]);
    await expect(hist2.locator('.roulette-history-item')).toHaveCount(1);
    await hist2.close();

    // ゲストを消してから「戻す」で入れ直す（前に使ったメンツ）
    await page.getByRole('button', { name: `${GUEST} の名前を消す` }).click();
    await expect(page.locator('.roulette-list').getByText(GUEST, { exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: `${GUEST} を戻す` }).click();
    await expect(page.locator('.roulette-list').getByText(GUEST, { exact: true }), '戻すとゲストが入る').toBeVisible();

    // 1 件消す → 0 件の文言。もう 1 件作らず、すべて消すの確かめだけ別の画面で見る
    await page.goto('/roulette/?view=history');
    await expect(page.locator('.roulette-history-item')).toHaveCount(1);
    await page.getByRole('button', { name: 'すべて消す' }).click();
    await expect(page.getByText('この端末の記録をすべて消しますか。元には戻せません')).toBeVisible();
    await page.getByRole('button', { name: 'やめる' }).click();
    await expect(page.locator('.roulette-history-item')).toHaveCount(1);
    await page.getByRole('button', { name: 'すべて消す' }).click();
    await page.getByRole('group').getByRole('button', { name: 'すべて消す' }).click();
    await expect(page.getByText('まだ記録がありません。ルーレットで結果が出ると、ここに残ります')).toBeVisible();

    // ルームのコードが無い入り口でも開ける（戻る道は最初の画面）
    await expect(page.getByRole('link', { name: '最初の画面へ戻る' })).toHaveAttribute('href', '/');

    expect(consoleWatcher.errors).toEqual([]);
  });
});
