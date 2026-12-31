/**
 * 玄関 LP のシナリオ。
 *
 * - `@core #7` — 実ブラウザで描画されること。`@smoke` は HTTP しか見ないので、
 *   **資材が 200 で返っていても JS が例外で止まっていれば気づけない**。
 * - `@core #274` — 見つからないルームの参加用 URL で、名乗らされずに知らされること。
 *   **入室の枠を 1 つ使う**（照会は無かったときだけ消費する。枠の設定値の正本は
 *   `docs/superpowers/specs/2026-08-14-ip-rate-limit-design.md` D2。**数値をここへ写さない**。
 *   影響は無視できる）。
 * - タグ無し #10 — 札を選ぶと各ツールが開くこと（`local` 専用の回帰）。
 * - タグ無し #249 — 端末の記録への入口（`?view=history`）と、繋がらないときの玄関
 *   （`local` 専用。実ルームの枠を使い、WS を成立させない細工も要る）。
 * - タグ無し #671 — 「記録を見る」から roulette・agenda・checkin・track の記録の画面へ行き、戻れること
 *   （`local` 専用。実ルームを 1 つ作る）。
 * - タグ無し #633 — 前に作ったルーム名を覚えて作成画面に入れ直し、候補から選べて消せること
 *   （`local` 専用。実ルームを 3 つ作る）。
 */
import { expect, test } from '../fixtures/test';
import { expectScreenAcrossWidths } from '../support/a11y';
import type { Page } from '@playwright/test';
import { TOOL_PATHS } from '../support/tool-lists';

test.describe('@core 玄関 LP が実ブラウザで描画される', () => {
  test('Given 稼働中のサイト / When / をブラウザで開く / Then 主要な要素が見え、コンソールエラーが無い', async ({
    page,
    consoleWatcher,
  }) => {
    // Given / When: 玄関を開く
    await page.goto('/');

    // Then その1: 名乗りが出ている
    await expect(page.getByRole('heading', { level: 1, name: 'Tasuki' })).toBeVisible();

    // Then その2: **ルームを作る画面である**（#95 S5a で玄関がハブになった）。
    //             札は選択画面に移ったので、ここには出ない
    await expect(page.getByLabel('ルーム名')).toBeVisible();
    await expect(page.getByLabel('あなたの名前')).toBeVisible();
    await expect(page.getByRole('button', { name: 'ルームを作る' })).toBeVisible();

    // Then その3: コンソールにエラーが出ていない。
    //             読み出す前に読み込みが落ち着くのを待つ。固定時間の待機ではなく
    //             「通信が止まったこと」を待つので、遅い回線でも速い回線でも同じ意味になる。
    await page.waitForLoadState('networkidle');
    expect(consoleWatcher.errors.join('\n'), 'LP のコンソールエラー').toBe('');
  });
});

/**
 * 玄関から各ツールへ移動できること（#10・タグ無し = `local` 専用）。
 *
 * **行き先の URL だけを見てはいけない。** 断片は拡張子なしの経路を `/index.html` へ
 * 書き換えるので、配信が壊れていても包括フォールバック（LP）が 200 を返し続ける。
 * URL は変わるのに中身は LP のまま、という形で素通りする。
 * **そのアプリにしか無いものが見えること**まで確かめる。
 */
