/**
 * ボタンと操作の並び（#316 PR 2・設計正本 D4〜D6・E6〜E8）: timer。`buttons.spec.ts` から割った（#723）。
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
 * 測る補助は `support/buttons.ts`（timer だけが使うものはこのファイルに置く）。
 */
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { expectFieldsAtLeast16px, expectTouchTargets } from '../support/a11y';
import { LONG_NAME, expectScreen, measureDock, scanButtons, scrollToBottom } from '../support/buttons';
import { createRoom as createTimerRoom } from '../support/timer';

/**
 * timer の各画面（#316 PR 3・Task 4b）。ルームは 1 つ。参加者 6 人（うち 1 人は 30 字の名前）は代理追加で作る
 * （ページを増やさずに、名簿の行と操作を同じに描かせる）。
 *
 * 帯は計器のカード（`.session-driver-card`）の最後の子で、**カードの範囲の中でだけ**留まる。
 * 「完成!」は次のカードにあるので `expectFocusNotHiddenByDock`（辿った先の下端 ≤ 帯の上端）は当てはまらない。
 * そこで、Tab の一歩ごとに「辿った先の箱が帯の箱と重ならない（帯の中の操作を除く）」を見る。
 */
/** ロビーで測る操作の数の下限（交代間隔のチップ・開始・通知のカードの操作・見出しの戻るリンクと「仲間を招く」・ステータスの「通知」など）。390 では招待の欄がたたまれ、見える招待の操作が「コピー」2 つから「仲間を招く」1 つに減ったので 8 から 7 */
const LOBBY_TARGETS = 7;

/** 欄の親（行）が横に溢れず、ページも横に溢れない（欄が 100% になってボタンを押し出さない）。 */
async function expectRowFits(field: Locator, label: string): Promise<void> {
  const m = await field.evaluate((el) => {
    const row = el.parentElement!;
    const doc = document.documentElement;
    return { rowScrollW: row.scrollWidth, rowClientW: row.clientWidth, pageScrollW: doc.scrollWidth, pageClientW: doc.clientWidth };
  });
  expect(m.rowScrollW, `${label}: 行が横に溢れる（ボタンが押し出されている）`).toBeLessThanOrEqual(m.rowClientW);
  expect(m.pageScrollW, `${label}: ページが横に溢れる`).toBeLessThanOrEqual(m.pageClientW);
}

async function addProxies(page: Page, names: string[]): Promise<void> {
  for (const name of names) {
    const input = page.getByLabel('代理参加者の名前');
    // 追加フォームは「名簿に載った次の描画の後」で閉じる（RosterPanel の効果）。行が見えた直後は
    // まだ開いて見えるので、そのまま次の名前で `isVisible()` を見ると「開いている」と読んで押さず、
    // その後に閉じて `fill` が待ち続ける。毎回、閉じるのを待ってから次の名前へ進む。
    await expect(input, '代理の追加フォームが閉じていない（前の代理が名簿に届いていない）').toBeHidden();
    await page.getByRole('button', { name: '代理参加者を追加' }).click();
    await input.fill(name);
    await input.press('Enter');
    await expect(page.locator('.roster-panel-name', { hasText: name }).first(), `代理 ${name} が名簿に載らない`).toBeVisible();
    await expect(input, `代理 ${name} を載せたあとフォームが閉じない`).toBeHidden();
  }
}

/** 名簿の内側のスクロールと、行ごとの横溢れ、ページの横溢れを測る。 */
async function measureRoster(page: Page) {
  return page.evaluate(() => {
    const lists = Array.from(document.querySelectorAll('.roster-panel-list')).map((el) => ({
      scrollH: el.scrollHeight, clientH: el.clientHeight, overflowY: getComputedStyle(el).overflowY,
    }));
    const rows = Array.from(document.querySelectorAll('.ui-workspace-side .roster-panel-row')).map((el) => ({
      name: (el.querySelector('.roster-panel-name')?.textContent ?? '').slice(0, 12), scrollW: el.scrollWidth, clientW: el.clientWidth,
      actionsH: el.querySelector('.roster-panel-actions')?.getBoundingClientRect().height ?? 0,
    }));
    const doc = document.documentElement;
    return { lists, rows, pageScrollW: doc.scrollWidth, pageClientW: doc.clientWidth };
  });
}

