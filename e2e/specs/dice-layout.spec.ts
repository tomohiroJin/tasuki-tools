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
import { closeSheets, settleRailLayout, createRoomAndOpenDice, createRoomAndOpenNumbersDice, logEntries, notationInput, openLog, openPanel, roll, rollButton, secretCheckbox, showPatterns } from '../support/dice';
import { contrastRatio, parseColor, relativeLuminance, type Rgba } from '../support/contrast';
import { SETTLE_TIMEOUT_MS } from '../support/dice-result';
import { expectNumbersOnly, loseLiveWebglContext, settleStageFirstPaint, stageRoot, trackWebglContexts, visibleBoard } from '../support/dice-stage';

const NAME = 'e2e-layout';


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

/** 幅を替えた直後は、手元の段組み（広い幅のタブ・積む幅の札と「ログ N」）が React で描き直されるまで古いまま。描き直った後で測る */
async function settleLayout(page: Page, width: number): Promise<void> {
  const tabs = page.locator('.dice-tabs');
  if (width >= 1024) await expect(tabs).toHaveCount(1, { timeout: SETTLE_TIMEOUT_MS });
  else await expect(tabs).toHaveCount(0, { timeout: SETTLE_TIMEOUT_MS });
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
      await settleLayout(page, size.width);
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
      await settleLayout(page, size.width);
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
      // 開いている間も測る（狭い幅では枠が盤に重なる。盤の箱そのものの位置と大きさは動かない）
      expect(await boardBox(page), `${key}: 枠を開いている間も盤の箱は同じ`).toEqual(empty.get(key));
      await closeSheets(page);
      expect(await boardBox(page), `${key}: 枠を開いて閉じても盤の箱は同じ`).toEqual(empty.get(key));
    }
  });
});

/**
 * @requirements #856（札とログの試験を、数字の盤で流す前提）
 *
 * 札の並び・ログ・入力の帯を測る試験は、速い数字の盤で流す（`createRoomAndOpenNumbersDice`）。3D の盤でも同じ配置であることを、ここで見張る。
 * 同じルーム・同じ出目のまま、3D の盤で全部の大きさを測り、WebGL の文脈を落として数字の盤にしてからもう一度測る。比べるのは、盤の区画と、
 * 盤の中を除く全部の要素の、箱・色・端を薄く消すマスク・`data-*` の印（送る領域など）。大きさ・文字の大きさ・状態（振る前・ログ・書き出しの知らせ）は、
 * 数字の盤で流す試験が使うものをそろえる（試験を移す・大きさを足すときは、ここにも足す）。
 */
test.describe('盤の描き方が変わっても、盤の外の配置は変わらない', () => {
  /** 盤の区画の中を除く、全部の要素の箱と見た目（区画そのものは含む） */
  const looksOutsideBoard = (page: Page): Promise<string[]> =>
    page.evaluate(() =>
      [...document.body.querySelectorAll('*')]
        .filter((el) => el.closest('.dice-stage-area') === null || el.classList.contains('dice-stage-area'))
        .map((el) => {
          const { x, y, width, height } = el.getBoundingClientRect();
          const style = getComputedStyle(el);
          const look = `字 ${style.color}・地 ${style.backgroundColor}・縁 ${style.borderTopColor}・マスク ${style.maskImage}`;
          const marks = el instanceof HTMLElement ? JSON.stringify(el.dataset) : '';
          return `${el.tagName}.${el.getAttribute('class') ?? ''} ${[x, y, width, height].map((v) => v.toFixed(1)).join(' ')}（中身の高さ ${String(el.scrollHeight)}・${look}・印 ${marks}）`;
        }),
    );

  const LOW_WIDE = { width: 1024, height: 640 };
  const LAPTOP = { width: 1366, height: 768 };
  /** 1280 の 588〜624・1164〜1236 は、ログの送る形（中ほど・一覧）が替わる高さの近く */
  const CASES = [
    { state: '振る前', rolled: false, sizes: [[100, [...SIZES, LOW_WIDE]], [200, [...SIZES, LOW_WIDE, { width: 1280, height: 640 }]]] },
    { state: '振った後・文字 100%・150%', rolled: true, sizes: [[100, [...SIZES, LOW_WIDE, LAPTOP, { width: 1024, height: 700 }, { width: 1280, height: 588 }, { width: 1280, height: 612 }]], [150, [LOW_WIDE, LAPTOP, SIZES[5]]]] },
    { state: '振った後・文字 200%', rolled: true, sizes: [[200, [...SIZES, LOW_WIDE, LAPTOP, { width: 1280, height: 1164 }, { width: 1280, height: 1212 }]]] },
  ] as const;

  for (const { state, rolled, sizes } of CASES) {
    test(`Given ${state} / When 札${rolled ? '・ログ・書き出しの知らせ' : ''}を、3D の盤と数字の盤で測る / Then 盤の外の要素の箱と見た目は全部同じ`, async ({ page }) => {
      test.setTimeout(180_000);
      await page.setViewportSize({ width: 1280, height: 800 });
      await trackWebglContexts(page);
      await createRoomAndOpenDice(page, NAME);
      if (rolled) {
        for (const notation of ['1D20', '2D6', '3D6']) {
          await roll(page, notation);
          await expect(rollButton(page)).toBeEnabled({ timeout: SETTLE_TIMEOUT_MS });
        }
        await openLog(page);
        await expect(logEntries(page)).toHaveCount(3, { timeout: SETTLE_TIMEOUT_MS });
      }

      const measureAll = async (): Promise<Map<string, string[]>> => {
        const out = new Map<string, string[]>();
        const measure = async (label: string): Promise<void> => {
          await page.evaluate(() => window.scrollTo(0, 0));
          out.set(label, await settledRead(page, looksOutsideBoard));
        };
        for (const [scale, list] of sizes) {
          await page.evaluate((v) => {
            document.documentElement.style.fontSize = `${String(v)}%`;
          }, scale);
          for (const size of list) {
            const label = `${String(size.width)}×${String(size.height)}・文字 ${String(scale)}%`;
            await closeSheets(page);
            await page.setViewportSize(size);
            await settleLayout(page, size.width);
            await showPatterns(page);
            await measure(`${label}・札`);
            if (!rolled) continue;
            await openLog(page);
            await measure(`${label}・ログ`);
            // 書き出しの知らせを見る試験は、広い幅だけ
            if (size.width < 1024) continue;
            const download = page.waitForEvent('download');
            await page.getByRole('button', { name: 'CSV で保存' }).click();
            await download;
            await expect(page.locator('.dice-log-export-status')).toHaveText('保存しました');
            await measure(`${label}・知らせ`);
          }
        }
        return out;
      };
      await expect(stageRoot(page), '3D の盤で測る').toHaveCount(1);
      const stage3d = await measureAll();
      await expect(stageRoot(page), '測り終えるまで 3D の盤').toHaveCount(1);
      await closeSheets(page);
      await loseLiveWebglContext(page);
      await expectNumbersOnly(page);
      const numbers = await measureAll();
      for (const [label, looks] of stage3d) {
        expect(looks.length, `${label}: 測った要素がある`).toBeGreaterThan(30);
        expect(numbers.get(label), `${label}: 数字の盤でも盤の外の箱と見た目は同じ`).toEqual(looks);
      }
    });
  }

  /** 続けて 3 回同じになるまで読む（幅を替えた後のログの測り直し・シートの開く動きの途中を読まない）。 */
  async function settledRead(page: Page, read: (page: Page) => Promise<string[]>): Promise<string[]> {
    let last = await read(page);
    let same = 0;
    await expect
      .poll(
        async () => {
          const now = await read(page);
          same = JSON.stringify(now) === JSON.stringify(last) ? same + 1 : 0;
          last = now;
          return same;
        },
        { message: '盤の外の配置が落ち着く', timeout: SETTLE_TIMEOUT_MS, intervals: [50] },
      )
      .toBeGreaterThanOrEqual(2);
    return last;
  }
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
    await createRoomAndOpenNumbersDice(page, NAME);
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
    await createRoomAndOpenNumbersDice(page, NAME);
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
    await createRoomAndOpenNumbersDice(page, NAME);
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
    await createRoomAndOpenNumbersDice(page, NAME);
    // 札の枠線に使うトークンを解き、札の地（--felt-950。枠の中は --coal）に対する比を測る
    const INKS = ['ruby', 'sapphire', 'emerald', 'amethyst', 'amber', 'clear'].map((color) => `--dice-${color}`);
    const GROUNDS = ['--felt-950', '--coal'];
    const colors = await page.evaluate((tokens) => {
      return tokens.map((token) => {
        const probe = document.createElement('div');
        probe.style.color = `var(${token})`;
        document.body.append(probe);
        const { color } = getComputedStyle(probe);
        probe.remove();
        return [token, color] as const;
      });
    }, [...INKS, ...GROUNDS]);
    const colorOf = new Map(colors.map(([token, css]) => [token, solidColor(css, token)] as const));
    const low: string[] = [];
    for (const ink of INKS) {
      for (const ground of GROUNDS) {
        const value = contrastRatio(colorOf.get(ink)!, colorOf.get(ground)!);
        if (value < 3) low.push(`${ink} on ${ground} ${value.toFixed(2)}`);
      }
    }
    expect(low, '札の枠線が札の地に対して 3:1 に満たない組').toEqual([]);
  });
});

/** ブラウザから読んだ色を解く。読めない・透けている色は、比を計算できないので落とす。 */
function solidColor(css: string, label: string): Rgba {
  const color = parseColor(css);
  if (color === null || color.a !== 1) throw new Error(`${label}: 不透明の色として読めない（${css}）`);
  return color;
}

