/**
 * ロビーの「セッションを開始」で何を送るかを決める純粋関数（#95 S5c・C-1）。
 *
 * **終わったセッションの集約は、次のセッションのために畳まれていない。**
 * `SessionCompleted`・`SessionAborted` は時計を止めて休憩を畳む（#402・`evolveSessionEnded`）が、
 * それ以外は畳み込まない（`packages/timer-core/src/evolve.ts`）。完了したルームには前のセッションの
 * 残り時間・稼働の累計・ドライバーの順・担当回数がそのまま残る。そこから「新しいセッション」で
 * ロビーへ戻ると、**前のセッションを引きずったロビー**に居ることになるので、`reset` が要る。
 *
 * この状態で何を送るかは、引きずっているかどうかで分かれる。
 *
 * - `"start"`: `SessionStarted` —— いまを起点に走らせるだけ。**初回の開始でしか使えない。**
 *   `evolveSessionStarted` は残り時間も `currentIndex` も `driverCounts` も `isPaused` も
 *   触らないので、引きずったまま送ると前の続きから始まってしまう
 * - `"reset"`: `SessionReset` —— 輪の先頭・満タン・走行へ**作り直す**。2 回目以降はこちら
 *
 * ## 時計が走っているかだけでは足りない（レビュー ①）
 *
 * 完了時に時計が走っているとは限らない。`session.complete` は一時停止中でも休憩中でも
 * 通る（`decide.ts` に抑止は無い）。完了・中断は時計を止めて**一時停止も解く**（`evolveSessionEnded`・#742。
 * 残すと、止まった時計が「一時停止」に見えて、終わったあとの `session.extend` が通る）ので、
 * 「一時停止 → 完成」でも完了後は `running: false` かつ `isPaused: false` になる。
 * 前のセッションの形跡は、**止めた時計の残り・稼働の累計（`accumulatedElapsedMs > 0`）・
 * `currentIndex`・`totalSwitches`・`driverCounts`** に残る。ここを `clock.running` だけで判定すると
 * `"start"` に落ち、
 *
 * 1. 前セッションの残り時間から始まり
 * 2. ドライバーの順と担当回数を引きずる
 *
 * （`SessionStarted` は残り・順・回数を畳まない）。`session.isPaused` を見る項は、いまの完了では
 * 立たないが、下の「迷ったら `"reset"` へ倒す」ため広い側に残してある（一時停止のまま `"start"` を送ると
 * `running: true` かつ `isPaused: true` という、`evolveBreakEnded` が明示的に避けている
 * 「表示は停止中なのに裏で進む」状態になる）。
 *
 * ## 迷ったら `"reset"` へ倒す
 *
 * **取り違えの代償が対称ではない。** `"reset"` で足りる場面に `"start"` を送ると
 * 上の 3 つが起きるが、`"start"` で足りる場面に `"reset"` を送っても
 * （`initialAggregate` が作る形は初期状態と同じなので）**振る舞いは変わらず、
 * 実行者の通知が 1 つ増えるだけ**である。だから判定は「引きずっている形跡が
 * 1 つでもあるか」という広い側で書く。
 */
import type { Room } from "@tasuki/timer-core";

export type StartAction = "start" | "reset";

/** 前のセッションを引きずっているか（引きずる形跡が 1 つでもあれば true）。 */
export function carriesPreviousSession(session: Room["session"], clock: Room["clock"]): boolean {
  return (
    clock.running ||
    session.isPaused ||
    clock.accumulatedElapsedMs > 0 ||
    clock.secondsLeftAtAnchor < clock.intervalSeconds ||
    session.currentIndex > 0 ||
    session.totalSwitches > 0 ||
    session.driverCounts.some((count) => count > 0)
  );
}

/** 開始時に送るべき操作を、いまの集約が前のセッションを引きずっているかから決める。 */
export function startActionFor(session: Room["session"], clock: Room["clock"]): StartAction {
  return carriesPreviousSession(session, clock) ? "reset" : "start";
}
