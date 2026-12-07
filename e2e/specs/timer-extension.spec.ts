/**
 * timer の時間切れのルールと、時間を足す操作（#742）。タグは付けない（`local` 専用。2 人の輪を組む。
 * 本番の `e2e:prod` で古い画面・新しいサーバーの窓を踏まない）。
 *
 * **時間の進め方（既存の作法に揃えた理由）。** 既存の timer の spec（`timer-session`・`timer-break`・`timer-markdown`・
 * `timer-random-rotation`）は、サーバーの時間切れを実際に起こさない（交代の間隔は最短 3 分で、同期サーバーに時計の口も無い。
 * `harness/sync.ts`）。時計を使う `timer-markdown.spec.ts` は、入室より前の `page.clock.install()` で**画面の時計だけ**を差し替える。
 * ここも同じ作法で、画面の時計を `page.clock.setSystemTime(…)`（タイマーを発火させずに時刻だけ動かす）で進め、
 * **画面が導く値**（残り・過ぎた時間・操作の出し入れ・帯）を確かめる。足す操作はサーバーが秒で断らない（ADR 0012 決定 9）ので、
 * 画面の時計だけを進めた状態で押せる。サーバーが「交代を待つ」で時間切れの交代を予約しない（自動で交代しない）ことは、
 * サーバーの時計を進めて見る同期サーバーの試験（`apps/tasuki-sync/test/timer-extension.test.ts`）が守る。この spec が見るのは、
 * その状態を画面がどう見せ、「交代する」で全員の運転者が替わるところまで。
 *
 * **`time.ping` は落とす。** 画面の時計の補正（`clockOffset`）は 10 秒ごとの `time.ping` の最大 10 サンプルの中央値で、
 * 接続して最初の 10 秒はサンプルが 1 つ以下である。時刻を動かしたあとに ping が 1 回届くと、その 1 サンプルが補正になり、
 * 動かした分が打ち消されて画面の値が元へ戻る（競合）。補正は同期サーバーと画面が同じ機械で動く E2E では 0 のままで足りるので、
 * `addInitScript` で `WebSocket#send` を包み、`time.ping` だけを送らない（`e2e/README.md` の F-4 と同じ手法。`routeWebSocket` は
 * 同期を取りこぼすことがあるので使わない。製品コードにテスト用の経路は作らない）。
 *
 * 実装役（#742 段 3）はこの spec を流していない（流すのはまとめ役）。流して赤なら、先に疑うのは画面の下端の帯に隠れる配置である。
 */
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { expectNoHorizontalOverflow, expectNoHorizontalOverflowSettled, type OpenPeer } from '../support/layout';
import { createRoom, currentDriverRow, intervalButton, joinAsDriver, lobbyRotationRow, screens } from '../support/timer';

const HOST = 'e2e-a';
const GUEST = 'e2e-b';

/** ロビーの時間切れのルールの欄（型の選択肢の群）。 */
function ruleField(page: Page) {
  return page.getByRole('group', { name: '時間切れのルール', exact: true });
}

/** ロビーのルールの欄から、型のボタンを選ぶ。 */
async function chooseRule(page: Page, kind: '足さない' | '回数を決めて足す' | '交代を待つ' | '自由に足す'): Promise<void> {
  await ruleField(page).getByRole('button', { name: kind, exact: true }).click();
  await expect(ruleField(page).getByRole('button', { name: kind, exact: true })).toHaveAttribute('aria-pressed', 'true');
}

/**
 * 画面の `time.ping` を送らなくする（時刻を動かしたあとの補正が、動かした分を打ち消さないように。冒頭の注記）。
 * **`goto()`（`createRoom`）より前に呼ぶ。** 後から呼ぶと、読み込み済みのページの WebSocket には効かない。
 */
async function dropTimePings(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const send = WebSocket.prototype.send;
    WebSocket.prototype.send = function (this: WebSocket, data: Parameters<WebSocket['send']>[0]): void {
      if (typeof data === 'string' && data.includes('"time.ping"')) return;
      send.call(this, data);
    };
  });
}

/** 画面の時計を `ms` 進める（タイマーは発火させない）。 */
async function advanceClock(page: Page, ms: number): Promise<void> {
  const now = await page.evaluate(() => Date.now());
  await page.clock.setSystemTime(new Date(now + ms));
}

/** 「残り時間 m:ss」の秒。 */
async function remainingSeconds(page: Page): Promise<number> {
  const label = await page.getByRole('timer').getAttribute('aria-label');
  const match = /(\d+):(\d{2})/.exec(label ?? '');
  expect(match, `残り時間の aria-label を読めない（${label}）`).not.toBeNull();
  return Number(match![1]) * 60 + Number(match![2]);
}

