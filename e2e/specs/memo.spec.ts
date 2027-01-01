/**
 * メモ（#956）。
 *
 * - `@core` — 2 人が足した 1 件が、両方の画面に同じ順で出ること。
 *   **本番にメモが入った後の `pnpm e2e:prod` が見る前提**で、配布の前の本番に当てると落ちる（`/memo/` がまだ無い。`deploy/memo`）。
 *   タグは describe のタイトルの先頭に置く（`e2e/tests/spec-tags.test.ts`）。
 * - タグ無し — お題の話題ごとの区切り（#956 の PR 4）・動かす・ぶら下げる・並べ直す・直前の並びに戻す（#956 の PR 3）、2 人で直す・編集中の表示・消して戻す・キーボードだけの操作・ほかの人の操作で自分の入力欄が変わらないこと・変換の確定の Enter で送らないこと・途中を読んでいる位置・狭い画面の組み方・
 *   自分の操作の返事と接続の状態が、状態の行に（窓の中に）出ること。
 */
import { expect, test } from '../fixtures/test';
import type { Locator, Page, WebSocketRoute } from '@playwright/test';
import {
  addButton,
  addMemo,
  bodyField,
  editButton,
  joinMemoTool,
  keywordField,
  memoRegion,
  memoRow,
  memoRows,
  openMemoTool,
} from '../support/memo';
import { joinTopicTool } from '../support/topic';

const NAME_A = 'e2e-memo-a';
const NAME_B = 'e2e-memo-b';

test.describe('@core 全員で 1 つの一覧', () => {
  test('Given 同じルームの 2 人 / When それぞれ 1 件ずつ足す / Then 両方の画面に同じ順で出る', async ({ page, openPeer }) => {
    const url = await openMemoTool(page, NAME_A);
    const peer = await openPeer('memo-b');
    await joinMemoTool(peer.page, url, NAME_B);

    await addMemo(page, '認可', '確かめる');
    await expect(memoRows(peer.page)).toHaveCount(1);
    await addMemo(peer.page, '配布', '順を決める');

    for (const screen of [page, peer.page]) {
      await expect(memoRows(screen)).toHaveCount(2);
      await expect(memoRows(screen).nth(0)).toContainText('認可 … 確かめる');
      await expect(memoRows(screen).nth(0)).toContainText(NAME_A);
      await expect(memoRows(screen).nth(1)).toContainText('配布 … 順を決める');
      await expect(memoRows(screen).nth(1)).toContainText(NAME_B);
    }
  });
});

test.describe('入力欄は、ほかの人の操作で変わらない', () => {
  test('Given A が変換中の書きかけと選択範囲 / When B が 10 件足す / Then A の欄の位置・値・選択範囲・フォーカスは変わらない', async ({ page, openPeer }) => {
    const url = await openMemoTool(page, NAME_A);
    const peer = await openPeer('memo-draft-b');
    await joinMemoTool(peer.page, url, NAME_B);

    await keywordField(page).fill('書きかけ');
    const field = bodyField(page);
    await field.fill('まだ送らない内容');
    await field.evaluate((el: HTMLTextAreaElement) => {
      el.focus();
      el.setSelectionRange(2, 5);
      el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    });
    const boxes = async () => [await keywordField(page).boundingBox(), await field.boundingBox(), await addButton(page).boundingBox()];
    const before = await boxes();

    // 足す口の枠は 10 個まで続けて使える（同期サーバーの頻度の枠）
    for (let i = 1; i <= 10; i += 1) await addMemo(peer.page, `K${i}`, `B${i}`);
    await expect(memoRows(page)).toHaveCount(10);

    expect(await boxes()).toEqual(before);
    await expect(keywordField(page)).toHaveValue('書きかけ');
    await expect(field).toHaveValue('まだ送らない内容');
    await expect(field).toBeFocused();
    expect(await field.evaluate((el: HTMLTextAreaElement) => [el.selectionStart, el.selectionEnd])).toEqual([2, 5]);
  });

  test('Given 内容の欄 / When 変換を確定する Enter / Then 送らず、字は残る', async ({ page }) => {
    await openMemoTool(page, NAME_A);
    const field = bodyField(page);
    await field.fill('へんかん');
    await field.evaluate((el) => {
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true }));
    });
    await expect(field).toHaveValue('へんかん');
    await expect(memoRows(page)).toHaveCount(0);
    // 対照: ふつうの Enter は送る（上の「送らない」が、欄が死んでいるためではないこと）
    await field.press('Enter');
    await expect(memoRows(page)).toHaveCount(1);
  });
});

/** 入力欄の文書の中での位置（ページが送れる高さでも比べられるように、スクロール量を足す） */
async function composerBox(page: Page): Promise<{ x: number; y: number; width: number; height: number }> {
  return page.getByRole('form', { name: 'メモを足す' }).evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y + window.scrollY, width: r.width, height: r.height };
  });
}

/** 入力欄が動いていない（描画の端数は 1/64px ほど揺れるので、0.5px まで許す） */
async function expectComposerStill(page: Page, before: Awaited<ReturnType<typeof composerBox>>): Promise<void> {
  const now = await composerBox(page);
  for (const key of ['x', 'y', 'width', 'height'] as const) {
    expect(Math.abs(now[key] - before[key]), `入力欄の ${key}（${before[key]} → ${now[key]}）`).toBeLessThanOrEqual(0.5);
  }
}

/**
 * メモの同期を実サーバーへ中継し、返事（`memo.ack`）を止めておく口と、切断する口を返す。**メモを開く前に掛けること**。
 * 切断の作り方は `notices-a11y.spec.ts` と同じ（掴んでいる接続を閉じ、以後の接続は開く前に閉じる）。
 */
