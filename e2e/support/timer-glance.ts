/**
 * timer の「横目で見る表示」（ミニ表示・映す画面・#736・#768）を E2E で確かめるための共通の手順。
 *
 * - `startGlanceSession`: 2 人でセッションを始める。**ホストの画面の時計を入室の前に差し替え**（`page.clock.install()`）、
 *   `time.ping` を落とす（`timer-extension.spec.ts` の冒頭の注記と同じ作法）。サーバーの時計は進まないので、
 *   時間切れ・交代待ちの画面は、画面の時計を進めて作る（`advanceClocks`）。
 * - `openDisplayPage`: 「映す画面を開く」で映す画面を開く。ホストと同じく画面の時計を差し替える。
 * - ミニ表示（Document Picture-in-Picture）: 要求した窓を `window.__pip` に控え（`startGlanceSession` が差し込む）、
 *   窓の中身（`outerHTML`）を同じ大きさの別ページへ写して、大きさ・コントラスト・押せる大きさを測る
 *   （ヘッドレスの Chromium は窓を 1280×720 で開くので、窓の大きさを変えて測るには写しが要る）。
 *   窓の中の操作（一時停止・スキップ）は、窓の中の要素を直接押す。
 */
import type { BrowserContext, Page } from '@playwright/test';
import { expect } from '@playwright/test';
import { createRoom, intervalButton, joinAsDriver, lobbyRotationRow } from './timer';

export const HOST = 'glance-a';
export const GUEST = 'glance-b';

/** `time.ping` を送らない（画面の時計だけを進めても、補正が打ち消さないように）。 */
const DROP_PINGS = (): void => {
  const send = WebSocket.prototype.send;
  WebSocket.prototype.send = function (this: WebSocket, data: Parameters<WebSocket['send']>[0]): void {
    if (typeof data === 'string' && data.includes('"time.ping"')) return;
    send.call(this, data);
  };
};

/** ミニ表示の窓の要求を包み、開いた窓を `window.__pip` に控える。 */
const CAPTURE_PIP = (): void => {
  const api = (window as unknown as { documentPictureInPicture?: { requestWindow: (o?: unknown) => Promise<Window> } }).documentPictureInPicture;
  if (!api) return;
  const orig = api.requestWindow.bind(api);
  api.requestWindow = async (o?: unknown) => {
    const w = await orig(o);
    (window as unknown as { __pip?: Window }).__pip = w;
    return w;
  };
};

export type OpenPeer = (label: string) => Promise<{ page: Page }>;

export interface GlanceSession {
  readonly guest: Page;
}

/**
 * 2 人の輪を組み、交代間隔を 3 分にして（`rule` があれば延長のルールも選んで）セッションを始める。
 * 入室より前に、ホストの画面の時計・`time.ping`・窓の控えを仕込む。
 */
export async function startGlanceSession(
  page: Page,
  openPeer: OpenPeer,
  rule?: '禁止' | '上限つき' | '交代を待つ' | '自由',
  names: { readonly host: string; readonly guest: string } = { host: HOST, guest: GUEST },
): Promise<GlanceSession> {
  await page.clock.install();
  await page.addInitScript(DROP_PINGS);
  await page.addInitScript(CAPTURE_PIP);
  // 映す画面（同じ文脈の新しいタブ）も `time.ping` を送らない
  await page.context().addInitScript(DROP_PINGS);
  const code = await createRoom(page, names.host);
  const guest = await openPeer('glance-guest');
  await joinAsDriver(guest.page, code, names.guest);
  await expect(lobbyRotationRow(page, names.guest, 2)).toHaveCount(1);
  await intervalButton(page, '3分').click();
  if (rule !== undefined) {
    await page.getByRole('group', { name: '延長のルール', exact: true }).getByRole('button', { name: rule, exact: true }).click();
  }
  await page.getByRole('button', { name: 'セッションを開始' }).click();
  await expect(page.getByRole('timer')).toBeVisible();
  await expect(guest.page.getByRole('timer')).toBeVisible();
  return { guest: guest.page };
}

/** 「映す画面を開く」で映す画面を開く。画面の時計を差し替える（`advanceClocks` で進められる）。 */
export async function openDisplayPage(page: Page, context: BrowserContext): Promise<Page> {
  const [display] = await Promise.all([context.waitForEvent('page'), page.getByRole('link', { name: /映す画面を開く/ }).click()]);
  await display.clock.install();
  await expect(display.getByRole('timer')).toBeVisible();
  return display;
}

/** 画面の時計を、実時刻から `ms` 進めた時刻にする（タイマーは発火させない）。 */
export async function advanceClocks(pages: readonly Page[], ms: number): Promise<void> {
  for (const p of pages) await p.clock.setSystemTime(new Date(Date.now() + ms));
}

