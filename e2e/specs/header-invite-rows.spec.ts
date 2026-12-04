/**
 * ルーム画面の共通の見出し: 段数・招待の URL・コピーの結果の表示（#554・親 #479）。`header-and-dock.spec.ts` から割った（#723）。
 *
 * **タグを付けない（`local` 専用）。** 本番のルーム枠を消費して確かめる種類のものではない。
 *
 * 段数の物差しは `support/header-rows.ts`、main の実測は `support/main-header-rows.ts`、測る補助は `support/header-dock.ts`。
 */
import { expect, test } from '../fixtures/test';
import { openAgendaTool } from '../support/agenda';
import { openCheckinTool } from '../support/checkin';
import { expectHeaderNotWorse, openInviteRow } from '../support/header-dock';
import { HEADER_URLS } from '../support/header-rows';
import { MAIN_HEADER_ROWS, MAIN_HEADER_ROWS_FINE, MAIN_HEADER_ROWS_LARGE_FONT } from '../support/main-header-rows';
import { createRoom as createPokerRoom } from '../support/poker';
import { openRouletteTool } from '../support/roulette';
import { createRoom as createTimerRoom } from '../support/timer';
import { openTopicTool } from '../support/topic';

test.describe('長い招待の URL', () => {
  test('Given 70 字以上の URL（日本語のルーム名） / When 320・639・640・768・1280 で見る / Then URL の箱が欄の内に収まり、ページが横に溢れない', async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 768, height: 900 });
    await createPokerRoom(page, 'long-url');
    for (const width of [320, 639, 640, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      const toggle = page.getByRole('button', { name: '仲間を招く' });
      if (await toggle.isVisible()) {
        if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
      }
      const m = await page.evaluate(() => {
        const url = document.querySelector('.ui-room-header-invite .ui-invite-url') as HTMLElement;
        url.textContent = `http://127.0.0.1:38557/?room=${'ながいなまえのへや'.repeat(8)}`;
        const share = document.querySelector('.ui-room-header-share')!.getBoundingClientRect();
        const r = url.getBoundingClientRect();
        const cs = getComputedStyle(url);
        return { right: r.right, shareRight: share.right, len: url.textContent!.length, scrollW: document.documentElement.scrollWidth, innerW: innerWidth, urlScrollW: url.scrollWidth, urlClientW: url.clientWidth, ellipsis: cs.textOverflow === 'ellipsis' || cs.whiteSpace === 'nowrap' };
      });
      expect(m.len, '長い URL（70 字以上）になっていない').toBeGreaterThanOrEqual(70);
      expect(m.right, `長い URL（${width}）の箱が欄（右端 ${m.shareRight}）の外へ出る`).toBeLessThanOrEqual(m.shareRight + 0.5);
      expect(m.scrollW, `長い URL（${width}）でページが横に溢れる`).toBeLessThanOrEqual(m.innerW);
      // 全文が見える（省略しない・箱の中で横に切れない。クリップボードが使えない端末では目で読むしかない）
      expect(m.ellipsis, `長い URL（${width}）が省略される設定になっている`).toBe(false);
      expect(m.urlScrollW, `長い URL（${width}）が箱の中で切れている（scrollWidth ${m.urlScrollW} > clientWidth ${m.urlClientW}）`).toBeLessThanOrEqual(m.urlClientW + 1);
    }
  });
});

