/**
 * 投票（Quick Vote）の得票板の見た目と操作（#765）。
 *
 * **タグを付けない（`local` 専用）。** 本番のルーム枠を消費して確かめる種類のものではない。
 * 利用者の指摘（高さが動き過ぎ・レスポンシブでない・選んだ／入れたが分かりにくい）を、測った数で固定する。
 *
 * - 段階の間の高さ: 作る → 投票中 → 選んだ → 入れた後 → 開票 で、板と脇の箱（`.vote-stage`）の高さが跳ねない
 *   （幅 1280・1920 は差 0。幅 390 は候補 2・5 が作るも含めて 48px 以内。候補 10 は上限の分だけ伸びるので、投票中 → 開票 を 64px 以内で固定する）
 * - 幅 320・390・768・1280・1920 の横のはみ出し・押せる大きさ・文字 200%・AA のコントラスト
 * - キーボード（矢印で選ぶ・Space で入れる）・読み上げの名前と状態・フォーカスの輪・「動きを減らす」
 *
 * 重なりと間は `block-gaps.spec.ts` が測る（DoD の作法 3）。
 */
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { expectReadable, expectScreenAcrossWidths, pairKey, resolveColors, scanContrast } from '../support/a11y';
import { castVote, choiceRadio, doneBadge, joinVoteTool, openPoll, openVoteTool, pollRegion, tallyItem } from '../support/vote';

const NAME_A = 'e2e-vote-layout-a';
const NAME_B = 'e2e-vote-layout-b';

const FIVE = ['ログインの直し', '検索を速く', '通知の設定', '説明の書き直し', '見た目の手入れ'] as const;
/** 10 個。7 番目は長い（2 行に折れる）。 */
const TEN = ['そば', 'カレー', 'パン', 'おにぎり', 'ラーメン', 'うどん', '駅前の定食屋さん（2 階の奥の席が空いていれば）', 'パスタ', 'すし', 'まだ決めない'] as const;

/** 板と脇を合わせた箱の高さ（px）。 */
async function stageHeight(page: Page): Promise<number> {
  const box = await page.locator('.vote-stage').boundingBox();
  expect(box, '板と脇の箱が見えない').not.toBeNull();
  return box!.height;
}

/** 同じ状態を幅ごとに測る。幅を変えても状態は変わらない（開閉の状態も持たない）。 */
async function heightsAt(page: Page, widths: readonly number[]): Promise<Record<number, number>> {
  const out: Record<number, number> = {};
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), { message: `横に溢れる（${String(width)}）` }).toBe(true);
    // 折り返しと帯の動きが落ち着くのを待つ（高さが止まるまで）
    let last = -1;
    await expect.poll(async () => {
      const h = await stageHeight(page);
      const settled = Math.abs(h - last) < 0.5;
      last = h;
      return settled;
    }).toBe(true);
    out[width] = await stageHeight(page);
  }
  return out;
}

const WIDTHS = [390, 1280, 1920] as const;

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

