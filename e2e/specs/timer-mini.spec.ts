/**
 * timer のミニ表示（Document Picture-in-Picture・#736）の作り直しとスキップ（#768）。タグ無し（`local` 専用）。
 * WebKit には Document Picture-in-Picture が無いので、Chromium だけで流す。
 *
 * - **窓の中の操作が、別の参加者に届く。** 窓の［一時停止］・［再開］・［スキップ］を押し、もう片方の画面が変わる
 *   （押せるのは一時停止・再開とスキップの 2 つだけ）
 * - **窓の大きさに追従して、数字が大きい。** 窓 320×200・480×320・640×180 で、数字の箱の高さが窓の 28% 以上・押せる大きさが 44px 以上・
 *   横にはみ出さない。窓を大きくすると数字も育つ（いまは `--font-size-xl` 固定で 22〜25px のままだった）
 * - **文字 200%** で縦にスクロールして全操作に届く（数字を縮めて隠さない）
 * - **各状態（進行中・一時停止・残りわずか・時間切れ・交代待ち）で字が 4.5:1 以上**、数字の位置が動かない、フォーカスの輪が見える、
 *   動きを減らす設定で点滅が止まる
 *
 * 窓の大きさを変えて測るため、窓の中身を同じ大きさの別ページへ写して測る（ヘッドレスの Chromium は窓を 1280×720 で開く。
 * `support/timer-glance.ts`）。操作の確かめだけは、本物の窓の中の要素を押す。
 */
import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { expectFocusVisibleOnTab, expectReadable, scanContrast, expectTouchTargets } from '../support/a11y';
import { expectNoHorizontalOverflow } from '../support/layout';
import { collectBlocks, findBlockProblems } from '../support/block-gaps';
import { currentDriverRow } from '../support/timer';
import {
  GUEST,
  advanceClocks,
  clickInMini,
  expectSameRect,
  miniHtml,
  openMiniWindow,
  rectOf,
  startGlanceSession,
  withMiniCopy,
} from '../support/timer-glance';

const SIZES = [
  { name: '小 320×200', width: 320, height: 200 },
  { name: '中 480×320', width: 480, height: 320 },
  { name: '横長 640×180', width: 640, height: 180 },
] as const;

/** 窓の中のボタンの字（上から順）。 */
async function miniButtons(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const w = (window as unknown as { __pip?: Window }).__pip;
    return [...(w?.document.querySelectorAll('button') ?? [])].map((b) => (b.textContent ?? '').trim());
  });
}

async function requireHtml(page: Page): Promise<string> {
  const html = await miniHtml(page);
  expect(html, 'ミニ表示の窓が開いていない').not.toBeNull();
  return html!;
}

test.describe('ミニ表示の窓の操作は、別の参加者に届く', () => {
  test('Given 2 人でセッション中にミニ表示を開いた / When 窓の［一時停止］・［再開］・［スキップ］を押す / Then 押せるのは一時停止とスキップの 2 つで、もう片方の画面が止まり・動き・運転者が替わる', async ({ page, openPeer }) => {
    test.setTimeout(120_000);
    // Given
    const { guest } = await startGlanceSession(page, openPeer);
    await openMiniWindow(page);

    // 窓で押せるのは 2 つだけ（休憩・時間リセット・延長は無い）
    expect(await miniButtons(page)).toEqual(['一時停止', 'スキップ']);

    // When その1: 窓の［一時停止］ → Then: もう片方の画面が一時停止になり、窓は［再開］になる
    await clickInMini(page, '一時停止');
    await expect(guest.getByRole('button', { name: '再開', exact: true })).toBeVisible();
    await expect.poll(() => miniButtons(page)).toEqual(['再開', 'スキップ']);

    // When その2: 窓の［再開］ → Then: もう片方の画面が動き出す
    await clickInMini(page, '再開');
    await expect(guest.getByRole('button', { name: '一時停止', exact: true })).toBeVisible();
    await expect.poll(() => miniButtons(page)).toEqual(['一時停止', 'スキップ']);

    // When その3: 窓の［スキップ］ → Then: 運転者が替わる（もう片方の画面で、現在のドライバーが自分になる）
    await expect(currentDriverRow(guest)).toHaveCount(1);
    await expect(currentDriverRow(guest)).not.toContainText(GUEST);
    await clickInMini(page, 'スキップ');
    await expect(currentDriverRow(guest)).toContainText(GUEST);
  });
});

