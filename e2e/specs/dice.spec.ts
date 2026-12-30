/**
 * ダイス（#725）。
 *
 * - `@core` — 全員の画面に同じ出目と合計が出ること・伏せて振ると他の人の画面に出目も合計も届かないこと。
 *   **本番にダイスが入った後の `pnpm e2e:prod` が見る前提**で、配布の前の本番に当てると落ちる（`/dice/` がまだ無い。
 *   `deploy/dice`）。タグは describe のタイトルの先頭に置く（`e2e/tests/spec-tags.test.ts`）。
 * - タグ無し — CSP の違反が出ないこと・途中で入った画面にも止まった振りが出ること・転がっている間は振れないこと（`local` 専用）。
 *
 * **ダイスは玄関の札に載っていない**ので、ルームは玄関で作り、`/dice/?room=CODE` を直接開く（`support/dice.ts`）。
 * ログの行と合計は振りが止まってから出る（`2D6+1` は 1500 + 350 × 2 = 2200ms）。待ちは固定の sleep でなく、行が出るのを待つ。
 * 出目は乱数なので値は固定せず、画面同士の一致と「出目の和 + 修正値 = 合計」を見る。
 */
import { expect, test } from '../fixtures/test';
import { parseFrames, watchWebSocketFrames } from '../support/ws-frames';
import { createRoomAndOpenDice, joinRoomAndOpenDice, logEntries, logRegion, readEntry, roll, rollButton, openLog, secretCheckbox } from '../support/dice';
import { SETTLE_TIMEOUT_MS } from '../support/dice-result';

const NAME_A = 'e2e-dice-a';
const NAME_B = 'e2e-dice-b';
const NAME_C = 'e2e-dice-c';


/**
 * @requirements #725
 */