async function relayMemo(page: Page) {
  let client: WebSocketRoute | null = null;
  let down = false;
  let holding = false;
  const held: { outcome: string; deliver: () => void }[] = [];
  const outcomes: string[] = [];
  await page.routeWebSocket(/\/ws\?.*\btool=memo\b/, (ws) => {
    if (down) {
      void ws.close();
      return;
    }
    client = ws;
    const server = ws.connectToServer();
    ws.onMessage((message) => server.send(message));
    server.onMessage((message) => {
      const frame = JSON.parse(String(message)) as { type: string; outcome?: string };
      const deliver = (): void => {
        if (frame.type === 'memo.ack') outcomes.push(frame.outcome!);
        ws.send(message);
      };
      if (frame.type === 'memo.ack' && holding) held.push({ outcome: frame.outcome!, deliver });
      else deliver();
    });
  });
  return {
    /** 画面へ届けた返事の結果（届けた順） */
    outcomes,
    hold: () => {
      holding = true;
    },
    heldCount: () => held.length,
    /** 止めている返事の結果（届いた順） */
    heldOutcomes: () => held.map((reply) => reply.outcome),
    release: () => {
      holding = false;
      for (const reply of held.splice(0)) reply.deliver();
    },
    cut: async () => {
      down = true;
      expect(client, '中継が接続を掴んでいない').not.toBeNull();
      await client!.close();
    },
  };
}

/**
 * 要素の矩形が、画面の窓と（渡せば）送る箱の外へはみ出している長さ（px）。
 * `toBeVisible` は送る箱や窓の外でも通るので、座標で見る。
 */
async function overflowOf(target: Locator, box?: string): Promise<number> {
  return target.evaluate((el, selector) => {
    const r = el.getBoundingClientRect();
    const windowRect = { top: 0, left: 0, bottom: window.innerHeight, right: window.innerWidth };
    const clips = [windowRect, ...(selector ? [document.querySelector(selector)!.getBoundingClientRect()] : [])];
    return Math.max(...clips.flatMap((c) => [c.top - r.top, c.left - r.left, r.bottom - c.bottom, r.right - c.right]));
  }, box ?? null);
}

const statusLine = (page: Page): Locator => page.locator('.memo-status');
const REFUSED = '少し待ってください';

/** 別の人を玄関に入れ、そこから呼びかける（知らせが先に出ている場面を作る） */
async function callOver(caller: Page, url: string, page: Page): Promise<void> {
  await caller.goto(url);
  await caller.getByLabel('あなたの名前').fill(NAME_B);
  await caller.getByRole('button', { name: '参加する' }).click();
  await expect(caller.getByRole('list', { name: 'ツール' })).toBeVisible();
  await caller.getByLabel('呼ぶ道具').selectOption({ label: 'Planning Poker' });
  await caller.getByRole('button', { name: '呼んで移る' }).click();
  await expect(page.locator('.ui-call')).toBeVisible();
}

/** 面が入力欄に重ならず、一覧が面の半分以上を持つ */
async function expectStageKept(page: Page): Promise<void> {
  const composer = await composerBox(page);
  const stage = await page.locator('.memo-stage').evaluate((el) => ({
    height: el.getBoundingClientRect().height,
    bottoms: [...el.children].map((child) => child.getBoundingClientRect().bottom + window.scrollY),
    list: el.querySelector('.memo-scroll')!.getBoundingClientRect().height,
  }));
  expect(stage.bottoms).toHaveLength(2);
  for (const bottom of stage.bottoms) expect(bottom).toBeLessThanOrEqual(composer.y + 0.5);
  // 端数の丸めを 1px まで許す
  expect(stage.list).toBeGreaterThanOrEqual(stage.height / 2 - 1);
}

