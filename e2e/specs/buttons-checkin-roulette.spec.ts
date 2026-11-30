/**
 * ボタンと操作の並び（#316 PR 2・設計正本 D4〜D6・E6〜E8）: Check-in Cards・ルーレットの「いつものメンツ」。`buttons.spec.ts` から割った（#723）。
 *
 * **タグを付けない（`local` 専用）。** 本番のルーム枠を消費して確かめる種類のものではない。
 *
 * 見るもの:
 * - E6 素のボタンが無い: 全ての `<button>` が部品（`.ui-button`）か、画面固有で許した一覧のどれかを持つ。
 * - E7 主は 1 つだけ: 操作の並び（`.ui-actions`）の中の主（`--secondary` / `--quiet` を持たない `.ui-button`）は 1 つ以下で、あれば最後。
 * - E8 下端の帯: 40rem 未満で `.ui-actions--dock` が画面の下端に接し、最下部では中身の下に出る。40rem 以上は流れの中。
 * - E4・E5 当たりとはみ出し: D9 の 4 種の操作（`button`・`a[href]`・`summary`・`[role="tab"]`。`.ui-button` に限らない。ラジオなどの入力は射程の外）の
 *   押せる範囲（絶対配置の擬似要素の広がりを含む）が 44×44 以上で、突けば操作自身に当たり、画面の横の範囲に収まり、
 *   どの 2 つも重ならず、部品のボタンの字が折れず、ページが横に溢れない。320・768・1280・1920 の 4 つの幅で見る（`expectScreenAcrossWidths`・#316 PR 4）。
 *
 * **測る前に、測る対象が描かれたことを待つ。** 描かれる前に「素のボタンが 0 件」「帯が無い」を測ると、
 * 壊れていても緑になる。各画面で「その画面にしか無いボタン」が見えるのを待ってから測り、
 * 測ったボタンの数の下限も固定する。
 *
 * **ルームは画面の種類ごとに 1 つ（玄関・poker・帯 / お題ツール / timer / Check-in Cards の 4 つ）しか作らない。** 同期サーバーのルームの枠（既定 100・アイドル 30 分で解放）を E2E 全件が使い切りに近い。
 * 画面ごとにルームを作ると、全件を流したときに末尾のテストが「操作を完了できませんでした」で落ちる（実測: 6 ルーム足して 2 件落ちた）。
 * そのため、玄関・poker・帯は 1 つのルームで、お題ツールは別の 1 つで、timer も 1 つ（ロビー → セッション → 確認 → まとめの順）で、Check-in Cards も 1 つ（選ぶ → 出す途中 → 開いた後の順。2 人目は別の文脈）で、
 * 幅を変えながら続けて測る。timer は layout-timer.spec.ts にも 1 室ある（#316 PR 3 で 6 室から 2 室に減らした。main は 1 室）。
 *
 * 測る補助は `support/buttons.ts`。
 */
import { expect, test } from '../fixtures/test';
import { expectFocusVisibleOnTab, expectReadable, scanContrast } from '../support/a11y';
import { LONG_NAME, expectScreen } from '../support/buttons';
import { chooseMethod, handCard, joinCheckinTool, openCheckinTool } from '../support/checkin';
import { addRouletteGuest, openRouletteTool } from '../support/roulette';

/*
 * Check-in Cards の画面ごとの下限。**部品のボタン（`.ui-button`）の数を実測した値**（2026-10-29・390px）で、当たりの数の下限にも使う。
 * 側・やり方・ランダム・公開の仕方・手札は部品の外（許した素のボタン）なので、この数には入らない。
 * 見出しの 4 つ（選択画面へ戻る・仲間を招く・QR コードを表示・招待リンクをコピー）はどの画面にもある。
 */
