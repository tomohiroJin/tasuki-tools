/**
 * 投票（Quick Vote）の得票板の見た目と操作（#765）。
 *
 * **タグを付けない（`local` 専用）。** 本番のルーム枠を消費して確かめる種類のものではない。
 * 利用者の指摘（高さが動き過ぎ・レスポンシブでない・選んだ／入れたが分かりにくい）を、測った数で固定する。
 *
 * - 段階の間の高さ: 作る（候補を入れた画面も）→ 投票中 → 選んだ → 入れた後 → 開票 で、板と脇の箱（`.vote-stage`）の高さが跳ねない
 *   （幅 64rem 以上は差 1px・最初の行と帯の位置も揃う。64rem 未満は人工の下限を持たず、同じ候補数で差 48px 以内・最後の行と帯の間 24px 以内）
 * - 幅 320・390・768・1280・1920 の横のはみ出し・押せる大きさ・文字 200%・AA のコントラスト
 * - キーボード（矢印で選ぶ・Space で入れる）・読み上げの名前と状態・フォーカスの輪・「動きを減らす」
 *
 * 重なりと間は `block-gaps.spec.ts` が測る（DoD の作法 3）。
 */
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { expectReadable, expectScreenAcrossWidths, pairKey, resolveColors, scanContrast } from '../support/a11y';
import { joinTopicTool } from '../support/topic';
import { castVote, choiceRadio, doneBadge, fillOwnOptions, joinVoteTool, openForm, openPoll, openSideOptions, openVoteTool, pollRegion, tallyItem, templateButton } from '../support/vote';

const NAME_A = 'lay-a';
const NAME_B = 'lay-b';

const FIVE = ['ログインの直し', '検索を速く', '通知の設定', '説明の書き直し', '見た目の手入れ'] as const;
/** 10 個。7 番目は長い（2 行に折れる）。 */
/** ふだんの長さ（15〜20 字）の候補 10 個。長い名前が 1 つだけの `TEN` では、候補名がどれも 2〜3 行に折れる形を測れない（偽の緑になる） */
const TEN_LONG = [
  '駅前の定食屋さん（2 階の奥）',
  '会社の近くのカレー屋さん（辛口）',
  '新しくできたパン屋さんのサンド',
  '公園の前のおにぎり屋さんで買う',
  '大通りのラーメン屋さん（並ぶ）',
  'うどん屋さん（天ぷらが付く日）',
  '駅ビルの中のパスタ屋さん（窓側）',
  '回らないおすし屋さんのランチ',
  '社食（今日は何があるか見てから）',
  'まだ決めない（あとで多数決）',
] as const;
/** ふだんの長さの問い */
const NORMAL_QUESTION = '次のスプリントで先に取り組むのはどれ？';
const TEN = ['そば', 'カレー', 'パン', 'おにぎり', 'ラーメン', 'うどん', '駅前の定食屋さん（2 階の奥の席が空いていれば）', 'パスタ', 'すし', 'まだ決めない'] as const;

/**
 * 候補の行（ラジオ・チェックを包む札）は 44×44px 以上。`expectScreenAcrossWidths` は隠したネイティブの入力でなく札の当たりを測らないので、
 * 行そのものを 5 つの幅で測る。
 */