test.describe('選択画面の札から各ツールへ移動できる', () => {
  const TOOLS = [
    // **目印はそのアプリにしか無いものを選ぶ。** LP へ縮退していたら見えない。
    //
    // **どちらも `?room=` を解し、ハブで名乗った人はそのまま中に入る**（#95 S5b）。
    // 復帰の組の鍵（`tasuki:resume:<ルームコード>`）を 4 つの画面で揃えたからである
    // （D12）。したがって目印は名乗りの画面ではなく、ルームの中のものになる。
    //
    // poker のルームは**この段から遅延生成される**（D8）。ハブで作ったルームには
    // ラウンドが無く、S5a までは入口の門に阻まれて入れなかった。
    { card: 'TDD Mob Pro Timer', path: '/timer/', landmark: 'セッションを開始' },
    { card: 'Planning Poker', path: '/poker/', landmark: '票を公開する' },
    // お題ツール（#91 PR 2）。目印は「場に出す」—— 玄関にも timer・poker にも無い
    { card: 'Topic Board', path: '/topic/', landmark: '場に出す' },
    // 進行タイマー（#429）。目印は組む画面の「サンプルから選ぶ」のボタン
    { card: 'Agenda Timer', path: '/agenda/', landmark: /サンプルから選ぶ/ },
    // Check-in Cards（#406）。目印は選ぶ画面の「ランダム」（玄関にも他のツールにも無い）。名前ちょうどで当てる（小見出しの「…からランダム」にも部分一致で当たる・#635）
    { card: 'Check-in Cards', path: '/checkin/', landmark: /^ランダム$/ },
    // うちわけ（#476）。目印は持ち帰りの「Markdown でコピー」（玄関にも他のツールの入った直後の画面にも無い）
    { card: 'Uchiwake', path: '/track/', landmark: /^Markdown でコピー$/ },
    // 投票（#573）。目印は始める形の「始める」（名前ちょうどで当てる。玄関にも他のツールの入った直後の画面にも無い）
    { card: 'Quick Vote', path: '/vote/', landmark: /^はい／いいえ$/ },
    // あみだくじ（#735）。目印は用意の画面の「テンプレート」ボタン（玄関にも他のツールにも無い。`apps/amida-web/src/copy.ts` の TEMPLATE_TOGGLE）。
    // 「行き先を足す」は #764 で常に 1 つある空の入力欄（textbox）になりボタンではなくなった
    { card: 'Amida', path: '/amida/', landmark: /^テンプレート$/ },
    // メモ（#956）。目印は入力欄の「足す」（玄関には無い。`apps/memo-web/src/copy.ts` の ADD_BUTTON）
    { card: 'Memo', path: '/memo/', landmark: /^足す$/ },
  ] as const;

  // 道具を足して、この表へ足し忘れたら落とす。ダイスは札に載せない道具（dice-hub.spec.ts）、
  // ルーレットの札から開く道は roulette.spec.ts（`openRouletteTool`）が通る
  expect([...TOOLS.map((tool) => tool.path), '/dice/', '/roulette/'].sort()).toEqual([...TOOL_PATHS].sort());

  for (const tool of TOOLS) {
    test(`Given 選択画面 / When ${tool.card} の札を選ぶ / Then ${tool.path} が開く`, async ({
      page,
    }) => {
      // Given: ハブでルームを作ると、札が並ぶ選択画面になる（#95 S5a）
      await page.goto('/');
      await page.getByLabel('ルーム名').fill('玄関の回帰');
      await page.getByLabel('あなたの名前').fill('あや');
      await page.getByRole('button', { name: 'ルームを作る' }).click();
      const card = page
        .getByRole('list', { name: 'ツール' })
        .getByRole('link', { name: new RegExp(tool.card) });
      await expect(card).toHaveCount(1);

      // When: 札を選ぶ
      await card.click();

      // Then その1: そのツールの公開パスへ移動している。
      //             `toContain` は使わない。`/timer/` は `/poker/` を含まないが、
      //             接頭辞の判定は入れ子で恒真になりうる（実測済み・routing.spec.ts 参照）
      await expect
        .poll(() => new URL(page.url()).pathname, { message: `${tool.card} の行き先` })
        .toBe(tool.path);

      // Then その2: **そのアプリが実際に描画されている。**
      //             LP へ縮退していれば、この目印は無い
      await expect(page.getByRole('button', { name: tool.landmark })).toBeVisible();
    });
  }
});

/**
 * ハブの往復（#95 S5a・#247 の R1 / R2 / R3 / R4 / R6）。
 *
 * **ここでしか見られないのは「2 人が同じ名簿を見ていること」と「ツールを行き来しても
 * 名簿と状態が保たれること」である。** 単体テストは片方の画面しか持たず、
 * サーバーの実 WS テストは画面を持たない。
 *
 * `openPeer` で**別の文脈**を開くこと。同じ文脈の 2 枚目は `localStorage` を共有するので、
 * S4b の復帰が働いて同一人物として戻り、2 人に見えない（fixtures/test.ts の注記）。
 */
