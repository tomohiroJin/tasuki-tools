/**
 * エージェント待ち（#938）の表示の純粋関数と文言。
 *
 * **文言はここにだけ置く。** 字は書体の常用の層（base 層）に収める（`test/ui/agent-wait-views.test.tsx` が測る）。
 */
import type { Room } from "@tasuki/timer-core";
import { breakElapsedMs } from "./break-view.js";

/** 待ちが長いと知らせるまでの時間(ms)。サーバーに予定は足さず、画面が開始時刻から導く */
export const AGENT_WAIT_LONG_MS = 5 * 60 * 1000;

/** 待ちに入る・終わるで操作が入れ替わった直後、その位置の押下を受けない時間(ms)。続けて押した指が、別の操作を動かさないようにする */
export const AGENT_WAIT_PRESS_GUARD_MS = 700;

export const AGENT_WAIT_TEXT = {
  label: "エージェント待ち",
  startButton: "エージェント待ち",
  endButton: "待ちを終える",
  startUnavailable: "時計が止まっている間は始められません",
  elapsed: "待ちの経過",
  frozen: "待ちを終えるまで、時計とドライバーは止まっています",
  tasksHeading: "待つ間にやること",
  tasks: ["次の指示を決める", "周りのコードを読む", "テストの名前を決める", "確かめ方を話し合う"],
  longNotice: `待ちが ${AGENT_WAIT_LONG_MS / 60_000} 分を超えました`,
  announceStarted: "エージェント待ちに入りました",
  announceEnded: (name: string) => `待ちを終えました。ドライバーは${name}さんです`,
} as const;

/** 待ちに入った時刻。待っていない・項目が無い（古いサーバー）なら null */
export function agentWaitSince(room: Room): number | null {
  return room.session.agentWait?.since ?? null;
}

/** 待ちの経過ミリ秒（端末の時計はサーバーへ寄せる）。待っていなければ null */
export function agentWaitElapsedMs(room: Room, now: number, clockOffset: number): number | null {
  const since = agentWaitSince(room);
  return since === null ? null : breakElapsedMs(since, now, clockOffset);
}
