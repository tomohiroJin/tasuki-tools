/**
 * 映す画面（`/timer/?room=CODE&view=display`・#736）。会議室のモニターや画面共有の脇に置く、読むだけの画面。
 *
 * 出すのは残り時間（大）・いまのドライバー・次の人・状態の札（時間切れ・一時停止・交代待ち・進行中のどれか 1 つ）・補助の印（残りわずか）・交代待ちの過ぎた時間だけで、
 * 判断は `glance-view.ts` の `glanceOf` に任せる（セッション画面と同じ規則。写しを持たない）。
 *
 * 見た目は「象牙の札」（#768）。緑の卓の上に象牙の札を 3 枚並べる（大きな札に残り時間・横の 2 枚にいまのドライバー〔王冠〕と次の人）。
 * 明るい地に暗い字なので、プロジェクターで黒が浮いても読める。交代待ちでは残りの `00:00` を出さず、過ぎた時間を主役にする。
 * 一時停止は札の上端に伏せ札の帯を掛ける（字を薄くしない）。札の飾り（スート・王冠・伏せ札の帯）と、数字の桁の見た目はすべて `aria-hidden`（読み上げは 1 つの文字列）。
 * 名前は長さに依らず札の高さを動かさず、字の大きさは名前の幅（`name-fit.ts`）と札の幅・高さから CSS が決める。接続の行は画面の下の流れの中に置く（札に重ねない）。
 * 札は「器」（`.timer-display-stage`）の中に並べ、札・数字・名前の大きさはすべて器の幅・高さから連続に決める（`display.css`。#768 のレビュー 3 の作り替え）。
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
import { Pause } from "lucide-react";
import type { Room } from "@tasuki/timer-core";
import type { StatusStripState } from "./connection-status.js";
import { DISPLAY_TEXT } from "./display-text.js";
import { hubRoomPath } from "./entry.js";
import { agentWaitSince } from "./agent-wait-view.js";
import { glanceOf } from "./glance-view.js";
import { nameExtent } from "./name-fit.js";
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
      {renderContent()}
      <ConnectionLine status={connectionStatus} hidden={needsJoin || sessionLost} />
    </main>
  );

  function renderContent() {
    if (needsJoin) {
      return (
        <>
          <DisplayTop />
          <div className="timer-display-notice">
            <p className="timer-display-message">{DISPLAY_TEXT.needsJoin}</p>
            <a className="ui-button ui-button--secondary" href={hubRoomPath(code)}>
              {DISPLAY_TEXT.joinLink}
            </a>
          </div>
        </>
      );
    }
    if (sessionLost) return <Message text={DISPLAY_TEXT.roomGone} />;
    if (mode === null || room === null) return <Message text={DISPLAY_TEXT.loading} />;
    if (mode === "lobby") return <Message text={DISPLAY_TEXT.lobby} />;
    if (mode === "celebration") return <Message text={DISPLAY_TEXT.ended} />;
    return <DisplayBody room={room} clockOffset={clockOffset} />;
  }
}

/** 上の行（題字と、あれば状態の札）。折り返しても重ならないよう、1 つの flex の行にまとめる */
function DisplayTop({ children }: { children?: React.ReactNode }) {
  return (
    <div className="timer-display-top">
      <h1 className="timer-display-title">{ROOM_HEADING}</h1>
      {children}
    </div>
  );
}

/** 札の無い場面（ロビー・まとめ・読み込み中など）の 1 行 */
function Message({ text }: { text: string }) {
  return (
    <>
      <DisplayTop />
      <p className="timer-display-message">{text}</p>
    </>
  );
}

/**
 * 接続が切れている・表示が古いかもしれない間の 1 行。画面の下の行（流れの中）に置き、札に重ならない。
 * つながっている間は字を出さないが、行（空の `role="status"`）は残す（出入りで札が動かない・変化が読み上げに届く）。
 */
function ConnectionLine({ status, hidden }: { status: StatusStripState; hidden: boolean }) {
  if (hidden) return null;
  const text = status === "reconnecting" ? DISPLAY_TEXT.reconnecting : status === "stale" ? DISPLAY_TEXT.stale : "";
  return (
    <p className="timer-display-connection" role="status">
      {text}
    </p>
  );
}

/**
 * 数字・コロン・符号を、桁ごとに固定幅の箱へ入れる（見た目だけ。`aria-hidden`）。Fraunces は桁の幅が揃わず（tnum を持たない）、
 * 秒が変わるたびに字が動くため。読み上げは、呼び出し側が 1 つの文字列（`ui-visually-hidden`）で持つ（1 桁ずつ区切って読まれない）。
 */
function FixedGlyphs({ text }: { text: string }) {
  return (
    <>
      {[...text].map((ch, i) => (
        <span key={i} className="timer-display-glyph" data-kind={ch === ":" ? "colon" : /\d/.test(ch) ? "digit" : "sign"}>
          {ch}
        </span>
      ))}
    </>
  );
}

/**
 * 人の札の名前。名前の幅（全体 `--tw`・いちばん長い単語 `--lw`。字の幅 em）を渡し、字の大きさは CSS が札の幅・高さから決める
 * （入る限り大きく。`display.css`）。札の高さは名前の長さに依らず一定。読み上げ・`title` には全文。
 */
