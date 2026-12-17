/**
 * あみだの枠の高さと、横の溢れ・押せる大きさ・コントラスト・キーボードの流れ（#764）。
 *
 * 選ぶ・たどる・結果（あみだ／誰がどれか）の 4 局面で、枠（`.amida-frame`）と舞台（`.amida-stage`）の高さの差を 0 に保つ
 * （段が変わるたびに画面が跳ねないため）。用意の段は自然に伸びてよいので、差を見ない。
 */
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { expectReadable, expectScreenAcrossWidths, expectTouchTargets, resolveColors, scanContrast } from '../support/a11y';
import { boardCaughtUp, fillButton, fillDestinations, joinAmidaTool, openAmidaTool, showList, startButton, waitForBoardCaughtUp } from '../support/amida';
import { pauseClockNow } from '../support/clock';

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

/**
 * 幅・字の大きさを替えた後や押した後の測りを、盤の測り直しが済んでから流す。固定の待ち（`waitForTimeout`）でなく、
 * 100ms おきの 2 回の測りが同じになるまで待つ（並列で重い機械でも、遅れた測り直しの途中を測らない）。落ちるのは 8 秒たっても止まらないときだけ。
 */
async function settledSizes(page: Page): Promise<Sizes> {
  let previous = JSON.stringify(await sizes(page));
  let current = previous;
  let steady = 0;
  // 幅を替えた直後の最初の 2 回の測りは、どちらも測り直しの前（古い配置）で同じになりうる。3 回続けて（約 300ms）同じになるまで待つ
  await expect
    .poll(
      async () => {
        current = JSON.stringify(await sizes(page));
        // 同じ測りが続くだけでは、追いつく前の古い配置も「落ち着いて」見える。画面と盤が追いついてから数える（`boardCaughtUp`）
        const caughtUp = await boardCaughtUp(page);
        steady = caughtUp && current === previous ? steady + 1 : 0;
        previous = current;
        return steady;
      },
      { message: '盤の大きさが落ち着かない', timeout: 8000, intervals: [100] },
    )
    .toBeGreaterThanOrEqual(3);
  return JSON.parse(current) as Sizes;
}

type Phase = 'picking' | 'tracing' | 'result' | 'list';

/** 同じ局面を 4 つの幅で測る。横の溢れ・知らせの欠け・帯と盤の重なり・札の字の欠け・札の大きさを、その場で確かめる。 */
async function sweep(page: Page, phase: Phase, label: string, into: Map<string, Sizes[]>): Promise<void> {
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: HEIGHT[width]! });
    // たどる局面は、時計を止めて測る（演出が終わって結果になり、測らずに緑になる穴を作らない）。全部の幅で、まだたどっていること
    if (phase === 'tracing') expect(await page.locator('.amida-frame').getAttribute('data-step'), `${label}・たどる・${width}px: 演出が終わって測れない`).toBe('tracing');
    await settledSizes(page);
    const where = `${label}・${phase}・${width}px`;
    let now!: Sizes;
    // 落ち着いた後に、字の読み込みなどで盤が遅れて測り直されることがある。測りと確かめを 1 組にして、落ち着くまでやり直す（残り続ける崩れだけを落とす）
    await expect(async () => {
      now = await sizes(page);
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
    }).toPass({ timeout: 8000 });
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
 * たどる局面: 行き先は伏せた札（「？」。押せる札でもない）のまま、追う 1 本は太く明るく・ほかは細く抑えられる（太さでも差がつく）。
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
  expect(facts.feet.filter((text) => text !== '？'), `${where}: たどる間は行き先を伏せた札（「？」）のまま（試作どおり。明かすのは結果の段）`).toEqual([]);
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
          expect((await settledSizes(page)).overflow, `${label}・用意・${width}px: 横に溢れる`).toBeLessThanOrEqual(0);
        }
        await page.setViewportSize({ width: 1280, height: 800 });
        await startButton(page).click();
        await expect(page.getByRole('button', { name: /^1 列目・/ })).toBeVisible();
        const phases = new Map<string, Sizes[]>();
        await sweep(page, 'picking', label, phases);
        await page.setViewportSize({ width: 1280, height: 800 });
        // 時計を止める。止まっている間の `click()` は、箱が安定するのをページの rAF で待って固まるので、イベントを直に送る
        await pauseClockNow(page);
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
              await expect.poll(() => endMarkVisible(page), { message: `${label}・${width}px・${line} 列目を選ぶ: ◆ が見えない`, timeout: 5000 }).toBe(true);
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
    expect((await settledSizes(page)).frame, '320×640: 枠が画面を超える').toBeLessThanOrEqual(640);
    await page.setViewportSize({ width: 390, height: 844 });
    const now = await settledSizes(page);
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
      await settledSizes(page);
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
  await settledSizes(page);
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
    await settledSizes(page);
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

