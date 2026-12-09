/**
 * あみだの枠の高さと、横の溢れ・押せる大きさ・コントラスト・キーボードの流れ（#764）。
 *
 * 選ぶ・たどる・結果（あみだ／誰がどれか）の 4 局面で、枠（`.amida-frame`）と舞台（`.amida-stage`）の高さの差を 0 に保つ
 * （段が変わるたびに画面が跳ねないため）。用意の段は自然に伸びてよいので、差を見ない。
 */
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { expectReadable, expectScreenAcrossWidths, expectTouchTargets, resolveColors, scanContrast } from '../support/a11y';
import { fillButton, fillDestinations, joinAmidaTool, openAmidaTool, showList, startButton } from '../support/amida';

const WIDTHS = [320, 390, 768, 1280, 1920] as const;
const HEIGHT: Record<number, number> = { 320: 640, 390: 844, 768: 1024, 1280: 800, 1920: 1080 };

interface Sizes {
  readonly frame: number;
  readonly stageTop: number;
  readonly stage: number;
  readonly mainTop: number;
  readonly main: number;
  readonly overflow: number;
  readonly readoutClip: number;
  readonly stripOverMain: number;
  readonly footClipped: string[];
  readonly nameShort: string[];
  readonly ghostShown: number;
  readonly footMin: number;
  readonly memberMin: number | null;
  readonly headMin: number;
  /** 盤の左右の内側の余白（盤の面の端から、いちばん外の札まで）。盤が無い局面（一覧）は null */
  readonly sideLeft: number | null;
  readonly sideRight: number | null;
  /** 帯（知らせ・操作）の上端と盤の面の下端の間（枠は盤で閉じ、帯は枠の外・盤の下） */
  readonly stripGap: number;
  /** 面（影）を持つのが盤で、舞台と帯は持たない */
  readonly surface: { readonly main: boolean; readonly stage: boolean; readonly strip: boolean };
  /** 一覧の最初の札の上端と盤の面の上端の間（一覧の中に説明の段落を置かず、札に高さを返す）。一覧でなければ null */
  readonly listTop: number | null;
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
    // 名前の札・行き先の札の字は、切れるとき（省略の「…」・行の数の打ち切り）でも、先頭の 2 字と「…」（3 字分）が見える
    const nameShort = [...document.querySelectorAll<HTMLElement>('.bd-foot-name, .bd-head-name')].filter(visible).flatMap((el) => {
      const style = getComputedStyle(el);
      const fontSize = Number.parseFloat(style.fontSize);
      const vertical = style.writingMode.startsWith('vertical');
      const client = vertical ? el.clientHeight : el.clientWidth;
      const scroll = vertical ? el.scrollHeight : el.scrollWidth;
      if (scroll <= client + 1) return [];
      return client >= 3 * fontSize - 1 ? [] : [`${el.textContent ?? ''} ${Math.round(client)}px < ${Math.round(3 * fontSize)}px`];
    });
    const feet = [...document.querySelectorAll<HTMLElement>('.bd-foot')].map((el) => Math.min(el.getBoundingClientRect().width, el.getBoundingClientRect().height));
    const members = [...document.querySelectorAll<HTMLElement>('.amida-table-member')].map((el) => el.getBoundingClientRect().width);
    const heads = [...document.querySelectorAll<HTMLElement>('.bd-head')].map((el) => Math.min(el.getBoundingClientRect().width, el.getBoundingClientRect().height));
    const items = [...document.querySelectorAll<HTMLElement>('.bd-head-item, .bd-foot-item')].map((el) => el.getBoundingClientRect());
    const firstRow = document.querySelector('.amida-table-row')?.getBoundingClientRect();
    const painted = (sel: string): boolean => {
      const style = getComputedStyle(document.querySelector(sel)!);
      return style.boxShadow !== 'none' || style.backgroundColor !== 'rgba(0, 0, 0, 0)' || style.borderTopWidth !== '0px';
    };
    return {
      sideLeft: items.length === 0 ? null : Math.min(...items.map((r) => r.left)) - main.left,
      sideRight: items.length === 0 ? null : main.right - Math.max(...items.map((r) => r.right)),
      stripGap: strip.top - main.bottom,
      surface: { main: painted('.amida-stage-main'), stage: painted('.amida-stage'), strip: painted('.amida-strip') },
      listTop: firstRow === undefined ? null : firstRow.top - main.top,
      frame: frame.height,
      stageTop: stage.top - frame.top,
      stage: stage.height,
      mainTop: main.top - frame.top,
      main: main.height,
      overflow: document.documentElement.scrollWidth - innerWidth,
      readoutClip: readout.scrollHeight - readout.clientHeight,
      stripOverMain: main.bottom - strip.top,
      footClipped,
      nameShort,
      ghostShown: [...document.querySelectorAll<HTMLElement>('.amida-ghost, .amida-ghost *')].filter((el) => getComputedStyle(el).visibility !== 'hidden').length,
      footMin: feet.length === 0 ? 999 : Math.min(...feet),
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
    // たどる局面は、時計を止めて測る（演出が終わって結果になり、測らずに緑になる穴を作らない）。全部の幅で、まだたどっていること
    if (phase === 'tracing') expect(await page.locator('.amida-frame').getAttribute('data-step'), `${label}・たどる・${width}px: 演出が終わって測れない`).toBe('tracing');
    const now = await sizes(page);
    const where = `${label}・${phase}・${width}px`;
    expect(now.overflow, `${where}: 横に溢れる`).toBeLessThanOrEqual(0);
    expect(now.readoutClip, `${where}: 知らせが切れる`).toBeLessThanOrEqual(2);
    expect(now.stripOverMain, `${where}: 帯が盤に重なる`).toBeLessThanOrEqual(0.5);
    expect(now.footClipped, `${where}: 札の字が欠ける`).toEqual([]);
    expect(now.ghostShown, `${where}: 見えない写しが見えている`).toBe(0);
    expect(now.nameShort, `${where}: 札の名前の先頭 2 字が見えない（字が切れて 3 字分の幅が無い）`).toEqual([]);
    expect(now.headMin, `${where}: 名前の札が 44px 未満`).toBeGreaterThanOrEqual(44);
    // 畳んだ行き先の札（幅 320・390 の横倒し）も、札そのものが押せる大きさ 44px 以上（置き場の内側の余白を引いた大きさ）
    expect(now.footMin, `${where}: 行き先の札が 44px 未満`).toBeGreaterThanOrEqual(44 - 0.05);
    if (now.memberMin !== null) expect(now.memberMin, `${where}: 一覧の札の字が 1 字ずつに潰れる`).toBeGreaterThanOrEqual(64);
    // 枠は盤で閉じ、結果の文と操作は枠の外（盤の下）にある（設定画面に見えない）
    expect(now.surface, `${where}: 面（影・地・縁）は盤だけが持つ`).toEqual({ main: true, stage: false, strip: false });
    expect(now.stripGap, `${where}: 帯が盤の面から離れていない`).toBeGreaterThanOrEqual(8);
    // 盤が左右どちらにも寄らない（スクロールの溝を含めて、左右の内側の余白の差は 8px 以内）
    if (now.sideLeft !== null && now.sideRight !== null) {
      expect(Math.abs(now.sideLeft - now.sideRight), `${where}: 盤の左右の余白が違う（左 ${now.sideLeft} / 右 ${now.sideRight}）`).toBeLessThanOrEqual(8);
    }
    // 一覧は、面の上端のすぐ下から札が始まる（説明の段落が高さを取らない）
    if (phase === 'list') expect(now.listTop, `${where}: 一覧の最初の札が面の上端から遠い`).toBeLessThanOrEqual(24);
    into.set(`${label}@${width}`, [...(into.get(`${label}@${width}`) ?? []), now]);
  }
}

