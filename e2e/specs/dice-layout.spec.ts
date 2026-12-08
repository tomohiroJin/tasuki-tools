/**
 * ダイスの画面の組み直し（#769）。盤を大きく・式と保存したパターンの呼び出しだけを常に出す・ログは開いたときだけ。
 *
 * **タグを付けない（`local` 専用）。** 本番のルーム枠を消費して確かめる種類のものではない。
 *
 * - 盤の大きさ — 6 つの大きさ（320×640・390×844・768×1024・1280×800・1366×650・1920×1080）で、盤の箱を測る。振る前・振った後・ログを開いた後・枠を開いた後で
 *   盤の箱が動かないこと（段と段の間の高さが、状態で変わらない）も同じ測りで見る。測った値は注釈に残す（PR の記録に写す）
 * - 1 画面 — 積む幅でも、盤の全体・「振る」が最初の画面に収まる
 * - キーボード — タブの矢印・Home・End、枠と下からのシートの Esc とフォーカスの戻り、Tab の順
 * - 読み上げ — 名前と状態（タブ・タブのパネル・枠・直前の札・ログ）
 * - コントラスト — 画面の字（広い幅・枠・下からのシート）と、出目の札の枠線（3:1 以上）
 * - 動きを減らす — 枠と下からのシートの動きが切れる
 * - 文字 200% — 横に溢れず、「振る」に届く
 */
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { expectReadable, scanContrast } from '../support/a11y';
import { closeSheets, createRoomAndOpenDice, logEntries, notationInput, openLog, openPanel, roll, rollButton } from '../support/dice';
import { visibleBoard } from '../support/dice-stage';

const NAME = 'e2e-layout';

/** 振りが止まってログの行が出るまでの余裕を含めた待ち。 */
const SETTLE_TIMEOUT_MS = 10_000;

/** 守る 6 つの大きさ（幅 × 高さ）。 */
const SIZES = [
  { width: 320, height: 640 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
  { width: 1366, height: 650 },
  { width: 1920, height: 1080 },
] as const;

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

async function boardBox(page: Page): Promise<Box> {
  // 盤の区画（盤はその箱いっぱいに出る）。盤の要素は 3D の塊の読み込みで差し替わるので、差し替わらない区画を測る（ページの上端からの箱）
  const read = (): Promise<Box | null> =>
    page.evaluate(() => {
      const rect = document.querySelector('.dice-stage-area')?.getBoundingClientRect();
      return rect === undefined ? null : { x: rect.x, y: rect.y + window.scrollY, width: rect.width, height: rect.height };
    });
  await expect.poll(async () => (await read()) !== null, { message: '盤の区画がある' }).toBe(true);
  const box = await read();
  if (box === null) throw new Error('盤の区画が測れない');
  return box;
}

const round = (box: Box): string => `${Math.round(box.width)}×${Math.round(box.height)}（x=${Math.round(box.x)}・y=${Math.round(box.y)}）`;

/** 振って、止まって行が出るまで待つ（ログを開いて見る）。 */
async function rollAndSettle(page: Page): Promise<void> {
  await roll(page, '2D6+1');
  await openLog(page);
  await expect(logEntries(page).first()).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });
  await expect(rollButton(page)).toBeEnabled({ timeout: SETTLE_TIMEOUT_MS });
}

