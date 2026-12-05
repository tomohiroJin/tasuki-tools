/**
 * 振りのログ（#725）。新しい順。名前・式・各出目（色の名前つき）・修正値・合計。
 *
 * - **行は、その振りが止まってから出す**（設計 §4.3。`isSettled`）。転がっている間は行そのものを出さない
 *   （転がっていることは盤が示す）。動きを減らす設定では受け取った直後から出す。
 *   出す行が 1 つも無いときは、空のときの文言を出す
 * - 他人の伏せた未公開の振りは「ふせて振った」と式だけ。出目も合計も DOM に作らない。
 *   判定は `isHiddenRoll`（`total` が無い・または他人の伏せた未公開の振り。誤って値が載っていても出さない）
 */
import { cutInKindOf } from '@tasuki/dice-core';
import type { RollView } from '@tasuki/dice-core';
import { COLOR_NAMES, dieLabel } from '../copy';
import { CUTIN_TITLES, LOG_EMPTY, LOG_HEADING, SECRET_MARK, SECRET_ROLL_TEXT, TOTAL_LABEL, modifierLabel, rollLabel } from '../copy-result';
import { isHiddenRoll, isSettled } from '../dice-view';
import { RollStats } from './result/RollStats';

export interface RollLogProps {
  /** 古い順（サーバーの並び）。表示は新しい順にする */
  readonly rolls: readonly RollView[];
  /** 自分の参加者 ID（他人の伏せた振りの見分けに使う） */
  readonly you: string;
  /** フレームを受け取ってからの時間（画面の時計） */
  readonly sinceReceivedMs: number;
  readonly reducedMotion: boolean;
}

function Entry({ roll, isHidden }: { roll: RollView; isHidden: boolean }) {
  // 集計と印は、出目が見えている行にだけ計算して出す（他人の伏せた未公開の行には、値が誤って届いていても出さない）
  const cutIn = isHidden ? null : cutInKindOf(roll.dice);
  return (
    <li className="dice-entry" data-roll={roll.id} aria-label={rollLabel(roll.by.name, roll.expr)}>
      <p className="dice-entry-head">
        <strong>{roll.by.name}</strong> <span className="dice-entry-expr">{roll.expr}</span>
        {roll.secret && !roll.revealed && !isHidden && <span className="dice-entry-mark"> {SECRET_MARK}</span>}
        {cutIn !== null && <span className="dice-entry-mark"> {CUTIN_TITLES[cutIn]}</span>}
      </p>
      {isHidden ? (
        <p className="dice-hint">{SECRET_ROLL_TEXT}</p>
      ) : (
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
          <RollStats dice={roll.dice} />
        </>
      )}
    </li>
  );
}

export function RollLog({ rolls, you, sinceReceivedMs, reducedMotion }: RollLogProps) {
  const shown = [...rolls].reverse().filter((roll) => reducedMotion || isSettled(roll, sinceReceivedMs));
  return (
    <section className="dice-log ui-stack" aria-labelledby="dice-log-heading">
      <h2 id="dice-log-heading">{LOG_HEADING}</h2>
      {shown.length === 0 ? (
        <p className="dice-hint ui-note">{LOG_EMPTY}</p>
      ) : (
        <ul className="dice-entries">
          {shown.map((roll) => (
            <Entry key={roll.id} roll={roll} isHidden={isHiddenRoll(roll, you)} />
          ))}
        </ul>
      )}
    </section>
  );
}
