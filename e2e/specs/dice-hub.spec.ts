/**
 * ダイスの玄関まわり（#725 の外回り）。
 *
 * **ダイスは玄関の札に載っていない**。札の脇の小道具「Dice」から入る・在席の表示に名前が出る・「みんなを呼ぶ」の行き先に入る、の 3 つを
 * 実ブラウザで見る（決めは `docs/superpowers/plans/2026-12-05-dice-exterior.md`）。
 *
 * - `@core` — 玄関の小道具を押すとそのルームのダイスへ入り、名乗り直さずに振れること。
 *   **本番にダイスが入った後の `pnpm e2e:prod` が見る前提**で、配布の前の本番に当てると落ちる（`/dice/` がまだ無い。`deploy/dice/NOTES.md`）。
 *   タグは describe のタイトルの先頭に置く（`e2e/tests/spec-tags.test.ts`）。
 * - タグ無し — 在席・呼びかけ・戻る道・小道具の置き場（`local` 専用。実ルームの枠を使う）。
 *
 * 凍結した `support/dice.ts`・`specs/dice.spec.ts` は直さない（玄関から入る道はここ・`support/dice-hub.ts`）。
 */
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { expectScreenAcrossWidths } from '../support/a11y';
import { measureSample, sampleInPage } from '../support/contrast';
import {
  createHubRoom,
  expectDiceScreen,
  joinHubRoom,
  neighborRects,
  overlapArea,
  propAndCardRects,
  propLink,
  PROP_NAME,
  roomCodeOf,
  rosterRow,
} from '../support/dice-hub';
import { logEntries, rollButton, roll, openLog } from '../support/dice';
import { SETTLE_TIMEOUT_MS } from '../support/dice-result';
import { toolCard } from '../support/hub';
import { settle } from '../support/style';
import { CARD_COUNT } from '../support/tool-lists';

const NAME_A = 'e2e-hub-a';
const NAME_B = 'e2e-hub-b';


/** 小道具の置き場を測る 5 つの幅（扇は 1280 以上）。 */
const WIDTHS = [320, 390, 768, 1280, 1920] as const;

/** 計算後の色の字（`rgb(r, g, b)`）の相対輝度。 */
function luminance(color: string): number {
  const channels = color.match(/[\d.]+/g)?.slice(0, 3).map(Number);
  if (channels === undefined || channels.length !== 3) throw new Error(`色を読めない: ${color}`);
  const [r = 0, g = 0, b = 0] = channels.map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** 小道具の名前と説明が、地に対して AA（4.5:1）以上で読める。 */
async function expectPropTextReadable(page: Page, where: string): Promise<void> {
  for (const selector of ['.hub-prop-name', '.hub-prop-summary']) {
    const measurement = measureSample(await page.locator(selector).evaluate(sampleInPage));
    expect(measurement, `${where}: ${selector} の下地を決められる`).not.toBeNull();
    expect(measurement!.ratio, `${where}: ${selector} の対比`).toBeGreaterThanOrEqual(measurement!.required);
  }
}

/**
 * @requirements #725
 */
test.describe('@core 玄関の小道具からダイスへ入れる', () => {
  test('Given ルームを作った / When 玄関の小道具「Dice」を押す / Then /dice/?room=CODE が開き、名乗り直さずに入り、振れる', async ({ page }) => {
    // Given
    const inviteUrl = await createHubRoom(page, NAME_A);
    const code = roomCodeOf(inviteUrl);
    await expect(propLink(page)).toHaveAttribute('href', `/dice/?room=${encodeURIComponent(code)}`);

    // When
    await propLink(page).click();

    // Then: 同じルームのダイスに入り、名前は聞かれない
    await expectDiceScreen(page, code);
    await expect(page.getByLabel('あなたの名前'), '名乗りをやり直さない').toHaveCount(0);
    await expect(rollButton(page)).toBeEnabled();

    // Then: 振ると、止まった行が出る
    await roll(page, '1D6');
    await openLog(page);
    await expect(logEntries(page).first()).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });
    await expect(logEntries(page).first()).toContainText(NAME_A);
  });
});

