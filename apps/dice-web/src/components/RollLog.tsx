/**
 * 振りのログ（#725・#769 で組み直し）。新しい順。名前・式 → 出目の札（面の種類・色の縁つき）→ 右に合計。
 *
 * - **行は、その振りが止まってから出す**（設計 §4.3。`isSettled`）。転がっている間は行そのものを出さない
 *   （転がっていることは盤が示す）。動きを減らす設定では受け取った直後から出す。
 *   出す行が 1 つも無いときは、空のときの文言を出す
 * - 他人の伏せた未公開の振りは「伏せて振った」と式だけ（札と合計は「？」の飾り）。出目も合計も DOM に作らない。
 *   判定は `isHiddenRoll`（`total` が無い・または他人の伏せた未公開の振り。誤って値が載っていても出さない）
 * - **ログは自分の領域の中でスクロールする**（画面全体を伸ばさない）。名前がちょうど「ログ」の region は外側の区画の 1 つだけで、
 *   スクロールの領域は別の名前（`LOG_SCROLL_LABEL`）でキーボードから動かせる。読んでいる位置は、
 *   見えている先頭の行の id と位置（錨。`result/log-scroll.ts`）で守る
 * - 区画の名前は見えない見出し「ログ」か、置かれた枠（タブのパネル・シート）の見出し（`labelledBy`）。
 *   書き出し（「持ち帰りに入れる」「Markdown でコピー」「CSV で保存」。`LogExport`）は一覧の下（見出しの行に置かない）。
 *   出す行はログの行と同じ見える行で、未公開の伏せた出目は本人の端末でも入れない（`result/export-rows.ts`）
 * - 集計（平均・中央値・最大・最小）と色の名前つきの内訳は「内訳」（`details`）で開く。ダイスが 2 個以上の行にだけ置く
 * - 「みんなに見せる」は、**自分の・伏せた・未公開の・止まった（実際の時計）**行にだけ出す。
 *   動きを減らす設定では止まる前から行が出るので、行が出ていることを条件にしない
 */
import { useEffect, useLayoutEffect, useRef } from 'react';
import { cutInKindOf } from '@tasuki/dice-core';
import type { RollView } from '@tasuki/dice-core';
import type { TakeawayPort } from '@tasuki/web-kit/room';
import { COLOR_NAMES, dieLabel, sidesLabel } from '../copy';
import {
  CUTIN_TITLES,
  DETAILS_SUMMARY,
  HIDDEN_VALUE,
  LOG_EMPTY,
  LOG_HEADING,
  LOG_SCROLL_LABEL,
  SECRET_MARK,
  SECRET_ROLL_TEXT,
  TOTAL_LABEL,
  modifierLabel,
  rollLabel,
} from '../copy-result';
import { isHiddenRoll, isSettled, shownRollsOf } from '../dice-view';
import { anchorOf, restoreScrollTop } from '../result/log-scroll';
import type { LogAnchor, LogRowBox } from '../result/log-scroll';
import { exportRowsOf } from '../result/export-rows';
import { LogExport } from './result/LogExport';
import { RevealControl } from './result/RevealControl';
import { RollStats } from './result/RollStats';

/** 区画の名前になる見えない見出しの id（`labelledBy` を渡さないとき） */
export const LOG_HEADING_ID = 'dice-log-heading';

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
  /**
   * 区画の名前にする見出しの id。置かれた枠（タブのパネル・シート）に「ログ」の見出しがあるときに渡す。
   * 渡さなければ、この部品が見えない見出し「ログ」を持つ
   */
  readonly labelledBy?: string | undefined;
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

/** 領域の中の各行の位置（領域の中身の上端から。スクロール量に依らない `offsetTop`・`offsetHeight`） */
function measureRows(region: HTMLElement): LogRowBox[] {
  return [...region.querySelectorAll<HTMLElement>('[data-roll]')].map((el) => ({
    id: el.dataset.roll ?? '',
    top: el.offsetTop,
    height: el.offsetHeight,
  }));
}

/**
 * 続きが下にあるか（領域の下端に隠れた行があるか）を `data-more-below` に書く。CSS が下端を薄く消し、行が半分で切れたまま見えない形にする
 * （#769 レビュー 2 回目 4）。DOM を直接書くのは、スクロールのたびに描き直さないため
 */
function markMoreBelow(region: HTMLElement): void {
  const more = region.scrollTop + region.clientHeight < region.scrollHeight - 1;
  region.dataset.moreBelow = more ? 'true' : 'false';
}

export function RollLog({ rolls, you, sinceReceivedMs, reducedMotion, canOperate, onReveal, takeaway, labelledBy }: RollLogProps) {
  const shown = shownRollsOf(rolls, sinceReceivedMs, reducedMotion);
  // 出力の行は、ログの行と同じ見える行（未公開の伏せた出目は本人の端末でも入れない。`exportRowsOf`）
  const exportRows = exportRowsOf(rolls, (roll) => reducedMotion || isSettled(roll, sinceReceivedMs));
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
    markMoreBelow(region);
  });

  // 領域の大きさが変わったとき（幅・高さ・字の大きさ）も、続きの有無を取り直す
  useEffect(() => {
    const region = regionRef.current;
    if (region === null || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => markMoreBelow(region));
    observer.observe(region);
    return () => observer.disconnect();
  }, []);

  return (
    <section className="dice-log" aria-labelledby={labelledBy ?? LOG_HEADING_ID}>
      {labelledBy === undefined && (
        <h2 id={LOG_HEADING_ID} className="ui-visually-hidden">
          {LOG_HEADING}
        </h2>
      )}
      <div
        ref={regionRef}
        className="dice-log-scroll"
        role="region"
        aria-label={LOG_SCROLL_LABEL}
        tabIndex={0}
        onScroll={(event) => {
          anchorRef.current = anchorOf(measureRows(event.currentTarget), event.currentTarget.scrollTop);
          markMoreBelow(event.currentTarget);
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
      <LogExport rows={exportRows} takeaway={takeaway} />
    </section>
  );
}
