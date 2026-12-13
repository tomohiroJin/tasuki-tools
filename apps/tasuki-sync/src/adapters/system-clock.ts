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
 * そこで、最後に壁時計に合わせた点（基準）から単調時計（`performance.now`）で進めた値を下限にして、
 * 壁時計がそれを下回る間は下限を返す。壁時計が下限に追いつくか前へ飛んだら、また壁時計に合わせる。
 * - 戻りの間も止まらずに進む（止めると、残り時間が減らず自動交代の予約が遅れる）
 * - 前への補正は受け入れる（epoch として人が読む時刻・画面の時計合わせ `time.ping` と合わせておくため）
 * - 値は整数の ms（記録の ID が時刻を 36 進にする。単調時計の端数は基準からの差で捨てるので、細かく読んでも遅れない）
 *
 * 戻らないのは**このインスタンスが返す値の列**である。同期サーバーは 1 個を全道具で共有する（`create-sync-server.ts`）。
 */
export class SystemWallClock implements WallClock {
  private readonly sources: SystemClockSources;
  /** 最後に壁時計に合わせた点（壁時計の値と、そのときの単調時計） */
  private baseWall: number;
  private baseMono: number;

  constructor(sources: SystemClockSources = DEFAULT_SOURCES) {
    this.sources = sources;
    this.baseWall = sources.wallNow();
    this.baseMono = sources.monoNow();
  }

  now(): number {
    const wall = this.sources.wallNow();
    const mono = this.sources.monoNow();
    const floor = this.baseWall + Math.floor(mono - this.baseMono);
    if (wall >= floor) {
      this.baseWall = wall;
      this.baseMono = mono;
      return wall;
    }
    return floor;
  }
}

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
