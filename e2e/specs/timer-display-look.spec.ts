/**
 * timer の映す画面（`?view=display`・#736）の見た目の作り直し（#768）。タグ無し（`local` 専用）。
 *
 * 実ブラウザでしか測れないものだけを置く（描画の細部は単体テスト `Display.test.tsx`・CSS の字面は `display-css.test.ts`）。
 *
 * - **状態が変わっても札の大きさ・数字の位置が動かない**（進行中・一時停止・残りわずか・時間切れ・交代待ち・2 分超過）。
 *   札 3 枚と残り時間の箱の `boundingBox`、桁ごとの箱の x が同じ（Fraunces は桁の幅が揃わず、固定幅の箱で揃えている）
 * - **主役が画面に合わせて大きい**（幅の半分以上）。幅 320・390・768・1280・1920 で横にはみ出さない
 * - **文字 200%** の 320×568・1280×720 で、中身が切れず、スクロールで全部読める
 * - **コントラスト 4.5:1 以上**（字と地。各状態）。一時停止の帯の字も測る
 * - **動きを減らす設定**で急ぎの点滅が止まり、通常は点滅する
 *
 * 時間の進め方は `timer-extension.spec.ts` の冒頭の注記と同じ（画面の時計だけを進める。`support/timer-glance.ts`）。
 */
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { expectReadable, resolveColors, scanContrast } from '../support/a11y';
import { expectNoHorizontalOverflow } from '../support/layout';
import { advanceClocks, expectSameRect, openDisplayPage, rectOf, startGlanceSession, type Rect } from '../support/timer-glance';

const VIEWPORTS = [
  { width: 1280, height: 720 },
  { width: 390, height: 844 },
] as const;

/** 札 3 枚と残り時間の箱と桁の箱の位置。状態が変わっても動かないものを集める。 */
interface Layout {
  readonly card: Rect;
  readonly people: Rect;
  readonly now: Rect;
  readonly next: Rect;
  readonly remaining: Rect;
  readonly glyphX: readonly number[];
}

/** 画面の大きさを変え、レイアウトが落ち着くまで（2 フレーム）待つ。 */
async function resize(page: Page, size: { readonly width: number; readonly height: number }): Promise<void> {
  await page.bringToFront(); // 裏のタブは描画の更新（メディアクエリの再評価）が止まる
  await page.setViewportSize(size);
  // 画面の大きさが実際に変わるまで待つ（裏のタブは描画のフレームが進まないことがあるので、フレームでは待たない）
  await expect.poll(() => page.evaluate(() => `${String(innerWidth)}x${String(innerHeight)}`), { message: '画面の大きさが変わらない' }).toBe(`${String(size.width)}x${String(size.height)}`);
  // 幅のメディアクエリが新しい幅で評価し直されるまで待つ
  await expect.poll(() => page.evaluate(() => matchMedia('(width < 40rem)').matches), { message: '幅のメディアクエリが評価し直されない' }).toBe(size.width < 640);
}

/** 札・箱・桁の位置を、1 回の評価でまとめて測る（途中で画面の大きさが変わって食い違わない）。 */
async function measureLayout(page: Page): Promise<Layout> {
  const result = await page.evaluate(() => {
    const rect = (sel: string) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    };
    return {
      card: rect('.timer-display-body'),
      people: rect('.timer-display-people'),
      now: rect('.timer-display-person:nth-child(1)'),
      next: rect('.timer-display-person:nth-child(2)'),
      remaining: rect('.timer-display-remaining'),
      glyphX: [...document.querySelectorAll('.timer-display-remaining .timer-display-glyph')].map((g) => g.getBoundingClientRect().x),
    };
  });
  for (const [key, value] of Object.entries(result)) expect(value, `${key} が見つからない`).not.toBeNull();
  return result as Layout;
}

/** 位置が落ち着くまで（続けて 2 回同じになるまで）測り直す。負荷が高いと、画面の大きさを変えた直後の 1 回目は前のレイアウトのことがある。 */
async function layoutOf(page: Page): Promise<Layout> {
  let last = JSON.stringify(await measureLayout(page));
  let same = 0;
  for (let i = 0; i < 80 && same < 6; i += 1) {
    await page.waitForTimeout(50);
    const now = await measureLayout(page);
    const json = JSON.stringify(now);
    same = json === last ? same + 1 : 0;
    last = json;
  }
  return JSON.parse(last) as Layout;
}

