/**
 * 振りのログ（#725・#769 で組み直し）。新しい順。振った人・（あればパターンの）名前・式 → 出目の札（面の種類・色の縁つき）→ 右に合計。
 *
 * - **行は、その振りが止まってから出す**（設計 §4.3。`isSettled`）。転がっている間は行そのものを出さない
 *   （転がっていることは盤が示す）。動きを減らす設定では受け取った直後から出す。
 *   出す行が 1 つも無いときは、空のときの文言を出す
 * - 他人の伏せた未公開の振りは「伏せて振った」と式だけ（札と合計は「？」の飾り）。出目も合計も DOM に作らない。
 *   判定は `isHiddenRoll`（`total` が無い・または他人の伏せた未公開の振り。誤って値が載っていても出さない）
 * - **ログは自分の領域の中でスクロールする**（画面全体を伸ばさない）。名前がちょうど「ログ」の region は外側の区画の 1 つだけで、
 *   スクロールの領域は別の名前（`LOG_SCROLL_LABEL`）でキーボードから動かせる。読んでいる位置は、
 *   見えている先頭の行の id と位置（錨。`result/log-scroll.ts`）で守る。送りの配線は `components/result/use-log-scroll.ts`
 * - 出す行は止まった振りの新しい方から `LOG_VIEW_LIMIT` 件（`shownRollsOf`・#896）。上限が近い・届いている間は、
 *   書き出しの知らせの行に知らせを出す（`logNoticeOf`・`LogExport`）
 * - 「自分」に絞る（#899）のは、行と書き出しだけ。`shownRollsOf` の結果に掛ける（`isInLogScope`）。件数の知らせは全員分で決める。
 *   状態は `DiceRail` が持つ。切り替えたら一覧は先頭から
 * - 区画の名前は見出し「ログ」（`LogHeader`。1 行目は見出し・切り替え・「リセット」、2 行目は書き出し・#763・#910）。
 *   書き出し（「Markdown でコピー」「CSV で保存」。`LogExport`。持ち帰りに入れる帯は主の列の `LogTakeaway`）は見出しの行に置く（一覧の上。#763）。
 *   出す行はログの行と同じ見える行で、未公開の伏せた出目は本人の端末でも入れない（`result/export-rows.ts`）
 * - 集計（平均・中央値・最大・最小）と色の名前つきの内訳は「内訳」（`details`）で開く。ダイスが 2 個以上の行にだけ置く
 * - 「みんなに見せる」は、**自分の・伏せた・未公開の・止まった（実際の時計）**行にだけ出す。
 *   動きを減らす設定では止まる前から行が出るので、行が出ていることを条件にしない
 */
import { cutInKindOf, LOG_VIEW_LIMIT } from '@tasuki/dice-core';
import type { RollView } from '@tasuki/dice-core';
import { COLOR_NAMES, dieLabel, sidesLabel } from '../copy';
import {
  CUTIN_TITLES,
  DETAILS_SUMMARY,
  HIDDEN_VALUE,
  LOG_EMPTY,
  LOG_MINE_EMPTY,
  LOG_SCROLL_LABEL,
  SECRET_MARK,
  SECRET_ROLL_TEXT,
  TOTAL_LABEL,
  logFullText,
  logNearLimitText,
  modifierLabel,
  rollLabel,
} from '../copy-result';
import { isHiddenRoll, isInLogScope, isSettled, logNoticeOf, shownRollsOf } from '../dice-view';
import type { LogScope } from '../dice-view';
import { logExportRowsOf } from '../result/export-rows';
import { LogClear } from './result/LogClear';
import { LogExport } from './result/LogExport';
import { LogScopeToggle } from './result/LogScopeToggle';
import type { ExportStampStore } from './result/use-log-markdown';
import { useLogScroll } from './result/use-log-scroll';
import { LOG_HEADING_ID, LogHeader } from './result/LogHeader';
import { RevealControl } from './result/RevealControl';
import { RollStats } from './result/RollStats';

