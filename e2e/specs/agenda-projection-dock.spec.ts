/**
 * agenda の映す表示の帯（#554・親 #479）。`header-and-dock.spec.ts` から割った（#723）。
 *
 * **タグを付けない（`local` 専用）。** 本番のルーム枠を消費して確かめる種類のものではない。
 *
 * 測る補助は `support/header-dock.ts`。
 */
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { loadSampleAndStart, openAgendaTool } from '../support/agenda';
import { dockFacts, hideStrip, measureVarHeight } from '../support/header-dock';

test.describe('agenda の映す表示の帯', () => {
  // 以前は 1 つの `test` で全ての幅を続けて測っていた。映す表示は 1 つの画面で、測る幅の組ごとに独立しているので、
  // 組ごとの `test` に割った（#597）。各 `test` は自分の部屋で映す表示を開く（#387 で E2E の枠は 1000 に広げ、この spec は `local` 専用）。
  async function openProjection(page: Page): Promise<{ exit: Locator; strip: Locator }> {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openAgendaTool(page, 'header-projection');
    await loadSampleAndStart(page);
    await page.getByRole('button', { name: '映す表示', exact: true }).click();
    const exit = page.getByRole('button', { name: '手元の表示に戻る', exact: true });
    await expect(exit).toBeAttached();
    await exit.focus();
    return { exit, strip: page.locator('.projection-strip') };
  }

  test('Given 映す表示で操作帯を出した / When 帯の地と広い画面の盤を測る / Then 不透明で、帯の字の点を帯が受け、広い画面は縦のスクロールが無く盤は中央にある', async ({ page }) => {
    test.setTimeout(120_000);
    const { exit, strip } = await openProjection(page);
    await expect(strip).toHaveCSS('opacity', '1');
    const f = await dockFacts(strip);
    expect(f.alpha, `映す表示の帯の地が不透明でない（α=${f.alpha}）。字の後ろに大きな字が透ける`).toBe(1);
    expect(f.backgroundImage, '映す表示の帯の地に透明へ溶けるグラデーションがある').toBe('none');
    // 実経路: 帯のボタンの字の点を、最前面で受けているのは帯の中の要素
    const front = await exit.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const hit = document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2)[0];
      return hit?.closest('.projection-strip') !== null && hit !== undefined;
    });
    expect(front, '映す表示の帯のボタンの点を、帯より前の要素が受けている').toBe(true);
    // 広い画面（64rem 以上）は帯が中身に重ならないので余白を取らない: 縦のスクロールが無く、盤は画面の中央にある（main と同じ位置。1920×1080 で 540・1280×720 で 360）
    for (const [width, height] of [[1280, 720], [1920, 1080]] as const) {
      await page.setViewportSize({ width, height });
      const m = await page.evaluate(() => {
        const root = document.querySelector('.projection')!;
        const dial = document.querySelector('.projection-dial')!.getBoundingClientRect();
        return { scrollH: root.scrollHeight, clientH: root.clientHeight, center: dial.top + dial.height / 2, half: innerHeight / 2 };
      });
      expect(m.scrollH, `映す表示（${width}×${height}）: 縦のスクロールが出る（scrollHeight ${m.scrollH} > ${m.clientH}）`).toBeLessThanOrEqual(m.clientH);
      expect(Math.abs(m.center - m.half), `映す表示（${width}×${height}）: 盤の中心（${m.center}）が画面の中央（${m.half}）からずれる`).toBeLessThanOrEqual(2);
    }
  });

  test('Given 映す表示の帯 / When 幅を変えて帯を出し入れする / Then 帯の出し入れで盤が跳ねず、背の低い横向きは縦のスクロールが通常の余白より伸びない', async ({ page }) => {
    test.setTimeout(120_000);
    const { strip } = await openProjection(page);
    // 40rem 未満（390×844・320×568）: 帯の出し入れで盤が跳ねない（余白は帯に実際に隠れる量だけ取るので、隠れないときは 0）。帯を消しているときは縦のスクロールが出ない（#471 の既存の測り）。
    // 最下部まで送ると中身が帯の上に出る（下の「隠れない」の測り）
    for (const [width, height] of [[390, 844], [320, 568]] as const) {
      await page.setViewportSize({ width, height });
      await page.mouse.move(0, 0);
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      // 帯は React の状態（shown・3 秒で消える）と focus-within で決まる。実際に消えるまで待つ
      await expect(strip).not.toHaveClass(/is-shown/, { timeout: 8000 });
      await page.waitForTimeout(100);
      const hidden = await page.evaluate(() => { const r = document.querySelector('.projection')!; return { sh: r.scrollHeight, ch: r.clientHeight, y: document.querySelector('.projection-dial')!.getBoundingClientRect().top }; });
      expect(hidden.sh, `映す表示（${width}×${height}）: 帯を消しているときに縦のスクロールが出る（${hidden.sh} > ${hidden.ch}）`).toBeLessThanOrEqual(hidden.ch);
      // 帯を実際に出す（マウスを動かす）
      await page.mouse.move(width / 2, height / 2);
      await page.mouse.move(width / 2 + 3, height / 2 + 3);
      await expect(strip).toHaveClass(/is-shown/);
      await page.waitForTimeout(100);
      const shownY = await page.locator('.projection-dial').evaluate((el) => el.getBoundingClientRect().top);
      expect(Math.abs(shownY - hidden.y), `映す表示（${width}×${height}）: 帯が出ると盤が ${shownY - hidden.y}px 動く`).toBeLessThanOrEqual(1);
    }
    // 背の低い横向き（568×320・667×375・844×390・1000×700）: 帯を出さない状態で、縦のスクロールが 通常の下の余白（--space-6）のときより伸びない
    // （もともとスクロールが出る画面で、常に取る余白がさらに伸ばさない。比べる相手は main ではなく、通常の下の余白 --space-6 に置き換えたときの高さ）
    for (const [width, height] of [[568, 320], [667, 375], [844, 390], [1000, 700]] as const) {
      await page.setViewportSize({ width, height });
      await hideStrip(page, strip);
      const m = await page.evaluate(() => {
        const r = document.querySelector('.projection')!;
        const body = document.querySelector('.projection-body') as HTMLElement;
        const ours = r.scrollHeight;
        const saved = body.style.paddingBlockEnd;
        body.style.paddingBlockEnd = 'var(--space-6)';
        const main = r.scrollHeight;
        body.style.paddingBlockEnd = saved;
        return { ours, main };
      });
      expect(m.ours, `映す表示（${width}×${height}）: 帯を出さない状態で縦のスクロールが通常の余白（${m.main}）より伸びる（${m.ours}）`).toBeLessThanOrEqual(m.main);
    }
    // 40rem 以上 64rem 未満で高さが 48rem 以上（768×1024）: 帯が出ても盤が跳ねず、帯を出さない状態で縦のスクロールが出ない（余白は帯の有無によらず常に取る）。
    // 40rem 未満（電話の幅）と背の低い横向きは測らない: 余白は帯が出ている間だけ取り（常に取ると #471 の既存の検査が赤になる）、帯を出したときの跳ねは許す。電話の幅は「隠れない」（下）だけを測る
    for (const [width, height] of [[768, 1024]] as const) {
      await page.setViewportSize({ width, height });
      await hideStrip(page, strip);
      const noScroll = await page.evaluate(() => { const r = document.querySelector('.projection')!; return [r.scrollHeight, r.clientHeight] as const; });
      expect(noScroll[0], `映す表示（${width}×${height}）: 帯を出さない状態で縦のスクロールが出る（${noScroll[0]} > ${noScroll[1]}）`).toBeLessThanOrEqual(noScroll[1]);
      const y0 = await page.locator('.projection-dial').evaluate((el) => el.getBoundingClientRect().top);
      // 帯を実際に出す（マウスを動かす）。React の shown が変わるので、余白の hook が動く
      await page.mouse.move(width / 2, height / 2);
      await page.mouse.move(width / 2 + 3, height / 2 + 3);
      await expect(strip).toHaveClass(/is-shown/);
      await page.waitForTimeout(100);
      const y1 = await page.locator('.projection-dial').evaluate((el) => el.getBoundingClientRect().top);
      expect(Math.abs(y1 - y0), `映す表示（${width}×${height}）: 帯が出ると盤が ${y1 - y0}px 動く`).toBeLessThanOrEqual(1);
      // 帯が出ても縦のスクロールが現れず、余白の hook は何も足さない（帯は常に取った余白の中に収まる。足すと盤を固定していても無用のスクロールが出る）
      const shown = await page.evaluate(() => { const r = document.querySelector('.projection')!; return { sh: r.scrollHeight, ch: r.clientHeight, clearance: getComputedStyle(r).getPropertyValue('--projection-clearance').trim() }; });
      expect(shown.sh, `映す表示（${width}×${height}）: 帯が出ると縦のスクロールが現れる（${shown.sh} > ${shown.ch}）`).toBeLessThanOrEqual(shown.ch);
      expect(shown.clearance, `映す表示（${width}×${height}）: 帯が出ると余白の hook が余白を足す`).toBe('0px');
    }
  });

  test('Given 映す表示で操作帯を出した / When 縦長・背の低い・狭い画面で最下部まで送る / Then 下端の中身が帯と重ならない', async ({ page }) => {
    test.setTimeout(120_000);
    const { exit, strip } = await openProjection(page);
    // 帯が出ている間、下端の中身（「予定の終わり」など）が帯と重ならない。縦長・背の低い・狭い画面で、最下部までスクロールして測る。帯の高さは変数以下
    for (const [width, height] of [[390, 800], [320, 568], [800, 400], [844, 390], [1000, 700]] as const) {
      await page.setViewportSize({ width, height });
      await exit.focus();
      await expect(strip).toHaveCSS('opacity', '1');
      // 帯の高さは ResizeObserver が測って変数へ書く（幅を変えた直後は書き換わる前なので、揃うまで待つ）
      await expect.poll(async () => (await measureVarHeight(page, '.projection-strip', '--projection-strip-height')).fits, { message: `映す表示の帯の高さ（${width}×${height}）が --projection-strip-height を超える（または変数が空）` }).toBe(true);
      const m = await page.evaluate(() => {
        const root = document.querySelector('.projection')!;
        root.scrollTo(0, root.scrollHeight);
        const stripBox = document.querySelector('.projection-strip')!.getBoundingClientRect();
        let bottom = -Infinity;
        let who = '';
        for (const el of Array.from(document.querySelectorAll('.projection-body *'))) {
          const r = el.getBoundingClientRect();
          if (r.width > 0 && r.height > 0 && r.bottom > bottom) { bottom = r.bottom; who = `${el.tagName.toLowerCase()}.${(el as HTMLElement).className}`; }
        }
        return { stripTop: stripBox.top, bottom, who };
      });
      expect(m.bottom, `映す表示（${width}×${height}）: 最下部で中身（${m.who}）が帯（上端 ${m.stripTop}）に隠れる`).toBeLessThanOrEqual(m.stripTop + 0.5);
    }
  });
});

