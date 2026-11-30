/**
 * 札が開いたら、その回を端末の記録に残す（#671・設計 §1.2）。
 *
 * - 残す文字列は「Markdown でコピー」と同じ（`revealMarkdown` を同じ引数で呼ぶ。記録に別の計算を書かない）。
 *   時刻は `useRevealExport` の `at`（この端末が、その回が開いたのを最初に受け取った時刻）で、コピーと一致する
 * - 同じ結果は二重に残さない（保存の層が、いちばん新しい 1 件と、回の番号（`seq`）・日時の行を除いた中身・6 時間で比べる。開き直しても・StrictMode の二重の実行でも増えない）。
 *   ルームのコード・ルーム名は残さない・識別にも使わない
 * - 残せなかった（保存禁止・容量超過・読めない保存）ときは、`true` を返す。画面（`RevealCopy`）が札の近くに「残せません」を出す。
 *   記録は補助なので、卓の画面は止めず、投げない
 */
import { useEffect, useRef, useState } from 'react';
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

/**
 * この画面（マウント）が**開く前（`open`）を見た**回の番号を控え、いまの回が開いた回で、その番号を控えていれば返す（無ければ null）。
 * 控えはマウントごと（ref）。マウントし直した画面は空で、入り直して最初に受けた写しが開いた回なら残さない。
 * 再接続（同じマウントのまま）では控えが残るので、切れている間に開いた回も残る。
 * カットインの合図（再接続直後の古い写しを見ていない扱いにする）とは分ける。
 */
export function useSeenOpenSeq(view: { readonly seq: number; readonly status: 'open' | 'revealed' } | null): number | null {
  const seen = useRef<Set<number>>(new Set());
  // 描画の中で控える（同じ値の足し直しなので、描画が繰り返されても結果は変わらない）
  if (view?.status === 'open') seen.current.add(view.seq);
  return view?.status === 'revealed' && seen.current.has(view.seq) ? view.seq : null;
}

/**
 * `round` は開いた回（開いていなければ null）。`at` は `useRevealExport` の時刻（その回が開いたのを受け取った時刻）。
 * `liveSeq` は、**この画面が開く前（open）を見ていた**回の番号（`useSeenOpenSeq`。無ければ null）。
 * `round.seq` と同じときだけ残す。最初に受け取った写しが既に開いた回なら残さない
 * （消した記録が同じ回へ入り直すと戻る・終わった後に入っただけの端末に残る、を防ぐ）。
 * 戻り値は、**いまの回を**残せなかったか（回が変わったら消える）。
 */
export function useRecordReveal(round: RevealedRound | null, at: number | null, liveSeq: number | null): boolean {
  const [result, setResult] = useState<{ readonly seq: number; readonly failed: boolean } | null>(null);
  const savedMarkdownRef = useRef<string | null>(null);
  useEffect(() => {
    if (round === null || at === null || liveSeq !== round.seq) return;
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
    const saved = saveRecord(safeLocalStorage(), { title: recordTitleOf(round.method), markdown, seq: round.seq }, at);
    setResult({ seq: round.seq, failed: !saved.ok });
  }, [round, at, liveSeq]);
  // 別の回の結果は持ち越さない（次の回の最初の描画で前の回の旨が残らない）
  return round !== null && result !== null && result.seq === round.seq && result.failed;
}