async function expectRowsTappable(page: Page, label: string): Promise<void> {
  const original = page.viewportSize();
  for (const width of [320, 390, 768, 1280, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const small = await page.evaluate(() => [...document.querySelectorAll('.vote-row')].flatMap((row) => {
      const b = row.getBoundingClientRect();
      return b.width < 44 || b.height < 44 ? [`${(row.textContent ?? '').trim().slice(0, 12)} ${String(Math.round(b.width))}x${String(Math.round(b.height))}`] : [];
    }));
    expect(small, `${label}（${String(width)}）: 候補の行が 44px 未満`).toEqual([]);
    const count = await page.locator('.vote-row').count();
    expect(count, `${label}（${String(width)}）: 候補の行を測っていない`).toBeGreaterThanOrEqual(2);
  }
  if (original !== null) await page.setViewportSize(original);
}

/** 2 人のルーム（A が操作、B は居るだけ）を作る。 */
async function twoPersonRoom(page: Page, openPeer: (label: string) => Promise<{ page: Page }>, label: string): Promise<Page> {
  const url = await openVoteTool(page, NAME_A);
  const peer = await openPeer(label);
  await joinVoteTool(peer.page, url, NAME_B);
  await expect(peer.page.getByRole('heading', { level: 2, name: '問いを出す' })).toBeVisible();
  return peer.page;
}

/** 1 つの状態の、板と脇の箱の高さ・最初の行と下の操作の帯の位置・最後の行から帯までの空き。 */
interface Snap {
  readonly stage: number;
  readonly firstRow: number | null;
  readonly foot: number | null;
  readonly gap: number | null;
  readonly overflowX: number;
}

async function snap(page: Page): Promise<Snap> {
  return page.evaluate(() => {
    const stage = document.querySelector('.vote-stage')!.getBoundingClientRect();
    const rows = [...document.querySelectorAll('.vote-row, .vote-option-row')].map((r) => r.getBoundingClientRect());
    const foot = document.querySelector('.vote-board .vote-foot')?.getBoundingClientRect();
    const lastBottom = rows.length > 0 ? Math.max(...rows.map((r) => r.bottom)) : null;
    return {
      stage: stage.height,
      firstRow: rows[0] ? rows[0].top + scrollY : null,
      foot: foot ? foot.top + scrollY : null,
      gap: foot && lastBottom !== null ? foot.top - lastBottom : null,
      overflowX: document.documentElement.scrollWidth - innerWidth,
    };
  });
}

/** 折り返しと帯の動きが落ち着くまで待って測る。 */
async function settledSnap(page: Page): Promise<Snap> {
  let last = '';
  let current = await snap(page);
  for (let i = 0; i < 30; i++) {
    const key = JSON.stringify(current);
    if (key === last) return current;
    last = key;
    await page.waitForTimeout(100);
    current = await snap(page);
  }
  return current;
}

/** 1090・1110 は板が狭い広い幅の基準（768px）の側、1120 は広い基準（656px）の側（切り替えの両側を測る） */
const HEIGHT_WIDTHS = [320, 360, 390, 640, 768, 1024, 1090, 1110, 1120, 1280, 1920] as const;
const WIDE = 1024;
const TWO = ['はい', 'いいえ'] as const;

const importButtonOf = (page: Page) => page.getByRole('button', { name: /^お題の一覧を候補にする/ });

const applyButtonOf = (page: Page) => page.getByRole('button', { name: 'この順をお題の一覧に戻す', exact: true });

/** 「戻す」と「新しく始める」の、ページの中の縦の位置 */
const applySpots = (page: Page): Promise<number[]> =>
  page.evaluate(() =>
    ['.vote-apply > button', '.vote-result .vote-foot button'].map((selector) => Math.round((document.querySelector(selector)!.getBoundingClientRect().top + window.scrollY) * 10) / 10),
  );

/** お題の一覧に話題を足し、件数が出るまで待つ */
async function addTopics(topic: Page, titles: readonly string[], total: number): Promise<void> {
  await topic.getByRole('tab', { name: /^お題の一覧/ }).click();
  const panel = topic.getByRole('region', { name: 'お題の一覧', exact: true });
  await panel.getByLabel('足す話題').fill(titles.join('\n'));
  await panel.getByLabel('足す話題').press('Enter');
  await expect(panel.locator('.topic-list-title')).toHaveCount(total);
}

test.describe('投票の板は、段階の間で高さが跳ねない', () => {
  test('Given お題の一覧が 3 件あるルーム / When ひな形の画面 → 投票中 → 開票 / Then 幅 64rem 以上は高さが同じ', async ({ page, openPeer }) => {
    test.setTimeout(600_000);
    const url = await openVoteTool(page, NAME_A);
    const topic = (await openPeer('layout-topic')).page;
    await joinTopicTool(topic, url, NAME_B);
    await addTopics(topic, ['甲の話', '乙の話', '丙の話'], 3);
    await expect(importButtonOf(page)).toBeVisible();
    const widths = HEIGHT_WIDTHS.filter((w) => w >= WIDE);
    const table: Record<string, Record<number, Snap>> = {};
    const record = async (key: string): Promise<void> => {
      table[key] = {};
      for (const width of widths) {
        await page.setViewportSize({ width, height: 900 });
        await page.mouse.move(0, 0);
        table[key]![width] = await settledSnap(page);
      }
    };
    await record('tpl');
    await templateButton(page, 'はい／いいえ').click();
    await expect(page.getByRole('button', { name: '入れる', exact: true })).toBeVisible();
    await record('ballot');
    await page.getByRole('button', { name: '開票する', exact: true }).click();
    await expect(page.getByRole('list', { name: '開票の結果' })).toBeVisible();
    await record('result');
    const detail = JSON.stringify(table);
    for (const width of widths) {
      const heights = ['tpl', 'ballot', 'result'].map((s) => table[s]![width]!.stage);
      expect(Math.max(...heights) - Math.min(...heights), `一覧 3 件・幅 ${String(width)}: 高さが動く ${detail}`).toBeLessThanOrEqual(1);
    }
  });

  for (const width of [320, 390, 640, 1280] as const) {
    test(`Given 一覧が 1 件 / When ほかの人が 2 件目を足して「候補にする」が現れる（幅 ${String(width)}）/ Then ひな形の札・「始める」・脇は動かない`, async ({ page, openPeer }) => {
      await page.setViewportSize({ width, height: 800 });
      const url = await openVoteTool(page, NAME_A);
      const topic = (await openPeer('layout-topic')).page;
      await joinTopicTool(topic, url, NAME_B);
      await addTopics(topic, ['甲の話'], 1);
      const top = async (selector: string): Promise<number> => (await page.locator(selector).first().boundingBox())!.y;
      const measure = async (own: boolean): Promise<number[]> => [
        own ? (await openForm(page).getByRole('button', { name: '始める', exact: true }).boundingBox())!.y : (await templateButton(page, 'はい／いいえ').boundingBox())!.y,
        await top('.vote-side'),
      ];
      const before = await measure(false);
      await addTopics(topic, ['乙の話'], 2);
      await expect(importButtonOf(page)).toBeVisible();
      expect(await measure(false), 'ひな形の札と脇が動いた').toEqual(before);

      // 「自分で書く」でも、1 件 → 2 件で「始める」が動かない
      const panel = topic.getByRole('region', { name: 'お題の一覧', exact: true });
      await panel.getByRole('button', { name: /^乙の話/ }).click();
      await panel.getByRole('button', { name: /消す/ }).first().click();
      await expect(importButtonOf(page)).toHaveCount(0);
      await fillOwnOptions(page, ['そば', 'カレー']);
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      const ownBefore = await measure(true);
      await addTopics(topic, ['乙の話'], 2);
      await expect(importButtonOf(page)).toBeVisible();
      expect(await measure(true), '「始める」と脇が動いた').toEqual(ownBefore);
    });
  }

  for (const [width, scale] of [[320, '100%'], [390, '100%'], [640, '100%'], [390, '200%']] as const) {
    test(`Given 入口にフォーカス / When 一覧が 2 件 → 1 件になり一言が出る（幅 ${String(width)}・文字 ${scale}）/ Then 下の並びは動かない`, async ({ page, openPeer }) => {
      await page.setViewportSize({ width, height: 800 });
      const url = await openVoteTool(page, NAME_A);
      const topic = (await openPeer('layout-topic')).page;
      await joinTopicTool(topic, url, NAME_B);
      await page.evaluate((v) => {
        document.documentElement.style.fontSize = v;
      }, scale);
      await addTopics(topic, ['甲の話', '乙の話'], 2);
      await importButtonOf(page).focus();
      const measure = async (): Promise<number[]> => [
        (await page.locator('.vote-tabs').boundingBox())!.y,
        (await templateButton(page, 'はい／いいえ').boundingBox())!.y,
        (await page.locator('.vote-side').boundingBox())!.y,
      ];
      const before = await measure();
      const panel = topic.getByRole('region', { name: 'お題の一覧', exact: true });
      await panel.getByRole('button', { name: /^乙の話/ }).click();
      await panel.getByRole('button', { name: /消す/ }).first().click();
      await expect(page.getByText('お題が 2 件未満になりました', { exact: true })).toBeVisible();
      expect(await measure(), '一言が出て下の並びが動いた').toEqual(before);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    });
  }

  test('Given 一覧が 2 件 / When 入口と始め方の切り替えが 2 段に積まれる幅で開く / Then 押す面どうしが 4px 以上空く', async ({ page, openPeer }) => {
    const url = await openVoteTool(page, NAME_A);
    const topic = (await openPeer('layout-topic')).page;
    await joinTopicTool(topic, url, NAME_B);
    await addTopics(topic, ['甲の話', '乙の話'], 2);
    await expect(importButtonOf(page)).toBeVisible();
    for (const width of [320, 390, 640]) {
      await page.setViewportSize({ width, height: 800 });
      const button = (await importButtonOf(page).boundingBox())!;
      const tabs = (await page.locator('.vote-tabs').boundingBox())!;
      expect(tabs.y - (button.y + button.height), `幅 ${String(width)}: 入口と切り替えの間`).toBeGreaterThanOrEqual(4 - 0.5);
    }
  });

  test('Given 時間割へのリンクにフォーカス / When ほかの人が戻して 1 つも結べなくなる / Then 「戻す」へ移る（body に落ちない）', async ({ page, openPeer }) => {
    const url = await openVoteTool(page, NAME_A);
    const topic = (await openPeer('layout-topic')).page;
    await joinTopicTool(topic, url, NAME_B);
    const other = (await openPeer('layout-presser')).page;
    await joinVoteTool(other, url, 'lay-c');
    await addTopics(topic, ['甲の話', '乙の話'], 2);
    await importButtonOf(page).click();
    await openForm(page).getByRole('button', { name: '始める', exact: true }).click();
    await page.getByRole('button', { name: '甲の話に 1 票足す', exact: true }).click();
    await page.getByRole('button', { name: '入れる', exact: true }).click();
    await expect(doneBadge(page)).toBeVisible();
    await page.getByRole('button', { name: '開票する', exact: true }).click();
    await applyButtonOf(page).click();
    const agenda = page.getByRole('link', { name: '進行タイマーで時間割を作る', exact: true });
    await agenda.focus();
    const panel = topic.getByRole('region', { name: 'お題の一覧', exact: true });
    for (const [i, title] of ['甲の話', '乙の話'].entries()) {
      await panel.getByRole('button', { name: new RegExp(`^${title}`) }).click();
      await panel.getByRole('button', { name: /消す/ }).first().click();
      await expect(panel.locator('.topic-list-title')).toHaveCount(1 - i);
    }
    await applyButtonOf(other).click();
    await expect(page.getByText('順は変えていません', { exact: false })).toBeVisible();
    await expect(applyButtonOf(page)).toBeFocused();
  });

  test('Given お題の一覧を候補にした持ち票 / When 入れた後 → 開票 → 戻した後 / Then 64rem 未満も高さの差は 48px まで・「戻す」と「新しく始める」は戻しても動かない', async ({ page, openPeer }) => {
    test.setTimeout(600_000);
    const url = await openVoteTool(page, NAME_A);
    const topic = (await openPeer('layout-topic')).page;
    await joinTopicTool(topic, url, NAME_B);
    // 3 件で測る。持ち票は入れる画面の行が開票の行より高く、候補が増えるほど開票の板が低くなる（一覧を使わない持ち票でも同じ）。
    // ここで見るのは「戻す」のまとまりが板を伸ばさないこと。
    // 測ったのは短い名前の 3 件だけ。候補 2 件や長い名前では、開票の方が高くなる側にも 48px を超える（実測で最大 88px）。
    // この試験はそれを保証しない
    await addTopics(topic, FIVE.slice(0, 3), 3);
    await importButtonOf(page).click();
    await openForm(page).getByRole('button', { name: '始める', exact: true }).click();
    const table: Record<string, Record<number, Snap>> = {};
    const spots: Record<string, Record<number, number[]>> = {};
    const record = async (key: string): Promise<void> => {
      table[key] = {};
      spots[key] = {};
      for (const width of HEIGHT_WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        await page.mouse.move(0, 0);
        table[key]![width] = await settledSnap(page);
        if (key === 'result' || key === 'applied') spots[key]![width] = await applySpots(page);
      }
    };
    await page.getByRole('button', { name: `${FIVE[0]}に 1 票足す`, exact: true }).click();
    await page.getByRole('button', { name: '入れる', exact: true }).click();
    await expect(doneBadge(page)).toBeVisible();
    await record('voted');
    await page.getByRole('button', { name: '開票する', exact: true }).click();
    await expect(page.getByRole('list', { name: '開票の結果' })).toBeVisible();
    await record('result');
    await applyButtonOf(page).click();
    await expect(page.getByText('お題の一覧をこの順にしました', { exact: true })).toBeVisible();
    await record('applied');
    const detail = JSON.stringify(Object.fromEntries(Object.entries(table).map(([k, v]) => [k, Object.fromEntries(Object.entries(v).map(([w, x]) => [w, x.stage]))])));
    for (const width of HEIGHT_WIDTHS) {
      const heights = ['voted', 'result', 'applied'].map((k) => table[k]![width]!.stage);
      expect(Math.max(...heights) - Math.min(...heights), `幅 ${String(width)}: 段階の間の高さの差 ${detail}`).toBeLessThanOrEqual(width >= WIDE ? 1 : 48);
      expect(spots.applied![width], `幅 ${String(width)}: 戻した後に「戻す」「新しく始める」が動いた`).toEqual(spots.result![width]);
    }
  });

  for (const scale of ['100%', '200%'] as const) {
    test(`Given 入れない候補が 2 件（名前は 30 字）の開票・文字 ${scale} / When ほかの人が「戻す」を押す / Then 「戻す」も「新しく始める」も動かず、件数が見える`, async ({ page, openPeer }) => {
      test.setTimeout(600_000);
      const url = await openVoteTool(page, NAME_A);
      const topic = (await openPeer('layout-topic')).page;
      await joinTopicTool(topic, url, NAME_B);
      const other = (await openPeer('layout-presser')).page;
      await joinVoteTool(other, url, 'lay-c');
      await addTopics(topic, ['甲の話', '乙の話'], 2);
      await importButtonOf(page).click();
      for (const [i, name] of ['手で足した長い名前の候補その一を三十字まで書いたもの', '手で足した長い名前の候補その二を三十字まで書いたもの'].entries()) {
        await openForm(page).getByRole('button', { name: '候補を足す', exact: true }).click();
        await openForm(page).getByRole('textbox', { name: `候補 ${String(i + 3)}`, exact: true }).fill(name.padEnd(30, 'あ'));
      }
      await openForm(page).getByRole('button', { name: '始める', exact: true }).click();
      await page.getByRole('button', { name: '甲の話に 1 票足す', exact: true }).click();
      await page.getByRole('button', { name: '入れる', exact: true }).click();
      await expect(doneBadge(page)).toBeVisible();
      await page.getByRole('button', { name: '開票する', exact: true }).click();
      await expect(applyButtonOf(other)).toBeVisible();
      await page.evaluate((v) => {
        document.documentElement.style.fontSize = v;
      }, scale);
      const widths = [320, 390, 480, 640, 768, 1280, 1920] as const;
      const measure = async (): Promise<Record<number, number[]>> => {
        const out: Record<number, number[]> = {};
        for (const width of widths) {
          await page.setViewportSize({ width, height: 900 });
          await settledSnap(page);
          out[width] = await applySpots(page);
        }
        return out;
      };
      const before = await measure();
      await applyButtonOf(other).click();
      await expect(page.getByText('お題の一覧をこの順にしました', { exact: true })).toBeVisible();
      expect(await measure(), '「戻す」「新しく始める」が動いた').toEqual(before);
      for (const width of widths) {
        await page.setViewportSize({ width, height: 900 });
        const line = page.locator('.vote-apply-status .vote-apply-skipped');
        await expect(line).toContainText('一覧に無い 2 件: ');
        const box = await line.evaluate((el) => ({ height: el.getBoundingClientRect().height, line: parseFloat(getComputedStyle(el).lineHeight), over: document.documentElement.scrollWidth - innerWidth }));
        expect(box.height, `幅 ${String(width)}: 1 行に収まる`).toBeLessThan(box.line * 1.5);
        expect(box.over, `幅 ${String(width)}: 横に溢れる`).toBeLessThanOrEqual(0);
        // 切れても意味が逆にならない（先頭の「一覧に無い」が行の右端より手前に収まる）。文字 100% では件数まで見える
        const hidden = await line.evaluate((el, until) => {
          const range = document.createRange();
          range.setStart(el.firstChild!, 0);
          range.setEnd(el.firstChild!, until.length);
          return range.getBoundingClientRect().right - el.getBoundingClientRect().right;
        }, scale === '100%' ? '一覧に無い 2 件' : '一覧に無い');
        expect(hidden, `幅 ${String(width)}: 切れて読めない`).toBeLessThanOrEqual(0);
        if (scale !== '100%') continue;
        // 名前の頭の 4 字も、「…」の分（1em）を残して見える
        const room = await line.evaluate((el) => {
          const text = el.firstChild!;
          const start = text.textContent!.indexOf(': ') + 2;
          const range = document.createRange();
          range.setStart(text, start);
          range.setEnd(text, start + 4);
          return el.getBoundingClientRect().right - parseFloat(getComputedStyle(el).fontSize) - range.getBoundingClientRect().right;
        });
        expect(room, `幅 ${String(width)}: 名前が 4 字見えない`).toBeGreaterThanOrEqual(0);
      }
    });
  }

  test('Given 2 人のルーム / When 候補 2・5・10 を自分で書いて 作る（候補を入れた画面）→ 投票中 → 選んだ → 入れた後 → 開票 と進む / Then 幅 64rem 以上は高さが同じ・最初の行と帯の位置が揃い、64rem 未満は空白を作らず差が 48px 以内', async ({ page, openPeer }) => {
    test.setTimeout(600_000);
    await twoPersonRoom(page, openPeer, 'layout-peer-heights');
    const table: Record<string, Record<number, Snap>> = {};
    const record = async (key: string): Promise<void> => {
      table[key] = {};
      for (const width of HEIGHT_WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        await page.mouse.move(0, 0);
        table[key]![width] = await settledSnap(page);
      }
    };

    await record('tpl');
    // 候補 10 個は、すべて 15〜20 字・問いもふだんの長さ（長い名前が 1 つだけの形は偽の緑になる）
    for (const [n, options] of [['2', TWO], ['5', FIVE], ['10', TEN_LONG]] as const) {
      const q = NORMAL_QUESTION;
      await openForm(page).getByLabel('問い', { exact: true }).fill(q);
      await fillOwnOptions(page, options);
      await record(`${n}:own`);
      await openForm(page).getByRole('button', { name: '始める', exact: true }).click();
      await expect(pollRegion(page, q)).toBeVisible();
      await record(`${n}:ballot`);
      await choiceRadio(page, q, options[1]!).check();
      await record(`${n}:select`);
      await page.getByRole('button', { name: '入れる', exact: true }).click();
      await expect(doneBadge(page)).toBeVisible();
      await record(`${n}:voted`);
      await page.getByRole('button', { name: '開票する', exact: true }).click();
      await expect(page.getByRole('list', { name: '開票の結果' })).toBeVisible();
      await record(`${n}:result`);
      await page.getByRole('button', { name: '新しく始める', exact: true }).click();
    }

    const detail = JSON.stringify(table);
    const spread = (values: readonly number[]): number => Math.max(...values) - Math.min(...values);
    const stages = ['own', 'ballot', 'select', 'voted', 'result'] as const;
    for (const width of HEIGHT_WIDTHS) {
      for (const key of Object.keys(table)) {
        expect(table[key]![width]!.overflowX, `幅 ${String(width)}・${key}: 横に溢れる`).toBeLessThanOrEqual(0);
      }
      for (const n of ['2', '5', '10']) {
        const snaps = stages.map((s) => table[`${n}:${s}`]![width]!);
        // 高さの約束は、投票中 → 選んだ → 入れた後 → 開票の間の話。作る（候補を入れた画面）は中身に合わせて板が伸びてよい（#765 の 4 回目。ひな形の画面だけ、広い幅で同じ高さを保つ）
        const heights = snaps.slice(1).map((x) => x.stage);
        // 64rem 未満は、作る（候補を入れた画面）も比べる（#765 の 5 回目。候補の欄の行を投票中の行に揃えた）
        const allHeights = snaps.map((x) => x.stage);
        // 最初の行は、投票中 → 開票の間で同じ高さから始まる（2px）。作る段階は問いの欄と切り替えが上にあるので、最初の行の位置は同じにならない
        const voting = snaps.slice(1);
        expect(spread(voting.map((x) => x.firstRow!)), `幅 ${String(width)}・候補 ${n}: 最初の行の位置がずれる ${detail}`).toBeLessThanOrEqual(2);
        // 64rem 未満: 最後の行から下の操作の帯までの空きは 24px 以内（人工の下限で空白を作らない）。64rem 以上は高さを固定するので空きは候補の数で変わる
        if (width < WIDE) {
          for (const [i, x] of snaps.entries()) {
            expect(x.gap!, `幅 ${String(width)}・候補 ${n}・${stages[i]!}: 最後の行と帯の間が空きすぎる ${detail}`).toBeLessThanOrEqual(24);
          }
        }
        if (width >= WIDE) {
          // 64rem 以上: 投票中 → 開票（と、作るのひな形の画面）は同じ高さ（1px）。投票中 → 開票の帯の位置も揃う
          // ひな形の画面も、全幅で比べる（1024〜1110 の枠が狭い広い幅でも、投票中と同じ 768px。#765 の 5 回目で戻した）
          const withTemplate = [...heights, table.tpl![width]!.stage];
          expect(spread(withTemplate), `幅 ${String(width)}・候補 ${n}: 高さが動く ${detail}`).toBeLessThanOrEqual(1);
          expect(spread(voting.map((x) => x.foot!)), `幅 ${String(width)}・候補 ${n}: 帯の位置が動く ${detail}`).toBeLessThanOrEqual(2);
          // 広い板の高さの基準は 41rem（656px。枠が狭い広い幅は 48rem = 768px）。候補の一覧の下に大きな空きを作らない（#765 の 3・4 回目）
          if (width >= 1120) expect(heights[0]!, `幅 ${String(width)}・候補 ${n}: 板が 41rem を超える ${detail}`).toBeLessThanOrEqual(657);
          else expect(heights[0]!, `幅 ${String(width)}・候補 ${n}: 板が 48rem を超える ${detail}`).toBeLessThanOrEqual(769);
        } else {
          expect(spread(allHeights), `幅 ${String(width)}・候補 ${n}: 作る → 投票中 → 開票の差が 48px を超える ${detail}`).toBeLessThanOrEqual(48);
        }
      }
    }
  });

  test('Given 文字 200% で脇が板の下へ回る幅（1024〜1792）/ When 候補 2・10 で 投票中 → 選んだ → 入れた後 → 開票 と進む / Then 板と脇の箱の高さの差が 48px 以内（64rem 未満と同じ約束）', async ({ page, openPeer }) => {
    test.setTimeout(600_000);
    await twoPersonRoom(page, openPeer, 'layout-peer-text200');
    const setScale = async (): Promise<void> => {
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%';
      });
    };
    const widths = [1024, 1100, 1280, 1792] as const;
    const table: Record<string, Record<number, Snap>> = {};
    const record = async (key: string): Promise<void> => {
      table[key] = {};
      for (const width of widths) {
        await page.setViewportSize({ width, height: 900 });
        await setScale();
        await page.mouse.move(0, 0);
        table[key]![width] = await settledSnap(page);
      }
    };
    for (const [n, options] of [['2', TWO], ['10', TEN_LONG]] as const) {
      await openForm(page).getByLabel('問い', { exact: true }).fill(NORMAL_QUESTION);
      await fillOwnOptions(page, options);
      await openForm(page).getByRole('button', { name: '始める', exact: true }).click();
      await expect(pollRegion(page, NORMAL_QUESTION)).toBeVisible();
      await record(`${n}:ballot`);
      await choiceRadio(page, NORMAL_QUESTION, options[1]!).check();
      await record(`${n}:select`);
      await page.getByRole('button', { name: '入れる', exact: true }).click();
      await expect(doneBadge(page)).toBeVisible();
      await record(`${n}:voted`);
      await page.getByRole('button', { name: '開票する', exact: true }).click();
      await expect(page.getByRole('list', { name: '開票の結果' })).toBeVisible();
      await record(`${n}:result`);
      await page.getByRole('button', { name: '新しく始める', exact: true }).click();
    }
    const detail = JSON.stringify(table);
    for (const width of widths) {
      for (const n of ['2', '10']) {
        const heights = ['ballot', 'select', 'voted', 'result'].map((s) => table[`${n}:${s}`]![width]!.stage);
        expect(Math.max(...heights) - Math.min(...heights), `文字 200%・幅 ${String(width)}・候補 ${n}: 段階の間の差が 48px を超える ${detail}`).toBeLessThanOrEqual(48);
      }
    }
  });

  test('Given 幅 320 の開票 / When 票数と割合を測る / Then 数と割合が同じ行にあり、候補 10 でも横に溢れない', async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 320, height: 900 });
    await openVoteTool(page, NAME_A);
    const q = 'ランチはどこにする？';
    await openPoll(page, { question: q, options: TEN });
    await expect(pollRegion(page, q)).toBeVisible();
    await choiceRadio(page, q, TEN[0]).check();
    await page.getByRole('button', { name: '入れる', exact: true }).click();
    await page.getByRole('button', { name: '開票する', exact: true }).click();
    await expect(page.getByRole('list', { name: '開票の結果' })).toBeVisible();
    const misaligned = await page.evaluate(() => [...document.querySelectorAll('.vote-row[data-result]')].flatMap((row) => {
      const n = row.querySelector('.vote-count-n')!.getBoundingClientRect();
      const pct = row.querySelector('.vote-pct')!.getBoundingClientRect();
      // 同じ行: 数と割合の縦の範囲が重なる
      return n.bottom <= pct.top || pct.bottom <= n.top ? [(row.textContent ?? '').slice(0, 10)] : [];
    }));
    expect(misaligned, '票数と割合が別の行に回っている').toEqual([]);
    expect((await settledSnap(page)).overflowX).toBeLessThanOrEqual(0);
  });
});

