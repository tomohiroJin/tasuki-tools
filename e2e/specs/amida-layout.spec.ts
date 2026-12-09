/**
 * あみだの枠の高さと、横の溢れ・押せる大きさ・コントラスト・キーボードの流れ（#764）。
 *
 * 選ぶ・たどる・結果（あみだ／誰がどれか）の 4 局面で、枠（`.amida-frame`）と舞台（`.amida-stage`）の高さの差を 0 に保つ
 * （段が変わるたびに画面が跳ねないため）。用意の段は自然に伸びてよいので、差を見ない。
 */
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { expectReadable, expectScreenAcrossWidths, expectTouchTargets, scanContrast } from '../support/a11y';
import { fillButton, fillDestinations, joinAmidaTool, openAmidaTool, showList, startButton } from '../support/amida';

const WIDTHS = [320, 390, 768, 1280, 1920] as const;
const HEIGHT: Record<number, number> = { 320: 640, 390: 844, 768: 1024, 1280: 800, 1920: 1080 };

interface Sizes {
  readonly frame: number;
  readonly stageTop: number;
  readonly stage: number;
  readonly main: number;
  readonly overflow: number;
  readonly readoutClip: number;
  readonly stripOverMain: number;
  readonly footClipped: string[];
  readonly memberMin: number | null;
  readonly headMin: number;
}

async function sizes(page: Page): Promise<Sizes> {
  return page.evaluate(() => {
    const rect = (sel: string) => document.querySelector(sel)!.getBoundingClientRect();
    const frame = rect('.amida-frame');
    const stage = rect('.amida-stage');
    const main = rect('.amida-stage-main');
    const strip = rect('.amida-strip');
    const readout = document.querySelector<HTMLElement>('.amida-readout')!;
    const visible = (el: HTMLElement): boolean => el.closest('.bd')?.getAttribute('data-fold') !== 'true';
    // 札の字が欠けない（折り返しの 2 行までは数に入れる。畳んだ札の字は見えない形で残すので数えない）
    const footClipped = [...document.querySelectorAll<HTMLElement>('.bd-foot-name, .bd-head-name')]
      .filter((el) => visible(el) && (el.scrollHeight > el.clientHeight + 2 || el.scrollWidth > el.clientWidth + 2) && getComputedStyle(el).textOverflow !== 'ellipsis')
      .map((el) => el.textContent ?? '');
    const members = [...document.querySelectorAll<HTMLElement>('.amida-table-member')].map((el) => el.getBoundingClientRect().width);
    const heads = [...document.querySelectorAll<HTMLElement>('.bd-head')].map((el) => Math.min(el.getBoundingClientRect().width, el.getBoundingClientRect().height));
    return {
      frame: frame.height,
      stageTop: stage.top - frame.top,
      stage: stage.height,
      main: main.height,
      overflow: document.documentElement.scrollWidth - innerWidth,
      readoutClip: readout.scrollHeight - readout.clientHeight,
      stripOverMain: main.bottom - strip.top,
      footClipped,
      memberMin: members.length === 0 ? null : Math.min(...members),
      headMin: heads.length === 0 ? 999 : Math.min(...heads),
    };
  });
}

type Phase = 'picking' | 'tracing' | 'result' | 'list';

/** 同じ局面を 4 つの幅で測る。横の溢れ・知らせの欠け・帯と盤の重なり・札の字の欠け・札の大きさを、その場で確かめる。 */
async function sweep(page: Page, phase: Phase, label: string, into: Map<string, Sizes[]>): Promise<void> {
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: HEIGHT[width]! });
    await page.waitForTimeout(150);
    if (phase === 'tracing' && (await page.locator('.amida-frame').getAttribute('data-step')) !== 'tracing') return;
    const now = await sizes(page);
    const where = `${label}・${phase}・${width}px`;
    expect(now.overflow, `${where}: 横に溢れる`).toBeLessThanOrEqual(0);
    expect(now.readoutClip, `${where}: 知らせが切れる`).toBeLessThanOrEqual(2);
    expect(now.stripOverMain, `${where}: 帯が盤に重なる`).toBeLessThanOrEqual(0.5);
    expect(now.footClipped, `${where}: 札の字が欠ける`).toEqual([]);
    expect(now.headMin, `${where}: 名前の札が 44px 未満`).toBeGreaterThanOrEqual(44);
    if (now.memberMin !== null) expect(now.memberMin, `${where}: 一覧の札の字が 1 字ずつに潰れる`).toBeGreaterThanOrEqual(64);
    into.set(`${label}@${width}`, [...(into.get(`${label}@${width}`) ?? []), now]);
  }
}