function expectSameFrame(into: Map<string, Sizes[]>): void {
  for (const [key, list] of into) {
    const frames = list.map((s) => s.frame);
    const tops = list.map((s) => s.stageTop);
    const stages = list.map((s) => s.stage);
    const mains = list.map((s) => s.main);
    const mainTops = list.map((s) => s.mainTop);
    expect(Math.max(...frames) - Math.min(...frames), `${key}: 枠の高さが局面で動く（${frames.join(' / ')}）`).toBeLessThanOrEqual(1);
    expect(Math.max(...stages) - Math.min(...stages), `${key}: 舞台の高さが局面で動く（${stages.join(' / ')}）`).toBeLessThanOrEqual(1);
    expect(Math.max(...tops) - Math.min(...tops), `${key}: 舞台の位置が局面で動く（${tops.join(' / ')}）`).toBeLessThanOrEqual(1);
    // 枠と舞台が同じでも、下の帯（知らせ・操作）が伸びた分だけ盤が縮むことがある。盤（主役）の高さと位置も局面で同じ
    expect(Math.max(...mains) - Math.min(...mains), `${key}: 盤の高さが局面で動く（${mains.map((m) => Math.round(m)).join(' / ')}）`).toBeLessThanOrEqual(1);
    expect(Math.max(...mainTops) - Math.min(...mainTops), `${key}: 盤の位置が局面で動く（${mainTops.join(' / ')}）`).toBeLessThanOrEqual(1);
  }
}