/** ログの出目の札の枠線が、札の地（背景）に対して 3:1 以上（見えている札だけを測る）。 */
async function expectTileBordersContrast(page: Page, label: string): Promise<void> {
  const tiles = await page.locator('.dice-entry-die:not(.dice-entry-die--hidden) .dice-entry-tile').evaluateAll((els) =>
    els.map((el) => {
      const style = getComputedStyle(el);
      return { name: el.getAttribute('aria-label') ?? '?', border: style.borderTopColor, ground: style.backgroundColor };
    }),
  );
  expect(tiles.length, `${label}: 測った札がある`).toBeGreaterThan(0);
  const low = tiles
    .map((tile) => ({ name: tile.name, value: contrastRatio(solidColor(tile.border, tile.name), solidColor(tile.ground, tile.name)) }))
    .filter((tile) => tile.value < 3)
    .map((tile) => `${tile.name} ${tile.value.toFixed(2)}`);
  expect(low, `${label}: 枠線が札の地に対して 3:1 に満たない札`).toEqual([]);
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
      // 64rem の境をまたぐと、手元の作り（広い幅のタブ・積む幅のシート）が React で描き直されるまで古いまま。追いついてから測る
      await settleRailLayout(page);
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

/**
 * @requirements #769 レビュー 1 回目 1（広い幅でもログが流し読みできる）
 *
 * 1 行は「誰が・何を振って・いくつ出たか」を 2 段で読める高さに詰め、書き出しのボタンは見出しの行（一覧の外・一覧の上。#763）に置く。
 * 4 回振ってログを開き、領域の中で全体が見える行を数える。
 */
test.describe('ダイスのログは広い幅でも流し読みできる', () => {
  /**
   * 利用者の決め（2026-12-12）: 見出しの行（書き出しの 44px のボタン 2 つ（コピー・CSV）を一覧の上に置く・#763）を保つので、低い画面は 1 行とする。
   * 画面の高さ 700px 以上は全体が見える行が 2 行以上（1920 は 4 行）、700px 未満は 1 行以上で、送ると続きの行が読める。
   * 行は「その時に送る側」（送る形の中ほど、そうでなければ一覧）の見える範囲で数える（送る形では一覧は送らず、一覧の箱だけで数えると全部が見えて見える）。
   */
  const LOG_SIZES = [
    { width: 1024, height: 640, rows: 1 },
    { width: 1280, height: 800, rows: 2 },
    { width: 1366, height: 650, rows: 1 },
    { width: 1920, height: 1080, rows: 4 },
  ] as const;

  test('Given 4 回振った / When 広い幅でログを開く / Then 画面の高さ 700px 以上は全体が見える行が 2 行以上（1920 は 4 行）、未満は 1 行以上で送ると続きが読め、書き出しは見出しの行（一覧の外・一覧の上）にある', async ({ page }) => {
    test.setTimeout(150_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await createRoomAndOpenNumbersDice(page, NAME);
    for (const notation of ['1D20', '2D6', '1D20', '1D20']) {
      await roll(page, notation);
      await expect(rollButton(page)).toBeEnabled({ timeout: SETTLE_TIMEOUT_MS });
      await page.waitForTimeout(500);
    }
    await openLog(page);
    await expect(logEntries(page)).toHaveCount(4, { timeout: SETTLE_TIMEOUT_MS });

    // 文字 100% と 200%。200% では見出しの行（44px のボタンの段）が中ほどの高さをほぼ埋めるので、開いた時に先頭の行が見える位置へ送る（#769 レビュー 8 回目 3）。
    // 高さ 700 以上は 1 行以上、未満は 1 行以上で送ると続きが読める。200% の行は 2 倍の高さになる
    for (const scale of [100, 200] as const) {
    await page.evaluate((v) => {
      document.documentElement.style.fontSize = `${String(v)}%`;
    }, scale);
    for (const size of LOG_SIZES) {
      await page.setViewportSize({ width: size.width, height: size.height });
      await settleLayout(page, size.width);
      // 開いた時の状態を測る（別のタブから開き直す。前の大きさで送った位置を持ち越さない）
      await showPatterns(page);
      await openLog(page);
      await expect(logEntries(page)).toHaveCount(4, { timeout: SETTLE_TIMEOUT_MS });
      await settleLogScroll(page);
      await page.evaluate(() => window.scrollTo(0, 0));
      const label = `${size.width}×${size.height}・文字 ${scale}%`;
      const read = (toEnd: boolean) =>
        page.evaluate((sendToEnd) => {
          const panelEl = document.querySelector<HTMLElement>('.dice-rail-panel');
          const listEl = document.querySelector<HTMLElement>('.dice-log-scroll');
          // その時に送る側（送る形の中ほど、そうでなければ一覧）
          const host = panelEl?.dataset.logScroll === 'mid' ? panelEl : listEl;
          if (host === null || host === undefined) throw new Error('送る領域が無い');
          if (sendToEnd) host.scrollTop = host.scrollHeight;
          const h = host.getBoundingClientRect();
          const rows = [...document.querySelectorAll('.dice-log-scroll .dice-entry')].map((row) => row.getBoundingClientRect());
          const inHost = rows.map((r) => r.top >= h.top - 0.5 && r.bottom <= h.bottom + 0.5);
          const list = listEl?.getBoundingClientRect();
          const head = document.querySelector('.dice-log-head')?.getBoundingClientRect();
          return {
            host: host === panelEl ? 'mid' : 'list',
            fully: inHost.filter(Boolean).length,
            lastFully: inHost[inHost.length - 1] === true,
            firstFully: inHost[0] === true,
            rowHeights: rows.map((r) => Math.round(r.height)),
            headBottom: head?.bottom ?? -1,
            listTop: list?.top ?? -1,
            inside: document.querySelector('.dice-log-scroll .dice-log-export') !== null,
          };
        }, toEnd);
      const top = await read(false);
      test.info().annotations.push({ type: 'log', description: `${label}: 送る側 ${top.host}・見える行 ${top.fully}（行の高さ ${top.rowHeights.join('/')}）` });
      // 約束は「中ほどの高さに収まる行なら、開いた時に 1 行は全体が見える」。出目が 2 個以上の行（200% で 237px）が中ほど（197〜200px）より高いときは、
      // 全体が見える行は 0 行になる（5 回目に受け入れた「中ほどより高い行」の限界と同じ。最新の行は出目 1 個の行にして測っている。#769 レビュー 9 回目）
      expect(top.fully, `${label}: 全体が見えるログの行（送る側の見える範囲）`).toBeGreaterThanOrEqual(scale === 100 ? size.rows : 1);
      expect(Math.max(...top.rowHeights), `${label}: 1 行は 2 段で読める高さ（出目が複数の行でも 130px 以内。字が 200% なら 2 倍）`).toBeLessThanOrEqual((130 * scale) / 100);
      expect(top.inside, `${label}: 書き出しは一覧の領域の外`).toBe(false);
      expect(top.listTop, `${label}: 書き出しは見出しの行にあり、一覧の上`).toBeGreaterThanOrEqual(top.headBottom - 0.5);
      // 開いた時に中ほどを先頭の行まで送って見出しの行が上に隠れた（scrollTop が 0 でない）なら、上端が薄く消えて続きを示す。上端へ送り戻すと消える（#769 レビュー 9 回目 3）
      const above = await page.evaluate(() => {
        const panel = document.querySelector<HTMLElement>('.dice-rail-panel');
        if (panel === null) return null;
        const before = { scrollTop: panel.scrollTop, mark: panel.dataset.moreAbove ?? '-', shadow: getComputedStyle(panel).borderTopColor };
        panel.scrollTop = 0;
        return { ...before, scrollHeight: panel.scrollHeight, clientHeight: panel.clientHeight, host: panel.dataset.logScroll ?? '-' };
      });
      if (above !== null && above.host === 'mid' && above.scrollTop > 1) {
        expect(above.mark, `${label}: 見出しの行が上に隠れたら、上に続きの印`).toBe('true');
        expect(above.shadow, `${label}: 上端に線（枠線の色が透明でない。字にかからない帯の内）`).not.toBe('rgba(0, 0, 0, 0)');
        await expect.poll(() => page.evaluate(() => document.querySelector<HTMLElement>('.dice-rail-panel')?.dataset.moreAbove), { message: `${label}: 先頭へ送り戻すと印が消える` }).toBe('false');
      }
      if (size.height < 700) {
        // 低い画面は 1 行でよいが、送ると続き（最後の行）が丸ごと読める
        const end = await read(true);
        expect(end.lastFully, `${label}: 末尾まで送ると最後の行が丸ごと読める`).toBe(true);
      }
    }
    }
  });
});

/**
 * @requirements #769 レビュー 10 回目 1（上の続きの印は、見せた先頭の行の名前と式・フォーカスしたボタンの字にかからない）
 *
 * 開いた時に中ほどを先頭の行まで送ると、見出しの行が上に隠れる。その印が上端の薄い消え（2.5rem）だと、先頭の行の名前（上端から 12〜16px）が
 * 不透明度 0.2〜0.8 に薄くなっていた。字の範囲が、印の帯（中ほどの上端から MARK_BAND_PX）の外にあることと、上端を薄く消すマスクを持たないことを測る。
 */
test.describe('上に続きがある印は、字にかからない', () => {
  const MARK_BAND_PX = 8;
  const SIZES = [
    { width: 1024, height: 640 },
    { width: 1366, height: 768 },
    { width: 1920, height: 1080 },
  ] as const;

  /** 上端を薄く消すマスク（先頭の色が透明の線形グラデーション）を持つか。 */
  const fadesTop = (mask: string): boolean => /^linear-gradient\(\s*(?:to bottom,\s*|180deg,\s*)?(?:transparent|rgba\([^)]*,\s*0\))/.test(mask);

  test('Given 4 回振ったログ / When 文字 100%・150%・200% の広い 3 つで開く / Then 先頭の行の名前と式の字、Tab と Shift+Tab でフォーカスした見出しの行のどのボタンの字も、印の帯の外にあり、上端を薄く消さない', async ({ page }) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await createRoomAndOpenNumbersDice(page, NAME);
    for (const notation of ['1D20', '2D6', '1D20', '1D20']) {
      await roll(page, notation);
      await expect(rollButton(page)).toBeEnabled({ timeout: SETTLE_TIMEOUT_MS });
      await page.waitForTimeout(500);
    }
    let measured = 0;
    for (const scale of [100, 150, 200] as const) {
      await page.evaluate((v) => {
        document.documentElement.style.fontSize = `${String(v)}%`;
      }, scale);
      for (const size of SIZES) {
        await page.setViewportSize(size);
        await settleLayout(page, size.width);
        await showPatterns(page);
        await openLog(page);
        await expect(logEntries(page)).toHaveCount(4, { timeout: SETTLE_TIMEOUT_MS });
        await settleLogScroll(page);
        await page.evaluate(() => window.scrollTo(0, 0));
        const label = `${size.width}×${size.height}・文字 ${scale}%`;
        const open = await page.evaluate(() => {
          const panel = document.querySelector<HTMLElement>('.dice-rail-panel');
          if (panel === null) return null;
          const p = panel.getBoundingClientRect();
          const head = document.querySelector<HTMLElement>('.dice-log-scroll .dice-entry-head');
          const range = (el: Element | null): number | null => {
            if (el === null) return null;
            const r = document.createRange();
            r.selectNodeContents(el);
            const rects = [...r.getClientRects()];
            return rects.length === 0 ? null : Math.min(...rects.map((x) => x.top));
          };
          return {
            above: panel.dataset.moreAbove ?? '-',
            scrollTop: panel.scrollTop,
            mask: getComputedStyle(panel).maskImage,
            nameTop: range(head) === null ? null : range(head)! - p.top,
            exprTop: range(head?.querySelector('.dice-entry-expr') ?? null) === null ? null : range(head?.querySelector('.dice-entry-expr') ?? null)! - p.top,
          };
        });
        expect(open, `${label}: 中ほどがある`).not.toBeNull();
        expect(fadesTop(open!.mask), `${label}: 上端を薄く消すマスクを持たない（${open!.mask}）`).toBe(false);
        if (open!.above === 'true') {
          measured += 1;
          expect(open!.nameTop, `${label}: 先頭の行の名前の字が印の帯の外`).toBeGreaterThanOrEqual(MARK_BAND_PX);
          expect(open!.exprTop, `${label}: 先頭の行の式の字が印の帯の外`).toBeGreaterThanOrEqual(MARK_BAND_PX);
          // 見出しの行のボタンを順にたどる（送る形の中ほどは、中ほど自身が先のキーの停止点。Tab で切り替え・リセット・書き出しの全部を通り、Shift+Tab で 1 つ戻る）。
          // フォーカスしたボタンが見える所へ送られても、ボタンの字が印の帯の外にある
          await page.getByRole('tab', { name: /^ログ/ }).focus();
          await tabToLogScroll(page);
          for (const [key, expected] of [
            ['Tab', '全員'],
            ['Tab', '自分'],
            ['Tab', 'リセット'],
            ['Tab', 'Markdown でコピー'],
            ['Tab', 'CSV で保存'],
            ['Shift+Tab', 'Markdown でコピー'],
          ] as const) {
            await page.keyboard.press(key);
            const button = await page.evaluate(() => {
              const el = document.activeElement;
              const panel = document.querySelector<HTMLElement>('.dice-rail-panel');
              if (!(el instanceof HTMLButtonElement) || panel === null || el.closest('.dice-log-head') === null) return { found: false, top: 0, mask: '', name: `${el?.tagName ?? '-'}.${el?.className ?? ''}` };
              const r = document.createRange();
              r.selectNodeContents(el);
              const top = Math.min(...[...r.getClientRects()].map((x) => x.top));
              return { found: true, top: top - panel.getBoundingClientRect().top, mask: getComputedStyle(panel).maskImage, name: el.textContent?.trim() ?? '' };
            });
            expect(button.found, `${label}: ${key} でフォーカスが見出しの行のボタンへ動く（今: ${button.name}）`).toBe(true);
            expect(button.name, `${label}: ${key} でフォーカスが動く順`).toBe(expected);
            expect(button.top, `${label}: ${key} で「${expected}」にフォーカスした字が印の帯の外`).toBeGreaterThanOrEqual(MARK_BAND_PX);
            expect(fadesTop(button.mask), `${label}: ${key} でボタンにフォーカスした時も上端を薄く消さない`).toBe(false);
          }
        }
      }
    }
    // 測る対象が空振りしていない（200% は開いた時に上へ隠れる）
    expect(measured, '上に続きの印が出た組の数').toBeGreaterThan(0);
  });
});

/**
 * @requirements #769 レビュー 1 回目 2（強制カラーでも、どちらのタブが選ばれているか分かる）
 *
 * 選ばれていない側は線そのものを描かない（透明の線は、強制カラーでは文字色に塗られて両方が同じ太い線に見える）。
 * 「伏せて振る」のつまみも、オンとオフで形（縁・チェックの印）が違う。
 */
test.describe('ダイスの選択の印は、強制カラーでも形で分かる', () => {
  for (const forcedColors of ['none', 'active'] as const) {
    test(`Given 強制カラー ${forcedColors} / When タブとつまみを見る / Then 選ばれたタブだけが下線を持ち、つまみはオンで縁とチェックの印が出る`, async ({ page }) => {
      await page.emulateMedia({ forcedColors });
      await page.setViewportSize({ width: 1280, height: 800 });
      await createRoomAndOpenNumbersDice(page, NAME);
      const tabs = page.getByRole('tablist').getByRole('tab');
      const lines = async (): Promise<Array<{ style: string; width: number; selected: string | null }>> =>
        tabs.evaluateAll((els) =>
          els.map((el) => {
            const cs = getComputedStyle(el);
            return { style: cs.borderBottomStyle, width: parseFloat(cs.borderBottomWidth), selected: el.getAttribute('aria-selected') };
          }),
        );
      for (const select of ['パターン', 'ログ']) {
        await page.getByRole('tab', { name: new RegExp(`^${select}`) }).click();
        const read = await lines();
        const chosen = read.filter((t) => t.selected === 'true');
        const others = read.filter((t) => t.selected !== 'true');
        expect(chosen, `${select}: 選ばれた側は 1 つ`).toHaveLength(1);
        expect(chosen[0]?.style, `${select}: 選ばれた側は線を描く`).toBe('solid');
        expect(chosen[0]?.width, `${select}: 選ばれた側の線の太さ`).toBeGreaterThan(0);
        for (const other of others) {
          expect(other.style, `${select}: 選ばれていない側は線そのものを描かない`).toBe('none');
          expect(other.width, `${select}: 選ばれていない側の線の太さ`).toBe(0);
        }
      }
      // つまみ: オフとオンで、札の縁とチェックの印の有無が違う
      const mark = async () =>
        page.locator('.dice-secret').evaluate((el) => ({
          border: getComputedStyle(el).borderTopStyle,
          check: getComputedStyle(el, '::after').display,
        }));
      expect(await mark(), 'オフ: 縁もチェックの印も無い').toEqual({ border: 'none', check: 'none' });
      await secretCheckbox(page).check();
      expect(await mark(), 'オン: 縁とチェックの印が出る').toEqual({ border: 'solid', check: 'block' });
      await expect(secretCheckbox(page)).toBeChecked();
    });
  }
});

/**
 * @requirements #769 レビュー 1 回目 3（幅をまたいでも「ログ N」が効く）
 */
test.describe('幅をまたいだ後も、ログのシートを開ける', () => {
  test('Given 積む幅でシートを開いたまま / When 広い幅へ → 積む幅へ戻る / Then 「ログ N」を押すとまた開く（768↔1024 も）', async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await createRoomAndOpenNumbersDice(page, NAME);
    await roll(page, '1D6');
    await expect(rollButton(page)).toBeEnabled({ timeout: SETTLE_TIMEOUT_MS });
    for (const [narrow, wide] of [
      [390, 1280],
      [768, 1024],
    ] as const) {
      await page.setViewportSize({ width: narrow, height: 844 });
      await settleRailLayout(page);
      await page.getByRole('button', { name: /^ログ/ }).click();
      await expect(page.getByRole('dialog', { name: 'ログ' }), `${narrow}: 開く`).toBeVisible();
      await page.setViewportSize({ width: wide, height: 800 });
      await settleRailLayout(page);
      await expect(page.getByRole('tab', { name: /^ログ/ }), `${wide}: タブになる`).toBeVisible();
      await page.setViewportSize({ width: narrow, height: 844 });
      // 作りが追いつく前は古い（広い幅の）作りで、シートの `<dialog>` が無いので `toBeHidden` が恒真になる。追いついてから確かめる。
      // ただし開いた状態が閉じに戻らない欠陥（変異 5295）でも、描き直した `<dialog>` には showModal が呼ばれず、この行は通る。
      // その欠陥を見分けるのは、次の「もう一度開く」（開いたままの状態では押しても開かない）
      await settleRailLayout(page);
      await expect(page.getByRole('dialog', { name: 'ログ' }), `${narrow} に戻った: 閉じた状態から`).toBeHidden();
      await page.getByRole('button', { name: /^ログ/ }).click();
      await expect(page.getByRole('dialog', { name: 'ログ' }), `${narrow} に戻った: もう一度開く`).toBeVisible();
      await closeSheets(page);
    }
  });
});