function expectSameFrame(into: Map<string, Sizes[]>): void {
  for (const [key, list] of into) {
    const frames = list.map((s) => s.frame);
    const tops = list.map((s) => s.stageTop);
    const stages = list.map((s) => s.stage);
    expect(Math.max(...frames) - Math.min(...frames), `${key}: 枠の高さが局面で動く（${frames.join(' / ')}）`).toBeLessThanOrEqual(1);
    expect(Math.max(...stages) - Math.min(...stages), `${key}: 舞台の高さが局面で動く（${stages.join(' / ')}）`).toBeLessThanOrEqual(1);
    expect(Math.max(...tops) - Math.min(...tops), `${key}: 舞台の位置が局面で動く（${tops.join(' / ')}）`).toBeLessThanOrEqual(1);
  }
}

/** 結果の道の終わり（◆）が、盤の見える範囲に入っている。 */
async function endMarkVisible(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const host = document.querySelector<HTMLElement>('.amida-board-host')!.getBoundingClientRect();
    const end = document.querySelector('.bd-mark--end')?.getBoundingClientRect();
    if (end === undefined) return false;
    return end.top >= host.top - 1 && end.bottom <= host.bottom + 1 && end.left >= host.left - 1 && end.right <= host.right + 1;
  });
}

for (const zoom of [100, 200] as const) {
  for (const count of [2, 10, 30] as const) {
    test.describe(`あみだの枠は局面・幅・文字の大きさが変わっても高さが動かない（文字 ${zoom}%・${count} 列）`, () => {
      test(`Given ${count} 列 / When 選ぶ・たどる・結果（あみだ・誰がどれか）を 4 つの幅で測る / Then 枠・舞台の高さと位置が同じで、横に溢れず、知らせは切れず、帯は盤に重ならず、札の字は欠けない`, async ({ page, openPeer }) => {
        test.setTimeout(420_000);
        if (zoom === 200) {
          await page.addInitScript(() => {
            const set = (): void => document.documentElement?.style.setProperty('font-size', '200%');
            set();
            document.addEventListener('readystatechange', set);
            document.addEventListener('DOMContentLoaded', set);
          });
        }
        const label = `${count}列・${zoom}%`;
        const url = await openAmidaTool(page, 'layout-a');
        const peer = await openPeer('layout-b');
        await joinAmidaTool(peer.page, url, 'layout-b');
        await fillDestinations(page, [{ name: '朝会の進行', count }]);
        // 用意の段は枠の高さを見ない（狭い幅で自然に伸びる）。横の溢れだけ確かめる
        for (const width of WIDTHS) {
          await page.setViewportSize({ width, height: HEIGHT[width]! });
          await page.waitForTimeout(150);
          expect((await sizes(page)).overflow, `${label}・用意・${width}px: 横に溢れる`).toBeLessThanOrEqual(0);
        }
        await page.setViewportSize({ width: 1280, height: 800 });
        await startButton(page).click();
        await expect(page.getByRole('button', { name: /^1 列目・/ })).toBeVisible();
        const phases = new Map<string, Sizes[]>();
        await sweep(page, 'picking', label, phases);
        await page.setViewportSize({ width: 1280, height: 800 });
        await fillButton(page).click();
        await expect(page.locator('.amida-frame[data-step="tracing"]')).toBeVisible();
        await sweep(page, 'tracing', label, phases);
        await showList(page, 30_000);
        await page.getByRole('tab', { name: 'あみだ', exact: true }).click();
        await sweep(page, 'result', label, phases);
        if (count === 30) {
          // 30 列の横倒しでも、道の終わり（◆）が見える（1 列目・16 列目・30 列目を選ぶ）
          for (const width of [320, 390, 1280]) {
            await page.setViewportSize({ width, height: HEIGHT[width]! });
            for (const line of [1, 16, 30]) {
              const head = page.locator('.bd-head').nth(line - 1);
              // 選んでいる札をもう一度押すと外れるので、選んでいないときだけ押す
              if ((await head.getAttribute('aria-pressed')) !== 'true') await head.click();
              await page.waitForTimeout(120);
              expect(await endMarkVisible(page), `${label}・${width}px・${line} 列目を選ぶ: ◆ が見えない`).toBe(true);
            }
          }
        }
        await page.getByRole('tab', { name: '誰がどれか', exact: true }).click();
        await sweep(page, 'list', label, phases);
        expectSameFrame(phases);
      });
    });
  }
}