/**
 * たどる局面: 行き先は先に明かされ（「？」でない・押せる札でもない）、追う 1 本は太く明るく・ほかは細く抑えられる（太さでも差がつく）。
 * 無効の持ち出し・やり直すは、字を暗くする filter を使わず、象牙の控えめの字（部品の既定は 4.5:1 を割る）。
 */
async function expectTracingTone(page: Page, where: string): Promise<void> {
  const facts = await page.evaluate(() => {
    const width = (el: Element): number => Number.parseFloat(getComputedStyle(el).strokeWidth);
    const mine = [...document.querySelectorAll('.bd-trace--mine')];
    const dim = [...document.querySelectorAll('.bd-trace--dim')];
    const disabled = [...document.querySelectorAll<HTMLElement>('.amida-frame .ui-button:disabled')].filter((el) => !el.closest('.amida-ghost') && el.checkVisibility());
    return {
      mine: mine.length,
      dim: dim.length,
      mineWidth: Math.min(...mine.map(width)),
      dimWidth: Math.max(...dim.map(width)),
      dimOpacity: Math.max(...dim.map((el) => Number.parseFloat(getComputedStyle(el).opacity))),
      feet: [...document.querySelectorAll('.bd-foot')].map((el) => (el.textContent ?? '').trim()),
      footButtons: document.querySelectorAll('.bd-feet button').length,
      disabled: disabled.map((el) => ({ name: (el.textContent ?? '').trim(), filter: getComputedStyle(el).filter, color: getComputedStyle(el).color })),
    };
  });
  expect(facts.mine, `${where}: 追う道は 1 本`).toBe(1);
  expect(facts.dim, `${where}: ほかの道は抑える`).toBeGreaterThan(0);
  expect(facts.mineWidth, `${where}: 追う道は抑えた道より太い（色だけに頼らない）`).toBeGreaterThanOrEqual(facts.dimWidth + 2);
  expect(facts.dimOpacity, `${where}: 抑えた道は薄い`).toBeLessThan(1);
  expect(facts.feet.filter((text) => text === '？' || text === ''), `${where}: たどる前に行き先が明かされている（「？」のままではない）`).toEqual([]);
  expect(facts.feet.length, `${where}: 行き先の札がある`).toBeGreaterThan(0);
  expect(facts.footButtons, `${where}: たどる間の行き先は押せる札ではない`).toBe(0);
  const [ivoryDim] = await resolveColors(page, ['--ivory-dim']);
  expect(facts.disabled.length, `${where}: 無効の操作（持ち帰り・やり直すなど）を測った`).toBeGreaterThan(0);
  for (const item of facts.disabled) {
    expect(item.filter, `${where}: 無効の「${item.name}」が filter で暗くされている`).toBe('none');
    expect(item.color, `${where}: 無効の「${item.name}」の字が象牙の控えめでない`).toBe(ivoryDim);
  }
}