/**
 * @requirements #769 レビュー 1 回目 4（別のタブで保存しても、先に保存したパターンは消えない）
 */
test.describe('2 つのタブで保存したパターンは、両方が残る', () => {
  test('Given 同じ端末の 2 つのタブ / When 両方が別のパターンを保存 / Then 端末には両方が残り、片方の画面に他方の保存が映る', async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await createRoomAndOpenDice(page, NAME);
    const other = await page.context().newPage();
    await other.setViewportSize({ width: 1280, height: 800 });
    await other.goto(page.url());
    await settleStageFirstPaint(other);
    await expect(notationInput(other)).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });

    const save = async (target: Page, name: string, notation: string): Promise<void> => {
      await notationInput(target).fill(notation);
      const panel = await openPanel(target);
      await panel.getByLabel('名前（なくてもよい）').fill(name);
      await panel.getByRole('button', { name: 'この式を保存', exact: true }).click();
      await expect(panel.getByRole('status')).toHaveText('保存しました');
      await closeSheets(target);
    };
    // 先にこのタブが保存し、読み込み済みの別のタブが次に保存する（別のタブの画面の一覧には、先の保存がまだ無い）
    await save(page, '先のタブ', '1D8');
    await save(other, '後のタブ', '1D12');

    const stored = await page.evaluate(() => (JSON.parse(localStorage.getItem('tasuki.dice.patterns') ?? '{"items":[]}') as { items: Array<{ name: string }> }).items.map((p) => p.name));
    expect(stored, '端末には両方の保存が残る').toEqual(expect.arrayContaining(['先のタブ', '後のタブ']));

    // 後のタブの画面にも、先のタブの保存が映る。先のタブの画面にも、後のタブの保存が storage イベントで映る
    await showPatterns(other);
    await expect(other.getByRole('button', { name: /先のタブ/ })).toBeVisible();
    await showPatterns(page);
    await expect(page.getByRole('button', { name: /後のタブ/ })).toBeVisible();
    await other.close();
  });
});

/**
 * @requirements #769 レビュー 1 回目 9（文字 200% でも、「振る」が最初の画面に入る）
 */
test.describe('文字 200% でも、最初の画面に「振る」と盤が見える', () => {
  test('Given 文字 200% / When 390×844・1280×800 で開く（スクロールしない） / Then 「振る」は最初の画面の中で、下端の帯は画面の 3 割以内', async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await createRoomAndOpenNumbersDice(page, NAME);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    for (const size of [SIZES[1], SIZES[3]]) {
      await closeSheets(page);
      await page.setViewportSize(size);
      // 64rem の境をまたぐと、手元の作りが React で描き直されるまで古いまま（`.dice-form` の高さも変わる）。追いついてから測る
      await settleRailLayout(page);
      await page.evaluate(() => window.scrollTo(0, 0));
      const label = `${size.width}×${size.height}・文字 200%`;
      await expect(rollButton(page), `${label}: 「振る」は最初の画面の中`).toBeInViewport({ ratio: 1 });
      const form = await page.locator('.dice-form').boundingBox();
      if (size.width < 1024) expect((form?.height ?? 0) / size.height, `${label}: 下端の帯が画面を覆いきらない`).toBeLessThanOrEqual(0.3);
      const stage = await page.locator('.dice-stage-area').boundingBox();
      expect(stage?.y ?? 9999, `${label}: 盤の上端は最初の画面の中`).toBeLessThan(size.height * 0.5);
    }
  });
});

test.describe('枠から振れなかった理由は、枠の中に出る', () => {
  test('Given 式が空のまま枠を開く / When 「この式で振る」を押す / Then 理由が枠の中に見え、枠は開いたまま（読み上げの対象は枠の中）', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await createRoomAndOpenDice(page, NAME);
    const panel = await openPanel(page);
    await panel.getByRole('button', { name: 'この式で振る' }).click();
    const reason = panel.locator('.dice-panel-error');
    await expect(reason, '理由は枠の中').toBeVisible();
    await expect(reason).not.toBeEmpty();
    expect(await reason.getAttribute('role')).toBe('status');
    await expect(panel, '枠は開いたまま').toBeVisible();
  });
});

/**
 * @requirements #769 レビュー 2 回目 1（式の欄は、打った式が全部見える幅を取る。取れないときは「振る」が次の行へ回る）
 */
