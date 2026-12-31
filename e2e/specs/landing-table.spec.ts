/**
 * 玄関の卓（#739）。道具を選ぶ画面を、会の場面の区画（始める・決める・進める・記録する）に分けて並べ、
 * 札の上に在席の人数を出す。背景の起伏は印刷・強制カラー・コントラストを上げる設定で描かない。
 *
 * **タグは題の頭に書く（`e2e/README.md`）。** 見るのは要素の矩形どうしの関係と計算後の値だけ（画像の比較は入れない。ADR 0034 決定 4）。
 * コントラスト（AA）は `landing-design.spec.ts` が、起伏の層も含めて測る。
 *
 * @requirements #739
 */
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { createHubRoom, joinHubRoom } from '../support/dice-hub';
import { toolCard } from '../support/hub';
import { settle } from '../support/style';

const NAME_A = 'e2e-table-a';
const NAME_B = 'e2e-table-b';

/** 区画と、その中の札・小道具（設計 §2.2 の割り当て表。`tools.ts` から導かず、ここに独立に書く）。区画の中は札の並びの順。 */
const EXPECTED_ZONES: readonly { id: string; title: string; cards: readonly string[]; props: readonly string[] }[] = [
  { id: 'start', title: '始める', cards: ['Facilitator Roulette', 'Check-in Cards'], props: [] },
  { id: 'decide', title: '決める', cards: ['Planning Poker', 'Quick Vote', 'Amida'], props: ['Dice'] },
  { id: 'run', title: '進める', cards: ['TDD Mob Pro Timer', 'Topic Board', 'Agenda Timer'], props: [] },
  { id: 'record', title: '記録する', cards: ['Uchiwake', 'Memo'], props: [] },
];

interface Box {
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
  readonly height: number;
}

/** 区画の矩形（上から下へ、画面に並ぶ順）。 */
async function zoneBoxes(page: Page): Promise<Box[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.table-zone')].map((zone) => {
      const r = zone.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height };
    }),
  );
}