test.describe('見出しの段数は main 以下（固定の境目で段が増えず、URL が自分の行へ落ちて 1 段増えず、細い欄で何行にも折れない）', () => {
  test('Given 6 アプリのルーム・4 種の URL / When 320〜1440 で招待の行を開いて見出しを測る / Then どの幅でも段数が main 以下で URL の 1 行が 16 字以上。文字 200% でも段数が main 以下', async ({ page }) => {
    test.setTimeout(600_000);
    await page.setViewportSize({ width: 1280, height: 900 });
    const openers: Array<[string, () => Promise<unknown>]> = [
      ['poker', () => createPokerRoom(page, 'hdr-poker')],
      ['topic', () => openTopicTool(page, 'hdr-topic')],
      ['agenda', () => openAgendaTool(page, 'hdr-agenda')],
      ['checkin', () => openCheckinTool(page, 'hdr-checkin')],
      ['roulette', () => openRouletteTool(page, 'hdr-roulette')],
      ['timer', () => createTimerRoom(page, 'hdr-timer')],
    ];
    for (const [app, open] of openers) {
      await open();
      for (const [urlName, url] of Object.entries(HEADER_URLS)) {
        for (const [widthText, mainRows] of Object.entries(MAIN_HEADER_ROWS[app]![urlName]!)) {
          await page.setViewportSize({ width: Number(widthText), height: 900 });
          await openInviteRow(page);
          await expectHeaderNotWorse(page, `${app}・${urlName}（${widthText}）`, url, mainRows);
        }
      }
      // 文字 200%（題 / 戻る / 仲間を招く が 3 段になって main より高くならない。URL の字数は main も満たさないので段数だけ）
      await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
      for (const [urlName, byWidth] of Object.entries(MAIN_HEADER_ROWS_LARGE_FONT[app]!)) {
        for (const [widthText, mainRows] of Object.entries(byWidth)) {
          await page.setViewportSize({ width: Number(widthText), height: 900 });
          await openInviteRow(page);
          await expectHeaderNotWorse(page, `${app}・${urlName}・文字 200%（${widthText}）`, HEADER_URLS[urlName]!, mainRows, false);
        }
      }
      await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
    }
  });
});

test.describe('見出しの段数は main 以下（640〜900px を 4px 刻みで。URL の基準を ±0.25rem 動かしても）', () => {
  test('Given poker のルーム・4 種の URL / When 640〜900px を 4px 刻みで測る / Then どの幅でも段数が main 以下で URL の 1 行が 16 字以上。基準を ±0.25rem 動かしても同じ（崖から離れている）', async ({ page }) => {
    test.setTimeout(300_000);
    await page.setViewportSize({ width: 768, height: 900 });
    await createPokerRoom(page, 'hdr-fine');
    await openInviteRow(page);
    const basisPx = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.ui-room-header-invite .ui-invite-url')!).flexBasis));
    expect(basisPx, 'URL の基準の幅（flex-basis）が px で読めない').toBeGreaterThan(0);
    for (const [urlName, url] of Object.entries(HEADER_URLS)) {
      let n = 0;
      for (const [widthText, mainRows] of Object.entries(MAIN_HEADER_ROWS_FINE[urlName]!)) {
        await page.setViewportSize({ width: Number(widthText), height: 900 });
        await openInviteRow(page);
        const label = `poker・${urlName}（${widthText}）`;
        await expectHeaderNotWorse(page, label, url, mainRows);
        // 基準を ±0.25rem（4px）動かしても段数と字数が変わらない: 8px 刻みの点で見る
        if (n % 2 === 0) {
          await expectHeaderNotWorse(page, `${label}・基準 -0.25rem`, url, mainRows, true, basisPx - 4);
          await expectHeaderNotWorse(page, `${label}・基準 +0.25rem`, url, mainRows, true, basisPx + 4);
        }
        n += 1;
      }
    }
  });
});