test.describe('式の欄は打った式が全部見える幅を取り、「振る」は最初の画面に入る', () => {
  test('Given 320・390・768 × 文字 100%・200% / When 1D20+5 を打つ / Then 欄に式が全部入り（はみ出さない）、「振る」は最初の画面の中', async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await createRoomAndOpenNumbersDice(page, NAME);
    for (const scale of [100, 200]) {
      await page.evaluate((v) => {
        document.documentElement.style.fontSize = `${String(v)}%`;
      }, scale);
      for (const size of [SIZES[0], SIZES[1], SIZES[2]]) {
        await page.setViewportSize(size);
        await settleLayout(page, size.width);
        await page.evaluate(() => window.scrollTo(0, 0));
        await notationInput(page).fill('1D20+5');
        const label = `${size.width}×${size.height}・文字 ${scale}%`;
        const reading = await notationInput(page).evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
        expect(reading.scroll, `${label}: 式の欄に「1D20+5」が全部入る（欄 ${reading.client}px）`).toBeLessThanOrEqual(reading.client);
        await expect(rollButton(page), `${label}: 「振る」は最初の画面の中`).toBeInViewport({ ratio: 1 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${label}: 横に溢れない`).toBeLessThanOrEqual(0);
      }
    }
  });
});

/**
 * @requirements #769 レビュー 2 回目 2・3（広い幅の保存パターン: 文字 200% でも札が 1 枚丸ごと見える。札は盤より目立たない暗い面）
 */
test.describe('広い幅のパターンの札は、文字 200% でも 1 枚が丸ごと見え、盤より目立たない', () => {
  test('Given 広い幅 3 つ × 文字 100%・200% / When パターンのタブを見る / Then 1 枚目の札が一覧の中に丸ごと見える', async ({ page }) => {
    test.setTimeout(150_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await createRoomAndOpenNumbersDice(page, NAME);
    for (const scale of [100, 200]) {
      await page.evaluate((v) => {
        document.documentElement.style.fontSize = `${String(v)}%`;
      }, scale);
      for (const size of [{ width: 1024, height: 640 }, SIZES[3], SIZES[4]]) {
        await page.setViewportSize(size);
        await settleLayout(page, size.width);
        await showPatterns(page);
        await page.evaluate(() => window.scrollTo(0, 0));
        const label = `${size.width}×${size.height}・文字 ${scale}%`;
        const reading = await page.evaluate(() => {
          const list = document.querySelector('.dice-pattern-cards')?.getBoundingClientRect();
          const card = document.querySelector('.dice-pattern-card')?.getBoundingClientRect();
          return { list: list === undefined ? null : { top: list.top, bottom: list.bottom }, card: card === undefined ? null : { top: card.top, bottom: card.bottom } };
        });
        expect(reading.list, `${label}: 札の一覧がある`).not.toBeNull();
        expect(reading.card, `${label}: 札がある`).not.toBeNull();
        expect(reading.card!.top, `${label}: 1 枚目の札の上端が一覧の中`).toBeGreaterThanOrEqual(reading.list!.top - 0.5);
        expect(reading.card!.bottom, `${label}: 1 枚目の札の下端が一覧の中（一覧 ${Math.round(reading.list!.bottom - reading.list!.top)}px）`).toBeLessThanOrEqual(reading.list!.bottom + 0.5);
        expect(reading.card!.top, `${label}: 1 枚目の札が最初の画面の中`).toBeGreaterThanOrEqual(0);
        expect(reading.card!.bottom, `${label}: 1 枚目の札が最初の画面の中`).toBeLessThanOrEqual(size.height);
      }
    }
  });

  test('Given 1280×800・1920×1080 / When 札の大きさと地の色を測る / Then 札は押せる大きさ（44px）で高さを抑え、地は明るい象牙でなく暗い面（盤より先に目に入らない）で、字は 4.5:1 以上', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await createRoomAndOpenNumbersDice(page, NAME);
    for (const size of [SIZES[3], SIZES[5]]) {
      await page.setViewportSize(size);
      await settleLayout(page, size.width);
      const label = `${size.width}×${size.height}`;
      const reading = await page.evaluate(() => {
        const card = document.querySelector<HTMLElement>('.dice-pattern-card');
        if (card === null) return null;
        const style = getComputedStyle(card);
        return { height: card.getBoundingClientRect().height, ground: style.backgroundColor, ink: style.color };
      });
      expect(reading, `${label}: 札がある`).not.toBeNull();
      expect(reading!.height, `${label}: 札は押せる大きさ`).toBeGreaterThanOrEqual(44);
      expect(reading!.height, `${label}: 札の高さを抑える（象牙の面積を減らす）`).toBeLessThanOrEqual(48);
      const ground = solidColor(reading!.ground, `${label}: 札の地`);
      expect(relativeLuminance(ground), `${label}: 札の地は明るい象牙でない（暗い面）`).toBeLessThan(0.1);
      expect(contrastRatio(solidColor(reading!.ink, `${label}: 札の字`), ground), `${label}: 札の字は 4.5:1 以上`).toBeGreaterThanOrEqual(4.5);
    }
  });
});

/**
 * @requirements #769 レビュー 3 回目 2（広い幅のログのタブ: 文字 200% でも 1 行が丸ごと見え、書き出しのボタンが切れない）
 */
/** 広い幅で守る 4 つの大きさ（レビュー 4 回目 1・2）。 */
const WIDE_SIZES = [{ width: 1024, height: 640 }, SIZES[3], SIZES[4], SIZES[5]] as const;

/**
 * タブ「ログ」から Tab を押して、送る領域（送る形の中ほどか一覧）に入る。見出しの行のボタン（切り替え・「リセット」・コピー・CSV）が先にあるので、
 * 押すたびに止まった先を見て、送る領域に着くまで進める（最大 8 回）
 */
async function tabToLogScroll(page: Page): Promise<void> {
  for (let i = 0; i < 8; i += 1) {
    await page.keyboard.press('Tab');
    const arrived = await page.evaluate(() => {
      const el = document.activeElement;
      return el instanceof HTMLElement && (el.classList.contains('dice-log-scroll') || (el.classList.contains('dice-rail-panel') && el.hasAttribute('tabindex')));
    });
    if (arrived) return;
  }
  // 着かずに黙って戻らない（着かないまま測ると、別の要素を測って緑になる。#769 レビュー 8 回目 2）
  throw new Error('Tab を 8 回押しても、ログの送る領域に着かない');
}

/**
 * ログのタブの一覧の 1 行目の位置と、書き出しのボタン・知らせの位置を測る。
 * 中ほどが自分の中で送れる（`overflow: auto`）ので、ボタンの位置は、中ほどを末尾まで送った後で見る（`sent`）
 */
async function readLogTab(page: Page, send: boolean) {
  return page.evaluate((sendToEnd) => {
    const box = (el: Element | null): { top: number; bottom: number } | null => {
      if (el === null) return null;
      const r = el.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom };
    };
    const panelEl = document.querySelector<HTMLElement>('.dice-rail-panel');
    if (sendToEnd && panelEl !== null) panelEl.scrollTop = panelEl.scrollHeight;
    return {
      list: box(document.querySelector('.dice-log-scroll')),
      entry: box(document.querySelector('.dice-log-scroll .dice-entry')),
      panel: box(panelEl),
      buttons: [...document.querySelectorAll('.dice-log-take > .ui-button')].map((b) => box(b)),
      status: box(document.querySelector('.dice-log-export-status')),
      statusText: document.querySelector('.dice-log-export-status')?.textContent ?? '',
      overflow: panelEl === null ? 0 : panelEl.scrollHeight - panelEl.clientHeight,
    };
  }, send);
}

/**
 * 送る場所（中ほどが送る形か・一覧が送る形か）が落ち着くまで待つ。幅・文字の大きさを替えた後は、`useLogScroll` が測り直して印を書き直すまで
 * 1〜数フレームかかる。「中ほどが溢れるなら送る形」で、続きの印が書かれていて、2 回続けて同じ（揺れていない）状態になったら落ち着いたとみなす
 */
async function settleLogScroll(page: Page): Promise<void> {
  let previous = '';
  let stable = 0;
  await expect
    .poll(
      async () => {
        const state = await page.evaluate(async () => {
          // `useLogScroll` の測り直しは `ResizeObserver` で来る（描画の更新の中で届く）。2 コマ待ってから読む。待たないと、描画が遅い間は
          // 測り直す前の古い形（送る形になる前）を「落ち着いた」と読む（Worker で描く舞台は、GPU 側の混み方で主スレッドのコマが遅れうる。#849）
          await new Promise<void>((resolve) => {
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
          });
          const panel = document.querySelector<HTMLElement>('.dice-rail-panel');
          const list = document.querySelector<HTMLElement>('.dice-log-scroll');
          if (panel === null || list === null) return 'ログが無い';
          const mid = panel.dataset.logScroll === 'mid';
          const overflow = panel.scrollHeight - panel.clientHeight > 1;
          // 知らせが出ている間は、送る形でなくても書き出しが高くなって中ほどが溢れてよい（送る形は知らせで変わらない。レビュー 6 回目 1）
          const noticeShown = (document.querySelector('.dice-log-export-status')?.textContent ?? '') !== '';
          if (overflow && !mid && !noticeShown) return '溢れているのに送る形でない';
          const host = mid ? panel : list;
          if (host.dataset.moreBelow === undefined) return '続きの印がまだ無い';
          return `${mid ? 'mid' : 'list'}:${String(panel.clientHeight)}:${String(host.scrollHeight)}:${host.dataset.moreBelow}`;
        });
        stable = state === previous ? stable + 1 : 0;
        previous = state;
        return stable >= 2 && !/溢れ|無い|まだ/.test(state);
      },
      { message: '送る場所が落ち着く', timeout: SETTLE_TIMEOUT_MS, intervals: [100] },
    )
    .toBe(true);
}

/**
 * 送る場所と 1 行目の見え方を測る（#769 レビュー 5 回目 1）。中ほどが送る形（`data-log-scroll="mid"`）では、送る場所は中ほどの 1 つだけ
 * （一覧は送らない）。1 行目は、中ほどを送って上端を中ほどの上端に合わせた後に、**中ほどの見える範囲**で測る（一覧の箱と比べない。
 * 一覧の箱が中ほどより高いと、中ほどの外に出ていても「一覧の中」になって偽の緑になる）
 */
async function readScrollHost(page: Page) {
  return page.evaluate(() => {
    const panel = document.querySelector<HTMLElement>('.dice-rail-panel');
    const list = document.querySelector<HTMLElement>('.dice-log-scroll');
    const entry = list?.querySelector<HTMLElement>('.dice-entry') ?? null;
    if (panel === null || list === null || entry === null) return null;
    const panelOverflow = panel.scrollHeight - panel.clientHeight;
    panel.scrollTop += entry.getBoundingClientRect().top - panel.getBoundingClientRect().top;
    const p = panel.getBoundingClientRect();
    const e = entry.getBoundingClientRect();
    const l = list.getBoundingClientRect();
    return {
      mid: panel.dataset.logScroll === 'mid',
      panelOverflow,
      listOverflowY: getComputedStyle(list).overflowY,
      listSendable: list.scrollHeight - list.clientHeight,
      panelTabIndex: panel.getAttribute('tabindex'),
      listTabIndex: list.getAttribute('tabindex'),
      entryHeight: e.height,
      panelHeight: p.height,
      shown: Math.max(0, Math.min(e.bottom, p.bottom) - Math.max(e.top, p.top)),
      inList: e.top >= l.top - 0.5 && e.bottom <= l.bottom + 0.5,
    };
  });
}

/**
 * 1 行目に届くこと。中ほどが送る形は、送る場所が中ほどの 1 つで、1 行目が中ほどの見える範囲に（中ほどより高い行は中ほどいっぱいに）入る。
 * 一覧が自分で送る形（文字 100% など）は、1 行目が一覧の中に丸ごと見える
 */
async function expectFirstRowReachable(page: Page, label: string): Promise<boolean> {
  const host = await readScrollHost(page);
  expect(host, `${label}: ログの 1 行目がある`).not.toBeNull();
  const r = host!;
  if (r.panelOverflow > 1) expect(r.mid, `${label}: 中ほどが溢れるなら、中ほどが送る形（溢れ ${Math.round(r.panelOverflow)}px）`).toBe(true);
  if (r.mid) {
    expect(r.listOverflowY, `${label}: 中ほどが送る形では、一覧は送らない（送る場所は 1 つ）`).toBe('visible');
    expect(r.listSendable, `${label}: 一覧の中に送れる余りが無い`).toBeLessThanOrEqual(1);
    expect(r.panelTabIndex, `${label}: 送る中ほどがキーボードで入れる`).toBe('0');
    expect(r.listTabIndex, `${label}: 送らない一覧はキーの停止点にしない`).toBeNull();
    expect(r.shown, `${label}: 1 行目が中ほどの見える範囲に入る（行 ${Math.round(r.entryHeight)}px・中ほど ${Math.round(r.panelHeight)}px）`).toBeGreaterThanOrEqual(Math.min(r.entryHeight, r.panelHeight) - 1);
  } else {
    expect(r.inList, `${label}: 1 行目が一覧の中に丸ごと見える`).toBe(true);
    expect(r.listTabIndex, `${label}: 一覧が送る形では、一覧がキーで入れる`).toBe('0');
  }
  return r.mid;
}

test.describe('広い幅のログのタブは、文字 200% でも 1 行が丸ごと見え、書き出しのボタンが切れない', () => {
  test('Given 1 回振ったログ・広い幅 4 つ × 文字 100%・200% / When ログのタブを見る / Then 一覧に 1 行目が丸ごと見え、書き出しのボタンは（中ほどを送れば）中ほどの中に丸ごと入る', async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await createRoomAndOpenNumbersDice(page, NAME);
    await roll(page, '2D6');
    await expect(rollButton(page)).toBeEnabled({ timeout: SETTLE_TIMEOUT_MS });
    for (const scale of [100, 200]) {
      await page.evaluate((v) => {
        document.documentElement.style.fontSize = `${String(v)}%`;
      }, scale);
      for (const size of WIDE_SIZES) {
        await page.setViewportSize(size);
        await settleLayout(page, size.width);
        await openLog(page);
        await expect(logEntries(page).first()).toBeAttached({ timeout: SETTLE_TIMEOUT_MS });
        await settleLogScroll(page);
        await page.evaluate(() => window.scrollTo(0, 0));
        const label = `${size.width}×${size.height}・文字 ${scale}%`;
        const reading = await readLogTab(page, false);
        expect(reading.list, `${label}: ログの一覧がある`).not.toBeNull();
        expect(reading.entry, `${label}: 1 行目がある`).not.toBeNull();
        const mid = await expectFirstRowReachable(page, label);
        // 見出しの行（切り替え・「リセット」・コピー・CSV・#763・#910）を保つ決め（2026-12-12）で、低い画面（高さ 700 未満）は 100% でも中ほどが送る形になる。承認待ちの調整（まとめ役の確認が要る）
        if (scale === 100 && size.height >= 700) expect(mid, `${label}: 100% は中ほどが送る形にならない`).toBe(false);
        expect(reading.buttons.length, `${label}: 書き出しのボタンがある（コピー・CSV）`).toBeGreaterThanOrEqual(2);
        // 100% は中ほどを送らなくても全部が入る。200% の低い画面は、中ほどの中を末尾まで送れば入る
        if (scale === 100 && size.height >= 700) expect(reading.overflow, `${label}: 100% は中ほどが溢れない`).toBeLessThanOrEqual(1);
        // 書き出しのボタンは見出しの行（中ほどの先頭）にあり、44px（#763）。200% の低い画面では合わせて中ほどの高さを超えうるので、
        // 1 つずつ中ほどを送って見える範囲に丸ごと入ることを確かめる（以前は末尾まで送って 3 つが同時に入ることを見ていた。見出しの行の決めで位置が先頭に変わった）
        for (let i = 0; i < reading.buttons.length; i += 1) {
          const seen = await page.evaluate((index) => {
            const panelEl = document.querySelector<HTMLElement>('.dice-rail-panel');
            const el = document.querySelectorAll('.dice-log-take > .ui-button')[index];
            if (panelEl === null || el === undefined) return null;
            el.scrollIntoView({ block: 'nearest' });
            const p = panelEl.getBoundingClientRect();
            const r = el.getBoundingClientRect();
            return { top: r.top - p.top, bottom: p.bottom - r.bottom };
          }, i);
          expect(seen, `${label}: ${String(i + 1)} つ目の書き出しのボタンがある`).not.toBeNull();
          expect(seen!.top, `${label}: ${String(i + 1)} つ目のボタンの上端が中ほどの中`).toBeGreaterThanOrEqual(-0.5);
          expect(seen!.bottom, `${label}: ${String(i + 1)} つ目のボタンの下端が中ほどの中（送れば切れない）`).toBeGreaterThanOrEqual(-1);
        }
      }
    }
  });

  /**
   * @requirements #769 レビュー 4 回目 2（「保存しました」の知らせが出ても、1 行目が丸ごと見える）
   */
  test('Given CSV を保存して知らせが出た・広い幅 4 つ × 文字 100%・200% / When ログのタブを見る / Then 知らせが有っても一覧に 1 行目が丸ごと見え、知らせと書き出しのボタンは（送れば）中ほどの中に入る', async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await createRoomAndOpenNumbersDice(page, NAME);
    await roll(page, '2D6');
    await expect(rollButton(page)).toBeEnabled({ timeout: SETTLE_TIMEOUT_MS });
    await openLog(page);
    await expect(logEntries(page).first()).toBeAttached({ timeout: SETTLE_TIMEOUT_MS });
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'CSV で保存' }).click();
    await download;
    await expect(page.locator('.dice-log-export-status')).toHaveText('保存しました');
    for (const scale of [100, 200]) {
      await page.evaluate((v) => {
        document.documentElement.style.fontSize = `${String(v)}%`;
      }, scale);
      for (const size of WIDE_SIZES) {
        await page.setViewportSize(size);
        await settleLayout(page, size.width);
        await settleLogScroll(page);
        await page.evaluate(() => window.scrollTo(0, 0));
        const label = `${size.width}×${size.height}・文字 ${scale}%・知らせ有り`;
        const reading = await readLogTab(page, false);
        expect(reading.statusText, `${label}: 知らせが出ている`).toBe('保存しました');
        await expectFirstRowReachable(page, label);
        const sent = await readLogTab(page, true);
        expect(sent.status!.bottom, `${label}: 送れば知らせが中ほどの中に入る`).toBeLessThanOrEqual(sent.panel!.bottom + 1);
        for (const button of sent.buttons) {
          expect(button!.bottom, `${label}: 書き出しのボタンの下端が中ほどの中（送れば切れない）`).toBeLessThanOrEqual(sent.panel!.bottom + 1);
        }
      }
    }
  });

  /**
   * @requirements #769 レビュー 5 回目 2（CSV・Markdown コピーを押した後の知らせが、中ほどの見える範囲に入る。押す前に送らない）
   */
  test('Given 1 回振ったログ・広い幅 4 つ × 文字 100%・200% / When 「CSV で保存」「Markdown でコピー」を押す（先に送らない） / Then 知らせが中ほどの見える範囲に入る', async ({ page }) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await createRoomAndOpenNumbersDice(page, NAME);
    await roll(page, '2D6');
    await expect(rollButton(page)).toBeEnabled({ timeout: SETTLE_TIMEOUT_MS });
    await openLog(page);
    await expect(logEntries(page).first()).toBeAttached({ timeout: SETTLE_TIMEOUT_MS });
    for (const scale of [100, 200]) {
      await page.evaluate((v) => {
        document.documentElement.style.fontSize = `${String(v)}%`;
      }, scale);
      for (const size of WIDE_SIZES) {
        await page.setViewportSize(size);
        await settleLayout(page, size.width);
        for (const button of ['CSV で保存', 'Markdown でコピー']) {
          const label = `${size.width}×${size.height}・文字 ${scale}%・「${button}」`;
          // 押す前の位置を決めておく（上端。押すボタンへは、操作の前にこちらから送らない）
          await page.evaluate(() => {
            window.scrollTo(0, 0);
            const panel = document.querySelector<HTMLElement>('.dice-rail-panel');
            if (panel !== null) panel.scrollTop = 0;
          });
          if (button === 'CSV で保存') {
            const download = page.waitForEvent('download');
            await page.getByRole('button', { name: button }).click();
            await download;
          } else {
            await page.getByRole('button', { name: button }).click();
          }
          await expect
            .poll(
              async () =>
                page.evaluate(() => {
                  const panelEl = document.querySelector<HTMLElement>('.dice-rail-panel');
                  const panel = panelEl?.getBoundingClientRect();
                  const status = document.querySelector('.dice-log-export-status');
                  const s = status?.getBoundingClientRect();
                  if (panel === undefined || s === undefined || (status?.textContent ?? '') === '') return 'まだ知らせが無い';
                  if (!(s.top >= panel.top - 0.5 && s.bottom <= panel.bottom + 1)) return `知らせが中ほどの外（知らせ ${Math.round(s.top)}〜${Math.round(s.bottom)}・中ほど ${Math.round(panel.top)}〜${Math.round(panel.bottom)}）`;
                  // 続きの印（下端の消え 2.5rem）があるときは、その中に入って薄く見えない
                  const fade = 2.5 * Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
                  if (panelEl?.dataset.moreBelow === 'true' && s.bottom > panel.bottom - fade + 1) return `知らせが下端の消えの中（知らせの下端 ${Math.round(s.bottom)}・消えの上端 ${Math.round(panel.bottom - fade)}）`;
                  return 'ok';
                }),
              { message: `${label}: 押した後、知らせが中ほどの見える範囲に入る`, timeout: SETTLE_TIMEOUT_MS },
            )
            .toBe('ok');
        }
      }
    }
  });

  /**
   * @requirements #769 レビュー 6 回目 1（知らせが出る・消えることで、送る形も、一覧の送りの位置も変わらない。知らせとボタンは見える範囲にある）
   */
  test('Given 3 回振ったログ・一覧が送る形になる最小の高さの近くの帯（100% の 1280×588〜624・200% の 1280×1164〜1236） / When 「CSV で保存」を押して知らせが出る / Then 送る形・一覧の送りの位置は押す前と同じで、知らせと押したボタンは見える範囲にある', async ({ page }, testInfo) => {
    test.setTimeout(420_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await createRoomAndOpenNumbersDice(page, NAME);
    for (const expr of ['2D6', '1D20+5', '3D6']) {
      await roll(page, expr);
      await expect(rollButton(page)).toBeEnabled({ timeout: SETTLE_TIMEOUT_MS });
      await page.waitForTimeout(2500);
    }
    await openLog(page);
    await expect(logEntries(page)).toHaveCount(3, { timeout: SETTLE_TIMEOUT_MS });
    const bands = [
      { scale: 100, heights: [588, 600, 612, 624] },
      { scale: 200, heights: [1164, 1188, 1212, 1236] },
    ] as const;
    const formOf = (): Promise<string> =>
      page.evaluate(() => {
        const panel = document.querySelector<HTMLElement>('.dice-rail-panel');
        return `${panel?.dataset.logScroll === 'mid' ? 'mid' : 'list'}`;
      });
    const before = new Map<string, string>();
    for (const { scale, heights } of bands) {
      await page.evaluate((v) => {
        document.documentElement.style.fontSize = `${String(v)}%`;
      }, scale);
      for (const h of heights) {
        await page.setViewportSize({ width: 1280, height: h });
        await settleLayout(page, 1280);
        await settleLogScroll(page);
        before.set(`${scale}:${h}`, await formOf());
      }
    }
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'CSV で保存' }).click();
    await download;
    await expect(page.locator('.dice-log-export-status')).toHaveText('保存しました');
    for (const { scale, heights } of bands) {
      await page.evaluate((v) => {
        document.documentElement.style.fontSize = `${String(v)}%`;
      }, scale);
      for (const h of heights) {
        await page.setViewportSize({ width: 1280, height: h });
        await settleLayout(page, 1280);
        await settleLogScroll(page);
        const label = `1280×${h}・文字 ${scale}%`;
        const after = await formOf();
        testInfo.annotations.push({ type: `知らせ ${label}`, description: `押す前 ${before.get(`${scale}:${h}`)}・知らせ有り ${after}` });
        expect(after, `${label}: 知らせが出ても、送る形は押す前（${before.get(`${scale}:${h}`)}）のまま`).toBe(before.get(`${scale}:${h}`));
      }
    }
    // 押した操作そのもの: 一覧を少し送ってから押し、知らせが出ても一覧の送りの位置が戻らず、知らせとボタンが中ほどの見える範囲にある
    for (const { scale, heights } of bands) {
      await page.evaluate((v) => {
        document.documentElement.style.fontSize = `${String(v)}%`;
      }, scale);
      const h = heights[1];
      await page.setViewportSize({ width: 1280, height: h });
      await settleLayout(page, 1280);
      await settleLogScroll(page);
      const label = `1280×${h}・文字 ${scale}%（押した操作）`;
      const readPos = () =>
        page.evaluate(() => {
          const panel = document.querySelector<HTMLElement>('.dice-rail-panel');
          const list = document.querySelector<HTMLElement>('.dice-log-scroll');
          const btn = [...document.querySelectorAll<HTMLElement>('.dice-log-take > .ui-button')].find((b) => b.textContent?.includes('Markdown'));
          const status = document.querySelector('.dice-log-export-status');
          const p = panel?.getBoundingClientRect();
          const within = (el: Element | null | undefined): boolean => {
            if (el === null || el === undefined || p === undefined) return false;
            const r = el.getBoundingClientRect();
            return r.top >= p.top - 1 && r.bottom <= p.bottom + 1;
          };
          return {
            form: panel?.dataset.logScroll === 'mid' ? 'mid' : 'list',
            listTop: list?.scrollTop ?? 0,
            listMax: list === null || list === undefined ? 0 : list.scrollHeight - list.clientHeight,
            buttonSeen: within(btn),
            statusText: status?.textContent ?? '',
            statusSeen: within(status),
          };
        });
      const start = await readPos();
      if (start.form === 'list' && start.listMax > 4) {
        await page.evaluate(() => {
          const list = document.querySelector<HTMLElement>('.dice-log-scroll');
          if (list !== null) list.scrollTop = 4;
        });
      }
      const pre = await readPos();
      await page.getByRole('button', { name: 'Markdown でコピー' }).click();
      await expect.poll(async () => (await readPos()).statusText, { message: `${label}: 知らせが出る`, timeout: SETTLE_TIMEOUT_MS }).not.toBe('');
      const post = await readPos();
      expect(post.form, `${label}: 押しても送る形は同じ`).toBe(pre.form);
      expect(post.listTop, `${label}: 押しても一覧の送りの位置は同じ`).toBe(pre.listTop);
      expect(post.statusSeen, `${label}: 知らせが中ほどの見える範囲にある`).toBe(true);
      // 知らせが消えた後も（コピーの知らせは数秒で消える）形は同じ
      await expect.poll(async () => (await readPos()).statusText, { message: `${label}: 知らせが消える`, timeout: 15_000 }).toBe('');
      const gone = await readPos();
      expect(gone.form, `${label}: 知らせが消えても送る形は同じ`).toBe(pre.form);
      expect(gone.listTop, `${label}: 知らせが消えても一覧の送りの位置は同じ`).toBe(pre.listTop);
    }
  });

  /**
   * @requirements #769 レビュー 6 回目 2（フォーカスの輪は、行の字に重ならない。輪の内側の端と字の箱の間が 2px 以上）
   */
  test('Given 3 回振ったログ・広い幅 × 文字 100%・200% / When ログのタブから Tab で送る領域に入る / Then 輪の内側の端と行の字の箱の間が 2px 以上あり、盤・「振る」の位置は変わらない', async ({ page }) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await createRoomAndOpenNumbersDice(page, NAME);
    for (const expr of ['2D6', '1D20+5', '3D6']) {
      await roll(page, expr);
      await expect(rollButton(page)).toBeEnabled({ timeout: SETTLE_TIMEOUT_MS });
      await page.waitForTimeout(2500);
    }
    await openLog(page);
    await expect(logEntries(page)).toHaveCount(3, { timeout: SETTLE_TIMEOUT_MS });
    for (const scale of [100, 200]) {
      await page.evaluate((v) => {
        document.documentElement.style.fontSize = `${String(v)}%`;
      }, scale);
      for (const size of WIDE_SIZES) {
        await page.setViewportSize(size);
        await settleLayout(page, size.width);
        await settleLogScroll(page);
        await page.evaluate(() => window.scrollTo(0, 0));
        const label = `${size.width}×${size.height}・文字 ${scale}%`;
        await page.getByRole('tab', { name: /^ログ/ }).focus();
        await tabToLogScroll(page);
        const gap = await page.evaluate(() => {
          const host = document.activeElement as HTMLElement | null;
          if (host === null) return null;
          const style = getComputedStyle(host);
          const rect = host.getBoundingClientRect();
          // 輪の内側の端（枠の内側へ、オフセットぶん入った所から太さぶんの内側）
          const offset = Number.parseFloat(style.outlineOffset);
          const width = Number.parseFloat(style.outlineWidth);
          const innerInset = -offset + width;
          const innerLeft = rect.left + innerInset;
          const innerRight = rect.right - innerInset;
          // 行の字に加えて、見出しの行（見出し「ログ」とボタン）も、輪の内側の端と 2px 以上離す（送る形の中ほどは見出しの行を含む。#769 レビュー 8 回目 2）
          const texts = [...host.querySelectorAll<HTMLElement>('.dice-entry-head, .dice-entry-kind, .dice-entry-total, .dice-entry-total-label, .dice-entry-more summary, .dice-log-head > h2, .dice-log-head .ui-button, .dice-log-scope-option')];
          const box = (el: HTMLElement): { left: number; right: number } | null => {
            if (el.classList.contains('ui-button')) {
              const r = el.getBoundingClientRect();
              return r.width === 0 ? null : { left: r.left, right: r.right };
            }
            const range = document.createRange();
            range.selectNodeContents(el);
            const r = range.getBoundingClientRect();
            return r.width === 0 ? null : { left: r.left, right: r.right };
          };
          const boxes = texts.map(box).filter((b): b is { left: number; right: number } => b !== null);
          if (boxes.length === 0) return { hostClass: host.className, left: 99, right: 99, count: 0 };
          return {
            hostClass: host.className,
            left: Math.min(...boxes.map((b) => b.left)) - innerLeft,
            right: innerRight - Math.max(...boxes.map((b) => b.right)),
            count: boxes.length,
          };
        });
        expect(gap, `${label}: フォーカスがある`).not.toBeNull();
        expect(gap!.count, `${label}: 行の字がある`).toBeGreaterThan(0);
        expect(gap!.left, `${label}: 輪の内側の左端と字の間が 2px 以上（${gap!.hostClass}）`).toBeGreaterThanOrEqual(2);
        expect(gap!.right, `${label}: 輪の内側の右端と字の間が 2px 以上`).toBeGreaterThanOrEqual(2);
      }
    }
  });

  /**
   * @requirements #769 レビュー 5 回目 3・4（送れる領域に Tab で入ると、フォーカスの輪が 4 辺とも切れずに見える。下端に続きの印があり、末尾まで送ると消える）
   */
  test('Given 3 回振ったログ・広い幅 4 つ × 文字 100%・200% / When ログのタブから Tab で送れる領域に入る / Then 輪が 4 辺とも切れず、続きの印は末尾まで送ると消える', async ({ page }, testInfo) => {
    test.setTimeout(300_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await createRoomAndOpenNumbersDice(page, NAME);
    for (const expr of ['2D6', '1D20+5', '3D6']) {
      await roll(page, expr);
      await expect(rollButton(page)).toBeEnabled({ timeout: SETTLE_TIMEOUT_MS });
      await page.waitForTimeout(2500);
    }
    await openLog(page);
    await expect(logEntries(page)).toHaveCount(3, { timeout: SETTLE_TIMEOUT_MS });
    for (const scale of [100, 200]) {
      await page.evaluate((v) => {
        document.documentElement.style.fontSize = `${String(v)}%`;
      }, scale);
      for (const size of WIDE_SIZES) {
        await page.setViewportSize(size);
        await settleLayout(page, size.width);
        await settleLogScroll(page);
        await page.evaluate(() => {
          window.scrollTo(0, 0);
          const panel = document.querySelector<HTMLElement>('.dice-rail-panel');
          if (panel !== null) panel.scrollTop = 0;
        });
        await expect.poll(async () => page.evaluate(() => document.querySelector<HTMLElement>('.dice-rail-panel')?.scrollTop ?? 0)).toBe(0);
        const label = `${size.width}×${size.height}・文字 ${scale}%`;
        await page.getByRole('tab', { name: /^ログ/ }).focus();
        await tabToLogScroll(page);
        const ring = await page.evaluate(() => {
          const host = document.activeElement as HTMLElement | null;
          if (host === null) return null;
          const style = getComputedStyle(host);
          const rect = host.getBoundingClientRect();
          const reach = Number.parseFloat(style.outlineOffset) + Number.parseFloat(style.outlineWidth);
          const outer = { left: rect.left - reach, right: rect.right + reach, top: rect.top - reach, bottom: rect.bottom + reach };
          // 輪が切られる祖先の箱（overflow が見えるままでないもの）
          const clips: { left: number; right: number; top: number; bottom: number }[] = [];
          for (let node = host.parentElement; node !== null; node = node.parentElement) {
            const s = getComputedStyle(node);
            if (s.overflowX !== 'visible' || s.overflowY !== 'visible') {
              const r = node.getBoundingClientRect();
              clips.push({ left: r.left, right: r.right, top: r.top, bottom: r.bottom });
            }
          }
          const cut = (side: 'left' | 'right' | 'top' | 'bottom'): boolean =>
            clips.some((c) => (side === 'left' || side === 'top' ? outer[side] < c[side] - 0.5 : outer[side] > c[side] + 0.5));
          return {
            hostClass: host.className,
            isPanel: host.classList.contains('dice-rail-panel'),
            focusVisible: host.matches(':focus-visible'),
            style: style.outlineStyle,
            width: Number.parseFloat(style.outlineWidth),
            cut: { left: cut('left'), right: cut('right'), top: cut('top'), bottom: cut('bottom') },
            mask: style.maskImage,
            moreBelow: host.dataset.moreBelow ?? null,
          };
        });
        expect(ring, `${label}: フォーカスがある`).not.toBeNull();
        const mid = await page.evaluate(() => document.querySelector<HTMLElement>('.dice-rail-panel')?.dataset.logScroll === 'mid');
        expect(ring!.isPanel, `${label}: 送る場所（${mid ? '中ほど' : '一覧'}）にフォーカスが入る（${ring!.hostClass}）`).toBe(mid);
        expect(ring!.focusVisible, `${label}: キーボードで入ったので輪が出る`).toBe(true);
        expect(ring!.style, `${label}: 輪が実線`).toBe('solid');
        expect(ring!.width, `${label}: 輪の太さ`).toBeGreaterThanOrEqual(2);
        expect(ring!.cut, `${label}: 輪の 4 辺とも切られない`).toEqual({ left: false, right: false, top: false, bottom: false });
        // 続きの印（下端の薄い消え）は輪を消さない（下端の輪の帯は消えの外）
        if (ring!.mask !== 'none') expect((ring!.mask.match(/linear-gradient/g) ?? []).length, `${label}: 消えの中でも輪の帯は残る`).toBeGreaterThanOrEqual(2);

        // 続きの印: 送れる領域に続きがあれば印が出て、末尾まで送ると消える（scroll イベントは次のフレームに届くので、送り直しながら待つ）
        const hostState = (at: 'top' | 'end') =>
          page.evaluate((where) => {
            const panel = document.querySelector<HTMLElement>('.dice-rail-panel');
            const list = document.querySelector<HTMLElement>('.dice-log-scroll');
            const host = panel?.dataset.logScroll === 'mid' ? panel : list;
            if (host === null || host === undefined) return null;
            host.scrollTop = where === 'top' ? 0 : host.scrollHeight;
            return { overflow: host.scrollHeight - host.clientHeight > 1, more: host.dataset.moreBelow ?? null, mask: getComputedStyle(host).maskImage };
          }, at);
        const overflowing = (await hostState('top'))?.overflow ?? false;
        await expect.poll(async () => (await hostState('end'))?.more, { message: `${label}: 末尾まで送ったら続きの印が消える`, timeout: SETTLE_TIMEOUT_MS }).toBe('false');
        if (overflowing) {
          await expect.poll(async () => (await hostState('top'))?.more, { message: `${label}: 先頭では続きの印が出る`, timeout: SETTLE_TIMEOUT_MS }).toBe('true');
        }
        const top = await hostState('top');
        const marks = top === null ? null : { overflow: top.overflow, top: { more: top.more, mask: top.mask } };
        expect(marks, `${label}: 送れる領域がある`).not.toBeNull();
        testInfo.annotations.push({ type: `続きの印 ${label}`, description: `${mid ? '中ほど' : '一覧'}・溢れ ${String(marks!.overflow)}・先頭 ${String(marks!.top.more)}` });
        if (marks!.overflow) {
          expect(marks!.top.more, `${label}: 先頭では続きの印が出る`).toBe('true');
          expect(marks!.top.mask, `${label}: 先頭では下端が薄く消える`).not.toBe('none');
        }
      }
    }
  });

  /**
   * @requirements #769 レビュー 4 回目 1（文字 200% でも、パターン⇄ログのタブを切り替えて盤の区画と「振る」が動かない。ログの下限は脇の中で送って満たす）
   */
  test('Given 1 回振ったログ・広い幅 4 つ × 文字 100%・200% / When パターン→ログ→パターンとタブを切り替える / Then 盤の区画の高さと「振る」の位置は 1px 以内で同じ', async ({ page }, testInfo) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await createRoomAndOpenNumbersDice(page, NAME);
    await roll(page, '2D6');
    await expect(rollButton(page)).toBeEnabled({ timeout: SETTLE_TIMEOUT_MS });
    for (const scale of [100, 200]) {
      await page.evaluate((v) => {
        document.documentElement.style.fontSize = `${String(v)}%`;
      }, scale);
      for (const size of WIDE_SIZES) {
        await page.setViewportSize(size);
        await settleLayout(page, size.width);
        const label = `${size.width}×${size.height}・文字 ${scale}%`;
        const measure = async (): Promise<{ board: number; roll: number; doc: number }> => {
          await page.evaluate(() => window.scrollTo(0, 0));
          return page.evaluate(() => {
            const board = document.querySelector('.dice-stage-area')?.getBoundingClientRect();
            const rollEl = [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === '振る');
            return {
              board: board?.height ?? 0,
              roll: (rollEl?.getBoundingClientRect().bottom ?? 0) + window.scrollY,
              doc: document.documentElement.scrollHeight,
            };
          });
        };
        await showPatterns(page);
        const patterns = await measure();
        await openLog(page);
        await expect(logEntries(page).first()).toBeAttached({ timeout: SETTLE_TIMEOUT_MS });
        const log = await measure();
        await showPatterns(page);
        const back = await measure();
        testInfo.annotations.push({ type: `タブ切替 ${label}`, description: `盤 ${Math.round(patterns.board)}/${Math.round(log.board)}px・「振る」下端 ${Math.round(patterns.roll)}/${Math.round(log.roll)}・ページ ${patterns.doc}/${log.doc}` });
        expect(Math.abs(log.board - patterns.board), `${label}: ログのタブで盤の区画の高さが動かない（${Math.round(patterns.board)} → ${Math.round(log.board)}）`).toBeLessThanOrEqual(1);
        expect(Math.abs(log.roll - patterns.roll), `${label}: ログのタブで「振る」の位置が動かない（${Math.round(patterns.roll)} → ${Math.round(log.roll)}）`).toBeLessThanOrEqual(1);
        expect(Math.abs(log.doc - patterns.doc), `${label}: ログのタブでページの高さが動かない（中ほどの中身が外へ出て、ページを伸ばさない。${patterns.doc} → ${log.doc}）`).toBeLessThanOrEqual(1);
        expect(Math.abs(back.board - patterns.board), `${label}: パターンへ戻っても盤の区画の高さが同じ`).toBeLessThanOrEqual(1);
        expect(Math.abs(back.roll - patterns.roll), `${label}: パターンへ戻っても「振る」の位置が同じ`).toBeLessThanOrEqual(1);
      }
    }
  });
});

/**
 * @requirements #769 レビュー 3 回目 3（文字 200% の低い広い画面では「振る」が最初の画面の外に出るが、スクロールすれば届いて押せる）
 */
test.describe('文字 200% の低い広い画面は、「振る」が最初の画面の外でもスクロールすれば届く', () => {
  test('Given 1024×640・1280×640・1366×650 × 文字 200% / When 「振る」までスクロールする / Then 画面の中に入り、横にはみ出さない', async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await createRoomAndOpenNumbersDice(page, NAME);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    for (const size of [{ width: 1024, height: 640 }, { width: 1280, height: 640 }, { width: 1366, height: 650 }]) {
      await page.setViewportSize(size);
      await settleLayout(page, size.width);
      await rollButton(page).scrollIntoViewIfNeeded();
      const label = `${size.width}×${size.height}・文字 200%`;
      await expect(rollButton(page), `${label}: 送れば「振る」が画面の中に入る`).toBeInViewport({ ratio: 1 });
      await expect(rollButton(page), `${label}: 「振る」は押せる`).toBeEnabled();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${label}: 横に溢れない`).toBeLessThanOrEqual(0);
    }
  });
});

/**
 * @requirements #769 レビュー 2 回目 4・5（ログの下端の切れ・種類の字が枠に重ならない）
 */
test.describe('ログの行は下端で切れたら続きを示し、出目の札の種類の字は枠に重ならない', () => {
  test('Given 4 回振ったログ（1280×800） / When 一覧を見る / Then 続きがあるとき手がかりの印が付き、末尾までスクロールすると消える。書き出しと重ならない', async ({ page }) => {
    test.setTimeout(150_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await createRoomAndOpenNumbersDice(page, NAME);
    for (const notation of ['1D20', '2D6', '1D20', '1D20', '3D6']) {
      await roll(page, notation);
      await expect(rollButton(page)).toBeEnabled({ timeout: SETTLE_TIMEOUT_MS });
      await page.waitForTimeout(500);
    }
    await openLog(page);
    await expect(logEntries(page)).toHaveCount(5, { timeout: SETTLE_TIMEOUT_MS });
    const scroller = page.locator('.dice-log-scroll');
    const overflow = await scroller.evaluate((el) => el.scrollHeight > el.clientHeight + 1);
    expect(overflow, '5 件は一覧に収まらない（測り方が空振りしていない）').toBe(true);
    await expect(scroller, '続きがあるとき、手がかりの印').toHaveAttribute('data-more-below', 'true');
    const mask = await scroller.evaluate((el) => getComputedStyle(el).maskImage);
    expect(mask, '下端は薄く消える（行が半分で切れて見えない）').toContain('gradient');
    // 行の描き直しや欄の大きさの変化の途中で末尾へ送ると、送った後に一覧が伸びて末尾でなくなる。末尾へ送る操作ごと、印が消えるまで繰り返す
    await expect
      .poll(
        () =>
          scroller.evaluate((el) => {
            el.scrollTop = el.scrollHeight;
            return el.dataset.moreBelow;
          }),
        { message: '末尾では印が消える' },
      )
      .not.toBe('true');
    const bottoms = await page.evaluate(() => ({
      scroll: document.querySelector('.dice-log-scroll')?.getBoundingClientRect().bottom ?? 0,
      headBottom: document.querySelector('.dice-log-head')?.getBoundingClientRect().bottom ?? 0,
      listTop: document.querySelector('.dice-log-scroll')?.getBoundingClientRect().top ?? 0,
    }));
    // 書き出しは見出しの行（一覧の上）にある（#763）。一覧と重ならない
    expect(bottoms.listTop, '書き出しの見出しの行は一覧の上（重ならない）').toBeGreaterThanOrEqual(bottoms.headBottom - 0.5);
  });

  test('Given 出目の札 / When 種類の字と札の枠を測る / Then 種類の字は札の枠の外にあり、枠と 2px 以上の間を取る（1280×800・390×844）', async ({ page }, testInfo) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await createRoomAndOpenNumbersDice(page, NAME);
    await roll(page, '2D6');
    await expect(rollButton(page)).toBeEnabled({ timeout: SETTLE_TIMEOUT_MS });
    for (const size of [SIZES[3], SIZES[1]]) {
      await closeSheets(page);
      await page.setViewportSize(size);
      await settleLayout(page, size.width);
      await openLog(page);
      await expect(logEntries(page).first()).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });
      const reading = await page.evaluate(() => {
        const kind = document.querySelector('.dice-log .dice-entry-kind')?.getBoundingClientRect();
        const tile = document.querySelector('.dice-log .dice-entry-tile')?.getBoundingClientRect();
        if (kind === undefined || tile === undefined) return null;
        // 重ならないこと（どちらかの軸で離れている）と、その離れ
        return { gapX: Math.max(tile.left - kind.right, kind.left - tile.right), gapY: Math.max(tile.top - kind.bottom, kind.top - tile.bottom) };
      });
      expect(reading, `${size.width}: 種類の字と札がある`).not.toBeNull();
      expect(Math.max(reading!.gapX, reading!.gapY), `${size.width}: 種類の字は札の枠の外にあり、2px 以上の間（枠に重ならない）`).toBeGreaterThanOrEqual(2);
      testInfo.annotations.push({ type: '種類の字と枠の間', description: `${size.width}: 横 ${Math.round(reading!.gapX)}px・縦 ${Math.round(reading!.gapY)}px` });
    }
  });
});

