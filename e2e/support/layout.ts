/**
 * 器の幅と段組み・読む面を測る補助（#316 PR 1）。
 * `layout.spec.ts`・`layout-poker.spec.ts`・`layout-timer.spec.ts` が使う（#723 で spec から移した）。
 */
import { expect, type Page } from '@playwright/test';
import { chooseCard, createRoom as createPokerRoom, joinRoom as joinPokerRoom, participantRow } from './poker';
import { AFTER_LINK_HREF, AFTER_LINK_NAME, joinTopicTool, setTopic } from './topic';

export const REM = 16;
export const MAIN_MIN = 32 * REM;
/** Markdown の段落どうしの間（トークン `--space-2` の値）。実装の値を測って上限に足さず、トークンの値の定数にする（間を広げると、箱の上限が一緒に広がって緑になるため）。 */
export const PARAGRAPH_GAP = 8;
/** 3 行の写しの箱に入る段落の間の数の上限。見せる行数（clamp 3）から決める固定の数: 3 行が別々の 3 つの段落に分かれても、間は 2 つ。箱の大きさから数えない（箱が伸びると上限も緩んでしまうため）。 */
export const PREVIEW_MAX_GAPS = 2;

/**
 * 3 行の写し（`.ui-reader-preview`）で、見えている字の行の数と、字の行の総数。
 * 高さの上限で見ると、段落の間（`--space-2`）の大きさで上限を動かさないといけず、間を変えるたびに検査を緩めることになる。
 * 行の数なら間の大きさに依らない。字の矩形（`Range.getClientRects()`）の上端を行ごとに束ね、
 * 写しの箱に少しでも掛かっている行（上端が箱の下端より上）を「見えている」と数える。切られた行も矩形は残るので、総数は見えている数より多くなる。
 */
export async function previewLines(page: Page, selector: string): Promise<{ visible: number; total: number; height: number; lineHeight: number }> {
  return page.locator(selector).first().evaluate((el) => {
    const box = el.getBoundingClientRect();
    const rects: Array<{ top: number; bottom: number }> = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n !== null; n = walker.nextNode()) {
      if ((n.textContent ?? '').trim() === '') continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const r of Array.from(range.getClientRects())) if (r.width > 0 && r.height > 0) rects.push({ top: r.top, bottom: r.bottom });
    }
    rects.sort((a, b) => a.top - b.top);
    const rows: Array<{ top: number; bottom: number }> = [];
    for (const r of rects) {
      const last = rows[rows.length - 1];
      // 同じ行の矩形は上端がほぼ同じ（行の高さの半分より近い）。別の行は 1 行の高さ以上離れる
      if (last !== undefined && r.top - last.top < (last.bottom - last.top) / 2) last.bottom = Math.max(last.bottom, r.bottom);
      else rows.push({ ...r });
    }
    // 見えている行: 上端が箱の中にある行（半分だけ覗いている行も数える。下端まで収まる行だけを数えると、4 行目が半分見えていても見逃す）
    // 箱の高さ・行の高さ（高さの上限は、行数の数え上げと別に見る）
    return {
      visible: rows.filter((r) => r.top < box.bottom - 0.5 && r.bottom > box.top + 0.5).length,
      total: rows.length,
      height: box.height,
      lineHeight: parseFloat(getComputedStyle(el).lineHeight),
    };
  });
}

export interface Box { x: number; y: number; width: number; height: number }

export async function boxOf(page: Page, selector: string): Promise<Box> {
  const box = await page.locator(selector).first().boundingBox();
  if (box === null) throw new Error(`${selector} が描かれていない（判定が空振りする）`);
  return box;
}

/** 器の外寸と、余白を除いた内側の幅・右端。 */
export async function pageBox(
  page: Page,
  // timer は器を `<main>` ではなく `Stage` の `div` に当てる。
  selector = 'main.ui-page',
): Promise<{ outer: number; inner: number; innerRight: number }> {
  return page.locator(selector).first().evaluate((el) => {
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return {
      outer: r.width,
      inner: el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight),
      innerRight: r.right - parseFloat(s.paddingRight),
    };
  });
}

export async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

/**
 * timer のセッションで幅を変えた直後用。「最終的に溢れない」を待つ。溢れたままなら expect の既定の時間のあと落ちる。
 * 円形計器の大きさは React の状態（useViewportWidth の resize）で決まる。390→320 は 64rem をまたがず resize だけなので、
 * 古い幅の大きさが 1 フレーム描かれて一瞬溢れうる（推論。実機未確認）。JS で大きさの決まらない画面は即時に読む上の関数を使う。
 */
