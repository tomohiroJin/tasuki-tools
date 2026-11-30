/**
 * timer のシナリオ。
 *
 * - `@core #9` — ドライバー交代。**名前で判定してはいけない。** 名簿は役割に関係なく
 *   全員の名前を常時表示するので、「新ドライバーの名前が見えること」は交代がまったく
 *   起きていなくても最初から真になる。見るのは印そのものの位置と、それが両方の画面で
 *   同じに見えること。
 * - タグ無し #11 / #12 — #76 F-1 / F-3 の回帰防止（`local` 専用）。
 * - タグ無し #209 — 契約に合わない同期フレームを捨てたことの表出（`local` 専用。
 *   実サーバーの枠を使ううえ、壊れたフレームは本番では作れない）。
 * - タグ無し #142 — 同期サーバーの再起動でルームが消えたときの見え方（#76 F-4 の回帰。
 *   `local` 専用。本番のルームを消すことになるので本番では走らせない）。
 * - タグ無し #374 — ナビは直前に実際に運転した人（`local` 専用。3 人の輪と一時離脱を組む）。
 * - タグ無し #376 — 運転中の人が抜けたら一時離脱中の人を飛ばす（`local` 専用。同じく 3 人の輪を組む）。
 */
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { expectScreenAcrossWidths } from '../support/a11y';
import {
  corruptSnapshotFrame,
  createRoom,
  currentDriverRow,
  driverRoster,
  intervalButton,
  selectedIntervalLabel,
  invitedUrlText,
  revealInvite,
  joinAsDriver,
  joinViaHub,
  MISSING_ROOM_CODE,
  lobbyRotationRow,
  participantCount,
  statusStrip,
} from '../support/timer';

/** 交代間隔の変更先。既定と重ならないことはテスト内で確かめる（既定は画面から読む）。 */
const NEW_INTERVAL = '10分';

const HOST = 'e2e-a';
const GUEST = 'e2e-b';

test.describe('@core timer のドライバー交代が両方の画面に届く', () => {
  test('Given 2 人が交代の輪に居る / When スキップする / Then 印が新ドライバーへ移り、旧ドライバーから消える', async ({
    page,
    openPeer,
  }) => {
    // Given: 作成者と、招待リンクから来た 2 人目
    const code = await createRoom(page, HOST);
    const guest = await openPeer('timer-guest');
    await joinAsDriver(guest.page, code, GUEST);

    // Given の確認: **2 人が別人として、交代の輪に順番付きで並んでいること。**
    // 名前だけで待つと、輪に入る前に開始してしまい 1 人だけの輪になる
    await expect(lobbyRotationRow(page, HOST, 1)).toHaveCount(1);
    await expect(lobbyRotationRow(page, GUEST, 2)).toHaveCount(1);

    await page.getByRole('button', { name: 'セッションを開始' }).click();

    // Then その1: 交代前は作成者が現ドライバー。**両方の画面で**同じに見える
    for (const [label, target] of screens(page, guest.page)) {
      await expect(currentDriverRow(target), `${label}の画面`).toHaveCount(1);
      await expect(currentDriverRow(target), `${label}の画面`).toContainText(HOST);
    }

    // When: 交代する
    await page.getByRole('button', { name: 'スキップ', exact: true }).click();

    // Then その2: 印が 2 人目の行へ移り、作成者の行からは消えている
    for (const [label, target] of screens(page, guest.page)) {
      // 印が付いた行はちょうど 1 つ。2 人が同時にドライバー表示になる分裂を排除する
      await expect(currentDriverRow(target), `${label}の画面`).toHaveCount(1);
      await expect(currentDriverRow(target), `${label}の画面`).toContainText(GUEST);
      // 旧ドライバーの行から消えていること。行を名前で特定したうえで、
      // 印が無いことだけを見る（名前が見えるかどうかは判定に使わない）
      const previous = driverRoster(target).getByRole('listitem').filter({ hasText: HOST });
      // **先に行そのものが在ることを固定する。** これが無いと、旧ドライバーの行が
      // 名簿から丸ごと消えたときに子要素も 0 件になり、下の否定が
      // 「印が無い」ではなく「行が無い」で素通りする（実測で確認した）
      await expect(previous, `${label}の画面に旧ドライバーの行が無い`).toHaveCount(1);
      await expect(
        previous.getByRole('img', { name: '現在のドライバー' }),
        `${label}の画面で旧ドライバーの印が残っている`,
      ).toHaveCount(0);
    }
  });
});