/**
 * @requirements #769 レビュー 2 回目 6（枠の中の面ごとの行がまとまり、中身の下に帯の分の余白がある）
 */
test.describe('枠のダイスの選び方は行ごとにまとまり、最後の操作は帯の上までスクロールできる', () => {
  test('Given 枠を開く（1280×800） / When 面の行と中身の下端を測る / Then 面の行は薄い地か縁でまとまり、いちばん下までスクロールすると最後の操作が帯の上に余白つきで出る', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await createRoomAndOpenDice(page, NAME);
    const panel = await openPanel(page);
    const row = await panel.locator('.dice-face-row').first().evaluate((el) => {
      const style = getComputedStyle(el);
      const alpha = /rgba\(.+, ([\d.]+)\)$/.exec(style.backgroundColor);
      return { bgAlpha: style.backgroundColor === 'rgba(0, 0, 0, 0)' ? 0 : alpha === null ? 1 : Number(alpha[1]), border: Number.parseFloat(style.borderTopWidth) };
    });
    expect(row.bgAlpha > 0 || row.border > 0, '面の行は薄い地か縁でまとまる').toBe(true);
    const body = panel.locator('.dice-panel-body');
    await body.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    const gap = await page.evaluate(() => {
      const foot = document.querySelector('.dice-panel-foot')?.getBoundingClientRect();
      const body = document.querySelector('.dice-panel-body');
      const last = body?.querySelector('.dice-saved')?.lastElementChild?.getBoundingClientRect();
      return foot === undefined || last === undefined ? null : foot.top - last.bottom;
    });
    expect(gap, '最後の操作の下に、帯との余白がある').not.toBeNull();
    expect(gap!, '最後の操作は帯の上（8px 以上の余白）').toBeGreaterThanOrEqual(8);
  });
});