export async function expectNoHorizontalOverflowSettled(page: Page): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), { message: '横に溢れている' })
    .toBe(true);
}

/**
 * 下端の帯の上端 − タイマーの下端（0 以上なら帯の裏に隠れない）。2 つの箱を同じ瞬間に読む。
 * 描かれていない（display: none で矩形が全部 0）ときは、0 以上に見えて通ってしまうので投げる。
 */
export async function dockClearance(page: Page): Promise<number> {
  return page.evaluate(() => {
    const timer = document.querySelector('[role="timer"]');
    const dock = document.querySelector('.ui-actions--dock');
    if (timer === null || dock === null) throw new Error('タイマーか下端の帯が無い（判定が空振りする）');
    const t = timer.getBoundingClientRect();
    const d = dock.getBoundingClientRect();
    if (t.width === 0 || t.height === 0 || d.width === 0 || d.height === 0) {
      throw new Error('タイマーか下端の帯が描かれていない（判定が空振りする）');
    }
    return d.top - t.bottom;
  });
}

/**
 * まとめの統計の札 3 枚の位置と、値の字が札の内側に収まっているか（#352・設計 L4・L5）。
 * 収まりは値の文字の Range の矩形と、札の矩形から枠と余白を引いた内側で比べる（`scrollWidth` やクラスの値を読まない）。
 */
export async function summaryStatCards(page: Page): Promise<Array<{ top: number; left: number; fits: boolean; text: string }>> {
  return page.locator('.summary-stats > .summary-stat').evaluateAll((cards) =>
    cards.map((card) => {
      const r = card.getBoundingClientRect();
      const s = getComputedStyle(card);
      const px = (v: string): number => parseFloat(v);
      const innerLeft = r.left + px(s.borderLeftWidth) + px(s.paddingLeft);
      const innerRight = r.right - px(s.borderRightWidth) - px(s.paddingRight);
      const value = card.querySelector('.summary-stat-value');
      if (value === null) return { top: r.top, left: r.left, fits: false, text: '値が描かれていない' };
      const range = document.createRange();
      range.selectNodeContents(value);
      const t = range.getBoundingClientRect();
      return {
        top: r.top,
        left: r.left,
        fits: t.width > 0 && t.left >= innerLeft - 0.5 && t.right <= innerRight + 0.5,
        text: value.textContent ?? '',
      };
    }),
  );
}

/** 札 3 枚が縦に積まれている（上端が狭義に増え、左端が揃う）か、横に並んでいる（上端が揃う）かを見る。 */
export async function expectStatCards(page: Page, arrangement: 'stacked' | 'row', label: string): Promise<void> {
  const cards = await summaryStatCards(page);
  expect(cards, `${label}: 統計の札は 3 枚`).toHaveLength(3);
  // 収まりを先に見る（並びを壊した破壊検証で、はみ出しが実在するかを並びの赤と分けて読むため）
  for (const c of cards) expect(c.fits, `${label}: 「${c.text}」が札の内側からはみ出す`).toBe(true);
  const [a, b, c] = cards as [(typeof cards)[0], (typeof cards)[0], (typeof cards)[0]];
  if (arrangement === 'stacked') {
    expect(a.top < b.top && b.top < c.top, `${label}: 札が縦に積まれていない`).toBe(true);
    expect(Math.abs(a.left - b.left) <= 1 && Math.abs(b.left - c.left) <= 1, `${label}: 積んだ札の左端が揃わない`).toBe(true);
  } else {
    expect(Math.abs(a.top - b.top) <= 1 && Math.abs(b.top - c.top) <= 1, `${label}: 札が横に並んでいない`).toBe(true);
  }
}

/** 40 行ほどの長い説明（Markdown の段落）。読む面の本文が札の中でスクロールすることを見る。 */
export const LONG_BODY = Array.from({ length: 40 }, (_, i) => `${i + 1} 行目の説明です。`).join('\n\n');
/** LONG_BODY の 4 段落目にリンクを足したもの（3 行で切った先に来る。Tab が止まるかを見る・#316 PR 4）。 */
export const LINKED_LONG_BODY = LONG_BODY.replace('4 行目の説明です。', `4 行目の説明です。[${AFTER_LINK_NAME}](${AFTER_LINK_HREF})`);

