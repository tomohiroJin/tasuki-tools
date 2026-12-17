/**
 * 「振る」が押せないまま待ちが尽きる揺れ（負荷で、返事の `dice` フレームか時計の目盛りが遅れて「振る」が戻らない）の記録。
 *
 * 普段は何も出さない。**落ちたときだけ**、試験の失敗の添付（`roll-trace`）に次を時刻つきで出す。
 * - `ws>>` / `ws<<`: 画面が送った・受けたフレーム（先頭 80 字。種別と形が読める程度）
 * - `button`: 「振る」の `disabled` と、手元の案内の欄（`.dice-notice-text`。転がり中の案内・誤りの文）の文言の移り。解釈はしない（読む側に任せる）
 * - `gap`: ページの主スレッドの止まり（100ms 刻みの心拍が 1 秒以上途切れた）
 *
 * 使い方: `startRollTrace(page)` を**開く前**（`goto` の前）に呼ぶ（`createRoomAndOpenDice`・`joinRoomAndOpenDice` が呼ぶ）。
 * 添付は `fixtures/test.ts` の page・peer の後始末が、落ちた試験のときだけ `attachRollTraceOnFailure` で出す。
 */
import type { Page, TestInfo } from '@playwright/test';

/** ページの中の記録の置き場（`window.__rollTrace`）。 */
type PageEvents = [number, string][];

interface Trace {
  readonly frames: [number, string][];
}

const traces = new WeakMap<Page, Trace>();

/** 後始末でページの中の記録を待つ上限 */
const PAGE_EVENTS_TIMEOUT_MS = 2000;

/** ページの中で、ボタンの移りと心拍の途切れを記録する（`addInitScript`）。 */
function installInPageRecorder(): void {
  const events: PageEvents = [];
  (window as unknown as { __rollTrace: PageEvents }).__rollTrace = events;
  let lastBeat = Date.now();
  setInterval(() => {
    const now = Date.now();
    if (now - lastBeat > 1000) events.push([now, `gap ${String(now - lastBeat)}ms`]);
    lastBeat = now;
  }, 100);
  document.addEventListener('DOMContentLoaded', () => {
    let last = '';
    const read = (): void => {
      const button = Array.from(document.querySelectorAll('button')).find((el) => el.textContent?.trim() === '振る');
      // 解釈はしない（読む側に任せる）。ボタンの disabled と、手元の案内の欄（`.dice-notice-text`）の文言をそのまま書く
      const notice = Array.from(document.querySelectorAll('.dice-notice-text'))
        .map((el) => el.textContent?.trim() ?? '')
        .join(' / ');
      const disabled = button === undefined ? '(ボタン無し)' : `disabled=${String(button.disabled)}`;
      const state = `${disabled} notice="${notice}"`;
      if (state !== last) {
        last = state;
        events.push([Date.now(), `button ${state}`]);
      }
    };
    new MutationObserver(read).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['disabled'] });
    read();
  });
}

/** この画面の記録を始める。同じ画面に 2 回呼んでも 1 回だけ。**`goto()` より前に呼ぶこと**（開いた後の接続は取りこぼす）。 */
export async function startRollTrace(page: Page): Promise<void> {
  if (traces.has(page)) return;
  const frames: [number, string][] = [];
  traces.set(page, { frames });
  page.on('websocket', (socket) => {
    socket.on('framesent', (frame) => frames.push([Date.now(), `ws>> ${String(frame.payload).slice(0, 80)}`]));
    socket.on('framereceived', (frame) => frames.push([Date.now(), `ws<< ${String(frame.payload).slice(0, 80)}`]));
  });
  await page.addInitScript(installInPageRecorder);
}

/** 試験が失敗したときだけ、記録を添付する。記録を始めていない画面・成功した試験では何もしない。 */
export async function attachRollTraceOnFailure(page: Page, label: string, testInfo: TestInfo): Promise<void> {
  const trace = traces.get(page);
  if (trace === undefined || testInfo.status === testInfo.expectedStatus) return;
  // 落ちた試験のページは固まっていることがある。後始末を止めないよう、ページの中の記録は 2 秒で諦める（ws の記録は手元にあるので出す）
  const fromPage = page.evaluate(() => (window as unknown as { __rollTrace?: PageEvents }).__rollTrace ?? []).catch(() => [] as PageEvents);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const giveUp = new Promise<PageEvents>((resolve) => {
    timer = setTimeout(() => resolve([[Date.now(), `page-events unavailable (no answer within ${String(PAGE_EVENTS_TIMEOUT_MS)}ms)`]]), PAGE_EVENTS_TIMEOUT_MS);
  });
  const inPage = await Promise.race([fromPage, giveUp]);
  clearTimeout(timer);
  const lines = [...trace.frames, ...inPage].sort((a, b) => a[0] - b[0]);
  if (lines.length === 0) return;
  const origin = lines[0]?.[0] ?? 0;
  const body = lines.map(([at, text]) => `+${String(at - origin).padStart(7)}ms ${text}`).join('\n');
  await testInfo.attach(`roll-trace-${label}`, { body, contentType: 'text/plain' });
}