test.describe('agenda の映す表示: キーボードで帯を出す・中身が伸びる', () => {
  /** 最下部まで送り、中身（body の子）の下端と帯の上端の差（正なら重なる）を返す。 */
  const overlapAtBottom = async (page: Page): Promise<number> =>
    page.evaluate(() => {
      const root = document.querySelector('.projection')!;
      root.scrollTo(0, root.scrollHeight);
      const strip = document.querySelector('.projection-strip')!.getBoundingClientRect();
      let bottom = -Infinity;
      for (const child of Array.from(document.querySelectorAll('.projection-body > *'))) {
        const r = child.getBoundingClientRect();
        if (r.height > 0) bottom = Math.max(bottom, r.bottom);
      }
      return bottom - strip.top;
    });

  for (const [width, height] of [[320, 568], [568, 320]] as const) {
    test(`Given 映す表示（${width}×${height}・マウスに触れない） / When Tab だけで帯へ入る / Then 帯が見える間、最下部まで送ると中身が帯に隠れない。帯が出ている間に中身が伸びても同じ`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width, height });
      await openAgendaTool(page, 'header-projection-kbd');
      await loadSampleAndStart(page);
      // 映す表示へはキーボードで入る（マウスを動かすと帯が reveal されて、フォーカスの経路を測れなくなる）
      await page.getByRole('button', { name: '映す表示', exact: true }).focus();
      await page.keyboard.press('Enter');
      await expect(page.locator('.projection')).toBeVisible();
      const strip = page.locator('.projection-strip');
      await expect(strip).not.toHaveClass(/is-shown/, { timeout: 8000 });
      // Tab だけで帯の中へ入る（帯は :focus-within で見える。shown の状態は変わらない）
      for (let i = 0; i < 12; i += 1) {
        await page.keyboard.press('Tab');
        if (await page.evaluate(() => document.activeElement?.closest('.projection-strip') !== null)) break;
      }
      expect(await page.evaluate(() => document.activeElement?.closest('.projection-strip') !== null), 'Tab で帯へ入れない').toBe(true);
      await expect(strip).toHaveCSS('opacity', '1');
      await expect.poll(async () => overlapAtBottom(page), { message: `映す表示（${width}×${height}）: Tab で帯へ入ったとき、最下部で中身が帯に隠れる` }).toBeLessThanOrEqual(0.5);
      // 帯が出ている間に中身が伸びる（長い名前）: 測り直して、やはり隠れない
      await page.evaluate(() => {
        const next = document.querySelector('.projection-next') ?? document.querySelector('.projection-side dd');
        if (next) next.textContent = 'ながいなまえのつぎのすてっぷがここにはいりますよろしくおねがいします'.repeat(3);
      });
      await expect.poll(async () => overlapAtBottom(page), { message: `映す表示（${width}×${height}）: 帯が出ている間に中身が伸びたとき、最下部で中身が帯に隠れる` }).toBeLessThanOrEqual(0.5);
    });
  }
});

