/**
 * 行き先の 1 行（名前 × 回数）の型と、端末のテンプレートが使う上限（#735・#784）。時計も端末も読まない。
 *
 * 展開（回数 → 「朝会 1」〜）・列の見積もり・始められない理由は、サーバーと同じものを使うため amida-core が持つ
 * （`expandDestinations`・`lineEstimate`・`startBlockOf`・`clampCount`）。ここには置かない。
 */
import { MAX_ROW_COUNT } from '@tasuki/amida-core';

export { MAX_ROW_COUNT };

/** 端末に覚える行（テンプレート・前回の行き先）。共有の用意の行（`DraftRow`）から行の識別子を除いた形 */
export interface DestinationRow {
  readonly name: string;
  readonly count: number;
}