/**
 * @requirements #769 レビュー 2 回目 7・8（別のタブの変更・上限を超えた保存値の説明）
 */
test.describe('別のタブでの変更と上限を超えた保存値は、画面が黙って食い違わない', () => {
  test('Given 直している途中の札 / When 別のタブがその札を消す / Then 直している印が消え、「ほかの画面でこのパターンが消されました」と知らせる', async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await createRoomAndOpenDice(page, NAME);
    const other = await page.context().newPage();
    await other.setViewportSize({ width: 1280, height: 800 });
    await other.goto(page.url());
    await settleStageFirstPaint(other);
    await expect(notationInput(other)).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });

    const panel = await openPanel(page);
    await panel.getByRole('button', { name: '1D6 を直す', exact: true }).click();
    await expect(panel.getByText('「1D6」を直しています')).toBeVisible();

    const otherPanel = await openPanel(other);
    await otherPanel.getByRole('button', { name: '1D6 を消す', exact: true }).click();
    await expect(otherPanel.getByRole('status')).toHaveText('消しました');

    await expect(panel.getByText('「1D6」を直しています'), '直している印は消える').toBeHidden();
    await expect(panel.getByRole('status'), '理由を知らせる').toHaveText('ほかの画面でこのパターンが消されました');
    await other.close();
  });

  test('Given 有効 21 件の保存値 / When 枠を開く・1 件消す・読めない項目で埋める / Then 説明が一覧の下に出て、断る文は画面の件数と矛盾しない', async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await createRoomAndOpenDice(page, NAME);
    const spec = { terms: [{ count: 1, sides: 6, color: 'auto' }], modifier: 0 };
    const put = (items: unknown[]): Promise<void> =>
      page.evaluate((v) => localStorage.setItem('tasuki.dice.patterns', JSON.stringify({ version: 1, items: v })), items);
    await put(Array.from({ length: 21 }, (_, i) => ({ id: `p${String(i)}`, name: `札${String(i)}`, spec })));
    await page.reload();
    await settleStageFirstPaint(page);
    await expect(notationInput(page)).toBeVisible();
    let panel = await openPanel(page);
    await expect(panel.locator('.dice-saved-row'), '画面は 20 件').toHaveCount(20);
    await expect(panel.getByText('この端末には読めない・表示しきれないパターンが 1 件あります（消さずに残しています）')).toBeVisible();
    await panel.getByRole('button', { name: '札0 1D6 を消す', exact: true }).click();
    await expect(panel.locator('.dice-saved-row'), '1 件消すと 21 件目が出て 20 件のまま').toHaveCount(20);
    await expect(panel.locator('.dice-saved-hidden'), '出していない件数は 0 になり、説明が消える').toHaveCount(0);

    await closeSheets(page);
    await put(Array.from({ length: 20 }, () => ({ broken: true })));
    await page.reload();
    await settleStageFirstPaint(page);
    await expect(notationInput(page)).toBeVisible();
    panel = await openPanel(page);
    await panel.getByRole('button', { name: 'D6 を 1 個足す', exact: true }).click();
    await panel.getByRole('button', { name: 'この式を保存', exact: true }).click();
    await expect(panel.getByRole('status'), '消せる札が無いのに「消してから保存」とは言わない').not.toContainText('消して');
    await expect(panel.getByRole('status')).toContainText('読めないパターンが 20 件');
  });
});