test.describe('agenda の映す表示: 広い画面で文字を 200% にしても帯が中身を覆わない', () => {
  test('Given 映す表示（1280×720・文字 200%） / When 帯を出して最下部まで送る / Then 中身が帯に隠れない。帯が重ならない通常の文字の大きさでは何も足さない', async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1280, height: 720 });
    await openAgendaTool(page, 'header-projection-wide');
    await loadSampleAndStart(page);
    await page.getByRole('button', { name: '映す表示', exact: true }).click();
    await expect(page.locator('.projection')).toBeVisible();
    const strip = page.locator('.projection-strip');
    // 通常の文字の大きさ: 帯が中身に重ならないので、余白を足さず、盤が動かない
    await page.mouse.move(10, 10);
    await page.mouse.move(14, 14);
    await expect(strip).toHaveClass(/is-shown/);
    await expect.poll(async () => page.evaluate(() => getComputedStyle(document.querySelector('.projection')!).getPropertyValue('--projection-clearance').trim())).toBe('0px');
    // 文字 200%: 帯が中身を覆うので、重なる量だけ余白を取り、最下部まで送ると中身が帯の上に出る
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    await page.mouse.move(400, 300);
    await page.mouse.move(404, 304);
    await expect(strip).toHaveClass(/is-shown/);
    await expect.poll(async () => page.evaluate(() => {
      const root = document.querySelector('.projection')!;
      root.scrollTo(0, root.scrollHeight);
      const stripTop = document.querySelector('.projection-strip')!.getBoundingClientRect().top;
      let bottom = -Infinity;
      for (const child of Array.from(document.querySelectorAll('.projection-body > *'))) {
        const r = child.getBoundingClientRect();
        if (r.height > 0) bottom = Math.max(bottom, r.bottom);
      }
      return bottom - stripTop;
    }), { message: '映す表示（1280×720・文字 200%）: 最下部で中身が帯に隠れる' }).toBeLessThanOrEqual(0.5);
  });
});