test.describe('投票の板は幅いっぱいを使い、どの幅でも横に溢れず押せる', () => {
  test('Given 2 人のルーム / When 作る（ひな形・自分で書く）・選んだ・入れた後・開票を 5 つの幅で開く / Then 横に溢れず、押せる操作は 44px 以上で重ならない', async ({ page, openPeer }) => {
    test.setTimeout(240_000);
    await twoPersonRoom(page, openPeer, 'layout-peer-widths');

    // 作る（ひな形）・自分で書く
    await expectScreenAcrossWidths(page, '投票・作る（ひな形）', 10);
    await page.getByRole('radio', { name: '自分で書く', exact: true }).check();
    await expectScreenAcrossWidths(page, '投票・作る（自分で書く）', 8);
    await page.getByRole('radio', { name: 'ひな形で始める', exact: true }).check();

    // 投票中（10 個・2 行の候補を含む）→ 選んだ → 入れた後 → 開票
    const q = 'ランチはどこにする？';
    await openPoll(page, { question: q, options: TEN });
    await expect(pollRegion(page, q)).toBeVisible();
    await expectScreenAcrossWidths(page, '投票・投票中', 6);
    await expectRowsTappable(page, '投票・投票中');
    await choiceRadio(page, q, TEN[6]).check();
    await expectScreenAcrossWidths(page, '投票・選んだ', 6);
    await expectRowsTappable(page, '投票・選んだ');
    await page.getByRole('button', { name: '入れる', exact: true }).click();
    await expect(doneBadge(page)).toBeVisible();
    await expectScreenAcrossWidths(page, '投票・入れた後', 6);
    await expectRowsTappable(page, '投票・入れた後');
    await page.getByRole('button', { name: '開票する', exact: true }).click();
    await expect(page.getByRole('list', { name: '開票の結果' })).toBeVisible();
    await expectScreenAcrossWidths(page, '投票・開票', 4);
  });

  test('Given 文字を 200% にした / When 作る・投票中・開票を幅 390 と 1280 で開く / Then 横に溢れない', async ({ page }) => {
    test.setTimeout(180_000);
    await openVoteTool(page, NAME_A);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    const noOverflow = async (label: string): Promise<void> => {
      for (const width of [390, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), { message: `${label}（${String(width)}・文字 200%）: 横に溢れる` }).toBe(true);
      }
    };
    await noOverflow('作る');
    const q = 'ランチはどこにする？';
    await openPoll(page, { question: q, options: TEN });
    await expect(pollRegion(page, q)).toBeVisible();
    await noOverflow('投票中');
    await choiceRadio(page, q, TEN[6]).check();
    await page.getByRole('button', { name: '入れる', exact: true }).click();
    await expect(doneBadge(page)).toBeVisible();
    await noOverflow('入れた後');
    await page.getByRole('button', { name: '開票する', exact: true }).click();
    await expect(page.getByRole('list', { name: '開票の結果' })).toBeVisible();
    await noOverflow('開票');
  });
});