export type OpenPeer = (label: string) => Promise<{ page: Page }>;

/**
 * お題が届いたときの段組みの移り変わり（列が 0 から広がる 0.32 秒・#348 D7）が終わるのを待つ。
 * 待たずに区画の幅や位置を測ると、広がる途中の値を読む（実測: 札の比が 0.43 でなく 0.40、
 * 滑りの物差しの「開いた位置」が閉じた位置とほぼ同じ）。
 */
export async function settleWorkspace(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const workspace = document.querySelector('.room .ui-workspace--reader');
    if (workspace === null) throw new Error('段組みが無い');
    // 状態を替えた直後は移り変わりがまだ始まっていない（getAnimations が空）ので、2 フレーム進めてから待つ
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    await Promise.all(workspace.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => undefined)));
  });
}

/** poker のルームにお題を掲げ、脇（読む面）まで描かれた状態にする。返すのは参加用 URL。 */
export async function openPokerWithTopic(page: Page, openPeer: OpenPeer, body = '3 のときは Fizz を出す'): Promise<string> {
  return (await openPokerWithTopicTool(page, openPeer, body)).url;
}

/**
 * `openPokerWithTopic` と同じ状態にし、お題ツールの頁も返す（お題を下ろす・掲げ直すテストが使う・#348）。
 * お題が届いたときの段組みの移り変わりが終わるまで待ってから返す。
 */
export async function openPokerWithTopicTool(
  page: Page,
  openPeer: OpenPeer,
  body = '3 のときは Fizz を出す',
): Promise<{ url: string; topicPage: Page }> {
  const url = await createPokerRoom(page, 'layout-a');
  const topic = await openPeer('layout-topic');
  await joinTopicTool(topic.page, url, 'layout-t');
  await setTopic(topic.page, 'FizzBuzz', body);
  await expect(page.getByRole('region', { name: 'お題', exact: true })).toBeVisible();
  await settleWorkspace(page);
  return { url, topicPage: topic.page };
}

/** 手札の行ごとの札の枚数（上から）。5 × 2 は [5, 5]、割れた並びは [9, 1]。段の数だけでは両者を区別できない。 */
export async function cardHandRowSizes(page: Page): Promise<number[]> {
  const tops = await page.locator('.card-hand .card').evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
  expect(tops.length).toBe(10);
  const counts = new Map<number, number>();
  for (const top of tops) counts.set(top, (counts.get(top) ?? 0) + 1);
  return [...counts.entries()].sort(([a], [b]) => a - b).map(([, n]) => n);
}

/** 区切りの無い ASCII の長い名前（表示名の上限 40 字の内）。折り返す場所が無く、flex の子が縮まないと行からはみ出す。 */
export const LONG_NAME = 'A'.repeat(30);

/**
 * 長い名前のゲストを入れて投票させ、場（参加者）の席に「投票済み」のバッジまで並んだ状態にする。
 * ホストは投票しない（全員が投票すると自動で公開され、バッジが消える）。
 */
export async function addLongNameVoter(page: Page, url: string, openPeer: OpenPeer): Promise<void> {
  const guest = await openPeer('layout-long-name');
  await joinPokerRoom(guest.page, url, LONG_NAME);
  await chooseCard(guest.page, '5');
  await expect(participantRow(page, LONG_NAME).getByText('投票済み')).toBeVisible();
}

/**
 * 席ごとに、名前の箱が席（li）の左右に収まり、文字も名前の箱からはみ出さない。
 * 席は 6.5rem 固定で左から並ぶので、場（.participants）の右端と比べても、名前が席から溢れる誤りは見えない
 * （箱が広がっても場の右端に届かず、`overflow-wrap` を消した場合は箱でなく文字だけがはみ出す）。
 */
export async function expectNamesFitSeats(page: Page): Promise<void> {
  const seats = await page.locator('.participants li').evaluateAll((lis) =>
    lis.flatMap((li) => {
      const name = li.querySelector('.name');
      if (name === null) return [];
      const l = li.getBoundingClientRect();
      const n = name.getBoundingClientRect();
      return [{ text: (name.textContent ?? '').slice(0, 20), inBox: n.left >= l.left - 0.5 && n.right <= l.right + 0.5, textFits: name.scrollWidth <= name.clientWidth }];
    }),
  );
  expect(seats.length).toBeGreaterThan(0);
  for (const seat of seats) {
    expect(seat.inBox, `${seat.text} の箱が席に収まる`).toBe(true);
    expect(seat.textFits, `${seat.text} の文字が名前の箱に収まる`).toBe(true);
  }
}