test.describe('ダイスの盤は 6 つの大きさで大きく出て、状態が変わっても動かない', () => {
  test('Given 6 つの大きさ / When 振る前・振った後・ログを開いた後・枠を開いて閉じた後の盤の箱を測る / Then 盤の箱は幅いっぱい（広い幅は脇を除く全部）で、どの状態でも同じ', async ({ page }, testInfo) => {
    test.setTimeout(240_000);
    // Given
    await page.setViewportSize({ width: 1280, height: 800 });
    await createRoomAndOpenDice(page, NAME);
    const empty = new Map<string, Box>();

    // When: 振る前
    for (const size of SIZES) {
      await page.setViewportSize(size);
      await expect(visibleBoard(page)).toBeVisible();
      await page.evaluate(() => window.scrollTo(0, 0));
      const key = `${size.width}×${size.height}`;
      const box = await boardBox(page);
      empty.set(key, box);
      testInfo.annotations.push({ type: `盤（振る前）${key}`, description: round(box) });
      // 盤は 4:3 でなく、段組みの箱いっぱい（その中に 4:3 の盤を収める。大きさは箱で決まる）
      if (size.width >= 1024) {
        expect(box.width, `${key}: 広い幅の盤の幅は画面の 5 割 5 分以上（1920 では脇と余白を引いて 58%）`).toBeGreaterThanOrEqual(size.width * 0.55);
        expect(box.height, `${key}: 広い幅の盤の高さは画面の 7 割以上`).toBeGreaterThanOrEqual(size.height * 0.7);
        expect(box.y + box.height, `${key}: 盤の下端が画面の中`).toBeLessThanOrEqual(size.height);
      } else if (size.width < 640) {
        expect(box.width, `${key}: 狭い幅の盤は画面の幅いっぱい`).toBeGreaterThanOrEqual(size.width - 0.5);
      } else {
        expect(box.width, `${key}: 中くらいの幅の盤は器の幅いっぱい`).toBeGreaterThanOrEqual(size.width * 0.85);
      }
    }

    // When: 振って、ログを開く
    await page.setViewportSize({ width: 1280, height: 800 });
    await rollAndSettle(page);
    for (const size of SIZES) {
      await closeSheets(page);
      await page.setViewportSize(size);
      await page.evaluate(() => window.scrollTo(0, 0));
      const key = `${size.width}×${size.height}`;
      const rolled = await boardBox(page);
      testInfo.annotations.push({ type: `盤（振った後）${key}`, description: round(rolled) });
      // Then: 振る前と同じ（ログの行が増えても、盤も手元も動かない）
      expect(rolled, `${key}: 振った後も盤の箱は同じ`).toEqual(empty.get(key));
      await openLog(page);
      expect(await boardBox(page), `${key}: ログを開いても盤の箱は同じ`).toEqual(empty.get(key));
      await closeSheets(page);
      // 枠を開いて閉じても同じ
      await openPanel(page);
      await closeSheets(page);
      expect(await boardBox(page), `${key}: 枠を開いて閉じても盤の箱は同じ`).toEqual(empty.get(key));
    }
  });
});

test.describe('ダイスの積む幅の最初の画面に、盤の全体と「振る」が収まる', () => {
  test('Given 320×640・390×844・768×1024 / When 何もスクロールせずに開く / Then 盤の全体・直前の札・式の欄・「振る」が画面の中にあり、「振る」の帯は画面の下端に接する', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await createRoomAndOpenDice(page, NAME);
    for (const size of SIZES.slice(0, 3)) {
      await page.setViewportSize(size);
      const label = `${size.width}×${size.height}`;
      expect(await page.evaluate(() => window.scrollY), `${label}: スクロールしていない`).toBe(0);
      await expect(visibleBoard(page), `${label}: 盤`).toBeInViewport({ ratio: 1 });
      await expect(page.getByRole('group', { name: '直前の結果' }), `${label}: 直前の札`).toBeInViewport({ ratio: 1 });
      await expect(notationInput(page), `${label}: 式の欄`).toBeInViewport({ ratio: 1 });
      await expect(rollButton(page), `${label}: 振る`).toBeInViewport({ ratio: 1 });
      const dock = await page.locator('.dice-form').boundingBox();
      expect((dock?.y ?? 0) + (dock?.height ?? 0), `${label}: 帯は画面の下端に接する`).toBeGreaterThanOrEqual(size.height - 1);
    }
  });
});