test.describe('ダイスの玄関まわり', () => {
  test('Given ふたりが同じルームで、片方がダイスを開く / When もう片方が玄関の選択画面を見る / Then 参加者に「Dice にいます」と出る', async ({
    page,
    openPeer,
  }) => {
    // Given
    const inviteUrl = await createHubRoom(page, NAME_A);
    const code = roomCodeOf(inviteUrl);
    const peer = await openPeer('dice-hub-b');
    await joinHubRoom(peer.page, inviteUrl, NAME_B);
    await expect(rosterRow(page, NAME_B)).toBeVisible();

    // When: B が小道具からダイスへ入る
    await propLink(peer.page).click();
    await expectDiceScreen(peer.page, code);

    // Then: A の選択画面の B の行に、道具の名前で出る（生の綴り dice ではない）
    await expect(rosterRow(page, NAME_B)).toContainText('Dice にいます');
    await expect(rosterRow(page, NAME_B)).not.toContainText('dice にいます');
  });

  test('Given ふたりが選択画面 / When 片方が「呼ぶ道具」で Dice を選んで呼んで移る / Then 呼んだ側は /dice/ に移り、もう片方に「Dice」への知らせが出て、移ると同じルームのダイスに入る', async ({
    page,
    openPeer,
  }) => {
    // Given
    const inviteUrl = await createHubRoom(page, NAME_A);
    const code = roomCodeOf(inviteUrl);
    const peer = await openPeer('dice-hub-call');
    await joinHubRoom(peer.page, inviteUrl, NAME_B);
    await expect(rosterRow(page, NAME_B)).toBeVisible();

    // When
    await page.getByLabel('呼ぶ道具').selectOption({ label: PROP_NAME });
    await page.getByRole('button', { name: '呼んで移る' }).click();

    // Then: 呼んだ人はダイスへ移る
    await expectDiceScreen(page, code);

    // Then: もう片方には知らせが出る。自動では移らない
    const notice = peer.page.locator('.ui-call');
    await expect(notice).toContainText(NAME_A);
    await expect(notice).toContainText('さんが Dice に呼んでいます');
    expect(new URL(peer.page.url()).pathname, '呼びかけは自動では移さない').toBe('/');

    // Then: 「移る」で同じルームのダイスに入る
    await notice.getByRole('link', { name: '移る' }).click();
    await expectDiceScreen(peer.page, code);
  });

  test('Given ダイスの画面 / When 共通の見出しの戻るリンクを押す / Then 同じルームの選択画面に戻り、札から別の道具（timer）へ移れる', async ({
    page,
  }) => {
    // Given
    const inviteUrl = await createHubRoom(page, NAME_A);
    const code = roomCodeOf(inviteUrl);
    await propLink(page).click();
    await expectDiceScreen(page, code);

    // When
    await page.getByRole('link', { name: '選択画面へ戻る' }).click();

    // Then: 同じルームの選択画面（ルームコードが同じ）
    await expect(page.getByRole('list', { name: 'ツール' })).toBeVisible();
    await expect(page.locator('.hub-room-code')).toHaveText(code);

    // Then: 札から別の道具へ移れる
    await toolCard(page, 'TDD Mob Pro Timer').click();
    await expect.poll(() => new URL(page.url()).pathname, { message: '別の道具へ移る' }).toBe('/timer/');
    expect(new URL(page.url()).searchParams.get('room')).toBe(code);
  });

  test('Given 選択画面 / When 札の一覧と「記録を見る」を見る / Then ダイスの札は無く、札は道具の一覧からダイスを除いた枚数で、小道具は札の一覧の外にある', async ({ page }) => {
    // Given / When
    await createHubRoom(page, NAME_A);
    const tools = page.getByRole('list', { name: 'ツール' });

    // Then
    // 札は `.tool-card` で数える（外側の「ツール」の一覧の項目は #739 で区画になった）。枚数は道具の一覧から導く（`support/tool-lists.ts`）
    await expect(page.locator('.tool-card'), `札は ${CARD_COUNT} 枚`).toHaveCount(CARD_COUNT);
    await expect(tools.locator('ul.hand').getByRole('link', { name: /Dice/ }), '札の一覧にダイスの札は無い').toHaveCount(0);
    await expect(propLink(page), '小道具は 1 つ').toHaveCount(1);
    await expect(tools.locator('ul.hand .hub-prop'), '小道具は札の一覧の外').toHaveCount(0);

    // Then: 「記録を見る」にダイスは出ない
    await page.getByRole('button', { name: '記録を見る' }).click();
    await expect(page.getByRole('link', { name: /の記録$/ }).first()).toBeVisible();
    await expect(page.getByRole('link', { name: /Dice.*の記録$/ }), '記録の道にダイスは無い').toHaveCount(0);
  });
});