/**
 * 後から参加した人が開始前に設定を変更でき、しかもセッションの開始そのものも
 * 非作成者から起こせる（#95 S3）。
 *
 * かつては役割が `viewer`（見学者）の参加者だけ `SessionConfigPanel` が読み取り
 * 専用の表示になっていた（同コンポーネントの冒頭コメントが「かつては canEdit=false
 * （見学者）向けの読み取り表示を持っていた」と明記している）。#95 S3 で役割そのものが
 * 消え、その分岐ごと無くなったので、いまは参加した順番に関係なく誰でも変更できる。
 *
 * 「セッションを開始」も同じ扱いで、`Lobby.tsx` 冒頭のコメントが明記するとおり
 * **かつては主催者にだけ出ており、それ以外には「主催者の開始を待っています」と
 * 表示していた。** ここは #95 S3 の最も目に見える帰結なので、**サーバーが
 * 非作成者からの開始コマンドを実際に受理する**ところまで固定する。開始ボタンが
 * 画面上ただ押せるだけでは足りない —— 権限チェックが `room.start` 側にだけ残る
 * 壊れ方（画面は開けるがサーバーが拒む）を見逃す。
 *
 * ここは**後から参加した側**が両方の操作をし、**先に居た側の画面にも同じ結果が
 * 届く**ことまで見る。「エラーが出ない」ではなく、交代間隔の選択状態
 * （`aria-pressed`）とセッションの実際の開始（フェーズ表示・ドライバー名簿）が
 * 両方の画面で実際に変わったことを固定する。
 */
test.describe('timer は後から参加した人が開始前に設定を変更でき、セッションも開始できる', () => {
  test('Given 2 人がロビーに居て、まだ開始していない / When 後から参加した人が交代間隔を変えてセッションを開始する / Then 両方の画面に新しい設定が届き、非作成者の開始でセッションが始まる', async ({
    page,
    openPeer,
  }) => {
    // Given: 作成者のルームに、招待から 2 人目が参加する
    const code = await createRoom(page, HOST);
    const guest = await openPeer('timer-config-by-guest');
    await joinAsDriver(guest.page, code, GUEST);

    // Given の確認: 2 人が輪に並んでいる。まだ「セッションを開始」を押していない
    // （＝いまロビーに居ることの錨。ここが無いと下の変更がどの画面の出来事か分からない）
    await expect(lobbyRotationRow(page, HOST, 1)).toHaveCount(1);
    await expect(lobbyRotationRow(page, GUEST, 2)).toHaveCount(1);

    // Given の確認: 既定の交代間隔が両方の画面で選ばれている。
    // **値は直書きしない**（既定を変えるとここが壊れ、しかも「同期されていない」ように見える）。
    // 作成者の画面から読み、同じ値が 2 人目の画面にも届いていることを見る。
    const defaultInterval = await selectedIntervalLabel(page);
    expect(defaultInterval, '既定と変更先が同じでは「変わったこと」を見られない').not.toBe(
      NEW_INTERVAL,
    );
    for (const target of [page, guest.page]) {
      await expect(intervalButton(target, defaultInterval), '既定の交代間隔').toHaveAttribute(
        'aria-pressed',
        'true',
      );
    }

    // When その1: **ルームを作った本人ではない**、後から参加した2人目が別の値へ変更する
    await intervalButton(guest.page, NEW_INTERVAL).click();

    // Then その1: 変更した側だけでなく、**先に居た作成者の画面にも**同じ値が届く。
    // どちらも「新しい値が選ばれている」ことと「古い値の選択が外れている」ことの両方を見る
    for (const [label, target] of screens(page, guest.page)) {
      await expect(intervalButton(target, NEW_INTERVAL), `${label}の画面（新しい値）`).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      await expect(
        intervalButton(target, defaultInterval),
        `${label}の画面（古い値）`,
      ).toHaveAttribute('aria-pressed', 'false');
    }

    // When その2: **同じ、ルームを作った本人ではない**2人目が「セッションを開始」を押す
    await guest.page.getByRole('button', { name: 'セッションを開始' }).click();

    // Then その2: 非作成者の開始コマンドが実際に受理され、両方の画面でセッションが始まる。
    // フェーズ表示（ロビー→セッション中）とドライバー名簿の出現の両方を見て、
    // 「ボタンは押せたが何も起きていない」を排除する
    for (const [label, target] of screens(page, guest.page)) {
      await expect(statusStrip(target), `${label}の画面のフェーズ表示`).toContainText(
        'セッション中',
      );
      await expect(currentDriverRow(target), `${label}の画面の現ドライバー`).toHaveCount(1);
    }
  });
});

/**
 * 在室の点の色（#321 PR 2）。点は `data-presence` 属性で塗り分ける（`styles/presence-dot.css`）。
 * 3 状態がそれぞれトークンの色で塗られることを、計算済みの背景色で測る。
 */
