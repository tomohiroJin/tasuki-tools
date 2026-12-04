/**
 * timer のシナリオ（交代・設定・招待・送り返し・復帰）。
 *
 * - `@core #9` — ドライバー交代。**名前で判定してはいけない。** 名簿は役割に関係なく
 *   全員の名前を常時表示するので、「新ドライバーの名前が見えること」は交代がまったく
 *   起きていなくても最初から真になる。見るのは印そのものの位置と、それが両方の画面で
 *   同じに見えること。
 * - タグ無し #11 / #12 — #76 F-1 / F-3 の回帰防止（`local` 専用）。
 *
 * 同期が壊れた・ルームが消えたときの見え方は `timer-sync-loss.spec.ts`、
 * 完了後の「新しいセッション」・ナビ・運転中の人の退出は `timer-session.spec.ts`（#723 で割った）。
 */
import { expect, test } from '../fixtures/test';
import {
  createRoom,
  currentDriverRow,
  driverRoster,
  intervalButton,
  selectedIntervalLabel,
  invitedUrlText,
  revealInvite,
  joinAsDriver,
  lobbyRotationRow,
  participantCount,
  screens,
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
