/**
 * 時間切れのルール（時間を足す・交代を待つ・#742）の画面の判断。
 * React にも I/O にも依存しない純粋関数だけを置く（`session-view.ts` と同じ作法）。
 *
 * 「残り 60 秒を切ったら足す操作を出す」は画面の決まりで、サーバーは秒で断らない（ADR 0012 決定 9）。
 */
import {
  EXTEND_WINDOW_SECONDS,
  OVERTIME_ALERT_SECONDS,
  allowsExtend,
  allowsRestart,
  extendsLeftThisTurn,
  type ExtensionPolicy,
  type Room,
} from "@tasuki/timer-core";
import { EXTENSION_KIND_LABEL, EXTENSION_TEXT, extensionMinutes, extensionTimes } from "./extension-text.js";

/** サーバーが時間切れのルールを配るか。無いのは旧サーバーで、その場合ルールの欄も足す操作も出さない（ADR 0012 決定 8） */
export function extensionSupported(room: Room): boolean {
  return room.session.extension !== undefined;
}

export interface ExtendOfferInput {
  /** サーバーが `session.extension` を配るか */
  supported: boolean;
  policy: ExtensionPolicy;
  /** 画面の残り（秒）。一時停止中は止めた残り */
  secondsLeft: number;
  /** いまの番で足した回数 */
  usedThisTurn: number;
}

export interface ExtendOffer {
  /** 「+N 分」の操作を出すか */
  visible: boolean;
  /** 「この番の分は使い切りました」を出すか（回数を決めて足すで使い切ったとき。残りには依らない） */
  exhausted: boolean;
  /** この番であと何回足せるか（自由に足すは Infinity） */
  left: number;
  /** 1 回に足す分 */
  minutes: number;
}

/** 足す操作を出すか。残りが 60 秒を切り、許すルールで、この番の回数を使い切っていないときだけ出す */
export function extendOffer({ supported, policy, secondsLeft, usedThisTurn }: ExtendOfferInput): ExtendOffer {
  const left = extendsLeftThisTurn({ policy, usedThisTurn });
  const allowed = supported && allowsExtend(policy);
  return {
    visible: allowed && left > 0 && secondsLeft < EXTEND_WINDOW_SECONDS,
    exhausted: allowed && left <= 0,
    left,
    minutes: policy.minutes,
  };
}

/** 時間リセット（RESTART）を押せるか。旧サーバー（ルールを配らない）では今までどおり押せる */
export function restartAllowed(supported: boolean, policy: ExtensionPolicy): boolean {
  return !supported || allowsRestart(policy);
}

export type OvertimeTier = "none" | "over" | "alert";

/** 過ぎた時間の段。0 はふつう・正は過ぎている・2 分を越えたら目立たせる */
export function overtimeTier(overtimeSeconds: number): OvertimeTier {
  if (overtimeSeconds > OVERTIME_ALERT_SECONDS) return "alert";
  return overtimeSeconds > 0 ? "over" : "none";
}

/** 過ぎた時間を「+m:ss」で整える（秒未満は切り捨て） */
export function formatOvertime(overtimeSeconds: number): string {
  const total = Math.floor(Math.max(0, overtimeSeconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `+${m}:${String(s).padStart(2, "0")}`;
}

export interface OvertimeBandInput {
  supported: boolean;
  policy: ExtensionPolicy;
  /** 画面の残り（秒） */
  secondsLeft: number;
  /** 過ぎた時間（秒）。一時停止中は止めた値 */
  overtime: number;
  /** 時計が走っているか */
  running: boolean;
}

/**
 * 「交代を待つ」で時間が切れているときの帯（過ぎた時間・交代を待っています・交代する）を出すか。
 * 一時停止中でも、過ぎた時間があれば出したままにする（止めた値を見せる）。
 */
export function overtimeBand({ supported, policy, secondsLeft, overtime, running }: OvertimeBandInput): {
  visible: boolean;
  tier: OvertimeTier;
} {
  const visible = supported && policy.kind === "wait" && secondsLeft <= 0 && (running || overtime > 0);
  return { visible, tier: overtimeTier(overtime) };
}

/** セッション中のルールの 1 行（例: 時間切れのルール：回数を決めて足す（1回1分・1人の番で1回まで）） */
export function extensionRuleLine(policy: ExtensionPolicy): string {
  const head = `${EXTENSION_TEXT.settingsLabel}：${EXTENSION_KIND_LABEL[policy.kind]}`;
  switch (policy.kind) {
    case "limited":
      return `${head}（1回${extensionMinutes(policy.minutes)}・1人の番で${extensionTimes(policy.perTurn)}まで）`;
    case "free":
      return `${head}（1回${extensionMinutes(policy.minutes)}）`;
    case "forbid":
    case "wait":
      return head;
  }
}