test.describe('timer の在室の点は状態ごとにトークンの色で塗られる', () => {
  test('Given ホストとゲストのロビー / When 在室の点を読む / Then 状態ごとにトークンの色で塗られる', async ({
    page,
    openPeer,
  }) => {
    // Given: 作成者のルームに 2 人目が入り、名簿に両方の行が出ている
    const code = await createRoom(page, HOST);
    const guest = await openPeer('timer-presence-dot');
    await joinAsDriver(guest.page, code, GUEST);
    await expect(lobbyRotationRow(page, GUEST, 2)).toHaveCount(1);

    // When: 描画済みの点を読む
    const dot = page.locator('[data-presence]').first();
    await expect(dot).toHaveAttribute('data-presence', 'online');
    // idle（離席）は代入する経路が無く状態を作れない（設計正本 §2 の 13）。
    // 描画済みの点の属性を書き換え、CSS の対応だけを測る
    const colors = await dot.evaluate((el) => {
      const resolve = (name: string): string => {
        const probe = document.createElement('span');
        probe.style.backgroundColor = `var(${name})`;
        document.body.append(probe);
        const value = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return value;
      };
      const read = (presence: string): string => {
        el.setAttribute('data-presence', presence);
        return getComputedStyle(el).backgroundColor;
      };
      const out = {
        online: { want: resolve('--color-presence-online'), got: read('online') },
        idle: { want: resolve('--color-presence-idle'), got: read('idle') },
        offline: { want: resolve('--color-presence-offline'), got: read('offline') },
      };
      el.setAttribute('data-presence', 'online');
      return out;
    });

    // Then: 3 色が互いに違うことを先に断定する（同じなら、取り違えても緑になる）
    expect(new Set([colors.online.want, colors.idle.want, colors.offline.want]).size).toBe(3);
    expect(colors.online.got).toBe(colors.online.want);
    expect(colors.idle.got).toBe(colors.idle.want);
    expect(colors.offline.got).toBe(colors.offline.want);
  });
});

/**
 * 共通の見出しに出た招待 URL でそのまま参加できること（#11・#76 F-1 の回帰防止）。
 *
 * **向き先は #95 S5a で変わった。** 入口が LP（ハブ）に一本化されたので、招待 URL は
 * ルート直下の `/?room=CODE` を指す（`docs/adr/0018` 決定 2）。旧リンク救済の 301
 * （`40-timer-legacy-room.conf`）は同じ段で撤去した ——
 * 残すとこの形の URL がタイマーへ飛ばされ、選択画面に着地しない。
 *
 * **「開いて何か出た」だけでは壊れ方を検出できない。** 表示された URL の pathname を
 * 固定し、そこがハブの名乗り画面であることまで見る。
 */
test.describe('見出しに表示された招待 URL でそのまま参加できる', () => {
  test('Given ルームの作成者 / When 画面に出た URL を 2 人目が開く / Then 玄関の名乗り画面に着く', async ({
    page,
    openPeer,
  }) => {
    // Given: 作成者がルームを作り、共通の見出しに招待 URL が出ている
    await createRoom(page, HOST);
    // 招待の欄がたたまれていれば開く（見えていないと URL は読めない）
    await revealInvite(page);

    // When: **画面に表示されている URL 文字列を読む。**
    //       `page.url()` を使うと、生成が壊れていても自分の居場所が返るだけで緑になる
    const shown = invitedUrlText(page);
    await expect(shown, '見出しの参加 URL').toHaveCount(1);
    // **見えていることまで見る。** `toHaveCount` も `innerText()` も可視性を問わないので、
    // URL の段落を `display: none` にしても、値は読めて参加も成立し、緑のまま通る
    // （実測）。非セキュアオリジンでは `navigator.clipboard` が無くコピーボタンが
    // 黙って何もしないため、**画面に出ている URL が唯一の招待手段**になる（#76 F-1）
    await expect(shown, '見出しの参加 URL が見えていない').toBeVisible();
    const invited = (await shown.innerText()).trim();

    // Then その1: **ルート直下を指していること**（#95 S5a・D11）。
    //             ここが `/timer/` なら S4 の形のままで、選択画面を素通りする
    expect(new URL(invited).pathname, `招待 URL の公開パス（${invited}）`).toBe('/');
    expect(new URL(invited).searchParams.get('room'), '招待 URL の room').not.toBeNull();

    // Then その2: その URL を開くと、**玄関の名乗り画面**に着く。
    //             ここで名乗ってから道具を選ぶ導線は landing.spec.ts が受け持つ
    const guest = await openPeer('timer-invited');
    await guest.page.goto(invited);
    await expect(guest.page.getByRole('button', { name: '参加する' })).toBeVisible();
  });
});

/**
 * 行き場の無い URL は玄関へ送り返す（#95 S5c・R9。タグ無し = `local` 専用）。
 *
 * **`timer-a11y.spec.ts` では見られない。** あちらは玄関の入力画面をフォーカスの検査に
 * 使うだけで、`/timer/` を開いても**玄関にも「ルームを作る」がある**ため、
 * 送り返しが壊れていても緑になる。ここでは**行き先の URL そのもの**を固定する。
 *
 * `toContain` は使わない。`/` はあらゆるパスの接頭辞なので、部分一致は恒真になる。
 */
