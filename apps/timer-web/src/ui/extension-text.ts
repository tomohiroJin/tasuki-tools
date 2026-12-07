/**
 * 時間切れのルール（時間を足す・交代を待つ・#742）の画面の文言。
 *
 * 1 か所に寄せるのは、書体の常用の層（base 層）に収まるかを試験で測るため
 * （`test/ui/extension-copy-fits-font-base.test.ts`）。base 層に無い字を出すと、
 * その字のためだけに ext 層を読みに行く（`packages/ui/README.md`）。
 * 「延」「禁」「限」「超」「守」「誰」は base 層に無いので、言い換えて書く（設計 2026-12-07 §7）。
 */
import type { ExtensionKind } from "@tasuki/timer-core";

/** 型の名前（ロビーの選択肢・ルールの 1 行） */
export const EXTENSION_KIND_LABEL: Record<ExtensionKind, string> = {
  forbid: "足さない",
  limited: "回数を決めて足す",
  wait: "交代を待つ",
  free: "自由に足す",
};

/** 型の添え書き（ロビーの欄の下に出す） */
export const EXTENSION_KIND_HINT: Record<ExtensionKind, string> = {
  forbid: "時間切れで必ず交代します。時間リセットも使えません。",
  limited: "決めた回数まで、時間を足せます。時間リセットは使えません。",
  wait: "時間切れでも自動で交代せず、交代を押すまで待ちます。",
  free: "残り1分を切ると、何回でも時間を足せます。",
};

export const EXTENSION_TEXT = {
  /** ロビーの欄の見出し */
  settingsLabel: "時間切れのルール",
  /** 1 回に足す時間の見出し */
  minutesLabel: "1回に足す時間",
  /** 1 人の番で足せる回数の見出し */
  perTurnLabel: "1人の番で足せる回数",
  /** 使い切り */
  exhausted: "この番の分は使い切りました",
  /** 過ぎた時間の帯 */
  overtimeHeading: "時間を過ぎています",
  waitingForSwitch: "交代を待っています",
  switchButton: "交代する",
  overtimeAlert: "2分を過ぎました",
  /** 時間リセットを押せないときの添え書き */
  restartDisabled: "このルールでは時間リセットは使えません",
  /** まとめ・Markdown の見出しの語 */
  summaryRuleLabel: "時間切れのルール",
  summaryExtendLabel: "時間を足した回数",
  summaryOvertimeLabel: "交代待ちで過ぎた時間",
} as const;

/** 「3分」「1回」などの数え方 */
export const extensionMinutes = (n: number): string => `${n}分`;
export const extensionTimes = (n: number): string => `${n}回`;

/** 足す操作の見た目の字（agenda の「+1 分」と同じ形） */
export const extendButtonLabel = (minutes: number): string => `+${minutes} 分`;
/** 足す操作の読み上げ名 */
export const extendButtonAriaLabel = (minutes: number): string => `時間を${minutes}分足す`;
/** この番であと何回足せるか */
export const extendsLeftLabel = (left: number): string => `この番であと${left}回`;
/** 足した知らせ（表示と読み上げ） */
export const extendedNotice = (driverName: string, minutes: number): string =>
  `${driverName}の番に${minutes}分足しました`;
/** 過ぎた時間の見出し（例: 時間を過ぎています（+1:23）） */
export const overtimeLabel = (clock: string): string => `${EXTENSION_TEXT.overtimeHeading}（${clock}）`;