export { LOG_HEADING_ID };

export interface RollLogProps {
  /** 古い順（サーバーの並び）。表示は新しい順にする */
  readonly rolls: readonly RollView[];
  /** 自分の参加者 ID（他人の伏せた振りの見分けに使う） */
  readonly you: string;
  /** フレームを受け取ってからの時間（画面の時計） */
  readonly sinceReceivedMs: number;
  readonly reducedMotion: boolean;
  /** 公開・リセットを押せるか（参加中で、送信中でない） */
  readonly canOperate: boolean;
  /** 出す範囲（全員 / 自分）。作り直されない親が持つ */
  readonly scope: LogScope;
  readonly onScopeChange: (scope: LogScope) => void;
  /** 伏せた振りを公開する（`dice.reveal` を送る） */
  readonly onReveal: (rollId: string) => void;
  /** ログをリセットする（`dice.clear` を送る）。引数は消えるはずの振り */
  readonly onClear: (ids: readonly string[]) => void;
  /** 自分のリセットが通った回数（増えたら知らせる） */
  readonly cleared: number;
  /** 書き出しの文の見出しの時刻の置き場（作り直されない親が渡す。広い幅のタブと積む幅のシートで時刻を揃える・#766） */
  readonly exportStamp?: ExportStampStore | undefined;
}

function Entry({
  roll,
  isHidden,
  canReveal,
  canOperate,
  onReveal,
}: {
  roll: RollView;
  isHidden: boolean;
  canReveal: boolean;
  canOperate: boolean;
  onReveal: (rollId: string) => void;
}) {
  // 集計と印は、出目が見えている行にだけ計算して出す（他人の伏せた未公開の行には、値が誤って届いていても出さない）
  const cutIn = isHidden ? null : cutInKindOf(roll.dice);
  const rollName = isHidden ? undefined : roll.name;
  return (
    <li className="dice-entry" data-roll={roll.id} aria-label={rollLabel(roll.by.name, roll.expr, rollName)}>
      <p className="dice-entry-head">
        <strong>{roll.by.name}</strong> {rollName !== undefined && <><strong className="dice-entry-name">{rollName}</strong> </>}
        <span className="dice-entry-expr">{roll.expr}</span>
        {roll.secret && !roll.revealed && !isHidden && <span className="dice-entry-mark"> {SECRET_MARK}</span>}
        {isHidden && <span className="dice-entry-secret"> {SECRET_ROLL_TEXT}</span>}
        {cutIn !== null && <span className="dice-entry-mark"> {CUTIN_TITLES[cutIn]}</span>}
      </p>
      {isHidden ? (
        <>
          <div className="dice-entry-row" aria-hidden="true">
            <ul className="dice-entry-dice">
              {roll.dice.map((die, index) => (
                <li key={index} className="dice-entry-die dice-entry-die--hidden" data-color="hidden">
                  <span className="dice-entry-tile">{HIDDEN_VALUE}</span>
                </li>
              ))}
            </ul>
          </div>
          <p className="dice-entry-unknown" aria-hidden="true">
            {HIDDEN_VALUE}
          </p>
        </>
      ) : (
        <>
          <div className="dice-entry-row">
            <ul className="dice-entry-dice">
              {roll.dice.map((die, index) => (
                <li key={index} className="dice-entry-die" data-color={die.color}>
                  {/* 面の種類は札の枠の外（左）に置き、同じ種類が続くときは先頭にだけ出す（枠に重ねない。読み上げの名前は札が持つので、ここは見た目だけ） */}
                  {(index === 0 || roll.dice[index - 1]?.sides !== die.sides) && (
                    <small className="dice-entry-kind" aria-hidden="true">
                      {sidesLabel(die.sides)}
                    </small>
                  )}
                  <span className="dice-entry-tile" role="img" aria-label={`${dieLabel(die.sides, COLOR_NAMES[die.color])} ${die.value}`}>
                    <span className="dice-entry-value">{die.value}</span>
                  </span>
                </li>
              ))}
            </ul>
            {/* 修正値は出目の札の後ろ（合計の上に浮かせない） */}
            {roll.modifier !== 0 && <span className="dice-entry-mod">{modifierLabel(roll.modifier)}</span>}
          </div>
          <p className="dice-entry-total">
            <span className="dice-entry-total-label">{TOTAL_LABEL}</span> <span className="dice-entry-total-value">{roll.total}</span>
          </p>
          {roll.dice.length > 1 && (
            <details className="dice-entry-more">
              <summary>{DETAILS_SUMMARY}</summary>
              <p className="dice-entry-breakdown">
                {roll.dice.map((die) => `${dieLabel(die.sides, COLOR_NAMES[die.color])} ${die.value}`).join('・')}
              </p>
              <RollStats dice={roll.dice} />
            </details>
          )}
          {canReveal && <RevealControl canOperate={canOperate} onReveal={() => onReveal(roll.id)} />}
        </>
      )}
    </li>
  );
}

