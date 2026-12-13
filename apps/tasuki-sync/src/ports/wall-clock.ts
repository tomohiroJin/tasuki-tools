/**
 * WallClock ポート — 壁時計（epoch ms）。
 *
 * ルームの作成時刻・参加時刻・完成記録の時刻・ルームの回収など、**人が読む時刻**に使う。
 * 時刻合わせで前へ飛びうるので、間隔の計測（レート制限の窓・回転の経過）には使わない。そちらは
 * `MonotonicClock`（`monotonic-clock.ts`）。#367 で `Clock` から改めた（どちらも `now(): number` だけを
 * 持つので、型では区別できない。名前が意味を運ぶ）。
 *
 * **実装は後ろへは戻さない**（`adapters/system-clock.ts` の `SystemWallClock`）。timer は画面と時計を合わせる
 * （`time.ping`）ために epoch の値で稼働時間・残り時間を測っており、戻ると差が負になって完成記録が契約に合わなくなる。
 */

export interface WallClock {
  /** 現在時刻 (epoch ms) を返す */
  now(): number;
}