test.describe('自分の操作の返事と接続の状態は、状態の行に出る', () => {
  for (const viewport of [
    { width: 320, height: 568 },
    { width: 390, height: 640 },
  ]) {
    const size = `${viewport.width}×${viewport.height}`;

    test(`Given ${size} で呼びかけが出ている / When 欄が空の所へ断られる / Then 字が欄へ戻り、理由が窓の中の状態の行に出て、入力欄は動かない`, async ({
      page,
      openPeer,
    }) => {
      await page.setViewportSize(viewport);
      const relay = await relayMemo(page);
      const url = await openMemoTool(page, NAME_A);
      const caller = await openPeer(`memo-call-${viewport.width}`);
      await callOver(caller.page, url, page);
      const before = await composerBox(page);

      // 頻度の枠（続けて 10 件・1 秒に 1 件戻る）を使い切るまで足す。返事を 1 つずつ待つ
      let sent = 0;
      while (sent < 40 && relay.outcomes.at(-1) !== 'RATE_LIMITED') {
        sent += 1;
        await keywordField(page).fill(`K${sent}`);
        await bodyField(page).fill(`B${sent}`);
        await bodyField(page).press('Enter');
        await expect.poll(() => relay.outcomes.length).toBe(sent);
      }
      expect(relay.outcomes.at(-1)).toBe('RATE_LIMITED');

      await expect(keywordField(page)).toHaveValue(`K${sent}`);
      await expect(bodyField(page)).toHaveValue(`B${sent}`);
      await expect(statusLine(page)).toContainText(REFUSED);
      expect(await overflowOf(statusLine(page))).toBeLessThanOrEqual(0.5);
      await expect(page.getByRole('button', { name: '欄に戻す' })).toHaveCount(0);
      await expectComposerStill(page, before);
      await expectStageKept(page);
    });

    test(`Given ${size} で呼びかけが出ている / When 書きかけがある所へ断られる / Then 件数が窓の中に出て、「見る」で残った 1 件が受け皿と窓の中に来る`, async ({
      page,
      openPeer,
    }) => {
      await page.setViewportSize(viewport);
      const relay = await relayMemo(page);
      const url = await openMemoTool(page, NAME_A);
      const caller = await openPeer(`memo-kept-${viewport.width}`);
      await callOver(caller.page, url, page);
      const before = await composerBox(page);

      // 返事を止めて枠を超える数を送り、書きかけを置いてから返事を通す
      relay.hold();
      // 枠は時間で戻るので、件数を決め打ちにせず、断られた返事が 2 件以上になるまで足す（遅いと足りてしまう）
      const rejected = () => relay.heldOutcomes().filter((outcome) => outcome === 'RATE_LIMITED').length;
      for (let i = 1; i <= 40 && rejected() < 2; i += 1) {
        await addMemo(page, `K${i}`, `B${i}`);
        await expect.poll(() => relay.heldCount()).toBe(i);
      }
      expect(rejected()).toBeGreaterThanOrEqual(2);
      await bodyField(page).fill('書きかけ');
      relay.release();

      await expect(statusLine(page)).toContainText('件足せません');
      await expect(bodyField(page)).toHaveValue('書きかけ');
      expect(await overflowOf(statusLine(page))).toBeLessThanOrEqual(0.5);
      await expectComposerStill(page, before);
      await expectStageKept(page);

      // 受け皿を下へ送って、1 件目が見えていない状態にしてから押す（送る処理が無いと赤になる）
      const first = page.locator('.memo-unsent li').first();
      await page.locator('.memo-tray').evaluate((el) => {
        el.scrollTop = el.scrollHeight;
      });
      expect(await overflowOf(first.locator('.memo-text'), '.memo-tray')).toBeGreaterThan(0.5);

      await page.getByRole('button', { name: '見る' }).click();
      await expect(first).toBeFocused();
      expect(await overflowOf(first.locator('.memo-text'), '.memo-tray')).toBeLessThanOrEqual(0.5);
    });
  }

  for (const { width, height, root } of [
    { width: 320, height: 568, root: 100 },
    { width: 390, height: 640, root: 100 },
    { width: 320, height: 568, root: 200 },
  ]) {
    test(`Given ${width}×${height}・文字 ${root}% で切れた / When 「足す」を押す / Then 窓の中の状態の行が接続を伝え、字は残る`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      const relay = await relayMemo(page);
      await openMemoTool(page, NAME_A);
      await page.evaluate((size) => {
        document.documentElement.style.fontSize = `${size}%`;
      }, root);
      await bodyField(page).fill('書きかけ');
      await relay.cut();
      await expect(addButton(page)).toHaveAttribute('aria-disabled', 'true');

      // `aria-disabled` のボタンは Playwright が押せないとみなすので、force で実際の押下を起こす
      await addButton(page).click({ force: true });

      await expect(statusLine(page)).toContainText('切断中');
      await expect.poll(() => overflowOf(statusLine(page))).toBeLessThanOrEqual(0.5);
      await expect(bodyField(page)).toHaveValue('書きかけ');
    });
  }
});

test.describe('一覧の位置と狭い画面', () => {
  test('Given 途中を読んでいる A / When B が 1 件足す / Then A の読んでいる位置は動かない', async ({ page, openPeer }) => {
    await page.setViewportSize({ width: 390, height: 640 });
    const url = await openMemoTool(page, NAME_A);
    const peer = await openPeer('memo-scroll-b');
    await joinMemoTool(peer.page, url, NAME_B);

    for (let i = 1; i <= 9; i += 1) await addMemo(peer.page, `K${i}`, `長めの内容の ${i} 件目。折り返すくらいの字を書いておく`);
    await expect(memoRows(page)).toHaveCount(9);
    const region = memoRegion(page);
    // 前提: 一覧があふれている（あふれていないと、位置の判定が空振りする）
    expect(await region.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeGreaterThan(100);
    await region.evaluate((el) => {
      el.scrollTop = 0;
      el.dispatchEvent(new Event('scroll'));
    });

    await addMemo(peer.page, 'K10', 'B10');
    await expect(memoRows(page)).toHaveCount(10);
    expect(await region.evaluate((el) => el.scrollTop)).toBe(0);
  });

  test('Given 幅 320・高さ 568 / When 一覧があふれる / Then 入力欄は一覧を覆わない', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await openMemoTool(page, NAME_A);
    for (let i = 1; i <= 6; i += 1) await addMemo(page, `K${i}`, `長めの内容の ${i} 件目。折り返すくらいの字を書いておく`);
    await expect(memoRows(page)).toHaveCount(6);
    const list = await memoRegion(page).boundingBox();
    const composer = await keywordField(page).boundingBox();
    expect(list).not.toBeNull();
    expect(composer).not.toBeNull();
    expect(list!.y + list!.height).toBeLessThanOrEqual(composer!.y);
  });
});

