/**
 * 振りのログ（#725）。新しい順。名前・式・各出目（色の名前つき）・修正値・合計。
 *
 * - **行は、その振りが止まってから出す**（設計 §4.3。`isSettled`）。転がっている間は行そのものを出さない
 *   （転がっていることは盤が示す）。動きを減らす設定では受け取った直後から出す。
 *   出す行が 1 つも無いときは、空のときの文言を出す
 * - 他人の伏せた未公開の振りは「伏せて振った」と式だけ。出目も合計も DOM に作らない。
 *   判定は `isHiddenRoll`（`total` が無い・または他人の伏せた未公開の振り。誤って値が載っていても出さない）
 * - **ログは自分の領域の中でスクロールする**（画面全体を伸ばさない）。名前がちょうど「ログ」の region は外側の区画の 1 つだけで、
 *   スクロールの領域は別の名前（`LOG_SCROLL_LABEL`）でキーボードから動かせる。読んでいる位置は、
 *   見えている先頭の行の id と位置（錨。`result/log-scroll.ts`）で守る
 * - 見出しの行に「Markdown でコピー」「CSV で保存」（`LogExport`）。出す行はログの行と同じ見える行で、
 *   未公開の伏せた出目は本人の端末でも入れない（`result/export-rows.ts`）
 * - 「みんなに見せる」は、**自分の・伏せた・未公開の・止まった（実際の時計）**行にだけ出す。
 *   動きを減らす設定では止まる前から行が出るので、行が出ていることを条件にしない
 */
import { useLayoutEffect, useRef } from 'react';
import { cutInKindOf } from '@tasuki/dice-core';
import type { RollView } from '@tasuki/dice-core';
import type { TakeawayPort } from '@tasuki/web-kit/room';
import { COLOR_NAMES, dieLabel } from '../copy';
import { CUTIN_TITLES, LOG_EMPTY, LOG_SCROLL_LABEL, SECRET_MARK, SECRET_ROLL_TEXT, TOTAL_LABEL, modifierLabel, rollLabel } from '../copy-result';
import { isHiddenRoll, isSettled } from '../dice-view';
import { anchorOf, restoreScrollTop } from '../result/log-scroll';
import type { LogAnchor, LogRowBox } from '../result/log-scroll';
import { exportRowsOf } from '../result/export-rows';
import { LOG_HEADING_ID, LogHeader } from './result/LogHeader';
import { LogExport } from './result/LogExport';
import { RevealControl } from './result/RevealControl';
import { RollStats } from './result/RollStats';

export interface RollLogProps {
  /** 古い順（サーバーの並び）。表示は新しい順にする */
  readonly rolls: readonly RollView[];
  /** 自分の参加者 ID（他人の伏せた振りの見分けに使う） */
  readonly you: string;
  /** フレームを受け取ってからの時間（画面の時計） */
  readonly sinceReceivedMs: number;
  readonly reducedMotion: boolean;
  /** 公開を押せるか（参加中で、送信中でない） */
  readonly canOperate: boolean;
  /** 伏せた振りを公開する（`dice.reveal` を送る） */
  readonly onReveal: (rollId: string) => void;
  /** 持ち帰りに入れる口（#741）。渡さなければ置かない */
  readonly takeaway?: TakeawayPort | undefined;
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
          {canReveal && <RevealControl canOperate={canOperate} onReveal={() => onReveal(roll.id)} />}
        </>
      )}
    </li>
  );
}

/** 領域の中の各行の位置（領域の中身の上端から。スクロール量に依らない `offsetTop`・`offsetHeight`） */
function measureRows(region: HTMLElement): LogRowBox[] {
  return [...region.querySelectorAll<HTMLElement>('[data-roll]')].map((el) => ({
    id: el.dataset.roll ?? '',
    top: el.offsetTop,
    height: el.offsetHeight,
  }));
}

export function RollLog({ rolls, you, sinceReceivedMs, reducedMotion, canOperate, onReveal, takeaway }: RollLogProps) {
  const isShown = (roll: RollView): boolean => reducedMotion || isSettled(roll, sinceReceivedMs);
  const shown = [...rolls].reverse().filter(isShown);
  // 出力の行は、ログの行と同じ見える行（未公開の伏せた出目は本人の端末でも入れない。`exportRowsOf`）
  const exportRows = exportRowsOf(rolls, isShown);
  const regionRef = useRef<HTMLDivElement>(null);
  /** 前の描画の終わり（またはスクロール）で覚えた、見えている先頭の行 */
  const anchorRef = useRef<LogAnchor | null>(null);

  // 描画のたびに、行が足された・高さが変わった後の位置を錨で戻し、次のための錨を取り直す。
  // Safari はスクロールの錨を持たないので自分で持つ（ブラウザの錨は CSS の `overflow-anchor: none` で切って 1 つにする）
  useLayoutEffect(() => {
    const region = regionRef.current;
    if (region === null) return;
    const rows = measureRows(region);
    const next = restoreScrollTop(anchorRef.current, rows);
    if (Math.abs(region.scrollTop - next) >= 1) region.scrollTop = next;
    anchorRef.current = anchorOf(rows, region.scrollTop);
  });

  return (
    <section className="dice-log ui-stack" aria-labelledby={LOG_HEADING_ID}>
      <LogHeader>
        <LogExport rows={exportRows} takeaway={takeaway} />
      </LogHeader>
      <div
        ref={regionRef}
        className="dice-log-scroll"
        role="region"
        aria-label={LOG_SCROLL_LABEL}
        tabIndex={0}
        onScroll={(event) => {
          anchorRef.current = anchorOf(measureRows(event.currentTarget), event.currentTarget.scrollTop);
        }}
      >
        {shown.length === 0 ? (
          <p className="dice-hint ui-note">{LOG_EMPTY}</p>
        ) : (
          <ul className="dice-entries">
            {shown.map((roll) => (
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
