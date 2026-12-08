/**
 * 説明のページから、元のルーム（玄関か道具）へ戻れること（#763）。
 *
 * 利用者の言葉:「トップに戻ると強制的にログアウトになってしまうのでこれは困る」。
 * 説明のページの題字と「トップへ戻る」が `href="/"` だと、ルームの合言葉を持たずに玄関の入口（ルームを作る画面）へ飛ぶ。
 *
 * - `@core` — 玄関のルームの中から説明のページを開いて戻ると、同じルームの選択画面へ戻る。ルームの外から開いた人は今まで通りトップへ戻る。
 * - タグ無し — 道具のフッターから開いた説明のページ（新しいタブ）から戻ると、その道具のそのルームへ戻る。戻る先の引数は同じオリジンの経路だけ。
 *
 * タグは describe のタイトルの先頭に置く（`e2e/tests/spec-tags.test.ts`）。
 */
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { createHubRoom, roomCodeOf } from '../support/dice-hub';

const NAME_A = 'e2e-return-a';

/** 説明のページの上端にある、戻る操作（題字と「…へ戻る」）。 */
const headLinks = (page: Page) => page.locator('.site-page-head').getByRole('link');

/** ルームの選択画面（ツールの一覧）が出ている。 */
async function expectHubChoice(page: Page): Promise<void> {
  await expect(page.getByRole('list', { name: 'ツール' })).toBeVisible();
}

/**
 * @requirements #763 S1・S2
 */
test.describe('@core 玄関のルームから説明のページを開いて戻る', () => {
  test('Given 玄関のルームの選択画面 / When フッターから説明のページを開き「ルームへ戻る」を押す / Then 同じルームの選択画面へ戻り、名前を聞き直されない', async ({ page }) => {
    const inviteUrl = await createHubRoom(page, NAME_A);
    const code = roomCodeOf(inviteUrl);

    await page.getByRole('contentinfo').getByRole('link', { name: /^データの扱い/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'データの扱い' })).toBeVisible();
    // ルームの中から来たので、戻る操作は「ルームへ戻る」
    await expect(headLinks(page).filter({ hasText: 'ルームへ戻る' })).toHaveCount(1);
    await headLinks(page).filter({ hasText: 'ルームへ戻る' }).click();

    await expect.poll(() => new URL(page.url()).searchParams.get('room'), { message: '戻った先のルーム' }).toBe(code);
    await expectHubChoice(page);
    await expect(page.getByLabel('あなたの名前')).toHaveCount(0);
  });

  test('Given 玄関のルームから開いた説明のページ / When 別の説明のページへ移ってから題字を押す / Then 同じルームの選択画面へ戻る', async ({ page }) => {
    const inviteUrl = await createHubRoom(page, NAME_A);
    const code = roomCodeOf(inviteUrl);

    await page.getByRole('contentinfo').getByRole('link', { name: /^データの扱い/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'データの扱い' })).toBeVisible();
    await page.getByRole('contentinfo').getByRole('link', { name: '使い方' }).click();
    await expect(page.getByRole('heading', { level: 1, name: '使い方' })).toBeVisible();
    await page.locator('.site-brand').click();

    await expect.poll(() => new URL(page.url()).searchParams.get('room'), { message: '戻った先のルーム' }).toBe(code);
    await expectHubChoice(page);
  });

  test('Given ルームに入っていない玄関 / When フッターから説明のページを開いて「トップへ戻る」を押す / Then 今まで通りトップ（ルームを作る画面）へ戻る', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'ルームを作る' })).toBeVisible();

    await page.getByRole('contentinfo').getByRole('link', { name: /^データの扱い/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'データの扱い' })).toBeVisible();
    await page.getByRole('link', { name: 'トップへ戻る' }).click();

    await expect.poll(() => new URL(page.url()).pathname + new URL(page.url()).search).toBe('/');
    await expect(page.getByRole('button', { name: 'ルームを作る' })).toBeVisible();
  });

  test('Given 説明のページを直接開いた人 / When 「トップへ戻る」を押す / Then トップへ戻る', async ({ page }) => {
    await page.goto('/privacy/');

    await page.getByRole('link', { name: 'トップへ戻る' }).click();

    await expect.poll(() => new URL(page.url()).pathname).toBe('/');
  });
});

/**
 * @requirements #763 S1・S2
 */