/** Tab を一歩ずつ進め、辿った先が帯と重ならないことを見る。帯が留まっている間に帯の上の要素を通ったことも固定する。 */
async function expectTabNeverUnderDock(page: Page, target: string, label: string): Promise<void> {
  await page.evaluate(() => window.scrollTo(0, 0));
  // Tab の起点を頁の左上へ戻す（`body.focus()` では起点が前のフォーカスに残り、先頭の要素を飛ばして帯から始まる）
  await page.mouse.click(1, 1);
  let reached = false;
  let sawAboveWhilePinned = 0;
  const trace: string[] = [];
  for (let i = 0; i < 80 && !reached; i += 1) {
    await page.keyboard.press('Tab');
    const m = await page.evaluate(() => {
      const f = document.activeElement!;
      const d = document.querySelector('.ui-actions--dock')!;
      const fr = f.getBoundingClientRect();
      const dr = d.getBoundingClientRect();
      return {
        text: (f.textContent ?? '').trim(),
        inDock: d.contains(f),
        fTop: fr.top, fBottom: fr.bottom, fLeft: fr.left, fRight: fr.right,
        dTop: dr.top, dBottom: dr.bottom, dLeft: dr.left, dRight: dr.right,
        viewport: innerHeight,
      };
    });
    trace.push(`${m.text.slice(0, 8)}|f${Math.round(m.fBottom)}|d${Math.round(m.dTop)}-${Math.round(m.dBottom)}|vh${m.viewport}`);
    if (!m.inDock) {
      const overlapV = Math.min(m.fBottom, m.dBottom) - Math.max(m.fTop, m.dTop);
      const overlapH = Math.min(m.fRight, m.dRight) - Math.max(m.fLeft, m.dLeft);
      expect(overlapV > 0.5 && overlapH > 0.5, `${label}: Tab で辿った「${m.text}」が帯に隠れる（縦 ${overlapV.toFixed(1)}px）`).toBe(false);
      if (m.fBottom <= m.dTop + 0.5 && Math.abs(m.dBottom - m.viewport) <= 1) sawAboveWhilePinned += 1;
    }
    reached = m.text === target;
  }
  expect(reached, `${label}: Tab で「${target}」に届かない`).toBe(true);
  expect(sawAboveWhilePinned, `${label}: 帯が留まっている間に帯の上の要素を通っていない（判定が空振りする）\n${trace.join('\n')}`).toBeGreaterThan(0);
}

/** 帯が計器のカードの中で留まる: 先頭で下端に接し、最下部ではカードの中身（円盤・統計）の下に出る。 */
async function expectTimerDockPinned(page: Page, dock: Locator): Promise<void> {
  await page.locator('.session-driver-card').evaluate((el) => el.scrollIntoView({ block: 'start' }));
  const top = await measureDock(dock);
  expect(top.position, '帯が sticky でない').toBe('sticky');
  expect(top.bottom, '先頭で帯が画面の下端に接していない').toBeCloseTo(top.viewport, 0);
  await scrollToBottom(page);
  const end = await page.evaluate(() => {
    const d = document.querySelector('.ui-actions--dock')!.getBoundingClientRect();
    const body = document.querySelector('.session-driver-body')!.getBoundingClientRect();
    return { dockTop: d.top, dockBottom: d.bottom, bodyBottom: body.bottom, viewport: innerHeight };
  });
  expect(end.bodyBottom, '最下部で計器の中身が帯に隠れる').toBeLessThanOrEqual(end.dockTop + 0.5);
  expect(end.dockBottom, '最下部で帯が画面から出ている').toBeLessThanOrEqual(end.viewport + 0.5);
}