/** 読む面の本文が札の中でスクロールしている（本文の中身が枠より高い）。 */
export async function expectBodyScrolls(page: Page): Promise<void> {
  expect(await page.locator('.ui-reader-body:visible').first().evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
}

/**
 * 読む面の高さが画面に収まる: 100dvh - 14rem（見出しと招待の行 約 9.5rem + 器の下の余白 4rem）以下。
 * 長い説明で読む面そのものが伸びていないことを守る。操作の面が長い画面でも成り立つ。
 */
export async function expectReaderFitsScreen(page: Page): Promise<void> {
  const height = await page.locator('.ui-reader').first().evaluate((el) => el.getBoundingClientRect().height);
  expect(height).toBeLessThanOrEqual((page.viewportSize()?.height ?? 0) - 14 * REM + 0.5);
}

/**
 * 長い説明でページを伸ばさない。1 つ目（expectReaderFitsScreen）は読む面が伸びないこと、
 * 2 つ目は「操作の面が読む面より短い」画面で、ページ全体が画面 1 枚に収まること（スクロールバーが出ない）。
 * 操作の面が読む面より伸びる画面（お題ツール、参加者が多い poker）では 2 つ目を使わない（ページは操作の面の背丈で決まる）。
 * （読む面の高さの式が器の下の余白を引いていなかった間は、どの高さでもページが約 3.5rem はみ出していた。2026-10-11 に利用者が指摘）
 */
export async function expectPageFitsScreen(page: Page): Promise<void> {
  await expectReaderFitsScreen(page);
  const { pageHeight, viewport } = await page.evaluate(() => ({ pageHeight: document.documentElement.scrollHeight, viewport: innerHeight }));
  expect(pageHeight, 'ページが画面より高く、スクロールバーが出る').toBeLessThanOrEqual(viewport);
}

/**
 * ページを本当の最下端までスクロールしても、読む面は画面の中に留まる（脇が sticky）。
 * 読む面の高さが器の下の余白（4rem）を引いていないと、最下端で段組みの下端が持ち上がり、上端が画面の外へ押し出される。
 */
export async function expectReaderStaysOnScreen(page: Page): Promise<void> {
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const box = await boxOf(page, '.ui-reader');
  const viewportHeight = page.viewportSize()?.height ?? 0;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(viewportHeight + 0.5);
}

/**
 * 脇の区画（sticky で画面に留まるもの全体）の背丈が読む面の札と同じで、最下端までスクロールしても画面に収まる。
 * 札の最大の高さ（reader.css）は区画に札しか載らない前提で画面の高さから引いてある。脇に札以外の物（知らせなど）が
 * 載ると区画はその背丈ぶん画面の予算を超える（最終レビュー I3。1 行の知らせなら 32px の余りに収まって見えてしまうので、
 * 「収まる」だけでなく背丈の一致で見る）。
 */
export async function expectSideIsReaderOnly(page: Page): Promise<void> {
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const side = await boxOf(page, '.ui-workspace-side');
  const reader = await boxOf(page, '.ui-reader');
  const viewportHeight = page.viewportSize()?.height ?? 0;
  expect(side.height, '脇の区画に読む面の札以外の物が載っている').toBeCloseTo(reader.height, 0);
  expect(side.y).toBeGreaterThanOrEqual(0);
  expect(side.y + side.height).toBeLessThanOrEqual(viewportHeight + 0.5);
}

/**
 * お題ツールの WS を実サーバーへ中継し、サーバーから届く `topic` フレームを「定型に落ちた」（`degraded: true`）に書き換える。
 * 実サーバーで定型に落とすには AI の失敗が要るので、届く状態の 1 項目だけを変える（製品コードにテスト用の経路は作らない・
 * `notices-a11y.spec.ts` と同じ方針）。中継はツールを開く前に掛けること（掛ける前に張られた接続は掴めない）。
 */
export async function relayTopicSyncAsDegraded(page: Page): Promise<void> {
  await page.routeWebSocket(/\/ws\?.*\btool=topic\b/, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((message) => server.send(message));
    server.onMessage((message) => {
      const frame = JSON.parse(String(message)) as { type?: string; state?: { degraded?: boolean } };
      if (frame.type === 'topic' && frame.state !== undefined) frame.state.degraded = true;
      ws.send(JSON.stringify(frame));
    });
  });
}