/** 選ぶ画面: 見出しの 4 つ＋見学する */
const CHECKIN_PICK_TARGETS = 5;
/** 札を出す途中の画面: 見出しの 4 つ＋別のやり方・見学する・待たずに開く */
const CHECKIN_OPEN_TARGETS = 7;
/** 開いた後の画面: 見出しの 4 つ＋別のやり方・もう一回 */
const CHECKIN_REVEALED_TARGETS = 6;

test.describe('チェックインのカードのボタンは部品で、押せる大きさがある', () => {
  test('Given 2 人が Check-in Cards を開く / When 選ぶ・出す途中・開いた後 / Then 素のボタンは許した札と切り替えだけで、当たりが 44px 以上で重ならず、止まった画面の字が読めてフォーカスが見える', async ({ page, openPeer }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    const inviteUrl = await openCheckinTool(page, 'buttons-c-a');
    const peer = await openPeer('buttons-c-b');
    await joinCheckinTool(peer.page, inviteUrl, 'buttons-c-b');

    // 選ぶ（やり方が決まる前）
    await expect(page.getByRole('button', { name: 'ランダム', exact: true })).toBeVisible();
    await expectScreen(page, 'Check-in Cards（選ぶ）', CHECKIN_PICK_TARGETS);
    await page.setViewportSize({ width: 1280, height: 900 });
    expectReadable(await scanContrast(page, 10), 5, []);
    await expectFocusVisibleOnTab(page);
    await page.setViewportSize({ width: 390, height: 800 });

    // 出す途中（A が出して B はまだ。手札・公開の仕方・待たずに開くが並ぶ）
    await chooseMethod(page, 'チェックイン', '今日の天気');
    await expect(handCard(page, '晴れ')).toBeVisible();
    await handCard(page, '晴れ').click();
    await expect(handCard(page, '晴れ')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: '待たずに開く', exact: true })).toBeVisible();
    await expectScreen(page, 'Check-in Cards（出す途中）', CHECKIN_OPEN_TARGETS);
    //   手札の当たりが 44px 以上（札の形の選択肢は部品のボタンの外なので別に測る）
    for (const name of ['晴れ', 'くもり', '雨', '雷']) {
      const box = await handCard(page, name).boundingBox();
      expect(box?.width ?? 0, `手札「${name}」の幅`).toBeGreaterThanOrEqual(44);
      expect(box?.height ?? 0, `手札「${name}」の高さ`).toBeGreaterThanOrEqual(44);
    }
    await page.setViewportSize({ width: 1280, height: 900 });
    expectReadable(await scanContrast(page, 10), 8, []);
    await expectFocusVisibleOnTab(page);

    // 開いた後（B も出して開く）
    await page.setViewportSize({ width: 390, height: 800 });
    await handCard(peer.page, '雨').click();
    await expect(page.getByRole('button', { name: 'もう一回', exact: true })).toBeVisible();
    await expect(page.locator('.piles')).toBeVisible();
    //   止まった画面で測る。札が開いたときのカットイン（#670）は少し遅れてタイマーで出るので、有限の動きを待つだけでは
    //   走査の途中で出て、層の字を拾う（#671 の E2E の全件で再現した）。出て消えるまで待つ（`checkin-cutin.spec.ts` と同じ層）
    const cutInLayer = page.locator('body > .ui-cutin');
    await expect(cutInLayer).toHaveCount(1, { timeout: 4000 });
    await expect(cutInLayer).toHaveCount(0, { timeout: 4000 });
    await expectScreen(page, 'Check-in Cards（開いた後）', CHECKIN_REVEALED_TARGETS);
    await page.setViewportSize({ width: 1280, height: 900 });
    expectReadable(await scanContrast(page, 10), 8, []);
    await expectFocusVisibleOnTab(page);
  });
});

/** 「いつものメンツ」の保存（`apps/roulette-web/src/storage/regulars.ts` の `REGULARS_KEY` と版 1 の形） */
const REGULARS_STORAGE_KEY = 'tasuki.roulette.regulars';

