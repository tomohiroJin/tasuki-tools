/**
 * ページの偽の時計（`page.clock`）を、今の時刻で止める補助。
 *
 * **`e2e/specs` では `page.clock.pauseAt(...)` を直に書かず、`pauseClockNow` を使う**（`tests/clock-pause.test.ts` が止める。
 * この補助の分岐は `tests/clock-helper.test.ts` が偽の `Page` で守る）。
 *
 * 以前の書き方 `page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 100))` は、時刻を読んでから `pauseAt` が
 * ページに届くまでの遅れが 100ms に収まることに賭けていた。全件の中で `dice-result.spec.ts` が
 * 「clock.pauseAt: Error: Cannot fast-forward to the past」で落ちた（2026-12-13）。playwright-core 1.65.2 の時計の実装を読むと:
 *
 * - `pauseAt(T)` はページの中で、まず実時間への同期を止め、次に**その時点の時計の今**から `T` まで進める。`T` がそれより前なら投げる
 * - 時計の今は、次のタイマーの時刻に実時間へ追いつく（rAF を回し続ける 3D の舞台では約 16ms ごと。タイマーが無くても 100ms ごと）
 * - 読んだ時刻は、`pauseAt` が届く前に古くなりうる（Playwright は `pauseAt` を送る前に、ページの初期スクリプトの登録で 1 往復する）。
 *   外から読んだ時刻はどれも古くなりうるので、余裕を広げても時間に依ることは変わらない
 *
 * **余裕を足さずに読んだ時刻で止めると、1 回目は半分以上断られる**（レビューの実測で 30 回中 18 回）。断られるのは例外でなく、
 * 主に通る道。そこで、読み直して止め直す小さな繰り返しにする:
 *
 * 1. 今を読み、**その時刻で** `pauseAt` を呼ぶ（余裕を足さない）
 * 2. 通ったら、ページが読む `Date.now()` が止めた時刻と同じこと（止まっていること）を確かめて終える
 * 3. 「過去」で断られたら、読み直して 1 へ戻る。ほかのエラーはそのまま投げる
 *
 * 1.65.2 では、断った `pauseAt` も同期を止めた後で投げるので時計はもう止まっており（実測: 断られた後に実時間で 300ms 空けて
 * 2 回読んでも差は 0ms）、2 周目は止まった時刻を読んで必ず通る（実測: 2 周目までに必ず止まる）。
 * **この繰り返しは、断っても止まる 1.65.2 の振る舞いに頼っている。** 断ったら止めない振る舞いに変わると、読んでから届くまでに
 * 遅れのある混んだ環境では毎回断られる（再レビューで模して実測: 遅れ 30ms・300ms で 20 回中 20 回、上限まで断られた）。
 * そのときは `MAX_ATTEMPTS` 回で諦め、最後のエラーと「振る舞いが変わった疑い」の文を添えて落とす（黙って通らない）。
 *
 * 止めた後の流れ（押す操作は `pressUnderFrozenClock`、進めるのは `clock.runFor`、戻すのは `clock.resume`）は呼び出し側のまま。
 */
import type { Page } from '@playwright/test';

/** 止める時刻が時計の今より前のときに、Playwright の `pauseAt` が投げる文（playwright-core の時計の実装の文言） */
const PAST_ERROR = 'Cannot fast-forward to the past';

/** 「過去」で断られ続けたときに、読み直して試す回数の上限 */
export const MAX_ATTEMPTS = 5;

function isPastError(error: unknown): boolean {
  return error instanceof Error && error.message.includes(PAST_ERROR);
}

/** ページが読む今の時刻（偽の時計の `Date.now()`）。 */
function pageNow(page: Page): Promise<number> {
  return page.evaluate(() => Date.now());
}

/**
 * `page` の偽の時計を、今の時刻で止める（先に `page.clock.install()` を済ませておく）。
 * 時刻を読んでから止めるまでの遅れに依らずに止まる（手順と理由はこのファイルの冒頭）。
 */
export async function pauseClockNow(page: Page): Promise<void> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    const now = await pageNow(page);
    try {
      await page.clock.pauseAt(now);
    } catch (error) {
      if (!isPastError(error)) throw error;
      lastError = error;
      continue;
    }
    await expectPausedAt(page, now);
    return;
  }
  const last = lastError instanceof Error ? lastError.message : String(lastError);
  throw new Error(
    `時計を止められなかった（${MAX_ATTEMPTS} 回続けて「過去」で断られた）。Playwright の pauseAt の振る舞いが変わった疑いがある。最後のエラー: ${last}`,
    { cause: lastError },
  );
}

/** 時計が `time` で止まっている（ページの `Date.now()` が `time` と同じ）。 */
async function expectPausedAt(page: Page, time: number): Promise<void> {
  const seen = await pageNow(page);
  if (seen !== time) {
    throw new Error(`時計が ${time} で止まっていない（ページの Date.now() は ${seen}）。Playwright の pauseAt の振る舞いが変わった疑いがある`);
  }
}
