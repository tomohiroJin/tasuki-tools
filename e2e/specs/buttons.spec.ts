/**
 * ボタンと操作の並び（#316 PR 2・設計正本 D4〜D6・E6〜E8）: 玄関・poker・お題ツール（から移る agenda・ルーレット）。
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
 * 測る補助は `support/buttons.ts`。timer は `buttons-timer.spec.ts`、Check-in Cards とルーレットの「いつものメンツ」は `buttons-checkin-roulette.spec.ts`（#723 で割った）。
 */
import { expect, test } from '../fixtures/test';
import { expectFocusVisibleOnTab, expectReadable, expectScreenAcrossWidths, scanContrast } from '../support/a11y';
import { openAgendaFromHub } from '../support/agenda';
import { expectDockPinned, expectFocusNotHiddenByDock, expectScreen, measureDock, scanButtons } from '../support/buttons';
import { chooseCard, turnRecordingOn } from '../support/poker';
import { SPIN_WAIT_MS, addRouletteGuest, expectCardNameNotCovered, openRouletteFromHub, spinButton } from '../support/roulette';
import { openTopicTool, setTopic } from '../support/topic';

/** 進行タイマーの組む画面（空のとき）で測る操作の数の下限（サンプルから選ぶ・ステップを追加・戻るリンクなど。実測前の控えめな値） */
const AGENDA_BUILD_TARGETS = 3;
/** ステップのある組む画面で測る操作の数の下限（5 ステップ × 上へ・下へ・消す・−・＋・時間切れの 2 択に、上の 3 つが加わる。控えめな値） */
const AGENDA_BUILD_WITH_STEPS_TARGETS = 20;
/** 進行タイマーの進行中の画面で測る操作の数の下限（延長 3・一時停止・次へ・映す表示・スキップなど。実測前の控えめな値） */
const AGENDA_RUN_TARGETS = 8;

/** ルーレットの画面にある部品のボタン（戻る・QR コードを表示・招待リンクをコピー・回す・名前を追加・名前を消す） */
const ROULETTE_BUTTONS = 6;

