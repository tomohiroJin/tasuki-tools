/**
 * サイトの説明のページ（紹介・使い方・データの扱い・お問い合わせ）と、玄関・全道具の画面の下端のフッター（#738）。
 *
 * - `@smoke` — 4 つのページの経路が実配信で玄関の `index.html` を返し、検索エンジンに出さない見出しが付くこと。
 *   **本番に説明のページが入った後の `pnpm e2e:prod` が見る前提**で、配布の前の本番に当てても、今ある包括フォールバックが 200 で返す。
 * - `@core` — 玄関のフッターから説明のページへ同じタブで入れ、WebSocket を 1 本も開かないこと。
 * - タグ無し — 全道具のフッター（新しいタブで開き、元の画面は接続したまま）・幅ごとの崩れ・字の読みやすさ・書体・
 *   agenda の固定の帯・全面を覆う画面でフッターが隠れること（`local` 専用。実ルームの枠を使う）。
 *
 * タグは describe のタイトルの先頭に置く（`e2e/tests/spec-tags.test.ts`）。
 */
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { expectFocusVisibleOnTab, expectReadable, expectScreenAcrossWidths, scanContrast } from '../support/a11y';
import { loadSampleAndStart, openAgendaTool } from '../support/agenda';
import { createHubRoom, joinHubRoom, rosterRow, roomCodeOf } from '../support/dice-hub';
import { groundLayers, describePaint, measureSample, sampleInPage } from '../support/contrast';
import { expectNoHorizontalOverflow } from '../support/layout';
import { createRoom, joinAsDriver, lobbyRotationRow } from '../support/timer';
import { openTrackTool, startWork } from '../support/track';

/** 説明のページ（`packages/web-kit/src/room/site-pages.ts` の `SITE_PAGES` と同じ並び）。 */
const SITE_PAGES = [
  { id: 'about', title: 'Tasuki について', href: '/about/' },
  { id: 'guide', title: '使い方', href: '/guide/' },
  { id: 'privacy', title: 'データの扱い', href: '/privacy/' },
  { id: 'contact', title: 'お問い合わせ', href: '/contact/' },
] as const;

/** 10 の道具の公開パス。 */
const TOOL_PATHS = ['/timer/', '/poker/', '/roulette/', '/topic/', '/agenda/', '/checkin/', '/track/', '/dice/', '/vote/', '/amida/'] as const;

/** 幅を 5 つ測る（#767 で 390 を足した）。 */
const WIDTHS = [320, 390, 768, 1280, 1920] as const;

/** 拡張の層の書体の取得（#767。字の印「•」など、書体の常用の層に無い字が出たときだけ取りに行く）。 */
const EXT_FONT = /-ext[^/]*\.woff2/;

const NAME_A = 'e2e-site-a';
const NAME_B = 'e2e-site-b';

/** ページの中の、フッターのリンク。 */
const footerLinks = (page: Page) => page.getByRole('contentinfo').getByRole('navigation', { name: 'このサイトについて' }).getByRole('link');

/** フォーカスがフッターの中にあるか。 */
const focusInFooter = (page: Page): Promise<boolean> =>
  page.evaluate(() => document.activeElement?.closest('.ui-site-footer') != null);

/** Tab を `presses` 回押し、そのたびにフォーカスがフッターに入っていないことを見る。 */
async function expectTabNeverReachesFooter(page: Page, presses: number, label: string): Promise<void> {
  for (let i = 0; i < presses; i += 1) {
    await page.keyboard.press('Tab');
    expect(await focusInFooter(page), `${label}: Tab を ${i + 1} 回押したらフッターのリンクに届いた`).toBe(false);
  }
}

/**
 * @requirements #738 S3・S10
 */
test.describe('@smoke 説明のページの経路が玄関の HTML を返す', () => {
  for (const path of ['/about/', '/about', '/guide/', '/privacy/', '/contact/']) {
    test(`Given 稼働中のサイト / When ${path} を GET / Then 200 で玄関の index.html が返り、X-Robots-Tag: noindex, nofollow が付く`, async ({ request }) => {
      const response = await request.get(path);

      expect(response.status(), `${path} の応答`).toBe(200);
      expect(response.headers()['content-type']).toContain('text/html');
      expect(response.headers()['x-robots-tag']).toBe('noindex, nofollow');
      expect(await response.text()).toContain('<div id="root">');
    });
  }
});

/**
 * @requirements #738 S1・S3
 */
