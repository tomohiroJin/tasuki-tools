/**
 * 結果の記録（#671）を作る純関数。`markdown` は「結果をコピー」と同じ文字列（呼ぶ側が `resultMarkdown` で作って渡す）。
 * 記録に別の計算は書かない。
 *
 * 識別子（`id`）は消すときの鍵で、呼ぶ側が作って渡す。**ルームのコード・ルーム名は使わない・残さない**（`docs/adr/0011`）。
 * 同じ結果を 2 回残さない判定は保存の側が行う（`storage/records.ts`。`markdown` の日時を除いた中身・時間・回転の通し番号 `seq`）。
 */
import type { RouletteView } from '@tasuki/roulette-core';
import { recordTitleText } from './copy';
import { MODE_NAME, type RouletteResult } from './result-markdown';
import { picksOf, type OrderStage } from './roulette-view';

/**
 * 端末の記録の 1 件。形はここ（純粋判断）が持ち、保存の層（`storage/records.ts`・端末 I/O）が読んで同じ名前で出し直す
 * （純粋判断は端末 I/O を読まない。層の向き・#723）。
 */
export interface ResultRecord {
  /** 項目の識別子（消すときの鍵）。ルームのコードや結果の番号は入れない */
  readonly id: string;
  /** 残した時刻（壁時計の ms） */
  readonly savedAtMs: number;
  /** 一覧の 1 行に出す短い見出し */
  readonly title: string;
  /** 「結果をコピー」と同じ文字列 */
  readonly markdown: string;
  /**
   * 結果の回転の通し番号（任意）。同じ結果を 2 回残さない判定にだけ使う。部屋ごとに 1 から数えるので、
   * これだけでは同じ結果と決めない（中身と時間も見る）。少人数の 1 人選びで続けて同じ人が当たった別の回を落とさないために持つ。
   */
  readonly seq?: number | undefined;
}

export function recordOf(result: RouletteResult, markdown: string, savedAtMs: number, id: string): ResultRecord {
  return {
    id,
    savedAtMs,
    title: recordTitleText(MODE_NAME[result.mode], result.names.length),
    markdown,
    seq: result.seq,
  };
}

/**
 * この結果を端末の記録に残してよいか。途中の見せ方は残さず、決まりきったときの 1 件だけ残す。
 * - 順番に回す: 一巡が開き終わったとき（`order.finished`）。途中の列は残さない
 * - 1 回で決める: 選ぶ人数ぶん（回転が凍結した人数）が全員開いたとき。押して止めるも 1 人が決まったとき
 * `view` は舞台が読む形（`stageViewOf` を通したもの）、`result` は `resultOf` の値。
 */
export function recordableOf(input: { view: RouletteView; order: OrderStage | null; result: RouletteResult }): boolean {
  const { view, order, result } = input;
  // 組に分ける（#940）は届いた時点で全員が決まっている
  if (result.mode === 'groups') return true;
  if (order !== null) return order.finished;
  return view.spin !== null && result.names.length >= picksOf(view.spin).length;
}