export function RollLog({ rolls, you, sinceReceivedMs, reducedMotion, canOperate, scope, onScopeChange, onReveal, onClear, cleared, exportStamp }: RollLogProps) {
  const shown = shownRollsOf(rolls, sinceReceivedMs, reducedMotion);
  const inScope = (roll: RollView): boolean => isInLogScope(roll, scope, you);
  const listed = shown.filter(inScope);
  // 消えるのは実際の時計で止まった振りだけ（動きを減らす設定では、転がっている振りも行に出る）
  const settledIds = rolls.filter((roll) => isSettled(roll, sinceReceivedMs)).map((roll) => roll.id);
  // 出力の行は、ログの行と同じ見える行（未公開の伏せた出目は本人の端末でも入れない。`exportRowsOf`）
  const exportRows = logExportRowsOf(rolls, sinceReceivedMs, reducedMotion, inScope);
  const notice = logNoticeOf(shown.length);
  const idleNote = notice === null ? null : notice === 'full' ? logFullText(LOG_VIEW_LIMIT) : logNearLimitText(LOG_VIEW_LIMIT);
  const { logRef, regionRef, mid, onScroll } = useLogScroll(scope);

  return (
    <section ref={logRef} className="dice-log" aria-labelledby={LOG_HEADING_ID}>
      {/* 1 行目は見出し・切り替え・リセット、2 行目は書き出し（#910）。知らせと手で選ぶ欄は、その下へ全幅で落ちる */}
      <LogHeader>
        <LogScopeToggle scope={scope} onChange={onScopeChange} />
        <LogClear canOperate={canOperate} settledIds={settledIds} onClear={onClear} />
        {/* 時刻の置き場は持ち帰りの帯（全員分）と共有する。絞った行で上書きすると帯の見出しの時刻が変わるので、絞っている間は渡さない */}
        <LogExport rows={exportRows} exportStamp={scope === 'all' ? exportStamp : undefined} idleNote={idleNote} cleared={cleared} logEmpty={shown.length === 0} />
      </LogHeader>
      <div
        ref={regionRef}
        className="dice-log-scroll"
        role="region"
        aria-label={LOG_SCROLL_LABEL}
        tabIndex={mid ? undefined : 0}
        onScroll={onScroll}
      >
        {listed.length === 0 ? (
          <p className="dice-hint ui-note">{shown.length === 0 ? LOG_EMPTY : LOG_MINE_EMPTY}</p>
        ) : (
          <ul className="dice-entries">
            {listed.map((roll) => (
              <Entry
                key={roll.id}
                roll={roll}
                isHidden={isHiddenRoll(roll, you)}
                canReveal={roll.by.id === you && roll.secret && !roll.revealed && isSettled(roll, sinceReceivedMs)}
                canOperate={canOperate}
                onReveal={onReveal}
              />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