interface Started {
  readonly guest: Page;
}

/**
 * 2 人の輪を組み、ロビーで間隔を 3 分にして（`rule` があれば型も選んで）セッションを始める。
 * **ホストの画面の時計は、入室の前に差し替える**（`goto` より前）。
 */
async function startSession(
  page: Page,
  openPeer: OpenPeer,
  rule?: (page: Page) => Promise<void>,
): Promise<Started> {
  await page.clock.install();
  await dropTimePings(page);
  const code = await createRoom(page, HOST);
  const guest = await openPeer('timer-extension-guest');
  await joinAsDriver(guest.page, code, GUEST);
  await expect(lobbyRotationRow(page, GUEST, 2)).toHaveCount(1);
  await intervalButton(page, '3分').click();
  if (rule) await rule(page);
  await page.getByRole('button', { name: 'セッションを開始' }).click();
  await expect(page.getByRole('timer')).toBeVisible();
  await expect(guest.page.getByRole('timer')).toBeVisible();
  return { guest: guest.page };
}

test.describe('timer の時間切れのルールは、ロビーで選び、セッション中は全員に見せる', () => {
  test('Given 2 人のロビー / When 一人が「回数を決めて足す」2 分・2 回を選ぶ / Then もう一人のロビーにも同じ選択が出て、開始後は両方にルールの 1 行が出る', async ({
    page,
    openPeer,
  }) => {
    // Given / When
    const { guest } = await startSession(page, openPeer, async (p) => {
      await chooseRule(p, '回数を決めて足す');
      await p.getByRole('group', { name: '1回に足す時間' }).getByRole('button', { name: '2分', exact: true }).click();
      await p.getByRole('group', { name: '1人の番で足せる回数' }).getByRole('button', { name: '2回', exact: true }).click();
    });

    // Then: 開始後の両方の画面にルールの 1 行（ロビーの選択がもう一人へ届いた結果）
    for (const [label, target] of screens(page, guest)) {
      await expect(
        target.getByText('時間切れのルール：回数を決めて足す（1回2分・1人の番で2回まで）'),
        `${label}の画面`,
      ).toBeVisible();
    }
  });

  test('Given ロビーで一人がルールを選ぶ / When もう一人のロビーを見る / Then 同じ型・長さ・回数が選ばれている', async ({ page, openPeer }) => {
    // Given
    await page.clock.install();
    const code = await createRoom(page, HOST);
    const guest = await openPeer('timer-extension-guest');
    await joinAsDriver(guest.page, code, GUEST);
    await expect(lobbyRotationRow(page, GUEST, 2)).toHaveCount(1);

    // When
    await chooseRule(page, '回数を決めて足す');
    await page.getByRole('group', { name: '1回に足す時間' }).getByRole('button', { name: '3分', exact: true }).click();
    await page.getByRole('group', { name: '1人の番で足せる回数' }).getByRole('button', { name: '2回', exact: true }).click();

    // Then
    const field = ruleField(guest.page);
    await expect(field.getByRole('button', { name: '回数を決めて足す', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(
      guest.page.getByRole('group', { name: '1回に足す時間' }).getByRole('button', { name: '3分', exact: true }),
    ).toHaveAttribute('aria-pressed', 'true');
    await expect(
      guest.page.getByRole('group', { name: '1人の番で足せる回数' }).getByRole('button', { name: '2回', exact: true }),
    ).toHaveAttribute('aria-pressed', 'true');
  });

  test('Given 「足さない」のセッション / When 画面の時計を残り 50 秒へ進める / Then 時間リセットは押せず理由があり、「+1 分」は出ない', async ({
    page,
    openPeer,
  }) => {
    // Given
    const { guest } = await startSession(page, openPeer, (p) => chooseRule(p, '足さない'));
    for (const [label, target] of screens(page, guest)) {
      await expect(target.getByRole('button', { name: /時間リセット/ }), `${label}の画面`).toBeDisabled();
      await expect(target.getByText('このルールでは時間リセットは使えません').first(), `${label}の画面`).toBeVisible();
    }

    // When: 3 分の間隔の残りを 50 秒にする
    await advanceClock(page, 130_000);

    // Then: 残りが 1 分を切ったことを見てから、操作が出ないことを見る（先に見ると空振りする）
    await expect.poll(() => remainingSeconds(page)).toBeLessThan(60);
    await expect(page.getByRole('button', { name: /時間を\d分足す/ })).toHaveCount(0);
  });

  test('Given 「回数を決めて足す」1 分・1 回 / When 画面の時計を残り 50 秒へ進めて足す / Then 使い切りになり、もう一人の画面に知らせと間隔を超えた残りが出る', async ({
    page,
    openPeer,
  }) => {
    // Given
    const { guest } = await startSession(page, openPeer, (p) => chooseRule(p, '回数を決めて足す'));
    await advanceClock(page, 130_000);
    const extend = page.getByRole('button', { name: '時間を1分足す' });

    // When
    await expect(extend).toBeVisible();
    await expect(extend).toHaveText('+1 分');
    await expect(page.getByText('この番であと1回')).toBeVisible();
    await extend.click();

    // Then: 足した人は使い切り。もう一人の画面に知らせと、交代間隔（3 分）を超えた残り
    await expect(page.getByText('この番の分は使い切りました')).toBeVisible();
    await expect(page.getByRole('button', { name: /時間を\d分足す/ })).toHaveCount(0);
    await expect(guest.getByText(`${HOST}の番に1分足しました`)).toBeVisible();
    await expect.poll(() => remainingSeconds(guest), { message: '足した分で、残りが交代間隔（3 分）を超える' }).toBeGreaterThan(180);
  });
});

// 「自動で交代しない」ことそのもの（サーバーの時間切れの予約が入らない）は、サーバーの時計を進める同期サーバーの試験が守る（冒頭の注記）
test.describe('timer の「交代を待つ」は、時間切れの画面で過ぎた時間を見せ、「交代する」で交代する', () => {
  test('Given 「交代を待つ」のセッション / When 画面の時計を時間切れの 10 秒後、さらに 2 分超えへ進める / Then 運転者はそのまま過ぎた時間と印が出て、「交代する」で全員の運転者が替わる', async ({
    page,
    openPeer,
  }) => {
    // Given
    const { guest } = await startSession(page, openPeer, (p) => chooseRule(p, '交代を待つ'));
    await expect(currentDriverRow(page)).toContainText(HOST);

    // When: 時間切れの 10 秒後
    await advanceClock(page, 190_000);

    // Then: 過ぎた時間・交代を待っています・交代する
    // 帯の中だけを引く（同じ文は画面に見えない読み上げの領域にも流れるので、画面全体で引くと 2 要素に当たる）
    const band = page.locator('.extension-overtime');
    await expect(band.getByText(/時間を過ぎています/)).toBeVisible();
    await expect(band.getByText('交代を待っています')).toBeVisible();
    await expect(band.getByRole('button', { name: '交代する', exact: true })).toBeVisible();
    await expect(band.getByText('2分を過ぎました')).toHaveCount(0);
    // 運転者の表示は、画面の時計だけを進めた後もそのまま（両方の画面で）。サーバーが自動で交代しないことは、
    // この spec では見られない（サーバーの時計は進めていない）ので、同期サーバーの試験が守る（冒頭の注記）
    for (const [label, target] of screens(page, guest)) {
      await expect(currentDriverRow(target), `${label}の画面`).toContainText(HOST);
    }

    // When: さらに 2 分超えへ
    await advanceClock(page, 130_000);

    // Then: 字と印（色だけに頼らない）
    await expect(band.getByText('2分を過ぎました')).toBeVisible();
    await expect(page.locator('.extension-overtime[data-tier="alert"] .extension-overtime-mark')).toHaveCount(1);

    // When / Then: 交代すると、全員の運転者が替わる
    await page.getByRole('button', { name: '交代する', exact: true }).click();
    for (const [label, target] of screens(page, guest)) {
      await expect(currentDriverRow(target), `${label}の画面`).toContainText(GUEST);
    }
  });
});

test.describe('timer のまとめは、足した回数を残す', () => {
  test('Given 自由に足すで 1 回足した / When 完成して Markdown をコピーする / Then 足した回数と合計が入る', async ({
    page,
    context,
    openPeer,
  }) => {
    // Given: 残り 50 秒で足す
    await startSession(page, openPeer);
    await advanceClock(page, 130_000);
    await page.getByRole('button', { name: '時間を1分足す' }).click();
    await expect(page.getByText(/足しました/)).toBeVisible();

    // When
    await page.getByRole('button', { name: '完成!', exact: true }).click();
    await page.getByRole('button', { name: '完成として記録する' }).click();
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(page.url()).origin });
    await page.evaluate(() => navigator.clipboard.writeText('コピー前'));
    await page.getByRole('button', { name: 'Markdown をコピー', exact: true }).click();
    await expect(page.getByText('コピーしました', { exact: true })).toBeVisible();

    // Then
    const markdown = await page.evaluate(() => navigator.clipboard.readText());
    expect(markdown).toContain('- 時間切れのルール：自由に足す（1回1分）');
    expect(markdown).toContain('- 時間を足した回数：1回（合計1分）');
    expect(markdown).toMatch(/「e2e-a」（担当\d回・足した回数1回）/);
    // まとめの画面にも同じ行
    await expect(page.getByText('時間を足した回数：1回（合計1分）')).toBeVisible();
  });
});

test.describe('timer の時間切れのルールは、320px でも溢れず、操作の帯に隠れない', () => {
  /** 画面の中で矩形が交わるか（隠れの検出）。 */
  async function overlapsDock(page: Page, selector: string): Promise<boolean> {
    return page.evaluate((sel) => {
      const target = document.querySelector(sel);
      const dock = document.querySelector('.ui-actions--dock');
      if (target === null || dock === null) throw new Error(`${sel} か下端の帯が無い（判定が空振りする）`);
      const a = target.getBoundingClientRect();
      const b = dock.getBoundingClientRect();
      return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    }, selector);
  }

  test('Given 幅 320 / When 「回数を決めて足す」のロビーと、足せるセッションを見る / Then 横に溢れず、「+1 分」は操作の帯に隠れない', async ({
    page,
    openPeer,
  }) => {
    // Given
    await page.setViewportSize({ width: 320, height: 640 });
    await page.clock.install();
    await dropTimePings(page);
    const code = await createRoom(page, HOST);
    const guest = await openPeer('timer-extension-guest');
    await joinAsDriver(guest.page, code, GUEST);
    await expect(lobbyRotationRow(page, GUEST, 2)).toHaveCount(1);
    await intervalButton(page, '3分').click();

    // When / Then: ロビー（型・長さ・回数の 3 段が出ている）
    await chooseRule(page, '回数を決めて足す');
    await expect(page.getByRole('group', { name: '1人の番で足せる回数' })).toBeVisible();
    await expectNoHorizontalOverflow(page);

    // When / Then: セッション
    await page.getByRole('button', { name: 'セッションを開始' }).click();
    await expect(page.getByRole('timer')).toBeVisible();
    await advanceClock(page, 130_000);
    const extend = page.getByRole('button', { name: '時間を1分足す' });
    await expect(extend).toBeVisible();
    await extend.scrollIntoViewIfNeeded();
    await expectNoHorizontalOverflowSettled(page);
    expect(await overlapsDock(page, '.extension-extend button'), '「+1 分」が下端の帯に隠れている').toBe(false);
  });

  test('Given 「回数を決めて足す」のロビーとセッション / When 幅 320・390・文字 100%・200% で選択肢の高さと、ルールの 1 行と「次: …」の間を測る / Then 選択肢は 44px 以上で、間は 8px 以上', async ({
    page,
    openPeer,
  }) => {
    // Given
    await page.clock.install();
    await dropTimePings(page);
    const code = await createRoom(page, HOST);
    const guest = await openPeer('timer-extension-guest');
    await joinAsDriver(guest.page, code, GUEST);
    await expect(lobbyRotationRow(page, GUEST, 2)).toHaveCount(1);
    await intervalButton(page, '3分').click();
    await chooseRule(page, '回数を決めて足す');
    const groups = ['時間切れのルール', '1回に足す時間', '1人の番で足せる回数'];

    // When / Then: ロビーの選択肢（折り返しで行を詰めても当たりが 44px を割らない）
    for (const scale of ['100%', '200%']) {
      await page.evaluate((v) => {
        document.documentElement.style.fontSize = v;
      }, scale);
      for (const width of [320, 390]) {
        await page.setViewportSize({ width, height: 800 });
        for (const name of groups) {
          const heights = await page
            .getByRole('group', { name, exact: true })
            .getByRole('button')
            .evaluateAll((els) => els.map((el) => ({ text: el.textContent ?? '', h: el.getBoundingClientRect().height })));
          expect(heights.length, `${name}（${width}・${scale}）の選択肢が見つからない`).toBeGreaterThan(0);
          for (const { text, h } of heights) {
            expect(h, `${name}「${text}」（幅 ${width}・文字 ${scale}）の高さ`).toBeGreaterThanOrEqual(44);
          }
        }
      }
    }
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '';
    });

    // When / Then: セッション（ルールの 1 行と「次: …」が 0px で接しない）
    await page.getByRole('button', { name: 'セッションを開始' }).click();
    await expect(page.getByRole('timer')).toBeVisible();
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 800 });
      const gap = await page.evaluate(() => {
        const status = document.querySelector('.extension-status');
        const next = document.querySelector('.session-next');
        if (status === null || next === null) throw new Error('.extension-status か .session-next が無い（判定が空振りする）');
        return next.getBoundingClientRect().top - status.getBoundingClientRect().bottom;
      });
      expect(gap, `ルールの 1 行と「次: …」の間（幅 ${width}）`).toBeGreaterThanOrEqual(8);
    }
  });
});