test.describe('直す・消す・元に戻す', () => {
  test('Given 文字 200% でページを途中まで送り内容の欄にいる / When ほかの人が上の 1 件を消して戻す / Then 欄の窓の中の位置は変わらない', async ({
    page,
    openPeer,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const url = await openMemoTool(page, NAME_A);
    const peer = await openPeer('memo-anchor-b');
    await joinMemoTool(peer.page, url, NAME_B);
    for (let i = 1; i <= 9; i += 1) await addMemo(peer.page, `K${i}`, `長めの内容の ${i} 件目。折り返すくらいの字を書いておく`);
    await expect(memoRows(page)).toHaveCount(9);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    await bodyField(page).focus();
    await page.evaluate(() => scrollTo(0, (document.documentElement.scrollHeight - innerHeight) / 2));
    // 前提: ページが送られている（送れないと、補正の有無を見分けられない）
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(0);
    const top = async () => (await bodyField(page).boundingBox())!.y;
    const before = await top();

    await editButton(peer.page, 'K1').click();
    await peer.page.getByRole('button', { name: 'このメモを消す', exact: true }).click();
    await expect(memoRows(page)).toHaveCount(8);
    expect(await top()).toBeCloseTo(before, 0);
    await peer.page.getByRole('button', { name: '元に戻す', exact: true }).click();
    await expect(memoRows(page)).toHaveCount(9);
    expect(await top()).toBeCloseTo(before, 0);
    await expect(bodyField(page)).toBeFocused();
  });

  test('Given 2 人 / When 片方が直し始めて保存する / Then 相手の行に編集中と出て、保存で消え、直した中身が両方に出る', async ({ page, openPeer }) => {
    const url = await openMemoTool(page, NAME_A);
    const peer = await openPeer('memo-edit-b');
    await joinMemoTool(peer.page, url, NAME_B);
    await addMemo(page, '認可', '確かめる');
    await expect(memoRows(peer.page)).toHaveCount(1);

    await editButton(page, '認可').click();
    await expect(keywordField(page)).toHaveValue('認可');
    await expect(memoRow(peer.page, '認可')).toContainText(`${NAME_A}さんが編集中`);
    await expect(memoRow(page, '認可')).not.toContainText('編集中');

    await bodyField(page).fill('確かめた');
    await bodyField(page).press('Enter');
    for (const screen of [page, peer.page]) {
      await expect(memoRows(screen)).toHaveText([/認可 … 確かめた/]);
      await expect(memoRow(screen, '認可')).not.toContainText('編集中');
    }
    await expect(editButton(page, '認可')).toBeFocused();
    await expect(addButton(page)).toBeVisible();
  });

  test('Given A が直している最中の書きかけと選択範囲 / When B が 5 件足して 2 件消す / Then A の欄の位置・値・選択範囲・フォーカスは変わらない', async ({
    page,
    openPeer,
  }) => {
    const url = await openMemoTool(page, NAME_A);
    const peer = await openPeer('memo-edit-still-b');
    await joinMemoTool(peer.page, url, NAME_B);
    for (const name of ['一', '二', '三']) await addMemo(page, name, `${name}の内容`);
    await expect(memoRows(peer.page)).toHaveCount(3);

    const widths = async () => [(await keywordField(page).boundingBox())?.width, (await bodyField(page).boundingBox())?.width];
    const adding = await widths();
    await editButton(page, '三').click();
    expect(await widths()).toEqual(adding);
    const field = bodyField(page);
    await field.fill('まだ保存しない内容');
    await field.evaluate((el: HTMLTextAreaElement) => {
      el.focus();
      el.setSelectionRange(2, 5);
      el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    });
    const boxes = async () => [
      await keywordField(page).boundingBox(),
      await field.boundingBox(),
      await page.getByRole('button', { name: '保存', exact: true }).boundingBox(),
    ];
    const before = await boxes();

    for (let i = 1; i <= 5; i += 1) await addMemo(peer.page, `K${i}`, `B${i}`);
    for (const name of ['一', '二']) {
      await editButton(peer.page, name).click();
      await peer.page.getByRole('button', { name: 'このメモを消す', exact: true }).click();
      await expect(memoRow(peer.page, `${name}の内容`)).toHaveCount(0);
    }
    await expect(memoRows(page)).toHaveCount(6);

    expect(await boxes()).toEqual(before);
    await expect(keywordField(page)).toHaveValue('三');
    await expect(field).toHaveValue('まだ保存しない内容');
    await expect(field).toBeFocused();
    expect(await field.evaluate((el: HTMLTextAreaElement) => [el.selectionStart, el.selectionEnd])).toEqual([2, 5]);
  });

  test('Given 3 件 / When 真ん中を消して「元に戻す」 / Then 元の並びに戻る', async ({ page, openPeer }) => {
    const url = await openMemoTool(page, NAME_A);
    const peer = await openPeer('memo-undo-b');
    await joinMemoTool(peer.page, url, NAME_B);
    for (const name of ['一', '二', '三']) await addMemo(page, name, `${name}の内容`);

    await editButton(peer.page, '二').click();
    await peer.page.getByRole('button', { name: 'このメモを消す', exact: true }).click();
    await expect(memoRows(page)).toHaveCount(2);
    await expect(keywordField(peer.page)).toBeFocused();
    await peer.page.getByRole('button', { name: '元に戻す', exact: true }).click();

    for (const screen of [page, peer.page]) await expect(memoRows(screen)).toHaveText([/一の内容/, /二の内容/, /三の内容/]);
  });

  test('Given 続けて 2 件消した / When 戻す / Then 元の並びになる', async ({ page }) => {
    await openMemoTool(page, NAME_A);
    for (const name of ['一', '二', '三']) await addMemo(page, name, `${name}の内容`);

    for (const name of ['二', '一']) {
      await editButton(page, name).click();
      await page.getByRole('button', { name: 'このメモを消す', exact: true }).click();
      await expect(memoRow(page, `${name}の内容`)).toHaveCount(0);
    }
    // 画面が持つ「元に戻す」は後に消した 1 件（先に消した方は、ほかの人が戻せる。順は単体の性質テストが持つ）
    await page.getByRole('button', { name: '元に戻す', exact: true }).click();
    await expect(memoRows(page)).toHaveText([/一の内容/, /三の内容/]);
  });

  test('Given キーボードだけ / When 直す・消す・戻す / Then それぞれ通り、フォーカスが body に落ちない', async ({ page }) => {
    await openMemoTool(page, NAME_A);
    await addMemo(page, '認可', '確かめる');

    await editButton(page, '認可').focus();
    await page.keyboard.press('Enter');
    await expect(keywordField(page)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(editButton(page, '認可')).toBeFocused();

    // フォーカスが戻った行の「直す」は、キーボードの Enter を少しの間（500 ミリ秒）受けない。2 度目の Enter で
    // 開き直さないための守りで、画面には終わりの合図が無いので時間で待つ
    await page.waitForTimeout(600);
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await expect(bodyField(page)).toBeFocused();
    await page.keyboard.press('End');
    await page.keyboard.type('追記');
    await page.keyboard.press('Enter');
    await expect(memoRows(page)).toHaveText([/確かめる追記/]);
    await expect(editButton(page, '認可')).toBeFocused();

    await page.waitForTimeout(600);
    await page.keyboard.press('Enter');
    await expect(keywordField(page)).toBeFocused();
    // 「このメモを消す」は状態の行（キーワードの欄の 1 つ前）
    await page.keyboard.press('Shift+Tab');
    await expect(page.getByRole('button', { name: 'このメモを消す', exact: true })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(memoRows(page)).toHaveCount(0);
    await expect(keywordField(page)).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(page.getByRole('button', { name: '元に戻す', exact: true })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(memoRows(page)).toHaveCount(1);
    await expect(keywordField(page)).toBeFocused();
  });
});

/** 一覧の形。子は「>」を付け、行はキーワードで表す */
async function shapeOf(page: Page): Promise<string[]> {
  return memoRows(page).evaluateAll((rows) =>
    rows.map((row) => `${row.closest('.memo-children') ? '>' : ''}${/キー[一二三]/.exec(row.textContent ?? '')?.[0] ?? '?'}`),
  );
}

const button = (page: Page, name: string): Locator => page.getByRole('button', { name, exact: true });

/** 入力欄の「ぶら下げる」。読み上げ名は相手を含む（動かす帯の「ぶら下げる」とは別） */
const childToggle = (page: Page): Locator => page.getByRole('button', { name: /」にぶら下げる$/ });

/** 二・一・三の順に足す（キーワードの順に並べ直すと、順が変わる） */
async function addThree(page: Page): Promise<void> {
  for (const name of ['二', '一', '三']) await addMemo(page, `キー${name}`, `${name}の内容`);
}

// キーワードは漢数字の順でなく、照合の順（一 < 三 < 二 は音読みの「いち・さん・に」）で並ぶ
const ADDED = ['キー二', 'キー一', 'キー三'];
const SORTED_BY_KEYWORD = ['キー一', 'キー三', 'キー二'];

test.describe('動かす・ぶら下げる・並べ直す・戻す', () => {
  test('Given 2 人 / When 上へ・ぶら下げる・外に出す・並べ直す・戻す / Then どの段でも両方の画面が同じ形になる', async ({
    page,
    openPeer,
  }) => {
    const url = await openMemoTool(page, NAME_A);
    const peer = await openPeer('memo-move-b');
    await joinMemoTool(peer.page, url, NAME_B);
    await addThree(page);
    const both = async (expected: string[]) => {
      for (const screen of [page, peer.page]) await expect.poll(() => shapeOf(screen)).toEqual(expected);
    };
    await both(ADDED);

    await editButton(page, 'キー三').click();
    // 帯は出た直後（500 ミリ秒）の押下を受けない。画面には終わりの合図が無いので時間で待つ
    await page.waitForTimeout(600);
    await button(page, '上へ').click();
    await both(['キー二', 'キー三', 'キー一']);
    await button(page, 'ぶら下げる').click();
    await both(['キー二', '>キー三', 'キー一']);
    await button(page, '外に出す').click();
    await both(['キー二', 'キー三', 'キー一']);
    await button(page, 'やめる').click();

    await button(page, 'キーワードの順').click();
    await both(SORTED_BY_KEYWORD);
    await expect(peer.page.locator('.memo-tray')).toContainText(`${NAME_A}さんがキーワードの順に並べ直しました`);
    await button(peer.page, '直前の並びに戻す').click();
    await both(['キー二', 'キー三', 'キー一']);
    await expect(button(page, '直前の並びに戻す')).toHaveCount(0);
  });

  test('Given A が変換中の書きかけ / When B が並べ直して戻す / Then A の欄の位置・値・選択範囲・フォーカスは変わらない', async ({ page, openPeer }) => {
    const url = await openMemoTool(page, NAME_A);
    const peer = await openPeer('memo-sort-still-b');
    await joinMemoTool(peer.page, url, NAME_B);
    await addThree(page);
    await expect(memoRows(peer.page)).toHaveCount(3);
    const field = bodyField(page);
    await field.fill('まだ送らない内容');
    await field.evaluate((el: HTMLTextAreaElement) => {
      el.focus();
      el.setSelectionRange(2, 5);
      el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    });
    const before = await composerBox(page);

    await button(peer.page, 'キーワードの順').click();
    await expect.poll(() => shapeOf(page)).toEqual(SORTED_BY_KEYWORD);
    await expectComposerStill(page, before);
    await button(peer.page, '直前の並びに戻す').click();
    await expect.poll(() => shapeOf(page)).toEqual(ADDED);

    await expectComposerStill(page, before);
    await expect(field).toHaveValue('まだ送らない内容');
    await expect(field).toBeFocused();
    expect(await field.evaluate((el: HTMLTextAreaElement) => [el.selectionStart, el.selectionEnd])).toEqual([2, 5]);
  });

  test('Given キーボードだけ / When 動かす・ぶら下げる・並べ直す / Then それぞれ通り、フォーカスが body に落ちない', async ({ page }) => {
    await openMemoTool(page, NAME_A);
    await addThree(page);
    await editButton(page, 'キー三').focus();
    await page.keyboard.press('Enter');

    await button(page, '上へ').focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => shapeOf(page)).toEqual(['キー二', 'キー三', 'キー一']);
    await expect(button(page, '上へ')).toBeFocused();

    await button(page, 'ぶら下げる').focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => shapeOf(page)).toEqual(['キー二', '>キー三', 'キー一']);
    await expect(button(page, '外に出す')).toBeFocused();
    // 移った先のボタンは、直後（500 ミリ秒）のキーを受けない
    await page.waitForTimeout(600);
    await page.keyboard.press('Enter');
    await expect.poll(() => shapeOf(page)).toEqual(['キー二', 'キー三', 'キー一']);
    await expect(button(page, 'ぶら下げる')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(editButton(page, 'キー三')).toBeFocused();

    await button(page, 'キーワードの順').focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => shapeOf(page)).toEqual(SORTED_BY_KEYWORD);
    await expect(button(page, 'キーワードの順')).toBeFocused();
    await button(page, '直前の並びに戻す').focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => shapeOf(page)).toEqual(['キー二', 'キー三', 'キー一']);
    await expect(button(page, '直前の並びに戻す')).toHaveCount(0);
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(false);
  });
});

/** 行が、一覧の枠と窓の両方の中に収まっているか（はみ出した高さ。0 なら全部見える） */
async function hiddenOf(row: Locator): Promise<number> {
  return row.evaluate((el) => {
    const list = el.closest('.memo-scroll')!.getBoundingClientRect();
    const { top, bottom } = el.getBoundingClientRect();
    return Math.max(0, Math.max(list.top, 0) - top) + Math.max(0, bottom - Math.min(list.bottom, innerHeight));
  });
}

async function addMany(page: Page, count: number, body = '内容'): Promise<void> {
  // 続けて足せる枠（10 件）に収める
  for (let i = 1; i <= count; i += 1) await addMemo(page, `キー${i}`, `${i} 件目の${body}`);
}

test.describe('読んでいる位置と、直している行', () => {
  test('Given 末尾を見ている / When ほかの人が並べ直し、知らせが消えた後に足す / Then 足された 1 件が見える', async ({ page, openPeer }) => {
    await page.setViewportSize({ width: 390, height: 640 });
    const url = await openMemoTool(page, NAME_A);
    const peer = await openPeer('memo-follow-b');
    await joinMemoTool(peer.page, url, NAME_B);
    await addMany(page, 8);
    await expect(memoRows(peer.page)).toHaveCount(8);

    // 足した順なので並びは変わらないように、先に 1 件を手で動かす
    await editButton(peer.page, 'キー1').click();
    await peer.page.waitForTimeout(600);
    await button(peer.page, '下へ').click();
    await button(peer.page, 'やめる').click();
    const list = page.locator('.memo-scroll');
    const tray = page.locator('.memo-tray');
    // 動かした知らせが消えて、一覧の大きさが戻ってから測る
    await expect(tray).toBeEmpty({ timeout: 10_000 });
    const end = await list.evaluate((el) => ({ top: el.scrollTop, max: el.scrollHeight - el.clientHeight }));
    expect(end.max).toBeGreaterThan(50);
    expect(end.top).toBeGreaterThanOrEqual(end.max - 1);
    // 見出しの行が伸びると送り位置は変わるので、見えている行の位置で測る
    const position = () => memoRows(page).last().evaluate((el) => el.getBoundingClientRect().top);
    const before = await position();

    await button(peer.page, '時刻の順').click();
    await expect(tray).toContainText('並べ直しました');
    // 知らせが出ている間も、読んでいる所は動かない
    await page.waitForTimeout(300);
    expect(Math.abs((await position()) - before)).toBeLessThanOrEqual(1);
    // 知らせは 5 秒で消える
    await expect(tray).not.toContainText('並べ直しました', { timeout: 10_000 });

    await addMemo(peer.page, '最後', 'ほかの人の 1 件');
    await expect(memoRows(page)).toHaveCount(9);
    await expect.poll(() => hiddenOf(memoRows(page).last())).toBeLessThanOrEqual(1);
  });

  test('Given 末尾を見ている / When 末尾の 1 つ上の行を直してやめ、ほかの人が足す / Then 足された 1 件が見える', async ({ page, openPeer }) => {
    await page.setViewportSize({ width: 390, height: 640 });
    const url = await openMemoTool(page, NAME_A);
    const peer = await openPeer('memo-edit-follow-b');
    await joinMemoTool(peer.page, url, NAME_B);
    await addMany(page, 8);
    await expect(memoRows(peer.page)).toHaveCount(8);

    // 送らずに見えている行（直し始めても一覧を送らない）
    await editButton(page, 'キー7').click();
    await page.waitForTimeout(600);
    await button(page, 'やめる').click();

    await addMemo(peer.page, '最後', 'ほかの人の 1 件');
    await expect(memoRows(page)).toHaveCount(9);
    await expect.poll(() => hiddenOf(memoRows(page).last())).toBeLessThanOrEqual(1);
  });

  test('Given 844×390 の横向き / When 直し始めて上へを続けて押す / Then 直している行が一覧と窓の中にある', async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await openMemoTool(page, NAME_A);
    // 1 件を 2 行以上にして、一覧を十分に長くする（短いと、行が一覧の上端まで来ず窓の外に出ない）
    await addMany(page, 10, '長い内容'.repeat(15));
    await editButton(page, 'キー9').click();
    const editing = page.locator('.memo-item[data-editing]');
    await expect.poll(() => hiddenOf(editing)).toBeLessThanOrEqual(1);
    await page.waitForTimeout(600);
    // 帯と欄が見える所までページを送る。一覧の上の方は窓の外へ出る
    await page.evaluate(() => window.scrollTo(0, window.scrollY + document.querySelector('.memo-scroll')!.getBoundingClientRect().top + 90));
    const listTop = await page.locator('.memo-scroll').evaluate((el) => el.getBoundingClientRect().top);
    expect(listTop).toBeLessThan(-60);
    for (let i = 0; i < 6; i += 1) {
      await button(page, '上へ').click();
      await expect.poll(() => shapeIndex(page)).toBe(7 - i);
      await expect.poll(() => hiddenOf(editing)).toBeLessThanOrEqual(1);
    }
  });

  test('Given 欄で書いている途中 / When 「ぶら下げる」を押す / Then 欄のフォーカスと選択範囲は残る', async ({ page }) => {
    await openMemoTool(page, NAME_A);
    await addMemo(page, 'キー一', '一の内容');
    const field = bodyField(page);
    await field.fill('書いている途中');
    await field.evaluate((el: HTMLTextAreaElement) => {
      el.focus();
      el.setSelectionRange(2, 4);
    });
    await page.waitForTimeout(600);
    await childToggle(page).click();
    await expect(childToggle(page)).toHaveAttribute('aria-pressed', 'true');
    await expect(field).toBeFocused();
    expect(await field.evaluate((el: HTMLTextAreaElement) => [el.selectionStart, el.selectionEnd])).toEqual([2, 4]);
  });
});