test.describe('玄関と poker のボタンは部品で、押せる大きさがあり、下端の帯が留まる', () => {
  test('Given 幅 390 / When 名乗る・道具を選ぶ・参加を名乗る・投票中・公開後の画面を開く / Then 素のボタンは手札だけで、主は 1 つ以下で最後にあり、当たりが 44px 以上で重ならず、低い画面では帯が下端に接する', async ({ page, openPeer }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'ルームを作る' })).toBeVisible();
    await expectScreen(page, '玄関（名乗る）', 1);

    await page.getByLabel('あなたの名前').fill('buttons-p');
    await page.getByRole('button', { name: 'ルームを作る' }).click();
    await expect(page.getByRole('list', { name: 'ツール' })).toBeVisible();
    await expect(page.getByRole('button', { name: '参加用 URL をコピー' })).toBeVisible();
    await expectScreen(page, '玄関（道具選び）', 2);
    expect((await scanButtons(page)).groups.some((g) => g.names.includes('参加用 URL をコピー')), '玄関（道具選び）: 招待の操作の並びが描かれていない').toBe(true);
    const url = await page.getByLabel('参加用 URL').inputValue();

    const guest = await openPeer('buttons-p2');
    await guest.page.setViewportSize({ width: 390, height: 800 });
    await guest.page.goto(url);
    await expect(guest.page.getByRole('button', { name: '参加する' })).toBeVisible();
    await expectScreen(guest.page, '玄関（参加を名乗る）', 1);
    await guest.page.getByLabel('あなたの名前').fill('buttons-p2');
    await guest.page.getByRole('button', { name: '参加する' }).click();
    await guest.page.getByRole('list', { name: 'ツール' }).getByRole('link', { name: /Planning Poker/ }).click();
    await expect(guest.page.getByRole('heading', { name: 'プランニングポーカー' })).toBeVisible();

    await page.getByRole('list', { name: 'ツール' }).getByRole('link', { name: /Planning Poker/ }).click();
    await expect(page.getByRole('heading', { name: 'プランニングポーカー' })).toBeVisible();
    // 2 人が席に着いてから投票させる（先に 1 人だけで投票すると、その 1 人で揃って自動で公開される）
    await expect(page.getByText('参加者（2人）')).toBeVisible();
    await chooseCard(guest.page, '5');

    // 手札が描かれ、投票中の帯の主が見えてから測る
    await expect(page.getByRole('button', { name: '票を公開する' })).toBeVisible();
    await expect(page.getByRole('button', { name: '8', exact: true })).toBeVisible();
    await expectScreen(page, 'poker（投票中）', 3);
    expect((await scanButtons(page)).groups.some((g) => g.names.includes('票を公開する'))).toBe(true);

    // 帯（40rem 未満・低い画面）
    const dock = page.locator('.room-main > .ui-actions--dock');
    await expect(dock).toBeVisible();
    await page.setViewportSize({ width: 390, height: 460 });
    await expectDockPinned(page, dock, 'poker（投票中）');
    // 帯が Tab の行き先を隠さない。手札が帯のすぐ上で折り返す幅（320）で測る（390 では隠れる局面が出ない）
    await page.setViewportSize({ width: 320, height: 568 });
    await expectFocusNotHiddenByDock(page, dock, '☕', 'poker（投票中・320）');
    await page.setViewportSize({ width: 390, height: 460 });

    // 全員が投票すると自動で公開される（ホストの 8 で 2 人目が揃う）。公開ボタンは押さない。
    //   ポイントの選択は「記録する」を入れていて、開いた束があるときにしか出ない（#427・設計 D）ので、開票の前に入れる。
    //   記録しない帯に選択が出ないことは poker-estimate-log.spec.ts が見る
    await turnRecordingOn(page);
    await chooseCard(page, '8');
    await expect(page.getByRole('button', { name: '再投票' })).toBeVisible();
    await expectDockPinned(page, dock, 'poker（公開後）');
    await page.setViewportSize({ width: 390, height: 800 });
    await expectScreen(page, 'poker（公開後）', 3);
    const revealed = (await scanButtons(page)).groups.find((g) => g.names.includes('再投票'));
    expect(revealed?.names, '公開後の帯は「次のアイテムへ」「再投票」の順').toEqual(['次のアイテムへ', '再投票']);
    expect(revealed?.primaries).toEqual(['再投票']);
    //   帯の子の並びは「ポイント（任意）の選択 → 次のアイテムへ → 再投票」ちょうどこの順（選択は scanButtons の外なので別に測る）
    const dockChildren = await page.locator('.room-main > .ui-actions--dock > *').evaluateAll((els) =>
      els.map((el) => (el.tagName === 'SELECT' ? 'select' : (el.textContent ?? '').trim())),
    );
    expect(dockChildren, '公開後の帯の子の並び').toEqual(['select', '次のアイテムへ', '再投票']);

    // 40rem 以上では帯は流れの中にあり、画面に貼りつかない
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(page.getByRole('button', { name: '再投票' })).toBeVisible();
    expect((await measureDock(dock)).position, '40rem 以上で帯が流れの中に戻っていない').toBe('static');
  });
});

