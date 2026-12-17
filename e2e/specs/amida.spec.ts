/**
 * あみだくじ（#735）。
 *
 * - `@core` — 伏せて始めると、開くまでどの画面の WebSocket の受信にも、縦線と行き先の対応（`slots`・`permutation`）と結果（`result`）が無いこと
 *   （途中で入った人の最初の 1 通を含む。行き先の名前は用意の段から全員に届くのでよい。#784）・
 *   列を選ぶと相手の画面でも埋まり、枠を超えては選べないこと・「のこりをランダムに決める」で開き、全員の画面に同じ結果の表が出ること・
 *   動きを減らす設定では表が直ちに出て、そうでない画面はたどる演出の後に出ること。
 *   **本番にあみだが入った後の `pnpm e2e:prod` が見る前提**で、配布の前の本番に当てると落ちる（`/amida/` がまだ無い。`deploy/amida`）。
 *   タグは describe のタイトルの先頭に置く（`e2e/tests/spec-tags.test.ts`）。
 * - タグ無し — 入れ替え（手直し）が相手の画面に届き、Markdown のコピーと CSV の保存に残ること（クリップボードの権限を本番に当てない。
 *   `checkin-markdown.spec.ts` と同じ）・テンプレートを保存して開き直しても一手で入れられること（`local` 専用）。
 *
 * 画面の目印は `apps/amida-web/src/copy.ts` から写した（`support/amida.ts`）。
 * 開いた後のたどる演出は列の数で決まる（4 列で 2000 + 200 × 4 = 2800ms。`packages/amida-core/src/limits.ts`）。
 * 待ちは固定の sleep でなく、表が出るのを待つ。くじは乱数なので、誰がどの行き先かは固定せず、画面同士の一致を見る。
 */
import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { amidaRounds, watchWebSocketFrames } from '../support/ws-frames';
import {
  copyMarkdownButton,
  csvButton,
  destinationName,
  emptyDestination,
  fillButton,
  fillDestinations,
  hiddenFeet,
  hiddenSwitch,
  joinAmidaTool,
  lineButton,
  lineName,
  memberToggle,
  openAmidaTool,
  readResult,
  resultTable,
  setupPanel,
  showList,
  startButton,
  swapButton,
  templateToggle,
  tracingNotice,
  type ResultRowText,
} from '../support/amida';

const NAME_A = 'e2e-amida-a';
const NAME_B = 'e2e-amida-b';
const NAME_C = 'e2e-amida-c';

/**
 * 行き先の名前。**他のどのフレームにも出ない字**にする（ルーム名・参加者の名前・道具の ID と重ならない）。開いた後に名前が届くことを見る目印に使う。
 * 回数 4 で「hidden-dest-735 1」〜「hidden-dest-735 4」に分かれる。
 */
const SECRET = 'hidden-dest-735';
const LINE_COUNT = 4;
const DESTINATIONS = Array.from({ length: LINE_COUNT }, (_, i) => `${SECRET} ${i + 1}`);

/** たどる演出（4 列で 2800ms）の後に表が出るまでの余裕。 */
const REVEAL_TIMEOUT_MS = 10_000;
/** 動きを減らす設定で「直ちに」と見なす待ち（演出の 2800ms より十分に短い）。 */
const IMMEDIATE_MS = 1_500;

/**
 * A がルームを作り、B（`reduceB` なら動きを減らす設定）が入り、A が 2 人を割り振る人にして伏せて始めるところまで。
 * A・B の受信フレームは、玄関を開く前から集める。
 */
async function startHiddenRound(
  page: Page,
  openPeer: (label: string) => Promise<{ page: Page }>,
  label: string,
  options: { reduceB?: boolean } = {},
): Promise<{ inviteUrl: string; b: Page; framesA: { readonly payloads: readonly string[] }; framesB: { readonly payloads: readonly string[] } }> {
  const framesA = watchWebSocketFrames(page);
  const inviteUrl = await openAmidaTool(page, NAME_A);
  const peer = await openPeer(`${label}-b`);
  const b = peer.page;
  const framesB = watchWebSocketFrames(b);
  if (options.reduceB === true) await b.emulateMedia({ reducedMotion: 'reduce' });
  await joinAmidaTool(b, inviteUrl, NAME_B);

  // 割り振る人は、あみだを開いている人（既定は全員）。B が A の用意の画面に出るのを待つ
  await expect(memberToggle(page, `${NAME_A}（自分）`)).toHaveAttribute('aria-pressed', 'true');
  await expect(memberToggle(page, NAME_B)).toHaveAttribute('aria-pressed', 'true');
  await fillDestinations(page, [{ name: SECRET, count: LINE_COUNT }]);
  await expect(hiddenSwitch(page), '「行き先を開くまで伏せる」の既定は入').toBeChecked();
  await expect(setupPanel(page)).toContainText(`くじは全部で ${LINE_COUNT} 列。1 人あたり 2 列まで選べます`);
  await startButton(page).click();
  await expect(lineButton(page, 1)).toBeVisible();
  await expect(lineButton(b, 1)).toBeVisible();
  return { inviteUrl, b, framesA, framesB };
}