test.describe('ハブでルームを作り、名乗って、道具を行き来できる', () => {
  test('Given 作成者と参加者 / When 参加用 URL から名乗って timer を往復する / Then 名簿が揃い、状態が残る', async ({
    page,
    openPeer,
  }) => {
    // Given: 作成者がルームを作る（R1）
    await page.goto('/');
    await page.getByLabel('ルーム名').fill('往復のルーム');
    await page.getByLabel('あなたの名前').fill('あや');
    await page.getByRole('button', { name: 'ルームを作る' }).click();

    // **参加用 URL は画面に出ているものを読む。** `page.url()` を使うと、
    // 生成が壊れていても自分の居場所が返るだけで緑になる（#76 F-1 と同じ罠）
    const invite = page.getByLabel('参加用 URL');
    await expect(invite, '選択画面の参加用 URL').toBeVisible();
    const inviteUrl = await invite.inputValue();
    expect(new URL(inviteUrl).pathname, `参加用 URL（${inviteUrl}）`).toBe('/');

    // When: 別の人がその URL から名乗る（R2）
    const guest = await openPeer('hub-guest');
    await guest.page.goto(inviteUrl);
    await guest.page.getByLabel('あなたの名前').fill('いずみ');
    await guest.page.getByRole('button', { name: '参加する' }).click();

    // Then その1: **双方の一覧に相手が出る**（R3）。片方だけ見ると、
    //             自分の操作の結果と配信を区別できない
    const hostRoster = page.getByRole('list', { name: '参加者' });
    const guestRoster = guest.page.getByRole('list', { name: '参加者' });
    await expect(hostRoster).toContainText('いずみ');
    await expect(guestRoster).toContainText('あや');

    // When: 参加者が timer を選ぶ（R4）
    await guest.page
      .getByRole('list', { name: 'ツール' })
      .getByRole('link', { name: /TDD Mob Pro Timer/ })
      .click();

    // Then その2: timer が開き、ルームコードを引き継いでいる
    await expect
      .poll(() => new URL(guest.page.url()).pathname, { message: 'timer の行き先' })
      .toBe('/timer/');
    expect(new URL(guest.page.url()).searchParams.get('room'), 'timer へ渡った room').not.toBeNull();

    // Then その3: **選択画面に居る作成者は、timer の一覧に出ない**（R6 の裏返し）。
    //             ここが出るなら、在席での絞り込みが効いていない
    await expect(guest.page.getByText('あや', { exact: false }).first()).toBeHidden({
      timeout: 2000,
    });

    // Then その4: 作成者の選択画面では、参加者が timer に居ることが分かる
    await expect(hostRoster).toContainText('にいます');
  });
});

/**
 * 選択画面 → poker → 選択画面 → timer の往復（#95 S5b・#248 の R4 / R5）。
 *
 * **S5b でしか見られないのは「1 つのルームで両方の道具を使えること」である。**
 * S5a までハブで作ったルームは timer の状態しか持たず、poker を選ぶと入口の門に
 * 阻まれていた。ツール状態の遅延生成（D8）がその門を置き換えたことを、実画面で見る。
 *
 * 相手側の選択画面に「どの道具に居るか」が出ること（R5）も、ここでしか確かめられない
 * —— サーバーの実 WS テストは画面を持たず、単体テストは相手の画面を持たない。
 */
test.describe('選択画面から両方の道具を行き来できる（#95 S5b）', () => {
  test('Given 2 人が居るルーム / When 片方が poker と timer を往復する / Then どちらにも入れ、相手にも居場所が見える', async ({
    page,
    openPeer,
  }) => {
    // Given: 作成者がルームを作り、もう 1 人が参加用 URL から名乗る
    await page.goto('/');
    await page.getByLabel('ルーム名').fill('両方の道具');
    await page.getByLabel('あなたの名前').fill('あや');
    await page.getByRole('button', { name: 'ルームを作る' }).click();
    const invite = page.getByLabel('参加用 URL');
    await expect(invite, '選択画面の参加用 URL').toBeVisible();
    const inviteUrl = await invite.inputValue();

    const guest = await openPeer('both-tools-guest');
    await guest.page.goto(inviteUrl);
    await guest.page.getByLabel('あなたの名前').fill('いずみ');
    await guest.page.getByRole('button', { name: '参加する' }).click();
    const hostRoster = page.getByRole('list', { name: '参加者' });
    await expect(hostRoster).toContainText('いずみ');

    // When その1: 参加者が poker を選ぶ（**ラウンドはこのとき生まれる**・D8）
    await guest.page
      .getByRole('list', { name: 'ツール' })
      .getByRole('link', { name: /Planning Poker/ })
      .click();

    // Then その1: 名乗り直さずにルームの中に居る（ハブの復帰の組がそのまま効く）
    await expect
      .poll(() => new URL(guest.page.url()).pathname, { message: 'poker の行き先' })
      .toBe('/poker/');
    await expect(guest.page.getByRole('button', { name: '票を公開する' })).toBeVisible();
    await expect(guest.page.getByText('いずみ')).toBeVisible();

    // Then その2: 作成者の選択画面に、相手が poker に居ることが出る（R5）
    await expect(hostRoster).toContainText('Planning Poker にいます');

    // When その2: 選択画面へ戻り、今度は timer を選ぶ
    await guest.page.goto(inviteUrl);
    await guest.page
      .getByRole('list', { name: 'ツール' })
      .getByRole('link', { name: /TDD Mob Pro Timer/ })
      .click();

    // Then その3: timer にも名乗り直さずに入れる（同じルームが両方の状態を持つ）
    await expect
      .poll(() => new URL(guest.page.url()).pathname, { message: 'timer の行き先' })
      .toBe('/timer/');
    await expect(guest.page.getByRole('button', { name: 'セッションを開始' })).toBeVisible();

    // Then その4: 居場所の表示も追従する（poker から timer へ移ったことが相手に見える）
    await expect(hostRoster).toContainText('TDD Mob Pro Timer にいます');
    await expect(hostRoster).not.toContainText('Planning Poker にいます');
  });
});