/**
 * @requirements #785（保存したパターンの名前・式がどれだけ長くても、札の並びは横に広がらず、名前は消えずに省略して見える）
 */
test.describe('長い名前・式の札でも、並びは横に広がらない', () => {
  // 名前は 20 字（上限）。式は 10 項（上限）× 1D20 と修正値 -999 で最長（物理のダイスは 10 個で上限）。もう 1 件は ISSUE #785 の実測の式
  const LONGEST_NAME = 'あいうえおかきくけこさしすせそたちつてと';
  const LONGEST_TERMS = Array.from({ length: 10 }, () => ({ count: 1, sides: 20, color: 'auto' }));
  const ITEMS = [
    { id: 'long', name: LONGEST_NAME, spec: { terms: LONGEST_TERMS, modifier: -999 } },
    {
      id: 'issue',
      name: 'WWWWWWWWWWWWWWWWWWWW',
      spec: {
        terms: [
          { count: 2, sides: 20, color: 'auto' },
          { count: 2, sides: 12, color: 'auto' },
          { count: 2, sides: 10, color: 'auto' },
          { count: 2, sides: 8, color: 'auto' },
          { count: 1, sides: 6, color: 'auto' },
        ],
        modifier: 999,
      },
    },
    { id: 'short', name: '', spec: { terms: [{ count: 1, sides: 6, color: 'auto' }], modifier: 0 } },
    // 名前が無く式が最長の札（式は札の中身の幅いっぱいに出る）
    { id: 'bare', name: '', spec: { terms: LONGEST_TERMS, modifier: -999 } },
  ];

  test('Given 最長の名前と式を保存した 1024・1280・1920 / When 札の並びを測る / Then 並びも文書も横にはみ出さず、名前は幅を持ち、札は一覧の中に収まる', async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await createRoomAndOpenNumbersDice(page, NAME);
    await page.evaluate((v) => localStorage.setItem('tasuki.dice.patterns', JSON.stringify({ version: 1, items: v })), ITEMS);
    await page.reload();
    await settleStageFirstPaint(page);
    await expect(notationInput(page)).toBeVisible();
    for (const size of [{ width: 1024, height: 700 }, SIZES[3], SIZES[5]]) {
      await page.setViewportSize(size);
      await settleLayout(page, size.width);
      await showPatterns(page);
      const label = `${size.width}×${size.height}`;
      await expect(page.locator('.dice-pattern-card'), `${label}: 札が 4 枚`).toHaveCount(4);
      const reading = await page.evaluate(() => {
        const list = document.querySelector<HTMLElement>('.dice-pattern-cards')!;
        const listBox = list.getBoundingClientRect();
        const cards = [...document.querySelectorAll<HTMLElement>('.dice-pattern-card')].map((card) => {
          const box = card.getBoundingClientRect();
          const name = card.querySelector('b')!.getBoundingClientRect();
          const expr = card.querySelector('code')!;
          // 左端のダイスの絵とその右の間は、名前と式の幅に数えない（#908）
          const mark = card.querySelector('.dice-pattern-die')!;
          const die = mark.getBoundingClientRect().width + parseFloat(getComputedStyle(mark).marginRight) + parseFloat(getComputedStyle(card).columnGap);
          return {
            label: card.getAttribute('aria-label'),
            left: box.left,
            right: box.right,
            overflow: card.scrollWidth - card.clientWidth,
            nameWidth: name.width,
            nameEm: name.width / parseFloat(getComputedStyle(card.querySelector('b')!).fontSize),
            width: box.width,
            // 札の中身の幅（縁・内側の余白・左端の絵を除く）。名前が無い札の式がこれいっぱいに出るかを見る
            contentWidth: card.clientWidth - parseFloat(getComputedStyle(card).paddingLeft) - parseFloat(getComputedStyle(card).paddingRight) - die,
            exprWidth: expr.getBoundingClientRect().width,
            exprClipped: expr.scrollWidth - expr.clientWidth,
            exprRight: expr.getBoundingClientRect().right,
          };
        });
        const doc = document.documentElement;
        return {
          list: { left: listBox.left, right: listBox.right, overflow: list.scrollWidth - list.clientWidth },
          docOverflow: doc.scrollWidth - doc.clientWidth,
          cards,
        };
      });
      expect(reading.list.overflow, `${label}: 並びに横スクロールが無い`).toBe(0);
      expect(reading.docOverflow, `${label}: 文書全体に横のはみ出しが無い`).toBe(0);
      for (const card of reading.cards) {
        const tag = `${label}: 「${card.label ?? ''}」`;
        expect(card.overflow, `${tag} 札の中がはみ出さない`).toBe(0);
        expect(card.left, `${tag} 札が一覧の左端から出ない`).toBeGreaterThanOrEqual(reading.list.left - 0.5);
        expect(card.right, `${tag} 札が一覧の右端から出ない`).toBeLessThanOrEqual(reading.list.right + 0.5);
        expect(card.exprRight, `${tag} 式が札の右端から出ない`).toBeLessThanOrEqual(card.right + 0.5);
      }
      // 名前のある札は、名前が消えない（幅 0 にならない）。省略表示は …（text-overflow）で、全文は読み上げの名前とツールチップに残る
      // 最長の式の札でも、名前は少なくとも 6 字ぶん（6em・札の幅の 4 割以上）見える（式が先に伸びて名前が約 2 字に潰れない。レビュー 3 回目 1）
      for (const card of reading.cards.slice(0, 2)) {
        const tag = `${label}: 「${card.label ?? ''}」`;
        expect(card.nameEm, `${tag} 名前が 6 字ぶん以上見える`).toBeGreaterThanOrEqual(6);
        expect(card.nameWidth / card.width, `${tag} 名前が札の幅の 4 割以上`).toBeGreaterThanOrEqual(0.4);
      }
      // 名前が無い最長の式の札は、式が札の中身の幅いっぱいに出る（名前の列と間を左に空けない）
      const bare = reading.cards[3]!;
      expect(bare.exprWidth, `${label}: 名前の無い札の式が中身の幅いっぱい`).toBeGreaterThanOrEqual(bare.contentWidth - 1);
      const first = page.locator('.dice-pattern-card').first();
      await expect(first, `${label}: 全文は読み上げの名前に残る`).toHaveAccessibleName(`${LONGEST_NAME} 1D20+1D20+1D20+1D20+1D20+1D20+1D20+1D20+1D20+1D20-999 を振る`);
      await expect(first, `${label}: 全文はツールチップにも残る`).toHaveAttribute('title', `${LONGEST_NAME} 1D20+1D20+1D20+1D20+1D20+1D20+1D20+1D20+1D20+1D20-999 を振る`);
    }
  });
});

