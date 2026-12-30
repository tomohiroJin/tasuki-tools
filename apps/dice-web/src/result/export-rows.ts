/**
 * 出力（Markdown・CSV）の行の正本（#725・設計 §12.5）。純粋。Markdown と CSV が同じ行を読む。
 *
 * **未公開の伏せた出目は、見る人によらず（振った本人の端末でも）入れない。** `secret && !revealed` の振りは、
 * 出目・合計・集計を持たない行にする。値がサーバーから誤って届いていても、ここで落とす（二重の守り）。
 * 色・修正値・式は伏せていても全員に見える（設計 §4.9・§12.5 の表）ので残す。
 */
import { summarizeBySides } from '@tasuki/dice-core';
import type { DiceColor, DiceSides, RollView, SidesSummary } from '@tasuki/dice-core';
import { shownRollsOf } from '../dice-view';

export type ExportState = 'no' | 'revealed' | 'hidden';

export interface ExportDie {
  readonly sides: DiceSides;
  readonly color: DiceColor;
  /** 未公開の伏せた振りは持たない（キーごと作らない） */
  readonly value?: number;
}

export interface ExportRow {
  readonly seq: number;
  readonly roller: string;
  /** 振ったパターンの名前。名前の無い振りと、未公開の伏せた行には無い（名前から中身を推し量れる） */
  readonly name?: string;
  readonly expr: string;
  readonly dice: readonly ExportDie[];
  readonly modifier: number;
  readonly total?: number;
  readonly state: ExportState;
  readonly summary: readonly SidesSummary[];
}

function stateOf(roll: RollView): ExportState {
  if (!roll.secret) return 'no';
  return roll.revealed ? 'revealed' : 'hidden';
}

/**
 * ログに出ている行だけの、出力の行（書き出し・持ち帰りの帯が使う。出る行の判断は `shownRollsOf`）。
 * `keep` は出る行をさらに絞る（ログの「自分」・#899。持ち帰りの帯は渡さない）
 */
export function logExportRowsOf(
  rolls: readonly RollView[],
  sinceReceivedMs: number,
  reducedMotion: boolean,
  keep: (roll: RollView) => boolean = () => true,
): ExportRow[] {
  const shown = new Set(shownRollsOf(rolls, sinceReceivedMs, reducedMotion).filter(keep));
  return exportRowsOf(rolls, (roll) => shown.has(roll));
}

/**
 * 見えている行（`shown` が真。止まった行・動きを減らす設定では全部）を古い順に 1 から振る。
 * `rolls` はサーバーの並び（古い順）のまま渡す。
 */
export function exportRowsOf(rolls: readonly RollView[], shown: (roll: RollView) => boolean): ExportRow[] {
  return rolls
    .filter(shown)
    .map((roll, index): ExportRow => {
      const state = stateOf(roll);
      const base = { seq: index + 1, roller: roll.by.name, expr: roll.expr, modifier: roll.modifier, state };
      if (state === 'hidden') {
        return { ...base, dice: roll.dice.map((die) => ({ sides: die.sides, color: die.color })), summary: [] };
      }
      // 公開済み・伏せていない振りでも、値が欠けている（サーバーの投影が落とした）なら出目は入れない
      const { total } = roll;
      if (total === undefined || roll.dice.some((die) => die.value === undefined)) {
        return { ...base, state: 'hidden', dice: roll.dice.map((die) => ({ sides: die.sides, color: die.color })), summary: [] };
      }
      return { ...base, ...(roll.name === undefined ? {} : { name: roll.name }), dice: roll.dice, total, summary: summarizeBySides(roll.dice) };
    });
}