// ── 4 回目の直し（#764）──────────────────────────────────────────────

interface OwnFacts {
  readonly own: number;
  readonly tight: boolean;
  readonly tagMissing: number;
  readonly tagTall: number;
  readonly tagOutside: number;
  readonly tagOverName: number;
  readonly ownStart: number;
  readonly otherStart: number;
  readonly ownColorDiffers: boolean;
}

/** 自分の札の所有の印（「自分」の札と、狭い幅の左の太い縁）を測る。強制カラーの有無は呼び出し側が切り替える */
async function ownFacts(page: Page): Promise<OwnFacts> {
  return page.evaluate(() => {
    const heads = [...document.querySelectorAll<HTMLElement>('.bd-head')];
    const own = heads.filter((el) => el.classList.contains('is-own'));
    const others = heads.filter((el) => !el.classList.contains('is-own') && !el.classList.contains('is-free'));
    const start = (el: HTMLElement): number => Number.parseFloat(getComputedStyle(el).borderInlineStartWidth);
    const tags = own.map((el) => el.querySelector<HTMLElement>('.bd-head-tag'));
    const gone = (tag: HTMLElement | null): boolean => tag === null || getComputedStyle(tag).display === 'none' || tag.getBoundingClientRect().width === 0;
    return {
      own: own.length,
      tight: document.querySelector('.bd')?.getAttribute('data-tight') === 'true',
      tagMissing: tags.filter(gone).length,
      // 「自分」の札が 1 行（2 行以上に折れない）
      tagTall: tags.filter((tag) => tag !== null && tag.getBoundingClientRect().height > Number.parseFloat(getComputedStyle(tag).fontSize) * 1.8).length,
      // 札の内側に収まる（はみ出して切れない）
      tagOutside: own.filter((el, i) => {
        const tag = tags[i];
        if (tag === null || tag === undefined) return false;
        const a = el.getBoundingClientRect();
        const b = tag.getBoundingClientRect();
        return b.left < a.left - 1 || b.right > a.right + 1 || b.top < a.top - 1 || b.bottom > a.bottom + 1;
      }).length,
      // 「自分」の札が、名前の字に重ならない（字の箱と札が横に 2px・縦に 1px を超えて重ならない。選んだ札の縁の 3px 分は含めて測る）
      tagOverName: own.filter((el, i) => {
        const tag = tags[i];
        const name = el.querySelector<HTMLElement>('.bd-head-name');
        if (tag === null || tag === undefined || name === null) return false;
        const textNode = [...name.childNodes].find((node) => node.nodeType === Node.TEXT_NODE);
        if (textNode === undefined) return false;
        const range = document.createRange();
        range.selectNodeContents(textNode);
        // 名前の箱からはみ出して切れた字（省略）は見えないので、見える範囲（名前の箱）に絞って測る
        const full = range.getBoundingClientRect();
        const box = name.getBoundingClientRect();
        const text = { left: Math.max(full.left, box.left), right: Math.min(full.right, box.right), top: Math.max(full.top, box.top), bottom: Math.min(full.bottom, box.bottom) };
        const t = tag.getBoundingClientRect();
        const overlapX = Math.min(t.right, text.right) - Math.max(t.left, text.left);
        const overlapY = Math.min(t.bottom, text.bottom) - Math.max(t.top, text.top);
        return overlapX > 2 && overlapY > 1;
      }).length,
      ownStart: Math.min(...own.map(start)),
      otherStart: Math.max(...others.map(start)),
      ownColorDiffers: own.every((el) => getComputedStyle(el).borderInlineStartColor !== getComputedStyle(others[0]!).borderInlineStartColor),
    };
  });
}

function expectOwnMarks(facts: OwnFacts, where: string): void {
  expect(facts.own, `${where}: 自分の列がある`).toBeGreaterThan(0);
  expect(facts.tagMissing, `${where}: 「自分」の札が消えている`).toBe(0);
  expect(facts.tagTall, `${where}: 「自分」の札が折れている`).toBe(0);
  expect(facts.tagOutside, `${where}: 「自分」の札が札からはみ出す`).toBe(0);
  expect(facts.tagOverName, `${where}: 「自分」の札が名前の字に重なる`).toBe(0);
  if (facts.tight) {
    // 狭い幅: 所有は縁（形）でも示す。影でなく縁なので、強制カラーでも残る
    expect(facts.ownStart, `${where}: 自分の札の左の縁が他の札より太くない`).toBeGreaterThan(facts.otherStart);
    expect(facts.ownStart, `${where}: 自分の札の左の縁が細い`).toBeGreaterThanOrEqual(5);
  }
}

