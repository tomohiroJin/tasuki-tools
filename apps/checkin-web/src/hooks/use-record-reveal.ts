/**
 * 札が開いたら、その回を端末の記録に残す（#671・設計 §1.2）。
 *
 * - 残す文字列は「Markdown でコピー」と同じ（`revealMarkdown` を同じ引数で呼ぶ。記録に別の計算を書かない）。
 *   時刻は `useRevealExport` の `at`（この端末が、その回が開いたのを最初に受け取った時刻）で、コピーと一致する
 * - 同じ結果は二重に残さない（保存の層が、いちばん新しい 1 件と中身・6 時間で比べる。開き直しても・StrictMode の二重の実行でも増えない）。
 *   ルームのコード・ルーム名は残さない・識別にも使わない
 * - 失敗（保存禁止・容量超過・読めない保存）は黙って捨てる。記録は補助で、卓の画面を止めない
 */
import { useEffect, useRef } from 'react';
import { METHODS, type MethodId, type PileView, type Visibility } from '@tasuki/checkin-core';
import { SIDE_LABEL } from '../copy';
import { METHOD_COPY } from '../method-copy';
import { revealMarkdown } from '../reveal-markdown';
import { safeLocalStorage, saveRecord } from '../storage/records';

/** 一覧の 1 行に出す見出し（札の選び方の名前）。例「チェックイン: 今日の天気」 */
export function recordTitleOf(method: MethodId): string {
  return `${SIDE_LABEL[METHODS[method].side]}: ${METHOD_COPY[method].title}`;
}

export interface RevealedRound {
  readonly seq: number;
  readonly method: MethodId;
  readonly visibility: Visibility;
  readonly piles: readonly PileView[];
}

/** `round` は開いた回（開いていなければ null）。`at` は `useRevealExport` の時刻（その回が開いたのを受け取った時刻） */
export function useRecordReveal(round: RevealedRound | null, at: number | null): void {
  const savedMarkdownRef = useRef<string | null>(null);
  useEffect(() => {
    if (round === null || at === null) return;
    const markdown = revealMarkdown({
      method: round.method,
      visibility: round.visibility,
      piles: round.piles,
      nowMs: at,
      tzOffsetMin: -new Date(at).getTimezoneOffset(),
    });
    // 同じ回では、山の写しが届き直しても保存を読み直さない（二重の判定は保存の層）
    const key = `${round.seq}:${markdown}`;
    if (savedMarkdownRef.current === key) return;
    savedMarkdownRef.current = key;
    saveRecord(safeLocalStorage(), { title: recordTitleOf(round.method), markdown, seq: round.seq }, at);
  }, [round, at]);
}
