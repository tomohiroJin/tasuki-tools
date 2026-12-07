/**
 * timer のシナリオ（完了後の「新しいセッション」・ナビ・運転中の人の退出）。`timer.spec.ts` から割った（#723）。
 *
 * - タグ無し #95 S5c — 完了後の「新しいセッション」（`local` 専用）。
 * - タグ無し #374 — ナビは直前に実際に運転した人（`local` 専用。3 人の輪と一時離脱を組む）。
 * - タグ無し #376 — 運転中の人が抜けたら一時離脱中の人を飛ばす（`local` 専用。同じく 3 人の輪を組む）。
 */
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { createRoom, currentDriverRow, joinAsDriver, lobbyRotationRow, screens, statusStrip } from '../support/timer';

const HOST = 'e2e-a';
const GUEST = 'e2e-b';

/**
 * 完了後の「新しいセッション」（#95 S5c・C-1・`local` 専用）。
 *
 * **ここでしか見られないのは、押した人自身の画面がロビーへ戻ること**と、
 * **そのルームで実際に次のセッションを始められることである。** 単体テストは片方の画面しか
 * 持たず、`session.act START` が走行中のルームで弾かれるかどうかは実サーバーにしか無い。
 *
 * 撤去の段では「同じルームの選択画面へ送る」形にしており、**そのルームの `phase` は
 * `celebration` のまま**だったので、戻ってきた人は完了画面に着く閉路になっていた。
 * 単体テストが `navigateTo` の引数しか見ていなかったので、誰も気づかなかった。
 *
 * **1 本目は「交代したうえで一時停止してから完成」させる**（レビュー ①）。
 * `session.complete` は一時停止中でも通り、`SessionCompleted` は時計を止めて一時停止も解く
 * （`isPaused: false`。#742）が、そのほかは畳み込まないので、完了したルームには
 * `running: false` / 止めた時計の残りと稼働の累計（`accumulatedElapsedMs > 0`） / 進んだ `currentIndex` が残る。
 * ここで `session.act START` を送ると、**前の残り時間から・前のドライバーから**次が走り出す。
 * 素直に完成させるだけではその枝（交代を挟んで一時停止してから完成）を通らない。
 *
 * **いまはこうなっている（#290）**: ルームが生きているなら、押した人も他の全員と
 * 同じく `phase.set` の snapshot でロビーへ戻るだけで、玄関へは送らない。かつては
 * 押した本人だけが玄関へ出されていたが、それ自体が誤りだった（本人だけがルームから
 * 追い出される）。玄関へ送るのはルームを失っているとき（`sessionLost`）だけである。
 */