test.describe('自分の札は、狭い幅・文字 200%・強制カラーでも見分けられる（結果・たどる）', () => {
  for (const forced of [false, true] as const) {
    test(`Given 結果（強制カラー ${forced ? '有' : '無'}） / When 320・390 × 文字 100%・200% で自分の札を測る / Then 「自分」の札が 1 行で見え、狭い幅では左の太い縁が他の札と違う`, async ({ page, openPeer }) => {
      test.setTimeout(180_000);
      await page.emulateMedia({ reducedMotion: 'reduce', forcedColors: forced ? 'active' : 'none' });
      const url = await openAmidaTool(page, 'own4-a');
      const peer = await openPeer('own4-b');
      await joinAmidaTool(peer.page, url, 'own4-b');
      await fillDestinations(page, [{ name: '朝会の進行', count: 10 }]);
      await startButton(page).click();
      await expect(page.getByRole('button', { name: /^1 列目・/ })).toBeVisible();
      await fillButton(page).click();
      await showList(page, 20_000);
      await page.getByRole('tab', { name: 'あみだ', exact: true }).click();
      // 768・1024（盤が横倒しのまま tight でない幅）と 1920（選んだ自分の札が触れる寸前だった）を含める
      for (const [width, height] of [[1920, 1080], [1280, 800], [1024, 768], [768, 1024], [390, 844], [320, 640]] as const) {
        for (const zoom of [100, 200] as const) {
          await page.setViewportSize({ width, height });
          await page.evaluate((z) => document.documentElement.style.setProperty('font-size', `${z}%`), zoom);
          // 字の大きさを替えた後は盤の測り直しが済むまで待つ（残り続ける崩れだけを落とす。固定の待ちに頼らない）
          await settledSizes(page);
          await expect(async () => expectOwnMarks(await ownFacts(page), `結果・${width}px・${zoom}%・強制カラー${forced ? '有' : '無'}`)).toPass({ timeout: 8000 });
        }
      }
    });

    test(`Given たどる局面（強制カラー ${forced ? '有' : '無'}） / When 320・390 × 文字 100%・200% で自分の札を測る / Then 結果と同じく所有の印が残る`, async ({ page, openPeer }) => {
      test.setTimeout(180_000);
      await page.emulateMedia({ forcedColors: forced ? 'active' : 'none' });
      await page.clock.install();
      const url = await openAmidaTool(page, 'own4t-a');
      const peer = await openPeer('own4t-b');
      await joinAmidaTool(peer.page, url, 'own4t-b');
      await fillDestinations(page, [{ name: '朝会の進行', count: 10 }]);
      await startButton(page).click();
      await expect(page.getByRole('button', { name: /^1 列目・/ })).toBeVisible();
      await pauseClockNow(page);
      await fillButton(page).dispatchEvent('click');
      await expect(page.locator('.amida-frame[data-step="tracing"]')).toBeVisible();
      for (const [width, height] of [[390, 844], [320, 640]] as const) {
        for (const zoom of [100, 200] as const) {
          await page.setViewportSize({ width, height });
          await page.evaluate((z) => document.documentElement.style.setProperty('font-size', `${z}%`), zoom);
          await settledSizes(page);
          expect(await page.locator('.amida-frame').getAttribute('data-step'), `たどる・${width}px・${zoom}%: 演出が終わって測れない`).toBe('tracing');
          await expect(async () => expectOwnMarks(await ownFacts(page), `たどる・${width}px・${zoom}%・強制カラー${forced ? '有' : '無'}`)).toPass({ timeout: 5000 });
        }
      }
    });
  }
});

