/**
 * 支援技術向けの離散アナウンス（FR-035）。
 *
 * 連続カウントは読み上げず、状態変化（交代・残りわずか・一時停止）だけを
 * assertive リージョンへ流す文字列を生成する。同一文言が連続しても再読み上げされるよう、
 * 末尾に不可視のゼロ幅スペースを交互付与して DOM テキストを必ず変化させる
 * （aria-live はテキスト変化時のみ発火するため）。
 */

import { useEffect, useRef, useState } from "react";
import { agentWaitLongArrival, deriveAnnouncement, type AnnounceState } from "./announce.js";
import { AGENT_WAIT_TEXT } from "./agent-wait-view.js";

const ZERO_WIDTH_SPACE = "​";

export interface DiscreteAnnouncementState extends Omit<AnnounceState, "agentWaitLong"> {
  /** 知らせる長さを超えた待ちの開始時刻。超えていない・待っていなければ null（#938） */
  agentWaitLongSince?: number | null;
}

export function useDiscreteAnnouncement(state: DiscreteAnnouncementState): string {
  const [announcement, setAnnouncement] = useState("");
  const prevRef = useRef<AnnounceState | null>(null);
  const seqRef = useRef(0);
  // 長い待ちを知らせ済みの開始時刻。同じ待ちでは 1 回だけ（時計の補正で境目を行き来しても繰り返さない）
  const announcedLongSinceRef = useRef<number | null>(null);
  useEffect(() => {
    const prev = prevRef.current;
    const longSince = state.agentWaitLongSince ?? null;
    const next = { ...state, agentWaitLong: longSince !== null && longSince !== announcedLongSinceRef.current };
    prevRef.current = next;
    // 開いた時点の状態は読み上げない。超えた待ちに途中から入ったときだけは伝える
    const msg = prev ? deriveAnnouncement(prev, next) : next.agentWaitLong ? agentWaitLongArrival() : null;
    if (msg) {
      if (msg.includes(AGENT_WAIT_TEXT.longNotice)) announcedLongSinceRef.current = longSince;
      seqRef.current += 1;
      setAnnouncement(msg + ZERO_WIDTH_SPACE.repeat(seqRef.current % 2));
    }
    // 個々のフィールドを依存にし、状態変化時のみ発火させる（オブジェクト同一性に依存しない）。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    state.running,
    state.isPaused,
    state.currentIndex,
    state.isUrgent,
    state.driverName,
    state.onBreak,
    state.agentWaiting,
    state.agentWaitLongSince,
  ]);
  return announcement;
}