test.describe('投票の板は、段階の間で高さが跳ねない', () => {
  test('Given 2 人のルーム / When 候補 2・5・10 で 作る → 投票中 → 選んだ → 入れた後 → 開票 と進む / Then 幅 1280・1920 は板と脇の高さが動かず、幅 390 は差 48px 以内', async ({ page, openPeer }) => {
    test.setTimeout(240_000);
    await twoPersonRoom(page, openPeer, 'layout-peer-heights');
    const byState: Record<string, Record<number, number>> = {};
    const record = async (key: string): Promise<void> => {
      byState[key] = await heightsAt(page, WIDTHS);
    };

    // 作る（最初）
    await record('form');

    // 候補 2（問い無し・ひな形を 1 回押す）
    await openPoll(page, { template: 'はい／いいえ' });
    const h2 = 'はい／いいえの投票';
    await expect(pollRegion(page, h2)).toBeVisible();
    await record('2:ballot');
    await choiceRadio(page, h2, 'はい').check();
    await record('2:select');
    await page.getByRole('button', { name: '入れる', exact: true }).click();
    await expect(doneBadge(page)).toBeVisible();
    await record('2:voted');
    await page.getByRole('button', { name: '開票する', exact: true }).click();
    await expect(page.getByRole('list', { name: '開票の結果' })).toBeVisible();
    await record('2:result');

    // 候補 5
    await page.getByRole('button', { name: '新しく始める', exact: true }).click();
    await record('form-again');
    const q5 = '次のスプリントで先に取り組むのはどれ？';
    await openPoll(page, { question: q5, options: FIVE });
    await expect(pollRegion(page, q5)).toBeVisible();
    await record('5:ballot');
    await choiceRadio(page, q5, '検索を速く').check();
    await record('5:select');
    await page.getByRole('button', { name: '入れる', exact: true }).click();
    await expect(doneBadge(page)).toBeVisible();
    await record('5:voted');
    await page.getByRole('button', { name: '開票する', exact: true }).click();
    await expect(page.getByRole('list', { name: '開票の結果' })).toBeVisible();
    await record('5:result');

    // 候補 10（上限）
    await page.getByRole('button', { name: '新しく始める', exact: true }).click();
    const q10 = 'ランチはどこにする？';
    await openPoll(page, { question: q10, options: TEN });
    await expect(pollRegion(page, q10)).toBeVisible();
    await record('10:ballot');
    await choiceRadio(page, q10, TEN[6]).check();
    await record('10:select');
    await page.getByRole('button', { name: '入れる', exact: true }).click();
    await expect(doneBadge(page)).toBeVisible();
    await record('10:voted');
    await page.getByRole('button', { name: '開票する', exact: true }).click();
    await expect(page.getByRole('list', { name: '開票の結果' })).toBeVisible();
    await record('10:result');

    const spread = (keys: readonly string[], width: number): number => {
      const values = keys.map((k) => byState[k]![width]!);
      return Math.max(...values) - Math.min(...values);
    };
    const detail = JSON.stringify(byState);
    const withForm = (n: string): string[] => ['form', 'form-again', `${n}:ballot`, `${n}:select`, `${n}:voted`, `${n}:result`];
    const voting = (n: string): string[] => [`${n}:ballot`, `${n}:select`, `${n}:voted`, `${n}:result`];

    // 幅 1280・1920: 候補 2〜10 のどの段階も同じ高さ（作る段階も。0.5px はレイアウトの丸め）
    for (const width of [1280, 1920]) {
      for (const n of ['2', '5', '10']) {
        expect(spread(withForm(n), width), `幅 ${String(width)}・候補 ${n}: 段階の間で高さが動く ${detail}`).toBeLessThanOrEqual(0.5);
      }
    }
    // 幅 390: 候補 2・5 は 作る も含めて 48px 以内。10 個は候補の数で伸びる分なので、作るは外す（投票中 → 開票 は 48px 以内）
    for (const n of ['2', '5']) {
      expect(spread(withForm(n), 390), `幅 390・候補 ${n}: 段階の間の差が 48px を超える ${detail}`).toBeLessThanOrEqual(48);
    }
    // 候補 10（上限・7 番目は 2 行に折れる）は、選んだ行の「選んだ」が字の下へ回り、開票の行に最多・あなたの票の印が付く分だけ伸びる（実測 59px）。64px を上限にする
    expect(spread(voting('10'), 390), `幅 390・候補 10: 投票中 → 開票 の差が 64px を超える ${detail}`).toBeLessThanOrEqual(64);
    // 候補が増えても、幅 1280 の板は 10 個でも 2 個と同じ高さ（上限の中に収まっている）
    expect(byState['10:ballot']![1280]).toBeCloseTo(byState['2:ballot']![1280]!, 0);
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
    await expect(status).toHaveText('「入れる」でみんなの票に入ります');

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

    // 選び直すと「まだ送っていません」と「入れ直す」。元に戻すと「入れました」へ戻る
    await choiceRadio(page, q, 'い案').focus();
    await page.keyboard.press('ArrowDown');
    await expect(status).toHaveText('まだ送っていません');
    await expect(choiceRadio(page, q, 'う案')).toHaveAccessibleDescription('選んだ');
    await expect(page.getByRole('button', { name: '入れ直す', exact: true })).toBeEnabled();
    await expect(doneBadge(page)).toHaveCount(0);
    await page.keyboard.press('ArrowUp');
    await expect(doneBadge(page)).toBeVisible();
  });
});

test.describe('投票の結果は、動きを減らす設定でも最終の長さで出る', () => {
  test('Given 動きを減らす設定で 2 人とも同じ候補に入れた / When 開票する / Then 割合の帯が伸び切った長さですぐ出て、数と割合が字で読める', async ({ page, openPeer }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const b = await twoPersonRoom(page, openPeer, 'layout-peer-motion');
    await b.emulateMedia({ reducedMotion: 'reduce' });
    const q = 'どちらにする';
    await openPoll(page, { question: q, options: ['あ案', 'い案'] });
    await expect(pollRegion(b, q)).toBeVisible();
    await castVote(page, q, 'あ案');
    await castVote(b, q, 'あ案');
    await page.getByRole('button', { name: '開票する', exact: true }).click();
    await expect(page.getByRole('list', { name: '開票の結果' })).toBeVisible();
    // 帯は伸びる動きを持たず、開いた直後から最終の長さ（100%）と 0
    const ratios = await page.evaluate(() => new Promise<number[]>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => {
        resolve([...document.querySelectorAll('.vote-bar')].map((bar) => {
          const fill = bar.querySelector('.vote-bar-fill')!;
          return fill.getBoundingClientRect().width / (bar.getBoundingClientRect().width - 2);
        }));
      }));
    }));
    expect(ratios[0]!).toBeGreaterThan(0.98);
    expect(ratios[1]!).toBeLessThan(0.02);
    await expect(tallyItem(page, 'あ案')).toContainText('100%');
    await expect(tallyItem(page, 'い案')).toContainText('0%');
  });
});
