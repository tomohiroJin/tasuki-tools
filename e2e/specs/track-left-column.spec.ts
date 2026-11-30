/**
 * うちわけの左の列が、計測の状態・作業名の長さ・知らせの出入りで動かないこと（#706）。
 *
 * 「切り替える」の欄の主のボタン（開始を兼ねる）の位置を、状態を変えるたびに測り、最初から 1px 以内で同じであることを見る。
 * 位置は**ページ基準**（`getBoundingClientRect().top + window.scrollY`）で測る（ビューポート基準だと、スクロールで偽の結果が出る）。
 * 広い幅（2 段）と狭い幅（1 列に落ちる）の両方で測る。取り消しの時間切れ（10 秒）は実時間で待つ。
 *
 * タグは付けない（local 専用。ルームを作り、取り消しの時間切れを実時間で待つので、本番の枠と時間を使わない。`e2e/tests/spec-tags.test.ts`）。
 *
 * 知らせ（長く続いた・離れていた）は 90 分・10 分の実時間が要るので出せない。出せる「再開の問いかけ」（全員が離れて止めた後）を、
 * 同期サーバーの `track` フレームの `resumeOffer` だけを `routeWebSocket` で立てて出す（製品コードにテスト用の経路は作らない。
 * 立てた回数を数えて、立てられていないことを立てられていないと言えるようにする）。3 つの知らせは同じ `.track-notices` の帯に載る。
 */
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { nowPanel, openTrackTool, startWork, switchPanel } from '../support/track';

/** 「切り替える」の欄の主のボタン（止まっているときは「開始」）の上端（ページ基準の px）。 */
async function mainButtonTop(page: Page): Promise<number> {
  return switchPanel(page)
    .getByRole('button', { name: /^(開始|切り替える)$/ })
    .evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
}

/** 経過が 2 秒を超えるまで待つ（1 秒に満たない区切りは残らない）。 */
async function waitElapsed(page: Page): Promise<void> {
  await expect.poll(async () => (await nowPanel(page).locator('.track-digits').textContent()) ?? '').toMatch(/0:00:0[2-9]/);
}

const undoButton = (page: Page) => nowPanel(page).getByRole('button', { name: '取り消す', exact: true });

/** 測った位置が、最初（base）から 1px 以内であること。 */
function expectStable(measured: [string, number][], base: number): void {
  for (const [state, top] of measured) {
    expect(Math.abs(top - base), `${state} の主のボタンの上端（${top}）が、最初（${base}）から ${Math.abs(top - base)}px 動いた`).toBeLessThanOrEqual(1);
  }
}

const WIDTHS = [
  { name: '広い幅', width: 1280, height: 900 },
  { name: '狭い幅（1 列）', width: 390, height: 844 },
] as const;

/** 作業名の上限（`MAX_LABEL`）いっぱいの長い名前（空白なしで、2 行で打ち切られる長さ） */
const LONG_NAME = '長い作業名'.repeat(16);

/**
 * @requirements #706
 */