/** 窓の写しを開いて、状態ごとの測りをする。 */
async function inspect(
  page: Page,
  context: BrowserContext,
  html: string,
  size: { readonly width: number; readonly height: number },
  body: (copy: Page) => Promise<void>,
): Promise<void> {
  await withMiniCopy(page, context, size, async (copy) => {
    await copy.emulateMedia({ reducedMotion: 'reduce' });
    await body(copy);
  }, html);
}

test.describe('ミニ表示の窓は、窓の大きさに追従して数字が大きく、各状態で読める', () => {
  test('Given 「自由」のセッションの窓 / When 進行中・一時停止・残りわずか・時間切れの窓を 3 つの大きさで測る / Then 数字が窓に追従して大きく、押せる大きさ・はみ出し・コントラスト・位置の安定を満たす', async ({ page, context, openPeer }) => {
    test.setTimeout(180_000);
    // Given: 窓を開き、状態ごとに窓の中身を控える
    const { guest } = await startGlanceSession(page, openPeer);
    await openMiniWindow(page);
    const html = new Map<string, string>();
    html.set('進行中', await requireHtml(page));

    await guest.getByRole('button', { name: '一時停止', exact: true }).click();
    await expect.poll(() => miniButtons(page)).toEqual(['再開', 'スキップ']);
    html.set('一時停止', await requireHtml(page));
    await guest.getByRole('button', { name: '再開', exact: true }).click();
    await expect.poll(() => miniButtons(page)).toEqual(['一時停止', 'スキップ']);

    await advanceClocks([page], 172_000);
    await expect.poll(async () => (await requireHtml(page)).includes('残りわずか')).toBe(true);
    html.set('残りわずか', await requireHtml(page));
    await advanceClocks([page], 182_000);
    await expect.poll(async () => (await requireHtml(page)).includes('時間切れ')).toBe(true);
    html.set('時間切れ', await requireHtml(page));
    expect(html.get('時間切れ'), '時間切れでは「残りわずか」を出さない').not.toContain('残りわずか');

    // When / Then: 窓の大きさごと・状態ごとに測る
    const fontSizes = new Map<string, number>();
    for (const size of SIZES) {
      const references = new Map<string, Awaited<ReturnType<typeof rectOf>>>();
      for (const [state, source] of html) {
        await inspect(page, context, source, size, async (copy) => {
          const label = `${size.name}・${state}`;
          await expectNoHorizontalOverflow(copy);
          const remaining = await rectOf(copy, '.timer-mini-remaining');
          expect(remaining.height, `${label}: 数字の箱が窓の高さの 28% 未満`).toBeGreaterThanOrEqual(size.height * 0.28);
          if (state === '進行中') {
            fontSizes.set(size.name, await copy.evaluate(() => Number.parseFloat(getComputedStyle(document.querySelector('.timer-mini-remaining')!).fontSize)));
          }
          // 数字の位置は状態が変わっても動かない（5 字どうし・等幅）
          const reference = references.get('remaining');
          if (reference === undefined) references.set('remaining', remaining);
          else expectSameRect(remaining, reference, `${label}: 数字の箱`);
          await expectTouchTargets(copy, label, 2);
          // 隣り合うブロックが重ならず、縦の間が空いている（`block-gaps.spec.ts` と同じ測り方。窓は 320×200 など低いので、写しの大きさのまま測る）
          const nodes = await collectBlocks(copy, 'body');
          expect(nodes.length, `${label}: 測った要素が少ない`).toBeGreaterThanOrEqual(6);
          expect(findBlockProblems(nodes).map((p) => p.message), `${label}: 隣り合うブロックの重ねか間の不足`).toEqual([]);
          const scan = await scanContrast(copy, 3);
          expectReadable(scan, 3, []);
        });
      }
    }
    // 窓を大きくすると数字も育つ（いまの固定の 22〜25px の倍以上）
    expect(fontSizes.get('小 320×200')!, '小の窓の数字').toBeGreaterThanOrEqual(50);
    expect(fontSizes.get('中 480×320')!, '中の窓の数字は小より大きい').toBeGreaterThan(fontSizes.get('小 320×200')! * 1.5);

    // フォーカスの輪（2 つのボタン）。動きを減らす設定の確認も同じ写しで
    await inspect(page, context, html.get('進行中')!, SIZES[0], async (copy) => {
      await expectFocusVisibleOnTab(copy, 2);
    });
    await withMiniCopy(page, context, SIZES[0], async (copy) => {
      const name = (): Promise<string> => copy.locator('.timer-mini-remaining').evaluate((el) => getComputedStyle(el).animationName);
      await copy.emulateMedia({ reducedMotion: 'no-preference' });
      expect(await name(), '通常は点滅する').toBe('pulse');
      await copy.emulateMedia({ reducedMotion: 'reduce' });
      expect(await name(), '動きを減らす設定では点滅しない').toBe('none');
    }, html.get('残りわずか')!);
  });

  test('Given 「交代を待つ」で時間切れから過ぎた窓 / When 窓を測る / Then 00:00 は出ず過ぎた時間が主役で、スキップが押せ、字が 4.5:1 以上で、窓の大きさに収まる', async ({ page, context, openPeer }) => {
    test.setTimeout(180_000);
    await startGlanceSession(page, openPeer, '交代を待つ');
    await openMiniWindow(page);
    await advanceClocks([page], 180_000 + 84_000);
    await expect.poll(async () => (await requireHtml(page)).includes('交代待ち')).toBe(true);
    const source = await requireHtml(page);
    expect(source).not.toContain('00:00');
    // 窓で押せるのは 2 つ。スキップは押せる（窓だけで交代が進む）
    expect(await miniButtons(page)).toEqual(['一時停止', 'スキップ']);

    for (const size of SIZES) {
      await inspect(page, context, source, size, async (copy) => {
        const label = `${size.name}・交代待ち`;
        await expectNoHorizontalOverflow(copy);
        await expect(copy.getByRole('timer')).toHaveText(/\+1:2\d/);
        const remaining = await rectOf(copy, '.timer-mini-remaining');
        expect(remaining.height, `${label}: 過ぎた時間の箱が窓の高さの 28% 未満`).toBeGreaterThanOrEqual(size.height * 0.28);
        const skip = copy.getByRole('button', { name: 'スキップ' });
        await expect(skip).toBeEnabled();
        await expectTouchTargets(copy, label, 2);
        expectReadable(await scanContrast(copy, 3), 3, []);
      });
    }
  });

  test('Given 窓の写し / When 文字を 200% にする / Then 横にはみ出さず、縦にスクロールして全操作に届き、数字は縮めず窓に収まる', async ({ page, context, openPeer }) => {
    test.setTimeout(120_000);
    await startGlanceSession(page, openPeer, '交代を待つ');
    await openMiniWindow(page);
    // 長い数字（+10:24 の 6 字）でも窓の幅に収まるよう、10 分過ぎた状態で測る
    await advanceClocks([page], 180_000 + 10 * 60_000 + 24_000);
    await expect.poll(async () => /\+10:2\d/.test(await requireHtml(page))).toBe(true);
    const source = await requireHtml(page);

    for (const size of [SIZES[0], SIZES[2]]) {
      await withMiniCopy(page, context, size, async (copy) => {
        await copy.evaluate(() => {
          document.documentElement.style.fontSize = '200%';
        });
        const label = `${size.name}・文字 200%`;
        await expectNoHorizontalOverflow(copy);
        // 数字は窓の右へはみ出さない
        const root = await rectOf(copy, '.timer-mini-root');
        const remaining = await rectOf(copy, '.timer-mini-remaining');
        expect(remaining.x + remaining.width, `${label}: 数字が窓の右からはみ出す`).toBeLessThanOrEqual(root.x + root.width + 0.5);
        // 窓の中をスクロールして、2 つのボタンへ届く（窓の外へ失われない）
        for (const name of ['一時停止', 'スキップ']) {
          const button = copy.getByRole('button', { name });
          await button.scrollIntoViewIfNeeded();
          const b = await button.boundingBox();
          expect(b, `${label}: ［${name}］が見つからない`).not.toBeNull();
          expect(b!.y, `${label}: ［${name}］が窓の上に切れる`).toBeGreaterThanOrEqual(-0.5);
          expect(b!.y + b!.height, `${label}: ［${name}］が窓の下に切れて届かない`).toBeLessThanOrEqual(size.height + 0.5);
          expect(b!.width, `${label}: ［${name}］が 44px 未満`).toBeGreaterThanOrEqual(44);
          expect(b!.height, `${label}: ［${name}］が 44px 未満`).toBeGreaterThanOrEqual(44);
          // 字は折らない
          const wrapped = await button.evaluate((el) => el.scrollWidth > el.clientWidth + 1);
          expect(wrapped, `${label}: ［${name}］の字が切れる`).toBe(false);
        }
      }, source);
    }
  });
});