test.describe('あみだの枠は画面に収まる', () => {
  test('Given 結果 / When 320×640 と 390×844 の文字 100% で測る / Then 枠が画面に収まり、盤は 390×844 で 400px 以上ある', async ({ page, openPeer }) => {
    test.setTimeout(120_000);
    const url = await openAmidaTool(page, 'fit-a');
    const peer = await openPeer('fit-b');
    await joinAmidaTool(peer.page, url, 'fit-b');
    await fillDestinations(page, [{ name: '朝会の進行', count: 10 }]);
    await startButton(page).click();
    await fillButton(page).click();
    await showList(page, 20_000);
    await page.getByRole('tab', { name: 'あみだ', exact: true }).click();
    await page.setViewportSize({ width: 320, height: 640 });
    await page.waitForTimeout(150);
    expect((await sizes(page)).frame, '320×640: 枠が画面を超える').toBeLessThanOrEqual(640);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(150);
    const now = await sizes(page);
    expect(now.frame, '390×844: 枠が画面を超える').toBeLessThanOrEqual(844);
    expect(now.main, '390×844: 盤が試作より低い').toBeGreaterThanOrEqual(400);
  });
});

  test('Given 結果のあみだ / When 5 つの幅・文字 100% で測る / Then 操作は 44px 以上・重ならず、字は読める（AA）', async ({ page, openPeer }) => {
    test.setTimeout(180_000);
    const url = await openAmidaTool(page, 'a11y-a');
    const peer = await openPeer('a11y-b');
    await joinAmidaTool(peer.page, url, 'a11y-b');
    await fillDestinations(page, [{ name: '司会', count: 2 }]);
    // 用意の段は狭い幅でページが画面より長い。下端に留まる帯（sticky）が、画面の外の本文に重なって見えるのは帯の作り（#554）なので、
    // 画面を縦に長くして、ページ全体が見える状態で測る
    for (const width of [320, 390, 768, 1280]) {
      await page.setViewportSize({ width, height: 1600 });
      await expectTouchTargets(page, `あみだ（入れる）（${width}）`, 6);
    }
    await page.setViewportSize({ width: 1280, height: 900 });
    await startButton(page).click();
    await expect(page.getByRole('button', { name: /^1 列目・/ })).toBeVisible();
    await expectScreenAcrossWidths(page, 'あみだ（選ぶ）', 4);
    // 選ぶ段（伏せた札・名前の札・知らせ・帯）の字の色。背景がグラデーションの所は、擬似要素に置いて測れるようにしてある
    expectReadable(await scanContrast(page, 4), 4, []);
    await fillButton(page).click();
    await showList(page, 20_000);
    await expectScreenAcrossWidths(page, 'あみだ（結果・誰がどれか）', 6);
    const scan = await scanContrast(page, 8);
    expectReadable(scan, 8, []);
    await page.getByRole('tab', { name: 'あみだ', exact: true }).click();
    await expectScreenAcrossWidths(page, 'あみだ（結果・あみだ）', 4);
    expectReadable(await scanContrast(page, 8), 8, []);
  });

  test('Given 結果 / When キーボードだけで名前の札から道を選び、Tab で先へ進む / Then 道が示され、読み上げの状態（aria-pressed・status）が付く', async ({ page, openPeer }) => {
    test.setTimeout(120_000);
    const url = await openAmidaTool(page, 'kbd-a');
    const peer = await openPeer('kbd-b');
    await joinAmidaTool(peer.page, url, 'kbd-b');
    await fillDestinations(page, [{ name: '司会', count: 1 }, { name: '書記', count: 1 }]);
    await startButton(page).click();
    await fillButton(page).click();
    await showList(page, 20_000);
    await page.getByRole('tab', { name: 'あみだ', exact: true }).click();
    const names = page.locator('.amida-stage button[aria-pressed]');
    await expect(names.first()).toBeVisible();
    // 初めは自分の道が選ばれている。選ばれていない名前の札へ移って選ぶ
    const other = page.locator('.amida-stage .bd-head[aria-pressed="false"]');
    await other.first().focus();
    await expect(other.first()).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('.amida-stage button[aria-pressed="true"]')).toHaveCount(2);
    await expect(page.locator('.amida-readout')).toContainText('→');
    await page.keyboard.press('Tab');
    await expect(page.locator('.amida-stage button[aria-pressed="true"]')).toHaveCount(2);
  });

  test('Given 結果 / When 動きを減らす設定にする / Then 選んだ人の道は線の太さ・印・字で示される（色だけに頼らない）', async ({ page, openPeer }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const url = await openAmidaTool(page, 'rm-a');
    const peer = await openPeer('rm-b');
    await joinAmidaTool(peer.page, url, 'rm-b');
    await fillDestinations(page, [{ name: '司会', count: 1 }, { name: '書記', count: 1 }]);
    await startButton(page).click();
    await fillButton(page).click();
    await showList(page, 20_000);
    await page.getByRole('tab', { name: 'あみだ', exact: true }).click();
    const picked = page.locator('.amida-stage button[aria-pressed="true"]');
    await expect(picked).toHaveCount(2);
    // 線の太さ（色ではなく幅で示す）: 選んだ道は、下敷きより太く、通常の縦線より太い
    const widths = await page.evaluate(() => {
      const w = (sel: string): number => parseFloat(getComputedStyle(document.querySelector(sel)!).strokeWidth);
      return { picked: w('.bd-trace--picked'), rail: w('.bd-rail') };
    });
    expect(widths.picked).toBeGreaterThan(widths.rail);
    // 印（● と ◆）は擬似要素で付く: 名前の札の印は、押された札だけに付く
    const mark = await picked.first().evaluate((el) => getComputedStyle(el, '::before').content);
    expect(mark).toContain('●');
  });
