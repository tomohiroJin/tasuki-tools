/**
 * 「式を組む・保存する」の枠の名前と知らせ、保存した札の見え方、長押しの案内（#917）。`local` 専用（タグ無し）。
 * 盤の描き方に依らない所は 3D を待たない数字の盤で開き、本文の横のはみ出しは「ダイスの見た目」の欄も出る 3D の盤で見る。
 */
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { closeSheets, createRoomAndOpenDice, createRoomAndOpenNumbersDice, openPanel, showPatterns } from '../support/dice';
import { addDieButton, presetButton } from '../support/dice-input';
import { settleStageFirstPaint } from '../support/dice-stage';
import { parseFrames, watchSentFrames } from '../support/ws-frames';

const NAME = 'e2e-pattern-panel';
/** 使う人の札を多めに持つ（保存した札は使う人の札の末尾へ入り、送らないと一覧の外にある） */
const MINE = Array.from({ length: 12 }, (_, i) => ({
  id: `m${i}`,
  name: `戦闘の命中${i}`,
  spec: { terms: [{ count: 2, sides: 6, color: 'auto' }], modifier: i },
}));
const SAVED_NAME = '回復の薬';
const SAVED_LABEL = `${SAVED_NAME} 1D8 を振る`;
const SIZES = [
  { width: 320, height: 640 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
  { width: 1920, height: 1080 },
] as const;

async function openWithPatterns(page: Page, items: readonly unknown[]): Promise<void> {
  await createRoomAndOpenNumbersDice(page, NAME);
  await page.evaluate((v) => localStorage.setItem('tasuki.dice.patterns', JSON.stringify({ version: 1, items: v })), items);
  await page.reload();
  await settleStageFirstPaint(page);
}

/** 名前を付けて 1D8 を保存する（枠は開いたまま） */
async function saveOne(panel: Locator, page: Page): Promise<void> {
  await panel.getByRole('button', { name: 'やり直す', exact: true }).click();
  await addDieButton(page, 8).click();
  await panel.getByLabel('名前（なくてもよい）').fill(SAVED_NAME);
  await panel.getByRole('button', { name: 'この式を保存', exact: true }).click();
}

/**
 * この先の押下の時刻（`click` の `timeStamp`）を、`pressAt` で決めた値にする。二度押しの試験は「2 回目がどのボタンに当たり、何が起きるか」を見る。
 * 混んだ機械では実際の 2 回の押下が 500ms より離れ、守りの対象の外になって揺れる（間隔の境目は単体が見る）
 */
async function freezePressTime(page: Page): Promise<void> {
  await page.evaluate(() =>
    window.addEventListener('click', (event) => Object.defineProperty(event, 'timeStamp', { value: Number(document.body.dataset['pressAt']) }), true),
  );
}
/** 次の操作を押した時刻。前の操作から守りの時間より離す時は、大きく違う値にする */
async function pressAt(page: Page, at: number): Promise<void> {
  await page.evaluate((v) => void (document.body.dataset['pressAt'] = String(v)), at);
}

/** `target` が `scroller` の見える範囲に全部入っている */
async function expectInside(target: Locator, scroller: string, label: string): Promise<void> {
  await expect
    .poll(
      () =>
        target.evaluate((el, selector) => {
          const outer = el.closest(selector)!.getBoundingClientRect();
          const box = el.getBoundingClientRect();
          return Math.min(box.left - outer.left, box.top - outer.top, outer.right - box.right, outer.bottom - box.bottom);
        }, scroller),
      { message: label },
    )
    .toBeGreaterThanOrEqual(-0.5);
}

test.describe('枠の名前の欄・保存・知らせは、送らずに見える', () => {
  for (const viewport of [SIZES[1], SIZES[3]]) {
    test(`Given ${viewport.width}×${viewport.height} / When 枠を開いて保存する / Then 名前の欄と保存のボタンが開いた時から見え、知らせも送らずに見えて、ボタンは動かない`, async ({ page }) => {
      // Given
      await page.setViewportSize(viewport);
      await openWithPatterns(page, MINE);
      const panel = await openPanel(page);
      const name = panel.getByLabel('名前（なくてもよい）');
      const save = panel.getByRole('button', { name: 'この式を保存', exact: true });
      await expect(name, '名前の欄').toBeInViewport({ ratio: 1 });
      await expect(save, '保存のボタン').toBeInViewport({ ratio: 1 });
      const before = await save.boundingBox();

      // When
      await saveOne(panel, page);

      // Then
      const status = panel.getByRole('status');
      await expect(status).toHaveText('保存しました');
      await expect(status, '知らせ').toBeInViewport({ ratio: 1 });
      await expect(name, '名前の欄').toBeInViewport({ ratio: 1 });
      expect((await save.boundingBox())?.y, '保存のボタンは動かない').toBeCloseTo(before?.y ?? Number.NaN, 0);
    });
  }

  test('Given 390×844 で札が多い枠 / When 一覧の「消す」へ Tab で進む / Then 下端に隠れない', async ({ page }) => {
    // Given
    await page.setViewportSize(SIZES[1]);
    await openWithPatterns(page, MINE);
    const panel = await openPanel(page);
    const remove = panel.getByRole('button', { name: '戦闘の命中8 2D6+8 を消す', exact: true });
    await panel.getByRole('button', { name: '戦闘の命中8 2D6+8 を直す', exact: true }).focus();

    // When
    await page.keyboard.press('Tab');

    // Then
    await expect(remove).toBeFocused();
    const gap = await remove.evaluate((el) => el.closest('.dice-panel-body')!.querySelector('.dice-panel-foot')!.getBoundingClientRect().top - el.getBoundingClientRect().bottom);
    expect(gap, '下端との間').toBeGreaterThanOrEqual(0);
  });

  test('Given 文字 200% の 390×844 / When 枠を開く / Then 下端は留めず、中身と一緒に送れる', async ({ page }) => {
    // Given
    await page.setViewportSize(SIZES[1]);
    await openWithPatterns(page, MINE);
    await page.evaluate(() => void (document.documentElement.style.fontSize = '200%'));

    // When
    const panel = await openPanel(page);

    // Then: 開いた直後の下端は画面の外（中身の末尾）にあり、本文を末尾まで送ると見える
    const save = panel.getByRole('button', { name: 'この式を保存', exact: true });
    await expect(save).not.toBeInViewport();
    await save.scrollIntoViewIfNeeded();
    await expect(save).toBeInViewport({ ratio: 1 });
  });
});

/** 画面の大きさと文字の大きさ（%）。下端を留める大きさと、留めない大きさ（文字 200%）の両方 */
const EDIT_SIZES = [
  { width: 320, height: 568, scale: 100, pinned: true },
  { width: 375, height: 667, scale: 100, pinned: true },
  { width: 1280, height: 640, scale: 100, pinned: true },
  { width: 390, height: 844, scale: 130, pinned: true },
  { width: 390, height: 844, scale: 150, pinned: true },
  { width: 390, height: 844, scale: 200, pinned: false },
] as const;

async function openScaled(page: Page, size: (typeof EDIT_SIZES)[number]): Promise<Locator> {
  await page.setViewportSize({ width: size.width, height: size.height });
  await openWithPatterns(page, MINE);
  await page.evaluate((scale) => void (document.documentElement.style.fontSize = `${scale}%`), size.scale);
  return openPanel(page);
}

test.describe('直す・消すの後、名前の欄と知らせが画面の中に全部見える', () => {
  for (const size of EDIT_SIZES) {
    test(`Given ${size.width}×${size.height} で文字 ${size.scale}% / When 札を直し始めて、別の札を消す / Then 名前の欄と知らせが全部見え、留めている下端の高さは変わらない`, async ({ page }) => {
      // Given
      const panel = await openScaled(page, size);
      const foot = panel.locator('.dice-panel-foot');
      const height = async (): Promise<number> => (await foot.boundingBox())?.height ?? Number.NaN;
      const before = await height();
      const name = panel.getByLabel('名前（なくてもよい）');

      // When（続く「消す」は、守りの時間より後に押したことにする）
      await freezePressTime(page);
      await pressAt(page, 1000);
      await panel.getByRole('button', { name: '戦闘の命中3 2D6+3 を直す', exact: true }).click();
      await pressAt(page, 2000);

      // Then
      await expectInside(name, '.dice-panel-body', '名前の欄');
      await expect(name).toBeInViewport({ ratio: 1 });
      if (size.pinned) expect(await height(), '直している間の下端の高さ').toBeCloseTo(before, 0);

      // When
      await panel.getByRole('button', { name: '戦闘の命中5 2D6+5 を消す', exact: true }).click();

      // Then
      const status = panel.getByRole('status');
      await expect(status).toHaveText('消しました');
      await expectInside(status, '.dice-panel-body', '知らせ');
      await expect(status).toBeInViewport({ ratio: 1 });
      if (size.pinned) expect(await height(), '知らせがある間の下端の高さ').toBeCloseTo(before, 0);
    });

    test(`Given ${size.width}×${size.height} で文字 ${size.scale}% / When 枠の中を Tab で進む / Then フォーカスした操作は切れない`, async ({ page }) => {
      // Given
      const panel = await openScaled(page, size);
      const cut: string[] = [];

      // When
      for (let i = 0; i < 60; i += 1) {
        await page.keyboard.press('Tab');
        const found = await panel.evaluate((dialog) => {
          const el = document.activeElement;
          const body = dialog.querySelector('.dice-panel-body')!;
          if (el === null || !body.contains(el)) return null;
          const foot = body.querySelector('.dice-panel-foot')!;
          const box = el.getBoundingClientRect();
          const view = body.getBoundingClientRect();
          // 下端より上の操作は、留めた下端の下に入っても切れている
          const bottom = foot.contains(el) ? view.bottom : Math.min(view.bottom, foot.getBoundingClientRect().top);
          const hidden = Math.max(box.bottom - bottom, view.top - box.top);
          return hidden > 1 ? `${el.getAttribute('aria-label') ?? el.textContent}: ${Math.round(hidden)}px` : null;
        });
        if (found !== null) cut.push(found);
      }

      // Then
      expect(cut).toEqual([]);
    });
  }

  test('Given 1280×640 で文字 150% / When 脇の札の一覧を見る / Then 1 枚目の札が一覧の中に全部見える', async ({ page }) => {
    // Given
    await page.setViewportSize({ width: 1280, height: 640 });
    await openWithPatterns(page, MINE);
    await page.evaluate(() => void (document.documentElement.style.fontSize = '150%'));

    // When
    await showPatterns(page);

    // Then
    await expectInside(page.locator('.dice-pattern-card').first(), '.dice-pattern-cards', '1 枚目の札');
  });
});

test.describe('枠の本文は横にはみ出さず、保存した札の名前と式が読める', () => {
  /** 名前は上限の 20 字。末尾は式が最長（10 項と修正値）で、1 行には入らない */
  const ROWS = [
    { id: 'long', name: 'あいうえおかきくけこさしすせそたちつてと', spec: { terms: [{ count: 1, sides: 20, color: 'auto' }], modifier: 0 } },
    { id: 'short', name: '戦闘の命中3', spec: { terms: [{ count: 2, sides: 6, color: 'auto' }], modifier: 3 } },
    { id: 'unnamed', name: '', spec: { terms: [{ count: 1, sides: 100, color: 'auto' }], modifier: 0 } },
    { id: 'longest', name: 'Abcdefghijklmnopqrst', spec: { terms: Array.from({ length: 10 }, () => ({ count: 1, sides: 20, color: 'auto' })), modifier: -999 } },
  ];

  for (const width of [320, 390, 768, 1280]) {
    test(`Given 幅 ${width} で 3D の盤 / When 文字 100・150・200% で枠を開く / Then 本文は横にはみ出さず、短い式は 1 行で、名前の欄の幅が下限以上`, async ({ page }) => {
      // Given（3D の盤は、枠に「ダイスの見た目」の欄も出る）
      await page.setViewportSize({ width, height: 844 });
      await createRoomAndOpenDice(page, NAME);
      await page.evaluate((v) => localStorage.setItem('tasuki.dice.patterns', JSON.stringify({ version: 1, items: v })), ROWS);
      await page.reload();
      await settleStageFirstPaint(page);
      const panel = await openPanel(page);
      await expect(panel.locator('.dice-saved-row')).toHaveCount(ROWS.length);

      for (const { scale, editing } of [false, true].flatMap((editing) => [100, 150, 200].map((scale) => ({ scale, editing })))) {
        // When（直している間は、長い「直しています」の印が名前の欄の上に出る）
        await page.evaluate((s) => void (document.documentElement.style.fontSize = `${s}%`), scale);
        if (editing && scale === 100) await panel.getByRole('button', { name: `${ROWS[0]!.name} 1D20 を直す`, exact: true }).click();

        // Then
        const found = await panel.locator('.dice-panel-body').evaluate((body) => {
          const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
          const rows = [...body.querySelectorAll('.dice-saved-row')].slice(0, 3).map((row) => {
            const code = row.querySelector('code')!;
            const style = getComputedStyle(row);
            const content = row.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
            const label = row.querySelector('.dice-saved-label')!;
            // 名前と式が 1 行ずつで切れていない札は、中身が 8rem より短ければ狭くてよい（ボタンを次の段へ送る理由が無い）
            const unbroken = label.scrollWidth <= label.clientWidth + 1 && [...label.children].every((part) => part.getBoundingClientRect().height <= parseFloat(getComputedStyle(part).lineHeight) * 1.5);
            return {
              lines: Math.round(code.getBoundingClientRect().height / parseFloat(getComputedStyle(code).lineHeight)),
              readable: unbroken || label.getBoundingClientRect().width >= Math.min(8 * rem, content) - 1,
            };
          });
          // 名前の欄は下端の中に収まる（本文の外へ出ると、フォーカスしても端が切れる）
          const input = body.querySelector('.dice-saved-name input')!.getBoundingClientRect();
          const foot = body.querySelector('.dice-panel-foot')!.getBoundingClientRect();
          const inputOut = Math.max(0, Math.round(input.right - foot.right), Math.round(foot.left - input.left));
          return { overflow: Math.max(0, body.scrollWidth - body.clientWidth), inputOut, rows };
        });
        const row = { lines: 1, readable: true };
        expect(found, `文字 ${scale}%${editing ? '・直している間' : ''}`).toEqual({ overflow: 0, inputOut: 0, rows: [row, row, row] });
      }
    });
  }
});

test.describe('直し終えた後に続けて押しても、札は増えない', () => {
  for (const viewport of [SIZES[1], SIZES[3]]) {
    test(`Given ${viewport.width}×${viewport.height} / When 「この式で直す」を素早く 2 回押す・Enter を続けて押す / Then 札の数は変わらず、Enter で直した後のフォーカスは直した札の「直す」に移る`, async ({ page }) => {
      // Given
      await page.setViewportSize(viewport);
      await openWithPatterns(page, MINE);
      await freezePressTime(page);
      const panel = await openPanel(page);
      const rows = panel.locator('.dice-saved-row');
      const edit = panel.getByRole('button', { name: '戦闘の命中1 2D6+1 を直す', exact: true });
      const update = panel.getByRole('button', { name: 'この式で直す', exact: true });
      await pressAt(page, 1000);
      await edit.click();
      await pressAt(page, 2000);
      const box = (await update.boundingBox())!;

      // When: 素早い 2 回押し（2 回目は、直し終えて同じ場所に来た「この式を保存」に当たる）
      await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);

      // Then
      await expect(panel.getByRole('status')).toHaveText('直しました');
      await expect(rows).toHaveCount(MINE.length);

      // When: キーで直し、続けて Enter を押し、押しっぱなしにもする
      await pressAt(page, 3000);
      await edit.click();
      await pressAt(page, 4000);
      await update.focus();
      await page.keyboard.press('Enter');
      await expect(edit).toBeFocused();
      await page.keyboard.press('Enter');
      await page.keyboard.press('Enter');
      await page.keyboard.down('Enter');
      await page.keyboard.down('Enter');
      await page.keyboard.up('Enter');

      // Then
      await expect(rows).toHaveCount(MINE.length);
    });
  }

  test('Given 枠を開いて式がある / When 「この式を保存」にフォーカスして Enter を押しっぱなしにする / Then 札は 1 枚だけ増える', async ({ page }) => {
    // Given
    await page.setViewportSize(SIZES[1]);
    await openWithPatterns(page, MINE);
    const panel = await openPanel(page);
    await addDieButton(page, 8).click();
    await panel.getByRole('button', { name: 'この式を保存', exact: true }).focus();

    // When
    for (let i = 0; i < 4; i += 1) await page.keyboard.down('Enter');
    await page.keyboard.up('Enter');

    // Then
    await expect(panel.locator('.dice-saved-row')).toHaveCount(MINE.length + 1);
  });
});