function PersonName({ name, testId }: { name: string; testId: string }) {
  const { total, longest } = nameExtent(name);
  return (
    <dd className="timer-display-person-name" data-testid={testId} style={{ "--tw": total, "--lw": longest } as React.CSSProperties}>
      <span className="timer-display-person-name-text" title={name}>
        {name}
      </span>
    </dd>
  );
}

/** 札の角のスート（飾り）。Fraunces の字面に ♠ が無いので、図で描く */
function SpadeMark() {
  return (
    <svg className="timer-display-pip-mark" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 2C9 7 4 9.5 4 13.5a4 4 0 0 0 6.5 3.1c-.2 1.6-.9 3.2-2.5 4.9h8c-1.6-1.7-2.3-3.3-2.5-4.9A4 4 0 0 0 20 13.5C20 9.5 15 7 12 2z" />
    </svg>
  );
}

function CrownMark() {
  return (
    <svg className="timer-display-crown" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3 18h18l-1.5-10-4.5 4-3-6-3 6-4.5-4z" />
    </svg>
  );
}

function DisplayBody({ room, clockOffset }: { room: Room; clockOffset: number }) {
  // 走っている間だけ時刻を進める（交代待ちの過ぎた時間も、時計が走っている間に増える）
  // エージェント待ち（#938）の間は時計が止まるが、経過を数えるので時刻を進める
  const waitSince = agentWaitSince(room);
  const now = useNowTick(room.clock.running || waitSince !== null, waitSince ?? room.clock.anchorServerTime, RUNNING_TICK_MS);
  const g = glanceOf(room, now, clockOffset);
  // 交代待ちとエージェント待ちでは、残りの代わりに、過ぎた時間（+1:24）・待ちの経過を主役にする
  const bigText = g.overtimeText ?? g.agentWaitText ?? g.remainingText;
  const overtime = g.overtimeText !== null;
  const agentWait = g.agentWaitText !== null;
  const heading = overtime ? DISPLAY_TEXT.overtime : agentWait ? DISPLAY_TEXT.agentWait : DISPLAY_TEXT.remaining;
  return (
    // 上の行と器を 1 つのまとまり（`.timer-display-group`）にし、縦長で余る高さはまとまりの上下へ空ける（題字が札から離れない。#768 のレビュー 7）
    <div className="timer-display-group">
      <DisplayTop>
        {/* 状態の札は 1 つだけ（時間切れ・一時停止・交代待ち・進行中のどれか）。残りわずかは、札の中の補助の印 */}
        <p className="timer-display-badges">
          <span className="timer-display-badge" data-state={g.state} data-timeup={g.timeUp ? "" : undefined}>
            {g.stateLabel}
          </span>
        </p>
      </DisplayTop>
      {/* 札を並べる所（器）。大きさはすべてこの器の幅・高さから連続に決める（`display.css`。縦横比の境目で数字が跳ばない） */}
      <div className="timer-display-stage">
        <div className="timer-display-table">
          <section
            className="timer-display-body timer-display-card"
            aria-label={heading}
            data-state={g.state}
            data-urgent={g.urgent ? "" : undefined}
            data-over={overtime ? "" : undefined}
          >
            {g.state === "paused" && (
              <p className="timer-display-strip" aria-hidden="true" data-label={g.stateLabel}>
                <Pause className="timer-display-strip-icon" />
              </p>
            )}
            <span className="timer-display-pip timer-display-pip-start" aria-hidden="true">
              <SpadeMark />
            </span>
            <span className="timer-display-pip timer-display-pip-end" aria-hidden="true">
              <SpadeMark />
            </span>
            {/* 数字の上の 1 行（常に 1 行ぶんの高さを持つ。字が出入りしても数字が動かない）。交代待ちは「交代の時刻から」、急ぎは「残りわずか」 */}
            <p className="timer-display-overlabel" aria-hidden={overtime || agentWait ? "true" : undefined}>
              {overtime || agentWait ? heading : (g.urgentLabel ?? "")}
            </p>
            {/* 読み上げは 1 つの文字列（桁は `aria-hidden` の見た目だけ）。軌道（持ち時間の減り・装飾）は疑似要素が `--ratio` で描く */}
            <p
              className="timer-display-remaining"
              role="timer"
              aria-live="off"
              data-length={bigText.length}
              data-urgent={g.urgent ? "" : undefined}
              data-paused={g.state === "paused" ? "" : undefined}
              style={{ "--ratio": g.remainingRatio } as React.CSSProperties}
            >
              <span className="ui-visually-hidden">{`${heading} ${bigText}`}</span>
              <span
                className="timer-display-digits"
                aria-hidden="true"
                data-testid={overtime ? "display-overtime" : agentWait ? "display-agent-wait" : undefined}
              >
                <FixedGlyphs text={bigText} />
              </span>
            </p>
          </section>
          <dl className="timer-display-people">
            <div className="timer-display-person timer-display-card">
              <dt className="timer-display-person-label">
                <span aria-hidden="true">
                  <CrownMark />
                </span>
                {DISPLAY_TEXT.driver}
              </dt>
              <PersonName name={g.driver} testId="display-driver" />
            </div>
            <div className="timer-display-person timer-display-card timer-display-person-next">
              <dt className="timer-display-person-label">{DISPLAY_TEXT.next}</dt>
              <PersonName name={g.next} testId="display-next" />
            </div>
          </dl>
        </div>
      </div>
    </div>
  );
}