/**
 * 端末の記録への入口（#95 S5c・#249。利用者の申し送り 2026-09-14）。
 *
 * **撤去した旧入口（timer の `Setup`）は「ルームに入っていなくても記録を見られる」
 * という性質を持っていた。** その性質を保つために、入口を玄関と選択画面の両方へ置き、
 * 行き先を `?view=history` という URL の形にした（`apps/timer-web/src/ui/entry.ts`）。
 *
 * **ここでしか見られないのは「別のアプリへ渡って戻ってくる」ことである。**
 * 玄関（`apps/landing`）と timer（`apps/timer-web`）は別バンドルで、間に Caddy の
 * 断片が挟まる。単体テストはどちらか片方の中しか見ないので、
 * **`/timer/?view=history` が実際に配信されるか**も、**戻り先が開いた元に一致するか**も
 * 確かめられない。
 *
 * **ルーム名に日本語を使う。** ルームコードにはルーム名がそのまま入る（例: `朝会モブ-a1b2`）
 * ので、日本語のコードが記録の画面へ運ばれ、同じ値で戻ることを見られる。
 * **符号化そのもの（`encodeURIComponent` の抜け）はここでは捕まえない。** コードは
 * 文字・数字以外を `-` に置き換えて作られ（`apps/tasuki-sync/src/adapters/nanoid-code-gen.ts`）、
 * 日本語は抜けてもブラウザが符号化するので、値が変わらない。符号化は単体テスト
 * （`apps/landing/tests/history-link.test.tsx`）が守る。
 */
test.describe('玄関と選択画面から端末の記録を見て、開いた元へ戻れる（#249）', () => {
  /** 履歴の画面。**見出しで掴む** —— 空でも記録があっても、ここだけは必ず出る。 */
  function historyHeading(page: Page) {
    return page.getByRole('heading', { name: '完了記録の履歴' });
  }

  test('Given ルームに入っていない玄関 / When 記録を見る / Then 履歴が出て、戻ると玄関へ帰る', async ({
    page,
  }) => {
    // Given: ルームを作る前の玄関（**ルームに入っていない**状態）
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'ルームを作る' })).toBeVisible();

    // When: 記録への入口を開き、記録を持つ道具の道が並ぶ（poker・topic は無い）
    await page.getByRole('button', { name: '記録を見る' }).click();
    await expect(page.getByRole('link', { name: 'Planning Poker' }), '記録を持たない道具').toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Topic Board' }), '記録を持たない道具').toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Uchiwake の記録' }), 'track の道').toHaveAttribute('href', '/track/?view=saved');
    // timer の道をたどる
    await page.getByRole('link', { name: 'TDD Mob Pro Timer の記録' }).click();

    // Then その1: timer の履歴が実際に描画されている。
    //             **パスまで見る** —— 玄関へ縮退していればこの見出しは無いが、
    //             行き先そのものが間違っていても気づけるように両方を固定する
    await expect
      .poll(() => new URL(page.url()).pathname, { message: '記録の行き先' })
      .toBe('/timer/');
    await expect(historyHeading(page), '履歴の見出し').toBeVisible();
    // 履歴の画面も、4 つの幅で横に溢れず、操作は押せる大きさで重ならない（#316 PR 4・E4・E5）
    await expectScreenAcrossWidths(page, 'timer 履歴', 1);

    // When: 戻る
    await page.getByRole('button', { name: '戻る' }).click();

    // Then その2: **開いた元（玄関そのもの）へ帰る。** ルームコードは載らない
    await expect.poll(() => new URL(page.url()).pathname, { message: '戻り先' }).toBe('/');
    expect(new URL(page.url()).searchParams.get('room'), '戻り先に載ったルーム').toBeNull();
    await expect(page.getByRole('button', { name: 'ルームを作る' })).toBeVisible();
  });

  test('Given 選択画面 / When 記録を見る / Then 履歴が出て、戻ると同じルームの選択画面へ帰る', async ({
    page,
  }) => {
    // Given: 玄関でルームを作ると選択画面になる。**ルーム名は日本語**（日本語のコードが行って戻る）
    await page.goto('/');
    await page.getByLabel('ルーム名').fill('記録の回帰');
    await page.getByLabel('あなたの名前').fill('あや');
    await page.getByRole('button', { name: 'ルームを作る' }).click();
    await expect(page.getByRole('list', { name: 'ツール' })).toBeVisible();
    const code = new URL(page.url()).searchParams.get('room');
    expect(code, '選択画面のルームコード').not.toBeNull();
    expect(code, 'ルーム名が日本語のままコードに入っている').toContain('記録の回帰');

    // When: 選択画面の記録への入口をたどる
    await page.getByRole('button', { name: '記録を見る' }).click();
    await page.getByRole('link', { name: 'TDD Mob Pro Timer の記録' }).click();

    // Then その1: 履歴が出て、**どのルームから来たかを URL が運んでいる**
    await expect
      .poll(() => new URL(page.url()).pathname, { message: '記録の行き先' })
      .toBe('/timer/');
    expect(new URL(page.url()).searchParams.get('room'), '記録へ運ばれたルーム').toBe(code);
    await expect(historyHeading(page), '履歴の見出し').toBeVisible();

    // Then その2: **記録を見ているだけでは timer の画面にならない。**
    //             ここが出るなら入口の判定が `?room=` を先に見ている
    await expect(
      page.getByRole('button', { name: 'セッションを開始' }),
      '記録を見るだけのつもりで timer のロビーに着いている',
    ).toHaveCount(0);

    // When: 戻る
    await page.getByRole('button', { name: '戻る' }).click();

    // Then その3: **開いた元（同じルームの選択画面）へ帰る。**
    //             戻り先が別のルームを指せば、ここで食い違う
    await expect.poll(() => new URL(page.url()).pathname, { message: '戻り先' }).toBe('/');
    expect(new URL(page.url()).searchParams.get('room'), '戻り先のルーム').toBe(code);

    // Then その4: 名乗り直しを求められず、選択画面がそのまま出る
    //             （復帰の組が効いている。作成画面へ落ちていれば札は無い）
    await expect(page.getByRole('list', { name: 'ツール' }), '選択画面の札').toBeVisible();
    await expect(page.getByLabel('参加用 URL'), '選択画面の参加用 URL').toBeVisible();
  });
});