test('Given 結果（10 列） / When 行き先の札の字・◆・スマホの縦の間・一覧の説明を測る / Then 語の途中で折れず、◆ は字に重ならず、盤の下から操作の下まで 190px 以内、説明の文は本文の太さ', async ({ page, openPeer }) => {
  test.setTimeout(180_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const url = await openAmidaTool(page, 'foot4-a');
  const peer = await openPeer('foot4-b');
  await joinAmidaTool(peer.page, url, 'foot4-b');
  await fillDestinations(page, [{ name: '朝会の進行', count: 10 }]);
  await startButton(page).click();
  await expect(page.getByRole('button', { name: /^1 列目・/ })).toBeVisible();
  await fillButton(page).click();
  await showList(page, 20_000);
  await page.getByRole('tab', { name: 'あみだ', exact: true }).click();
  for (const [width, height] of [[1280, 800], [390, 844]] as const) {
    await page.setViewportSize({ width, height });
    await settledSizes(page);
    const foot = await page.evaluate(() => {
      const names = [...document.querySelectorAll<HTMLElement>('.bd-foot-name')].filter((el) => el.closest('.bd')?.getAttribute('data-fold') !== 'true');
      // 「朝会の進行」の 5 字が同じ行にある（語の途中で折れない）
      const broken = names.filter((el) => {
        const node = [...el.childNodes].find((n) => n.nodeType === Node.TEXT_NODE);
        if (node === undefined) return false;
        const tops = [0, 1, 2, 3, 4].map((i) => {
          const range = document.createRange();
          range.setStart(node, i);
          range.setEnd(node, i + 1);
          return range.getBoundingClientRect().top;
        });
        return Math.max(...tops) - Math.min(...tops) > 2;
      }).length;
      // 選んだ札の ◆ が、字に重ならない
      const picked = document.querySelector<HTMLElement>('.bd-foot.is-picked');
      const mark = picked?.querySelector<HTMLElement>('.bd-foot-mark')?.getBoundingClientRect();
      const text = picked?.querySelector<HTMLElement>('.bd-foot-name');
      const node = text === null || text === undefined ? undefined : [...text.childNodes].find((n) => n.nodeType === Node.TEXT_NODE);
      let overlap = 0;
      if (mark !== undefined && node !== undefined) {
        const range = document.createRange();
        range.selectNodeContents(node);
        const t = range.getBoundingClientRect();
        overlap = Math.min(mark.right, t.right) - Math.max(mark.left, t.left) > 2 ? Math.min(mark.bottom, t.bottom) - Math.max(mark.top, t.top) : 0;
      }
      return { names: names.length, broken, overlap, picked: picked !== null };
    });
    expect(foot.names, `${width}px: 行き先の札の字を測った`).toBeGreaterThan(0);
    expect(foot.broken, `${width}px: 行き先の字が語の途中で折れる`).toBe(0);
    expect(foot.picked, `${width}px: 選んだ行き先の札がある`).toBe(true);
    expect(foot.overlap, `${width}px: ◆ が行き先の字に重なる`).toBeLessThanOrEqual(4);
  }
  // スマホ（390×844）: 盤の下から操作の下までが近く、操作の下の余白も大きく空かない
  await page.setViewportSize({ width: 390, height: 844 });
  await settledSizes(page);
  const gaps = await page.evaluate(() => {
    const main = document.querySelector('.amida-stage-main')!.getBoundingClientRect();
    const actions = [...document.querySelectorAll('.amida-actions')].find((el) => !el.classList.contains('amida-ghost'))!.getBoundingClientRect();
    const page = document.querySelector('main')!.getBoundingClientRect();
    // 持ち帰りの帯（#766）は枠の下にある。帯は中身（添え書きつきで約 190px）で、空きではないので、「操作の下の余白」は最後の中身（帯があれば帯）の下から測る。
    // 32px の約束は変えない
    const band = document.querySelector('.amida-takeaway');
    const contentEnd = Math.max(actions.bottom, band === null ? 0 : band.getBoundingClientRect().bottom);
    return { boardToActions: actions.bottom - main.bottom, actionsToPageEnd: page.bottom - contentEnd, bandBelowFrame: band === null || band.getBoundingClientRect().top >= actions.bottom };
  });
  expect(gaps.boardToActions, '390×844: 盤の下から操作の下まで').toBeLessThanOrEqual(190);
  expect(gaps.bandBelowFrame, '390×844: 持ち帰りの帯は枠の下（操作の下）にある').toBe(true);
  expect(gaps.actionsToPageEnd, '390×844: 操作の下の余白').toBeLessThanOrEqual(32);
  // 一覧の説明の文は本文の太さ・大きさ。結果の宣言（あみだ）は太く大きい
  const weightOf = async (): Promise<{ weight: number; size: number }> =>
    page.evaluate(() => {
      const style = getComputedStyle(document.querySelector('.amida-readout')!);
      return { weight: Number.parseFloat(style.fontWeight), size: Number.parseFloat(style.fontSize) };
    });
  const declaration = await weightOf();
  await page.getByRole('tab', { name: '誰がどれか', exact: true }).click();
  await expect.poll(async () => (await weightOf()).weight, { message: '一覧の説明の文が太い', timeout: 3000 }).toBeLessThanOrEqual(500);
  const hint = await weightOf();
  expect(declaration.weight, '結果の宣言は太い').toBeGreaterThanOrEqual(600);
  expect(hint.size, '一覧の説明の文が結果の宣言と同じ大きさ').toBeLessThan(declaration.size);
});

test('Given 選ぶ段で自分が 4 列目を押した / When のこりをランダムに決めて結果になる / Then 最初に選ぶのは自分で押した 4 列目', async ({ page, openPeer }) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const url = await openAmidaTool(page, 'press4-a');
  const peer = await openPeer('press4-b');
  await joinAmidaTool(peer.page, url, 'press4-b');
  await fillDestinations(page, [{ name: '朝会の進行', count: 6 }]);
  await startButton(page).click();
  await expect(page.getByRole('button', { name: /^4 列目・/ })).toBeVisible();
  await page.getByRole('button', { name: /^4 列目・/ }).click();
  await expect(page.getByRole('button', { name: /^4 列目・press4-a/ })).toHaveAttribute('aria-pressed', 'true');
  await fillButton(page).click();
  await showList(page, 20_000);
  await page.getByRole('tab', { name: 'あみだ', exact: true }).click();
  const heads = page.locator('.bd-head');
  await expect(heads.nth(3)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.bd-head[aria-pressed="true"]')).toHaveCount(1);
});

// ── 5 回目の直し（#764）──────────────────────────────────────────────

/** 結果の盤を、同じ長さの名前の 2 人（自分と相手）で開く。自分は 2 列目を押して持つ */
async function openResultWithTwoNames(page: Page, openPeer: (name: string) => Promise<{ page: Page }>): Promise<void> {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const url = await openAmidaTool(page, 'さとうはなこ');
  const peer = await openPeer('すずきたろう');
  await joinAmidaTool(peer.page, url, 'すずきたろう');
  await fillDestinations(page, [{ name: '朝会の進行', count: 10 }]);
  await startButton(page).click();
  await expect(page.getByRole('button', { name: /^1 列目・/ })).toBeVisible();
  await fillButton(page).click();
  await showList(page, 20_000);
  await page.getByRole('tab', { name: 'あみだ', exact: true }).click();
}

test('Given 結果（名前が同じ長さの 2 人） / When 320・360・390・414 × 文字 100%・200% で名前の見える幅を測る / Then 自分の札と他人の札で名前の幅が同じ（左の縁が太っても削られない）', async ({ page, openPeer }) => {
  test.setTimeout(180_000);
  await openResultWithTwoNames(page, openPeer);
  for (const [width, height] of [[320, 640], [360, 780], [390, 844], [414, 896]] as const) {
    for (const zoom of [100, 200] as const) {
      await page.setViewportSize({ width, height });
      await page.evaluate((z) => document.documentElement.style.setProperty('font-size', `${z}%`), zoom);
      await settledSizes(page);
      await expect(async () => {
        const widths = await page.evaluate(() => {
          const named = [...document.querySelectorAll<HTMLElement>('.bd-head')]
            .filter((el) => !el.classList.contains('is-free') && !el.classList.contains('is-picked'))
            .map((el) => ({ own: el.classList.contains('is-own'), name: el.querySelector<HTMLElement>('.bd-head-name')! }))
            .filter((item) => (item.name.textContent ?? '').length === 6);
          const view = (own: boolean): number[] => named.filter((item) => item.own === own).map((item) => item.name.clientWidth);
          return { own: view(true), other: view(false) };
        });
        const where = `${width}px・${zoom}%`;
        expect(widths.own.length, `${where}: 自分の札を測った`).toBeGreaterThan(0);
        expect(widths.other.length, `${where}: 他人の札を測った`).toBeGreaterThan(0);
        for (const own of widths.own) {
          expect(Math.abs(own - widths.other[0]!), `${where}: 自分の札の名前の見える幅（${own}px）が他人の札（${widths.other[0]}px）と違う`).toBeLessThanOrEqual(1);
        }
      }).toPass({ timeout: 5000 });
    }
  }
});

test('Given 結果（1280・10 列） / When 自分の札と他人の札の名前の位置を測る / Then 名前の上端の差は 2px 以内で、名前の字の箱は札の内側に収まり、「自分」の札は流れの外（重ね置き）', async ({ page, openPeer }) => {
  test.setTimeout(120_000);
  await openResultWithTwoNames(page, openPeer);
  for (const [width, height] of [[1280, 800], [1920, 1080]] as const) {
    await page.setViewportSize({ width, height });
    await settledSizes(page);
    await expect(async () => {
      const facts = await page.evaluate(() => {
        const named = [...document.querySelectorAll<HTMLElement>('.bd-head')]
          .filter((el) => !el.classList.contains('is-free') && !el.classList.contains('is-picked'))
          .map((el) => {
            const name = el.querySelector<HTMLElement>('.bd-head-name')!;
            const node = [...name.childNodes].find((n) => n.nodeType === Node.TEXT_NODE)!;
            const range = document.createRange();
            range.selectNodeContents(node);
            const text = range.getBoundingClientRect();
            const card = el.getBoundingClientRect();
            const tag = el.querySelector<HTMLElement>('.bd-head-tag');
            return {
              own: el.classList.contains('is-own'),
              top: text.top - card.top,
              inside: text.top >= card.top && text.bottom <= card.bottom && text.left >= card.left && text.right <= card.right,
              tagPosition: tag === null ? null : getComputedStyle(tag).position,
            };
          });
        return named;
      });
      const own = facts.filter((f) => f.own);
      const other = facts.filter((f) => !f.own);
      expect(own.length, `${width}px: 自分の札を測った`).toBeGreaterThan(0);
      expect(other.length, `${width}px: 他人の札を測った`).toBeGreaterThan(0);
      for (const f of own) {
        expect(Math.abs(f.top - other[0]!.top), `${width}px: 自分の札の名前が他人の札より下（上）にずれる`).toBeLessThanOrEqual(2);
        expect(f.tagPosition, `${width}px: 「自分」の札は札の角に重ねて置く`).toBe('absolute');
      }
      for (const f of facts) expect(f.inside, `${width}px: 名前の字の箱が札の内側に収まる`).toBe(true);
    }).toPass({ timeout: 5000 });
  }
});

test('Given 選ぶ段の 8 列 / When 横向きのスマホ（844×390・740×360）と文字 125% で測る / Then 縦線は上から下へ描かれ（長さ 48px 以上。実装の `RAIL_V_MIN`）、名前・行き先の札は縦線に重ならない', async ({ page, openPeer }) => {
  test.setTimeout(180_000);
  const url = await openAmidaTool(page, 'low-a');
  const peer = await openPeer('low-b');
  await joinAmidaTool(peer.page, url, 'low-b');
  await fillDestinations(page, [{ name: '朝会の進行', count: 8 }]);
  await startButton(page).click();
  await expect(page.getByRole('button', { name: /^1 列目・/ })).toBeVisible();
  const cases = [
    { width: 844, height: 390, zoom: 100 },
    { width: 740, height: 360, zoom: 100 },
    { width: 844, height: 390, zoom: 125 },
    { width: 740, height: 360, zoom: 125 },
    // ノートの大きさ。64rem 以上は文書を縦に送らせない（#784）ので、舞台は低く、列が少なくても盤の向きが変わる。
    // 縦の枝（`facts.vertical`）は 100% の 2 つで、横倒しの枝は文字 125%（舞台が 196px まで低くなり、2 列でも縦線の下限 48px を割る）で、それぞれ毎回通す
    { width: 1024, height: 768, zoom: 100, vertical: true },
    { width: 1024, height: 768, zoom: 125, vertical: false },
    { width: 1280, height: 800, zoom: 100, vertical: true },
  ] as const;
  for (const { width, height, zoom, ...rest } of cases) {
    const mustBeVertical = 'vertical' in rest && rest.vertical;
    const mustBeHorizontal = 'vertical' in rest && !rest.vertical;
    await page.setViewportSize({ width, height });
    await page.evaluate((z) => document.documentElement.style.setProperty('font-size', `${z}%`), zoom);
    await expect(async () => {
      const facts = await page.evaluate(() => {
        const rails = [...document.querySelectorAll<SVGLineElement>('.bd-rail')].map((el) => {
          const r = el.getBoundingClientRect();
          return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, y1: el.y1.baseVal.value, y2: el.y2.baseVal.value, x1: el.x1.baseVal.value, x2: el.x2.baseVal.value };
        });
        const cards = [...document.querySelectorAll<HTMLElement>('.bd-head, .bd-foot')].map((el) => {
          const r = el.getBoundingClientRect();
          return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
        });
        const vertical = document.querySelector('.bd')?.classList.contains('bd--v') ?? false;
        return { rails, cards, vertical };
      });
      expect(facts.rails.length).toBeGreaterThan(0);
      if (mustBeVertical) expect(facts.vertical, `${width}×${height} ${zoom}%: 縦の盤になる大きさ`).toBe(true);
      if (mustBeHorizontal) expect(facts.vertical, `${width}×${height} ${zoom}%: 横倒しの盤になる大きさ（舞台が低い）`).toBe(false);
      for (const rail of facts.rails) {
        // 上から下（横倒しは左から右）へ描かれ、長さが 48px 以上（実装の `RAIL_V_MIN`）
        if (facts.vertical) expect(rail.y2 - rail.y1, `${width}×${height} ${zoom}%: 縦線が逆さ・短い`).toBeGreaterThanOrEqual(48);
        else expect(rail.x2 - rail.x1, `${width}×${height} ${zoom}%: 線が逆さ・短い`).toBeGreaterThanOrEqual(48);
        for (const card of facts.cards) {
          const overlaps = rail.left < card.right - 0.5 && rail.right > card.left + 0.5 && rail.top < card.bottom - 0.5 && rail.bottom > card.top + 0.5;
          expect(overlaps, `${width}×${height} ${zoom}%: 札が縦線に重なる`).toBe(false);
        }
      }
    }).toPass({ timeout: 5000 });
  }
});

