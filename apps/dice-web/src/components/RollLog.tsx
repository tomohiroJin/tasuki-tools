/**
 * 振りのログ（#725）。新しい順。名前・式・各出目（色の名前つき）・修正値・合計。
 *
 * - **合計と出目の行は、その振りが止まってから出す**（`isSettled`）。動きを減らす設定では受け取った直後から出す。
 *   転がっている間は式と「転がっています」だけ
 * - 他人の伏せた未公開の振りは「伏せて振った」と式だけ。出目も合計も DOM に作らない
 *   （サーバーが `value`・`total` を送らないので、`total` が無いことで見分ける）
 */
import type { RollView } from '@tasuki/dice-core';
import { COLOR_NAMES, LOG_EMPTY, LOG_HEADING, ROLLING_TEXT, SECRET_MARK, SECRET_ROLL_TEXT, TOTAL_LABEL, dieLabel, modifierLabel, rollLabel } from '../copy';
import { isSettled } from '../dice-view';

export interface RollLogProps {
  /** 古い順（サーバーの並び）。表示は新しい順にする */
  readonly rolls: readonly RollView[];
  /** フレームを受け取ってからの時間（画面の時計） */
  readonly sinceReceivedMs: number;
  readonly reducedMotion: boolean;
}

function Entry({ roll, isShown }: { roll: RollView; isShown: boolean }) {
  const isHidden = roll.total === undefined;
  return (
    <li className="dice-entry" data-roll={roll.id} aria-label={rollLabel(roll.by.name, roll.expr)}>
      <p className="dice-entry-head">
        <strong>{roll.by.name}</strong> <span className="dice-entry-expr">{roll.expr}</span>
        {roll.secret && !roll.revealed && !isHidden && <span className="dice-entry-mark"> {SECRET_MARK}</span>}
      </p>
      {isHidden && <p className="dice-hint">{SECRET_ROLL_TEXT}</p>}
      {!isHidden && !isShown && <p className="dice-hint">{ROLLING_TEXT}</p>}
      {!isHidden && isShown && (
        <>
          <ul className="dice-entry-dice">
            {roll.dice.map((die, index) => (
              <li key={index} className="dice-entry-die" data-color={die.color}>
                <span>{dieLabel(die.sides, COLOR_NAMES[die.color])}</span> <span className="dice-entry-value">{die.value}</span>
              </li>
            ))}
          </ul>
          <p className="dice-entry-total">
            {roll.modifier !== 0 && <span>{modifierLabel(roll.modifier)} </span>}
            {TOTAL_LABEL} {roll.total}
          </p>
        </>
      )}
    </li>
  );
}

export function RollLog({ rolls, sinceReceivedMs, reducedMotion }: RollLogProps) {
  const newestFirst = [...rolls].reverse();
  return (
    <section className="dice-log ui-stack" aria-labelledby="dice-log-heading">
      <h2 id="dice-log-heading">{LOG_HEADING}</h2>
      {newestFirst.length === 0 ? (
        <p className="dice-hint ui-note">{LOG_EMPTY}</p>
      ) : (
        <ul className="dice-entries">
          {newestFirst.map((roll) => (
            <Entry key={roll.id} roll={roll} isShown={reducedMotion || isSettled(roll, sinceReceivedMs)} />
          ))}
        </ul>
      )}
    </section>
  );
}