/**
 * 玄関の「記録を見る」から、timer 以外の 4 本の道をたどる（#671・設計 1.5）。
 *
 * **ここでしか見られないのは、道の行き先が別バンドルで実際に記録の画面になること。**
 * 玄関の単体テストは href の文字列までしか見ない。道具の側の単体テストは、
 * 玄関の作る URL（`?view=history` / `?view=saved`・`&room=`）を知らない。
 * 片方の名前が変わると、両方の単体テストは緑のまま、道が道具のロビーへ着く。
 *
 * timer の道は上の #249 の 2 本がたどる。記録の画面はどれも h1 が「この端末の記録」。
 */
test.describe('玄関の「記録を見る」から各道具の記録の画面へ行き、戻れる（#671）', () => {
  const ROADS = [
    { link: 'Facilitator Roulette の記録', path: '/roulette/', view: 'history' },
    { link: 'Agenda Timer の記録', path: '/agenda/', view: 'history' },
    { link: 'Check-in Cards の記録', path: '/checkin/', view: 'history' },
    { link: 'Uchiwake の記録', path: '/track/', view: 'saved' },
  ] as const;

  for (const road of ROADS) {
    test(`Given ルームに入っていない玄関 / When 「${road.link}」をたどる / Then 記録の画面が出て、最初の画面へ戻れる`, async ({
      page,
    }) => {
      // Given: ルームを作る前の玄関
      await page.goto('/');
      await expect(page.getByRole('button', { name: 'ルームを作る' })).toBeVisible();

      // When: 記録への入口を開き、道をたどる
      await page.getByRole('button', { name: '記録を見る' }).click();
      await page.getByRole('link', { name: road.link, exact: true }).click();

      // Then その1: 行き先のパスと view が合い、ルームは載らず、記録の画面の見出しが出る
      await expect.poll(() => new URL(page.url()).pathname, { message: '記録の行き先' }).toBe(road.path);
      expect(new URL(page.url()).searchParams.get('view'), '記録の view').toBe(road.view);
      expect(new URL(page.url()).searchParams.get('room'), '記録へ運ばれたルーム').toBeNull();
      await expect(page.getByRole('heading', { level: 1, name: 'この端末の記録', exact: true }), '記録の画面の見出し').toBeVisible();

      // When: 戻る
      await page.getByRole('link', { name: '最初の画面へ戻る', exact: true }).click();

      // Then その2: 玄関へ帰る
      await expect.poll(() => new URL(page.url()).pathname, { message: '戻り先' }).toBe('/');
      await expect(page.getByRole('button', { name: 'ルームを作る' })).toBeVisible();
    });
  }

  // ルームは 1 つだけ作り、4 本を順にたどる（入室の枠を余計に使わない）
  test('Given 選択画面 / When 4 本の道を順にたどる / Then どれもルームを運んだ記録の画面が出て、同じルームの選択画面へ戻れる', async ({
    page,
  }) => {
    // Given: ルームを作ると選択画面になる。**ルーム名は日本語**（日本語のコードが運ばれ、同じ値で戻る。符号化そのものは単体テストが守る）
    await page.goto('/');
    await page.getByLabel('ルーム名').fill('記録の道');
    await page.getByLabel('あなたの名前').fill('あや');
    await page.getByRole('button', { name: 'ルームを作る' }).click();
    await expect(page.getByRole('list', { name: 'ツール' })).toBeVisible();
    const code = new URL(page.url()).searchParams.get('room');
    expect(code, '選択画面のルームコード').toContain('記録の道');

    for (const road of ROADS) {
      // When: 選択画面の記録への入口から道をたどる
      await page.getByRole('button', { name: '記録を見る' }).click();
      await page.getByRole('link', { name: road.link, exact: true }).click();

      // Then その1: 記録の画面が出て、どのルームから来たかを URL が運んでいる
      await expect.poll(() => new URL(page.url()).pathname, { message: `${road.link} の行き先` }).toBe(road.path);
      expect(new URL(page.url()).searchParams.get('view'), `${road.link} の view`).toBe(road.view);
      expect(new URL(page.url()).searchParams.get('room'), `${road.link} へ運ばれたルーム`).toBe(code);
      await expect(page.getByRole('heading', { level: 1, name: 'この端末の記録', exact: true }), `${road.link} の見出し`).toBeVisible();

      // When: ルームへ戻る
      await page.getByRole('link', { name: 'ルームへ戻る', exact: true }).click();

      // Then その2: 同じルームの選択画面へ帰る（戻り先が別のルームを指せば食い違う）
      await expect.poll(() => new URL(page.url()).pathname, { message: `${road.link} からの戻り先` }).toBe('/');
      expect(new URL(page.url()).searchParams.get('room'), `${road.link} からの戻り先のルーム`).toBe(code);
      await expect(page.getByRole('list', { name: 'ツール' }), '選択画面の札').toBeVisible();
    }
  });
});