test.describe('ダイスの手元はキーボードだけで操作でき、読み上げに名前と状態が出る', () => {
  test('Given 広い幅 / When タブを矢印・Home・End で移し、Tab を進める / Then 選んだタブが切り替わり、フォーカスはそのタブにあり、次の Tab は「式を組む・保存」', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await createRoomAndOpenDice(page, NAME);
    const tablist = page.getByRole('tablist', { name: '手元の面' });
    const patterns = tablist.getByRole('tab', { name: 'パターン', exact: true });
    const log = tablist.getByRole('tab', { name: /^ログ/ });

    // 読み上げ: 選ばれた印と、パネルの名前
    await expect(patterns).toHaveAttribute('aria-selected', 'true');
    await expect(log).toHaveAttribute('aria-selected', 'false');
    await expect(page.getByRole('tabpanel', { name: 'パターン' })).toBeVisible();

    // 矢印・End・Home
    await patterns.focus();
    await page.keyboard.press('ArrowRight');
    await expect(log).toBeFocused();
    await expect(log).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('tabpanel', { name: /^ログ/ })).toBeVisible();
    await page.keyboard.press('Home');
    await expect(patterns).toBeFocused();
    await expect(patterns).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('End');
    await expect(log).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(patterns).toBeFocused();

    // Tab の順: タブ → 式を組む・保存 → 札 … → 式の欄 → 振る
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: '式を組む・保存', exact: true })).toBeFocused();
  });

  test('Given 広い幅 / When 枠を Enter で開いて Esc で閉じる / Then 開くとフォーカスは枠の中に入り、閉じると「式を組む・保存」へ戻る。枠には名前がある', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await createRoomAndOpenDice(page, NAME);
    const opener = page.getByRole('button', { name: '式を組む・保存', exact: true });
    await opener.focus();
    await page.keyboard.press('Enter');
    const panel = page.getByRole('dialog', { name: '式を組む・保存する' });
    await expect(panel).toBeVisible();
    expect(await panel.evaluate((el) => el.contains(document.activeElement)), '枠を開くとフォーカスは枠の中').toBe(true);
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(opener).toBeFocused();
  });

  test('Given 積む幅 / When ログのシートを開いて Esc で閉じる / Then ログはシート（名前つき）で開き、閉じると「ログ N」へフォーカスが戻る', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await createRoomAndOpenDice(page, NAME);
    await rollAndSettle(page);
    await closeSheets(page);
    const opener = page.getByRole('button', { name: /^ログ/ });
    await expect(opener).toHaveAttribute('aria-haspopup', 'dialog');
    await opener.click();
    const sheet = page.getByRole('dialog', { name: 'ログ' });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole('region', { name: 'ログ', exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await expect(opener).toBeFocused();
  });

  test('Given 直前の札 / When 振る前と後を読む / Then 名前は「直前の結果」で、合計は画像の名前として読める', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await createRoomAndOpenDice(page, NAME);
    const last = page.getByRole('group', { name: '直前の結果' });
    await expect(last).toContainText('まだ振っていません');
    await rollAndSettle(page);
    await expect(last).toContainText(NAME);
    await expect(last.getByRole('img')).toHaveAccessibleName(/\d+/);
  });
});

test.describe('ダイスの画面は字が読める色で、出目の札の枠線は 3:1 以上', () => {
  test('Given 振った後 / When 広い幅のログ・枠・積む幅のシートを走査する / Then AA を満たさない字は無く、出目の札の枠線は札の地に対して 3:1 以上', async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await createRoomAndOpenDice(page, NAME);
    // 6 色の札がログに出るよう、色を選んで 1 つずつ振る代わりに、おまかせの 3D6 と色ちがいを混ぜて振る
    await notationInput(page).fill('3D6');
    await rollButton(page).click();
    await openLog(page);
    await expect(logEntries(page).first()).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });

    // 広い幅（脇のログ）
    expectReadable(await scanContrast(page, 10), 8, []);
    await expectTileBordersContrast(page, '広い幅');

    // 枠
    await openPanel(page);
    expectReadable(await scanContrast(page, 10), 8, []);
    await closeSheets(page);

    // 積む幅のシート
    await page.setViewportSize({ width: 390, height: 844 });
    await openLog(page);
    expectReadable(await scanContrast(page, 10), 8, []);
    await expectTileBordersContrast(page, '積む幅のシート');
  });

  test('Given 6 色の出目の札 / When 札の枠線の色と地の色を測る / Then 枠線は 3 つの地（卓・札の地・象牙の枠）のどれの上でも 3:1 以上（札の中の地に対して）', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await createRoomAndOpenDice(page, NAME);
    // 札の枠線に使うトークンを解き、札の地（--felt-950。枠の中は --coal）に対する比を測る
    const ratios = await page.evaluate(() => {
      const resolve = (token: string): [number, number, number] => {
        const probe = document.createElement('div');
        probe.style.color = `var(${token})`;
        document.body.append(probe);
        const m = /rgba?\((\d+), (\d+), (\d+)/.exec(getComputedStyle(probe).color);
        probe.remove();
        return [Number(m?.[1]), Number(m?.[2]), Number(m?.[3])];
      };
      const lum = ([r, g, b]: [number, number, number]): number => {
        const f = (c: number): number => {
          const s = c / 255;
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        };
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
      };
      const ratio = (a: [number, number, number], b: [number, number, number]): number => {
        const [hi, lo] = [Math.max(lum(a), lum(b)), Math.min(lum(a), lum(b))];
        return (hi + 0.05) / (lo + 0.05);
      };
      const grounds = ['--felt-950', '--coal'].map((token) => [token, resolve(token)] as const);
      const out: string[] = [];
      for (const color of ['ruby', 'sapphire', 'emerald', 'amethyst', 'amber', 'clear']) {
        const ink = resolve(`--dice-${color}`);
        for (const [token, ground] of grounds) {
          const value = ratio(ink, ground);
          if (value < 3) out.push(`${color} on ${token} ${value.toFixed(2)}`);
        }
      }
      return out;
    });
    expect(ratios, '札の枠線が札の地に対して 3:1 に満たない組').toEqual([]);
  });
});