test.describe('コピーの結果の表示で見出しの高さが変わらない', () => {
  test('Given 招待を開いた poker のルーム / When コピーが失敗する・成功する / Then ボタンの字は変わらず、見出しの高さは 768・800・904px で変わらない', async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 768, height: 900 });
    await createPokerRoom(page, 'copy-note');
    for (const width of [768, 800, 904]) {
      await page.setViewportSize({ width, height: 900 });
      const toggle = page.getByRole('button', { name: '仲間を招く' });
      if ((await toggle.isVisible()) && (await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
      const header = page.locator('.ui-room-header').first();
      const before = await header.evaluate((e) => e.getBoundingClientRect().height);
      // 押す・知らせが出る・ボタンの字と見出しの高さを読む、までを 1 回の evaluate で行う。
      // 知らせは 2 秒で消えるので、Playwright の待ちを挟むと消えた後（元の字・元の高さ）を読んで偽の緑になる（m1337・m1353 が赤にならなかった）。
      const press = (): Promise<{ note: string; label: string; height: number; covers: boolean }> =>
        page.evaluate(async () => {
          const button = [...document.querySelectorAll<HTMLButtonElement>('.ui-room-header-invite-actions button')].find((b) => (b.textContent ?? '').includes('コピー') && !(b.textContent ?? '').includes('QR'))!;
          button.click();
          const start = performance.now();
          let note = '';
          while (note === '' && performance.now() - start < 1500) {
            await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
            note = document.querySelector('.ui-room-header-copy-note')?.textContent ?? '';
          }
          // 知らせは下の操作（poker の「見学する」・topic のタブ）を 2 秒覆う。点を受けると押せなくなるので、知らせの中心の点を受けるのが知らせ自身でないことを見る。
          const el = document.querySelector('.ui-room-header-copy-note');
          const rect = el?.getBoundingClientRect();
          const hit = rect ? document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2) : null;
          return { note, label: button.textContent ?? '', height: document.querySelector('.ui-room-header')!.getBoundingClientRect().height, covers: el !== null && hit !== null && el.contains(hit) };
        });
      // 失敗: クリップボードが拒み、従来のコピーも失敗する
      await page.evaluate(() => {
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('denied')) } });
        document.execCommand = () => false;
      });
      const failed = await press();
      expect(failed.note, `${width}: 失敗の知らせが出ない`).toContain('コピーできません');
      expect(failed.label, `${width}: コピー失敗でボタンの字が変わった`).toBe('招待リンクをコピー');
      expect(failed.covers, `${width}: 知らせが下の操作の点を受けて押せなくする`).toBe(false);
      expect(failed.height, `コピー失敗の表示で見出しの高さが変わる（${width}）`).toBeCloseTo(before, 0);
      await expect(page.locator('.ui-room-header-copy-note')).toHaveCount(0, { timeout: 5000 });
      // 成功
      await page.evaluate(() => {
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.resolve() } });
      });
      const done = await press();
      expect(done.note, `${width}: 成功の知らせが出ない`).toContain('コピーしました');
      expect(done.label, `${width}: コピー成功でボタンの字が変わった`).toBe('招待リンクをコピー');
      expect(done.covers, `${width}: 知らせが下の操作の点を受けて押せなくする`).toBe(false);
      expect(done.height, `コピー成功の表示で見出しの高さが変わる（${width}）`).toBeCloseTo(before, 0);
      await expect(page.locator('.ui-room-header-copy-note')).toHaveCount(0, { timeout: 5000 });
    }
  });
});

test.describe('招待の URL の枠は中身の幅まで', () => {
  test('Given 短い URL・広い画面 / When URL の枠の幅を測る / Then 行の余りいっぱいの空の枠にならず、中身の幅（max-content）以下', async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1280, height: 900 });
    await createPokerRoom(page, 'url-box');
    for (const width of [1024, 1280, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      const m = await page.locator('.ui-room-header-invite .ui-invite-url').first().evaluate((el) => {
        const box = el.getBoundingClientRect().width;
        const style = (el as HTMLElement).style;
        style.maxInlineSize = 'none';
        style.flex = '0 0 max-content';
        const natural = el.getBoundingClientRect().width;
        style.maxInlineSize = '';
        style.flex = '';
        return { box, natural };
      });
      expect(m.box, `URL の枠（${width}）が中身の幅（${m.natural}px）より広い（${m.box}px）`).toBeLessThanOrEqual(m.natural + 1);
    }
  });
});