test.describe('timer はルームコードの無い URL を玄関へ送り返す', () => {
  test('Given ルームコードの無い URL / When /timer/ を開く / Then 玄関へ送られる', async ({
    page,
  }) => {
    // Given / When: 旧入口のつもりで `/timer/` を素で開く
    await page.goto('/timer/');

    // Then その1: **玄関へ移動している。** 送り返しが無ければ `/timer/` に留まる
    await expect
      .poll(() => new URL(page.url()).pathname, { message: 'ルーム無しで開いた timer の行き先' })
      .toBe('/');

    // Then その2: **玄関が実際に描かれている。** 配信が壊れていても
    //             包括フォールバックが 200 を返すので、URL だけでは素通りする
    await expect(page.getByLabel('ルーム名')).toBeVisible();
  });

  test('Given 端末に同一性が無い / When /timer/?room=CODE を直接開く / Then コードを保ったまま玄関の名乗りへ送られる', async ({
    page,
    openPeer,
  }) => {
    // Given: 実在するルーム（作成者は別の文脈に居る）
    const host = await openPeer('timer-redirect-host');
    const code = await createRoom(host.page, HOST);

    // When: ハブを通らずに timer の URL を直接開く（ブックマークや古い共有リンク）
    await page.goto(`/timer/?room=${encodeURIComponent(code)}`);

    // Then その1: **コードを落とさない。** 落とすと、入りたかったルームを失う
    await expect
      .poll(() => new URL(page.url()).searchParams.get('room'), {
        message: '送り返し先の room',
      })
      .toBe(code);
    await expect.poll(() => new URL(page.url()).pathname).toBe('/');

    // Then その2: 名乗りの画面である（名乗りはハブに 1 つだけある）
    await expect(page.getByRole('button', { name: '参加する' })).toBeVisible();
  });
});

/**
 * 再読込しても参加画面に戻らないこと（#12・#76 F-3 の回帰防止）。
 *
 * 壊れ方は「復帰時に `participantId` が立たず、`StatusStrip` が自分を名簿から
 * 引けない」というもので（`App.tsx` の `selfName`）、**他人の名前を見せられていた**
 * のが F-3 の実害である。#294 で縮退先は「あなた」になったので、**いま同じことが
 * 起きれば誰で試しても落ちる**（自分の名前が出ない）。
 *
 * **それでも作成者では試さない。** 縮退先が「輪の先頭の席の名前」へ退化する形
 * （#294 以前の姿。変異 `m71-self-name-borrows-first-seat` が作る）は、**作成者で
 * 試すと縮退先と正解が一致して緑になる** —— 作成者は輪の先頭だからである。
 * 2 人目で検証すれば、その退化も落とせる。
 *
 * かつては役割ラベル（編集者/ホスト）も同じ枠で検証していたが、#95 S3 で
 * 役割そのものが消えたため、いまは表示名の保持だけを見る。
 */
test.describe('timer を再読込しても参加画面に戻らない', () => {
  test('Given 参加済みの 2 人目 / When 再読込する / Then 参加画面に戻らず、自分の名前が保たれる', async ({
    page,
    openPeer,
  }) => {
    // Given: 作成者のルームに 2 人目が参加している
    const code = await createRoom(page, HOST);
    const guest = await openPeer('timer-reload');
    await joinAsDriver(guest.page, code, GUEST);

    // Given の確認: 2 人目の画面に、2 人目自身として表示が出ている。
    // ここを固定しておくことで、下の判定が「最初からそう見えていただけ」ではなく
    // **再読込を越えて保たれた**ことの確認になる
    const strip = statusStrip(guest.page);
    await expect(strip, '2 人目のステータス表示').toHaveCount(1);
    await expect(strip).toContainText(GUEST);

    // When: 同じ page で再読込する。**新しい文脈を作ってはいけない。**
    //       復帰の組は `localStorage`（文脈ごと）にあり、文脈を変えると別人になる
    await guest.page.reload();

    // Then その1: **参加画面に戻っていない。**
    //             ステータス表示はルームの画面が決まるまで（`mode` が null の間）
    //             描画されないので、見えていること自体が復帰できた証拠になる。
    //             「参加ボタンが無い」という否定より、こちらのほうが空振りしない
    await expect(strip, '再読込後のステータス表示').toBeVisible();

    // Then その2: 自分の名前が保たれている
    await expect(strip, '再読込後の表示名').toContainText(GUEST);

    // Then その3: **作成者へ縮退していない。** 名前そのもので否定する。
    //             このルームでは HOST/GUEST の名前が重ならないので空振りしない
    //             （下で確かめる: 作成者自身の画面の strip は当然 HOST を含む）
    await expect(strip, '作成者の名前へ縮退している').not.toContainText(HOST);
  });
});

