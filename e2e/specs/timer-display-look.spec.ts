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
import { advanceClocks, advanceToRemaining, expectSameRect, freezeClocks, openDisplayPage, rectOf, startGlanceSession, type Rect } from '../support/timer-glance';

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
  // 映す画面の配置が新しい大きさに追従する（根の幅・高さが画面と同じ）まで待つ。札の並び（横並び・縦並び）は器の縦横比の
  // container query が決めるので、並びのメディアクエリは無い（#768 のレビュー 3）。残る幅 40rem 未満のメディアクエリの評価は、下で待つ
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const root = document.querySelector('.timer-display')!.getBoundingClientRect();
          // 幅 40rem 未満のメディアクエリ（接続の行の空き）の評価も待つ（裏のタブは、画面の大きさを変えたあと、メディアクエリを評価し直すまで vw・vh の更新が遅れる）
          // 根の左の余白（`vw` で決まる）が、いま作った同じ式の箱と同じ（画面の大きさを変えた直後は、前の大きさの `vw` のまま残ることがある）
          const rootEl = document.querySelector('.timer-display')!;
          const probe = document.createElement('div');
          probe.style.cssText = 'position:absolute;padding-left:clamp(var(--space-3), 3vw, 4rem)';
          rootEl.appendChild(probe);
          const fresh = getComputedStyle(probe).paddingLeft === getComputedStyle(rootEl).paddingLeft;
          probe.remove();
          return fresh && Math.abs(root.width - innerWidth) < 1 && root.height >= innerHeight - 1 && matchMedia('(width < 40rem)').matches === innerWidth < 640;
        }),
      { message: '画面の大きさに、映す画面の配置が追従しない' },
    )
    .toBe(true);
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
      // 測る直前にも、測る対象の状態のままであることを確かめる（状態が進んで別の状態を測っていないか）
      await expect(display.getByText(expectedText, { exact: true }).first(), `${state}: 測る直前に状態が変わった`).toBeVisible();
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
    // 「残りわずか」は 5 秒しか続かないので、映す画面の時計を止めて測る（止めないと、測っている間に時間切れへ進み、別の状態を測って緑になる）
    await advanceToRemaining([page, display], 5);
    await freezeClocks([display]);
    await check('残りわずか', '残りわずか');
    await advanceClocks([page], 182_000);
    await freezeClocks([display], 182_000);
    await check('時間切れ', '時間切れ');
    // 状態の札は 1 つだけ（「進行中」「残りわずか」と並べて矛盾させない。#768 のレビュー）
    await expect(display.getByText('残りわずか', { exact: true })).toHaveCount(0);
    await expect(display.getByText('進行中', { exact: true })).toHaveCount(0);
    await expect(display.getByText('時間切れ', { exact: true })).toHaveCount(1);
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
    // 読み上げ: 札の名前と数字の読みが「交代の時刻から」を言う（00:00 を読ませない）。桁は 1 つずつ区切って読まれない
    await expect(display.getByRole('region', { name: '交代の時刻から' })).toBeVisible();
    await expect(display.getByRole('timer')).toMatchAriaSnapshot('- timer: /交代の時刻から \\+1:2\\d/');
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

  test('Given 急ぎの映す画面 / When 動きを減らす設定にする・外す / Then 札の縁の輪が点滅し、字は点滅しない（動きを減らす設定では輪も止まる。朱の字と札の字は残る）', async ({ page, context, openPeer }) => {
    test.setTimeout(180_000);
    await startGlanceSession(page, openPeer);
    const display = await openDisplayPage(page, context);
    await advanceToRemaining([page, display], 5);
    await freezeClocks([display]); // 「残りわずか」を保つ（止めないと時間切れへ進む）
    await expect(display.getByText('残りわずか', { exact: true })).toBeVisible();
    const ringAnimation = (): Promise<string> => display.locator('.timer-display-body').evaluate((el) => getComputedStyle(el, '::after').animationName);

    await display.emulateMedia({ reducedMotion: 'no-preference' });
    expect(await ringAnimation(), '通常は輪が点滅する').toBe('pulse');
    await display.emulateMedia({ reducedMotion: 'reduce' });
    expect(await ringAnimation(), '動きを減らす設定では点滅しない').toBe('none');
    await expect(display.getByText('残りわずか', { exact: true })).toBeVisible();
  });

  test('Given 急ぎの映す画面（動きのある設定） / When 点滅の 1 周期を通して数字の不透明度を測る / Then 数字は常に不透明で、字と地のコントラストが 4.5:1 以上のまま', async ({ page, context, openPeer }) => {
    // 実画面（#768 のレビュー）: 急ぎの数字に pulse（50% で opacity 0.5）を掛けたので、点滅の途中で朱の字が象牙の地に 2.25〜2.46:1 に落ちた。
    // 既存の検査は動きを減らす設定でしか測らず、点滅の途中を見ていなかった
    test.setTimeout(180_000);
    await startGlanceSession(page, openPeer);
    const display = await openDisplayPage(page, context);
    await display.emulateMedia({ reducedMotion: 'no-preference' });
    await advanceToRemaining([page, display], 5);
    await freezeClocks([display]); // 点滅を測っている間（数秒）、「残りわずか」を保つ。止めないと時間切れの画面を測って緑になる
    await expect(display.getByText('残りわずか', { exact: true })).toBeVisible();
    // 輪は動いている（対照: 動いていなければ、下の測りは何も確かめない）
    const ring = display.locator('.timer-display-body');
    expect(await ring.evaluate((el) => getComputedStyle(el, '::after').animationName)).toBe('pulse');

    /** 数字・札の中の字から根までの、計算済みの不透明度の積と、アニメーションの有無。 */
    const sample = (): Promise<{ opacity: number; animated: string[] }> =>
      display.evaluate(() => {
        let opacity = 1;
        const animated: string[] = [];
        for (const sel of ['.timer-display-remaining', '.timer-display-overlabel']) {
          let el: Element | null = document.querySelector(sel);
          let product = 1;
          while (el !== null) {
            product *= Number(getComputedStyle(el).opacity);
            if (el.getAnimations().length > 0) animated.push(`${sel} の祖先 ${el.className}`);
            el = el.parentElement;
          }
          opacity = Math.min(opacity, product);
        }
        return { opacity, animated };
      });
    // 2 秒周期の点滅を 0.5 秒ごとに 5 回（周期の半分・1 周分を通す）
    for (let i = 0; i < 5; i += 1) {
      // 測る対象（急ぎの札）のままであること（時間切れでは `data-urgent` の意味が違う）
      await expect(display.locator('.timer-display-remaining'), `${String(i)} 回目: 数字が「残りわずか」の状態でない`).toHaveAttribute('data-urgent', '');
      await expect(display.getByText('残りわずか', { exact: true }), `${String(i)} 回目: 「残りわずか」が出ていない`).toBeVisible();
      const s = await sample();
      expect(s.opacity, `${String(i)} 回目: 数字・札の字の不透明度が 1 でない（点滅の途中で淡くなる）`).toBe(1);
      expect(s.animated, `${String(i)} 回目: 数字・札の字（かその祖先）が動いている`).toEqual([]);
      await display.waitForTimeout(500);
    }
    // 輪の不透明度は 1 でなくなる（脈打つのは輪だけ）
    const ringOpacities = new Set<string>();
    for (let i = 0; i < 6; i += 1) {
      ringOpacities.add(await ring.evaluate((el) => getComputedStyle(el, '::after').opacity));
      await display.waitForTimeout(350);
    }
    expect(ringOpacities.size, '輪が脈打っていない').toBeGreaterThan(1);
    // 点滅の中でも字と地のコントラストは 4.5:1 以上
    // 測る対象は「残りわずか」。時間切れの画面を測って緑になっていないことを、測る直前に確かめる
    await expect(display.getByText('残りわずか', { exact: true })).toBeVisible();
    await expect(display.getByText('時間切れ', { exact: true })).toHaveCount(0);
    await expectContrast(display, '急ぎ（動きのある設定）');
  });

  test('Given 映す画面 / When 強制カラーにする / Then 札の縁が輪郭線（outline）で残り、時間切れ（急ぎの札）は二重線', async ({ page, context, openPeer }) => {
    // 実画面（#768 のレビュー）: forced-colors: active で、inset の影だけの札の縁が消えた
    test.setTimeout(180_000);
    await startGlanceSession(page, openPeer);
    const display = await openDisplayPage(page, context);
    await display.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
    const outline = (selector: string): Promise<{ style: string; width: number }> =>
      display.locator(selector).first().evaluate((el) => ({ style: getComputedStyle(el).outlineStyle, width: Number.parseFloat(getComputedStyle(el).outlineWidth) }));
    for (const selector of ['.timer-display-body', '.timer-display-person:nth-child(1)', '.timer-display-person:nth-child(2)']) {
      const o = await outline(selector);
      expect(o.style, `${selector}: 強制カラーで札の縁が消える`).toBe('solid');
      expect(o.width, `${selector}: 輪郭線の太さ`).toBeGreaterThanOrEqual(2);
    }
    await advanceClocks([page, display], 182_000);
    await expect(display.getByText('時間切れ', { exact: true })).toBeVisible();
    expect((await outline('.timer-display-body')).style, '時間切れの札は二重線').toBe('double');
  });

  test('Given 「交代を待つ」のセッションの映す画面 / When 強制カラーで時間切れを過ぎる（交代待ち） / Then 札は交代待ちで（data-over）、二重線の輪郭線が出る', async ({ page, context, openPeer }) => {
    // 実画面（#768 のレビュー 2）: 前の test は「自由」のルールで時間切れ（data-urgent）しか作っておらず、交代待ち（data-over）の二重線を測っていなかった
    test.setTimeout(180_000);
    await startGlanceSession(page, openPeer, '交代を待つ');
    const display = await openDisplayPage(page, context);
    await display.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
    const body = display.locator('.timer-display-body');
    await expect(body, '走っている間は交代待ちの印が無い').not.toHaveAttribute('data-over', /.*/);
    expect(await body.evaluate((el) => getComputedStyle(el).outlineStyle), '走っている間は実線').toBe('solid');
    await advanceClocks([page, display], 180_000 + 84_000);
    await expect(display.getByText('交代待ち', { exact: true })).toBeVisible();
    await expect(body, '交代待ちの印').toHaveAttribute('data-over', /.*/);
    const outline = await body.evaluate((el) => ({ style: getComputedStyle(el).outlineStyle, width: Number.parseFloat(getComputedStyle(el).outlineWidth) }));
    expect(outline.style, '交代待ちの札は二重線').toBe('double');
    expect(outline.width, '二重線の太さ').toBeGreaterThanOrEqual(4);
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

/** 名前の長さを振る（全角 2・8・12・28・40 字と英字）。host がドライバー、guest が次の人。 */
const NAME_CASES = [
  { label: '全角 2 字', host: '山田', guest: '佐藤' },
  { label: '全角 8 字・12 字', host: 'わたなべけんいち', guest: 'たかはしけんいちろうさん' },
  { label: '全角 28 字・40 字', host: 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふ', guest: 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろ'.slice(0, 40) },
  { label: '英字（2 語・1 語 34 字）', host: 'Alexander Hamilton-Smith', guest: 'Supercalifragilisticexpialidocious' },
] as const;

const NAME_VIEWPORTS = [
  { width: 1280, height: 720 },
  { width: 1920, height: 1080 },
  { width: 390, height: 844 },
] as const;

interface NameMeasure {
  readonly scrollHeight: number;
  readonly innerHeight: number;
  readonly layout: Layout;
  readonly names: readonly { readonly box: Rect; readonly card: Rect; readonly textClipped: boolean; readonly text: string }[];
}

async function measureNames(page: Page): Promise<NameMeasure> {
  const layout = await layoutOf(page);
  // 負荷が高いと、画面の大きさを変えた直後に、前の大きさのページの高さが残ることがある（1920×1080 → 390×844 で 1080）。
  // 本当にはみ出していれば、待っても高いままなので、下の確かめは落ちる
  await page.waitForFunction(() => document.documentElement.scrollHeight <= innerHeight + 1, undefined, { timeout: 3000 }).catch(() => undefined);
  const rest = await page.evaluate(() => ({
    scrollHeight: document.documentElement.scrollHeight,
    innerHeight,
    names: [...document.querySelectorAll('.timer-display-person')].map((card) => {
      const dd = card.querySelector('.timer-display-person-name')!;
      const span = card.querySelector('.timer-display-person-name-text')!;
      const rect = (el: Element) => {
        const r = el.getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width, height: r.height };
      };
      return {
        box: rect(dd),
        card: rect(card),
        // 縦に切れていない（箱の中に全部の行が収まる）・横にはみ出していない
        textClipped: span.scrollHeight > dd.clientHeight + 1 || span.scrollWidth > span.clientWidth + 1,
        text: span.textContent ?? '',
      };
    }),
  }));
  return { ...rest, layout };
}

test.describe('映す画面は、名前の長さに依らず、数字と札が動かず画面に収まる', () => {
  test('Given 名前が全角 2〜40 字・英字の長い名前 / When 1280×720・1920×1080・390×844 で開く / Then ページの高さは画面の高さのままで、数字・札・名前の箱の位置が短い名前と同じ', async ({ page, openPeer }) => {
    // 実画面（#768 のレビュー）: 名前が 8 字で 1280×720 のページの高さが 782px・12 字で 946px・28 字で数字が画面に出なかった。英字は単語の途中で折れた
    test.setTimeout(400_000);
    const references = new Map<string, NameMeasure>();
    for (const [index, nameCase] of NAME_CASES.entries()) {
      // 2 つ目からは、別の文脈（openPeer）の画面を作った人にする
      const host = index === 0 ? page : (await openPeer(`names-host-${String(index)}`)).page;
      const { guest } = await startGlanceSession(host, openPeer, undefined, { host: nameCase.host, guest: nameCase.guest });
      expect(guest).toBeDefined();
      const display = await openDisplayPage(host, host.context());
      await display.emulateMedia({ reducedMotion: 'reduce' });
      for (const size of NAME_VIEWPORTS) {
        await resize(display, size);
        const here = await measureNames(display);
        const key = `${String(size.width)}`;
        const label = `${nameCase.label}（${String(size.width)}×${String(size.height)}）`;
        // ページの高さ＝画面の高さ（スクロールしない）
        expect(here.scrollHeight, `${label}: ページが画面より高い（スクロールが出る）`).toBeLessThanOrEqual(here.innerHeight + 1);
        // 数字は画面の中
        expect(here.layout.remaining.y, `${label}: 数字が画面の上に出る`).toBeGreaterThanOrEqual(0);
        expect(here.layout.remaining.y + here.layout.remaining.height, `${label}: 数字が画面の下に出る`).toBeLessThanOrEqual(here.innerHeight + 0.5);
        // 名前は全文が札の中に収まる（切れていない）。名前の箱は札の中
        here.names.forEach((n, i) => {
          expect(n.textClipped, `${label}: ${String(i)} 枚目の名前（${n.text}）が箱の中で切れる`).toBe(false);
          expect(n.box.x, `${label}: 名前が札の左へはみ出す`).toBeGreaterThanOrEqual(n.card.x - 0.5);
          expect(n.box.x + n.box.width, `${label}: 名前が札の右へはみ出す`).toBeLessThanOrEqual(n.card.x + n.card.width + 0.5);
          expect(n.box.y + n.box.height, `${label}: 名前が札の下へはみ出す`).toBeLessThanOrEqual(n.card.y + n.card.height + 0.5);
        });
        // 英字は単語の途中で折れない（短い方の 2 語の名前で見る。34 字の 1 語は箱に収めるため折れてよい）
        if (nameCase.label.startsWith('英字')) {
          const wordBreaks = await display.evaluate(() => {
            const span = document.querySelector('.timer-display-person-name-text')!;
            const text = span.firstChild as Text;
            // 1 文字ずつ矩形を取り、行が替わる位置（折り返し）が空白・ハイフンの直後だけかを調べる
            const range = document.createRange();
            let lastTop: number | null = null;
            const breaks: string[] = [];
            const s = text.data;
            for (let i = 0; i < s.length; i += 1) {
              range.setStart(text, i);
              range.setEnd(text, i + 1);
              const top = range.getBoundingClientRect().top;
              if (lastTop !== null && top > lastTop + 2 && i > 0) breaks.push(s.slice(Math.max(0, i - 1), i + 1));
              lastTop = top;
            }
            return breaks;
          });
          for (const b of wordBreaks) expect(b[0], `${label}: 単語の途中で折れた（${b}）`).toMatch(/[\s-]/);
        }
        // 短い名前（基準）と、数字・札の大きさと位置が同じ
        const reference = references.get(key);
        if (reference === undefined) references.set(key, here);
        else {
          expectSameRect(here.layout.card, reference.layout.card, `${label}: 大きな札`);
          expectSameRect(here.layout.people, reference.layout.people, `${label}: 人の札の列`);
          expectSameRect(here.layout.now, reference.layout.now, `${label}: ドライバーの札`);
          expectSameRect(here.layout.next, reference.layout.next, `${label}: 次の札`);
          expectSameRect(here.layout.remaining, reference.layout.remaining, `${label}: 残り時間の箱（数字の位置）`);
          // 名前の箱の横の位置・幅は同じ。縦は、見出しと名前を 1 つのまとまりとして札の真ん中に置く（レビュー 4）ので、名前の行数で動いてよい
    // （札・数字の位置は上の比較で動かない。まとまりが札の中に収まることは下の期待が見る）
    here.names.forEach((n, i) => expectSameRect({ ...n.box, y: 0, height: 0 }, { ...reference.names[i]!.box, y: 0, height: 0 }, `${label}: ${String(i)} 枚目の名前の箱（横）`));
        }
      }
      await display.close();
    }
  });
});

test.describe('映す画面は、接続の行が札に重ならず、縦長でも数字が縮まず、数字と軌道が近い', () => {
  test('Given 接続が切れた知らせの行 / When 3 つの大きさで出す / Then 札と重ならず（重なり 0）、字と地のコントラストが 4.5:1 以上', async ({ page, context, openPeer }) => {
    // 実画面（#768 のレビュー）: position: absolute で象牙の札に重なり、1280×720 で 17px・320×568 で 48px 重なって読めなかった。
    // 行は空のまま常にある（出入りで札が動かない）ので、実物の要素に実物の文言を入れて測る
    test.setTimeout(180_000);
    await startGlanceSession(page, openPeer);
    const display = await openDisplayPage(page, context);
    await display.emulateMedia({ reducedMotion: 'reduce' });
    for (const size of [{ width: 1280, height: 720 }, { width: 320, height: 568 }, { width: 390, height: 844 }, { width: 1920, height: 1080 }] as const) {
      await resize(display, size);
      const before = await layoutOf(display);
      await display.evaluate(() => {
        document.querySelector('.timer-display-connection')!.textContent = '同期がずれています。表示が最新でないかもしれません。';
      });
      const after = await layoutOf(display);
      const label = `${String(size.width)}×${String(size.height)}`;
      // 行が出ても札は動かない
      expectSameRect(after.card, before.card, `${label}: 行が出て大きな札が動いた`);
      expectSameRect(after.people, before.people, `${label}: 行が出て人の札の列が動いた`);
      const overlaps = await display.evaluate(() => {
        const c = document.querySelector('.timer-display-connection')!.getBoundingClientRect();
        return [...document.querySelectorAll('.timer-display-card')].map((el) => {
          const r = el.getBoundingClientRect();
          const dy = Math.min(r.bottom, c.bottom) - Math.max(r.top, c.top);
          const dx = Math.min(r.right, c.right) - Math.max(r.left, c.left);
          return dx > 0 && dy > 0 ? dy : 0;
        });
      });
      expect(overlaps, `${label}: 接続の行が札に重なる（px）`).toEqual([0, 0, 0]);
      const line = await rectOf(display, '.timer-display-connection');
      expect(line.height, `${label}: 接続の行に高さが無い`).toBeGreaterThan(10);
      // 行はページの中（下へスクロールすれば届く。320×568 は札が縦に並んで画面より長い）
      const pageBottom = await display.evaluate(() => document.documentElement.scrollHeight);
      expect(line.y + line.height + (await display.evaluate(() => scrollY)), `${label}: 接続の行がページの外に出る`).toBeLessThanOrEqual(pageBottom + 0.5);
      await expectContrast(display, `接続の行（${label}）`);
      await display.evaluate(() => {
        document.querySelector('.timer-display-connection')!.textContent = '';
      });
    }
  });

  test('Given 縦長の画面 / When 639×900・640×900・768×1024 で開く / Then 640 で数字が縮まず（幅が増えたのに小さくならない）、768×1024 でも画面の高さの 20% 以上', async ({ page, context, openPeer }) => {
    // 実画面（#768 のレビュー）: 639×900 の数字 176px が 640×900 で 112px に縮み、768×1024 でも画面の高さの 13%（137px）だった
    test.setTimeout(180_000);
    await startGlanceSession(page, openPeer);
    const display = await openDisplayPage(page, context);
    await display.emulateMedia({ reducedMotion: 'reduce' });
    const fontSize = (): Promise<number> => display.evaluate(() => Number.parseFloat(getComputedStyle(document.querySelector('.timer-display-remaining')!).fontSize));
    const sizes = new Map<string, number>();
    for (const [width, height] of [[639, 900], [640, 900], [768, 1024], [1023, 1366]] as const) {
      await resize(display, { width, height });
      await layoutOf(display);
      sizes.set(`${String(width)}x${String(height)}`, await fontSize());
      await expectNoHorizontalOverflow(display);
    }
    expect(sizes.get('640x900')!, '640 で幅が増えたのに数字が縮んだ').toBeGreaterThanOrEqual(sizes.get('639x900')! * 0.98);
    expect(sizes.get('768x1024')!, '768×1024 の数字が画面の高さの 20% 未満').toBeGreaterThanOrEqual(1024 * 0.2);
    expect(sizes.get('768x1024')!, '幅が増えたのに数字が縮んだ').toBeGreaterThanOrEqual(sizes.get('640x900')!);
    expect(sizes.get('1023x1366')!, '幅が増えたのに数字が縮んだ').toBeGreaterThanOrEqual(sizes.get('768x1024')!);
  });

  test('Given 映す画面 / When 1280×720・1920×1080・390×844 で測る / Then 数字の字の下から軌道までが字の大きさの 15% 以内（数字と 1 つのまとまり）で、字に重ならない', async ({ page, context, openPeer }) => {
    // 実画面（#768 のレビュー）: 軌道が数字から離れすぎ（特に 1920×1080 で字の下から 70px 以上）
    test.setTimeout(180_000);
    await startGlanceSession(page, openPeer);
    const display = await openDisplayPage(page, context);
    await display.emulateMedia({ reducedMotion: 'reduce' });
    for (const size of [{ width: 1280, height: 720 }, { width: 1920, height: 1080 }, { width: 390, height: 844 }] as const) {
      await resize(display, size);
      await layoutOf(display);
      const m = await display.evaluate(() => {
        const p = document.querySelector('.timer-display-remaining')!;
        const digits = p.querySelector('.timer-display-glyph')!;
        // 基線の位置を、高さ 0 の inline-block（下端が基線に載る）で測る
        const probe = document.createElement('span');
        probe.style.cssText = 'display:inline-block;width:0;height:0';
        digits.appendChild(probe);
        const baseline = probe.getBoundingClientRect().bottom;
        probe.remove();
        const pr = p.getBoundingClientRect();
        const after = getComputedStyle(p, '::after');
        const fontSize = Number.parseFloat(getComputedStyle(p).fontSize);
        const railHeight = Number.parseFloat(after.height);
        const railBottomGap = Number.parseFloat(after.bottom);
        const railTop = pr.bottom - railBottomGap - railHeight;
        return { baseline, railTop, railHeight, fontSize, ratio: getComputedStyle(p).getPropertyValue('--ratio') };
      });
      const label = `${String(size.width)}×${String(size.height)}`;
      const gap = m.railTop - m.baseline;
      expect(gap, `${label}: 軌道が数字の字に重なる（基線から ${gap.toFixed(1)}px）`).toBeGreaterThanOrEqual(0);
      expect(gap, `${label}: 軌道が数字から離れすぎ（基線から ${gap.toFixed(1)}px・字の大きさ ${m.fontSize.toFixed(0)}px の ${((gap / m.fontSize) * 100).toFixed(0)}%）`).toBeLessThanOrEqual(m.fontSize * 0.15);
      expect(m.railHeight, `${label}: 軌道が細すぎて見えない`).toBeGreaterThanOrEqual(3);
    }
  });

  test('Given 390×844 の映す画面 / When 進行中・一時停止・時間切れで測る / Then 題字と状態の札が 1 段（同じ高さ）で、人の札の間は 16px 以内', async ({ page, context, openPeer }) => {
    // 実画面（#768 のレビュー）: 題字と状態が 2 段になり、人の札の間が 26px 開いていた
    test.setTimeout(180_000);
    const { guest } = await startGlanceSession(page, openPeer);
    const display = await openDisplayPage(page, context);
    await display.emulateMedia({ reducedMotion: 'reduce' });
    await resize(display, { width: 390, height: 844 });
    const measure = async (label: string): Promise<void> => {
      await layoutOf(display);
      const title = await rectOf(display, '.timer-display-title');
      const badge = await rectOf(display, '.timer-display-badge');
      expect(Math.abs(title.y + title.height / 2 - (badge.y + badge.height / 2)), `${label}: 題字と状態の札が別の段に分かれた`).toBeLessThanOrEqual(6);
      const a = await rectOf(display, '.timer-display-person:nth-child(1)');
      const b = await rectOf(display, '.timer-display-person:nth-child(2)');
      // 同じ段に並ぶ（縦に 9 割以上重なる。縦に積まれたり、片方が別の段へ落ちたりしていない）
      const sharedY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
      expect(sharedY, `${label}: 人の札が同じ段に並んでいない（縦の重なり ${String(sharedY)}px）`).toBeGreaterThanOrEqual(Math.min(a.height, b.height) * 0.9);
      // 横の間は 4px 以上 16px 以内（重なり・くっつきと、広がりすぎの両方を弾く。負なら重なっている）
      const gap = b.x - (a.x + a.width);
      expect(gap, `${label}: 人の札が重なる・くっつく（間 ${String(gap)}px）`).toBeGreaterThanOrEqual(4);
      expect(gap, `${label}: 人の札の間が広い（間 ${String(gap)}px）`).toBeLessThanOrEqual(16);
    };
    await measure('進行中');
    await guest.getByRole('button', { name: '一時停止', exact: true }).click();
    await expect(display.getByText('一時停止中', { exact: true })).toBeVisible();
    await measure('一時停止');
    await guest.getByRole('button', { name: '再開', exact: true }).click();
    await advanceClocks([page, display], 182_000);
    await expect(display.getByText('時間切れ', { exact: true })).toBeVisible();
    await measure('時間切れ');
  });
});

/** 画面の大きさを、いまのドライバーと次の人の札の下端・ページの高さ・数字の大きさで測る（1 回の評価で）。 */
async function measureFit(page: Page): Promise<{ readonly over: number; readonly cardsBottom: number; readonly fontSize: number; readonly innerHeight: number; readonly cardTop: number }> {
  // 負荷が高いと、画面の大きさを変えた直後に前の大きさのページの高さが残ることがある。本当にはみ出していれば待っても高いままで、下の確かめが落ちる
  await page.waitForFunction(() => document.documentElement.scrollHeight <= innerHeight + 1, undefined, { timeout: 3000 }).catch(() => undefined);
  return page.evaluate(() => {
    const cards = [...document.querySelectorAll('.timer-display-person')].map((el) => el.getBoundingClientRect());
    return {
      over: document.documentElement.scrollHeight - innerHeight,
      cardsBottom: Math.max(...cards.map((r) => r.bottom)),
      cardTop: Math.min(...cards.map((r) => r.top)),
      fontSize: Number.parseFloat(getComputedStyle(document.querySelector('.timer-display-remaining')!).fontSize),
      innerHeight,
    };
  });
}

test.describe('映す画面は、どの大きさでも画面に収まり（スクロールが出ない）、人の札が画面の下で切れない', () => {
  test('Given 長い名前の映す画面 / When 携帯・正方形・縦長・低い横長・大きな画面まで並べて開く / Then ページの高さは画面の高さのままで、いまの人・次の人の札が画面の中', async ({ page, context, openPeer }) => {
    // 実画面（#768 のレビュー 2）: 縦並びを向き（orientation）で切り替えたので、1080×1080 でページの高さ 1266・札の下端 1129、700×700 で 747、
    // 1000×1100 で 1101。768×1024・810×1080 は空の接続の行の分だけ 11〜14px 超えた。1280×500〜600 でも空の接続の行が画面の下に出た
    test.setTimeout(240_000);
    await startGlanceSession(page, openPeer, undefined, { host: 'たかはしけんいちろうさん', guest: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789ABCD' });
    const display = await openDisplayPage(page, context);
    await display.emulateMedia({ reducedMotion: 'reduce' });
    const sizes = [
      [320, 568], [360, 640], [390, 844], [640, 360], [640, 800], [700, 700], [768, 1024], [810, 1080], [820, 1180], [900, 1000], [1000, 1100], [1080, 1080],
      [1080, 1920], [1024, 600], [1280, 500], [1280, 576], [1280, 720], [1920, 1080], [2560, 1440],
    ] as const;
    for (const [width, height] of sizes) {
      await resize(display, { width, height });
      await layoutOf(display);
      const m = await measureFit(display);
      const label = `${String(width)}×${String(height)}`;
      expect(m.over, `${label}: ページが画面より ${String(m.over)}px 高い（スクロールが出る）`).toBeLessThanOrEqual(1);
      expect(m.cardsBottom, `${label}: 人の札の下端が画面の下で切れる（${String(m.cardsBottom)}px）`).toBeLessThanOrEqual(height + 0.5);
      expect(m.cardTop, `${label}: 人の札が画面の上で切れる`).toBeGreaterThanOrEqual(0);
      await expectNoHorizontalOverflow(display);
    }
  });

  test('Given 映す画面 / When 高さだけを 560・575・576・600・640・720 と上げる / Then 数字は縮まない（高さが増えて数字が小さくならない）', async ({ page, context, openPeer }) => {
    test.setTimeout(180_000);
    await startGlanceSession(page, openPeer);
    const display = await openDisplayPage(page, context);
    await display.emulateMedia({ reducedMotion: 'reduce' });
    let previous = 0;
    for (const height of [500, 560, 575, 576, 600, 640, 720, 900]) {
      await resize(display, { width: 1280, height });
      await layoutOf(display);
      const { fontSize } = await measureFit(display);
      expect(fontSize, `1280×${String(height)}: 高さが増えたのに数字が縮んだ（${String(previous)} → ${String(fontSize)}）`).toBeGreaterThanOrEqual(previous - 0.5);
      previous = fontSize;
    }
  });
});