// 向きは 1 回のくじの中で段によらず同じ（#764 10 回目）。
// 64rem 以上は文書を縦に送らせない（#784・設計 §9.2）ため舞台が低く、列が取れていても盤が横倒しになる。**縦の盤で描ける最大の列数**を、画面ごとに数で固定する
// （実測。舞台の高さ 1366×768 = 294px・1280×800 = 315px・1024×768 = 284px・1920×1080 = 606px。縦になる最大の列数の 1 つ上で横倒しになる）
const MAX_VERTICAL_COLUMNS = { '1366x768': 12, '1280x800': 11, '1024x768': 9, '1920x1080': 29 } as const;
for (const count of [9, 10, 11, 12, 13, 29, 30] as const) {
  test(`Given ${count} 列のくじ / When ノートの大きさ（1366×768・1280×800・1024×768・1920×1080）で選ぶ段と結果の段を測る / Then 向きが同じで、縦の盤は画面ごとの最大の列数（12・11・9・29）まで`, async ({ page, openPeer }) => {
    test.setTimeout(240_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const url = await openAmidaTool(page, 'さとうはなこ');
    const peer = await openPeer('すずきたろう');
    await joinAmidaTool(peer.page, url, 'すずきたろう');
    await fillDestinations(page, [{ name: '朝会の進行', count }]);
    await startButton(page).click();
    await expect(page.getByRole('button', { name: /^1 列目・/ })).toBeVisible();
    const views = [
      { width: 1366, height: 768 },
      { width: 1280, height: 800 },
      { width: 1024, height: 768 },
      { width: 1920, height: 1080 },
    ] as const;
    const orient = async (): Promise<{ vertical: boolean; host: number }> =>
      page.evaluate(() => ({
        vertical: document.querySelector('.bd')?.classList.contains('bd--v') ?? false,
        host: document.querySelector<HTMLElement>('.amida-board-host')?.clientWidth ?? 0,
      }));
    // 画面の大きさを変えたあと、舞台の測り直し（ResizeObserver）が済んで盤の幅が落ち着くまで待ってから測る
    const settled = async (view: { width: number; height: number }): Promise<{ vertical: boolean; host: number }> => {
      await page.setViewportSize(view);
      await waitForBoardCaughtUp(page);
      let last = -1;
      await expect(async () => {
        const now = await orient();
        const stable = now.host === last && now.host > 0;
        last = now.host;
        await page.waitForTimeout(250);
        expect(stable).toBe(true);
      }).toPass({ timeout: 8000 });
      return orient();
    };
    const picking = new Map<string, { vertical: boolean; host: number }>();
    for (const view of views) picking.set(`${view.width}x${view.height}`, await settled(view));
    await page.setViewportSize({ width: 1280, height: 800 });
    await fillButton(page).click();
    await showList(page, 30_000);
    await page.getByRole('tab', { name: 'あみだ', exact: true }).click();
    for (const view of views) {
      const key = `${view.width}x${view.height}`;
      const now = await settled(view);
      const before = picking.get(key)!;
      expect(now.vertical, `${key} ${count} 列: 選ぶ段と結果の段で盤の向きが違う`).toBe(before.vertical);
      // 縦の盤は画面ごとの最大の列数まで。1 つ上の列数から横倒し（舞台が低いので、縦線が下限を割る）。両側を数で固定する
      const max = MAX_VERTICAL_COLUMNS[key as keyof typeof MAX_VERTICAL_COLUMNS];
      expect(now.vertical, `${key} ${count} 列（舞台の幅 ${now.host}px）: 縦の盤は ${max} 列まで`).toBe(count <= max);
    }
  });
}

test('Given 選ぶ段（操作はランダムのボタン 1 つ） / When 幅 320・390 で測る / Then ランダムのボタンは帯の全幅（±1px）', async ({ page }) => {
  test.setTimeout(120_000);
  await openAmidaTool(page, 'wide-random');
  await fillDestinations(page, [{ name: '朝会の進行', count: 2 }]);
  await startButton(page).click();
  await expect(fillButton(page)).toBeVisible();
  for (const width of [320, 390] as const) {
    await page.setViewportSize({ width, height: HEIGHT[width]! });
    const m = await page.evaluate(() => {
      const strip = [...document.querySelectorAll('.amida-actions')].find((el) => !el.classList.contains('amida-ghost'))!;
      const button = [...strip.querySelectorAll('button')].find((el) => el.textContent?.trim() === 'のこりをランダムに決める')!;
      const style = getComputedStyle(strip);
      const inner = strip.getBoundingClientRect().width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      return { button: button.getBoundingClientRect().width, inner };
    });
    expect(Math.abs(m.button - m.inner), `${String(width)}px: ランダムのボタン ${m.button.toFixed(1)} と帯の全幅 ${m.inner.toFixed(1)}`).toBeLessThanOrEqual(1);
  }
});

// 64rem 以上では、どの段でも文書を縦に送らせない（#784・設計 §9.2・S16）。64rem 未満は送れてよく、送った先に持ち帰りの帯とフッターがある
test('Given 4 列のくじ / When 用意・選ぶ・たどる・結果の各段を、64rem 以上の画面で測る / Then 文書は縦に送れず、枠の高さは段の間で動かない。狭い幅は送った先に持ち帰りの帯とフッターがある', async ({ page, openPeer }) => {
  test.setTimeout(300_000);
  await page.clock.install();
  const url = await openAmidaTool(page, 'さとうはなこ');
  const peer = await openPeer('すずきたろう');
  await joinAmidaTool(peer.page, url, 'すずきたろう');
  await fillDestinations(page, [{ name: '朝会の進行', count: 4 }]);
  // 縦に送れる量（0 なら送れない）。枠の高さ・持ち帰りの帯とフッターの上端も一緒に測る
  const measure = async (): Promise<{ scroll: number; frame: number; frameBottom: number; takeTop: number; footerTop: number; docHeight: number }> =>
    page.evaluate(() => {
      const box = (selector: string): DOMRect | undefined => document.querySelector(selector)?.getBoundingClientRect();
      return {
        scroll: document.documentElement.scrollHeight - window.innerHeight,
        frame: Math.round(box('.amida-frame')?.height ?? -1),
        frameBottom: Math.round(box('.amida-frame')?.bottom ?? -1),
        takeTop: Math.round(box('.amida-takeaway:not(.amida-ghost)')?.top ?? -1),
        footerTop: Math.round(box('footer')?.top ?? -1),
        docHeight: document.documentElement.scrollHeight,
      };
    });
  const wide = [
    { width: 1024, height: 768 },
    { width: 1280, height: 800 },
    { width: 1366, height: 768 },
    { width: 1920, height: 1080 },
    // 低い画面。舞台の最小の高さを 20rem に下げて、フッターまで含めて収める（盤は 156px の窓で、行を送って見る）
    { width: 1024, height: 640 },
  ] as const;
  const frames = new Map<string, number>();
  const check = async (step: string, view: { width: number; height: number }, narrow: boolean): Promise<void> => {
    await page.setViewportSize(view);
    await waitForBoardCaughtUp(page);
    const key = `${step}@${view.width}x${view.height}`;
    await expect(async () => {
      const m = await measure();
      if (narrow) {
        // 送った先に、持ち帰りの帯（結果の段）とフッターがある
        expect(m.footerTop, `${key}: フッターは枠の下`).toBeGreaterThanOrEqual(m.frameBottom);
        if (step === 'result') expect(m.takeTop, `${key}: 持ち帰りの帯は枠の下でフッターの上`).toBeGreaterThanOrEqual(m.frameBottom);
        if (step === 'result') expect(m.takeTop, `${key}: 持ち帰りの帯はフッターの上`).toBeLessThan(m.footerTop);
        expect(m.docHeight, `${key}: 文書はフッターまで続く`).toBeGreaterThan(m.footerTop);
      } else {
        expect(m.scroll, `${key}: 文書は縦に送れない`).toBe(0);
        const before = frames.get(`${view.width}x${view.height}`);
        if (step !== 'setup' && before !== undefined) expect(m.frame, `${key}: 枠の高さが段の間で動く`).toBe(before);
      }
    }).toPass({ timeout: 8000 });
    if (step === 'result' && !narrow && view.height === 640) {
      // 低い画面でも、行き先の札は字が切れず（横にも縦にも溢れない）・押せる大きさ（44px 以上）
      const feet = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('.bd-foot')].map((el) => ({ h: el.getBoundingClientRect().height, over: el.scrollWidth - el.clientWidth + (el.scrollHeight - el.clientHeight) })),
      );
      expect(feet.length, `${key}: 行き先の札を測った`).toBe(4);
      for (const foot of feet) {
        expect(foot.h, `${key}: 行き先の札の高さ`).toBeGreaterThanOrEqual(44);
        expect(foot.over, `${key}: 行き先の札の字が溢れる`).toBeLessThanOrEqual(0);
      }
    }
    if (!narrow && step === 'picking') frames.set(`${view.width}x${view.height}`, (await measure()).frame);
  };
  const stepAll = async (step: string): Promise<void> => {
    for (const view of wide) await check(step, view, false);
    await check(step, { width: 390, height: 844 }, true);
  };
  await stepAll('setup');
  await page.setViewportSize({ width: 1280, height: 800 });
  await startButton(page).click();
  await expect(page.getByRole('button', { name: /^1 列目・/ })).toBeVisible();
  await stepAll('picking');
  await page.setViewportSize({ width: 1280, height: 800 });
  await pauseClockNow(page);
  await fillButton(page).dispatchEvent('click');
  await expect(page.locator('.amida-frame[data-step="tracing"]')).toBeVisible();
  await stepAll('tracing');
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.clock.resume();
  await showList(page, 30_000);
  await page.getByRole('tab', { name: 'あみだ', exact: true }).click();
  await stepAll('result');
});