test.describe('@core 玄関のフッターから説明のページへ入れる', () => {
  test('Given 玄関の作成の画面 / When フッターの「データの扱い」を押す / Then 同じタブで /privacy/ が開き、h1 がデータの扱いで、WebSocket を 1 本も開かない', async ({ page }) => {
    // Given: 玄関の作成の画面（ここでは WebSocket をつなぐ）。つないだ後に、説明のページへ移る
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'ルームを作る' })).toBeVisible();
    await expect(footerLinks(page)).toHaveCount(4);
    // 説明のページへ移ってからの接続だけを数える
    const sockets: string[] = [];
    page.on('websocket', (ws) => sockets.push(ws.url()));

    // When
    await page.getByRole('contentinfo').getByRole('link', { name: 'データの扱い' }).click();

    // Then
    await expect.poll(() => new URL(page.url()).pathname, { message: '説明のページの経路' }).toBe('/privacy/');
    await expect(page.getByRole('heading', { level: 1, name: 'データの扱い' })).toBeVisible();
    await expect(page.getByRole('contentinfo').getByRole('link', { name: 'データの扱い' })).toHaveAttribute('aria-current', 'page');
    await page.waitForLoadState('networkidle');
    expect(sockets, '説明のページが開いた WebSocket').toEqual([]);
  });
});

/**
 * @requirements #738 S1・S2
 */
test.describe('全道具の画面のフッター', () => {
  test('Given 1 つのルーム / When 10 の道具を開く / Then どの画面にも contentinfo の中に 4 つのリンクがあり、target=_blank で SITE_PAGES の経路（戻る先 ?back= つき）を指す', async ({ page }) => {
    test.setTimeout(180_000);
    // Given: 玄関でルームを作る（同じ文脈の復帰の組で、どの道具にも名乗り直さず入る）
    const inviteUrl = await createHubRoom(page, NAME_A);
    const code = roomCodeOf(inviteUrl);

    for (const path of TOOL_PATHS) {
      // When
      const place = `${path}?room=${encodeURIComponent(code)}`;
      await page.goto(place);

      // Then
      const footer = page.getByRole('contentinfo');
      await expect(footer, `${path} の contentinfo`).toHaveCount(1);
      const links = footerLinks(page);
      await expect(links, `${path} のリンク`).toHaveCount(4);
      for (const [i, p] of SITE_PAGES.entries()) {
        await expect(links.nth(i), `${path} の ${p.title}`).toHaveAttribute('href', `${p.href}?back=${encodeURIComponent(place)}`);
        await expect(links.nth(i)).toHaveAttribute('target', '_blank');
        await expect(links.nth(i)).toHaveAttribute('rel', /noopener/);
        await expect(links.nth(i)).toContainText(p.title);
      }
    }
  });

  test('Given 2 人が poker に居る / When 1 人がフッターのリンクを押す / Then 新しいタブで開き、元の画面は接続したまま（名簿に残る）', async ({ page, openPeer }) => {
    test.setTimeout(120_000);
    // Given
    const inviteUrl = await createHubRoom(page, NAME_A);
    const code = roomCodeOf(inviteUrl);
    const guest = await openPeer('site-guest');
    await joinHubRoom(guest.page, inviteUrl, NAME_B);
    await page.goto(`/poker/?room=${encodeURIComponent(code)}`);
    await expect(footerLinks(page)).toHaveCount(4);
    await expect(rosterRow(guest.page, NAME_A)).toContainText('Planning Poker');

    // When
    const [opened] = await Promise.all([
      page.context().waitForEvent('page'),
      page.getByRole('contentinfo').getByRole('link', { name: /^データの扱い/ }).click(),
    ]);
    await opened.waitForLoadState();

    // Then: 新しいタブで説明のページが開き、元の画面の URL とルームへの接続は変わらない
    await expect(opened.getByRole('heading', { level: 1, name: 'データの扱い' })).toBeVisible();
    expect(new URL(page.url()).pathname, '元の画面の経路').toBe('/poker/');
    await expect(rosterRow(guest.page, NAME_A), '元の画面は名簿に残る').toContainText('Planning Poker');
    await opened.close();
    await expect(rosterRow(guest.page, NAME_A)).toContainText('Planning Poker');
  });
});

/**
 * @requirements #738 S9
 */