function expectStable(actual: Layout, reference: Layout, label: string): void {
  expectSameRect(actual.card, reference.card, `${label}: 大きな札`);
  expectSameRect(actual.people, reference.people, `${label}: 人の札の列`);
  expectSameRect(actual.now, reference.now, `${label}: ドライバーの札`);
  expectSameRect(actual.next, reference.next, `${label}: 次の札`);
  expectSameRect(actual.remaining, reference.remaining, `${label}: 残り時間の箱`);
  // 5 字（mm:ss）どうし・5 字（+m:ss）どうしで、桁の位置が同じ（字の数が違う状態は比べない）
  if (actual.glyphX.length === reference.glyphX.length) {
    actual.glyphX.forEach((x, i) => expect(Math.abs(x - reference.glyphX[i]!), `${label}: ${String(i)} 桁目の位置が動いた`).toBeLessThanOrEqual(0.5));
  }
}

/** 字と地のコントラスト（各状態）。点滅は止めて測る（点滅の途中の透明度で比が揺れない）。 */
async function expectContrast(page: Page, label: string): Promise<void> {
  const scan = await scanContrast(page, 4);
  expectReadable(scan, 4, []);
  expect(scan.failures, `${label}: AA を満たさない字`).toEqual([]);
}

/** WCAG の相対輝度とコントラスト比（`rgb(r, g, b)` 文字列から）。 */
function ratio(a: string, b: string): number {
  const lum = (css: string): number => {
    const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(css);
    expect(m, `色を読めない: ${css}`).not.toBeNull();
    const [r, g, bl] = [m![1], m![2], m![3]].map((v) => {
      const c = Number(v) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

test.describe('映す画面は、状態が変わっても札と数字が動かず、読める', () => {
  test('Given 「自由」のセッション / When 進行中・一時停止・残りわずか・時間切れと進める / Then 札の大きさと数字の位置が動かず、各状態で字が 4.5:1 以上で、主役は幅の半分以上', async ({ page, context, openPeer }) => {
    test.setTimeout(180_000);
    // Given
    const { guest } = await startGlanceSession(page, openPeer);
    const display = await openDisplayPage(page, context);
    await display.emulateMedia({ reducedMotion: 'reduce' });
    const references = new Map<string, Layout>();

    /** 状態ごとに、2 つの大きさで、基準（進行中）と同じ位置・大きさかを見る。 */
    const check = async (state: string, expectedText: string): Promise<void> => {
      await expect(display.getByText(expectedText, { exact: true }).first()).toBeVisible();
      for (const size of VIEWPORTS) {
        await resize(display, size);
        const here = await layoutOf(display);
        const key = `${size.width}`;
        const reference = references.get(key);
        if (reference === undefined) references.set(key, here);
        else expectStable(here, reference, `${state}（${size.width}）`);
        // 主役が画面に合わせて大きい（数字の箱の幅が画面の半分以上）
        expect(here.remaining.width, `${state}（${size.width}）: 残り時間の箱が小さい`).toBeGreaterThanOrEqual(size.width * 0.5);
        // 数字は札からはみ出さない
        expect(here.remaining.x).toBeGreaterThanOrEqual(here.card.x - 0.5);
        expect(here.remaining.x + here.remaining.width).toBeLessThanOrEqual(here.card.x + here.card.width + 0.5);
      }
      await resize(display, VIEWPORTS[0]);
      await expectContrast(display, state);
    };

    // When / Then: 進行中
    await check('進行中', '進行中');

    // 一時停止（もう片方が押す）。帯の字（疑似要素）の比も測る
    await guest.getByRole('button', { name: '一時停止', exact: true }).click();
    await check('一時停止', '一時停止中');
    const [ivory, cardBack] = await resolveColors(display, ['--ivory', '--card-back']);
    expect(ratio(ivory!, cardBack!), '伏せ札の帯の字').toBeGreaterThanOrEqual(4.5);
    await guest.getByRole('button', { name: '再開', exact: true }).click();
    await expect(display.getByText('進行中', { exact: true })).toBeVisible();

    // 残りわずか → 時間切れ（画面の時計を進める）
    await advanceClocks([page, display], 172_000);
    await check('残りわずか', '残りわずか');
    await advanceClocks([page, display], 182_000);
    await check('時間切れ', '時間切れ');
    await expect(display.getByText('残りわずか', { exact: true })).toHaveCount(0);
  });

  test('Given 「交代を待つ」のセッション / When 時間切れの 84 秒後・151 秒後へ進める / Then 00:00 は出ず過ぎた時間が主役で、札と数字が動かず、字が 4.5:1 以上', async ({ page, context, openPeer }) => {
    test.setTimeout(180_000);
    // Given
    await startGlanceSession(page, openPeer, '交代を待つ');
    const display = await openDisplayPage(page, context);
    await display.emulateMedia({ reducedMotion: 'reduce' });
    const before = await layoutOf(display);

    // When: 84 秒過ぎた（+1:24）
    await advanceClocks([page, display], 180_000 + 84_000);
    await expect(display.getByText('交代待ち', { exact: true })).toBeVisible();
    const timer = display.getByRole('timer');
    await expect(timer).toHaveText(/\+1:2\d/);
    await expect(timer).not.toContainText('00:00');
    await expect(display.locator('.timer-display-overlabel')).toBeVisible();
    await expect(display.locator('.timer-display-overlabel')).toHaveText('交代の時刻から');
    const over = await layoutOf(display);
    expectSameRect(over.card, before.card, '交代待ち: 大きな札');
    expectSameRect(over.people, before.people, '交代待ち: 人の札の列');
    // 過ぎた時間は主役の大きさ（残り時間と同じ大きさの箱）
    expect(over.remaining.height).toBeGreaterThanOrEqual(before.remaining.height * 0.9);
    await expectContrast(display, '交代待ち');

    // 151 秒過ぎた（2 分超過）。字の数は同じなので、桁の位置も動かない
    await advanceClocks([page, display], 180_000 + 151_000);
    await expect(timer).toHaveText(/\+2:[345]\d/);
    expectStable(await layoutOf(display), over, '2 分超過');
    await expectContrast(display, '2 分超過');
  });

  test('Given 急ぎの映す画面 / When 動きを減らす設定にする・外す / Then 残り時間の点滅が止まり、通常は点滅する（朱の字と札の字は残る）', async ({ page, context, openPeer }) => {
    test.setTimeout(180_000);
    await startGlanceSession(page, openPeer);
    const display = await openDisplayPage(page, context);
    await advanceClocks([page, display], 172_000);
    await expect(display.getByText('残りわずか', { exact: true })).toBeVisible();
    const animationName = (): Promise<string> => display.getByRole('timer').evaluate((el) => getComputedStyle(el).animationName);

    await display.emulateMedia({ reducedMotion: 'no-preference' });
    expect(await animationName(), '通常は点滅する').toBe('pulse');
    await display.emulateMedia({ reducedMotion: 'reduce' });
    expect(await animationName(), '動きを減らす設定では点滅しない').toBe('none');
    await expect(display.getByText('残りわずか', { exact: true })).toBeVisible();
  });
});

test.describe('映す画面は、幅が変わっても文字を 200% にしても、はみ出さず全部読める', () => {
  test('Given 映す画面 / When 幅 320・390・768・1280・1920 で開く / Then 横にはみ出さず、数字が札に収まり、文字 200% でもスクロールで全部読める', async ({ page, context, openPeer }) => {
    test.setTimeout(180_000);
    await startGlanceSession(page, openPeer, '交代を待つ');
    const display = await openDisplayPage(page, context);
    // 長い数字（+10:24 の 6 字）でも札に収まるよう、10 分過ぎた状態で測る
    await advanceClocks([page, display], 180_000 + 10 * 60_000 + 24_000);
    await expect(display.getByRole('timer')).toHaveText(/\+10:2\d/);

    for (const [width, height] of [[320, 568], [390, 844], [768, 1024], [1280, 720], [1920, 1080]] as const) {
      await resize(display, { width, height });
      await expectNoHorizontalOverflow(display);
      const card = await rectOf(display, '.timer-display-body');
      const remaining = await rectOf(display, '.timer-display-remaining');
      expect(remaining.x, `${width}: 数字が札の左からはみ出す`).toBeGreaterThanOrEqual(card.x - 0.5);
      expect(remaining.x + remaining.width, `${width}: 数字が札の右からはみ出す`).toBeLessThanOrEqual(card.x + card.width + 0.5);
    }

    // 文字 200%（320×568 と 1280×720）。横にはみ出さず、縦はスクロールで末尾まで届く
    for (const [width, height] of [[320, 568], [1280, 720]] as const) {
      await resize(display, { width, height });
      await display.evaluate(() => {
        document.documentElement.style.fontSize = '200%';
      });
      await expectNoHorizontalOverflow(display);
      await display.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      const last = await rectOf(display, '.timer-display-person:nth-child(2)');
      expect(last.y + last.height, `${width}: 文字 200% で次の札が画面の下に切れて届かない`).toBeLessThanOrEqual(height + 0.5);
      await display.evaluate(() => window.scrollTo(0, 0));
      const title = await rectOf(display, '.timer-display-title');
      expect(title.y, `${width}: 文字 200% で題字が画面の上に切れる`).toBeGreaterThanOrEqual(0);
      // どの札の字も、札の右からはみ出さない
      const clipped = await display.evaluate(() =>
        [...document.querySelectorAll('.timer-display-person-name, .timer-display-person-label')].filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent),
      );
      expect(clipped, `${width}: 文字 200% で札の字が切れる`).toEqual([]);
      await display.evaluate(() => {
        document.documentElement.style.fontSize = '';
      });
    }
  });
});