test.describe('timer は完了後の「新しいセッション」で、押した人も含めてルームをロビーへ戻す', () => {
  test('Given 一時停止したまま完了した 2 人 / When 押した人が新しいセッションを選ぶ / Then 両方の画面がロビーへ戻り、押した人自身がそのルームで次を始められる', async ({
    page,
    openPeer,
  }) => {
    // Given: 2 人でセッションを開始し、完成として締める
    const code = await createRoom(page, HOST);
    const guest = await openPeer('timer-new-session');
    await joinAsDriver(guest.page, code, GUEST);
    await expect(lobbyRotationRow(page, HOST, 1)).toHaveCount(1);
    await expect(lobbyRotationRow(page, GUEST, 2)).toHaveCount(1);
    await page.getByRole('button', { name: 'セッションを開始' }).click();
    await expect(page.getByRole('timer')).toBeVisible();

    // Given: **交代してから一時停止して**完成として締める。
    //        こうしないと「前のセッションを引きずる」枝を通らない
    await page.getByRole('button', { name: 'スキップ', exact: true }).click();
    await expect(currentDriverRow(page), '交代していない').toContainText(GUEST);
    await page.getByRole('button', { name: '一時停止', exact: true }).click();
    await expect(
      page.getByRole('button', { name: '再開', exact: true }),
      '一時停止できていない',
    ).toBeVisible();
    await page.getByRole('button', { name: '完成!', exact: true }).click();
    await page.getByRole('button', { name: '完成として記録する' }).click();

    // Given の確認: **両方の画面**が完了画面になっている（共有の出来事である）
    for (const [label, target] of screens(page, guest.page)) {
      await expect(
        target.getByRole('button', { name: /新しいセッション/ }),
        `${label}の画面の完了表示`,
      ).toBeVisible();
    }

    // When: 押した人（HOST）が「新しいセッション」を選ぶ
    await page.getByRole('button', { name: /新しいセッション/ }).click();

    // Then その1: 押した人は**同じルームに留まる**。玄関へは送られない
    //   （かつては `redirectTo("/")` で押した本人だけが追い出されていた。
    //   `?room=` 付きの `/timer/` のまま、というのがいまの正しい行き先である）
    await expect
      .poll(() => new URL(page.url()).pathname, { message: '「新しいセッション」の行き先' })
      .toBe('/timer/');
    expect(new URL(page.url()).searchParams.get('room'), '押した人からルームが外れている').toBe(
      code,
    );

    // Then その2（主役）: **両方の画面のフェーズがロビーへ戻っている。** ここが
    //   `celebration` のままだと、あとから参加用 URL で戻ってきた人も完了画面に着く
    //   （timer だけ死んだルーム）。押した人も含め、全員が同じ snapshot でロビーに戻る
    for (const [label, target] of screens(page, guest.page)) {
      await expect(statusStrip(target), `${label}のフェーズ表示`).toContainText('ロビー');
    }

    // Then その3: **押した人自身が、そのルームで次のセッションを始められる。**
    //   完了したセッションの時計は走ったままなので、走行中の START は弾かれる。
    //   「押せる」だけでなく、実際にセッションが始まるところまで見る
    const start = page.getByRole('button', { name: 'セッションを開始' });
    await expect(start, '次のセッションを始められない').toBeEnabled();
    await start.click();
    await expect(statusStrip(page), '開始しても始まっていない').toContainText('セッション中');
    await expect(page.getByRole('timer'), 'タイマーが出ていない').toBeVisible();

    // Then その4: **前のセッションを引きずっていない**（レビュー ①）。
    //   `session.act START` に落ちると、集約は畳まれないので
    //   ①ドライバーは前回の続き（GUEST）のまま ②`isPaused` が立ったまま走る、になる。
    //   ②は「再開ボタンを描きながら時計だけ進む」という、`evolveBreakEnded` が
    //   明示的に避けている矛盾そのものである
    await expect(currentDriverRow(page), 'ドライバーが輪の先頭へ戻っていない').toContainText(
      HOST,
    );
    await expect(
      page.getByRole('button', { name: '一時停止', exact: true }),
      '一時停止が解けていない（再開ボタンのまま時計が進む）',
    ).toBeVisible();
  });
});

/**
 * ナビ（⑦）は直前に**実際に**運転した人を指す（#374）。
 *
 * 直す前は、輪の上で 1 つ前の席の人を出していた。交代は一時離脱の席を飛ばすので、
 * A → C と交代すると、C の 1 つ前の席の B（運転していない）がナビに出ていた。
 *
 * **判定は描かれたナビの名前の完全一致で行う**（`toHaveText` に文字列を渡すと全体一致。
 * `toContainText` は `e2e-a` が `e2e-ab` にも当たる）。否定は `toHaveCount(0)` で見る ——
 * ただし画面がまだ描かれていなくても 0 件で通るので、**先に現ドライバーの印で
 * セッション画面に居ることを固定してから**見る。
 *
 * 最後の段は、ナビである A 自身が timer を離れて選択画面へ行く（不在 = away）。
 * 不在は timer のタブに居ないだけなので、ナビを隠さない（タブを切り替えるたびに
 * 全員の画面でナビが点滅しないため）。**C を離れさせても何も確かめられない** ——
 * C はナビではないので、隠す実装でもナビは変わらない。
 */