test.describe('timer の各画面（ロビー・セッション・確認・まとめ）のボタンは部品で、押せる大きさがあり、帯は留まり、名簿は内側でスクロールしない', () => {
  // 以前はルームの枠が逼迫していたので 1 室で全てを順に見ていた。#387 で E2E の枠は 1000 に広げ、この spec は `local` 専用
  // （本番の枠 100 を消費しない）なので、画面ごとの `test` に割った（#597）。各 `test` は自分の部屋を作る
  // （まとめは完成にすると戻れないので、まとめの `test` だけが完成にする）。

  /** 幅 1280 でセッションを始める。 */
  async function startSession(page: Page): Promise<void> {
    await page.setViewportSize({ width: 1280, height: 900 });
    await createTimerRoom(page, 'buttons-timer');
    await expect(page.getByRole('button', { name: 'セッションを開始' })).toBeVisible();
    await page.getByRole('button', { name: 'セッションを開始' }).click();
    await expect(page.getByRole('timer')).toBeVisible();
  }

  /** 幅 1280 でセッションを始め、参加者を 6 人（30 字の名前を含む）にする。 */
  async function startSessionWithRoster(page: Page): Promise<void> {
    await startSession(page);
    await addProxies(page, [LONG_NAME, 'proxy-b', 'proxy-c', 'proxy-e', 'proxy-f']);
    await expect(page.locator('.ui-workspace-side .roster-panel-row'), '名簿は 6 人').toHaveCount(6);
  }

  test('@webkit Given 幅 390 の timer のロビー / When ロビーと詳細設定を開く / Then 素のボタンは許可したものだけで、主は 1 つ以下で最後にあり、当たりが 44px 以上で重ならず、入力欄は 16px 以上', async ({ page }) => {
    // ロビー: 開始ボタンが見えてから測る
    await page.setViewportSize({ width: 390, height: 800 });
    await createTimerRoom(page, 'buttons-timer');
    await expect(page.getByRole('button', { name: 'セッションを開始' })).toBeVisible();
    await expectScreen(page, 'timer ロビー（390）', 2, { minTargets: LOBBY_TARGETS });
    // 「詳細設定」（たたまれた <details>）を開いた状態。交代間隔のチップ・通知のカードのスイッチと試聴も同じ画面にある
    await page.locator('summary', { hasText: '詳細設定' }).click();
    await expect(page.locator('.session-config-toggles')).toBeVisible();
    await expectScreen(page, 'timer ロビー（詳細設定を開いた）', 2, { minTargets: LOBBY_TARGETS });
    // 合言葉の設定は玄関のルームの画面へ移った（#638）。timer のロビーには無い
    await expect(page.getByLabel('パスフレーズ', { exact: true })).toHaveCount(0);
    await expectFieldsAtLeast16px(page);
  });

  test('Given 幅 1280 のセッション（参加者 6 人・30 字の名前を含む） / When 名簿・入力欄・通知設定・終える区画を開く / Then 名簿に内側のスクロールが無く行は横に溢れず、当たりが 44px 以上で重ならず、終える区画の主は最後で危険は左に離れる', async ({ page }) => {
    await startSessionWithRoster(page);

    // Then 1280（脇 22rem）: 内側のスクロールが無く、行は横に溢れない
    const wide = await measureRoster(page);
    expect(wide.lists.length, '名簿の一覧が描かれていない').toBeGreaterThan(0);
    for (const l of wide.lists) {
      expect(l.scrollH, `名簿の一覧に内側のスクロールがある（overflow-y: ${l.overflowY}）`).toBeLessThanOrEqual(l.clientH);
    }
    expect(wide.rows.length).toBe(6);
    for (const r of wide.rows) expect(r.scrollW, `名簿の行「${r.name}」が横に溢れる`).toBeLessThanOrEqual(r.clientW);
    expect(wide.pageScrollW, '1280: ページが横に溢れる').toBeLessThanOrEqual(wide.pageClientW);
    // 行の操作の行は 1 段（アイコンの操作は名前の行の右端にある）。22rem の脇で 3 段に折れると 1 行が約 180px になる
    for (const r of wide.rows) expect(r.actionsH, `名簿の行「${r.name}」の操作の行が 1 段に収まらない（${r.actionsH}px）`).toBeLessThanOrEqual(44 + 2);
    // 操作の数の下限は、部品のボタン 8 つと名簿の行の小さな操作 10 個（どちらも 1280 で必ず描かれる）
    await expectScreen(page, 'timer セッション（1280）', 8, { minTargets: 8 + 10 });
    // 40rem 以上で行の操作が 2 段に折れたとき、段の間（row-gap）で上下の当たりが重ならない。22rem の脇では今の文言が 1 段に収まり
    // 折れる場面が無いので、操作の行を狭めて折らせて測る（見た目 36px の操作の当たりは上下に 4px ずつ広がり、段の間が 8px 未満だと重なる）
    const narrow = await page.addStyleTag({ content: '.ui-workspace-side .roster-panel-actions { max-width: 9rem; margin-inline-start: auto; }' });
    const wrappedRows = await page.locator('.ui-workspace-side .roster-panel-actions').evaluateAll((els) => els.filter((el) => el.getBoundingClientRect().height > 44 + 2).length);
    expect(wrappedRows, '操作の行を狭めても段が折れない（重なりの判定が空振りする）').toBeGreaterThan(0);
    await expectTouchTargets(page, 'timer セッション（1280・行の操作を 2 段に折った）', 8 + 10);
    await narrow.evaluate((el) => (el as Element).remove());

    // 入力欄（#316 PR 4）: 代理追加・改名・共有メモの欄は 16px 以上で、脇（22rem）の行から押し出されない。1280 と 320 で見る
    const toggleProxy = page.getByRole('button', { name: '代理参加者を追加' });
    const proxyInput = page.getByLabel('代理参加者の名前');
    await toggleProxy.click();
    await expect(proxyInput).toBeVisible();
    await expectFieldsAtLeast16px(page);
    await expectRowFits(proxyInput, '代理追加の行');
    const selfRow = page.locator('.ui-workspace-side .roster-panel-row').filter({ hasText: 'buttons-timer' });
    await selfRow.getByRole('button', { name: /を改名$/ }).click();
    const renameInput = page.getByLabel(/の新しい名前$/);
    await expect(renameInput).toBeVisible();
    await expectFieldsAtLeast16px(page);
    await expectRowFits(renameInput, '改名の行');
    // 代理追加と改名の欄を開いた状態（欄の脇のボタンの字の折れも、4 つの幅で見る）
    await expectScreen(page, 'timer セッション（代理追加と改名の欄を開いた）', 8, { minTargets: 8 + 10 });
    await page.setViewportSize({ width: 320, height: 900 });
    await expectRowFits(proxyInput, '代理追加の行（320）');
    await expectRowFits(renameInput, '改名の行（320）');
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.getByRole('button', { name: '取消' }).click();
    await toggleProxy.click();
    await expect(proxyInput).toBeHidden();
    await page.getByRole('button', { name: '編集', exact: true }).click();
    await expect(page.getByLabel('共有メモ', { exact: true })).toBeVisible();
    await expectFieldsAtLeast16px(page);
    await expectScreen(page, 'timer セッション（共有メモの編集）', 8, { minTargets: 8 + 10 });
    await page.getByRole('button', { name: 'プレビューに戻る' }).click();

    // ステータスの「通知設定」を開いた状態。ポップオーバーは画面の上に重なるので、ポップオーバーの中で測る
    await page.getByRole('button', { name: '通知設定' }).click();
    const popover = page.getByRole('dialog', { name: '交代通知の設定' });
    await expect(popover).toBeVisible();
    await expectScreen(page, 'timer 通知設定（ポップオーバー）', 8, { minTargets: 2, scope: '[role="dialog"][aria-label="交代通知の設定"]' });
    await page.getByRole('button', { name: '通知設定' }).click();
    await expect(popover).toBeHidden();

    // 終える区画: 主は最後（完成!）、危険の 2 つは .ui-actions-start に入って左に離れる
    const end = (await scanButtons(page)).groups.find((g) => g.names.includes('完成!'));
    expect(end?.names, '終える区画の並びは「途中で終える」「最初から」「完成!」').toEqual(['途中で終える', '最初から', '完成!']);
    expect(end?.primaries).toEqual(['完成!']);
    const endBox = await page.getByRole('group', { name: 'セッションを終える' }).evaluate((el) => {
      const r = (e: Element) => e.getBoundingClientRect();
      const start = el.querySelector('.ui-actions-start');
      const complete = Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.trim() === '完成!')!;
      return {
        isActions: el.classList.contains('ui-actions'),
        dangersInStart: start !== null && start.querySelectorAll('.ui-button--danger').length === 2,
        startLeft: start ? r(start).left : -1, groupLeft: r(el).left, completeRight: r(complete).right, groupRight: r(el).right,
      };
    });
    expect(endBox.isActions, '終える区画が .ui-actions でない').toBe(true);
    expect(endBox.dangersInStart, '危険の 2 つが .ui-actions-start に入っていない').toBe(true);
    expect(Math.abs(endBox.startLeft - endBox.groupLeft), '危険が左端に離れていない').toBeLessThanOrEqual(1);
    expect(Math.abs(endBox.groupRight - endBox.completeRight), '完成! が右端でない').toBeLessThanOrEqual(1);
  });

  test('Given 幅 390 のセッション（参加者 6 人） / When 帯・ルームのタブ・「途中で終える」の確認を開く / Then 帯は計器のカードの中で留まり、Tab は帯に隠れず、長い名前は切れず、当たりが 44px 以上で重ならない', async ({ page }) => {
    await startSessionWithRoster(page);

    // 390: 操作は下端の帯。順は時間リセット → スキップ → エージェント待ち → 一時停止（主が最後）
    await page.setViewportSize({ width: 390, height: 460 });
    const dock = page.locator('.session-driver-card > .ui-actions--dock');
    await expect(dock, '操作の並びが .ui-actions--dock でない').toBeVisible();
    const ops = (await scanButtons(page)).groups.find((g) => g.names.includes('一時停止'));
    expect(ops?.names, '操作の並びは「時間リセット」「スキップ」「エージェント待ち」「一時停止」').toEqual(['時間リセット', 'スキップ', 'エージェント待ち', '一時停止']);
    expect(ops?.primaries).toEqual(['一時停止']);
    await expect(page.locator('.session-driver-card')).toBeVisible();
    await expectTimerDockPinned(page, dock);
    expect((await measureRoster(page)).pageScrollW, '390: ページが横に溢れる').toBeLessThanOrEqual(390);

    // 区切りのない 30 字の名前（次のドライバー）が「次:」の行と交代順の札で、カードの縁に切られない
    const clip = await page.locator('.session-driver-card').evaluate((card, long) => {
      const c = card.getBoundingClientRect();
      const inner = c.right - parseFloat(getComputedStyle(card).paddingRight);
      const rights = (sel: string) => Array.from(card.querySelectorAll(sel))
        .filter((e) => e.textContent?.includes(long))
        .map((e) => e.getBoundingClientRect().right);
      return { inner, next: rights('.session-next-name'), chips: rights('.rotation-lineup-name') };
    }, LONG_NAME);
    expect(clip.next.length, '「次:」の名前が 30 字の名前でない').toBe(1);
    expect(clip.chips.length, '交代順の札に 30 字の名前が無い').toBe(1);
    for (const right of [...clip.next, ...clip.chips]) expect(right, `390: 長い名前がカードの縁（${clip.inner}）で切れる`).toBeLessThanOrEqual(clip.inner + 0.5);

    // timer は要素層（`reset.css`）を読まないので、帯の逃がし余白（`scroll-padding-block-end`）は timer の `base.css` が持つ。帯のある画面（このセッション）では
    // 2 段の帯の最大の高さ 9.5rem ＝ 152px（`--dock-max-height`・safe-area はテストの端末では 0）。帯の無い画面（ロビー）は 6rem のまま（header-and-dock.spec.ts が測る）。
    // 40rem 未満だけ（#554）。
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollPaddingBottom), '390: 帯のあるセッションの scroll-padding-block-end が 9.5rem でない').toBe('152px');

    // Tab は「完成!」まで帯に隠れない。
    // 先に通知のヒントを閉じる（#447 段 2）。共通の見出しの分だけ計器のカードが下がり、ヒントが出たままの 390×460 では
    // 頁の先頭で帯が留まらない（カードの上端に阻まれる）。留まった帯の上を Tab が通る場面を作れず、下の検査が空振りした
    await page.locator('.notify-hint').getByRole('button', { name: '閉じる' }).click();
    await expectTabNeverUnderDock(page, '完成!', 'timer セッション（390）');

    // 40rem 以上は流れの中
    await page.setViewportSize({ width: 1280, height: 900 });
    expect((await measureDock(dock)).position, '40rem 以上で帯が流れの中に戻っていない').toBe('static');
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollPaddingBottom), '1280: scroll-padding は 40rem 以上に掛けない（6rem の既定が @media の外へ漏れない）').toBe('auto');

    // セッション（390・高い画面）: 計器の帯の主（一時停止）と終える区画の「完成!」が見えてから測る
    await page.setViewportSize({ width: 390, height: 800 });
    await expect(page.getByRole('button', { name: '一時停止', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: '完成!', exact: true })).toBeVisible();
    await expectScreen(page, 'timer セッション（390）', 6, { minTargets: 6 + 10 });

    // 「ルーム」のタブ（パスフレーズ・自己退出など。招待は見出しへ移った）
    await page.getByRole('tab', { name: 'ルーム' }).click();
    await expect(page.getByRole('tab', { name: 'ルーム' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('.session-room')).toBeVisible();
    await expectScreen(page, 'timer ルームのタブ（390）', 2);
    await page.getByRole('tab', { name: 'セッション' }).click();
    await expect(page.getByRole('button', { name: '完成!', exact: true })).toBeVisible();

    // 確認ダイアログ（「途中で終える」）: 取消と確定が見えてから測る。測ったら取り消す
    await page.getByRole('button', { name: '途中で終える' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('button', { name: '終える（記録なし）' })).toBeVisible();
    // 最小数は当たりを測るダイアログの中のボタン数（取消と確定の 2 つ）。背景の画面のボタンは別に数える
    await expectScreen(page, 'timer 確認ダイアログ（390）', 2, { scope: '[role="dialog"]' });
    expect((await scanButtons(page)).uiButtons, '確認ダイアログ: 背景の画面のボタンが描かれていない').toBeGreaterThanOrEqual(8);
    expect((await scanButtons(page, '[role="dialog"]')).hits, '確認ダイアログの当たりは取消と確定の 2 つ').toHaveLength(2);
    await dialog.getByRole('button', { name: 'キャンセル' }).click();
    await expect(dialog).toBeHidden();
  });

  test('Given 幅 390 のセッション（参加者 6 人・30 字の名前を含む） / When 完成にしてまとめを開く / Then 素のボタンは許可したものだけで、当たりが 44px 以上で重ならない', async ({ page }) => {
    // 30 字の名前は、まとめのドライバー別に並ぶ（代理も回数を持つ）。名前の切り詰めが外れると横に溢れるので、割る前と同じ名簿で測る
    await startSessionWithRoster(page);
    await page.setViewportSize({ width: 390, height: 800 });
    await expect(page.getByRole('button', { name: '完成!', exact: true })).toBeVisible();

    // まとめ: 完成! → 確認 → まとめ画面（新しいセッション）が見えてから測る。まとめは完成にすると戻れないので、この test だけが完成にする
    await page.getByRole('button', { name: '完成!', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: '完成として記録する' }).click();
    await expect(page.locator('.summary')).toBeVisible();
    await expect(page.getByRole('button', { name: /新しいセッション/ })).toBeVisible();
    await expectScreen(page, 'timer まとめ（390）', 1);
  });
});