test.describe('@core ダイスは全員の画面に同じ出目を出し、伏せて振った出目は他の人に届けない', () => {
  test('Given 2 人が同じルームでダイスを開く / When 片方が 2D6+1 を振る / Then 両方のログに同じ出目と合計が出る', async ({ page, openPeer }) => {
    // Given
    const inviteUrl = await createRoomAndOpenDice(page, NAME_A);
    const peer = await openPeer('dice-b');
    await joinRoomAndOpenDice(peer.page, inviteUrl, NAME_B);
    await openLog(page);
    await expect(logRegion(page)).toContainText('まだ振られていません');
    await openLog(peer.page);
    await expect(logRegion(peer.page)).toContainText('まだ振られていません');

    // When
    await roll(page, '2D6+1');

    // Then: 止まったら両方にログの行が出る（転がっている間は出ない）
    await openLog(page);
    const entryA = logEntries(page).first();
    await openLog(peer.page);
    const entryB = logEntries(peer.page).first();
    await expect(entryA).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });
    await expect(entryB).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });
    await openLog(page);
    await expect(logEntries(page)).toHaveCount(1);
    await openLog(peer.page);
    await expect(logEntries(peer.page)).toHaveCount(1);
    expect((await entryB.textContent()) ?? '', '両方のログの行の文字列が一致する').toBe((await entryA.textContent()) ?? '');

    // Then: 合計は出目の和 + 修正値
    for (const entry of [entryA, entryB]) {
      const reading = await readEntry(entry);
      expect(reading.values, '2D6 の出目が 2 つ').toHaveLength(2);
      for (const value of reading.values) {
        expect(value).toBeGreaterThanOrEqual(1);
        expect(value).toBeLessThanOrEqual(6);
      }
      expect(reading.modifier, '修正値').toBe(1);
      expect(reading.total, '合計 = 出目の和 + 修正値').toBe(reading.values.reduce((sum, value) => sum + value, 0) + 1);
    }
    await expect(entryB).toContainText(NAME_A);
  });

  test('Given 2 人が同じルームでダイスを開く / When 片方が伏せて振る / Then 振った側には出目と合計、もう片方には「伏せて振った」と式だけで、出目も合計も画面にも通信にも無い', async ({
    page,
    openPeer,
  }) => {
    // Given: B が受けるフレームは、入る前から集める
    const inviteUrl = await createRoomAndOpenDice(page, NAME_A);
    const peer = await openPeer('dice-b');
    const receivedB = watchWebSocketFrames(peer.page);
    await joinRoomAndOpenDice(peer.page, inviteUrl, NAME_B);
    const b = peer.page;

    // When
    await roll(page, '2D6+1', { secret: true });

    // Then: 振った側には出目と合計が出る
    await openLog(page);
    const entryA = logEntries(page).first();
    await expect(entryA).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });
    const reading = await readEntry(entryA);
    expect(reading.values).toHaveLength(2);
    expect(reading.total, '合計 = 出目の和 + 修正値').toBe(reading.values.reduce((sum, value) => sum + value, 0) + 1);
    await expect(entryA).toContainText('伏せ中');
    await expect(secretCheckbox(page), '受け付けられたら「伏せて振る」は外れる').not.toBeChecked();

    // Then: もう片方には「伏せて振った」と式だけ（行が出るのを待ってから、無いものを確かめる）
    await openLog(b);
    const entryB = logEntries(b).first();
    await expect(entryB).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });
    await expect(entryB).toContainText('伏せて振った');
    await expect(entryB).toContainText(NAME_A);
    await expect(entryB).toContainText(/2D6\+1/);
    await expect(logEntries(b)).toHaveCount(1);
    await expect(b.locator('.dice-entry-value'), '出目の要素が無い').toHaveCount(0);
    await expect(b.locator('.dice-entry-total'), '合計の要素が無い').toHaveCount(0);
    await expect(logRegion(b), 'ログに合計の語が無い').not.toContainText('合計');
    // 盤の札は「？」だけで、数字を描かない
    const stageValues = b.getByRole('region', { name: 'ダイスの数字', exact: true }).locator('.dice-card-value');
    await expect(stageValues).toHaveText(['？', '？']);
    // 振った側の合計の行（「+1 合計 N」）が B の画面のどこにも無い
    await expect(b.locator('main'), 'B の画面に合計の行が無い').not.toContainText(`合計 ${reading.total}`);

    // Then: B が受けたダイスのフレームの生テキストに、出目と合計の項目が無い
    const diceFrames = receivedB.payloads.filter((payload) => {
      const frame = parseFrames([payload])[0] as { type?: unknown } | undefined;
      return frame?.type === 'dice';
    });
    const withRoll = diceFrames.filter((payload) => payload.includes('"rolls":[{'));
    expect(withRoll.length, '振りを載せたダイスのフレームを受けている').toBeGreaterThan(0);
    for (const payload of diceFrames) {
      expect(payload, 'ダイスのフレームに出目の項目が無い').not.toContain('"value"');
      expect(payload, 'ダイスのフレームに合計の項目が無い').not.toContain('"total"');
    }
  });
});

/**
 * @requirements #725（直接 URL から入った人が、玄関で名乗ったあとダイスへ戻る）
 */