/**
 * 画面の時計を、いまの時刻から `ms` 進めた時刻で**止める**（`Date` が進まない。タイマーは動き続ける）。
 * 「残りわずか」のように短い間しか続かない状態を、測っている間ずっと保つのに使う（止めないと、試験の流れが数秒かかる間に時間切れへ進み、
 * 別の状態を測って緑になる。#768 のレビュー 3）。止めたあとで時刻を進めるときも、これを使う（`advanceClocks` は止めた時計を動かさない）。
 */
export async function freezeClocks(pages: readonly Page[], ms = 0): Promise<void> {
  for (const p of pages) {
    const now = await p.evaluate(() => Date.now());
    await p.clock.setFixedTime(new Date(now + ms));
  }
}

/**
 * 画面の時計を進め、残り時間を `seconds` 秒にする（残りわずか・「急ぎ」の範囲に入れる）。進める量を、**画面に出ている残り時間**から決める
 * （固定の 172 秒だと、負荷で入室から時間がかかったときに、残りが 0 を割って「時間切れ」になり揺れる。#768 のレビュー 2）。
 * 残り時間は先頭の画面（`pages[0]`）の `role=timer` から読む（`mm:ss`）。走っている間（交代待ちの `+m:ss` でない）に呼ぶ。
 */
export async function advanceToRemaining(pages: readonly Page[], seconds: number): Promise<void> {
  const text = (await pages[0]!.getByRole('timer').first().textContent()) ?? '';
  const match = /(\d+):(\d{2})/.exec(text);
  expect(match, `残り時間を読めない: ${text}`).not.toBeNull();
  const remaining = Number(match![1]) * 60 + Number(match![2]);
  expect(remaining, `残り時間（${text}）がすでに ${String(seconds)} 秒以下`).toBeGreaterThan(seconds);
  await advanceClocks(pages, (remaining - seconds) * 1000);
}

/** 「ミニ表示で出す」を押して窓を開く。窓の中に残り時間が出るまで待つ。 */
export async function openMiniWindow(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'ミニ表示で出す' }).click();
  await expect.poll(() => miniHtml(page), { message: 'ミニ表示の窓が開かない' }).not.toBeNull();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __pip?: Window }).__pip?.document.querySelector('[role=timer]') !== null)).toBe(true);
}

/** 窓の中身（`<html>` の外側の HTML）。窓が無ければ null。 */
export async function miniHtml(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    const w = (window as unknown as { __pip?: Window }).__pip;
    return w ? w.document.documentElement.outerHTML : null;
  });
}

/** 窓の中の、名前に `text` を含むボタンを押す（窓は別の `window` なので、中の要素を直接押す）。 */
export async function clickInMini(page: Page, text: string): Promise<void> {
  const clicked = await page.evaluate((t) => {
    const w = (window as unknown as { __pip?: Window }).__pip;
    const button = [...(w?.document.querySelectorAll('button') ?? [])].find((b) => (b.textContent ?? '').trim() === t);
    if (!button || (button as HTMLButtonElement).disabled) return false;
    button.click();
    return true;
  }, text);
  expect(clicked, `ミニ表示の窓に押せる［${text}］が無い`).toBe(true);
}

/** 窓の中身を、`width`×`height` の別ページへ写す（窓の大きさを変えて測るため）。使い終えたら閉じる。 */
export async function withMiniCopy<T>(
  page: Page,
  context: BrowserContext,
  size: { readonly width: number; readonly height: number },
  body: (copy: Page) => Promise<T>,
  html?: string,
): Promise<T> {
  const source = html ?? (await miniHtml(page));
  expect(source, 'ミニ表示の窓が開いていない').not.toBeNull();
  const copy = await context.newPage();
  try {
    await copy.setViewportSize(size);
    await copy.goto(page.url());
    await copy.setContent(source!, { waitUntil: 'load' });
    return await body(copy);
  } finally {
    await copy.close();
  }
}

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** 要素の矩形（見つからなければ失敗）。 */
export async function rectOf(page: Page, selector: string): Promise<Rect> {
  const rect = await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  }, selector);
  expect(rect, `${selector} が見つからない`).not.toBeNull();
  return rect!;
}

/** 同じ矩形か（レイアウトの丸め 0.5px まで許す）。 */
export function expectSameRect(actual: Rect, expected: Rect, label: string): void {
  for (const key of ['x', 'y', 'width', 'height'] as const) {
    expect(Math.abs(actual[key] - expected[key]), `${label}: ${key} が動いた（${actual[key]} ≠ ${expected[key]}）`).toBeLessThanOrEqual(0.5);
  }
}