test.describe('agenda の映す表示: スクロールバーの溝を常に取る', () => {
  test('Given 中身が収まる映す表示（1280×800） / When 外枠の溝を測る / Then スクロールバーが無くても溝を取り、帯の出し入れで盤の幅が変わらない', async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await openAgendaTool(page, 'header-projection-gutter');
    await loadSampleAndStart(page);
    await page.getByRole('button', { name: '映す表示', exact: true }).click();
    await expect(page.locator('.projection')).toBeVisible();
    // 既定のヘッドレスはスクロールバーを隠す（幅 0）。幅を持つ従来のスクロールバーにして、溝（scrollbar-gutter: stable）の有無が幅に出るようにする。
    // 帯の出し入れでスクロールバーが出入りすると、盤の幅が 15px 変わった（クラシックなスクロールバーの環境）
    await page.addStyleTag({ content: '.projection::-webkit-scrollbar { width: 15px; }' });
    const m = await page.locator('.projection').evaluate((el) => ({ gutter: (el as HTMLElement).offsetWidth - el.clientWidth, overflows: el.scrollHeight > el.clientHeight }));
    expect(m.overflows, 'この大きさでは中身が収まる前提（収まらないなら溝の有無を測れない）').toBe(false);
    expect(m.gutter, '外枠が溝を取っていない（scrollbar-gutter: stable）').toBe(15);
  });
});