/** 結果の表から Markdown の期待を手で組む（オラクルは amida-core の `toMarkdown` を引かない）。 */
function expectedMarkdown(seq: number, rows: readonly ResultRowText[]): string {
  const body = rows.map((row) => `| ${row.destination} | ${row.member} | ${row.adjusted} |`);
  const lines = [`## あみだくじ ${seq} 回目`, '', '| 行き先 | メンバー | 手直し |', '|---|---|---|', ...body];
  return (rows.some((row) => row.adjusted !== '') ? [...lines, '', '手直しあり'] : lines).join('\n');
}

/**
 * @requirements #735
 */
test.describe('@core あみだくじは伏せる回の縦線と行き先の対応を開くまで誰にも届けず、開くと全員の画面に同じ結果の表を出す', () => {
  test('Given 2 人が伏せて始めた / When 列を選び、途中で 3 人目が入り、のこりをランダムに決める / Then 開くまでどの受信にも slots・permutation・result が無く、枠を超えて選べず、開くと全員に同じ表が出る（動きを減らす画面は直ちに・他は演出の後）', async ({
    page,
    openPeer,
  }) => {
    test.setTimeout(test.info().timeout + 30_000);
    // Given: B は動きを減らす設定
    const { inviteUrl, b, framesA, framesB } = await startHiddenRound(page, openPeer, 'amida-core', { reduceB: true });

    // Then: 伏せている間、列の下の行き先は伏せた札（「？」）で、名前の札は持ち主だけを持つ
    for (const p of [page, b]) {
      for (let n = 1; n <= LINE_COUNT; n++) await expect(lineButton(p, n)).toHaveAccessibleName(lineName(n, 'あき'));
      await expect(hiddenFeet(p)).toHaveCount(LINE_COUNT);
    }
    await expect(page.getByText('あと 2 列選べます', { exact: true })).toBeVisible();

    // When: A が 1・2 列目を選ぶ → B の画面でも埋まる
    await lineButton(page, 1).click();
    await expect(lineButton(b, 1)).toHaveAccessibleName(lineName(1, NAME_A));
    await lineButton(page, 2).click();
    await expect(lineButton(b, 2)).toHaveAccessibleName(lineName(2, NAME_A));
    await expect(lineButton(b, 1), 'B は A の列を押せない').toBeDisabled();

    // Then: A は枠（2 列）に達したので、空いている列は押せない。自分の列は外せる
    await expect(page.getByText('あと 0 列選べます', { exact: true })).toBeVisible();
    await expect(lineButton(page, 3)).toBeDisabled();
    await expect(lineButton(page, 4)).toBeDisabled();
    await expect(lineButton(page, 1)).toBeEnabled();
    await expect(lineButton(b, 3), 'B はまだ選べる').toBeEnabled();

    // When: 途中で C が入る（割り振る人ではないので見るだけ）。C の受信は玄関を開く前から集める
    const peerC = await openPeer('amida-core-c');
    const c = peerC.page;
    const framesC = watchWebSocketFrames(c);
    await joinAmidaTool(c, inviteUrl, NAME_C);
    await expect(c.getByText('この回の割り振りに入っていないので、見るだけです', { exact: true })).toBeVisible();
    await expect(lineButton(c, 1)).toHaveAccessibleName(lineName(1, NAME_A));
    for (let n = 1; n <= LINE_COUNT; n++) await expect(lineButton(c, n), `C の ${n} 列目は押せない`).toBeDisabled();

    // When: B が 3 列目を選ぶ → A と C の画面でも埋まる
    await lineButton(b, 3).click();
    await expect(lineButton(page, 3)).toHaveAccessibleName(lineName(3, NAME_B));
    await expect(lineButton(c, 3)).toHaveAccessibleName(lineName(3, NAME_B));

    // Then: 開く前までの受信に、縦線と行き先の対応も結果も無い（C の最初の 1 通を含む）。行き先の名前は用意の段から届いている
    const beforeReveal = { a: framesA.payloads.length, b: framesB.payloads.length, c: framesC.payloads.length };
    const hiddenSeen = [
      { who: 'A', payloads: framesA.payloads.slice(0, beforeReveal.a) },
      { who: 'B', payloads: framesB.payloads.slice(0, beforeReveal.b) },
      { who: 'C', payloads: framesC.payloads.slice(0, beforeReveal.c) },
    ];
    for (const { who, payloads } of hiddenSeen) {
      expect(amidaRounds(payloads, 'picking').length, `${who} は選ぶ段のあみだのフレームを受けている`).toBeGreaterThan(0);
      for (const payload of payloads) {
        // 横線は選ぶ段から配るが、下の位置と行き先の対応（slots）・列と行き先の対応（permutation）は開くまでどの受信にも無い（#764）
        expect(payload, `${who} の受信に slots が無い`).not.toContain('"slots"');
        expect(payload, `${who} の受信に permutation が無い`).not.toContain('"permutation"');
      }
      for (const round of amidaRounds(payloads, 'picking')) {
        expect((round.ladder as { rungs?: unknown } | undefined)?.rungs, `${who} の選ぶ段のフレームに横線がある`).toBeDefined();
        // 伏せる回の選ぶ段の写しは、名前の一覧（destinations）を持つが、slots・permutation・result のキーを持たない（`undefined` を代入したキーも無い）
        expect(round.destinations, `${who} の選ぶ段のフレームに行き先の名前の並びがある`).toBeDefined();
        for (const key of ['slots', 'permutation', 'result']) expect(round, `${who} の選ぶ段のフレームに ${key} のキーが無い`).not.toHaveProperty(key);
      }
      // 行き先の名前は用意の段で届いている（上の「無い」が、見えるはずのものを見落とす検査でないこと）
      expect(payloads.some((payload) => payload.includes(SECRET)), `${who} には用意の段から行き先の名前が届いている`).toBe(true);
    }

    // When: B が「のこりをランダムに決める」を押す
    await fillButton(b).click();

    // Then: 動きを減らす B は直ちに表が出る。その時点で A（演出の途中）にはまだ表が無く、たどっている
    await showList(b, IMMEDIATE_MS);
    await expect(resultTable(b)).toBeVisible();
    await expect(resultTable(page), 'A は演出の途中で、表はまだ無い').toHaveCount(0);
    await expect(tracingNotice(page)).toBeVisible();
    await expect(tracingNotice(c)).toBeVisible();

    // Then: 演出の後、A と C にも表が出て、3 人とも同じ
    await showList(page, REVEAL_TIMEOUT_MS);
    await showList(c, REVEAL_TIMEOUT_MS);
    await expect(resultTable(page)).toBeVisible();
    await expect(resultTable(c)).toBeVisible();
    const rowsA = await readResult(page);
    expect(rowsA.map((row) => row.destination), '行き先の順').toEqual(DESTINATIONS);
    expect(rowsA.filter((row) => row.member === NAME_A), 'A は 2 列').toHaveLength(2);
    expect(rowsA.filter((row) => row.member === NAME_B), 'B は 2 列（のこりの 1 列が B に）').toHaveLength(2);
    expect(rowsA.every((row) => row.adjusted === ''), 'まだ手直しは無い').toBe(true);
    expect(await readResult(b), 'B の表は A と同じ').toEqual(rowsA);
    expect(await readResult(c), 'C の表は A と同じ').toEqual(rowsA);

    // Then: 開いた後は行き先の名前が届く（上の「無い」が、見えるはずの字を見落とす検査でないこと）
    expect(framesC.payloads.slice(beforeReveal.c).some((payload) => payload.includes(SECRET)), '開いた後の C の受信に行き先がある').toBe(true);
    expect(framesC.payloads.slice(beforeReveal.c).some((payload) => payload.includes('"slots"')), '開いた後の C の受信に slots がある').toBe(true);
  });
});

