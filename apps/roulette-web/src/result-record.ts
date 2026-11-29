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
import type { ResultRecord } from './storage/records';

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
  if (order !== null) return order.finished;
  return view.spin !== null && result.names.length >= picksOf(view.spin).length;
}
