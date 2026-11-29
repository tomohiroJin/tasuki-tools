/**
 * 結果の記録（#671）を作る純関数。`markdown` は「結果をコピー」と同じ文字列（呼ぶ側が `resultMarkdown` で作って渡す）。
 * 記録に別の計算は書かない。
 *
 * 識別子は結果そのもの（決め方・回転の通し番号・決まった人）から作る。**ルームのコード・ルーム名は使わない・残さない**
 * （`docs/adr/0011`）。同じ結果を画面の開き直しで 2 回残さないための値で、別のルームで偶然同じ番号・同じ人になれば同じ結果とみなす。
 */
import { recordTitleText } from './copy';
import { MODE_NAME, type RouletteResult } from './result-markdown';
import type { ResultRecord } from './storage/records';

export function recordIdOf(result: RouletteResult): string {
  return [result.mode, String(result.seq), String(result.names.length), ...result.names].join('|');
}

export function recordOf(result: RouletteResult, markdown: string, savedAtMs: number): ResultRecord {
  return {
    id: recordIdOf(result),
    savedAtMs,
    title: recordTitleText(MODE_NAME[result.mode], result.names.length),
    markdown,
  };
}