test.describe('玄関の小道具の見た目', () => {
  test('Given 選択画面（幅 390・1280） / When 小道具の面を読む / Then 卓より明るい緑の地と実線の縁を持ち、手をかざしても名前と説明が読める', async ({ page }) => {
    // Given
    await createHubRoom(page, NAME_A);

    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      await page.mouse.move(0, 0);
      await settle(page);
      const where = `幅 ${String(width)}`;

      // When
      const colors = await page.evaluate(() => {
        const prop = getComputedStyle(document.querySelector('.hub-prop')!);
        return {
          table: getComputedStyle(document.body).backgroundColor,
          prop: prop.backgroundColor,
          gradient: prop.backgroundImage.match(/rgba?\([^)]*\)/g) ?? [],
          borderStyle: prop.borderTopStyle,
          borderWidth: parseFloat(prop.borderTopWidth),
        };
      });

      // Then: 地は（面の色も、流した先の色も）卓の地より明るい
      expect(colors.gradient.length, `${where}: 面の流しの色`).toBeGreaterThanOrEqual(2);
      for (const color of [colors.prop, ...colors.gradient]) {
        expect(luminance(color), `${where}: ${color} は卓の地 ${colors.table} より明るい`).toBeGreaterThan(luminance(colors.table));
      }
      expect(colors.borderStyle, `${where}: 縁`).toBe('solid');
      expect(colors.borderWidth, `${where}: 縁の太さ`).toBeGreaterThanOrEqual(1);
      await expectPropTextReadable(page, where);

      // Then: 手をかざした面でも読める
      await propLink(page).hover();
      await expectPropTextReadable(page, `${where}（手をかざした）`);
    }
  });
});