/** 横にはみ出した量（px）。0 で収まっている。 */
async function overflow(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

/**
 * @requirements #739
 */
test.describe('玄関の卓の区画', () => {
  test('Given 選択画面 / When 幅 1280 で開く / Then 区画は 始める・決める・進める・記録する の順で、札と小道具は割り当て表のとおり', async ({ page }) => {
    // Given / When
    await page.setViewportSize({ width: 1280, height: 900 });
    await createHubRoom(page, NAME_A);
    await settle(page);

    // Then: 区画の順と見出し
    const zones = page.locator('.table-zone');
    await expect(zones).toHaveCount(EXPECTED_ZONES.length);
    for (const [index, expected] of EXPECTED_ZONES.entries()) {
      const zone = zones.nth(index);
      await expect(zone, `${expected.title} の区画の識別子`).toHaveAttribute('data-zone', expected.id);
      await expect(zone.getByRole('heading', { level: 3 })).toHaveText(expected.title);
      // 札は区画の中の札の一覧（見出しで名付ける）の順
      await expect(zone.getByRole('list', { name: expected.title }).locator('.tool-name'), `${expected.title} の札`).toHaveText([...expected.cards]);
      // 小道具は札の一覧の外・区画の中
      await expect(zone.locator('.hub-prop .hub-prop-name'), `${expected.title} の小道具`).toHaveText([...expected.props]);
      await expect(zone.getByRole('list', { name: expected.title }).locator('.hub-prop')).toHaveCount(0);
    }
    // 外側の一覧の名前「ツール」は残る（ほかの spec の目印）
    await expect(page.getByRole('list', { name: 'ツール' })).toBeVisible();
    // 主役の札の置き場は作らない
    await expect(page.locator('.table-feature')).toHaveCount(0);
  });

  test('@webkit Given 選択画面 / When 幅 320・390 で開く / Then 区画は縦に積まれ、札は 1 列で、横にはみ出さない', async ({ page }) => {
    await createHubRoom(page, NAME_A);
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await settle(page);
      const where = `幅 ${String(width)}`;

      const boxes = await zoneBoxes(page);
      expect(boxes, `${where}: 区画の数`).toHaveLength(EXPECTED_ZONES.length);
      for (let i = 1; i < boxes.length; i += 1) {
        expect(boxes[i]!.top, `${where}: ${String(i + 1)} 番目の区画は前の区画の下`).toBeGreaterThanOrEqual(boxes[i - 1]!.bottom);
      }
      const columns = await page.evaluate(() =>
        [...document.querySelectorAll('.table-zone .hand')].map((hand) => new Set([...hand.querySelectorAll<HTMLElement>('.tool-card')].map((card) => Math.round(card.getBoundingClientRect().left))).size),
      );
      for (const count of columns) expect(count, `${where}: 札の列`).toBe(1);
      expect(await overflow(page), `${where}: 横にはみ出さない`).toBeLessThanOrEqual(0);
    }
  });

  test('Given 選択画面 / When 幅 320・639・640・768・1023・1024・1280・1440・1920 で開く / Then 640px 未満は縦に積み、640 以上は 2 つの段（始める・決める ／ 進める・記録する。1024 以上も同じ・#766）で、区画どうしは重ならず 8px 以上離れる', async ({ page }) => {
    await createHubRoom(page, NAME_A);
    for (const width of [320, 639, 640, 768, 1023, 1024, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await settle(page);
      const where = `幅 ${String(width)}`;
      const boxes = await zoneBoxes(page);
      expect(boxes, `${where}: 区画の数`).toHaveLength(4);

      if (width >= 640) {
        // 2 つの段（64rem 以上も同じ・#766）: 始める・決めるが左の段、進める・記録するが右の段（段の中は縦に積み、間が 8px 以上）
        expect(boxes[1]!.top - boxes[0]!.bottom, `${where}: 左の段の 2 つの間`).toBeGreaterThanOrEqual(8);
        expect(boxes[3]!.top - boxes[2]!.bottom, `${where}: 右の段の 2 つの間`).toBeGreaterThanOrEqual(8);
        expect(boxes[2]!.left - boxes[0]!.right, `${where}: 段の間`).toBeGreaterThanOrEqual(8);
      } else {
        // 縦に積む。区画どうしは重ならず、間が 8px 以上
        for (let i = 1; i < boxes.length; i += 1) {
          expect(boxes[i]!.top - boxes[i - 1]!.bottom, `${where}: ${String(i + 1)} 番目の区画との間`).toBeGreaterThanOrEqual(8);
        }
      }
      expect(await overflow(page), `${where}: 横にはみ出さない`).toBeLessThanOrEqual(0);
    }
  });

  test('Given 選択画面 / When 幅 640・768・1024・1280・1920 で開く / Then 区画の外形と卓の内側の縁の間は、その幅の余白（40rem 以上で 16px・64rem 以上で 24px）以上あり、札の角は卓の丸い角に食い込まない', async ({ page }) => {
    await createHubRoom(page, NAME_A);
    await page.mouse.move(0, 0);
    for (const width of [640, 768, 1024, 1280, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await settle(page);
      const where = `幅 ${String(width)}`;
      const m = await page.evaluate(() => {
        const table = document.querySelector<HTMLElement>('.felt-table');
        if (table === null) throw new Error('卓が描かれていない（判定が空振りする）');
        const style = getComputedStyle(table);
        const box = table.getBoundingClientRect();
        const bl = parseFloat(style.borderLeftWidth);
        const br = parseFloat(style.borderRightWidth);
        const bt = parseFloat(style.borderTopWidth);
        const bb = parseFloat(style.borderBottomWidth);
        // 卓の内側の縁（枠の内側）の丸みの半径。外側の半径から枠の太さを引く
        const outer = parseFloat(style.borderBottomLeftRadius);
        const inner = Math.max(0, outer - Math.max(bl, bb));
        const edge = { left: box.left + bl, right: box.right - br, top: box.top + bt, bottom: box.bottom - bb };
        const zones = [...document.querySelectorAll('.table-zone')].map((z) => z.getBoundingClientRect());
        const corners = [...document.querySelectorAll('.table-zone .tool-card, .table-zone .hub-prop')].flatMap((el) => {
          const r = el.getBoundingClientRect();
          return [[r.left, r.top], [r.right, r.top], [r.left, r.bottom], [r.right, r.bottom]] as [number, number][];
        });
        // 角の点が、丸い角の内側にあるか（四隅の円の外なら食い込み）
        const bites = corners.filter(([x, y]) => {
          const cx = x < edge.left + inner ? edge.left + inner : x > edge.right - inner ? edge.right - inner : x;
          const cy = y < edge.top + inner ? edge.top + inner : y > edge.bottom - inner ? edge.bottom - inner : y;
          return Math.hypot(x - cx, y - cy) > inner + 0.5;
        }).length;
        return {
          padLeft: parseFloat(style.paddingLeft),
          padRight: parseFloat(style.paddingRight),
          left: Math.min(...zones.map((z) => z.left)) - edge.left,
          right: edge.right - Math.max(...zones.map((z) => z.right)),
          bites,
        };
      });
      const want = width >= 1024 ? 24 : 16;
      expect(m.padLeft, `${where}: 卓の左の内側の余白`).toBeGreaterThanOrEqual(want);
      expect(m.padRight, `${where}: 卓の右の内側の余白`).toBeGreaterThanOrEqual(want);
      expect(m.left, `${where}: 区画の左端と卓の内側の縁の間`).toBeGreaterThanOrEqual(want);
      expect(m.right, `${where}: 区画の右端と卓の内側の縁の間`).toBeGreaterThanOrEqual(want);
      expect(m.bites, `${where}: 卓の丸い角に食い込む札・小道具の角の数`).toBe(0);
    }
  });

  test('Given ふたりのルームで片方が Planning Poker に入る / When もう片方が選択画面を見る / Then Planning Poker の札だけにチップ（1 人）が出て、戻ると消える', async ({
    page,
    openPeer,
  }) => {
    // Given
    const inviteUrl = await createHubRoom(page, NAME_A);
    const peer = await openPeer('table-presence-b');
    await joinHubRoom(peer.page, inviteUrl, NAME_B);
    await expect(page.getByRole('list', { name: '参加者' }).getByRole('listitem').filter({ hasText: NAME_B })).toBeVisible();
    await expect(page.locator('.presence-chip'), '誰も道具に入っていない間はチップが無い').toHaveCount(0);

    // When: B が Planning Poker に入る
    await toolCard(peer.page, 'Planning Poker').click();
    await expect.poll(() => new URL(peer.page.url()).pathname).toBe('/poker/');

    // Then: A の画面の Planning Poker の札にだけ出る
    await expect(toolCard(page, 'Planning Poker').locator('.presence-chip')).toHaveText('1人');
    await expect(toolCard(page, 'Planning Poker')).toHaveAccessibleName(/1 人がいます/);
    await expect(page.locator('.presence-chip'), '出るのは 1 枚だけ').toHaveCount(1);

    // When: B が選択画面へ戻る / Then: 消える
    await peer.page.goBack();
    await expect(page.locator('.presence-chip')).toHaveCount(0);
  });
});

/**
 * @requirements #739
 */
test.describe('札の持ち上げ（手をかざす）', () => {
  // 札を持ち上げる規則を札そのものの `:hover` に置くと、ポインタが札の下端のすぐ内側にあるとき、持ち上げた札がポインタの下から外れて
  // 戻り、また乗って持ち上がる、を繰り返して止まらない（WebKit の iPhone で「element not stable」のまま 60 秒・#766 の 13 回目。
  // 「ルームを作る」のボタンの中心が、できた選択画面の Planning Poker の札の下端 1〜2px 内側に来た）。持ち上げは外側の `li`（動かない）の `:hover` で決める
  test('Given 選択画面の札の下端のすぐ内側にポインタがある / When 手をかざしたまま待つ / Then 札は 1 度持ち上がって止まる（上下に揺れ続けない）', async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await page.getByLabel('あなたの名前').fill(NAME_A);
    await page.getByRole('button', { name: 'ルームを作る' }).click();
    const card = toolCard(page, 'Planning Poker');
    await expect(card).toBeVisible();
    await page.waitForTimeout(1500); // 配る演出が終わるのを待つ
    const rest = (await card.boundingBox())!;
    await page.mouse.move(rest.x + rest.width / 2, rest.y + rest.height - 1.4);
    const ys: number[] = [];
    for (let i = 0; i < 30; i += 1) {
      ys.push(await card.evaluate((el) => el.getBoundingClientRect().y));
      await page.waitForTimeout(60);
    }
    // 持ち上がる動き（0.2 秒ほど）が終わった後の揺れを見る
    const tail = ys.slice(10);
    expect(Math.max(...tail) - Math.min(...tail), `札の上下の揺れ（${ys.map((y) => y.toFixed(1)).join(',')}）`).toBeLessThanOrEqual(0.5);
    // 持ち上がっている（手をかざしたときの動きは残る）
    expect(rest.y - tail[tail.length - 1]!, '手をかざすと札は持ち上がる').toBeGreaterThan(4);
  });

  // 小道具（Dice）の帯も同じ形（`translateY(-4px)`・過渡つき）。持ち上げは動かない外側の包み（`.hub-prop-slot`）の `:hover` で決める。
  // **Chromium では、直す前でも揺れ続けなかった**（札は揺れた）ので、これは直した後の確かめ（見張り）。直す前の赤は、単体（`table-css.test.ts`）で取った
  test('Given 小道具（Dice）の下端のすぐ内側にポインタがある / When 手をかざしたまま待つ / Then 小道具は 1 度持ち上がって止まる（上下に揺れ続けない）', async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await page.getByLabel('あなたの名前').fill(NAME_A);
    await page.getByRole('button', { name: 'ルームを作る' }).click();
    const prop = page.locator('.hub-prop');
    await expect(prop).toBeVisible();
    await prop.scrollIntoViewIfNeeded();
    await page.waitForTimeout(1500);
    const rest = (await prop.boundingBox())!;
    // 下端から 1〜3px 内側（持ち上がる 4px より浅い所）に置く
    for (const inset of [1, 2, 3]) {
      await page.mouse.move(2, 2);
      await page.waitForTimeout(500);
      await page.mouse.move(rest.x + rest.width / 2, rest.y + rest.height - inset);
      const ys: number[] = [];
      for (let k = 0; k < 30; k += 1) {
        ys.push(await prop.evaluate((el) => el.getBoundingClientRect().y));
        await page.waitForTimeout(60);
      }
      const tail = ys.slice(10);
      expect(Math.max(...tail) - Math.min(...tail), `下端から ${String(inset)}px 内側の小道具の上下の揺れ（${ys.map((y) => y.toFixed(1)).join(',')}）`).toBeLessThanOrEqual(0.5);
      expect(rest.y - tail[tail.length - 1]!, `下端から ${String(inset)}px 内側: 手をかざすと小道具は持ち上がる`).toBeGreaterThan(2);
    }
  });
});