test.describe('うちわけの左の列は状態の出入りで動かない', () => {
  for (const { name, width, height } of WIDTHS) {
    test(`Given ${name} / When 開始・休憩・止める・取り消しの出入りをする / Then 「切り替える」の主のボタンの位置が 1px 以内で変わらない`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await openTrackTool(page, `e2e-track-stable-${width}`);
      // 取り消しが出ていないときは、場所取りの行（`.track-ghost-undo`）が場所を取る
      const undoPlaceholder = nowPanel(page).locator('.track-ghost-undo');

      // 記録が空・止まっている
      await expect(nowPanel(page)).toContainText('計測していません');
      const base = await mainButtonTop(page);
      const measured: [string, number][] = [['記録が空', base]];

      // 計測中
      await startWork(page, '設計');
      await expect(nowPanel(page).locator('.track-now-name')).toHaveText('設計');
      measured.push(['計測中（取り消しが出る）', await mainButtonTop(page)]);
      await expect(undoButton(page)).toBeVisible();
      await waitElapsed(page);
      // 取り消しが消えるまで待つ（時間切れ）
      await expect(undoButton(page)).toHaveCount(0, { timeout: 20_000 });
      await expect(undoPlaceholder).toHaveCount(1);
      measured.push(['計測中（取り消しが消えた）', await mainButtonTop(page)]);

      // 作業から作業への切り替え
      await startWork(page, '実装');
      await expect(nowPanel(page).locator('.track-now-name')).toHaveText('実装');
      measured.push(['作業から作業へ切り替えた', await mainButtonTop(page)]);
      await waitElapsed(page);

      // 休憩中
      await nowPanel(page).getByRole('button', { name: '休憩にする', exact: true }).click();
      await expect(nowPanel(page).locator('.track-now-name')).toHaveText('休憩');
      measured.push(['休憩中', await mainButtonTop(page)]);
      await waitElapsed(page);

      // 止める → 止まっていて、取り消しが出る
      await nowPanel(page).getByRole('button', { name: '止める', exact: true }).click();
      await expect(nowPanel(page)).toContainText('計測していません');
      await expect(undoButton(page)).toBeVisible();
      measured.push(['止まっている（取り消しが出る）', await mainButtonTop(page)]);

      // 取り消しが消える
      await expect(undoButton(page)).toHaveCount(0, { timeout: 20_000 });
      measured.push(['止まっている（取り消しが消えた）', await mainButtonTop(page)]);

      expectStable(measured, base);
    });

    test(`Given ${name} / When 長い作業名（80 字）で開始・切り替え・止める / Then 名前が 2 行で打ち切られ、主のボタンの位置が 1px 以内で変わらない`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await openTrackTool(page, `e2e-track-long-${width}`);
      await expect(nowPanel(page)).toContainText('計測していません');
      const base = await mainButtonTop(page);
      const measured: [string, number][] = [['記録が空', base]];

      // 長い名前で開始する。全文は DOM と title に残り、見えるのは 2 行まで
      await startWork(page, LONG_NAME);
      const nowName = nowPanel(page).locator('.track-now-name');
      await expect(nowName).toHaveText(LONG_NAME);
      await expect(nowName).toHaveAttribute('title', LONG_NAME);
      const lines = await nowName.evaluate((el) => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)));
      expect(lines, '見える名前は 2 行まで').toBeLessThanOrEqual(2);
      measured.push(['長い名前で計測中', await mainButtonTop(page)]);
      await waitElapsed(page);

      // 短い名前へ切り替える → 長い名前へ戻す
      await startWork(page, '設計');
      await expect(nowName).toHaveText('設計');
      measured.push(['短い名前へ切り替えた', await mainButtonTop(page)]);
      await waitElapsed(page);
      await startWork(page, LONG_NAME);
      await expect(nowName).toHaveText(LONG_NAME);
      measured.push(['長い名前へ切り替えた', await mainButtonTop(page)]);
      await waitElapsed(page);

      // 止める
      await nowPanel(page).getByRole('button', { name: '止める', exact: true }).click();
      await expect(nowPanel(page)).toContainText('計測していません');
      measured.push(['止まっている', await mainButtonTop(page)]);

      expectStable(measured, base);
    });

    test(`Given ${name} / When 知らせが出て消える / Then 主のボタンの位置が 1px 以内で変わらず、いちばん下の操作が知らせに覆われず押せる`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      // 同期サーバーの track フレームの `resumeOffer` だけを、指示の間だけ立てる（立てた回数を数える）
      let offer = false;
      let rewritten = 0;
      await page.routeWebSocket(/\/ws\?.*\btool=track\b/, (ws) => {
        const server = ws.connectToServer();
        ws.onMessage((message) => server.send(message));
        server.onMessage((message) => {
          const payload = typeof message === 'string' ? message : message.toString();
          if (!offer) return ws.send(message);
          try {
            const frame = JSON.parse(payload) as { type?: unknown; state?: Record<string, unknown> };
            if (frame.type === 'track' && typeof frame.state === 'object' && frame.state !== null) {
              rewritten += 1;
              return ws.send(JSON.stringify({ ...frame, state: { ...frame.state, resumeOffer: true } }));
            }
          } catch {
            // JSON でないフレームはそのまま渡す
          }
          return ws.send(message);
        });
      });
      await openTrackTool(page, `e2e-track-notice-${width}`);

      // Given: 1 区切りを作って止める（再開の問いかけは、閉じた区切りがあるときに出る）
      await startWork(page, '調べもの');
      await expect(nowPanel(page).locator('.track-now-name')).toHaveText('調べもの');
      await waitElapsed(page);
      await nowPanel(page).getByRole('button', { name: '止める', exact: true }).click();
      await expect(nowPanel(page)).toContainText('計測していません');
      await expect(undoButton(page)).toHaveCount(0, { timeout: 20_000 });
      const base = await mainButtonTop(page);
      const measured: [string, number][] = [['知らせの前', base]];
      const notice = page.locator('.track-notices [data-notice="resume-offer"]');
      await expect(notice).toHaveCount(0);

      // When: 画面を非表示 → 表示にして写しを取り直させ、そのフレームの `resumeOffer` を立てる
      offer = true;
      await page.evaluate(() => {
        for (const next of ['hidden', 'visible']) {
          Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => next });
          document.dispatchEvent(new Event('visibilitychange'));
        }
      });
      await expect(notice).toBeVisible();
      expect(rewritten, '`resumeOffer` を立てたフレームが 1 つ以上ある').toBeGreaterThan(0);
      measured.push(['知らせが出ている', await mainButtonTop(page)]);
      // sticky が効いている: スクロール 0 のとき、帯の下端が画面の下端にある（ページが画面より高い狭い幅だけ測る。広い幅は収まる）
      if (width < 640) {
        await page.evaluate(() => window.scrollTo(0, 0));
        const gap = await page.evaluate(() => window.innerHeight - document.querySelector('.track-notices')!.getBoundingClientRect().bottom);
        expect(Math.abs(gap), `スクロール 0 で知らせの帯の下端が画面の下端から ${gap}px 離れている`).toBeLessThanOrEqual(1);
      }

      // Then: いちばん下の操作が、最下部までスクロールして、知らせに覆われず突ける
      const covered = await page.evaluate(() => {
        const candidates = [...document.querySelectorAll<HTMLElement>('button, a[href]')].filter((el) => {
          const rect = el.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0 && !el.closest('.track-notices') && !el.closest('[inert]') && getComputedStyle(el).visibility !== 'hidden';
        });
        const bottomOf = (el: HTMLElement): number => el.getBoundingClientRect().bottom + window.scrollY;
        const last = candidates.reduce((a, b) => (bottomOf(b) > bottomOf(a) ? b : a));
        window.scrollTo(0, document.documentElement.scrollHeight);
        const rect = last.getBoundingClientRect();
        const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
        return { label: (last.textContent ?? '').trim() || last.getAttribute('aria-label') || last.tagName, reached: hit !== null && last.contains(hit) };
      });
      expect(covered.reached, `いちばん下の操作（${covered.label}）が知らせに覆われず突ける`).toBe(true);
      await page.evaluate(() => window.scrollTo(0, 0));

      // 知らせを下ろす（`resumeOffer` を立てるのをやめてから「このまま」を押す＝本物の写しが届く）
      offer = false;
      await notice.getByRole('button', { name: 'このまま', exact: true }).click();
      await expect(notice).toHaveCount(0);
      measured.push(['知らせが消えた', await mainButtonTop(page)]);

      expectStable(measured, base);
    });
  }
});
