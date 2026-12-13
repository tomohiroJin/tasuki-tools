/**
 * ページの偽の時計（`page.clock`）を、今の時刻で止める補助。
 *
 * **`e2e/specs` では `page.clock.pauseAt(...)` を直に書かず、`pauseClockNow` を使う**（`tests/clock-pause.test.ts` が止める）。
 *
 * 以前の書き方 `page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 100))` は、時刻を読んでから `pauseAt` が
 * ページに届くまでの遅れが 100ms に収まることに賭けていた。全件の中で `dice-result.spec.ts` が
 * 「clock.pauseAt: Error: Cannot fast-forward to the past」で落ちた（2026-12-13）。playwright-core 1.65.2 の時計の実装を読むと:
 *
 * - `pauseAt(T)` はページの中で、まず実時間への同期を止め、次に**その時点の時計の今**から `T` まで進める。`T` がそれより前なら投げる
 * - 時計の今は、次のタイマーの時刻に実時間へ追いつく（rAF を回し続ける 3D の舞台では約 16ms ごと。タイマーが無くても 100ms ごと）
 * - 読んだ時刻は、`pauseAt` が届く前に古くなりうる（Playwright は `pauseAt` を送る前に、ページの初期スクリプトの登録で 1 往復する）。
 *   遅れが余裕（100ms）を超えると `T` が過去になる。外から読んだ時刻はどれも古くなりうるので、余裕を広げても時間に依ることは変わらない
 *
 * そこで、時間の競合に依らずに止まる手順にする:
 *
 * 1. 今を読み、**その時刻で**止める（余裕を足さない。届くまでに時計が進んでいなければ、この 1 回で止まる）
 * 2. 届くまでに時計が進んで「過去」で断られたら、断った `pauseAt` は**同期を止めた後で**投げているので、時計はもう止まっている
 *    （1.65.2 で実測: 断られた後に実時間で 300ms 空けて 2 回読んでも差は 0ms）。止まった今を読み直し、その時刻で止め直す
 *    （進める量が 0 なので断られない）
 * 3. ページが読む `Date.now()` が止めた時刻と同じことを確かめる（止まっていなければ、Playwright の振る舞いが変わったとして落とす）
 *
 * 止めた後の流れ（押す操作は `pressUnderFrozenClock`、進めるのは `clock.runFor`、戻すのは `clock.resume`）は呼び出し側のまま。
 */
import type { Page } from '@playwright/test';

/** 止める時刻が時計の今より前のときに、Playwright の `pauseAt` が投げる文（playwright-core の時計の実装の文言） */
const PAST_ERROR = 'Cannot fast-forward to the past';

function isPastError(error: unknown): boolean {
  return error instanceof Error && error.message.includes(PAST_ERROR);
}

/** ページが読む今の時刻（偽の時計の `Date.now()`）。 */
function pageNow(page: Page): Promise<number> {
  return page.evaluate(() => Date.now());
}

/**
 * `page` の偽の時計を、今の時刻で止める（先に `page.clock.install()` を済ませておく）。
 * 時刻を読んでから止めるまでにどれだけ遅れても、過去で断られずに止まる（手順と理由はこのファイルの冒頭）。
 */
export async function pauseClockNow(page: Page): Promise<void> {
  const now = await pageNow(page);
  try {
    await page.clock.pauseAt(now);
    await expectPausedAt(page, now);
    return;
  } catch (error) {
    if (!isPastError(error)) throw error;
  }
  // 断られた `pauseAt` が時計を止めている。止まった今で止め直す
  const frozen = await pageNow(page);
  await page.clock.pauseAt(frozen);
  await expectPausedAt(page, frozen);
}

/** 時計が `time` で止まっている（ページの `Date.now()` が `time` と同じ）。 */
async function expectPausedAt(page: Page, time: number): Promise<void> {
  const seen = await pageNow(page);
  if (seen !== time) {
    throw new Error(`時計が ${time} で止まっていない（ページの Date.now() は ${seen}）。Playwright の pauseAt の振る舞いが変わった疑いがある`);
  }
}