test.describe('timer はタブを閉じて参加用 URL を開き直しても、名簿に幽霊を作らない', () => {
  /**
   * #95 S4b・R16（`local` 専用）。
   *
   * 復帰の組を `localStorage` にルームコード別で持つようになった（D12。FR-006 の撤廃）。
   * **S4a まではタブを閉じると復帰の手がかりが消え、同じ URL を開き直した人は
   * 別人として join していた** —— 前の自分は `offline` のまま名簿に残り、
   * 選択画面の参加者一覧に幽霊が溜まる。
   *
   * ⚠ **ここは「同じ文脈で 2 枚目のタブ」を意図的に作る。** `openPeer` が別文脈を
   * 強制するのは「2 人目を 1 人目として復帰させない」ためだが、このシナリオが見たいのは
   * まさに**同一人物として復帰すること**である。だから同じ文脈で `newPage()` する。
   *
   * 判定は**人数**で行う（設計正本 §6.2）。名前で見ると、幽霊は本人と同名なので
   * 「名前が見えること」は幽霊が居ても真になる。
   */
  test('Given 2 人が居る / When 2 人目がタブを閉じて同じ URL を開き直す / Then 参加者は 2 人のままである', async ({
    page,
    openPeer,
  }) => {
    // Given: 作成者と、招待リンクから来た 2 人目
    const code = await createRoom(page, HOST);
    const guest = await openPeer('timer-resume-ghost');
    await joinAsDriver(guest.page, code, GUEST);
    await expect(participantCount(page), '2 人が居ることの確認').toBeVisible();

    // When: 2 人目がタブを閉じ、**同じ文脈の新しいタブ**で同じ参加用 URL を開く
    const context = guest.page.context();
    await guest.page.close();
    const reopened = await context.newPage();
    await reopened.goto(`/timer/?room=${code}`);

    // Then その1: 開き直した本人は参加画面を通らずロビーへ戻り、自分として表示される
    await expect(statusStrip(reopened), '開き直した本人のステータス表示').toContainText(GUEST);

    // Then その2: **作成者の名簿は 2 人のままである**（別人として増えていない）
    await expect(participantCount(page), '幽霊が増えていない').toBeVisible();
    await expect(participantCount(page, 3), '3 人になっていない').toHaveCount(0);
  });
});

/** 判定は必ず両方の文脈で行う。落ちたときにどちらの画面かが分かるよう名前を添える。 */
function screens(host: Page, guest: Page): readonly (readonly [string, Page])[] {
  return [
    ['作成者', host],
    ['参加者', guest],
  ] as const;
}