test.describe('投票の板の字は AA のコントラストを満たす', () => {
  test('Given 作る・選んだ・入れた後・開票 / When 全部の文字を測る / Then AA を満たし、象牙の札の上の灰色の字と、卓の上の金の字がいちばん薄い組として測られる', async ({ page, openPeer }) => {
    test.setTimeout(180_000);
    await twoPersonRoom(page, openPeer, 'layout-peer-contrast');
    const [coal, coalSoft, sheen, ivory, shade, gold] = await resolveColors(page, ['--coal', '--coal-soft', '--card-sheen', '--ivory', '--card-shade', '--gold-bright']);
    const cardGround = `rgba(0, 0, 0, 0) + linear-gradient(170deg, ${sheen} 0%, ${ivory} 70%, ${shade} 100%)`;

    const form = await scanContrast(page, 10);
    expectReadable(form, 8, []);

    const q = '次のスプリントで先に取り組むのはどれ？';
    await openPoll(page, { question: q, options: FIVE });
    await expect(pollRegion(page, q)).toBeVisible();
    await choiceRadio(page, q, '検索を速く').check();
    const selected = await scanContrast(page, 10);
    expectReadable(selected, 8, [pairKey(coal!, cardGround), pairKey(coalSoft!, cardGround)]);

    await page.getByRole('button', { name: '入れる', exact: true }).click();
    await expect(doneBadge(page)).toBeVisible();
    const voted = await scanContrast(page, 10);
    expectReadable(voted, 8, [pairKey(coal!, cardGround)]);

    await page.getByRole('button', { name: '開票する', exact: true }).click();
    await expect(page.getByRole('list', { name: '開票の結果' })).toBeVisible();
    const result = await scanContrast(page, 10);
    expectReadable(result, 8, [pairKey(coal!, cardGround), pairKey(coalSoft!, cardGround)]);
    // 卓の上の金の字（「入れた人」の数・段階の札）も測られている
    expect([...result.pairs].some((p) => p.startsWith(`${gold!} on `)), `卓の上の金の字（${gold!}）を測っていない`).toBe(true);
  });
});

