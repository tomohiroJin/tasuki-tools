/**
 * SystemWallClock — システム時刻を基に、後ろへは戻らない WallClock 実装
 */

import type { WallClock } from "../ports/wall-clock.js";

/** {@link SystemWallClock} が読む時刻源。テストが差し替える */
export interface SystemClockSources {
  /** 壁時計（epoch ms・整数）。既定は `Date.now` */
  wallNow(): number;
  /** 単調時計（ms・小数あり）。既定は `performance.now` */
  monoNow(): number;
}

const DEFAULT_SOURCES: SystemClockSources = {
  wallNow: () => Date.now(),
  monoNow: () => performance.now(),
};

/**
 * 壁時計（epoch ms）。**後ろ向きには飛ばない。**
 *
 * システムの壁時計（`Date.now`）は、時刻合わせのステップで戻ることがある（開発機の WSL2 では 30 秒ごとに
 * 約 2.1 秒戻り、約 0.2 秒後に約 5.4 秒前へ飛ぶのを実測した）。timer は稼働時間・残り時間を、この時計の 2 回の
 * 読みの差で測る（`runningSince`・`anchorServerTime` と `event.now` の差）。戻った時計の差は負になり、完成記録の
 * `elapsedSeconds` が負になって、画面が snapshot ごと捨てていた（`RoomSchema` の `minValue(0)`）。
 *
 * そこで、壁時計が返した値より遅れている間は、返す値を単調時計（`performance.now`）の
 * {@link BEHIND_SLEW_RATE} 倍の速さで進める（slew。`adjtime` と同じ考え方）。壁時計が追いつくか前へ飛んだら、
 * また壁時計に合わせる。
 * - 値は減らない
 * - 戻りの間も止まらずに進む（止めると、残り時間が減らず自動交代の予約が遅れる）
 * - 戻りが一度きりで、前へ飛び直さなくても追いつく（NTP・chrony のステップ・`date -s`・VM のスナップショットの復元）。
 *   単調時計と同じ速さで進めると、戻った幅だけ先の時刻を再起動まで返し続ける（code-review の指摘）
 * - 前への補正はそのまま受け入れる（epoch として人が読む時刻・画面の時計合わせ `time.ping` と合わせておくため）
 * - 値は整数の ms（記録の ID が時刻を 36 進にする）。内側は端数つきで持ち、返すときに切り捨てるので、細かく読んでも遅れない
 *
 * 戻らないのは**このインスタンスが返す値の列**である。同期サーバーは 1 個を全道具で共有する（`create-sync-server.ts`）。
 */
export class SystemWallClock implements WallClock {
  private readonly sources: SystemClockSources;
  /** 最後に返した値（端数つき）と、そのときの単調時計 */
  private value: number;
  private lastMono: number;

  constructor(sources: SystemClockSources = DEFAULT_SOURCES) {
    this.sources = sources;
    this.value = sources.wallNow();
    this.lastMono = sources.monoNow();
  }

  now(): number {
    const wall = this.sources.wallNow();
    const mono = this.sources.monoNow();
    const slewed = this.value + BEHIND_SLEW_RATE * (mono - this.lastMono);
    this.value = Math.max(wall, slewed);
    this.lastMono = mono;
    return Math.floor(this.value);
  }
}

/**
 * 壁時計が返した値より遅れている間に、返す値を進める速さ（単調時計に対する倍率）。
 *
 * 0.5 にする理由: 遅れ D は実時間 1 につき 1 − 0.5 = 0.5 ずつ縮むので、およそ 2D で壁時計へ追いつく。
 * 1 にすると追いつかない（戻った幅のずれが残り続ける）。0 にすると止まり、timer の残り時間と予約が進まない。
 * 0.5 なら、戻っている間も時間はゆっくり進み（WSL2 の 2.1 秒の戻りなら約 4.2 秒で戻る）、遅れも有限の時間で消える。
 */
export const BEHIND_SLEW_RATE = 0.5;

/** テスト用フェイクWallClock */
export class FakeClock implements WallClock {
  private _now: number;

  constructor(initial = 1000000) {
    this._now = initial;
  }

  now(): number {
    return this._now;
  }

  advance(ms: number): void {
    this._now += ms;
  }

  set(ms: number): void {
    this._now = ms;
  }
}