/** 二度押しする操作。`rows` は終わった後の札の枚数の増減（1 回分だけ） */
const DOUBLE_PRESSES = [
  { target: 'この式を保存', editing: true, rows: 1, status: '保存しました' },
  { target: 'この式で直す', editing: true, rows: 0, status: '直しました' },
  { target: '戦闘の命中1 2D6+1 を消す', editing: false, rows: -1, status: '消しました' },
] as const;

for (const pointer of ['マウス', '指'] as const) {
  test.describe(`${pointer}で二度押ししても、1 回分しか効かない`, () => {
    test.use({ hasTouch: pointer === '指' });

    for (const viewport of [SIZES[1], SIZES[3]]) {
      for (const { target, editing, rows, status } of DOUBLE_PRESSES) {
        const tag = pointer === '指' ? '@webkit ' : '';
        test(`${tag}Given ${viewport.width}×${viewport.height} / When 「${target}」を${pointer}で 2 回押す / Then 振らず、枠は開いたまま、札の増減は 1 回分`, async ({ page }) => {
          // Given
          const sent = watchSentFrames(page);
          await page.setViewportSize(viewport);
          await openWithPatterns(page, MINE);
          await freezePressTime(page);
          const panel = await openPanel(page);
          await pressAt(page, 1000);
          if (editing) await panel.getByRole('button', { name: '戦闘の命中1 2D6+1 を直す', exact: true }).click();
          await pressAt(page, 2000);
          const button = panel.getByRole('button', { name: target, exact: true });
          await button.scrollIntoViewIfNeeded();
          const box = (await button.boundingBox())!;
          const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];

          // When（2 回目は、1 回目で入れ替わった同じ場所のボタンに当たる）
          if (pointer === 'マウス') await page.mouse.dblclick(x, y);
          else {
            await page.touchscreen.tap(x, y);
            await page.touchscreen.tap(x, y);
          }

          // Then
          await expect(panel.getByRole('status')).toHaveText(status);
          await expect(panel).toBeVisible();
          await expect(panel.locator('.dice-saved-row')).toHaveCount(MINE.length + rows);
          expect(parseFrames(sent.payloads).filter((frame) => (frame as { command?: unknown }).command === 'dice.roll')).toEqual([]);
        });
      }
    }
  });
}