/** その話題の区切り（ルーム全体を含む） */
const memoSection = (page: Page, title: string): Locator =>
  memoRegion(page)
    .locator('.memo-section')
    .filter({ has: page.getByRole('heading', { level: 2, name: new RegExp(`^${title}`) }) });

test.describe('お題の話題ごとの区切り', () => {
  test('Given メモの人とお題の人 / When 話題を足して場に出し、替えて、消す / Then 足した分はその話題に入り、消えた分はルーム全体に残って、入力欄は動かない', async ({
    page,
    openPeer,
  }) => {
    const url = await openMemoTool(page, NAME_A);
    const peer = await openPeer('memo-topic-b');
    await joinTopicTool(peer.page, url, NAME_B);
    const board = peer.page.getByRole('region', { name: 'お題の一覧', exact: true });
    await peer.page.getByRole('tab', { name: /^お題の一覧/ }).click();
    const topicAction = topicActions(board);
    const destination = page.locator('.memo-destination');
    const before = await composerBox(page);
    await expect(destination).toHaveCount(0);

    // 話題を 2 つ足して、1 つ目を場に出す
    await board.getByLabel('足す話題').fill('認証の方式\n配布の順');
    await board.getByLabel('足す話題').press('Enter');
    await expect(destination).toHaveText('足す先: ルーム全体');
    await expectComposerStill(page, before);
    await topicAction('認証の方式', '場に出す');
    await expect(destination).toHaveText('足す先: 認証の方式');
    await expect(memoSection(page, '認証の方式')).toBeVisible();
    await expectComposerStill(page, before);

    await addMemo(page, 'キー一', '一の内容');
    await expect(memoSection(page, '認証の方式').locator('.memo-item')).toContainText('キー一');

    // 話題を替えると、次の分は新しい話題に入る
    await topicAction('配布の順', '場に出す');
    await expect(destination).toHaveText('足す先: 配布の順');
    await addMemo(page, 'キー二', '二の内容');
    await expect(memoSection(page, '配布の順').locator('.memo-item')).toContainText('キー二');
    // 足す先の区切りが、いちばん下
    await expect(memoRegion(page).locator('.memo-section-name')).toHaveText(['認証の方式', '配布の順']);
    await expectComposerStill(page, before);

    // 話題を消すと、その分はルーム全体に残る
    await topicAction('認証の方式', '消す');
    await expect(memoSection(page, 'ルーム全体').locator('.memo-item')).toContainText('キー一');
    await expect(memoSection(page, '認証の方式')).toHaveCount(0);
    await expect(page.locator('.memo-tray')).toContainText('話題が消えたので、1 件をルーム全体へ移しました');
    await expect(memoRows(page)).toHaveCount(2);
    await expectComposerStill(page, before);
  });
});

