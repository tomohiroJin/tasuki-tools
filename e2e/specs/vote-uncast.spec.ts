/**
 * 「入れる」の押し忘れを防ぐ（#974）: 選んだだけの本人の画面に知らせが出て、開票する人は、入れていない人がいれば確かめられる。
 * 全員が入れていれば、今までどおり 1 回で開票する。
 *
 * @requirements #974（ADR 0041 の追記 2027-01-03）
 */
import { expect, test } from '../fixtures/test';
import { castVote, choiceRadio, doneBadge, joinVoteTool, openPoll, openVoteTool, pollRegion } from '../support/vote';

const NAME_A = 'uncast-a';
const NAME_B = 'uncast-b';
const QUESTION = 'お昼はどこ';
const NOT_YET = '「入れる」を押すまで票になりません';

test.describe('投票: 「入れる」を押し忘れたまま開票しない', () => {
  test('Given 2 人のルームで 1 人が選んだだけ / When もう 1 人が「開票する」を押して「やめる」・その後に入れて開票する / Then 本人に知らせが出て、確かめで止まり、全員が入れれば 1 回で開票する', async ({
    page,
    openPeer,
    consoleWatcher,
  }) => {
    // Given: 2 人が入り、A が問いを出して自分の票を入れ、B は選んだだけ
    const url = await openVoteTool(page, NAME_A);
    const b = (await openPeer('vote-uncast-b')).page;
    await joinVoteTool(b, url, NAME_B);
    await openPoll(page, { question: QUESTION, options: ['そば', 'カレー'] });
    await castVote(page, QUESTION, 'そば');
    await expect(doneBadge(page)).toBeVisible();
    await choiceRadio(b, QUESTION, 'カレー').check();

    // Then: B の画面の帯に、まだ票になっていないことが出る（読み上げの領域）
    const noteB = pollRegion(b, QUESTION).getByRole('status');
    await expect(noteB).toHaveText(NOT_YET);

    // When: A が開票する
    const close = page.getByRole('button', { name: '開票する', exact: true });
    await close.click();

    // Then: 人数だけの確かめが出る。やめると投票中のまま
    const confirm = page.getByRole('group', { name: 'まだ 1 人が入れていません。開票しますか' });
    await expect(confirm).toBeVisible();
    await expect(confirm).not.toContainText(NAME_B);
    await confirm.getByRole('button', { name: 'やめる', exact: true }).click();
    await expect(confirm).toHaveCount(0);
    await expect(page.getByRole('list', { name: '開票の結果' })).toHaveCount(0);
    await expect(choiceRadio(b, QUESTION, 'カレー')).toBeChecked();

    // When: B が入れる / Then: 知らせが消える
    await pollRegion(b, QUESTION).getByRole('button', { name: '入れる', exact: true }).click();
    await expect(doneBadge(b)).toBeVisible();
    await expect(noteB).not.toHaveText(NOT_YET);

    // When: 全員が入れた後に開票する / Then: 確かめず 1 回で結果が出る
    await expect(page.locator('.vote-progress')).toHaveText('2 人中 2 人が入れました');
    await close.click();
    await expect(page.getByRole('list', { name: '開票の結果' })).toBeVisible();
    await expect(b.getByRole('list', { name: '開票の結果' })).toBeVisible();
    expect(consoleWatcher.errors).toEqual([]);
  });

  test('Given 自分が選んだだけ / When 「開票する」を押して、確かめの「開票する」を押す / Then 自分の票がまだだと言われ、開票すると結果が出る', async ({ page }) => {
    await openVoteTool(page, NAME_A);
    await openPoll(page, { question: QUESTION, options: ['そば', 'カレー'] });
    await choiceRadio(page, QUESTION, 'そば').check();
    await page.getByRole('button', { name: '開票する', exact: true }).click();
    const confirm = page.getByRole('group', { name: 'あなたの票が、まだ入っていません。開票しますか' });
    await expect(confirm).toBeVisible();
    // 開いた直後の指の押下は受け付けない（二度押しの守り）ので、その分だけ待つ
    await page.waitForTimeout(600);
    await confirm.getByRole('button', { name: '開票する', exact: true }).click();
    await expect(page.getByRole('list', { name: '開票の結果' })).toBeVisible();
  });
});