test.describe('ルーレットの「いつものメンツ」のボタンは部品で、押せる大きさがあり、重ならない', () => {
  test('Given 端末に 2 組ある / When 一覧・直す欄・消す確認・0 組・作る欄を開く / Then 素のボタンは札だけで、当たりが 44px 以上で重ならず、横に溢れない', async ({ page }) => {
    // 2 組（1 組は長い名前）を端末に置いてから開く。ルームは 1 つだけ作り、消して 0 組にして続けて測る（ルームを足さない）
    await page.addInitScript(([key, long]) => {
      const items = [
        { id: 'buttons-r1', name: long, usedAt: 2, members: ['アリス', 'ボブ', 'キャロル'] },
        { id: 'buttons-r2', name: 'いつもの3人', usedAt: 1, members: ['ダン', 'イブ'] },
      ];
      window.localStorage.setItem(key as string, JSON.stringify({ version: 1, items }));
    }, [REGULARS_STORAGE_KEY, LONG_NAME] as const);
    await page.setViewportSize({ width: 390, height: 800 });
    await openRouletteTool(page, 'buttons-r');
    const section = page.getByRole('region', { name: 'いつものメンツ', exact: true });
    await expect(section.getByRole('button', { name: /人を入れる$/ })).toHaveCount(2);

    // 一覧: 札 2 + 直す 2 + 新しく作る 1。測る範囲は区画の中
    const regulars = { scope: '.roulette-regulars', minTargets: 5 };
    await expectScreen(page, 'いつものメンツ（2 組）', 1, regulars);

    // 直す欄: やめる・保存・このメンツを消す
    await section.getByRole('button', { name: /を直す$/ }).first().click();
    await expect(section.getByRole('button', { name: 'このメンツを消す', exact: true })).toBeVisible();
    await expectScreen(page, 'いつものメンツ（直す欄）', 3, { scope: '.roulette-regulars', minTargets: 3 });

    // 消す確認: やめる・消す
    await section.getByRole('button', { name: 'このメンツを消す', exact: true }).click();
    await expect(section.getByRole('button', { name: '消す', exact: true })).toBeVisible();
    await expectScreen(page, 'いつものメンツ（消す確認）', 2, { scope: '.roulette-regulars', minTargets: 2 });

    // 1 組目を消し、2 組目も消して 0 組にする
    await section.getByRole('button', { name: '消す', exact: true }).click();
    await expect(section.getByRole('button', { name: /人を入れる$/ })).toHaveCount(1);
    await section.getByRole('button', { name: /を直す$/ }).first().click();
    await section.getByRole('button', { name: 'このメンツを消す', exact: true }).click();
    await section.getByRole('button', { name: '消す', exact: true }).click();
    await expect(section.getByRole('button', { name: /人を入れる$/ })).toHaveCount(0);
    await expect(section.getByRole('button', { name: '新しく作る', exact: true })).toBeVisible();
    await expectScreen(page, 'いつものメンツ（0 組）', 1, { scope: '.roulette-regulars', minTargets: 1 });

    // 作る欄: やめる・保存
    await section.getByRole('button', { name: '新しく作る', exact: true }).click();
    await expect(section.getByRole('button', { name: 'この端末に保存', exact: true })).toBeVisible();
    await expectScreen(page, 'いつものメンツ（作る欄）', 2, { scope: '.roulette-regulars', minTargets: 2 });

    // #469: いまの人から作る → チェックの一覧（自分が入っている）と手入力の二段。チェックも押せる大きさで、幅ごとに溢れない
    // 自分だけのときは「いまの人から作る」を出さない（新しく作ると同じになる）。ゲストを 1 人足すと出る
    await section.getByRole('button', { name: 'やめる', exact: true }).click();
    await expect(section.getByRole('button', { name: 'いまの人から作る', exact: true })).toHaveCount(0);
    await addRouletteGuest(page, 'ゲストのキャロル');
    await section.getByRole('button', { name: 'いまの人から作る', exact: true }).click();
    const people = section.getByRole('group', { name: 'ルーレットにいる人', exact: true });
    await expect(people.getByRole('checkbox')).toHaveCount(2);
    await expect(people.getByRole('checkbox').first()).toBeChecked();
    await expect(section.getByLabel('ほかの名前（1 行に 1 人）', { exact: true })).toHaveValue('');
    await expect(people.getByRole('checkbox').nth(1)).toBeChecked();
    await expectScreen(page, 'いつものメンツ（いまの人から作る）', 2, { scope: '.roulette-regulars', minTargets: 2 });
    // 以降の数を自分だけで数えるため、ゲストは組から外し、ルーレットからも消す
    await people.getByRole('checkbox').nth(1).uncheck();
    await section.getByLabel('メンツの名前', { exact: true }).fill('先週の顔');
    await section.getByLabel('ほかの名前（1 行に 1 人）', { exact: true }).fill(`${LONG_NAME}\nボブ`);
    await section.getByRole('button', { name: 'この端末に保存', exact: true }).click();
    await expect(section.getByRole('button', { name: '先週の顔 3 人を入れる', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'ゲストのキャロル の名前を消す', exact: true }).click();
    await expect(page.getByRole('button', { name: 'ゲストのキャロル の名前を消す', exact: true })).toHaveCount(0);

    // 直す: ルーレットにいる人はチェック、いない人は手入力。チェックを外して保存すると組から外れる
    await section.getByRole('button', { name: '先週の顔 を直す', exact: true }).click();
    await expect(people.getByRole('checkbox').first()).toBeChecked();
    await expect(section.getByLabel('ほかの名前（1 行に 1 人）', { exact: true })).toHaveValue(`${LONG_NAME}\nボブ`);
    await people.getByRole('checkbox').first().uncheck();
    await section.getByRole('button', { name: 'この端末に保存', exact: true }).click();
    await expect(section.getByRole('button', { name: '先週の顔 2 人を入れる', exact: true })).toBeVisible();

    // 外れている自分の行は、自分を含む組を入れるとルーレットに戻る（もう入っているとは数えない）
    const ownCheck = page.locator('.roulette-list').getByRole('checkbox').first();
    await section.getByRole('button', { name: '新しく作る', exact: true }).click();
    await section.getByLabel('メンツの名前', { exact: true }).fill('自分だけ');
    await section.getByLabel('ほかの名前（1 行に 1 人）', { exact: true }).fill('buttons-r');
    await section.getByRole('button', { name: 'この端末に保存', exact: true }).click();
    // 入る人のチェックはサーバーの返事で変わる（制御された入力）ので、uncheck の即時の確かめは使わない
    await ownCheck.click();
    await expect(ownCheck).not.toBeChecked();
    await section.getByRole('button', { name: '自分だけ 1 人を入れる', exact: true }).click();
    await expect(ownCheck).toBeChecked();
    await expect(section.getByRole('status')).toContainText('1 人をルーレットに戻しました');

    // 上限: 24 人の組を入れてから、新しい 2 人の組を入れる。入らなかった 2 人の名前が知らせに出る
    const many = Array.from({ length: 24 }, (_, i) => `客${i + 1}`).join('\n');
    await section.getByRole('button', { name: '新しく作る', exact: true }).click();
    await section.getByLabel('メンツの名前', { exact: true }).fill('大人数');
    await section.getByLabel('ほかの名前（1 行に 1 人）', { exact: true }).fill(many);
    await section.getByRole('button', { name: 'この端末に保存', exact: true }).click();
    await section.getByRole('button', { name: '大人数 24 人を入れる', exact: true }).click();
    await expect(page.getByRole('checkbox')).toHaveCount(25);
    await section.getByRole('button', { name: '先週の顔 2 人を入れる', exact: true }).click();
    await expect(section.getByRole('status')).toContainText('入れられませんでした（');
    await expect(section.getByRole('status')).toContainText('ボブ');
    for (const width of [320, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `${width}px で横に溢れない`).toBeLessThanOrEqual(0);
    }
  });
});