/**
 * @requirements #785 直し 4（数字の盤へ戻した理由の一言は、盤の中の最初の行（札の上・全幅）に出る。quad の盤で slot 2・3 だけが残る間も、札が盤の高さを超えても、盤のスクロールが上端のとき見える）
 */
test.describe('理由の一言は札の上（最初の行）に出る', () => {
  test('Given quad の盤で slot 2 だけが残っている / When 理由の一言を足す / Then 一言は全ての札より上にあり、全幅を使う（single・pair も同じ）', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await createRoomAndOpenNumbersDice(page, NAME);
    // 実際の盤と同じクラス・属性で組んだ箱を、実際の CSS で測る（`tray-plan.ts` は転がっている盤の slot を止まるまで変えないので、quad で 2・3 だけが残る）
    const cases = await page.evaluate(() => {
      const measure = (layout: string, slots: number[]) => {
        const stage = document.createElement('section');
        stage.className = 'dice-stage';
        stage.setAttribute('data-layout', layout);
        stage.style.cssText = 'position: fixed; inset-inline-start: 0; inset-block-start: 0; inline-size: 600px; z-index: -1;';
        for (const slot of slots) {
          const tray = document.createElement('div');
          tray.className = 'dice-tray';
          tray.setAttribute('data-slot', String(slot));
          tray.innerHTML = '<p class="dice-tray-owner">A</p><ul class="dice-cards"><li class="dice-card"><span class="dice-card-kind">D6</span><span class="dice-card-value">3</span></li></ul>';
          stage.append(tray);
        }
        // 実際の盤と同じく、一言は盤の最初の子
        const note = document.createElement('div');
        note.className = 'dice-stage-note';
        note.innerHTML = '<p class="dice-stage-note-text">理由</p><button type="button" class="ui-button ui-button--quiet">閉じる</button>';
        stage.prepend(note);
        document.body.append(stage);
        const trays = [...stage.querySelectorAll('.dice-tray')].map((el) => el.getBoundingClientRect().top);
        const noteBox = note.getBoundingClientRect();
        const result = { layout, slots, trayTop: Math.min(...trays), noteBottom: noteBox.bottom, noteWidth: noteBox.width, stageWidth: stage.getBoundingClientRect().width };
        stage.remove();
        return result;
      };
      return [measure('quad', [2, 3]), measure('quad', [2]), measure('quad', [0, 1, 2, 3]), measure('pair', [1]), measure('single', [0])];
    });
    for (const c of cases) {
      const tag = `${c.layout} slot ${c.slots.join('・')}`;
      expect(c.noteBottom, `${tag}: 一言が全ての札より上にある`).toBeLessThanOrEqual(c.trayTop + 0.5);
      expect(c.noteWidth, `${tag}: 一言が盤の全幅を使う`).toBeGreaterThanOrEqual(c.stageWidth - 1);
    }
  });

  test('Given quad の盤で札が盤の高さを超える（多くのサイコロ） / When 盤のスクロールが上端 / Then 一言が盤の見える範囲に入っている', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await createRoomAndOpenNumbersDice(page, NAME);
    const reading = await page.evaluate(() => {
      // 盤の区画（高さが決まった箱）の子として、実際の盤と同じクラス・属性で組む。盤の箱の高さは固定で、札が超える
      const area = document.createElement('div');
      area.className = 'dice-stage-area';
      area.style.cssText = 'position: fixed; inset-inline-start: 0; inset-block-start: 0; inline-size: 600px; block-size: 240px; z-index: -1; display: grid;';
      const stage = document.createElement('section');
      stage.className = 'dice-stage';
      stage.setAttribute('data-layout', 'quad');
      const note = document.createElement('div');
      note.className = 'dice-stage-note';
      note.innerHTML = '<p class="dice-stage-note-text">理由</p><button type="button" class="ui-button ui-button--quiet">閉じる</button>';
      stage.append(note);
      for (const slot of [0, 1, 2, 3]) {
        const tray = document.createElement('div');
        tray.className = 'dice-tray';
        tray.setAttribute('data-slot', String(slot));
        const cards = Array.from({ length: 30 }, () => '<li class="dice-card"><span class="dice-card-kind">D6</span><span class="dice-card-value">3</span></li>').join('');
        tray.innerHTML = `<p class="dice-tray-owner">A</p><ul class="dice-cards">${cards}</ul>`;
        stage.append(tray);
      }
      area.append(stage);
      document.body.append(area);
      stage.scrollTop = 0;
      const stageBox = stage.getBoundingClientRect();
      const noteBox = note.getBoundingClientRect();
      const result = {
        overflows: stage.scrollHeight > stage.clientHeight + 1,
        scrollTop: stage.scrollTop,
        noteTop: noteBox.top,
        noteBottom: noteBox.bottom,
        stageTop: stageBox.top,
        stageBottom: stageBox.bottom,
      };
      area.remove();
      return result;
    });
    expect(reading.overflows, '札が盤の高さを超えている（この試験の前提）').toBe(true);
    expect(reading.scrollTop, '盤のスクロールが上端').toBe(0);
    expect(reading.noteTop, '一言の上端が盤の見える範囲の中').toBeGreaterThanOrEqual(reading.stageTop - 0.5);
    expect(reading.noteBottom, '一言の下端が盤の見える範囲の中').toBeLessThanOrEqual(reading.stageBottom + 0.5);
  });
});