test.describe('お題ツールのボタンは部品で、押せる大きさがあり、「場に出す」の帯が留まる', () => {
  test('Given 幅 390 / When お題なし・作る欄を開いた・場のお題・下書きの状態を開く / Then 素のボタンはタブだけで、主は 1 つ以下で、当たりが 44px 以上で重ならず、低い画面では帯が下端に接する', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 460 });
    await openTopicTool(page, 'buttons-t');
    await expect(page.getByRole('button', { name: '場に出す' })).toBeVisible();
    await expectDockPinned(page, page.locator('.ui-actions--dock'), 'お題ツール', page.getByLabel('タイトル'));

    await page.setViewportSize({ width: 390, height: 800 });
    await expectScreen(page, 'お題ツール（お題なし）', 2);
    expect((await scanButtons(page)).groups.some((g) => g.names.includes('場に出す')), 'お題ツール: 場に出すの並びが描かれていない').toBe(true);

    // 作る欄（たたまれた <details>）を開く。開いて言語・難易度・作るボタンが見えるのを待つ
    await page.getByRole('region', { name: '定型や AI で作る' }).locator('summary').click();
    await expect(page.getByRole('button', { name: '定型から選ぶ' })).toBeVisible();
    await expectScreen(page, 'お題ツール（作る欄を開いた）', 3);

    await setTopic(page, 'FizzBuzz', '3 のときは Fizz を出す');
    await expect(page.getByRole('button', { name: '場から下げる' })).toBeVisible();
    await expectScreen(page, 'お題ツール（場のお題）', 4);
    const current = (await scanButtons(page)).groups.find((g) => g.names.includes('場から下げる'));
    expect(current, '場のお題の足の並びが描かれていない').toBeDefined();

    await page.getByRole('tab', { name: '下書き' }).click();
    await expect(page.getByRole('tab', { name: '下書き' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('.topic-foot-note')).toBeVisible();
    await expectScreen(page, 'お題ツール（下書き）', 3);

    // 同じルームでルーレット（#94 PR 3・ルームは足さない）。入る人を 2 人にするため、名前を 1 つ追加する
    await page.setViewportSize({ width: 390, height: 800 });
    await page.getByRole('link', { name: '選択画面へ戻る' }).click();
    await openRouletteFromHub(page);
    await addRouletteGuest(page, 'buttons-guest');
    await expect(spinButton(page)).toBeEnabled();
    await expectScreen(page, 'ルーレット（回す前）', ROULETTE_BUTTONS);

    // 回して止まった後（札の表・当たりの席が描かれてから測る）
    await spinButton(page).click();
    await expect(page.locator('.roulette-card.is-revealed')).toBeVisible({ timeout: SPIN_WAIT_MS });
    await expect(spinButton(page)).toBeEnabled();
    await expectScreen(page, 'ルーレット（止まった後）', ROULETTE_BUTTONS);

    // 320×640: 円盤・札・下端の帯が 1 画面に入るかが怪しい最小の画面。回して止まったあと、札の名前を突くと札に当たる
    await page.setViewportSize({ width: 320, height: 640 });
    //   利用者が下（入る人の一覧）まで読み進めたところで回す。札は画面の上へ外れているので、止まったら寄せる必要がある
    //   （先頭にいると札が最初から見え、寄せる処理を外しても緑のままになる・実測）
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    //   `click()` は押す前に自分でボタンを見える位置へ寄せてしまい、札も一緒に見えて検査が空振りする。DOM の click で押す
    await spinButton(page).evaluate((el) => (el as HTMLElement).click());
    await expect(spinButton(page)).toBeDisabled();
    await expect(spinButton(page)).toBeEnabled({ timeout: SPIN_WAIT_MS });
    await expectCardNameNotCovered(page);

    // 同じルームで進行タイマー（#429・ルームは足さない）。組む画面 → 進行中 → 映す表示を 4 つの幅で測る
    await page.setViewportSize({ width: 390, height: 800 });
    await page.getByRole('link', { name: '選択画面へ戻る' }).click();
    await openAgendaFromHub(page);
    await expect(page.getByRole('button', { name: 'サンプルから選ぶ', exact: true })).toBeVisible();
    await expectScreenAcrossWidths(page, '進行タイマー（組む）', AGENDA_BUILD_TARGETS);

    //   ステップがある組む画面（サンプルを下書きへ読み込んだ状態）。「上へ」「下へ」が 43×44 だった（#556 一覧 #23）。
    //   空の組む画面だけでは、行の中のボタンを 1 つも測らない
    await page.getByRole('button', { name: 'サンプルから選ぶ', exact: true }).click();
    await page.getByRole('button', { name: /サンプル：KPT のふりかえり/ }).click();
    await expect(page.locator('.builder-row').first()).toBeVisible();
    await expectScreenAcrossWidths(page, '進行タイマー（組む・ステップあり）', AGENDA_BUILD_WITH_STEPS_TARGETS);
    await page.getByRole('button', { name: 'ルームに読み込む', exact: true }).click();
    const startButton = page.getByRole('button', { name: '開始', exact: true });
    await expect(startButton).toBeEnabled();
    await startButton.click();
    await expect(page.getByRole('button', { name: '次へ', exact: true })).toBeVisible();
    await expect(page.locator('.dial-name')).toHaveText('K を出す');
    //   進行中の画面は、狭い幅で操作の帯を下端に固定する。帯の下に隠れた操作（「最初から」）は、スクロールして届く位置で押す。
    //   開始を押した本人の画面はページの先頭へ戻る（#455）ので、下端まで送ってから測る（それまでは組む画面の下端の位置のまま来ていた）
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expectScreenAcrossWidths(page, '進行タイマー（進行中）', AGENDA_RUN_TARGETS);
    //   「読み上げ」のボタンはふだん隠し（`ui-visually-hidden`）、キーボードのフォーカスのときだけ見せる。上の測定は隠した箱を測らないので、
    //   ここでフォーカスを当てて別に測る（見える・44px 以上・中央を突けばそのボタンに当たる・押すと読み上げの領域に文が入る）
    const speak = page.getByRole('button', { name: '読み上げ', exact: true });
    await speak.focus();
    //   プログラムのフォーカスで `:focus-visible` が付かないときは、キーボードで移す
    if (!(await speak.evaluate((el) => el.matches(':focus-visible')))) {
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
    }
    await expect(speak).toBeFocused();
    const claim = await speak.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const before = getComputedStyle(el, '::before');
      const bw = parseFloat(before.width) || 0, bh = parseFloat(before.height) || 0;
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      const hit = document.elementFromPoint(x, y);
      return { width: Math.max(r.width, bw), height: Math.max(r.height, bh), hitsSelf: hit === el || (hit !== null && el.contains(hit)) };
    });
    expect(claim.width, '読み上げのボタン（フォーカス）の幅').toBeGreaterThanOrEqual(44);
    expect(claim.height, '読み上げのボタン（フォーカス）の高さ').toBeGreaterThanOrEqual(44);
    expect(claim.hitsSelf, '読み上げのボタンの中央を突くとそのボタンに当たる').toBe(true);
    //   進行の通知（「いまのステップは …」）ではなく、要約（ステップ名に残りなどが続く）が入る
    await speak.click();
    await expect(page.locator('.agenda-live')).toHaveText(/^(?!いまのステップは).*K を出す/);
    //   止まった画面（進行中・1280）の文字が読める・Tab でフォーカスが見える。盤の SVG は aria-hidden で、中央の文字は HTML
    //   （`scanContrast` が測る span / p）。SVG の `<text>`（区画の番号）は対象外で、ここでは測らない
    await page.setViewportSize({ width: 1280, height: 900 });
    expectReadable(await scanContrast(page, 10), 8, []);
    await expectFocusVisibleOnTab(page);

    // 映す表示（盤と右の列だけ。帯を出してから測る（一時停止・次へ・手元の表示に戻る））
    await page.getByRole('button', { name: '映す表示', exact: true }).click();
    const exit = page.getByRole('button', { name: '手元の表示に戻る', exact: true });
    await expect(exit).toBeAttached();
    //   操作の帯は動かさないと `pointer-events: none` で隠れている（マウスで出ても 3 秒で戻る）。帯の中のボタンにフォーカスを置けば
    //   `:focus-within` で出たままになり、幅を変えても外れない。出してから測る（隠れたままだと当たりを突いても操作に当たらない）
    await exit.focus();
    await expect(exit).toBeFocused();
    await expectScreenAcrossWidths(page, '進行タイマー（映す表示）', 3);
  });
});
