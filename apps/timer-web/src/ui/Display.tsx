/**
 * 映す画面（`/timer/?room=CODE&view=display`・#736）。会議室のモニターや画面共有の脇に置く、読むだけの画面。
 *
 * 出すのは残り時間（大）・いまのドライバー・次の人・状態の札・急ぎの札・交代待ちの過ぎた時間だけで、
 * 判断は `glance-view.ts` の `glanceOf` に任せる（セッション画面と同じ規則。写しを持たない）。
 *
 * - **押せる部品を置かない**（取り違えて操作しない）。例外は、端末に同一性が無いときの玄関へのリンクだけ
 * - **操作のフレームを送らない**。props に操作の関数を受け取らない（送れる口を持たない）
 * - **音・通知を鳴らさない**。知らせのフック（交代・休憩・予告音・時間切れ）を持つ `Session` を使わない
 * - 状態は色だけに頼らない（札の文字・「残りわずか」の文字）。残り時間は `role="timer"`・`aria-live="off"`
 *   （秒ごとの読み上げで支援技術を埋めない。セッション画面の計器と同じ）
 *
 * 入り方は通常のルームの画面と同じ（`useTimerSync` の resume。名簿には普通の参加者として載る）。
 */
import React from "react";
import type { Room } from "@tasuki/timer-core";
import type { StatusStripState } from "./connection-status.js";
import { DISPLAY_TEXT } from "./display-text.js";
import { hubRoomPath } from "./entry.js";
import { glanceOf } from "./glance-view.js";
import { ROOM_HEADING } from "./room-heading.js";
import type { Screen } from "./screen.js";
import { RUNNING_TICK_MS, useNowTick } from "./use-now-tick.js";

export interface DisplayProps {
  /** URL で開いたルームのコード（同一性が無いときの玄関へのリンクに使う） */
  readonly code: string;
  /** 端末に同一性が無い（玄関へは自動で送らず、案内とリンクを出す） */
  readonly needsJoin: boolean;
  /** ルームの画面（サーバーの段階に追従する。まだ決まらなければ null） */
  readonly mode: Screen | null;
  readonly room: Room | null;
  readonly sessionLost: boolean;
  /** 接続の状態（`deriveConnectionStatus` の結果） */
  readonly connectionStatus: StatusStripState;
  /** サーバー時刻との差 */
  readonly clockOffset: number;
}

export function Display({ code, needsJoin, mode, room, sessionLost, connectionStatus, clockOffset }: DisplayProps) {
  return (
    <main className="timer-display">
      <h1 className="timer-display-title">{ROOM_HEADING}</h1>
      {renderContent()}
      <ConnectionLine status={connectionStatus} hidden={needsJoin || sessionLost} />
    </main>
  );

  function renderContent() {
    if (needsJoin) {
      return (
        <>
          <p className="timer-display-message">{DISPLAY_TEXT.needsJoin}</p>
          <a className="ui-button ui-button--secondary" href={hubRoomPath(code)}>
            {DISPLAY_TEXT.joinLink}
          </a>
        </>
      );
    }
    if (sessionLost) return <p className="timer-display-message">{DISPLAY_TEXT.roomGone}</p>;
    if (mode === null || room === null) return <p className="timer-display-message">{DISPLAY_TEXT.loading}</p>;
    if (mode === "lobby") return <p className="timer-display-message">{DISPLAY_TEXT.lobby}</p>;
    if (mode === "celebration") return <p className="timer-display-message">{DISPLAY_TEXT.ended}</p>;
    return <DisplayBody room={room} clockOffset={clockOffset} />;
  }
}

/** 接続が切れている・表示が古いかもしれない間だけ出す 1 行（つながっている間は出さない） */
function ConnectionLine({ status, hidden }: { status: StatusStripState; hidden: boolean }) {
  if (hidden) return null;
  const text = status === "reconnecting" ? DISPLAY_TEXT.reconnecting : status === "stale" ? DISPLAY_TEXT.stale : null;
  if (text === null) return null;
  return (
    <p className="timer-display-connection" role="status">
      {text}
    </p>
  );
}

function DisplayBody({ room, clockOffset }: { room: Room; clockOffset: number }) {
  // 走っている間だけ時刻を進める（交代待ちの過ぎた時間も、時計が走っている間に増える）
  const now = useNowTick(room.clock.running, room.clock.anchorServerTime, RUNNING_TICK_MS);
  const g = glanceOf(room, now, clockOffset);
  return (
    <section className="timer-display-body" aria-label={DISPLAY_TEXT.remaining}>
      <p className="timer-display-badges">
        <span className="timer-display-badge" data-state={g.state}>
          {g.stateLabel}
        </span>
        {g.urgentLabel !== null && (
          <span className="timer-display-badge timer-display-badge-urgent">{g.urgentLabel}</span>
        )}
      </p>
      <p
        className="timer-display-remaining tabular"
        role="timer"
        aria-live="off"
        data-urgent={g.urgent ? "" : undefined}
        data-paused={g.state === "paused" ? "" : undefined}
      >
        <span className="ui-visually-hidden">{DISPLAY_TEXT.remaining} </span>
        {g.remainingText}
      </p>
      {g.overtimeText !== null && (
        <p className="timer-display-overtime" data-testid="display-overtime">
          {DISPLAY_TEXT.overtime} <span className="tabular">{g.overtimeText}</span>
        </p>
      )}
      <dl className="timer-display-people">
        <div className="timer-display-person">
          <dt className="timer-display-person-label">{DISPLAY_TEXT.driver}</dt>
          <dd className="timer-display-person-name" data-testid="display-driver">
            {g.driver}
          </dd>
        </div>
        <div className="timer-display-person">
          <dt className="timer-display-person-label">{DISPLAY_TEXT.next}</dt>
          <dd className="timer-display-person-name" data-testid="display-next">
            {g.next}
          </dd>
        </div>
      </dl>
    </section>
  );
}