test.describe('役に分けた試しで出た困りごと', () => {
  test('Given 書きかけのあるメモの人 / When ほかの人が場の話題を替える / Then 受け皿と読み上げで知らせ、書きかけと欄は動かない', async ({
    page,
    openPeer,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const url = await openMemoTool(page, NAME_A);
    const topic = await openPeer('memo-stage-notice');
    const { act } = await stageFirstTopic(topic.page, url, NAME_B, ['認証の方式', '配布の順']);
    await expect(page.locator('.memo-destination')).toHaveText('足す先: 認証の方式');
    // 先に入っていた人には、最初の話題が場に出たのも「替わった」
    await expect(page.locator('.memo-toast')).toHaveText('足す先が「認証の方式」に替わりました');
    // 後から入った人には、入った時の分を知らせない
    const late = (await openPeer('memo-stage-late')).page;
    await joinMemoTool(late, url, 'e2e-memo-c');
    await expect(late.locator('.memo-destination')).toHaveText('足す先: 認証の方式');
    await expect(late.locator('.memo-toast')).toHaveCount(0);

    await bodyField(page).fill('書いている途中');
    const before = await composerBox(page);

    await act('配布の順', '場に出す');
    const notice = '足す先が「配布の順」に替わりました';
    await expect(page.locator('.memo-toast')).toHaveText(notice);
    await expect(page.locator('.memo-live')).toHaveText(notice);
    await expect(bodyField(page)).toHaveValue('書いている途中');
    await expectComposerStill(page, before);
  });

  test('Given 1 件 / When 「ぶら下げる」を入れて子を足し、続けて足す / Then 子は 1 件ずつで、押し直すと同じ親に付き、欄は動かない', async ({ page }) => {
    await openMemoTool(page, NAME_A);
    await addMemo(page, 'キー一', '一の内容');
    const before = await composerBox(page);

    await expect(childToggle(page)).toHaveAccessibleName('「キー一」にぶら下げる');
    await childToggle(page).click();
    await addMemo(page, 'キー二', '二の内容');
    await expect(childToggle(page)).toHaveAttribute('aria-pressed', 'false');
    // 直前に足したのが子なので、押し直すと同じ親に付く
    await expect(childToggle(page)).toHaveAccessibleName('「キー一」にぶら下げる');
    await childToggle(page).click();
    await addMemo(page, 'キー三', '三の内容');
    await addMemo(page, 'キー四', '四の内容');
    await expect.poll(() => shapeOf(page)).toEqual(['キー一', '>キー二', '>キー三', '?']);
    await expectComposerStill(page, before);
  });
});

/** お題の道具の一覧で、話題を 1 つ選んで操作する。一度場に出した話題のボタンの名前は、後ろに「出した」が付く */
function topicActions(board: Locator): (title: string, action: string) => Promise<void> {
  return async (title, action) => {
    await board.getByRole('button', { name: new RegExp(`^\\d*\\s*${title}`) }).click();
    await board.getByRole('button', { name: action, exact: true }).click();
  };
}

/** 別の人をお題の道具で入れて、話題を足し、1 つ目を場に出す */
async function stageFirstTopic(peer: Page, url: string, name: string, titles: readonly string[]) {
  await joinTopicTool(peer, url, name);
  const board = peer.getByRole('region', { name: 'お題の一覧', exact: true });
  await peer.getByRole('tab', { name: /^お題の一覧/ }).click();
  await board.getByLabel('足す話題').fill(titles.join('\n'));
  await board.getByLabel('足す話題').press('Enter');
  const act = topicActions(board);
  await act(titles[0]!, '場に出す');
  return { board, act };
}

test.describe('足す先の区切りは、いちばん下にある', () => {
  test('Given ルーム全体に 1 件・場の話題に一画面より多く・末尾を見ている / When 相手が足す / Then 足された 1 件が見える', async ({
    page,
    openPeer,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const url = await openMemoTool(page, NAME_A);
    await addMemo(page, '全体', 'ルーム全体の 1 件');
    const topic = await openPeer('memo-bottom-topic');
    await stageFirstTopic(topic.page, url, NAME_B, ['認証の方式']);
    await expect(page.locator('.memo-destination')).toHaveText('足す先: 認証の方式');
    for (let i = 1; i <= 8; i += 1) await addMemo(page, `K${i}`, '確かめる');
    await expect(memoRows(page).filter({ hasText: 'ルーム全体の 1 件' })).not.toBeInViewport();

    const peer = await openPeer('memo-bottom-b');
    await joinMemoTool(peer.page, url, 'e2e-memo-c');
    await addMemo(peer.page, '相手', '相手の足した分');
    await expect(memoRows(page).filter({ hasText: '相手の足した分' })).toBeInViewport();
  });

  test('Given 区切りの見出しの「キーワードの順」 / When 同じ座標で 2 回押す / Then 並びは戻らない', async ({ page, openPeer }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const url = await openMemoTool(page, NAME_A);
    const topic = await openPeer('memo-sort-topic');
    await stageFirstTopic(topic.page, url, NAME_B, ['認証の方式']);
    await expect(page.locator('.memo-destination')).toHaveText('足す先: 認証の方式');
    for (const keyword of ['キーc', 'キーa', 'キーb']) await addMemo(page, keyword, '内容');

    const button = page.getByRole('button', { name: 'キーワードの順（認証の方式）', exact: true });
    const box = (await button.boundingBox())!;
    const at = [box.x + box.width / 2, box.y + box.height / 2] as const;
    const sorted = [/キーa/, /キーb/, /キーc/];
    await page.mouse.click(...at);
    await expect(memoRows(page)).toHaveText(sorted);
    await expect(page.getByRole('button', { name: '直前の並びに戻す（認証の方式）', exact: true })).toBeVisible();
    expect(await button.boundingBox()).toEqual(box);
    await page.mouse.click(...at);
    await expect(page.locator('.memo-status')).toContainText('もうその順です');
    await expect(memoRows(page)).toHaveText(sorted);
  });
});

/** 直している行が、一覧の何番目か */
async function shapeIndex(page: Page): Promise<number> {
  return memoRows(page).evaluateAll((rows) => rows.findIndex((row) => row.hasAttribute('data-editing')));
}