test.describe('あみだくじの結果の手直しと持ち出し', () => {
  test('Given 2 人で開いた結果 / When A が入れ替えるを 2 つ押す / Then B の画面にも手直しの印が出て、Markdown のコピーに「手直しあり」、CSV の保存に BOM と手直しの列が入る', async ({
    page,
    context,
    openPeer,
  }) => {
    test.setTimeout(test.info().timeout + 30_000);
    // Given: 伏せて始め、A がのこりをランダムに決めて開く（A・B とも演出の後に表が出るのを待つ）
    const { b } = await startHiddenRound(page, openPeer, 'amida-swap');
    await fillButton(page).click();
    await showList(page, REVEAL_TIMEOUT_MS);
    await showList(b, REVEAL_TIMEOUT_MS);
    const before = await readResult(page);
    expect(await readResult(b)).toEqual(before);

    // When: メンバーの違う 2 行を入れ替える（同じ人どうしでは手直しにならない）
    const first = before[0]!;
    const other = before.find((row) => row.member !== first.member);
    if (other === undefined) throw new Error(`メンバーの違う行が無い: ${JSON.stringify(before)}`);
    await swapButton(page, first.destination).click();
    await expect(swapButton(page, first.destination)).toHaveAttribute('aria-pressed', 'true');
    await swapButton(page, other.destination).click();

    // Then: 両方の画面で 2 行が入れ替わり、手直しの印（字「あり」）が出る
    const swapped = before.map((row) =>
      row.destination === first.destination
        ? { ...row, member: other.member, adjusted: 'あり' }
        : row.destination === other.destination
          ? { ...row, member: first.member, adjusted: 'あり' }
          : row,
    );
    await expect(resultTable(b).locator('.amida-adjusted-mark'), 'B の画面に手直しの印が 2 つ').toHaveCount(2);
    await expect(resultTable(page).locator('.amida-adjusted-mark')).toHaveCount(2);
    expect(await readResult(page)).toEqual(swapped);
    expect(await readResult(b)).toEqual(swapped);

    // Then: Markdown のコピーに手直しの列と「手直しあり」が入る
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(page.url()).origin });
    await page.evaluate(() => navigator.clipboard.writeText('コピー前'));
    await copyMarkdownButton(page).click();
    await expect(page.getByRole('status').filter({ hasText: 'コピーしました' })).toBeVisible();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toBe(expectedMarkdown(1, swapped));
    expect(copied.split('\n').at(-1)).toBe('手直しあり');

    // Then: CSV の保存は BOM 付きで、見出しの行に手直しの列、入れ替えた 2 行に「あり」
    const [download] = await Promise.all([page.waitForEvent('download'), csvButton(page).click()]);
    expect(download.suggestedFilename()).toMatch(/^amida-\d{8}-\d{4}\.csv$/);
    const bytes = await readFile(await download.path());
    expect([...bytes.subarray(0, 3)], 'BOM（EF BB BF）').toEqual([0xef, 0xbb, 0xbf]);
    const csv = bytes.subarray(3).toString('utf8');
    const csvLines = csv.split('\r\n');
    expect(csvLines[0]).toBe('行き先,メンバー,手直し');
    expect(csvLines.slice(1, -1)).toEqual(swapped.map((row) => `"${row.destination}","${row.member}","${row.adjusted}"`));
    expect(csvLines.at(-1), '最後の行も CRLF で終わる').toBe('');
  });
});