test.describe('契約に合わない同期フレームを捨てたことが画面から分かる', () => {
  /**
   * その接続に届く `snapshot` を、指定の間だけ壊れた形へ差し替える。
   * **壊すのはブラウザと同期サーバーの間だけ**で、製品コードにテスト用の経路は作らない。
   *
   * **実際に壊せた回数を数えて返す。** 契約やフレームの形が変わって
   * `corruptSnapshotFrame` が素通しへ退化すると、症状は「表示が出ない」という
   * 原因の読めない失敗になる。**壊せていないことを、壊せていないと言えるようにする。**
   */
  async function corruptFrom(page: Page, corrupting: () => boolean): Promise<{ count: () => number }> {
    let corrupted = 0;
    await page.routeWebSocket(/\/ws\?.*\btool=timer\b/, (ws) => {
      const server = ws.connectToServer();
      ws.onMessage((message) => server.send(message));
      server.onMessage((message) => {
        const payload = typeof message === 'string' ? message : message.toString();
        const next = corrupting() ? corruptSnapshotFrame(payload) : payload;
        if (next !== payload) corrupted += 1;
        ws.send(next);
      });
    });
    return { count: () => corrupted };
  }

  /**
   * **`snapshot` を捨てる状況はほぼ必ず継続する**（契約に合わない値はサーバー側の
   * ルームに残り続ける）。その間、画面は生きて見えたまま古い状態で固まり、
   * 再接続もエラー表示も起きない。**利用者には「なぜか更新されない」としか分からない**
   * ——それを塞いだのが #209 で、ここはその実経路を通す。
   *
   * **固まっていることを、実際に固まらせて確かめる。** 2 人目の参加は snapshot でしか
   * 届かないので、捨てている側の画面には現れない。2 人目自身の画面で「参加は成立した」
   * ことを確かめておくことで、**参加が失敗しただけ**という別の説明を排除する。
   */
  test('Given ルームに居る / When 契約に合わない snapshot が届く / Then 同期できていないと出て、画面は古いまま固まる', async ({
    page,
    openPeer,
  }) => {
    // Given: 途中から snapshot だけを壊せるようにしてから開く。
    // **最初から壊すとルームが一度も表示されない。** それは別の壊れ方で、次のテストが見る
    let corrupting = false;
    const corrupter = await corruptFrom(page, () => corrupting);

    const code = await createRoom(page, HOST);
    await expect(statusStrip(page)).toContainText('接続中 (Connected)');
    // Given の確認: **作成者自身が輪に並んでいる。** この錨が無いと、後の
    // 「2 人目が居ない」が「名簿がそもそも描かれていない」と区別できない
    await expect(lobbyRotationRow(page, HOST, 1), '作成者の画面の 1 番目').toHaveCount(1);

    // When: 以後の snapshot が契約に合わなくなり、その状態で 2 人目が参加する
    corrupting = true;
    const guest = await openPeer('timer-stale-guest');
    await joinAsDriver(guest.page, code, GUEST);

    // Then その1: 参加そのものは成立している（2 人目の画面には 2 人が並ぶ）
    await expect(lobbyRotationRow(guest.page, HOST, 1), '2 人目の画面の 1 番目').toHaveCount(1);
    await expect(lobbyRotationRow(guest.page, GUEST, 2), '2 人目の画面の 2 番目').toHaveCount(1);

    // Then その2: 捨てている側は、それが接続表示から分かる
    await expect(statusStrip(page)).toContainText('同期できていません (Out of Sync)');

    // Then その3: 接続は生きているので、無関係な対処へ誘導しない
    await expect(statusStrip(page)).not.toContainText('Connected');
    await expect(statusStrip(page)).not.toContainText('Reconnecting');
    await expect(statusStrip(page)).not.toContainText('Session Lost');

    // Then その4: **画面は古いまま固まっている。** 名簿は描かれ、作成者は居るのに、
    // 2 人目だけが現れない。これが起きている異常そのものである
    await expect(lobbyRotationRow(page, HOST, 1), '作成者の画面の 1 番目').toHaveCount(1);
    await expect(lobbyRotationRow(page, GUEST, 2), '作成者の画面の 2 番目').toHaveCount(0);

    // Then その5: **壊し屋が実際に働いた。** 0 件なら、ここまでの「2 人目が居ない」は
    // 「まだ届いていない」と区別がつかない
    expect(corrupter.count(), '壊した snapshot の数').toBeGreaterThan(0);
  });

  /**
   * **こちらが #209 の本命の場面である。** 壊れた値がサーバー側のルームに残っていると、
   * 入ろうとした人は最初の `snapshot` から捨てる。`StatusStrip` はルームに入るまで
   * 描画されないので、**補わないと画面には何も出ない**（実測で「参加ボタンを押しても
   * 名前入力の画面のまま」だった）。
   *
   * **#292 で出す場所が 2 つになった。** 読み込み中の受け皿（`Loading`）が接続状態を
   * 常時出すようになり、`stale` はそこにも現れる。バナーと重なるので、**判定は
   * バナーだけが持つ「先へ進めません」で名指しする** —— 「同期できていません」の
   * 5 文字は両方に当たり、strict mode violation で落ちる。
   */
  test('Given 最初から契約に合わない snapshot しか来ない / When ルームへ入ろうとする / Then 進めない理由が画面に出る', async ({
    page,
    openPeer,
  }) => {
    // Given: 壊していない接続でルームを 1 つ作る（招待先を用意するだけ）
    const code = await createRoom(page, HOST);

    // Given: 2 人目の接続は最初から snapshot が壊れている
    const guest = await openPeer('timer-stale-newcomer');
    const corrupter = await corruptFrom(guest.page, () => true);

    // When: 玄関で名乗って timer へ入る。**輪への加入までは進めない** ——
    //       ロビーがそもそも描かれないのがこのシナリオの前提である
    await joinViaHub(guest.page, code, GUEST);

    // Then: バナーで伝える（#209）。**名指しは「先へ進めません」で行う** ——
    //       #292 で読み込み中の受け皿も接続状態を出すようになり、「同期できていません」の
    //       5 文字は 2 箇所に当たる（strict mode violation で落ちる）。バナーだけが
    //       持つのは「先へ進めない」という帰結である
    await expect(guest.page.getByText(/先へ進めません/)).toBeVisible();

    // Then: **受け皿にも接続の状態が出る**（#292 EARS 2）。#209 の時点ではここに
    //       出す場所が無く、バナーだけが頼りだった。いまは待っている間も読める
    await expect(guest.page.getByLabel('接続状態')).toHaveText(/同期できていません/);

    expect(corrupter.count(), '壊した snapshot の数').toBeGreaterThan(0);
  });
});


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
 * `session.complete` は一時停止中でも通り、`SessionCompleted` は集約を畳み込まないので、
 * 完了したルームには `running: false` / `isPaused: true` / 進んだ `currentIndex` が残る。
 * ここで `session.act START` を送ると、**前の残り時間から・前のドライバーから・
 * 「一時停止中」の表示のまま**次が走り出す。素直に完成させるだけではその枝を通らない。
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

/** 消滅の仕掛けの状態。ページ側に置き、`page.evaluate` で読み書きする。 */
interface RoomLossState {
  /** これが立って以降の `room.join` を、消えたルームへ向ける */
  losing: boolean;
  /** 実際に差し替えた回数 */
  rewritten: number;
}

interface LossWindow {
  __e2eRoomLoss: RoomLossState;
  __e2eSockets: WebSocket[];
}

