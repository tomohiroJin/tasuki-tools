/**
 * 待ちの予約の口。**`set` が返したハンドルをそのまま `clear` が受ける**（#596。`H` がそれを型で結ぶ）。
 * 呼び出し側はハンドルの中身を知らない。実物は `setTimeout` のハンドル、偽物は数字など。
 */
export interface TimerPort<H = unknown> {
  readonly set: (fn: () => void, ms: number) => H;
  readonly clear: (handle: H) => void;
}