test.describe('持ち帰りの受け皿の段', () => {
  test('Given 選択画面 / When 幅 960〜1100 を掃引する / Then 受け皿は 1 つの段に収まり、複数の矩形に割れない（#766 の 8 回目）', async ({ page }) => {
    await createHubRoom(page, NAME_A);
    const tray = page.getByRole('link', { name: /^持ち帰り/ });
    await expect(tray).toBeVisible();
    // 2 段への切り替え（64rem = 1024px）の前後を 4px 刻みで、境目の近く（1016〜1032）は 1px 刻みで測る
    const widths: number[] = [];
    for (let w = 960; w <= 1100; w += 4) widths.push(w);
    for (let w = 1016; w <= 1032; w += 1) widths.push(w);
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      const rects = await tray.evaluate((el) => el.getClientRects().length);
      expect(rects, `${String(width)}px: 受け皿が割れていない（矩形 ${String(rects)} 個）`).toBe(1);
      // 受け皿の箱は、自分が居る区画の箱の中に収まる（隣の段へはみ出さない）
      const inside = await tray.evaluate((el) => {
        const zone = el.closest('.table-zone')!.getBoundingClientRect();
        const box = el.getBoundingClientRect();
        return box.left >= zone.left - 1 && box.right <= zone.right + 1 && box.top >= zone.top - 1 && box.bottom <= zone.bottom + 1;
      });
      expect(inside, `${String(width)}px: 受け皿が区画の箱の中`).toBe(true);
    }
  });
});

