/**
 * 延長のルール（延長・交代を待つ・#742）の画面の文言。
 *
 * 1 か所に寄せるのは、書体の常用の層（base 層）に収まるかを試験で測るため
 * （`test/ui/extension-copy-fits-font-base.test.ts`）。base 層に無い字を出すと、
 * その字のためだけに ext 層を読みに行く（`packages/ui/README.md`）。
 * 「延」「禁」「限」「超」「誰」は 2026-12-08 に base 層へ足した（設計 2026-12-07 §7 の改定）。
 * 昔は base 層に無かったので「時間を足す」などへ言い換えていたが、本来の言葉（延長・禁止・上限つき・超過）へ戻した。
 */
import type { ExtensionKind } from "@tasuki/timer-core";
import { EXTENSION_RULE_LABEL } from "../records/record-extension.js";

// 型の名前・数え方は、記録の側（まとめと Markdown も同じ文を出す）が正本。画面はここから同じものを使う
export { EXTENSION_KIND_LABEL, extensionMinutes, extensionTimes } from "../records/record-extension.js";

/** 型の添え書き（ロビーの欄の下に出す） */
export const EXTENSION_KIND_HINT: Record<ExtensionKind, string> = {
  forbid: "時間切れで必ず交代します。時間リセットも使えません。",
  limited: "決めた回数まで延長できます。時間リセットは使えません。",
  wait: "時間切れでも自動で交代せず、誰かが交代を押すまで待ちます。",
  free: "残り1分を切ると、何回でも延長できます。",
};

export const EXTENSION_TEXT = {
  /** ロビーの欄の見出し */
  settingsLabel: EXTENSION_RULE_LABEL,
  /** 1 回の延長の長さの見出し */
  minutesLabel: "1回の延長の長さ",
  /** 1 人の番での延長の回数の見出し */
  perTurnLabel: "1人の番での延長の回数",
  /** 使い切り */
  exhausted: "この番の延長は使い切りました",
  /** 超過の帯 */
  overtimeHeading: "時間を超過しています",
  waitingForSwitch: "交代を待っています",
  switchButton: "交代する",
  overtimeAlert: "2分を超過しました",
  /** 「交代を待つ」で時間切れになったときの OS 通知の見出し（音・振動と同時） */
  timeUpNotice: "時間を超過しました。交代を待っています",
  /** 時間リセットを押せないときの添え書き */
  restartDisabled: "このルールでは時間リセットは使えません",
} as const;

/** 足す操作の見た目の字（agenda の「+1 分」と同じ形） */
export const extendButtonLabel = (minutes: number): string => `+${minutes} 分`;
/** 足す操作の読み上げ名 */
export const extendButtonAriaLabel = (minutes: number): string => `${minutes}分延長する`;
/** この番であと何回足せるか */
export const extendsLeftLabel = (left: number): string => `この番であと${left}回`;
/** 足した知らせ（表示と読み上げ） */
export const extendedNotice = (driverName: string, minutes: number): string =>
  `${driverName}の番を${minutes}分延長しました`;
/** 過ぎた時間の見出し（例: 時間を超過しています（+1:23）） */
export const overtimeLabel = (clock: string): string => `${EXTENSION_TEXT.overtimeHeading}（${clock}）`;
