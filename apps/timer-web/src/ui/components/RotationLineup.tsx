/**
 * 並び順ストリップ（#4）。TeamOrbit の直下に常時表示。
 * 各人の「いつ自分の番か」（今/次/あと N 人・約 M 分後）を番号付きで示し、自分の行を強調する。
 * 先頭に自分基準サマリ（あなた: あと N 人・約 M 分後 / あなたの番です）を出す。
 */

import React from "react";
import { computeRotationStatus, type MemberTurn } from "../rotation-status.js";
import type { RotationMember } from "../rotation-names.js";
import { SKIP_TEXT } from "../skip-reason-text.js";
import { RANDOM_ROTATION_TEXT } from "../random-rotation-text.js";

interface RotationLineupProps {
  /** rotation の各枠（識別子＋表示名・D6b）。 */
  rotation: RotationMember[];
  currentIndex: number;
  /** 次に実際にドライバーになる席の添字。サーバー権威（#276 D6）。 */
  nextIndex: number | null;
  intervalSeconds: number;
  /** rotation 内での自分の位置（輪の外なら -1）。 */
  selfIndex: number;
  isPaused: boolean;
  /** ランダム交代か（#660）。輪の並びから「あと N 人」を出さない。 */
  random?: boolean;
  /** ナビ（直前に運転した人）の席の添字。`session-view.ts` の `driverNames` が決めたものをそのまま渡す（#705）。 */
  navigatorIndex?: number | null;
}

/** 各メンバーの「いつ番が来るか」ラベルを返す */
function whenLabel(m: MemberTurn): string {
  if (m.isCurrent) return "▶ 今";
  if (m.isNext) return "⟶ 次";
  // 飛ばされる席は turnsAway を持たない（#276 D13）。現ドライバー以外は上の
  // isNext 分岐までに終わらない限りここへは来ない設計だが、念のため防御する
  // （でないと「あとnull人」を描画しうる）。
  if (m.skipReason !== null) return "";
  // ランダム交代（#660）では、次の人より先の順番は決まっていない。何も予告しない。
  if (m.turnsAway === null) return "";
  const mins = m.minutesAway !== null ? `・約${m.minutesAway}分後` : "";
  return `あと${m.turnsAway}人${mins}`;
}

/** 自分基準のサマリ文字列を返す */
function buildSelfSummary(self: MemberTurn): string {
  if (self.isCurrent) return "あなたの番です";
  // 飛ばされる席は順番を持たない（#276 D11）。「あとnull人」を出さない。
  if (self.skipReason !== null) return `あなた: 番が回りません（${SKIP_TEXT[self.skipReason].label}）`;
  // 番は回るが、順番がまだ決まっていない（ランダム交代・#660）
  if (!self.isNext && self.turnsAway === null) return RANDOM_ROTATION_TEXT.selfSummary;
  const turns = self.isNext ? "次です" : `あと${self.turnsAway}人`;
  const mins = self.minutesAway !== null && !self.isNext ? `・約${self.minutesAway}分後` : "";
  return `あなた: ${turns}${mins}`;
}

export function RotationLineup({ rotation, currentIndex, nextIndex, intervalSeconds, selfIndex, isPaused, random = false, navigatorIndex = null }: RotationLineupProps) {
  const { members, self } = computeRotationStatus({ rotation, currentIndex, nextIndex, intervalSeconds, selfIndex, isPaused, random, navigatorIndex });
  // メンバーが空の場合は何も描画しない
  if (members.length === 0) return null;

  const selfSummary = self ? buildSelfSummary(self) : null;
  const ListTag = random ? "ul" : "ol";

  return (
    <div className="rotation-lineup">
      {selfSummary && (
        <p
          className="rotation-lineup-summary"
          aria-live="polite"
        >
          {selfSummary}
        </p>
      )}
      {/* ランダム交代では順を持たない一覧にする（ol だと読み上げが「3 項目中 1」と順番として読む・#705） */}
      <ListTag className="rotation-lineup-list">
        {members.map((m) => (
          <li
            // 同名参加者が居ても行を取り違えないよう識別子を key にする（表示名は一意でない）
            key={m.participantId}
            className={
              m.isCurrent
                ? "rotation-lineup-row rotation-lineup-row-current"
                : m.isSelf
                ? "rotation-lineup-row rotation-lineup-row-self"
                : "rotation-lineup-row rotation-lineup-row-other"
            }
            // 番が回らない席は薄く置く（CSS が属性で分ける）。
            data-skipped={m.skipReason !== null ? "true" : undefined}
          >
            {/* 番号バッジ。ランダム交代（#660）では席の位置が交代の順を表さないので、順を持たない印にする（#705） */}
            {m.order !== null ? (
              <span className="rotation-lineup-badge tabular">{m.order}</span>
            ) : (
              <span className="rotation-lineup-badge rotation-lineup-badge-unordered" aria-hidden="true">・</span>
            )}
            {/* 名前 */}
            <span className="rotation-lineup-name">{m.name}</span>
            {/* ナビ（直前に運転した人）の印（#705） */}
            {m.isNavigator && <span className="rotation-lineup-navigator-mark">ナビ</span>}
            {/* 自分マーカー */}
            {m.isSelf && <span className="rotation-lineup-self-mark">（あなた）</span>}
            {/* 番が回らない理由の印（#276 D11）。現ドライバーには「運転中である」言い方にする。 */}
            {m.skipReason !== null && (
              <span
                className="rotation-lineup-skip-reason"
                title={m.isCurrent ? SKIP_TEXT[m.skipReason].current : SKIP_TEXT[m.skipReason].reason}
              >
                {SKIP_TEXT[m.skipReason].label}
              </span>
            )}
            {/* いつ番が来るか。飛ばされる席には回ってこないので、現ドライバー以外は予告しない。 */}
            {(m.skipReason === null || m.isCurrent) && (
              <span className={m.isCurrent ? "rotation-lineup-when-current" : m.isNext ? "rotation-lineup-when rotation-lineup-when-short" : "rotation-lineup-when"}>
                {whenLabel(m)}
              </span>
            )}
          </li>
        ))}
      </ListTag>
    </div>
  );
}