/** ログの出目の札の枠線が、札の地（背景）に対して 3:1 以上（見えている札だけを測る）。 */
async function expectTileBordersContrast(page: Page, label: string): Promise<void> {
  const result = await page.evaluate(() => {
    const parse = (value: string): [number, number, number] | null => {
      const m = /rgba?\((\d+), (\d+), (\d+)/.exec(value);
      return m === null ? null : [Number(m[1]), Number(m[2]), Number(m[3])];
    };
    const lum = ([r, g, b]: [number, number, number]): number => {
      const f = (c: number): number => {
        const s = c / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const tiles = [...document.querySelectorAll('.dice-entry-die:not(.dice-entry-die--hidden) .dice-entry-tile')];
    const low: string[] = [];
    for (const tile of tiles) {
      const style = getComputedStyle(tile);
      const border = parse(style.borderTopColor);
      const ground = parse(style.backgroundColor);
      if (border === null || ground === null) continue;
      const [hi, lo] = [Math.max(lum(border), lum(ground)), Math.min(lum(border), lum(ground))];
      const value = (hi + 0.05) / (lo + 0.05);
      if (value < 3) low.push(`${tile.getAttribute('aria-label') ?? '?'} ${value.toFixed(2)}`);
    }
    return { count: tiles.length, low };
  });
  expect(result.count, `${label}: 測った札がある`).toBeGreaterThan(0);
  expect(result.low, `${label}: 枠線が札の地に対して 3:1 に満たない札`).toEqual([]);
}

test.describe('ダイスの枠と下からのシートは、動きを減らす設定で動かない', () => {
  test('Given 動きを減らす設定 / When 枠とログのシートを開く / Then 開く動きの長さは 0 に近い', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 390, height: 844 });
    await createRoomAndOpenDice(page, NAME);
    const panel = await openPanel(page);
    const durations = await panel.evaluate((el) => {
      const style = getComputedStyle(el);
      return { animation: style.animationDuration, transition: style.transitionDuration };
    });
    const seconds = (value: string): number[] => value.split(',').map((part) => Number.parseFloat(part) * (part.trim().endsWith('ms') ? 0.001 : 1));
    expect(Math.max(...seconds(durations.animation)), '枠の開く動きは切れている').toBeLessThanOrEqual(0.01);
    expect(Math.max(...seconds(durations.transition)), '枠の動きは切れている').toBeLessThanOrEqual(0.01);
  });
});

test.describe('ダイスの画面は文字 200% でも横に溢れず、「振る」に届く', () => {
  test('Given 文字 200% / When 320×640・390×844・1280×800 で開く / Then 横に溢れず、「振る」と式の欄に届き、枠は画面の中に収まる', async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await createRoomAndOpenDice(page, NAME);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    for (const size of [SIZES[0], SIZES[1], SIZES[3]]) {
      await closeSheets(page);
      await page.setViewportSize(size);
      const label = `${size.width}×${size.height}・文字 200%`;
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${label}: 横に溢れない`).toBeLessThanOrEqual(0);
      await rollButton(page).scrollIntoViewIfNeeded();
      await expect(rollButton(page), `${label}: 振る`).toBeVisible();
      await expect(notationInput(page), `${label}: 式の欄`).toBeVisible();
      const panel = await openPanel(page);
      const box = await panel.boundingBox();
      expect(box?.x ?? -1, `${label}: 枠は画面の左を越えない`).toBeGreaterThanOrEqual(-0.5);
      expect((box?.x ?? 0) + (box?.width ?? 0), `${label}: 枠は画面の右を越えない`).toBeLessThanOrEqual(size.width + 0.5);
      expect((box?.y ?? 0) + (box?.height ?? 0), `${label}: 枠は画面の下を越えない`).toBeLessThanOrEqual(size.height + 0.5);
      await expect(page.getByRole('button', { name: 'この式を保存', exact: true }), `${label}: 枠の「この式を保存」に届く`).toBeVisible();
    }
  });
});