test.describe('あみだくじのテンプレート', () => {
  test('Given 行き先を 2 行入れた / When 名前を付けて保存し、画面を開き直す / Then 一覧から「入れる」を 1 回押すと同じ行き先が入る', async ({ page }) => {
    // Given
    await openAmidaTool(page, NAME_A);
    await fillDestinations(page, [
      { name: '朝会の進行', count: 1 },
      { name: '記録', count: 2 },
    ]);

    // When: 名前を付けて保存する（テンプレートの欄は「テンプレート」で開く）
    await templateToggle(page).click();
    await page.getByLabel('テンプレートの名前', { exact: true }).fill('週の始まり');
    await page.getByRole('button', { name: '名前を付けて保存', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: /^保存しました$/ })).toBeVisible();
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('tasuki.amida.templates') ?? 'null') as unknown);
    expect(stored, '版つきで端末に残る').toMatchObject({ version: 1, items: [{ name: '週の始まり' }] });

    // When: 開き直す
    await page.reload();
    // 用意はルームの共有の状態なので、開き直しても行き先は残っている。全部消してから、テンプレートで入れ直す
    await expect(destinationName(page, 1)).toHaveValue('朝会の進行');
    await page.getByRole('button', { name: '行き先を全部消す', exact: true }).click();
    await expect(emptyDestination(page)).toHaveValue('');
    await expect(destinationName(page, 1)).toHaveCount(0);
    await templateToggle(page).click();
    const list = page.getByRole('list', { name: '保存したテンプレート', exact: true });
    await expect(list).toContainText('週の始まり');

    // Then: 一手で入る
    await page.getByRole('button', { name: '「週の始まり」を入れる', exact: true }).click();
    await expect(destinationName(page, 1)).toHaveValue('朝会の進行');
    await expect(page.getByRole('group', { name: '「朝会の進行」の回数', exact: true })).toContainText('× 1');
    await expect(destinationName(page, 2)).toHaveValue('記録');
    await expect(page.getByRole('group', { name: '「記録」の回数', exact: true })).toContainText('× 2');
    await expect(page.getByRole('status').filter({ hasText: /^行き先に入れました$/ })).toBeVisible();
  });
});