/**
 * 玄関の同期サーバーへ繋がらないときの見え方（#249・#76 F-2 の回帰防止）。
 *
 * **作成と参加のフォームは #95 S5c で玄関へ集まった。** 押せないボタンはここにしか
 * 無くなったので、「繋がらないと押せない」ことを見張る場所もここになる
 * （poker 側の同じシナリオは、押せないボタンを失って「入室を待つ画面」の告知だけを見ている）。
 *
 * **サーバーは止めない。** 止めると全 worker の共有資源が消え、無関係なシナリオを
 * 巻き込む（`playwright.config.ts` は local で並列実行する）。代わりに、そのページの
 * **ハブの WS だけ**を成立させない。`connectToServer()` を呼ばないので実サーバーには
 * 一切触れず、クライアントから見た状態（一度も繋がっていない）はサーバーを
 * 落としたときと同じになる。
 */
test.describe('玄関の同期サーバーへ繋がらないことが画面から分かる（#249）', () => {
  /**
   * そのページの**ハブの WS だけ**を成立させない。
   *
   * **`?tool=` を持つ接続（timer / poker）は掴まない。** 入口は `/ws` の 1 本になり、
   * 振り分けはクエリだけで決まる（`apps/tasuki-sync/src/adapters/ws-adapter.ts` の
   * `protocolFromRequestUrl`）ので、パスだけで掴むとツール側の接続まで巻き添えになる。
   */
  async function hubSyncIsDown(page: Page): Promise<void> {
    await page.routeWebSocket(
      (url) => url.pathname === '/ws' && !url.searchParams.has('tool'),
      (ws) => {
        void ws.close();
      },
    );
  }

  /** 接続の告知。**`role` まで含めて掴む。** 読み上げに乗ることが F-2 の要件である。 */
  function unreachableAlert(page: Page) {
    return page.getByRole('alert');
  }

  test('Given ハブへ繋がらない / When 玄関を開く / Then ルームを作れないことが読み上げ可能な形で示される', async ({
    page,
  }) => {
    // Given: ハブの接続を成立させない
    await hubSyncIsDown(page);

    // When: 玄関を開く
    await page.goto('/');

    // Then その1: **読み上げに乗る形で**、繋がらないことが伝わっている
    const notice = unreachableAlert(page);
    await expect(notice, '接続できないことの告知').toHaveCount(1);
    await expect(notice).toContainText('同期サーバーに接続できません');

    // Then その2: 復旧まで何ができないかが書かれている（一時的な状態として案内しない）
    await expect(notice, '復旧まで何ができないかの説明').toContainText(
      'ルームの作成と参加はできません',
    );

    // Then その3: **押せない。** 未接続で押せると、送った command が黙って積まれるだけで
    //             画面は何も返さない（#76 F-2 の「使い物にならない」の正体）
    await expect(
      page.getByRole('button', { name: 'ルームを作る' }),
      '繋がっていないのに作成が押せる',
    ).toBeDisabled();
  });

  test('Given ハブへ繋がらない / When 参加用 URL を開く / Then 参加できないことが読み上げ可能な形で示される', async ({
    page,
    openPeer,
  }) => {
    // Given: **実在するルームの参加用 URL を用意する。** 作り話のコードで代用すると、
    //        参加画面が出る条件（`?room=` があること）しか見ないテストになる
    await page.goto('/');
    await page.getByLabel('ルーム名').fill('繋がらない玄関');
    await page.getByLabel('あなたの名前').fill('あや');
    await page.getByRole('button', { name: 'ルームを作る' }).click();
    const invite = page.getByLabel('参加用 URL');
    await expect(invite, '選択画面の参加用 URL').toBeVisible();
    const inviteUrl = await invite.inputValue();

    // Given: **別の文脈**で開く（同じ文脈の 2 枚目は復帰の組を共有して名乗りを求められない）。
    //        その文脈のハブの接続だけを成立させない
    const guest = await openPeer('hub-offline-guest');
    await hubSyncIsDown(guest.page);

    // When: 参加用 URL を開く
    await guest.page.goto(inviteUrl);

    // Then その1: 参加の画面に着いている（作成の画面ではない）
    await expect(
      guest.page.getByRole('button', { name: '参加する' }),
      '参加の画面',
    ).toBeVisible();

    // Then その2: **読み上げに乗る形で**、繋がらないことが伝わっている
    const notice = unreachableAlert(guest.page);
    await expect(notice, '接続できないことの告知').toHaveCount(1);
    await expect(notice).toContainText('同期サーバーに接続できません');
    await expect(notice, '復旧まで何ができないかの説明').toContainText(
      'ルームの作成と参加はできません',
    );

    // Then その3: **押せない**
    await expect(
      guest.page.getByRole('button', { name: '参加する' }),
      '繋がっていないのに参加が押せる',
    ).toBeDisabled();

    // Then その4: **対照。** 細工していない作成者の側は繋がったままである。
    //             **見るのは作成者自身（あや）の行である** —— 参加者は繋がれず名乗って
    //             いないので、相手の名前はここに原理的に出ない。名簿が出ていること自体が
    //             「作成者のハブ接続が生きていて roster を受け取れている」ことの証拠になる。
    //             **肯定で見る** —— 「告知が出ていない」だけでは、作成者の側も一緒に
    //             死んでいる場合と区別が付かない
    await expect(page.getByRole('list', { name: '参加者' }), '作成者自身の名簿').toContainText(
      'あや',
    );
    await expect(
      page.getByText('接続が切れました'),
      '細工していない側にまで切断の告知が出ている',
    ).toHaveCount(0);
  });
});