test.describe('agenda の映す表示: 帯が消えても盤が跳ねない', () => {
  for (const [width, height] of [[320, 568], [568, 320]] as const) {
    test(`Given 映す表示（${width}×${height}）で帯を出して最下部まで送った / When 帯が消える / Then 盤の位置は 1px 以内で変わらない。上へ送ると余白が畳まれる`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width, height });
      await openAgendaTool(page, 'header-projection-hide');
      await loadSampleAndStart(page);
      await page.getByRole('button', { name: '映す表示', exact: true }).click();
      await expect(page.locator('.projection')).toBeVisible();
      const strip = page.locator('.projection-strip');
      await page.mouse.move(width / 2, height / 2);
      await page.mouse.move(width / 2 + 3, height / 2 + 3);
      await expect(strip).toHaveClass(/is-shown/);
      await expect.poll(async () => page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.projection')!).getPropertyValue('--projection-clearance')))).toBeGreaterThan(0);
      await page.evaluate(() => { const r = document.querySelector('.projection')!; r.scrollTo(0, r.scrollHeight); });
      const dialTop = (): Promise<number> => page.locator('.projection-dial').evaluate((el) => el.getBoundingClientRect().top);
      const before = await dialTop();
      await expect(strip).not.toHaveClass(/is-shown/, { timeout: 8000 });
      await page.waitForTimeout(200);
      expect(Math.abs((await dialTop()) - before), `映す表示（${width}×${height}）: 帯が消えると盤が動く`).toBeLessThanOrEqual(1);
      // 上へ送ると、残していた余白が畳まれる
      await page.evaluate(() => { document.querySelector('.projection')!.scrollTo(0, 0); });
      await expect.poll(async () => page.evaluate(() => getComputedStyle(document.querySelector('.projection')!).getPropertyValue('--projection-clearance').trim())).toBe('0px');
    });
  }
});