/** 押せる当たり（見た目の箱と、絶対配置の ::before の広がりを囲む矩形）の大きさ。見た目を保ち、当たりだけを広げる操作の実測 */
async function claimSize(locator: ReturnType<Page['locator']>): Promise<{ width: number; height: number }> {
  return locator.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    let top = r.top;
    let bottom = r.bottom;
    let left = r.left;
    let right = r.right;
    for (const which of ['::before', '::after'] as const) {
      const p = getComputedStyle(el, which);
      if (p.content === 'none' || p.position !== 'absolute') continue;
      const t = r.top + Number.parseFloat(cs.borderTopWidth) + Number.parseFloat(p.top);
      const l = r.left + Number.parseFloat(cs.borderLeftWidth) + Number.parseFloat(p.left);
      top = Math.min(top, t);
      left = Math.min(left, l);
      bottom = Math.max(bottom, t + Number.parseFloat(p.height));
      right = Math.max(right, l + Number.parseFloat(p.width));
    }
    return { width: right - left, height: bottom - top };
  });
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
        // 画面の時計（performance.now・タイマー）を差し替える。入室までは普通に流れ、たどる演出の間だけ止めて、全部の幅で測る
        // （2 列の演出は 2.4 秒しかなく、幅を替えて測る間に終わって、測らずに緑になっていた）
        await page.clock.install();
        const url = await openAmidaTool(page, 'さとう');
        const peer = await openPeer('すずき');
        await joinAmidaTool(peer.page, url, 'すずき');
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
        // 時計を止める。止まっている間の `click()` は、箱が安定するのをページの rAF で待って固まるので、イベントを直に送る
        await page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 100));
        await fillButton(page).dispatchEvent('click');
        await expect(page.locator('.amida-frame[data-step="tracing"]')).toBeVisible();
        await sweep(page, 'tracing', label, phases);
        await page.setViewportSize({ width: 1280, height: 800 });
        await expectTracingTone(page, `${label}・たどる`);
        await page.clock.resume();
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

  test('Given 7 列の横倒しで行き先の札を畳む幅（320・390） / When 結果で押せる大きさを測る / Then 畳んだ行き先の札も含め、操作は 44px 以上・重ならない', async ({ page, openPeer }) => {
    test.setTimeout(180_000);
    const url = await openAmidaTool(page, 'fold-a');
    const peer = await openPeer('fold-b');
    await joinAmidaTool(peer.page, url, 'fold-b');
    await fillDestinations(page, [{ name: '朝会の進行', count: 7 }]);
    await startButton(page).click();
    await expect(page.getByRole('button', { name: /^1 列目・/ })).toBeVisible();
    await fillButton(page).click();
    await showList(page, 30_000);
    await page.getByRole('tab', { name: 'あみだ', exact: true }).click();
    // 画面を縦に長くして、盤の全部の札が見える状態で測る（盤は舞台の中で縦に送るので、送られて隠れた札が他の操作に重なって見えるのを避ける）
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 1800 });
      await page.waitForTimeout(150);
      // 畳んだ（印だけの）行き先の札がある幅で測っていること
      // （幅 390 は、名前の札を広げた分、字 100% では畳まない。畳む 390 は文字 200% の枠の検査が測る）
      if (width === 320) expect(await page.locator('.bd').getAttribute('data-fold'), `${width}px: 行き先の札が畳まれていない（この検査の前提）`).toBe('true');
      const feet = await page.locator('.bd-foot').evaluateAll((els) => els.map((el) => `${Math.round(el.getBoundingClientRect().width * 100) / 100}x${Math.round(el.getBoundingClientRect().height * 100) / 100}`));
      for (const size of feet) {
        const [w, h] = size.split('x').map(Number);
        expect(Math.min(w!, h!), `${width}px: 畳んだ行き先の札 ${size}`).toBeGreaterThanOrEqual(44 - 0.05);
      }
      await expectTouchTargets(page, `あみだ（結果・畳む）（${width}）`, 6);
    }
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

test('Given 結果（自分の列が複数） / When 所有と注目を測る / Then 所有は「自分」の札・強い縁と二重枠は選んだ札だけ。上の「やり直す」「選択画面へ戻る」は見た目を保ち、押せる当たりが 44px 以上', async ({ page, openPeer }) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const url = await openAmidaTool(page, 'own-a');
  const peer = await openPeer('own-b');
  await joinAmidaTool(peer.page, url, 'own-b');
  await fillDestinations(page, [{ name: '朝会の進行', count: 10 }]);
  await startButton(page).click();
  await expect(page.getByRole('button', { name: /^1 列目・/ })).toBeVisible();
  await fillButton(page).click();
  await showList(page, 20_000);
  await page.getByRole('tab', { name: 'あみだ', exact: true }).click();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(150);
  const heads = await page.locator('.bd-head.is-own').evaluateAll((els) =>
    els.map((el) => ({
      picked: el.classList.contains('is-picked'),
      border: getComputedStyle(el).borderTopWidth,
      tag: el.querySelector('.bd-head-tag')?.textContent ?? null,
      tagShown: el.querySelector('.bd-head-tag') !== null && getComputedStyle(el.querySelector('.bd-head-tag')!).display !== 'none',
    })),
  );
  expect(heads.length, '自分の列が複数ある（所有と注目が分かれる状況）').toBeGreaterThan(1);
  expect(heads.filter((head) => head.picked), '注目は 1 つ').toHaveLength(1);
  for (const head of heads) {
    expect(head.tag, '所有は小さな字の札（自分）で示す').toBe('自分');
    expect(head.tagShown, '「自分」の札が見えている（1280・10 列）').toBe(true);
    expect(head.border, head.picked ? '選んだ札は 3px の縁と二重枠' : '選んでいない自分の札は強い縁を持たない（所有と注目が競合しない）').toBe(head.picked ? '3px' : '1px');
  }
  for (const [width, height] of [[390, 844], [1280, 800]] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(150);
    for (const [label, locator] of [
      ['やり直す', page.getByRole('button', { name: 'やり直す' })],
      ['選択画面へ戻る', page.getByRole('link', { name: '選択画面へ戻る' })],
    ] as const) {
      const size = await claimSize(locator);
      expect(size.height, `${width}px: 「${label}」の押せる高さ`).toBeGreaterThanOrEqual(44 - 0.05);
      expect(size.width, `${width}px: 「${label}」の押せる幅`).toBeGreaterThanOrEqual(44 - 0.05);
    }
  }
});