/**
 * 見つからないルームの参加用 URL が行き止まりにならない（#274・#76 J-1）。
 *
 * 壊れていた頃は、終了したルームのリンクでも参加フォームが出て、**名前を入れて
 * 送信して初めて**「見つかりません」に変わった。
 *
 * **ルームを消す必要はない。** 存在しなかったコードで、サーバーは同じ経路
 * （`store.get` → `undefined`）を通る。
 *
 * ⚠ **このシナリオは入室の枠を 1 つ使う。** `room.check` は資源を引く前にレート判定を
 * 通り、**無かったときだけ** `consume` する。存在しないコードを指す照会は必ず
 * `ROOM_NOT_FOUND` で終わるので、そのぶんを消費する。枠は **IP 単位**で全 worker が
 * 1 つのバケツを共有している（`timer-sync-loss.spec.ts` の同じ注記を参照）。
 */
test.describe('@core 見つからないルームの参加用 URL', () => {
  test('Given 存在しないルームコード / When 玄関を開く / Then 名乗らされずに知らされる', async ({
    page,
  }) => {
    // When: 在らぬコードの参加用 URL を開く
    await page.goto('/?room=zzzzzzzz');

    // Then その1: **見出しが出るのを先に待つ。** 待たずに「フォームが無い」だけを
    //             見ると、まだ描画されていない画面に対しても緑になる
    await expect(
      page.getByRole('heading', { name: 'ルームが見つかりません' }),
      '不在の知らせ',
    ).toBeVisible();

    // Then その2: **名乗らされない。** これが #274 の本体である
    // ⚠ **不在を明示する。** `toBeHidden()` は要素が存在しなくても通ってしまうので、
    // 「無い」ことそのものを見る `toHaveCount(0)` にする（最終レビュー M5）。
    await expect(page.getByLabel('あなたの名前'), '名乗りフォーム').toHaveCount(0);

    // Then その3: **戻る道がある。** これが無いと行き止まりになる
    await expect(
      page.getByRole('link', { name: '新しいルームを作る' }),
      '戻る導線',
    ).toBeVisible();
  });
});

/**
 * 前に作ったルーム名を覚えて入れ直す（#633・タグ無し = `local` 専用。実ルームを 3 つ作る）。
 *
 * 単体（`apps/landing/tests/hub/recent-room-names-screen.test.tsx`）は保管庫と画面を jsdom で見る。
 * ここは**実ブラウザの `localStorage` が読み込みをまたいで残り、札が狭い幅でも崩れない**ことを見る。
 */