test.describe('道具のフッターから開いた説明のページから、その道具へ戻る', () => {
  test('Given poker のルーム / When フッターから新しいタブで説明のページを開き「ルームへ戻る」を押す / Then その poker のルームへ戻り、元のタブも接続したまま', async ({ page }) => {
    test.setTimeout(120_000);
    const inviteUrl = await createHubRoom(page, NAME_A);
    const code = roomCodeOf(inviteUrl);
    await page.goto(`/poker/?room=${encodeURIComponent(code)}`);
    await expect(page.getByRole('heading', { name: 'プランニングポーカー' })).toBeVisible();

    const [opened] = await Promise.all([
      page.context().waitForEvent('page'),
      page.getByRole('contentinfo').getByRole('link', { name: /^データの扱い/ }).click(),
    ]);
    await opened.waitForLoadState();
    await expect(opened.getByRole('heading', { level: 1, name: 'データの扱い' })).toBeVisible();
    await headLinks(opened).filter({ hasText: 'ルームへ戻る' }).click();

    await expect.poll(() => new URL(opened.url()).pathname, { message: '戻った先の道具' }).toBe('/poker/');
    expect(new URL(opened.url()).searchParams.get('room')).toBe(code);
    await expect(opened.getByRole('heading', { name: 'プランニングポーカー' })).toBeVisible();
    await expect(opened.getByLabel('あなたの名前')).toHaveCount(0);
    // 元のタブはそのまま
    expect(new URL(page.url()).pathname).toBe('/poker/');
    await expect(page.getByRole('heading', { name: 'プランニングポーカー' })).toBeVisible();
  });

  test('Given poker のルームから新しいタブで開いた「Tasuki について」 / When 本文のリンクで「データの扱い」へ進んで「ルームへ戻る」を押す / Then その poker のルームへ戻る（本文のリンクでも戻る先を引き継ぐ）', async ({ page }) => {
    test.setTimeout(120_000);
    const inviteUrl = await createHubRoom(page, NAME_A);
    const code = roomCodeOf(inviteUrl);
    await page.goto(`/poker/?room=${encodeURIComponent(code)}`);
    await expect(page.getByRole('heading', { name: 'プランニングポーカー' })).toBeVisible();

    const [opened] = await Promise.all([
      page.context().waitForEvent('page'),
      page.getByRole('contentinfo').getByRole('link', { name: /^Tasuki について/ }).click(),
    ]);
    await opened.waitForLoadState();
    await expect(opened.getByRole('heading', { level: 1, name: 'Tasuki について' })).toBeVisible();
    await opened.getByRole('main').getByRole('link', { name: 'データの扱い' }).click();
    await expect(opened.getByRole('heading', { level: 1, name: 'データの扱い' })).toBeVisible();
    await expect(headLinks(opened).filter({ hasText: 'ルームへ戻る' })).toHaveCount(1);
    await headLinks(opened).filter({ hasText: 'ルームへ戻る' }).click();

    await expect.poll(() => new URL(opened.url()).pathname, { message: '戻った先の道具' }).toBe('/poker/');
    expect(new URL(opened.url()).searchParams.get('room')).toBe(code);
    await expect(opened.getByLabel('あなたの名前')).toHaveCount(0);
  });
});

/**
 * @requirements #763 S1
 */
test.describe('10 の道具のフッターは、押した場所（ルームの中）を戻る先として持って説明のページを開く', () => {
  test('Given 1 つのルーム / When 10 の道具でフッターの「使い方」を押す / Then 新しいタブの URL が /guide/?back=<その道具のルームの場所> になり、戻る操作の行き先も同じ', async ({ page }) => {
    test.setTimeout(240_000);
    const inviteUrl = await createHubRoom(page, NAME_A);
    const code = roomCodeOf(inviteUrl);

    for (const path of ['/timer/', '/poker/', '/roulette/', '/topic/', '/agenda/', '/checkin/', '/track/', '/dice/', '/vote/', '/amida/']) {
      const place = `${path}?room=${encodeURIComponent(code)}`;
      await page.goto(place);
      // 押す前から、リンクの href に戻る先が入っている（右クリックの「新しいタブで開く」「リンクをコピー」と同じ）
      const guideHref = await page.getByRole('contentinfo').getByRole('link', { name: /^使い方/ }).getAttribute('href');
      expect(new URL(guideHref ?? '', page.url()).searchParams.get('back'), `${path} のフッターの href（押す前）`).toBe(place);
      const [opened] = await Promise.all([
        page.context().waitForEvent('page'),
        page.getByRole('contentinfo').getByRole('link', { name: /^使い方/ }).click(),
      ]);
      await opened.waitForLoadState();
      const url = new URL(opened.url());
      expect(url.pathname, `${path} の説明のページ`).toBe('/guide/');
      expect(url.searchParams.get('back'), `${path} の戻る先`).toBe(place);
      for (const link of await headLinks(opened).all()) {
        expect(await link.getAttribute('href'), `${path} の戻る操作`).toBe(place);
      }
      await opened.close();
    }
  });
});

/**
 * @requirements #763 S1
 */
test.describe('戻る先の引数は同じオリジンの経路だけ（オープンリダイレクトにしない）', () => {
  for (const back of ['https://evil.example/', '//evil.example/', '/\\evil.example/', 'javascript:alert(1)', '/%0d%0aSet-Cookie:x=1']) {
    test(`Given 戻る先に ${back} を渡した説明のページ / When 戻る操作の href を見る / Then 外へ向かわず、トップ（/）のまま`, async ({ page }) => {
      await page.goto(`/privacy/?back=${encodeURIComponent(back)}`);

      for (const link of await headLinks(page).all()) {
        const href = await link.evaluate((a) => (a as HTMLAnchorElement).href);
        expect(new URL(href).origin, `href=${href}`).toBe(new URL(page.url()).origin);
        expect(new URL(href).pathname + new URL(href).search, `href=${href}`).toBe('/');
      }
    });
  }
});
