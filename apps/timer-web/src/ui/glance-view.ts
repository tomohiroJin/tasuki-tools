/**
 * 横目で見る表示（ミニ表示・映す画面・#736）の判断。React にも I/O にも依存しない純粋関数。
 *
 * 出すのは残り時間・いまのドライバー・次の人・状態だけ。どれもセッション画面（`Session.tsx`）と
 * **同じ規則**で導く（残りは `displayRemainingSeconds`、名前は `rotationMembers` と `driverNames`、
 * 急ぎは `isUrgent`、交代待ちは `overtimeBand`）。写しの規則を持つと、メインの画面とずれる。
 *
 * 状態と急ぎは、色だけに頼らないよう**文字の札**を必ず持つ（#736 の完了条件）。
 */
import { secondsLeft } from "@tasuki/timer-core/aggregate";
import { extensionPolicyOf, overtimeSeconds, type Room } from "@tasuki/timer-core";
import { isOnBreakRoom } from "./break-view.js";
import { agentWaitElapsedMs } from "./agent-wait-view.js";
import { formatElapsed, formatRemaining } from "./format-time.js";
import { overtimeBand, formatOvertime } from "./extension-view.js";
import { rotationMembers } from "./rotation-names.js";
import { displayRemainingSeconds, driverNames, isUrgent, progressPercent } from "./session-view.js";

/** 状態と急ぎの札（画面に出す文字）。 */
export const GLANCE_TEXT = {
  running: "進行中",
  paused: "一時停止中",
  onBreak: "休憩中",
  agentWait: "エージェント待ち",
  waitingSwitch: "交代待ち",
  stopped: "停止中",
  urgent: "残りわずか",
  /** 残りが 0 になった（走っていて、交代待ちでもない）。「残りわずか」に替えて出す（#768） */
  timeUp: "時間切れ",
} as const;

export type GlanceState = "running" | "paused" | "break" | "agent-wait" | "waiting-switch" | "stopped";

export interface Glance {
  /** 表示用の残り（秒。セッション画面と同じ上限で抑えた値） */
  readonly remainingSeconds: number;
  /** 残りの mm:ss */
  readonly remainingText: string;
  /** いまのドライバーの呼び名（同名が並ぶときは識別子つき） */
  readonly driver: string;
  /** 次の人の呼び名。交代できる人がいなければ「—」 */
  readonly next: string;
  readonly state: GlanceState;
  /** 状態の札（文字）。**1 つだけ**出す。時間切れのときは「時間切れ」（「進行中」は出さない）。 */
  readonly stateLabel: string;
  /** 持ち時間のうち残っている割合（0〜1。時間切れ・超過は 0）。軌道の長さに使う（#768） */
  readonly remainingRatio: number;
  /** 走っていて残りが閾値以下か */
  readonly urgent: boolean;
  /** 走っていて残りが 0 か（交代を待つ間は交代待ちで、時間切れではない）。状態の札が「時間切れ」に替わる（#768） */
  readonly timeUp: boolean;
  /** 補助の印「残りわずか」（文字）。急ぎで、まだ時間切れでないときだけ。時間切れは状態の札が持つので null */
  readonly urgentLabel: string | null;
  /** 交代待ちのときの過ぎた時間（「+m:ss」）。交代待ちでなければ null */
  readonly overtimeText: string | null;
  /** エージェント待ちの経過（mm:ss・#938）。待っていなければ null */
  readonly agentWaitText: string | null;
}

/**
 * いまの部屋を、横目で見る 1 枚に畳む。
 *
 * 状態の優先は 休憩 → エージェント待ち → 一時停止 → 交代待ち → 進行中 → 停止中。休憩中は時計が止まり一時停止も立ちうるが、
 * 覆いが出ている間の意味は休憩である（`Session.tsx` と同じ）。
 */
export function glanceOf(room: Room, now: number, clockOffset: number): Glance {
  const extraSeconds = room.session.extension?.secondsThisTurn ?? 0;
  const remaining = displayRemainingSeconds(room.clock.intervalSeconds, secondsLeft(room.clock, now, clockOffset), extraSeconds);
  const rotation = rotationMembers(room.session.seats, room.participants);
  const names = driverNames({
    names: rotation.map((m) => m.label),
    skipReasons: rotation.map((m) => m.skipReason),
    currentIndex: room.session.currentIndex,
    nextIndex: room.session.nextIndex,
    previousDriverIndex: room.session.previousDriverIndex ?? null,
    navigatorEnabled: false,
  });
  const running = room.clock.running;
  const overtime = overtimeSeconds(room.clock, now, clockOffset);
  const band = overtimeBand({
    supported: room.session.extension !== undefined,
    policy: extensionPolicyOf(room.config),
    secondsLeft: remaining,
    overtime,
    running,
  });
  const waitElapsed = agentWaitElapsedMs(room, now, clockOffset);
  const state = stateOf(isOnBreakRoom(room), waitElapsed !== null, room.session.isPaused, band.visible, running);
  const urgent = state === "running" && isUrgent(running, remaining);
  const timeUp = state === "running" && remaining <= 0;
  const ratio = 1 - progressPercent(room.clock.intervalSeconds, remaining, extraSeconds) / 100;
  return {
    remainingSeconds: remaining,
    remainingText: formatRemaining(remaining),
    driver: names.current,
    next: names.next,
    state,
    // 時間切れのときは、状態の札を「時間切れ」にする（「進行中」と並べると矛盾して見える・#768 のレビュー）
    stateLabel: timeUp ? GLANCE_TEXT.timeUp : LABEL_OF[state],
    remainingRatio: Math.min(1, Math.max(0, ratio)),
    urgent,
    timeUp,
    urgentLabel: urgent && !timeUp ? GLANCE_TEXT.urgent : null,
    overtimeText: state === "waiting-switch" ? formatOvertime(overtime) : null,
    agentWaitText: waitElapsed === null ? null : formatElapsed(waitElapsed),
  };
}

const LABEL_OF: Record<GlanceState, string> = {
  running: GLANCE_TEXT.running,
  paused: GLANCE_TEXT.paused,
  break: GLANCE_TEXT.onBreak,
  "agent-wait": GLANCE_TEXT.agentWait,
  "waiting-switch": GLANCE_TEXT.waitingSwitch,
  stopped: GLANCE_TEXT.stopped,
};

function stateOf(onBreak: boolean, agentWaiting: boolean, paused: boolean, waitingSwitch: boolean, running: boolean): GlanceState {
  if (onBreak) return "break";
  if (agentWaiting) return "agent-wait";
  if (paused) return "paused";
  if (waitingSwitch) return "waiting-switch";
  return running ? "running" : "stopped";
}