test.describe('玄関が前に作ったルーム名を覚えて入れ直す（#633）', () => {
  /** ルームを作り、選択画面に入ったところまで進める。 */
  async function createRoom(page: Page, roomName: string): Promise<void> {
    await page.goto('/');
    await page.getByLabel('ルーム名').fill(roomName);
    await page.getByLabel('あなたの名前').fill('あや');
    await page.getByRole('button', { name: 'ルームを作る' }).click();
    await expect(page.getByLabel('参加用 URL'), '選択画面').toBeVisible();
  }

  const candidates = (page: Page) => page.getByRole('list', { name: '前に作ったルーム' });

  test('Given 2 つのルームを作った / When 玄関を開き直す / Then 最後の名前が欄に入り、候補から選べて、消せる', async ({
    page,
  }) => {
    // Given: 2 つ作る（読み込みをまたいで端末に残る）
    await createRoom(page, '定例のモブ');
    await createRoom(page, '朝会モブ');

    // When: 玄関を開き直す
    await page.goto('/');

    // Then その1: 最後に作った名前が欄に入っている
    await expect(page.getByLabel('ルーム名')).toHaveValue('朝会モブ');

    // Then その2: 新しい順に候補の札が並ぶ
    await expect(candidates(page).getByRole('button', { name: '朝会モブ', exact: true })).toBeVisible();
    await expect(candidates(page).getByRole('button', { name: '定例のモブ', exact: true })).toBeVisible();
    // 札と消すボタンが 320px〜1920px で溢れず、押せる大きさで重ならない（docs/guides/procedures/live-check.md）
    // 測る操作: 札 2 枚 × (選ぶ・消す) + ルームを作る = 5 以上
    await expectScreenAcrossWidths(page, '玄関（ルーム名の候補あり）', 5);

    // 覚える上限いっぱい（100 文字。`MAX_REMEMBERED_ROOM_NAME`）の名前の札も、狭い幅で横に溢れず、押せる大きさを保つ（「…」で切れることまでは測っていない）。
    // ルームの枠を使わないよう、端末の保存へ直に置いて開き直す（鍵の綴りは `recent-room-names-store.ts`）
    const longName = 'あ'.repeat(100);
    await page.evaluate(
      (names) => localStorage.setItem('tasuki:recent-room-names', JSON.stringify(names)),
      [longName, '朝会モブ', '定例のモブ'],
    );
    await page.reload();
    await expect(candidates(page).getByRole('button', { name: longName, exact: true })).toBeVisible();
    // 測る操作: 札 3 枚 × (選ぶ・消す) + ルームを作る = 7 以上
    await expectScreenAcrossWidths(page, '玄関（100 文字の名前の札あり）', 7);
    // 後の手順のため、作った 2 つだけの保存へ戻す
    await page.evaluate(
      (names) => localStorage.setItem('tasuki:recent-room-names', JSON.stringify(names)),
      ['朝会モブ', '定例のモブ'],
    );
    await page.reload();
    await expect(page.getByLabel('ルーム名')).toHaveValue('朝会モブ');

    // When: 古いほうを選ぶ
    await candidates(page).getByRole('button', { name: '定例のモブ', exact: true }).click();
    // Then その3: 欄に入る（作成はしない）
    await expect(page.getByLabel('ルーム名')).toHaveValue('定例のモブ');
    await expect(page.getByRole('button', { name: 'ルームを作る' })).toBeVisible();

    // When: 新しいほうを候補から消す
    await page.getByRole('button', { name: '「朝会モブ」を候補から消す' }).click();
    // Then その4: 札から外れ、開き直しても戻ってこない（端末からも消えた）
    await expect(candidates(page).getByRole('button', { name: '朝会モブ', exact: true })).toHaveCount(0);
    await page.reload();
    await expect(page.getByLabel('ルーム名')).toHaveValue('定例のモブ');
    await expect(candidates(page).getByRole('button', { name: '朝会モブ', exact: true })).toHaveCount(0);
  });

  test('Given 端末の保存が壊れている / When 玄関を開く / Then 空の欄で見せ、作成できる', async ({ page }) => {
    // Given: 鍵の綴りは `apps/landing/src/hub/recent-room-names-store.ts` の RECENT_ROOM_NAMES_KEY
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('tasuki:recent-room-names', '{'));

    // When
    await page.reload();

    // Then: 欄は空で、候補は出ず、作成は止まらない
    await expect(page.getByLabel('ルーム名')).toHaveValue('');
    await expect(candidates(page)).toHaveCount(0);
    await page.getByLabel('あなたの名前').fill('あや');
    await page.getByRole('button', { name: 'ルームを作る' }).click();
    await expect(page.getByLabel('参加用 URL'), '選択画面').toBeVisible();
  });
});