test.describe('timer のナビは、飛ばされた席の人ではなく直前に運転した人を指す', () => {
  const THIRD = 'e2e-c';

  /** セッション画面に描かれたナビの名前。 */
  function navigatorName(target: Page): Locator {
    return target.locator('.session-navigator-name');
  }

  /** セッション画面の交代の帯で、その人の行に付いた「番が回らない理由」の印。 */
  function skipReasonOf(target: Page, name: string): Locator {
    return target
      .locator('.rotation-lineup-row')
      .filter({ has: target.locator('.rotation-lineup-name', { hasText: name }) })
      .locator('.rotation-lineup-skip-reason');
  }

  test('Given 3 人の輪でナビを有効にした / When 次の席の人が一時離脱した状態で交代する / Then ナビは飛ばされた人ではなく、交代前に運転していた人になる', async ({
    page,
    openPeer,
  }) => {
    // Given: A が作り、B・C が輪に加わる。順番まで待つ（名前だけだと輪に入る前に開始してしまう）
    const code = await createRoom(page, HOST);
    const second = await openPeer('timer-navigator-b');
    await joinAsDriver(second.page, code, GUEST);
    const third = await openPeer('timer-navigator-c');
    await joinAsDriver(third.page, code, THIRD);
    await expect(lobbyRotationRow(page, HOST, 1)).toHaveCount(1);
    await expect(lobbyRotationRow(page, GUEST, 2)).toHaveCount(1);
    await expect(lobbyRotationRow(page, THIRD, 3)).toHaveCount(1);

    // Given: 詳細設定でナビゲーター役を有効にする。**他の人の画面に届いたことまで待つ**
    // （届く前に開始すると、ナビが無効のまま始まりうる）
    await page.locator('summary', { hasText: '詳細設定' }).click();
    //   チェックはサーバーの往復で変わるので、`check()`（その場で変わることを求める）ではなく押して待つ
    const navigatorToggle = page.getByRole('checkbox', { name: /ナビゲーター役を明示する/ });
    await navigatorToggle.click();
    await expect(navigatorToggle).toBeChecked();
    await third.page.locator('summary', { hasText: '詳細設定' }).click();
    await expect(third.page.getByRole('checkbox', { name: /ナビゲーター役を明示する/ })).toBeChecked();

    await page.getByRole('button', { name: 'セッションを開始' }).click();

    const all = [
      ['A', page],
      ['B', second.page],
      ['C', third.page],
    ] as const;

    // Then その1: 開始直後はまだ誰も交代していないので、ナビは出ない
    for (const [label, target] of all) {
      await expect(currentDriverRow(target), `${label}の画面`).toContainText(HOST);
      await expect(target.locator('.session-navigator'), `${label}の画面にナビが出ている`).toHaveCount(0);
    }

    // When: B が自分で一時離脱し、それが A の画面に届いてから交代する
    await second.page.getByRole('button', { name: '一時離脱', exact: true }).click();
    await expect(skipReasonOf(page, GUEST)).toHaveText('離脱中');
    await page.getByRole('button', { name: 'スキップ', exact: true }).click();

    // Then その2: B を飛ばして C が運転者になり、ナビは A（直す前は輪の 1 つ前の B だった）
    for (const [label, target] of all) {
      await expect(currentDriverRow(target), `${label}の画面`).toContainText(THIRD);
      await expect(navigatorName(target), `${label}の画面のナビ`).toHaveText(HOST);
      // 交代順の帯でも、ナビの名前と同じ人の行にだけ「ナビ」の印が付く（#705）
      const marks = target.locator('.rotation-lineup-navigator-mark');
      await expect(marks, `${label}の画面の帯のナビの印`).toHaveCount(1);
      await expect(
        target
          .locator('.rotation-lineup-row')
          .filter({ has: target.locator('.rotation-lineup-navigator-mark') })
          .locator('.rotation-lineup-name'),
        `${label}の画面の帯のナビの行`,
      ).toHaveText(HOST);
    }

    // When: B が復帰する（B は輪の上で C の 1 つ前の席に戻る）
    await second.page.getByRole('button', { name: '復帰', exact: true }).click();
    await expect(skipReasonOf(page, GUEST)).toHaveCount(0);

    // Then その3: 戻ってきても B は運転していないので、ナビは A のまま
    for (const [label, target] of all) {
      await expect(navigatorName(target), `${label}の画面のナビ`).toHaveText(HOST);
    }

    // When: ナビである A が timer を離れて選択画面へ行く（不在）。B の画面で「別の画面」の印が出るまで待つ
    //   （timer の接続が切れた直後は一度「未接続」になり、ハブで入り直すと「別の画面」へ変わる。
    //   入り直しを timer の画面へ配る経路は #374 で足した。`timer-seat-broadcast.ts`）
    await page.getByRole('link', { name: '選択画面へ戻る' }).click();
    await expect(skipReasonOf(second.page, HOST)).toHaveText('別の画面');

    // Then その4: 不在ではナビを隠さない。残った B・C の画面でナビは A のまま
    for (const [label, target] of [
      ['B', second.page],
      ['C', third.page],
    ] as const) {
      await expect(navigatorName(target), `${label}の画面のナビ`).toHaveText(HOST);
    }
  });
});