test.describe('玄関の卓の背景', () => {
  /** 背景の起伏の層（body::before）の display。 */
  async function reliefDisplay(page: Page): Promise<string> {
    return page.evaluate(() => getComputedStyle(document.body, '::before').display);
  }

  test('Given 選択画面 / When 設定なしで開く / Then 起伏の層は描かれ、position: fixed ではない', async ({ page }) => {
    await createHubRoom(page, NAME_A);
    expect(await reliefDisplay(page)).not.toBe('none');
    expect(await page.evaluate(() => getComputedStyle(document.body, '::before').position)).toBe('absolute');
  });

  test('Given 強制カラー・印刷・コントラストを上げる設定 / When 開く / Then 起伏の層（body::before）は描かれない', async ({ page }) => {
    await createHubRoom(page, NAME_A);

    await page.emulateMedia({ forcedColors: 'active' });
    expect(await reliefDisplay(page), '強制カラー').toBe('none');
    await page.emulateMedia({ forcedColors: 'none' });

    await page.emulateMedia({ media: 'print' });
    expect(await reliefDisplay(page), '印刷').toBe('none');
    await page.emulateMedia({ media: 'screen' });

    await page.emulateMedia({ contrast: 'more' });
    expect(await reliefDisplay(page), 'コントラストを上げる').toBe('none');
  });

  test('Given 動きを減らす設定 / When 札に手をかざす / Then 札は持ち上がらない', async ({ page }) => {
    await createHubRoom(page, NAME_A);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await settle(page);

    const card = toolCard(page, 'Planning Poker');
    await card.hover();
    await settle(page);
    expect(await card.evaluate((el) => getComputedStyle(el).transform)).toBe('none');
  });
});