/**
 * 同期サーバーが再起動してルームが消えたときの見え方（#142・#76 F-4 の回帰防止）。
 *
 * 本番は揮発インメモリなので、**再起動はルームの全消滅と同義**である。直す前は
 * StatusStrip が「セッション喪失」に変わるだけで、タイマー・一時停止・スキップが
 * そのまま押せる状態で残っていた。押しても何も起きず、やり直す導線も無かった。
 *
 * **サーバーは止めない。** 止めると全 worker の共有資源が消え、無関係なシナリオを
 * 巻き込む（`playwright.config.ts` は local で並列実行する）。代わりに、そのページの
 * WS を落とし、**再接続の `room.join` を存在しないルームへ向ける**。再起動した
 * サーバーにとって元のコードが「知らないコード」になるのと同じ状態に置くわけで、
 * **返ってくる `ROOM_NOT_FOUND` は実サーバーが出す本物**である。
 *
 * **このシナリオは入室の枠を、ページ 1 枚につき 1 つ余分に使う。** `room.join` は
 * 資源を引く前にレート判定を通り（`room-join.ts`）、**失敗が確定したときだけ**
 * `consume` する（`rate-limit-gate.ts` の定義）。消えたルームを指す再入室は必ず
 * `ROOM_NOT_FOUND` で終わるので、そのぶんが普通のシナリオより多い。#103 以降
 * その枠は **IP 単位**（`join-retry.ts` の冒頭）で、全 worker が 1 つのバケツを
 * 共有している。
 *
 * 枯れると返るのは `JOIN_RATE_LIMITED` で、画面は「混み合っています。自動で
 * 入り直しています…」のまま進む。クライアントは 2 秒前後から待ち直して入り直すので
 * （`join-retry.ts`）、**結果の判定にはその往復ぶんの猶予を与えてある**
 * （実測: 猶予が既定の 5 秒だと `--repeat-each=40` で 40 本中 1〜2 本が落ち、
 * 20 秒にすると 40/40 緑）。
 *
 * **`--repeat-each` をさらに増やすとハーネスごと頭打ちになる。** 60 では
 * **細工の無い `@core` も落ちる**（実測。ただし症状は違い、あちらはルーム作成の
 * 段で止まる）。**原因は特定していない** —— サーバーのログにも失敗時の画面にも
 * 裏付けが無い。`maxRooms`（本番の既定は 100・E2E では `E2E_MAX_ROOMS`）とルームが残ることが疑わしいが、
 * **確かめていないので理由として書かない**。
 */