test.describe('投票の候補はキーボードで選べ、状態が色以外でも読める', () => {
  test('Given 投票中 / When 矢印で選び、Space で入れ、選び直す / Then 名前は候補の字・状態は補足と一言で読め、フォーカスの輪は選んだ縁と別の破線で、見出しは h1 → h2', async ({ page, openPeer }) => {
    test.setTimeout(120_000);
    await twoPersonRoom(page, openPeer, 'layout-peer-keyboard');
    const q = 'どれにする';
    await openPoll(page, { question: q, options: ['あ案', 'い案', 'う案'] });
    await expect(pollRegion(page, q)).toBeVisible();

    // 見出しの階層（h1 投票 → h2 問い）と、候補の群の名前
    await expect(page.getByRole('heading', { level: 1, name: '投票', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: q, exact: true })).toBeVisible();
    await expect(page.getByRole('group', { name: '1 つ選んで「入れる」を押してください' })).toBeVisible();

    // 最初の一言と、押せない「入れる」
    const status = pollRegion(page, q).getByRole('status');
    await expect(status).toHaveText('候補を押して選びます');
    await expect(page.getByRole('button', { name: '入れる', exact: true })).toBeDisabled();

    // 矢印で選ぶ（ネイティブのラジオ）。選んだ行の補足は「選んだ」
    await choiceRadio(page, q, 'あ案').focus();
    await page.keyboard.press('ArrowDown');
    await expect(choiceRadio(page, q, 'い案')).toBeChecked();
    await expect(choiceRadio(page, q, 'い案')).toHaveAccessibleDescription('選んだ');
    await expect(choiceRadio(page, q, 'あ案')).not.toBeChecked();
    await expect(status).toHaveText('「入れる」を押すまで票になりません');

    // フォーカスの輪: 選んだ縁（金の影）と別の、外へ離した破線（強制カラーでも残る outline）
    const ring = await choiceRadio(page, q, 'い案').evaluate((input) => {
      const row = input.closest('label')!;
      const s = getComputedStyle(row);
      return { style: s.outlineStyle, width: parseFloat(s.outlineWidth), offset: parseFloat(s.outlineOffset) };
    });
    expect(ring.style).toBe('dashed');
    expect(ring.width).toBeGreaterThanOrEqual(3);
    expect(ring.offset).toBeGreaterThanOrEqual(3);

    // Space で入れる（ボタンへ Tab で移る）
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: '入れる', exact: true })).toBeFocused();
    await page.keyboard.press('Space');
    await expect(doneBadge(page)).toHaveText('入れました');
    await expect(choiceRadio(page, q, 'い案')).toHaveAccessibleDescription('あなたの票');

    // 選び直すと「まだ前の票」の知らせと「入れ直す」。元に戻すと「入れました」へ戻る
    await choiceRadio(page, q, 'い案').focus();
    await page.keyboard.press('ArrowDown');
    await expect(status).toHaveText('「入れ直す」を押すまで前の票です');
    await expect(choiceRadio(page, q, 'う案')).toHaveAccessibleDescription('選んだ');
    await expect(page.getByRole('button', { name: '入れ直す', exact: true })).toBeEnabled();
    await expect(doneBadge(page)).toHaveCount(0);
    await page.keyboard.press('ArrowUp');
    await expect(doneBadge(page)).toBeVisible();
  });
});

/** 帯の伸びた長さ（枠の内側に対する割合）と、帯に掛かっている移り変わりの長さ（ms）。 */
async function barState(page: Page): Promise<{ ratios: number[]; durations: number[] }> {
  // 描いた 2 コマ後に測る（開いた最初の 1 コマは「伸びる前の姿」で、移り変わりはその次のコマから掛かる）
  return page.evaluate(() => new Promise<{ ratios: number[]; durations: number[] }>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      resolve({
        ratios: [...document.querySelectorAll('.vote-bar')].map((bar) => {
          const fill = bar.querySelector('.vote-bar-fill')!;
          return fill.getBoundingClientRect().width / (bar.getBoundingClientRect().width - 2);
        }),
        durations: document.getAnimations().flatMap((a) => (a instanceof CSSTransition && (a.transitionProperty === 'width' || a.transitionProperty === 'inline-size') ? [Number(a.effect?.getTiming().duration ?? 0)] : [])),
      });
    }));
  }));
}

/** 2 人のルームで同じ候補に入れて開票する（開いた直後の帯の様子を測るため、開票の直後に返す）。 */
async function openResult(page: Page, openPeer: (label: string) => Promise<{ page: Page }>, label: string, reduced: boolean): Promise<void> {
  if (reduced) await page.emulateMedia({ reducedMotion: 'reduce' });
  const b = await twoPersonRoom(page, openPeer, label);
  if (reduced) await b.emulateMedia({ reducedMotion: 'reduce' });
  const q = 'どちらにする';
  await openPoll(page, { question: q, options: ['あ案', 'い案'] });
  await expect(pollRegion(b, q)).toBeVisible();
  await castVote(page, q, 'あ案');
  await castVote(b, q, 'あ案');
  await page.getByRole('button', { name: '開票する', exact: true }).click();
  await expect(page.getByRole('list', { name: '開票の結果' })).toBeVisible();
}

test.describe('投票の結果の帯は、開票で伸びる。動きを減らす設定では最終の長さで出る', () => {
  test('Given 動きを設定で減らしていない / When 開票する / Then 帯が 0 から割合まで伸びる移り変わりが掛かり、最後は割合の長さになる', async ({ page, openPeer }) => {
    test.setTimeout(120_000);
    await openResult(page, openPeer, 'layout-peer-grow', false);
    // 開いた直後: 移り変わりが掛かっていて、長さは最終に届いていない
    const first = await barState(page);
    expect(first.durations.length, '帯の長さに移り変わりが掛かっていない').toBeGreaterThan(0);
    expect(Math.max(...first.durations)).toBeGreaterThanOrEqual(300);
    expect(first.ratios[0]!, '開いた直後から最終の長さになっている').toBeLessThan(0.98);
    // 伸び切る
    await expect.poll(async () => (await barState(page)).ratios[0]!, { timeout: 5_000 }).toBeGreaterThan(0.98);
    expect((await barState(page)).ratios[1]!).toBeLessThan(0.02);
  });

  test('Given 動きを減らす設定で 2 人とも同じ候補に入れた / When 開票する / Then 帯は移り変わりを持たず最終の長さ（100% と 0）ですぐ出て、数と割合が字で読める', async ({ page, openPeer }) => {
    test.setTimeout(120_000);
    await openResult(page, openPeer, 'layout-peer-motion', true);
    // 描いた 2 コマ後: 長さの移り変わりは 1ms 未満（共通の部品層が止める）で、最終の長さ
    const state = await barState(page);
    expect(Math.max(0, ...state.durations), '動きを減らす設定でも帯が伸びる移り変わりが掛かっている').toBeLessThan(1);
    // 通常の移り変わり（600ms）の半分に満たない間に、最終の長さになる（1 コマ目は伸びる前の姿なので、数コマ待つ）
    await expect.poll(async () => (await barState(page)).ratios[0]!, { timeout: 250 }).toBeGreaterThan(0.98);
    expect(state.ratios[1]!).toBeLessThan(0.02);
    await expect(tallyItem(page, 'あ案')).toContainText('100%');
    await expect(tallyItem(page, 'い案')).toContainText('0%');
  });
});

