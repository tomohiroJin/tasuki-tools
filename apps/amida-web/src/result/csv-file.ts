/**
 * 結果の CSV を保存する形（#735・設計 §4.6）。純粋。時計も時間帯もここでは読まない。
 *
 * 中身（列・引用・式の頭の扱い・CRLF）は amida-core の `toCsv` が正本。ここは保存の形だけを持つ:
 * 先頭に BOM を付ける（表計算ソフトが UTF-8 と読む。dice・track と同じ）・ファイルの名前（`amida-YYYYMMDD-HHMM.csv`）。
 */
import { formatDateTime } from '@tasuki/web-kit/pure';

const BOM = '﻿';

export function withBom(csv: string): string {
  return BOM + csv;
}

/** 保存するファイルの名前（`amida-YYYYMMDD-HHMM.csv`。時刻は渡した時間帯。ルームコードを含めない。dice と同じ形） */
export function csvFileName(wallMs: number, tzOffsetMin: number): string {
  const [date, clock] = formatDateTime(wallMs, tzOffsetMin).split(' ');
  return `amida-${date!.replace(/-/g, '')}-${clock!.replace(':', '')}.csv`;
}
