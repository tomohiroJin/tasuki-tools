/**
 * 支援技術向け離散アナウンスの導出（FR-035）
 * 連続カウントダウンは読み上げず、状態の「変化」だけを通知する。
 */

import { AGENT_WAIT_TEXT } from "./agent-wait-view.js";
import { BREAK_TEXT } from "./break-view.js";

export interface AnnounceState {
  running: boolean;
  isPaused: boolean;
  currentIndex: number;
  isUrgent: boolean;
  driverName: string;
  /** 休憩中か（#402） */
  onBreak: boolean;
  /** エージェント待ちの最中か（#938） */
  agentWaiting?: boolean;
  /** 知らせる長さを超えていて、まだ知らせていない待ちがあるか（#938）。知らせ済みの判断はフックが持つ */
  agentWaitLong?: boolean;
}

/** 知らせる長さを超えた待ちの、途中から入った人・繋ぎ直した人への文 */
export function agentWaitLongArrival(): string {
  return `${AGENT_WAIT_TEXT.announceStarted}。${AGENT_WAIT_TEXT.longNotice}`;
}

/**
 * 直前と現在の状態を比較し、読み上げるべき文言を返す。
 * 変化が無ければ null（＝何も読み上げない）。
 * 優先度の高い事象を1つだけ返す（同時発生時の読み上げ過多を防ぐ）。
 */
export function deriveAnnouncement(
  prev: AnnounceState,
  next: AnnounceState,
): string | null {
  // 休憩（#402）。交代と同じ snapshot で入るので、交代の文より先に見る。
  if (!prev.onBreak && next.onBreak) return BREAK_TEXT.announceStarted(next.driverName);
  // 休憩明けの繰り上げは同じ snapshot で運転者を替えるので、終わりの文にいまの運転者を含める（交代の文は出ない）
  if (prev.onBreak && !next.onBreak) return BREAK_TEXT.announceEnded(next.driverName);

  // エージェント待ち（#938）。超えた待ちを繋ぎ直して受けたときは、待ちの最中であることと超えたことを 1 回で伝える
  if (!prev.agentWaiting && next.agentWaiting) {
    return next.agentWaitLong ? agentWaitLongArrival() : AGENT_WAIT_TEXT.announceStarted;
  }
  if (prev.agentWaiting && !next.agentWaiting) return AGENT_WAIT_TEXT.announceEnded(next.driverName);
  if (next.agentWaitLong) return AGENT_WAIT_TEXT.longNotice;

  // 一時停止/再開
  if (!prev.isPaused && next.isPaused) return "一時停止しました";
  if (prev.isPaused && next.isPaused === false && !prev.running && next.running)
    return "再開しました";

  // ドライバー交代
  if (prev.currentIndex !== next.currentIndex) {
    return `ドライバーが${next.driverName}さんに交代しました`;
  }

  // 残り10秒（境界を跨いだ瞬間のみ）
  if (!prev.isUrgent && next.isUrgent) return "残り10秒です";

  return null;
}
