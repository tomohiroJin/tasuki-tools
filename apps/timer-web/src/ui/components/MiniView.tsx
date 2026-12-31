/**
 * ミニ表示（Document Picture-in-Picture・#736）。エディタの角に浮かべておく小さな窓。
 *
 * - `useTimerMiniWindow`・`MiniViewButton`: 窓の寿命（`@tasuki/web-kit/room` の `useMiniWindow`）はセッション画面の階層（タブの外）で持ち、
 *   見せ方の区画（`ViewOptions`）にはボタンだけを置く（セッション画面が外れたら窓も閉じる。タブを替えても閉じない）。
 *   **非対応のブラウザではボタンを出さない**（代わりの道を作らない・`docs/adr/0038` 追記の決定 3・timer の ADR 0013）
 * - `MiniView`: 窓の中身。`createPortal` で窓の描画先へ描く。出すのは残り時間・いまのドライバー・次の人・状態の札
 *   （急ぎ・時間切れの札・交代待ちの過ぎた時間も）だけで、判断は `glanceOf` に任せる（セッション画面と同じ規則。写しを持たない）。
 *   お題・共有メモ・ナビは出さない（画面共有に映っても、全員に見えている名前と時間だけ）
 *
 * 見た目は「真鍮の計器」（セッション画面の計器の縮小・#768）。窓全体を盤にし、等幅の数字を窓いっぱいに出し、数字の下に
 * 持ち時間の減りの軌道を引く。交代待ちでは残りの `00:00` を出さず、過ぎた時間（`+1:24`）を主役の大きさで出す。
 * 一時停止で字を薄くしない（札の字と形〔❚❚・点線の軌道〕で示す）。
 *
 * **押せるのは一時停止・再開とスキップだけ**（待ちの間は一時停止の場所が「待ちを終える」。休憩・時間リセット・延長は置かない。誤操作を増やさない。#768 でスキップを足した。
 * timer の ADR 0013 の追記・Proposed）。送るものはメインの画面と同じ `onPause`（PAUSE）・`onResume`（RESUME）・`onSkip`（SWITCH）で、
 * 出し分けと押せる条件もメインの画面と同じ（`isPaused || !running` なら再開、そうでなければ一時停止。スキップは `!running` で押せない）。
 * 休憩中はどれも押せない（休憩の終わりはメインの画面の覆いで行う）。
 * エージェント待ち（#938）の間は、一時停止の場所が「待ちを終える」になり、数字は待ちの経過になる
 * （timer の ADR 0013 の追記）。終わった直後は、入れ替わった「一時停止」の押下を少しの間受けない。
 *
 * 残り時間は、**窓のタイマー**（`container.ownerDocument.defaultView`）で、表示の秒が変わる境目に描き直す
 * （元のタブが裏にあると、元のページのタイマーは間引かれる。窓は表に出ている。うちわけの `MiniView` と同じ考え）。
 */
import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Pause, Play, SkipForward } from "lucide-react";
import { useMiniWindow, type MiniWindow } from "@tasuki/web-kit/room";
import type { Room, ServerClock } from "@tasuki/timer-core";
import { AGENT_WAIT_TEXT, agentWaitSince } from "../agent-wait-view.js";
import { DISPLAY_TEXT } from "../display-text.js";
import { glanceOf } from "../glance-view.js";
import { MINI_TEXT } from "../mini-text.js";
import { usePressGuard } from "../use-press-guard.js";

/** 窓の描画先のクラス名（窓の中の見た目は `styles/mini.css` の `.timer-mini-root`） */
const MINI_ROOT_CLASS_NAME = "timer-mini-root";
const MS_PER_SEC = 1000;
/** 境目より少し後に描き直す（タイマーの早まりで、同じ秒をもう一度描かない） */
const MARGIN_MS = 5;

export interface MiniViewProps {
  /** 窓の中の描画先（`useMiniWindow` が置く） */
  readonly container: HTMLElement;
  readonly room: Room;
  /** サーバー時刻との差（セッション画面と同じ値） */
  readonly clockOffset: number;
  /** スキップ（SWITCH。メインの画面の［スキップ］と同じ） */
  readonly onSkip: () => void;
  readonly onPause: () => void;
  readonly onResume: () => void;
  /** エージェント待ちを終える（#938） */
  readonly onEndAgentWait?: (() => void) | undefined;
}

/**
 * timer のミニ表示の窓。**セッション画面の階層（タブの外）で呼ぶ。**
 * 選ばれていないタブの中身は外れるので、タブの中で呼ぶと、タブを替えただけで窓が閉じる（敵対的レビュー・#736）。
 */
export function useTimerMiniWindow(): MiniWindow {
  return useMiniWindow({ rootClassName: MINI_ROOT_CLASS_NAME });
}

/** 見せ方の区画に置く「ミニ表示で出す／閉じる」。非対応のブラウザでは何も描かない。窓の中身は `MiniView` をタブの外で描く。 */
export function MiniViewButton({ mini }: { readonly mini: MiniWindow }) {
  if (!mini.supported) return null;
  const open = mini.container !== null;
  return (
    <button type="button" className="ui-button ui-button--secondary" onClick={() => (open ? mini.close() : void mini.open())}>
      {open ? MINI_TEXT.close : MINI_TEXT.open}
    </button>
  );
}

export function MiniView({ container, ...body }: MiniViewProps) {
  return createPortal(<MiniBody container={container} {...body} />, container);
}