test.describe('直し始めた直後は、下端の操作を受けない', () => {
  test('Given 390×844 の枠 / When 「直す」の直後に下端の「この式で直す」「この式を保存」を押す / Then 直している途中のままで、札は増えない', async ({ page }) => {
    // Given
    await page.setViewportSize(SIZES[1]);
    await openWithPatterns(page, MINE);
    await freezePressTime(page);
    const panel = await openPanel(page);
    await pressAt(page, 1000);
    await panel.getByRole('button', { name: '戦闘の命中1 2D6+1 を直す', exact: true }).click();

    // When（二度押しの 2 回目が下端に当たった時と同じ時刻）
    await panel.getByRole('button', { name: 'この式で直す', exact: true }).click();
    await panel.getByRole('button', { name: 'この式を保存', exact: true }).click();

    // Then
    await expect(panel.locator('.dice-saved-editing')).toBeVisible();
    await expect(panel.getByRole('status')).toHaveText('');
    await expect(panel.locator('.dice-saved-row')).toHaveCount(MINE.length);
  });

  // 200% は下端を留めない大きさ。札を本文の上の端に置くと、送られた後の同じ場所には別の札の「消す」が来る（守りが無いと 1 枚消える）
  for (const { scale, block } of [
    { scale: 100, block: 'center' },
    { scale: 200, block: 'start' },
  ] as const) {
    test(`Given 390×844 で文字 ${scale}% / When 一覧の「直す」を二度押しする / Then 札の数は変わらず、最初に押した札を直している`, async ({ page }) => {
      // Given（200% は下端を留めない大きさで、押した後に本文が送られる）
      await page.setViewportSize(SIZES[1]);
      await openWithPatterns(page, MINE);
      await page.evaluate((s) => void (document.documentElement.style.fontSize = `${s}%`), scale);
      await freezePressTime(page);
      const panel = await openPanel(page);
      await pressAt(page, 1000);
      // 直し始めで「これから振るダイス」の高さが変わらないよう、先に同じ面のダイスを組んでおく
      await addDieButton(page, 6).click();
      await addDieButton(page, 6).click();
      const edit = panel.getByRole('button', { name: '戦闘の命中5 2D6+5 を直す', exact: true });
      await edit.evaluate((el, b) => el.scrollIntoView({ block: b }), block);
      const box = (await edit.boundingBox())!;

      // When
      await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);

      // Then
      await expect(panel.locator('.dice-saved-editing')).toContainText('戦闘の命中5');
      await expect(panel.getByRole('status')).toHaveText('');
      await expect(panel.locator('.dice-saved-row')).toHaveCount(MINE.length);
    });
  }
});