test.describe('timer のルームが消えたら操作を止めて、やり直す導線を出す', () => {
  /**
   * そのページの WebSocket を、**ページの中から**掴めるようにし、合図の後だけ
   * `room.join` の行き先を差し替えられるようにする。**`goto` より前に仕込む。**
   *
   * **`page.routeWebSocket` を使わない。** 使うと WS が Playwright を経由するようになり、
   * **作成者が 2 人目の到着を恒久的に取りこぼす**ことがある。しかも落ちるのは
   * Given の段なので、原因が異常系の実装に見えない。**後から掛けて避けることも
   * できない** —— 傍受は文書の読み込み時に仕込まれるため、読み込み済みのページに
   * 後から掛けても新しい接続を捕まえない。
   *
   * **実測の条件と数は `e2e/README.md` が正本。**（ここへ転記すると、片方だけ
   * 更新されて食い違う。実際に一度食い違った。）
   *
   * ここは構築子と `send` を包むだけで、フレームは 1 通も外へ出ない。
   */
  async function armRoomLoss(page: Page): Promise<void> {
    await page.addInitScript((missingCode: string) => {
      const state: RoomLossState = { losing: false, rewritten: 0 };
      const opened: WebSocket[] = [];
      Object.defineProperty(window, '__e2eRoomLoss', { value: state });
      Object.defineProperty(window, '__e2eSockets', { value: opened });

      /** `room.join` の行き先だけを差し替える。他のフレームはそのまま通す。 */
      const redirectJoin = (payload: string): string => {
        let frame: unknown;
        try {
          frame = JSON.parse(payload);
        } catch {
          return payload;
        }
        if (typeof frame !== 'object' || frame === null) return payload;
        const message = frame as { command?: unknown; code?: unknown };
        if (message.command !== 'room.join' || typeof message.code !== 'string') return payload;
        return JSON.stringify({ ...message, code: missingCode });
      };

      const Original = window.WebSocket;
      window.WebSocket = class extends Original {
        constructor(url: string | URL, protocols?: string | string[]) {
          super(url, protocols);
          opened.push(this);
        }

        override send(data: Parameters<WebSocket['send']>[0]): void {
          if (!state.losing || typeof data !== 'string') return super.send(data);
          const next = redirectJoin(data);
          if (next !== data) state.rewritten += 1;
          return super.send(next);
        }
      };
    }, MISSING_ROOM_CODE);
  }

  /**
   * そのページのルームを、**呼んだ時点から**失わせる。差し替えた回数を読む関数を返す。
   *
   * 順番が要点。まず合図を立て、それから**いま繋がっている接続を落とす**。
   * クライアントは自動で再入室しに行き、その `room.join` だけが消えたルームを指す。
   *
   * **落とせたことを確かめる。** 掴み損ねていると、何も起きないまま
   * 「喪失の画面が出ない」で落ち、原因が異常系の実装に見える。
   */
  async function loseRoom(page: Page): Promise<() => Promise<number>> {
    const closed = await page.evaluate(() => {
      const w = window as unknown as LossWindow;
      w.__e2eRoomLoss.losing = true;
      const socket = w.__e2eSockets[w.__e2eSockets.length - 1];
      if (socket === undefined) return false;
      socket.close();
      return true;
    });
    expect(closed, '落とす対象の接続が見つからない').toBe(true);

    return () => page.evaluate(() => (window as unknown as LossWindow).__e2eRoomLoss.rewritten);
  }

  /** セッション中に参加者が押せる操作。**押せることを先に確かめてから**消滅を見る。 */
  function sessionControls(page: Page): readonly (readonly [string, Locator])[] {
    return [
      ['スキップ', page.getByRole('button', { name: 'スキップ', exact: true })],
      ['一時停止', page.getByRole('button', { name: '一時停止', exact: true })],
      ['完成!', page.getByRole('button', { name: '完成!', exact: true })],
    ] as const;
  }

  test('Given 2 人がセッション中 / When 同期サーバーが再起動してルームが消える / Then 効かない操作が残らず、やり直す導線が出る', async ({
    page,
    openPeer,
  }) => {
    // Given: **仕掛けは据えるだけで、まだ何もしない。** 参加も名簿の同期も、
    //        他のシナリオとまったく同じ経路をそのまま通る
    await armRoomLoss(page);
    const code = await createRoom(page, HOST);
    const guest = await openPeer('timer-session-lost');
    await armRoomLoss(guest.page);
    await joinAsDriver(guest.page, code, GUEST);

    // Given の確認: 2 人が別人として輪に並び、セッションが始まっている
    await expect(lobbyRotationRow(page, HOST, 1), '作成者の画面の 1 番目').toHaveCount(1);
    await expect(lobbyRotationRow(page, GUEST, 2), '作成者の画面の 2 番目').toHaveCount(1);
    await page.getByRole('button', { name: 'セッションを開始' }).click();

    // Given の確認（対照）: **失う前は、両方の画面でこれらが実際に押せる。**
    // この錨が無いと、後の「押せる要素が無い」は最初から無かっただけかもしれない。
    // **作成者だけで見てはいけない。** 参加者自身の画面は自分の名前の解決が違い
    // （#76 F-3 が壊れたのはそこ）、参加者側にだけ操作が残る壊れ方を見逃す
    for (const [screen, target] of screens(page, guest.page)) {
      for (const [label, control] of sessionControls(target)) {
        await expect(control, `${screen}の画面で喪失前に押せない操作（${label}）`).toBeEnabled();
      }
    }

    // When: サーバーが再起動し、ルームが消える
    const hostRewritten = await loseRoom(page);
    const guestRewritten = await loseRoom(guest.page);

    // **仕掛けが働いたことを、結果を見る前に確かめる。** 後回しにすると、
    // 差し替えが素通しへ退化した日の症状が「喪失の画面が出ない」になり、
    // 製品の欠陥と見分けがつかない（実測で確認した）。再接続はバックオフを
    // 挟むので、待てる形で数える
    await expect
      .poll(hostRewritten, { message: '作成者の room.join を差し替えられていない' })
      .toBeGreaterThan(0);
    await expect
      .poll(guestRewritten, { message: '2 人目の room.join を差し替えられていない' })
      .toBeGreaterThan(0);

    // Then その1: 何が起きたのかが画面に出る。**両方の画面で**同じに見える。
    // **入室の枠が枯れていると、一度 `JOIN_RATE_LIMITED` を挟む**（上の説明）。
    // その場合クライアントは 2 秒前後から待ち直して入り直すので、
    // 既定の 5 秒では往復 1 回ぶんに足りない
    for (const [screen, target] of screens(page, guest.page)) {
      await expect(
        target.getByRole('heading', { name: 'セッションが見つかりません' }),
        `${screen}の画面`,
      ).toBeVisible({ timeout: 20_000 });
    }

    // Then その2: **効かない操作が残っていない。** 直す前はここが全部残っていた
    for (const [screen, target] of screens(page, guest.page)) {
      for (const [label, control] of sessionControls(target)) {
        await expect(control, `${screen}の画面に喪失後も残っている操作（${label}）`).toHaveCount(0);
      }
    }

    // Then その3: やり直す導線と、端末の記録へ戻る道がある
    await expect(
      page.getByRole('button', { name: '新しいセッションを始める' }),
      'やり直す導線',
    ).toBeEnabled();
    await expect(page.getByRole('button', { name: '記録を見る' }), '記録への導線').toBeEnabled();

    // Then その4: 喪失の画面も、4 つの幅で横に溢れず、操作は押せる大きさで重ならない（#316 PR 4・E4・E5）。
    // 読み込み中の行き止まり（`Loading`）は作るのに同期サーバーを止める仕掛けが要るので測らない。
    // あちらのボタンは既定の大きさの `.ui-button`（44px）だけ
    await expectScreenAcrossWidths(page, 'timer セッション喪失', 2);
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