/**
 * 運転中の人が抜けたとき、次の席の人が一時離脱中なら、その人を飛ばして次の運転者を選ぶ（#376）。
 *
 * 修正前は、外した後の添字をそのまま次の担当にしていたので、一時離脱中の人が運転者になった。
 * 退出は誰でも実行できる（名簿の「〜 を退出させる」）。ここでは C が A を退出させる。
 */
test.describe('timer は運転中の人が抜けたとき、一時離脱中の人を飛ばして次の運転者を選ぶ', () => {
  const THIRD = 'e2e-c';

  test('Given 3 人の輪で A が運転中・B が一時離脱 / When A を退出させる / Then 運転者は B を飛ばして C になる', async ({
    page,
    openPeer,
  }) => {
    // Given: A が作り、B・C が輪に加わる。順番まで待ってから開始する
    const code = await createRoom(page, HOST);
    const second = await openPeer('timer-removal-b');
    await joinAsDriver(second.page, code, GUEST);
    const third = await openPeer('timer-removal-c');
    await joinAsDriver(third.page, code, THIRD);
    await expect(lobbyRotationRow(page, HOST, 1)).toHaveCount(1);
    await expect(lobbyRotationRow(page, GUEST, 2)).toHaveCount(1);
    await expect(lobbyRotationRow(page, THIRD, 3)).toHaveCount(1);
    await page.getByRole('button', { name: 'セッションを開始' }).click();
    await expect(currentDriverRow(third.page)).toContainText(HOST);

    // B が自分で一時離脱する。C の画面に届いたことを待つ（届く前に退出させると B を飛ばさない）
    await second.page.getByRole('button', { name: '一時離脱', exact: true }).click();
    await expect(third.page.getByRole('button', { name: `${GUEST} を復帰させる` })).toHaveCount(1);

    // When: C が運転中の A を退出させる
    await third.page.getByRole('button', { name: `${HOST} を退出させる` }).click();
    await third.page.getByRole('button', { name: '退出させる', exact: true }).click();

    // Then: 残った B・C の画面で、運転者の印は C に付く（一時離脱中の B ではない）
    for (const [label, target] of [
      ['B', second.page],
      ['C', third.page],
    ] as const) {
      await expect(currentDriverRow(target), `${label}の画面`).toHaveCount(1);
      await expect(currentDriverRow(target), `${label}の画面`).toContainText(THIRD);
    }
  });
});