test.describe('玄関の小道具の置き場', () => {
  test('Given 選択画面 / When 幅 320・768・1280・1920 で測る / Then 小道具は札のどれとも、ほかの部品とも重ならず、押せる操作は 44px 以上で、横に溢れない', async ({
    page,
  }) => {
    // Given
    await createHubRoom(page, NAME_A);
    // 手をかざした札は持ち上がる。測る前にポインタを札の外へ出す
    await page.mouse.move(0, 0);

    // When / Then: 押せる操作の大きさ・当たりの重なり・横のはみ出し（全部の札と小道具を含む）
    await expectScreenAcrossWidths(page, '玄関の選択画面（小道具つき）', 10);

    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await settle(page);
      const where = `幅 ${String(width)}`;
      const { prop, cards } = await propAndCardRects(page);

      // 小道具そのものが押せる大きさ（44px 以上）で、画面の横に収まる
      expect(prop.right - prop.left, `${where}: 小道具の幅`).toBeGreaterThanOrEqual(44);
      expect(prop.bottom - prop.top, `${where}: 小道具の高さ`).toBeGreaterThanOrEqual(44);
      expect(prop.left, `${where}: 小道具の左端`).toBeGreaterThanOrEqual(0);
      expect(prop.right, `${where}: 小道具の右端`).toBeLessThanOrEqual(width);

      // 札のどれとも重ならない（札は傾くので外接矩形で測る。多めに見える側）
      cards.forEach((card, index) => {
        expect(overlapArea(prop, card), `${where}: 小道具と ${String(index + 1)} 枚目の札の重なり`).toBe(0);
      });

      // 札以外の部品（見出し・場のお題・パネル・記録を見る）とも重ならない
      for (const neighbor of await neighborRects(page)) {
        expect(overlapArea(prop, neighbor.rect), `${where}: 小道具と ${neighbor.name} の重なり`).toBe(0);
      }
    }
  });

  test('Given 選択画面（幅 640・768・1018・1280・1920） / When 札の並びを見る / Then 札は全部あって傾かず、小道具は「決める」の区画の中・札の一覧の下にあり、右端は直前の札（#735 から Amida）の右端に揃い、札とも見出しとも重ならない', async ({ page }) => {
    // Given
    await createHubRoom(page, NAME_A);
    await page.mouse.move(0, 0);

    for (const width of [640, 768, 1018, 1280, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await settle(page);
      const where = `幅 ${String(width)}`;

      // When / Then: 札は傾かない（扇は #739 でやめた）
      await expect(page.locator('.tool-card'), `${where}: 札は ${CARD_COUNT} 枚`).toHaveCount(CARD_COUNT);
      const edges = await page.locator('.hub-tools .hand > li').evaluateAll((items) => items.map((li) => li.getAttribute('data-row-edge')));
      expect(edges.every((edge) => edge === null), `${where}: 段の端の印は無い`).toBe(true);

      // Then: 小道具は「決める」の区画の中で、その札の一覧の箱の外・真下の右寄せにある。上下・左右の両側を縛る
      const { prop, cards } = await propAndCardRects(page);
      const zone = page.locator('.hub-tools .table-zone[data-zone="decide"]');
      await expect(zone.locator('.hub-prop'), `${where}: 小道具は「決める」の区画の中`).toHaveCount(1);
      const hand = await zone.locator('ul.hand').evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
      });
      expect(prop.top, `${where}: 小道具の上端は札の並びの下端より下（箱の外）`).toBeGreaterThanOrEqual(hand.bottom);
      expect(prop.top - hand.bottom, `${where}: 小道具の上端は札の並びの下端のすぐ下`).toBeLessThanOrEqual(40);
      expect(prop.right, `${where}: 小道具の右端は区画の右端を越えない`).toBeLessThanOrEqual(hand.right + 0.5);
      expect(hand.right - prop.right, `${where}: 小道具の右端は札の並びの右端と揃う（許容つき）`).toBeLessThanOrEqual(8);
      // 2 つの段の幅でも、小道具は直前の札の右端に揃う（区画の右端で札から離れて浮かない）。
      // 「決める」の札は Planning Poker・Quick Vote（#573）・Amida（#735）で、直前の札は区画の最後の札
      const previous = await zone.locator('.hand .tool-card').last().evaluate((el) => el.getBoundingClientRect().right);
      expect(Math.abs(prop.right - previous), `${where}: 小道具の右端（${prop.right.toFixed(1)}）は直前の札の右端（${previous.toFixed(1)}）に揃う`).toBeLessThanOrEqual(1);
      for (const [index, card] of cards.entries()) {
        expect(overlapArea(prop, card), `${where}: 小道具と ${String(index + 1)} 枚目の重なり`).toBe(0);
      }
      for (const neighbor of await page.locator('.table-zone-title').evaluateAll((els) =>
        els.map((el) => {
          const r = el.getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        }),
      )) {
        expect(overlapArea(prop, neighbor), `${where}: 小道具と区画の見出しの重なり`).toBe(0);
      }
      // 小道具の下は、その区画の下の縁（区画の外形の下端）。区画の中に収まり、64rem 以上（区画に枠がある幅）では縁との間が 8px 以上
      const zoneBottom = await zone.evaluate((el) => el.getBoundingClientRect().bottom);
      expect(zoneBottom - prop.bottom, `${where}: 小道具は区画の中に収まる`).toBeGreaterThanOrEqual(0);
      if (width >= 1024) expect(zoneBottom - prop.bottom, `${where}: 小道具と区画の下の縁の間は 8px 以上`).toBeGreaterThanOrEqual(8);
      // 区画に枠が無い幅（1024 未満）では区画の下端＝小道具の下端（間は 0）。代わりに、卓の内側の下の縁との間を測る（札の列の下に余白がある）
      const tableGap = await page.locator('.felt-table').evaluate((el, bottom) => {
        const r = el.getBoundingClientRect();
        return r.bottom - parseFloat(getComputedStyle(el).borderBottomWidth) - bottom;
      }, prop.bottom);
      expect(tableGap, `${where}: 小道具と卓の内側の下の縁の間（${tableGap.toFixed(1)}px）は 8px 以上`).toBeGreaterThanOrEqual(8);
    }
  });

  test('Given 選択画面（幅 1920） / When 札の 1 枚ずつに手をかざして持ち上げる / Then 持ち上がった札は小道具と重ならない', async ({ page }) => {
    // Given
    await createHubRoom(page, NAME_A);
    await page.setViewportSize({ width: 1920, height: 900 });
    await settle(page);
    const cards = page.locator('.hub-tools .hand .tool-card');
    await expect(cards).toHaveCount(CARD_COUNT);

    for (let index = 0; index < CARD_COUNT; index += 1) {
      // When: 手をかざす → 持ち上がるまで待つ（固定の待ちでなく、計算値で見る）。持ち上げは 8px（傾きは無い）
      const card = cards.nth(index);
      await card.hover();
      await expect
        .poll(() => card.evaluate((el) => getComputedStyle(el).transform), { message: `${String(index + 1)} 枚目が持ち上がる` })
        .toBe('matrix(1, 0, 0, 1, 0, -8)');

      // Then
      const { prop, cards: rects } = await propAndCardRects(page);
      expect(overlapArea(prop, rects[index]!), `持ち上がった ${String(index + 1)} 枚目と小道具の重なり`).toBe(0);
    }
  });
});
