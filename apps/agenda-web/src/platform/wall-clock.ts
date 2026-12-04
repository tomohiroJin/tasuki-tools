/**
 * 手元の時計の「時:分」（時は 0 詰めしない・分は 2 桁）。
 *
 * **端末の時間帯を読む**（`Date` の手元の時間帯の getter）ので、純粋判断（`agenda-view.ts`）には置かず、ここ（端末 I/O）に置く。
 * 純粋判断の側は、この関数を引数で受ける（`projectedEndClock`・`footerParts`。#723・`docs/adr/0015` の追記（#723））。
 * その時刻の時間帯で読むので、夏時間の切り替えをまたぐ見込みでも、その時刻の手元の時計になる。
 */
export function wallClockText(ms: number): string {
  const d = new Date(ms);
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
}