test.describe('説明のページの崩れ・読みやすさ', () => {
  for (const { id, title, href } of SITE_PAGES) {
    test(`Given ${title} / When 320・390・768・1280・1920 の幅で開く / Then 横にはみ出さず、押せる操作は 44px 以上で、字は AA で、Tab でフォーカスが見え、h1 は 1 つ`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.goto(href);
      await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();

      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        await expectNoHorizontalOverflow(page);
      }
      // 題字・トップへ戻る・フッターの 4 つ、で 6 つ以上
      await expectScreenAcrossWidths(page, id, 6);
      await page.setViewportSize({ width: 1280, height: 900 });
      const scan = await scanContrast(page, 10);
      expectReadable(scan, 10, []);
      await expectFocusVisibleOnTab(page);
    });
  }

  test('Given 4 つのページ / When 開いて書体の取得を見る / Then *-ext.woff2 を取りに行かない（字が書体の常用の層に収まっている）', async ({ page }) => {
    const fonts: string[] = [];
    page.on('request', (request) => {
      if (/-ext[^/]*\.woff2/.test(request.url())) fonts.push(request.url());
    });

    for (const { href, title } of SITE_PAGES) {
      await page.goto(href);
      await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await page.waitForLoadState('networkidle');
    }

    expect(fonts, 'ext 層の書体の取得').toEqual([]);
  });
});

/**
 * @requirements #738 S7
 */
test.describe('agenda の進行の画面と映す表示のフッター', () => {
  test('Given agenda の進行中（390×844）/ When 帯を見る / Then 64rem 未満ではフッターは出ず、64rem 以上では出る。映す表示に入ると、フッターは見えず Tab でも届かない', async ({ page }) => {
    test.setTimeout(120_000);
    await openAgendaTool(page, NAME_A);
    await loadSampleAndStart(page);
    await page.setViewportSize({ width: 390, height: 844 });

    // 固定の帯がある間（64rem 未満）はフッターを出さない。帯のボタンと当たりが重なるため（320px の E2E で「+3 分」と重なった）
    await expect(page.locator('.run-controls')).toBeVisible();
    await expect(page.getByRole('contentinfo')).toBeHidden();
    // 帯が流れの中に入る 64rem 以上では、フッターを出す
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(footerLinks(page)).toHaveCount(4);
    await expect(page.getByRole('contentinfo')).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });

    await page.getByRole('button', { name: '映す表示', exact: true }).click();
    await expect(page.getByRole('button', { name: '手元の表示に戻る', exact: true })).toBeAttached();
    await expect(page.getByRole('contentinfo')).toBeHidden();
    await expectTabNeverReachesFooter(page, 10, 'agenda の映す表示');
  });
});

/**
 * @requirements #738 S7
 */
test.describe('timer の休憩・うちわけの映す画面ではフッターに届かない', () => {
  test('Given timer の休憩中 / When Tab で一周する / Then フッターのリンクに届かない', async ({ page, openPeer }) => {
    test.setTimeout(120_000);
    const code = await createRoom(page, NAME_A);
    const guest = await openPeer('site-timer-guest');
    await joinAsDriver(guest.page, code, NAME_B);
    await expect(lobbyRotationRow(page, NAME_B, 2)).toHaveCount(1);
    await page.getByText('詳細設定').click();
    await page.getByRole('group', { name: '休憩の条件' }).getByRole('button', { name: '経過時間' }).click();
    await page.getByRole('button', { name: 'セッションを開始' }).click();
    await expect(page.getByRole('timer')).toBeVisible();

    await page.getByRole('button', { name: /休憩する/ }).click();

    await expect(page.getByRole('dialog', { name: '休憩中' })).toBeVisible();
    await expect(page.getByRole('contentinfo')).toBeHidden();
    await expectTabNeverReachesFooter(page, 10, 'timer の休憩');
  });

  test('Given うちわけの映す画面 / When Tab で一周する / Then フッターのリンクに届かない', async ({ page, context }) => {
    test.setTimeout(120_000);
    await openTrackTool(page, NAME_A);
    await startWork(page, '設計');
    const [display] = await Promise.all([context.waitForEvent('page'), page.getByRole('link', { name: '映す画面を開く' }).click()]);
    await expect(display.locator('.track-display-name')).toHaveText('設計');

    await expect(display.getByRole('contentinfo')).toBeHidden();
    await expectTabNeverReachesFooter(display, 10, 'うちわけの映す画面');
    await display.close();
  });
});

/**
 * @requirements #767
 */