test.describe('投票の板は、色だけに頼らず（強制カラー）・文字を大きくしても崩れない', () => {
  test('Given 強制カラー / When 選んだ行・作るの切り替え・選び方の切り替えを見る / Then 選んだ側だけに、見える線（透明でない縁）が付く', async ({ page }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ forcedColors: 'active' });
    await page.setViewportSize({ width: 1280, height: 900 });
    await openVoteTool(page, NAME_A);
    const line = (selector: string, pseudo: string | null, side: 'top' | 'bottom'): Promise<{ width: number; visible: boolean }> =>
      page.locator(selector).first().evaluate((el, [p, s]) => {
        const css = getComputedStyle(el, p);
        const width = parseFloat(s === 'top' ? css.borderTopWidth : css.borderBottomWidth);
        const color = s === 'top' ? css.borderTopColor : css.borderBottomColor;
        const style = s === 'top' ? css.borderTopStyle : css.borderBottomStyle;
        return { width: style === 'none' ? 0 : width, visible: !/rgba\(\s*\d+,\s*\d+,\s*\d+,\s*0\s*\)|transparent/.test(color) };
      }, [pseudo, side] as const);

    // 作る: 切り替え（ひな形で始める が選ばれている）。選ばれた側の下線は見え、選ばれていない側には線が無い
    const tabOn = await line('.vote-tab:has(> .vote-native:checked) > span', null, 'bottom');
    const tabOff = await line('.vote-tab:has(> .vote-native:not(:checked)) > span', null, 'bottom');
    expect(tabOn.width, '選んだ切り替えの下線').toBeGreaterThanOrEqual(3);
    expect(tabOn.visible, '強制カラーで選んだ切り替えの線が透明').toBe(true);
    expect(tabOff.width, '選んでいない切り替えに線がある').toBe(0);

    // 選び方（1 つ選ぶ・いくつでも選ぶ）
    const segOn = await line('.vote-seg .vote-choice:has(> .vote-native:checked)', null, 'bottom');
    const segOff = await line('.vote-seg .vote-choice:has(> .vote-native:not(:checked))', null, 'bottom');
    expect(segOn.width).toBeGreaterThanOrEqual(3);
    expect(segOn.visible).toBe(true);
    expect(segOff.width).toBe(0);

    // 投票中: 選んだ行の縁（::after）
    const q = '次のスプリントで先に取り組むのはどれ？';
    await openPoll(page, { question: q, options: FIVE });
    await expect(pollRegion(page, q)).toBeVisible();
    await expect(page.locator('.vote-row[data-on="true"]')).toHaveCount(0);
    await choiceRadio(page, q, '検索を速く').check();
    const rowOn = await line('.vote-row[data-on="true"]', '::after', 'top');
    expect(rowOn.width, '選んだ行の縁').toBeGreaterThanOrEqual(2);
    expect(rowOn.visible, '強制カラーで選んだ行の縁が透明').toBe(true);
    const rowOff = await line('.vote-row:not([data-on="true"])', '::after', 'top');
    expect(rowOff.width, '選んでいない行に縁がある').toBe(0);
  });

  test('Given 開票 / When 結果の行へ指を載せる / Then 押せる見た目（影・縁・位置）に変わらない。投票中の行は変わる', async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1280, height: 900 });
    await openVoteTool(page, NAME_A);
    const q = 'ランチ';
    await openPoll(page, { question: q, options: ['あ案', 'い案', 'う案'] });
    await expect(pollRegion(page, q)).toBeVisible();
    const probe = (selector: string) => page.locator(selector).nth(2).evaluate((el) => {
      const css = getComputedStyle(el);
      return `${css.boxShadow}|${css.borderColor}|${css.transform}|${css.backgroundImage}|${css.outlineStyle}`;
    });
    await page.mouse.move(0, 0);
    const before = await probe('.vote-row');
    await page.locator('.vote-row').nth(2).hover();
    await page.waitForTimeout(400);
    expect(await probe('.vote-row'), '投票中の行は、指を載せると変わる').not.toBe(before);

    await choiceRadio(page, q, 'あ案').check();
    await page.getByRole('button', { name: '入れる', exact: true }).click();
    await page.getByRole('button', { name: '開票する', exact: true }).click();
    await expect(page.getByRole('list', { name: '開票の結果' })).toBeVisible();
    await page.mouse.move(0, 0);
    await page.waitForTimeout(400);
    const resultBefore = await probe('.vote-row[data-result]');
    await page.locator('.vote-row[data-result]').nth(2).hover();
    await page.waitForTimeout(400);
    expect(await probe('.vote-row[data-result]'), '結果の行が、指を載せると押せそうに変わる').toBe(resultBefore);
  });

  test('Given 作る画面の「選び方」「見え方」 / When どの幅でも見る / Then 選び方のはじめの 2 つと見え方は等幅で横に並び、選び方の 3 つ目はその下に全幅（390 で横・1280 で縦、の逆転をしない）', async ({ page }) => {
    test.setTimeout(120_000);
    await openVoteTool(page, NAME_A);
    for (const width of [320, 390, 640, 768, 1024, 1280, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await openSideOptions(page);
      const segs = await page.locator('.vote-seg').evaluateAll((els) => els.map((seg) => [...seg.querySelectorAll('.vote-choice')].map((c) => {
        const b = c.getBoundingClientRect();
        return { top: b.top, left: b.left, width: b.width };
      })));
      expect(segs.length, `幅 ${String(width)}: 選び方と見え方`).toBe(2);
      // 選び方は 3 つ（持ち票は 2 段目に全幅・#423）、見え方は 2 つ
      const [kind, visibility] = segs as [typeof segs[number], typeof segs[number]];
      expect(kind, `幅 ${String(width)}: 選び方`).toHaveLength(3);
      expect(visibility, `幅 ${String(width)}: 見え方`).toHaveLength(2);
      expect(kind[2]!.top, `幅 ${String(width)}: 3 つ目は下の段`).toBeGreaterThan(kind[0]!.top + 20);
      expect(Math.abs(kind[2]!.left - kind[0]!.left), `幅 ${String(width)}: 3 つ目は左端から`).toBeLessThanOrEqual(2);
      expect(Math.abs(kind[2]!.width - (kind[0]!.width + kind[1]!.width)), `幅 ${String(width)}: 3 つ目は全幅`).toBeLessThanOrEqual(4);
      for (const pair of [kind.slice(0, 2), visibility]) {
        expect(Math.abs(pair[0]!.top - pair[1]!.top), `幅 ${String(width)}: 二択が縦に積まれている`).toBeLessThanOrEqual(2);
        expect(pair[1]!.left, `幅 ${String(width)}`).toBeGreaterThan(pair[0]!.left + 40);
        expect(Math.abs(pair[0]!.width - pair[1]!.width), `幅 ${String(width)}: 二択が等幅でない`).toBeLessThanOrEqual(2);
      }
    }
  });

  test('Given 文字を 200% にした / When 投票中・入れた後・開票を幅 390・768・1280 で見る / Then 行の中の印・状態の字が行からはみ出さない', async ({ page }) => {
    test.setTimeout(180_000);
    await openVoteTool(page, NAME_A);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    const q = 'ランチはどこにする？';
    const noSpill = async (label: string): Promise<void> => {
      for (const width of [390, 768, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        await page.waitForTimeout(150);
        const spills = await page.evaluate(() => [...document.querySelectorAll('.vote-row')].flatMap((row) => {
          const r = row.getBoundingClientRect();
          return [...row.querySelectorAll('.vote-seal, .vote-state, .vote-badge, .vote-count-n, .vote-pct')].flatMap((child) => {
            const b = child.getBoundingClientRect();
            return b.width > 0 && (b.right > r.right + 1 || b.left < r.left - 1) ? [`${child.className} ${(row.textContent ?? '').slice(0, 8)}`] : [];
          });
        }));
        expect(spills, `${label}（${String(width)}・文字 200%）: 行から印や字がはみ出す`).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${label}（${String(width)}）: 横に溢れる`).toBe(true);
      }
    };
    await openPoll(page, { question: q, options: TEN });
    await expect(pollRegion(page, q)).toBeVisible();
    await choiceRadio(page, q, TEN[6]).check();
    await noSpill('選んだ');
    await page.getByRole('button', { name: '入れる', exact: true }).click();
    await expect(doneBadge(page)).toBeVisible();
    await noSpill('入れた後');
    await page.getByRole('button', { name: '開票する', exact: true }).click();
    await expect(page.getByRole('list', { name: '開票の結果' })).toBeVisible();
    await noSpill('開票');
  });

  test('Given 問いの欄にひな形のまま Enter を押す / When ひな形の札を選んでいない / Then 案内の一言が出る', async ({ page }) => {
    await openVoteTool(page, NAME_A);
    const form = openForm(page);
    await form.getByLabel('問い', { exact: true }).fill('ランチ');
    await form.getByLabel('問い', { exact: true }).press('Enter');
    await expect(form.getByText('ひな形のボタンを押すと始まります', { exact: false })).toBeVisible();
    await expect(form.getByRole('heading', { level: 2, name: '問いを出す' })).toBeVisible();
  });

  test('Given 作る・投票中・開票 / When 操作の字の大きさを測る / Then ボタン・案内・欄・見出しの字は 14px 以上', async ({ page }) => {
    test.setTimeout(120_000);
    const small = async (label: string): Promise<void> => {
      for (const width of [390, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        const found = await page.evaluate(() => [...document.querySelectorAll('.vote-stage button:not(.ui-button), .vote-stage label, .vote-stage summary, .vote-hint, .vote-foot-note, .vote-lead, .vote-legend, .vote-people-note, .vote-tally-names, .vote-pct, .vote-state')].flatMap((el) => {
          const b = el.getBoundingClientRect();
          if (b.width === 0 || b.height === 0 || el.closest('[aria-hidden="true"]') !== null && !el.matches('.vote-legend, .vote-people-note')) return [];
          const px = parseFloat(getComputedStyle(el).fontSize);
          return px < 14 ? [`${el.className || el.tagName} ${String(px)}px`] : [];
        }));
        expect(found, `${label}（${String(width)}）: 14px 未満の操作の字`).toEqual([]);
      }
    };
    await openVoteTool(page, NAME_A);
    await small('作る');
    const q = '次のスプリントで先に取り組むのはどれ？';
    await openPoll(page, { question: q, options: FIVE });
    await expect(pollRegion(page, q)).toBeVisible();
    await small('投票中');
    await choiceRadio(page, q, '検索を速く').check();
    await page.getByRole('button', { name: '入れる', exact: true }).click();
    await page.getByRole('button', { name: '開票する', exact: true }).click();
    await expect(page.getByRole('list', { name: '開票の結果' })).toBeVisible();
    await small('開票');
  });
});

test.describe('投票の脇は、文字を大きくしても字が欠けず、板より広くならない（#765 の 2 回目）', () => {
  test('Given 文字 100%・200% / When 作る・投票中・入れた後・開票を幅 1024・1280・1920 で見る / Then 脇の札の字は欠けず、脇の幅は板の幅以下', async ({ page }) => {
    test.setTimeout(300_000);
    await openVoteTool(page, NAME_A);
    const q = 'ランチはどこにする？';
    /** 脇の二択の札（字が札の内側に収まる＝欠けない）と、脇と板の幅を測る。 */
    const check = async (label: string, withChoices: boolean): Promise<void> => {
      for (const scale of ['100%', '200%']) {
        await page.evaluate((s) => {
          document.documentElement.style.fontSize = s;
        }, scale);
        for (const width of [1024, 1280, 1920]) {
          await page.setViewportSize({ width, height: 900 });
          if (withChoices) await openSideOptions(page);
          await page.waitForTimeout(150);
          const m = await page.evaluate(() => {
            const side = document.querySelector('.vote-side')!.getBoundingClientRect().width;
            const board = document.querySelector('.vote-stage .vote-board')!.getBoundingClientRect().width;
            const clipped = [...document.querySelectorAll('.vote-side .vote-choice')].flatMap((c) =>
              c.scrollWidth > c.clientWidth + 1 ? [`${(c.textContent ?? '').trim()} ${String(c.scrollWidth)}>${String(c.clientWidth)}`] : []);
            return { side, board, clipped };
          });
          const where = `${label}（${String(width)}・文字 ${scale}）`;
          expect(m.clipped, `${where}: 脇の札の字が欠ける`).toEqual([]);
          expect(m.side, `${where}: 脇（${String(m.side)}）が板（${String(m.board)}）より広い`).toBeLessThanOrEqual(m.board);
        }
      }
    };
    await check('作る', true);
    await openPoll(page, { question: q, options: TEN });
    await expect(pollRegion(page, q)).toBeVisible();
    await check('投票中', false);
    await choiceRadio(page, q, TEN[6]).check();
    await page.getByRole('button', { name: '入れる', exact: true }).click();
    await expect(doneBadge(page)).toBeVisible();
    await check('入れた後', false);
    await page.getByRole('button', { name: '開票する', exact: true }).click();
    await expect(page.getByRole('list', { name: '開票の結果' })).toBeVisible();
    await check('開票', false);
  });

  test('Given 「入れる」にフォーカスがある / When Space で押す / Then フォーカスは body に落ちず「入れました」の札へ移り、次の Tab は脇の「開票する」へ進む', async ({ page }) => {
    test.setTimeout(120_000);
    await openVoteTool(page, NAME_A);
    const q = 'どれにする';
    await openPoll(page, { question: q, options: ['あ案', 'い案', 'う案'] });
    await expect(pollRegion(page, q)).toBeVisible();
    await choiceRadio(page, q, 'あ案').check();
    const cast = page.getByRole('button', { name: '入れる', exact: true });
    // 明示の focus() で戻さず、キーボードだけで「入れる」へ着く
    await page.keyboard.press('Tab');
    await expect(cast).toBeFocused();
    await page.keyboard.press('Space');
    await expect(doneBadge(page)).toBeVisible();
    await expect(doneBadge(page)).toBeFocused();
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(false);
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: '開票する', exact: true })).toBeFocused();
  });
});

test.describe('開票の行は三段の強弱で読め、「入れました」は状態の札で、広い幅に大きな空きが無い（#765 の 3 回目）', () => {
  /** 開票（候補 10・自分は最多の A に入れた）の行の測定。 */
  async function measureRows(page: Page) {
    return page.evaluate(() => {
      const box = (el: Element | null) => (el === null ? null : el.getBoundingClientRect());
      const rows = [...document.querySelectorAll('.vote-row[data-result]')];
      const first = rows[0]!;
      const name = first.querySelector('.vote-tally-option')!;
      const count = first.querySelector('.vote-count-n')!;
      const unit = first.querySelector('.vote-count-unit')!;
      const badges = box(first.querySelector('.vote-badges'))!;
      const nameBox = name.getBoundingClientRect();
      const countBox = count.getBoundingClientRect();
      const pcts = rows.map((r) => box(r.querySelector('.vote-pct'))!);
      const nums = rows.map((r) => box(r.querySelector('.vote-num'))!);
      const rowBoxes = rows.map((r) => r.getBoundingClientRect());
      return {
        nameSize: parseFloat(getComputedStyle(name).fontSize),
        countSize: parseFloat(getComputedStyle(count).fontSize),
        unitSize: parseFloat(getComputedStyle(unit).fontSize),
        badgesTop: badges.top,
        nameBottom: nameBox.bottom,
        badgesRight: badges.right,
        numLeft: nums[0]!.left,
        countRight: countBox.right,
        pctLeft: pcts[0]!.left,
        pctWidths: pcts.map((p) => Math.round(p.width * 10) / 10),
        pctRights: pcts.map((p, i) => Math.round((p.right - rowBoxes[i]!.right) * 10) / 10),
        rowOverflow: rows.flatMap((r) => {
          const b = r.getBoundingClientRect();
          return [...r.querySelectorAll('.vote-rowtext *, .vote-num *')].filter((e) => e.getBoundingClientRect().right > b.right + 1).map((e) => e.className);
        }),
      };
    });
  }

  test('Given 開票（候補 10・最多かつ自分の票の行） / When 幅 390・1280・320 で測る / Then 票数は候補名より強く・割合は固定幅の別の列・バッジは候補名の下で、はみ出さない', async ({ page, openPeer }) => {
    test.setTimeout(240_000);
    await twoPersonRoom(page, openPeer, 'layout-peer-rows');
    const q = 'ランチはどこにする？';
    await openPoll(page, { question: q, options: TEN });
    await expect(pollRegion(page, q)).toBeVisible();
    await choiceRadio(page, q, TEN[0]).check();
    await page.getByRole('button', { name: '入れる', exact: true }).click();
    await expect(doneBadge(page)).toBeVisible();
    await page.getByRole('button', { name: '開票する', exact: true }).click();
    await expect(page.getByRole('list', { name: '開票の結果' })).toBeVisible();
    for (const width of [320, 390, 1024, 1280, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await settledSnap(page);
      const m = await measureRows(page);
      const where = `幅 ${String(width)}`;
      // 三段の強弱: 票数の数字 > 候補名 > 「票」・割合
      expect(m.countSize, `${where}: 票数の数字が候補名より強くない`).toBeGreaterThanOrEqual(m.nameSize * 1.4);
      expect(m.unitSize, `${where}: 「票」が数字より小さくない`).toBeLessThan(m.countSize * 0.7);
      // 左は候補名とその下のバッジ（バッジの上端は候補名の下端以降）。右の票数・割合の列にバッジが食い込まない
      expect(m.badgesTop, `${where}: バッジが候補名の下にない`).toBeGreaterThanOrEqual(m.nameBottom - 1);
      expect(m.badgesRight, `${where}: バッジが票数の列に食い込む`).toBeLessThanOrEqual(m.numLeft + 1);
      // 票数と割合の間は 8px 以上（「1票100%」と続いて見えない）
      expect(m.pctLeft - m.countRight, `${where}: 票数と割合が詰まっている`).toBeGreaterThanOrEqual(8);
      // 割合の列は固定の幅で、すべての行で同じ位置（票数の桁・割合の桁が違っても動かない）
      expect(new Set(m.pctWidths).size, `${where}: 割合の幅が行ごとに違う ${JSON.stringify(m.pctWidths)}`).toBe(1);
      expect(new Set(m.pctRights).size, `${where}: 割合の右端が行ごとに違う`).toBe(1);
      expect(m.rowOverflow, `${where}: 行の中身が行からはみ出す`).toEqual([]);
    }
  });

  test('Given 入れた後 / When 帯の「入れました」を測る / Then ボタンの高さ（44px）でなく小さな札で、帯の左に寄り、角は丸薬でなく、押せる要素の役割を持たない', async ({ page, openPeer }) => {
    test.setTimeout(240_000);
    await twoPersonRoom(page, openPeer, 'layout-peer-done');
    const q = 'ランチはどこにする？';
    await openPoll(page, { question: q, options: FIVE });
    await expect(pollRegion(page, q)).toBeVisible();
    await choiceRadio(page, q, FIVE[0]).check();
    const cast = page.getByRole('button', { name: '入れる', exact: true });
    const castBox = await cast.boundingBox();
    await cast.click();
    await expect(doneBadge(page)).toBeVisible();
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await settledSnap(page);
      const m = await page.evaluate(() => {
        const done = document.querySelector('.vote-done')!;
        const foot = document.querySelector('.vote-board .vote-foot')!;
        const d = done.getBoundingClientRect();
        const f = foot.getBoundingClientRect();
        const style = getComputedStyle(done);
        return { h: d.height, w: d.width, left: d.left - f.left, footW: f.width, radius: parseFloat(style.borderTopLeftRadius), borderW: parseFloat(style.borderTopWidth), role: done.getAttribute('role'), tag: done.tagName };
      });
      const where = `幅 ${String(width)}`;
      expect(m.h, `${where}: 「入れました」がボタンの高さ`).toBeLessThanOrEqual(40);
      expect(m.h, `${where}: 「入れました」の札が小さすぎる`).toBeGreaterThanOrEqual(24);
      expect(m.w, `${where}: 「入れました」が帯の全幅に伸びている`).toBeLessThan(m.footW * 0.6);
      expect(m.radius, `${where}: 丸薬の形（ボタンに見える）`).toBeLessThan(m.h / 2 - 2);
      expect(m.borderW, `${where}: 太い枠（ボタンに見える）`).toBeLessThan(2);
      expect(m.role, `${where}: 押せる要素の役割を持つ`).toBeNull();
      if (width < 480) expect(m.left, `${where}: 帯の左に寄っていない`).toBeLessThanOrEqual(1);
    }
    expect(castBox?.height ?? 0, '押した「入れる」は大きなボタンだった（札との差を測る前提）').toBeGreaterThanOrEqual(44);
  });

  test('Given 入れた後 / When 幅 390・1100 × 文字 100%・200% で「入れました」の札と、選び直したときのボタンの上端を比べる / Then 札は案内のすぐ下（ボタンと同じ位置）で、上に穴が空かない（差 4px 以内）', async ({ page, openPeer }) => {
    test.setTimeout(240_000);
    await twoPersonRoom(page, openPeer, 'layout-peer-done-gap');
    const q = 'ランチはどこにする？';
    await openPoll(page, { question: q, options: FIVE });
    await expect(pollRegion(page, q)).toBeVisible();
    await choiceRadio(page, q, FIVE[0]).check();
    await page.getByRole('button', { name: '入れる', exact: true }).click();
    await expect(doneBadge(page)).toBeVisible();
    for (const width of [390, 1100]) {
      for (const scale of ['100%', '200%']) {
        await page.setViewportSize({ width, height: 900 });
        await page.evaluate((s) => {
          document.documentElement.style.fontSize = s;
        }, scale);
        await settledSnap(page);
        // 帯の上端からの距離で測る（スクロールの位置に依らない）。帯が縦に積む狭い板は上端、横一列の広い板は縦の中心（札はボタンより小さい）
        const top = (selector: string): Promise<number> =>
          page.evaluate((sel) => {
            const foot = document.querySelector('.vote-board .vote-foot')!;
            const r = document.querySelector(sel)!.getBoundingClientRect();
            const column = getComputedStyle(foot).flexDirection === 'column';
            return (column ? r.top : r.top + r.height / 2) - foot.getBoundingClientRect().top;
          }, selector);
        const doneTop = await top('.vote-board .vote-done');
        // 選び直すと、同じ位置に「入れ直す」のボタンが出る（投票中の「入れる」と同じ帯の中の位置）
        await choiceRadio(page, q, FIVE[1]).check();
        await expect(page.getByRole('button', { name: '入れ直す', exact: true })).toBeVisible();
        const buttonTop = await top('.vote-board .vote-foot > button');
        await choiceRadio(page, q, FIVE[0]).check();
        await expect(doneBadge(page)).toBeVisible();
        expect(Math.abs(doneTop - buttonTop), `幅 ${String(width)}・文字 ${scale}: 札とボタンの上端の差（札 ${String(doneTop)}・ボタン ${String(buttonTop)}）`).toBeLessThanOrEqual(4);
      }
    }
  });

  test('Given 幅 1280 の投票中・開票（候補 10）と入れた人 / When 空きと脇を測る / Then 候補の一覧と下の帯の間の空きは 80px 以内、人数の数字は大きな丸い札、開票後の脇は板より短い', async ({ page, openPeer }) => {
    test.setTimeout(240_000);
    await twoPersonRoom(page, openPeer, 'layout-peer-gap');
    await page.setViewportSize({ width: 1280, height: 900 });
    const q = 'ランチはどこにする？';
    await openPoll(page, { question: q, options: TEN });
    await expect(pollRegion(page, q)).toBeVisible();
    const ballot = await settledSnap(page);
    await choiceRadio(page, q, TEN[0]).check();
    await page.getByRole('button', { name: '入れる', exact: true }).click();
    await expect(doneBadge(page)).toBeVisible();
    const people = await page.evaluate(() => {
      const n = document.querySelector('.vote-people-n')!;
      const b = n.getBoundingClientRect();
      return { size: parseFloat(getComputedStyle(n).fontSize), w: b.width, h: b.height, radius: getComputedStyle(n).borderTopLeftRadius };
    });
    expect(people.size, '人数の数字が小さい').toBeGreaterThanOrEqual(24);
    expect(Math.min(people.w, people.h), '人数の丸い札が小さい').toBeGreaterThanOrEqual(56);
    await page.getByRole('button', { name: '開票する', exact: true }).click();
    await expect(page.getByRole('list', { name: '開票の結果' })).toBeVisible();
    const result = await settledSnap(page);
    expect(ballot.gap!, '投票中: 候補の一覧と下の帯の間が空きすぎる').toBeLessThanOrEqual(80);
    expect(result.gap!, '開票: 候補の一覧と下の帯の間が空きすぎる').toBeLessThanOrEqual(80);
    const heights = await page.evaluate(() => ({
      side: document.querySelector('.vote-side')!.getBoundingClientRect().height,
      board: document.querySelector('.vote-board')!.getBoundingClientRect().height,
      sideTop: document.querySelector('.vote-side')!.getBoundingClientRect().top,
      boardTop: document.querySelector('.vote-board')!.getBoundingClientRect().top,
    }));
    expect(heights.side, '開票後の脇が板と同じ高さに伸びている').toBeLessThan(heights.board - 40);
    expect(Math.abs(heights.sideTop - heights.boardTop), '開票後の脇が上に寄っていない').toBeLessThanOrEqual(1);
  });
});

test.describe('作る画面は板が伸び、理由と足した欄が見える。開票の行は文字 200% でも行の外へはみ出さない（#765 の 4 回目）', () => {
  test('Given 幅 1280・1920 で候補 10 のうち 1 つを空にした / When 「始める」を押す・候補を足す / Then 理由は画面に見え、送る面は無く、足した欄も画面に見える', async ({ page }) => {
    test.setTimeout(240_000);
    await openVoteTool(page, NAME_A);
    for (const width of [1280, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await page.reload();
      const form = openForm(page);
      await expect(form).toBeVisible();
      await form.getByLabel('問い', { exact: true }).fill('ランチはどこにする？');
      await fillOwnOptions(page, TEN);
      await form.getByRole('textbox', { name: '候補 10', exact: true }).fill('');
      await form.getByRole('button', { name: '始める', exact: true }).click();
      const reason = form.getByRole('alert').getByText('候補 10 が空です');
      await expect(reason, `幅 ${String(width)}: 「始める」で出る理由が画面に見えない`).toBeInViewport();
      // 主な面は送る面でない（中身の高さのまま伸びる。下に空きを残さず、行が途中で切れない）
      const main = await page.locator('.vote-form-main').evaluate((el) => ({ overflowY: getComputedStyle(el).overflowY, scroll: el.scrollHeight, client: el.clientHeight }));
      expect(main.overflowY, `幅 ${String(width)}: 作る画面の主な面が送る面になっている`).toBe('visible');
      expect(main.scroll, `幅 ${String(width)}: 主な面の中身が収まらず切れる`).toBeLessThanOrEqual(main.client + 1);
      // 候補を 1 つ消して、足す。足した欄は画面に見える
      await form.getByRole('button', { name: '候補 10 を消す', exact: true }).click();
      await form.getByRole('button', { name: '候補を足す', exact: true }).click();
      await expect(form.getByRole('textbox', { name: '候補 10', exact: true }), `幅 ${String(width)}: 足した欄が画面に見えない`).toBeInViewport();
    }
  });

  /** 開票（候補 10・15〜20 字・自分は最多の A に入れた）を、文字の倍率と幅を変えて測る。 */
  async function openLongResult(page: Page): Promise<void> {
    await openVoteTool(page, NAME_A);
    await openPoll(page, { question: NORMAL_QUESTION, options: TEN_LONG });
    await expect(pollRegion(page, NORMAL_QUESTION)).toBeVisible();
    await choiceRadio(page, NORMAL_QUESTION, TEN_LONG[0]).check();
    await page.getByRole('button', { name: '入れる', exact: true }).click();
    await expect(doneBadge(page)).toBeVisible();
    await page.getByRole('button', { name: '開票する', exact: true }).click();
    await expect(page.getByRole('list', { name: '開票の結果' })).toBeVisible();
  }

  test('Given 文字 200% の開票 / When 幅 320・360・390 で字の Range を測る / Then 候補名・札・票数・割合の字は行の右端を越えない', async ({ page }) => {
    test.setTimeout(240_000);
    await openLongResult(page);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    for (const width of [320, 360, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await settledSnap(page);
      const spills = await page.evaluate(() => [...document.querySelectorAll('.vote-row[data-result]')].flatMap((row) => {
        const r = row.getBoundingClientRect();
        return [...row.querySelectorAll('.vote-tally-option, .vote-badge, .vote-count-n, .vote-count-unit, .vote-pct')].flatMap((el) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          const b = range.getBoundingClientRect();
          return b.width > 0 && (b.right > r.right + 1 || b.left < r.left - 1) ? [`${el.className} ${(row.textContent ?? '').slice(0, 8)} ${String(Math.round(b.right - r.right))}px`] : [];
        });
      }));
      expect(spills, `幅 ${String(width)}・文字 200%: 開票の行から字がはみ出す`).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `幅 ${String(width)}: 横に溢れる`).toBe(true);
    }
  });

  test('Given 開票 / When 幅 1280 を文字 100%・200% で測る / Then 100% は脇が右・200% は脇が板の下に回り、候補名の列は 20 字分以上の幅を持つ', async ({ page }) => {
    test.setTimeout(240_000);
    await openLongResult(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    const measure = (): Promise<{ sideLeft: number; boardRight: number; sideTop: number; boardBottom: number; nameWidth: number; fontSize: number }> =>
      page.evaluate(() => {
        const side = document.querySelector('.vote-side')!.getBoundingClientRect();
        const board = document.querySelector('.vote-board')!.getBoundingClientRect();
        const name = document.querySelector('.vote-row[data-result] .vote-rowtext')!;
        return { sideLeft: side.left, boardRight: board.right, sideTop: side.top, boardBottom: board.bottom, nameWidth: name.getBoundingClientRect().width, fontSize: parseFloat(getComputedStyle(document.querySelector('.vote-tally-option')!).fontSize) };
      });
    await settledSnap(page);
    const normal = await measure();
    expect(normal.sideLeft, '文字 100%: 脇が板の右にない').toBeGreaterThanOrEqual(normal.boardRight);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    await settledSnap(page);
    const big = await measure();
    expect(big.sideTop, '文字 200%: 脇が板の下に回っていない（横幅を取り続ける）').toBeGreaterThanOrEqual(big.boardBottom);
    expect(big.nameWidth, `文字 200%: 候補名の列が細い（${String(big.nameWidth)}px・字の大きさ ${String(big.fontSize)}px）`).toBeGreaterThanOrEqual(20 * big.fontSize);
  });
});
