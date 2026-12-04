/**
 * 見積もりの記録の 1 回ぶんの時刻「14:05」（手元の時間帯・ja-JP の 2 桁の時と分）。
 *
 * **端末の時間帯を読む**（`timeZone` を渡さない `Intl.DateTimeFormat`）ので、純粋判断（`estimate-log-text.ts`）には置かず、
 * ここ（端末 I/O）に置く。純粋判断の側は、この関数を引数で受ける（`estimateLogMarkdown`。#723・`docs/adr/0015` の追記（#723））。
 */
const TIME_FORMAT = new Intl.DateTimeFormat('ja-JP', { hour: '2-digit', minute: '2-digit' });

export function estimateEntryTime(at: number): string {
  return TIME_FORMAT.format(new Date(at));
}
