/**
 * 時間切れのルール（時間を足す・交代を待つ）の設定と導く関数（#742）。純粋関数だけを置く。
 *
 * 設定はルームの設定（`TimerConfig.extension`）にあり、集約へ写される（`SessionState.extension.policy`）。
 * 無ければ「自由に足す（1 分）」と同じ。決定は `docs/timer/adr/0012`。
 *
 * **このファイルは `aggregate.ts` の値を import しない**（型だけ）。`aggregate.ts` が既定の方針を引くので、
 * 値を引き合うと循環する。集約を読み書きする判定（`decideExtend`・`closeTurn` など）は `extension-turn.ts` に置く。
 */
import type { ServerClock, TimerConfig } from "./aggregate.js";

export const EXTENSION_KINDS = ["forbid", "limited", "wait", "free"] as const;
export type ExtensionKind = (typeof EXTENSION_KINDS)[number];
/** 1 回に足す分の選択肢（分） */
export const EXTENSION_MINUTES = [1, 2, 3] as const;
/** 1 人の番で足せる回数の選択肢 */
export const EXTENSION_PER_TURN = [1, 2, 3] as const;
/** 足す操作を出す残りの秒（画面の決まり。サーバーは使わない・ADR 0012 決定 9） */
export const EXTEND_WINDOW_SECONDS = 60;
/** 「交代を待つ」で過ぎた時間を目立たせる秒 */
export const OVERTIME_ALERT_SECONDS = 120;

export interface ExtensionPolicy {
  kind: ExtensionKind;
  /** 1 回に足す分。forbid・wait では読まない */
  minutes: number;
  /** 1 人の番で足せる回数。limited だけが読む */
  perTurn: number;
}

/** 方針の無いルーム・設定を、「自由に足す（1 回 1 分）」として読む */
export const DEFAULT_EXTENSION_POLICY: ExtensionPolicy = { kind: "free", minutes: 1, perTurn: 1 };

/** 席ごとの積み上げ（席の識別子で持つ。並べ替え・外すで揃え直さない） */
export interface ExtensionTally {
  id: string;
  /** 足した回数 */
  count: number;
  /** 足した秒の合計 */
  seconds: number;
  /** 「交代を待つ」で過ぎた時間（秒）の合計。番を閉じるときに足す */
  overtimeSeconds: number;
}

export interface ExtensionState {
  /** 設定 `TimerConfig.extension` の写し。作成・ConfigSet・SessionReset だけが書く */
  policy: ExtensionPolicy;
  /** いまの番で足した回数。交代の切れ目で 0 に戻す */
  usedThisTurn: number;
  /** いまの番で足した秒。交代の切れ目で 0 に戻す */
  secondsThisTurn: number;
  tally: readonly ExtensionTally[];
}

/**
 * 完成記録の時間切れのルール（#742）。任意項目で、無い古い記録は「足した回数の行を出さない」。
 * 方針と、足した回数・時間の合計、「交代を待つ」で過ぎた時間の合計を持つ。
 */
export interface ExtensionRecord {
  policy: ExtensionPolicy;
  /** 席ごとの足した回数。`CompletionRecord.members` と同じ順・同じ長さ */
  counts: number[];
  /** 足した回数の合計（輪から外れた人の分も入る） */
  totalCount: number;
  /** 足した秒の合計 */
  totalSeconds: number;
  /** 「交代を待つ」で過ぎた時間の合計（秒）。完成の時点の運転者の分も入る */
  overtimeSeconds: number;
}

/** 設定の方針を引く。無ければ既定（自由に足す 1 分） */
export function extensionPolicyOf(config: TimerConfig): ExtensionPolicy {
  return config.extension ?? DEFAULT_EXTENSION_POLICY;
}

/**
 * 長さ・回数が選択肢に入っているか。**型を問わず**検証する（読まない型でも値の範囲は守る）。
 * `room.create` は decide を通らないので、境界（`schemas.ts`）がこれを呼ぶ。
 */
export function isValidExtensionPolicy(p: ExtensionPolicy): boolean {
  return (
    (EXTENSION_MINUTES as readonly number[]).includes(p.minutes) &&
    (EXTENSION_PER_TURN as readonly number[]).includes(p.perTurn)
  );
}

/** 時間を足す操作を許す型（回数を決めて足す・自由に足す） */
export function allowsExtend(p: ExtensionPolicy): boolean {
  return p.kind === "limited" || p.kind === "free";
}

/** 時間リセット（RESTART）を許す型（交代を待つ・自由に足す） */
export function allowsRestart(p: ExtensionPolicy): boolean {
  return p.kind === "wait" || p.kind === "free";
}

/** 時間切れで自動的に交代する型（交代を待つ以外） */
export function switchesAtTimeUp(p: ExtensionPolicy): boolean {
  return p.kind !== "wait";
}

/**
 * 時間切れのあと過ぎた秒（「交代を待つ」で増える）。
 *
 * 止まっている時計は焼き付けた値（無ければ 0）を返す。走っている時計は、焼き付けた値に
 * 「アンカーからの経過 − アンカー時点の残り」（下限 0）を足す。
 * @param offset クライアント→サーバーの時刻補正量(ms)。`secondsLeft` と同じ
 */
export function overtimeSeconds(clock: ServerClock, now: number, offset = 0): number {
  const base = clock.overtimeSecondsAtAnchor ?? 0;
  if (!clock.running) return base;
  const elapsed = (now + offset - clock.anchorServerTime) / 1000;
  return base + Math.max(0, elapsed - clock.secondsLeftAtAnchor);
}

/** この番であと何回足せるか。limited は `perTurn − 使った回数`（下限 0）、free は無限、ほかは 0 */
export function extendsLeftThisTurn(state: Pick<ExtensionState, "policy" | "usedThisTurn">): number {
  switch (state.policy.kind) {
    case "limited":
      return Math.max(0, state.policy.perTurn - state.usedThisTurn);
    case "free":
      return Infinity;
    case "forbid":
    case "wait":
      return 0;
  }
}
