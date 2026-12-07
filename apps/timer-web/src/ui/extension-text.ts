/**
 * 時間切れのルール（時間を足す・交代を待つ・#742）の画面の文言。
 *
 * 1 か所に寄せるのは、書体の常用の層（base 層）に収まるかを試験で測るため
 * （`test/ui/extension-copy-fits-font-base.test.ts`）。base 層に無い字を出すと、
 * その字のためだけに ext 層を読みに行く（`packages/ui/README.md`）。
 * 「延」「禁」「限」「超」「守」「誰」は base 層に無いので、言い換えて書く（設計 2026-12-07 §7）。
 */
import type { ExtensionKind } from "@tasuki/timer-core";
import { EXTENSION_RULE_LABEL } from "../records/record-extension.js";

// 型の名前・数え方は、記録の側（まとめと Markdown も同じ文を出す）が正本。画面はここから同じものを使う
export { EXTENSION_KIND_LABEL, extensionMinutes, extensionTimes } from "../records/record-extension.js";

/** 型の添え書き（ロビーの欄の下に出す） */
export const EXTENSION_KIND_HINT: Record<ExtensionKind, string> = {
  forbid: "時間切れで必ず交代します。時間リセットも使えません。",
  limited: "決めた回数まで、時間を足せます。時間リセットは使えません。",
  wait: "時間切れでも自動で交代せず、交代を押すまで待ちます。",
  free: "残り1分を切ると、何回でも時間を足せます。",
};

export const EXTENSION_TEXT = {
  /** ロビーの欄の見出し */
  settingsLabel: EXTENSION_RULE_LABEL,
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
  /** 「交代を待つ」で時間切れになったときの OS 通知の見出し（音・振動と同時） */
  timeUpNotice: "時間を過ぎました。交代を待っています",
  /** 時間リセットを押せないときの添え書き */
  restartDisabled: "このルールでは時間リセットは使えません",
} as const;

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