test.describe('説明のページの作り直し（#767）', () => {
  test('Given 4 つのページ × 5 つの幅 / When 100% で開いてから文字を 110%・150%・200% にする / Then 拡張の層の書体を 1 度も取りに行かない（箇条書きの印は字でなく図形）', async ({ page }) => {
    test.setTimeout(240_000);
    const fonts: string[] = [];
    page.on('request', (request) => {
      if (EXT_FONT.test(request.url())) fonts.push(request.url());
    });

    for (const { href, title } of SITE_PAGES) {
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(href);
        await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        await page.waitForLoadState('networkidle');
        for (const scale of [110, 150, 200]) {
          await page.evaluate((v) => {
            document.documentElement.style.fontSize = `${v}%`;
          }, scale);
          await page.evaluate(() => document.fonts.ready);
          await page.waitForLoadState('networkidle');
          await page.waitForTimeout(150);
        }
        await page.evaluate(() => {
          document.documentElement.style.fontSize = '';
        });
      }
    }

    expect(fonts, '拡大した間の ext 層の取得').toEqual([]);
  });

  test('Given 対照 / When 印を既定の disc に戻して 150% にする / Then 拡張の層を取りに行く（この検査が欠陥を見つけられる）', async ({ page }) => {
    const fonts: string[] = [];
    page.on('request', (request) => {
      if (EXT_FONT.test(request.url())) fonts.push(request.url());
    });
    await page.goto('/privacy/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForLoadState('networkidle');
    expect(fonts, '開いただけでは取りに行かない').toEqual([]);

    await page.addStyleTag({ content: '.site-list { list-style: disc !important; } .site-list > li::before { display: none; } .site-list > li { padding-inline-start: 1.25em; }' });
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '150%';
    });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(300);

    expect(fonts.length, 'disc の印は拡張の層を呼ぶ').toBeGreaterThan(0);
  });

  test('Given 4 つのページ / When 1280 と 1920 で開く / Then main は 1100px 以上の幅を使う（細い 1 段に戻らない）', async ({ page }) => {
    for (const width of [1280, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      for (const { href } of SITE_PAGES) {
        await page.goto(href);
        const box = await page.locator('main').boundingBox();
        expect(box!.width, `${href} の main の幅（${String(width)}）`).toBeGreaterThanOrEqual(1100);
      }
    }
  });

  test('Given 使い方 / When 道具ごとの節を数える / Then 道具の数（札 9＋ダイス）だけ絵図があり、札のリンクは同じ道具の節へ移る', async ({ page }) => {
    await page.goto('/guide/');
    await expect(page.locator('.site-guide-item')).toHaveCount(TOOL_PATHS.length);
    await expect(page.locator('.site-guide-item svg.site-il')).toHaveCount(TOOL_PATHS.length);

    await page.goto('/about/');
    await page.locator('a.site-tool-card', { hasText: 'Planning Poker' }).click();
    await expect.poll(() => new URL(page.url()).pathname + new URL(page.url()).hash).toBe('/guide/#t-poker');
    await expect(page.locator('#t-poker')).toBeInViewport();
  });

  test('Given お問い合わせ / When 宛て先を見てコピーを押す / Then mailto のリンクと選べる字があり、知らせ（status）に結果が出る', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto('/contact/');

    await expect(page.getByRole('link', { name: 'メールを書く' })).toHaveAttribute('href', 'mailto:contact@niku9.click');
    await expect(page.locator('.site-address-text')).toHaveText('contact@niku9.click');
    await page.getByRole('button', { name: 'アドレスをコピー' }).click();
    await expect(page.getByRole('status')).toHaveText('コピーしました。');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('contact@niku9.click');
    await expect(page.getByRole('button', { name: 'アドレスをコピー' })).toBeVisible();
  });

  for (const { href, title } of SITE_PAGES) {
    test(`Given ${title} / When li・td・figcaption・code の字を測る / Then コントラストの走査が測らない要素も AA（4.5:1）を満たす`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.goto(href);
      await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
      const handles = await page.locator('main li:visible, main td:visible, main figcaption:visible, main code:visible, main dd:visible').elementHandles();
      const failures: string[] = [];
      for (const el of handles) {
        const own = await el.evaluate((e) => Array.from(e.childNodes).filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent ?? '').join('').trim());
        if (own === '') continue;
        const sample = await el.evaluate(sampleInPage);
        const m = measureSample(sample);
        const ground = groundLayers(sample.backgrounds).map(describePaint).join(' ← ');
        if (m === null) failures.push(`測れない: 「${sample.text}」 ${ground}`);
        else if (m.ratio < m.required) failures.push(`「${sample.text}」 ${m.ratio.toFixed(2)}:1 ${ground}`);
      }
      expect(failures).toEqual([]);
    });
  }

  test('Given 使い方 / When 文字 200% の 320px で開く / Then 道具の節は絵と文が縦に積まれ、横にはみ出さない', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto('/guide/');
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    await expectNoHorizontalOverflow(page);
    const art = await page.locator('.site-guide-item svg.site-il').first().boundingBox();
    const text = await page.locator('.site-guide-item p').first().boundingBox();
    expect(text!.y, '文は絵の下').toBeGreaterThanOrEqual(art!.y + art!.height - 1);
  });
});