test.describe('「やり直す」の直後は、上がって来た一覧の操作を受けない', () => {
  test('Given 320×568 で文字 200%・直し中に 3 項足した / When 「やり直す」を二度押しする / Then 札は全部残り、直し中の札も変わらない', async ({ page }) => {
    // Given（「これから振るダイス」の行がまとめて消えて一覧が上がり、押した所へ一覧の「消す」が来る）
    await page.setViewportSize({ width: 320, height: 568 });
    await openWithPatterns(page, MINE);
    await page.evaluate(() => void (document.documentElement.style.fontSize = '200%'));
    await freezePressTime(page);
    const panel = await openPanel(page);
    await pressAt(page, 1000);
    await panel.getByRole('button', { name: '戦闘の命中5 2D6+5 を直す', exact: true }).click();
    for (const sides of [4, 8, 20]) await addDieButton(page, sides).click();
    await pressAt(page, 2000);
    const clear = panel.getByRole('button', { name: 'やり直す', exact: true });
    await clear.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const box = (await clear.boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.mouse.click(x, y);
    // 2 回目が当たる所に、実際に「消す」がある（無ければ、守りが無くても通ってしまう）
    await expect
      .poll(() => page.evaluate(([a, b]) => document.elementFromPoint(a!, b!)?.closest('button')?.getAttribute('aria-label') ?? null, [x, y]), { message: '2 回目が当たる操作' })
      .toMatch(/を消す$/);

    // When
    await page.mouse.click(x, y);

    // Then
    await expect(panel.locator('.dice-saved-row')).toHaveCount(MINE.length);
    await expect(panel.locator('.dice-saved-editing')).toContainText('戦闘の命中5');
    await expect(panel.getByRole('status')).toHaveText('');
  });
});

test.describe('直し中の保存の直後は、送られて来た一覧の操作を受けない', () => {
  test('Given 390×844 で文字 200% / When 直し中の「この式を保存」を二度押しする / Then 札は 1 枚増えるだけで、ほかの札は残る', async ({ page }) => {
    // Given（下端を留めない大きさ。保存すると一覧が 1 行伸びて本文が送られ、押した所へ一覧の「消す」が来る）
    await page.setViewportSize(SIZES[1]);
    await openWithPatterns(page, MINE);
    await page.evaluate(() => void (document.documentElement.style.fontSize = '200%'));
    await freezePressTime(page);
    const panel = await openPanel(page);
    await pressAt(page, 1000);
    await panel.getByRole('button', { name: '戦闘の命中5 2D6+5 を直す', exact: true }).click();
    await pressAt(page, 2000);
    const save = panel.getByRole('button', { name: 'この式を保存', exact: true });
    await save.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const box = (await save.boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.mouse.click(x, y);
    await expect(panel.getByRole('status')).toHaveText('保存しました');
    // 2 回目が当たる所に、実際に「消す」がある（無ければ、守りが無くても通ってしまう）
    await expect
      .poll(() => page.evaluate(([a, b]) => document.elementFromPoint(a!, b!)?.closest('button')?.getAttribute('aria-label') ?? null, [x, y]), { message: '2 回目が当たる操作' })
      .toMatch(/を消す$/);

    // When
    await page.mouse.click(x, y);

    // Then
    await expect(panel.getByRole('status')).toHaveText('保存しました');
    await expect(panel.locator('.dice-saved-row')).toHaveCount(MINE.length + 1);
    for (const { name } of MINE) await expect(panel.locator('.dice-saved-row b').getByText(name, { exact: true }).first()).toBeAttached();
  });
});

test.describe('保存して枠を閉じた後、保存した札が一覧の見える所にある', () => {
  for (const viewport of SIZES) {
    test(`Given ${viewport.width}×${viewport.height} で札が多い / When 保存して枠を閉じる / Then 保存した札が一覧の中に見え、頁は送られない`, async ({ page }) => {
      // Given
      await page.setViewportSize(viewport);
      await openWithPatterns(page, MINE);
      await showPatterns(page);
      const panel = await openPanel(page);
      await saveOne(panel, page);
      const scrollBefore = await page.evaluate(() => window.scrollY);

      // When
      await closeSheets(page);

      // Then
      await expectInside(presetButton(page, `${SAVED_NAME} 1D8`), '.dice-pattern-cards', SAVED_LABEL);
      expect(await page.evaluate(() => window.scrollY), '頁は送られない').toBe(scrollBefore);
    });
  }
});

test.describe('枠と一覧の見出しは、どの幅でもはみ出さず重ならない', () => {
  for (const viewport of SIZES) {
    test(`Given ${viewport.width}×${viewport.height} / When 一覧の見出しと直している枠を見る / Then 案内は 1 行で隣のボタンと重ならず、枠の下端は横にはみ出さず重ならない`, async ({ page }) => {
      // Given
      await page.setViewportSize(viewport);
      await openWithPatterns(page, MINE);
      await showPatterns(page);

      // When: 見出し
      const hint = page.locator('.dice-tap-hint, .dice-pick-caption');

      // Then
      await expect(hint).toHaveText(/押すと振る・長押しで強さ/);
      const caption = await hint.evaluate((el) => {
        const box = el.getBoundingClientRect();
        const button = el.closest('.dice-rail-panel-head, .dice-pick')!.querySelector(':scope > button')!.getBoundingClientRect();
        const overlap = Math.min(box.right, button.right) - Math.max(box.left, button.left) > 0.5 && Math.min(box.bottom, button.bottom) - Math.max(box.top, button.top) > 0.5;
        return { lines: Math.round(box.height / parseFloat(getComputedStyle(el).lineHeight)), overflow: el.scrollWidth - el.clientWidth, overlap };
      });
      expect(caption).toEqual({ lines: 1, overflow: 0, overlap: false });
      if (viewport.width >= 1280) {
        // 脇は 1 行に並び、間は `--space-2` 以上。行はボタン 1 つぶんの高さで、札の一覧を低くしない
        const row = await hint.evaluate((el) => {
          const head = el.parentElement!;
          const box = el.getBoundingClientRect();
          const button = head.querySelector('button')!.getBoundingClientRect();
          const style = getComputedStyle(head);
          return {
            apart: Math.abs((box.top + box.bottom) / 2 - (button.top + button.bottom) / 2),
            gap: button.left - box.right,
            extra: head.getBoundingClientRect().height - button.height - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom),
          };
        });
        expect(row.apart, '案内とボタンは同じ行').toBeLessThanOrEqual(1);
        expect(row.gap, '案内とボタンの間').toBeGreaterThanOrEqual(8);
        expect(row.extra, '行はボタンの高さだけ').toBeLessThanOrEqual(0.5);
      }

      // When: 直している枠
      const panel = await openPanel(page);
      await panel.getByRole('button', { name: '戦闘の命中0 2D6 を直す', exact: true }).click();

      // Then
      const foot = await panel.locator('.dice-panel-foot').evaluate((el) => {
        const boxes = [...el.querySelectorAll('.dice-panel-name-head > :not(.ui-visually-hidden), .dice-saved-name > input, .dice-panel-actions > button')].map((part) =>
          part.getBoundingClientRect(),
        );
        const overlaps = boxes.flatMap((a, i) =>
          boxes.slice(i + 1).filter((b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5),
        );
        const body = el.closest('.dice-panel-body')!;
        return { overlaps: overlaps.length, overflow: body.scrollWidth - body.clientWidth };
      });
      expect(foot).toEqual({ overlaps: 0, overflow: 0 });
    });
  }
});

test.describe('動きを減らす設定では、長押しの案内を出さない', () => {
  test.use({ reducedMotion: 'reduce' });

  test('Given 動きを減らす設定の 390×844 / When 開く / Then 見出しは「押すと振る」だけ', async ({ page }) => {
    // Given
    await page.setViewportSize(SIZES[1]);

    // When
    await createRoomAndOpenNumbersDice(page, NAME);

    // Then
    await expect(page.locator('.dice-pick-caption')).toHaveText('パターン（押すと振る）');
  });
});