/** 次に表示の秒（残りは切り上げ・過ぎた時間は切り捨て。どちらも同じ境目）が変わるまでの ms（1〜1000）。 */
function msToNextSecond(clock: ServerClock, now: number, clockOffset: number): number {
  const msLeft = clock.secondsLeftAtAnchor * MS_PER_SEC - (now + clockOffset - clock.anchorServerTime);
  const rest = ((msLeft % MS_PER_SEC) + MS_PER_SEC) % MS_PER_SEC;
  return rest === 0 ? MS_PER_SEC : rest;
}

function MiniBody({ container, room, clockOffset, onSkip, onPause, onResume, onEndAgentWait }: MiniViewProps) {
  const [, setTick] = useState(0);
  const now = Date.now();
  const g = glanceOf(room, now, clockOffset);
  const running = room.clock.running;
  const isPaused = room.session.isPaused;
  const onBreak = g.state === "break";
  // 交代待ちとエージェント待ちでは、残りの代わりに、過ぎた時間（+1:24）・待ちの経過を主役にする
  const waitSince = agentWaitSince(room);
  const sinceText = g.overtimeText ?? g.agentWaitText;
  const sinceHeading = g.overtimeText !== null ? DISPLAY_TEXT.overtime : DISPLAY_TEXT.agentWait;
  const bigText = sinceText ?? g.remainingText;
  const guardPress = usePressGuard(waitSince !== null);

  useEffect(() => {
    if (!running && waitSince === null) return;
    // 窓のタイマーを使う（元のページが裏でも、窓は表に出ている）。次に表示の秒が変わる境目まで待つ
    const win = container.ownerDocument.defaultView ?? window;
    const delay =
      waitSince === null
        ? msToNextSecond(room.clock, Date.now(), clockOffset)
        : MS_PER_SEC - (Math.max(0, Date.now() + clockOffset - waitSince) % MS_PER_SEC);
    const id = win.setTimeout(() => setTick((n) => n + 1), delay + MARGIN_MS);
    return () => win.clearTimeout(id);
    // 描くたびに（`tick` が進むたびに・写しが届くたびに）次の境目を組み直す
  });

  return (
    <section
      className="timer-mini"
      aria-label={MINI_TEXT.region}
      data-state={g.state}
      data-urgent={g.urgent ? "" : undefined}
      data-timeup={g.timeUp ? "" : undefined}
      data-over={g.overtimeText !== null ? "" : undefined}
    >
      <p className="timer-mini-state">
        <span className="timer-mini-glyph" aria-hidden="true" />
        <span className="timer-mini-state-label" data-testid="mini-state">
          {g.stateLabel}
        </span>
        {g.urgentLabel !== null && <span className="timer-mini-urgent">{g.urgentLabel}</span>}
      </p>
      <div className="timer-mini-timebox">
        <p
          className="timer-mini-remaining tabular"
          role="timer"
          aria-live="off"
          data-length={bigText.length}
          data-urgent={g.urgent ? "" : undefined}
          data-paused={g.state === "paused" ? "" : undefined}
        >
          {sinceText !== null ? (
            <>
              <span className="ui-visually-hidden">{sinceHeading} </span>
              <span data-testid={g.overtimeText !== null ? "mini-overtime" : "mini-agent-wait"}>{sinceText}</span>
            </>
          ) : (
            <>
              <span className="ui-visually-hidden">{DISPLAY_TEXT.remaining} </span>
              {g.remainingText}
            </>
          )}
        </p>
        {/* 数字の下の 1 行（どちらも同じ高さ）。交代待ちは目に見える添え書き（読み上げは role=timer の前置きが持つので aria-hidden）、それ以外は持ち時間の軌道（装飾） */}
        <div className="timer-mini-under">
          {sinceText !== null ? (
            <p className="timer-mini-since" aria-hidden="true">
              {sinceHeading}
            </p>
          ) : (
            <div className="timer-mini-rail" aria-hidden="true">
              <span style={{ width: `${g.remainingRatio * 100}%` }} />
            </div>
          )}
        </div>
      </div>
      <dl className="timer-mini-people">
        <div className="timer-mini-person">
          <dt className="timer-mini-person-label">{DISPLAY_TEXT.driver}</dt>
          <dd className="timer-mini-person-name" data-testid="mini-driver">
            {g.driver}
          </dd>
        </div>
        <div className="timer-mini-person timer-mini-person-next">
          <dt className="timer-mini-person-label">{DISPLAY_TEXT.next}</dt>
          <dd className="timer-mini-person-name" data-testid="mini-next">
            {g.next}
          </dd>
        </div>
      </dl>
      <div className="timer-mini-actions">
        {waitSince !== null ? (
          <button type="button" className="ui-button timer-mini-button" onClick={guardPress(onEndAgentWait)}>
            {AGENT_WAIT_TEXT.endButton}
          </button>
        ) : isPaused || !running ? (
          <button type="button" className="ui-button timer-mini-button" onClick={guardPress(onResume)} disabled={!isPaused || onBreak}>
            <Play className="timer-mini-icon" aria-hidden="true" />
            {MINI_TEXT.resume}
          </button>
        ) : (
          <button type="button" className="ui-button timer-mini-button" onClick={guardPress(onPause)} disabled={onBreak}>
            <Pause className="timer-mini-icon" aria-hidden="true" />
            {MINI_TEXT.pause}
          </button>
        )}
        <button type="button" className="ui-button ui-button--secondary timer-mini-button" onClick={onSkip} disabled={!running || onBreak}>
          <SkipForward className="timer-mini-icon" aria-hidden="true" />
          {MINI_TEXT.skip}
        </button>
      </div>
    </section>
  );
}