test.describe('@core ダイスの URL を直接開いた人は、玄関で名乗るとダイスへ戻る', () => {
  test('Given あかりがルームを作った / When ルームに入ったことのない人が /dice/?room=CODE を直接開いて玄関で名乗る / Then ダイスの同じルームへ戻り、振った出目があかりの画面にも届く', async ({
    page,
    openPeer,
  }) => {
    // Given
    const inviteUrl = await createRoomAndOpenDice(page, NAME_A);
    const code = new URL(inviteUrl).searchParams.get('room');
    if (code === null || code === '') throw new Error(`参加用 URL にルームのコードが無い: ${inviteUrl}`);
    // ルームに入ったことのない新しいブラウザの文脈
    const peer = await openPeer('dice-direct');
    const b = peer.page;

    // When: 復帰の組を持たないまま、ダイスの URL を直接開く → 玄関の参加画面へ送られる
    await b.goto(`/dice/?room=${encodeURIComponent(code)}`);
    await expect.poll(() => new URL(b.url()).pathname, { message: '玄関へ送り返される' }).toBe('/');
    await b.getByLabel('あなたの名前').fill(NAME_B);
    await b.getByRole('button', { name: '参加する' }).click();

    // Then: ダイスの同じルームへ戻る
    await expect.poll(() => new URL(b.url()).pathname, { message: 'ダイスの公開パスへ戻る' }).toBe('/dice/');
    await expect.poll(() => new URL(b.url()).searchParams.get('room'), { message: '戻り先の room' }).toBe(code);
    await expect(b.getByRole('heading', { level: 1, name: 'ダイス', exact: true })).toBeVisible();
    await expect(rollButton(b)).toBeEnabled();

    // Then: 振ると、あかりの画面にも同じ行が届く
    await roll(b, '1D6');
    await openLog(b);
    await expect(logEntries(b).first()).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });
    await openLog(page);
    await expect(logEntries(page).first()).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });
    await expect(logEntries(page).first()).toContainText(NAME_B);
  });
});

test.describe('ダイスの画面の回帰', () => {
  test('Given Caddy 越しの /dice/ / When 開いて振る / Then コンソールに CSP の違反もエラーも出ない', async ({ page, consoleWatcher }) => {
    // Given / When
    await createRoomAndOpenDice(page, NAME_A);
    await roll(page, '1D6');
    await openLog(page);
    await expect(logEntries(page).first()).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });

    // Then
    const cspLines = consoleWatcher.messages.filter((line) => /content security policy|\bcsp\b/i.test(line));
    expect(cspLines, 'CSP の違反').toEqual([]);
    expect(consoleWatcher.errors, 'コンソールのエラー').toEqual([]);
  });

  test('Given 振りが止まった後のルーム / When 途中で 3 つ目の画面が入る / Then 止まった振りのログの行がすぐ出る', async ({ page, openPeer }) => {
    // Given: A が振り、止まるまで待つ
    const inviteUrl = await createRoomAndOpenDice(page, NAME_A);
    await roll(page, '2D6+1');
    await openLog(page);
    const entryA = logEntries(page).first();
    await expect(entryA).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });
    const peer = await openPeer('dice-c');

    // When: 3 つ目の画面が入る
    await joinRoomAndOpenDice(peer.page, inviteUrl, NAME_C);

    // Then: 転がり直しを待たず、止まった振りの行がすぐ出る（転がりの長さ 2200ms より短い待ちで見る）
    await openLog(peer.page);
    const entryC = logEntries(peer.page).first();
    await expect(entryC).toBeVisible({ timeout: 1_000 });
    expect((await entryC.textContent()) ?? '', 'A の画面と同じ行').toBe((await entryA.textContent()) ?? '');
  });

  test('Given 自分の振りが転がっている / When 画面を見る / Then 「振る」は押せず、止まるとログの行が出て押せる', async ({ page }) => {
    // Given
    await createRoomAndOpenDice(page, NAME_A);
    await expect(rollButton(page)).toBeEnabled();

    // When: ログを開いてから振る（開く間に止まってしまわない）
    await openLog(page);
    await roll(page, '2D6+1');

    // Then: 転がっている間は押せず、ログの行も無い
    await expect(rollButton(page)).toBeDisabled();
    await expect(page.getByText('前のダイスが止まるまで振れません')).toBeVisible();
    await expect(logEntries(page)).toHaveCount(0);

    // Then: 止まると行が出て、また押せる
    await expect(logEntries(page).first()).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });
    await expect(rollButton(page)).toBeEnabled();
    await expect(page.getByText('前のダイスが止まるまで振れません')).toHaveCount(0);
  });
});
