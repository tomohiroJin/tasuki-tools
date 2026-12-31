/**
 * evolve 関数 — DomainEvent を適用して集約を更新する純粋関数
 * 要件（`docs/plans/tdd-mob-pro-timer/spec.md`）: FR-003, FR-007, FR-008
 */

import type { Aggregate, BreakMark, RandomRotation, TimerConfig, RotationEntry, ServerClock } from "./aggregate.js";
import {
  INITIAL_BREAK_STATE,
  freshRandomRotation,
  isAgentWaiting,
  initialAggregateInSeconds,
  isCurrentIndexFor,
  isPermutation,
  isOnBreak,
  isSeatIndex,
  rotationEntryId,
  sessionHasStarted,
} from "./aggregate.js";
import { driverSwitchedEvent } from "./driver-switch.js";
import type { DomainEvent } from "./events.js";
import { overtimeSeconds } from "./extension.js";
import { applyExtension, clearOvertime, closeTurn, settleOvertime, withOvertime } from "./extension-turn.js";

/**
 * 走行中の clock を「現在の残量で停止（凍結）」した状態にする純粋ヘルパ（F1/F2・v2.3）。
 * secondsLeft は停止中 secondsLeftAtAnchor をそのまま返すため、停止時点の残量を焼き付ける。
 * 既に停止中なら時間は再計算しない（一時停止→休憩 等の二重停止で、止まっていた壁時計時間を
 * 誤って差し引かないため）。冪等。
 */
function freezeRunningClock(clock: ServerClock, now: number): ServerClock {
  if (!clock.running) {
    return { ...clock, running: false, runningSince: null };
  }
  const addedMs = clock.runningSince !== null ? now - clock.runningSince : 0;
  const elapsedSinceAnchor = (now - clock.anchorServerTime) / 1000;
  const frozen = Math.max(0, clock.secondsLeftAtAnchor - elapsedSinceAnchor);
  return {
    // 「交代を待つ」で時間切れのあとも走っている時計は、過ぎた時間も焼き付ける（#742）
    ...withOvertime(clock, overtimeSeconds(clock, now)),
    running: false,
    secondsLeftAtAnchor: frozen,
    anchorServerTime: now,
    accumulatedElapsedMs: clock.accumulatedElapsedMs + addedMs,
    runningSince: null,
  };
}

/**
 * イベントを集約に適用し、新しい集約を返す純粋関数
 * 全域関数（全イベント型を処理）
 *
 * **前提を満たさないイベントは黙って無視する（集約をそのまま返す。#376）。** 範囲外の添字・順列でない
 * 並べ替え・空の輪への交代がそれに当たる。evolve は純粋でログを持たないので知らせる手段が無く、
 * 拒否は decide の仕事である。decide と evolve は同じ述語（`aggregate.ts` の `isSeatIndex` /
 * `isPermutation`）で判定するので、decide が通したイベントを evolve が無視することはない。
 *
 * **休憩中（`session.break.since !== null`）の `SessionPaused`・`SessionResumed`・`DriverTimerReset`・
 * `DriverSwitched` も同じく無視する（#402）。** どれも時計を走らせる／一時停止を立てるので、通すと
 * 「走っている時計は休憩中でない」「休憩中は一時停止でない」が崩れる。decide は休憩中にこれらを出さない
 * ので製品の経路は変わらない。 * evolve を直に当てる性質テストで、この 2 つの不変条件を evolve 単体で成り立たせる。
 *
 * **エージェント待ち（#938）の間も同じく無視する**（加えて `SessionStarted` も）。待ちは時計を止めた状態である。
 */
// 第3引数は呼び出し側の「この適用の時刻」を表すが、各イベントは自身に now を持つため
// 分岐側では event.now を使う。引数はイベントを持たない将来の適用や呼び出し規約の
// 一貫性のために残す（全呼び出し箇所が渡している）。
export function evolve(agg: Aggregate, event: DomainEvent, _now: number): Aggregate {
  return stopWithoutDriver(evolveByType(agg, event), event.now);
}

/**
 * 輪が空なのに時計が走っていたら止め、一時停止として表す（#376）。担当の居ない輪でタイマーを回さない。
 *
 * 表現は `SessionPaused` と同じ（残量を凍結し `isPaused: true`）。画面の再開ボタンは
 * `isPaused` のときだけ押せるので、席を足し直した後に「再開」で走り出せる。
 * **止まっている時計には触らない。** 休憩は isPaused を使わずに時計を止める（`evolveBreakStarted`）。
 * 休憩中かどうかは集約の `session.break.since` が持つ。止まっている時計に触らないので、休憩中や開始前に
 * 輪が空になっても一時停止は立たず、席を足し直せば `BreakEnded`・`START` で走り出せる。
 * 出口の 1 か所に置くのは、空の輪に後から届く `SessionStarted`・`SessionResumed`・`BreakEnded`・
 * `DriverTimerReset`・`SessionReset` もそれぞれ時計を走らせるからである。
 * `decide` は最後の 1 人の member.remove を拒むので、通常の経路からは届かない。
 */
function stopWithoutDriver(agg: Aggregate, now: number): Aggregate {
  if (agg.session.rotation.length > 0 || !agg.clock.running) return agg;
  return {
    session: { ...agg.session, isPaused: true },
    clock: freezeRunningClock(agg.clock, now),
  };
}

/**
 * イベントが運ぶランダム交代の袋を集約へ写す（#660）。
 * **集約がランダム交代のときだけ写す。** 輪の順の集約に袋を載せたイベントが届いても、モードは変えない
 * （モードを変えるのは `ConfigSet` だけ）。
 */
function withRandomRotation(agg: Aggregate, randomRotation: RandomRotation | undefined): Aggregate {
  if (randomRotation === undefined || agg.session.randomRotation === null) return agg;
  return { ...agg, session: { ...agg.session, randomRotation } };
}

/** 休憩中かエージェント待ちで、時計を止めたまま持っているか。この間は時計を動かすイベントを無視する */
function holdsClock(session: Aggregate["session"]): boolean {
  return isOnBreak(session) || isAgentWaiting(session);
}

function evolveByType(agg: Aggregate, event: DomainEvent): Aggregate {
  switch (event.type) {
    case "SessionStarted":
      if (isAgentWaiting(agg.session)) return agg;
      return withRandomRotation(evolveSessionStarted(agg, event.now), event.randomRotation);

    case "DriverSwitched": {
      if (holdsClock(agg.session)) return agg;
      const switched = evolveDriverSwitched(agg, event.nextIndex, event.now);
      // 袋を進めるのは運転者が替わったときだけ（範囲外の添字・同じ席への交代では、イベントの袋を使わない。#660）
      return switched.session.currentIndex === agg.session.currentIndex
        ? switched
        : withRandomRotation(switched, event.randomRotation);
    }

    case "SessionPaused":
      if (holdsClock(agg.session)) return agg;
      return evolveSessionPaused(agg, event.now);

    case "SessionResumed":
      if (holdsClock(agg.session)) return agg;
      return evolveSessionResumed(agg, event.now);

    case "SessionReset": {
      // F3(v2.3 #3): リセットは「最初から再スタート（走行）」にする。
      // 旧仕様は initialAggregate をそのまま返し running=false だったため、
      // リセット後に開始できず詰む不具合があった。走行状態でアンカーし直す。
      // リセットは並び順を保ったまま最初から走り直す。rotation は参加者IDの配列なので
      // config（表示名の一覧）からは復元できず、現在の並びをそのまま引き継ぐ（D6b）。
      // 間隔は集約の秒をそのまま使う（設定の真実源は `TimerState.config` であって集約ではない）。
      // 延長のルール（#742）は設定なので、リセットで既定へ戻さない（回数・積み上げは空に戻る）。
      const fresh = initialAggregateInSeconds(agg.clock.intervalSeconds, agg.session.rotation, agg.session.extension.policy);
      // 交代先の決め方は設定なので、リセットで輪の順へ戻さない（#660）。先頭の運転者から周を始め直す。
      // 袋は decide が作ってイベントに載せる。載っていなければ、引く順は今のままにする。
      const random = agg.session.randomRotation;
      return {
        session:
          random === null
            ? fresh.session
            : {
                ...fresh.session,
                randomRotation: event.randomRotation ?? freshRandomRotation(fresh.session, undefined, random.order),
              },
        clock: {
          ...fresh.clock,
          running: true,
          anchorServerTime: event.now,
          runningSince: event.now,
        },
      };
    }

    case "DriverTimerReset":
      if (holdsClock(agg.session)) return agg;
      return evolveDriverTimerReset(agg, event.now);

    case "PhaseSet":
      // phase はルーム全体の状態（反映はアプリ層）。セッションへ入るときは集約を変えない。
      // **セッションの外へ出るときは、完成・中断と同じく時計を止めて休憩を畳む**（PR #416 のレビュー）。
      // 休憩中にロビーへ戻ると `break.since` が残り、ロビーの画面にも覆いが出たまま次の開始を迎えていた。
      // 完成・中断を経た集約は既に止まって畳まれているので、そこからのロビーへの戻りでは何も変わらない。
      if (event.phase === "session") return agg;
      return evolveSessionEnded(agg, event.now);

    case "ConfigSet": {
      const configured = evolveConfigSet(agg, event.config, event.now);
      // 交代先の決め方が変わったときだけ、イベントが袋（輪の順へ戻すなら null）を運ぶ（#660）
      return event.randomRotation === undefined
        ? configured
        : { ...configured, session: { ...configured.session, randomRotation: event.randomRotation } };
    }

    case "MemberAdded":
      return evolveMemberAdded(agg, event.participantId);

    case "MemberRemoved": {
      const removed = evolveMemberRemoved(agg, event.index, event.nextDriverIndex, event.now);
      // 席が外れなかった（範囲外の添字）なら、イベントの袋も使わない
      return removed === agg ? agg : withRandomRotation(removed, event.randomRotation);
    }

    case "MemberMoved":
      return evolveMemberMoved(agg, event.fromIndex, event.toIndex);

    case "MembersShuffled":
      return evolveMembersShuffled(agg, event.order);

    case "BreakStarted":
      return evolveBreakStarted(agg, event.now);

    case "BreakEnded":
      return evolveBreakEnded(agg, event.now);

    case "BreakSuggested":
      return evolveBreakSuggested(agg);

    case "AgentWaitStarted":
      return evolveAgentWaitStarted(agg, event.now);

    case "AgentWaitEnded":
      return evolveAgentWaitEnded(agg, event.now);

    case "DriverTimeExtended":
      return applyExtension(agg, event);

    case "SessionCompleted":
    case "SessionAborted":
      return evolveSessionEnded(agg, event.now);

    case "HandoffNoteSet":
    case "ProxyMemberAdded":
    case "ParticipantRenamed":
    case "DriverSkipped":
    case "DriverResumed":
      // **これらを集約の畳み込みでは扱わない**、という意味である。
      // 「集約が変わらない」という意味ではない —— #95 S4a で `eligible` が
      // `SessionState.rotation` の席に入り、代理も席になったので、
      // `ProxyMemberAdded`（席と driverCounts を伸ばす）・`DriverSkipped` /
      // `DriverResumed`（席の `eligible` を書き換える）は **`session` を変える**。
      // その反映を持つのはアプリ層（`apps/tasuki-sync/src/application/apply-room-level-event.ts`）
      // であって、ここではない。**`rotation` を触るのは evolve だけ、と読まないこと。**
      return agg;
  }
}


/**
 * 稼働中に次の eligible ドライバーへ交代する（plan.md L194/L209）。
 * `ineligible`（driverEligible===false のインデックス集合）を飛ばして次の対象を選ぶ。
 * B-2統合により、交代先の決定（nextDriverIndex。#660 で nextEligibleIndex から入口を替えた）とイベント適用（担当回数加算・
 * タイマー再アンカー・交代回数加算、あるいは全員 ineligible 時の現状維持＋再アンカーのみ）は
 * evolveDriverSwitched に一本化された。本関数はその1行ラッパである。
 * 不変条件 rotation.length === driverCounts.length は evolve(DriverSwitched) が保つ。
 *
 * 交代先と交代のあとの袋は、decide の SWITCH と同じ {@link driverSwitchedEvent} が決める（#660）。
 *
 * @param agg 集約
 * @param ineligible ドライバー対象外のインデックス集合（undefined = 全員対象）
 * @param now 現在時刻 (epoch ms)
 * @param randomOrder ランダム交代の引く順を作り直す順列（サーバーが作る。輪の順のモードでは見ない）。
 *   順列でなければ（省略を含む）、引く順を作り直さずに替わる。ここは Result を返さないので断れない
 *   （断るのは decide の SWITCH）。時間切れの交代を止めると、残り 0 のまま予約が発火し続ける。
 */
export function advanceDriver(
  agg: Aggregate,
  ineligible: Set<number> | undefined,
  now: number,
  randomOrder?: readonly number[],
): Aggregate {
  return evolve(agg, driverSwitchedEvent(agg.session, ineligible, now, randomOrder), now);
}

// ─── 各イベントの適用 ─────────────────────────────────────────────────────────

function evolveSessionStarted(agg: Aggregate, now: number): Aggregate {
  return {
    // 開始の時点で直前に運転した人は居ない（#374。ロビーの名残を持ち込まない）。
    // 画面は開始をロビーからだけ送る（一時停止からは RESUME。`timer-actions.ts` の `startSession`）。
    // 休憩の基準は 0 ではなく、いまの稼働時間と交代回数にする（PR #416 のレビュー）。開始は残り時間・回数・
    // 稼働の累計を畳まない（`session-start.ts`）ので、引きずった集約に START が届くと、基準 0 では
    // 残った値の分だけ開始直後に休憩の条件を満たす。
    session: { ...agg.session, previousDriverId: null, break: { since: null, baseline: markOf(agg), suggestedAt: null } },
    clock: {
      ...agg.clock,
      running: true,
      anchorServerTime: now,
      runningSince: now,
    },
  };
}

/**
 * 交代先（nextIndex）が席の添字でなければ集約を変えない（#376。判定は decide と共有の `isSeatIndex`）。
 * 空の輪には席が無いので、交代は常に無視される（decide も空の輪の SWITCH を EmptyRotation で拒む）。
 *
 * B-2統合: 交代先（nextIndex）が適用前の currentIndex と等しい場合は「交代していない」
 * とみなし、driverCounts/totalSwitches を加算しない（advanceDriver 準拠。ユーザー確定の
 * 設計判断）。全員 ineligible で decide が現状維持の nextIndex を返した場合や、輪1人で
 * 隣が自分自身になる場合がこれに当たる。タイマーの再アンカーは加算の有無に関わらず必ず
 * 行う（残り0のまま据え置くと自動交代が即再発火し無限ループになるため）。
 */
function evolveDriverSwitched(
  agg: Aggregate,
  nextIndex: number,
  now: number,
): Aggregate {
  if (!isSeatIndex(nextIndex, agg.session.rotation.length)) return agg;
  const prevIndex = agg.session.currentIndex;

  // 稼働区間を accumulatedElapsedMs に確定加算して新しいアンカーを設定
  const addedMs =
    agg.clock.runningSince !== null ? now - agg.clock.runningSince : 0;
  const reanchoredClock = {
    ...clearOvertime(agg.clock),
    anchorServerTime: now,
    secondsLeftAtAnchor: agg.clock.intervalSeconds,
    accumulatedElapsedMs: agg.clock.accumulatedElapsedMs + addedMs,
    runningSince: now,
  };

  // 番を閉じる（#742）。同じ人のままの再アンカーも番の切れ目（この番の回数を戻す）。
  const extension = closeTurn(agg, now).extension;

  if (nextIndex === prevIndex) {
    return { session: { ...agg.session, extension }, clock: reanchoredClock };
  }

  const newDriverCounts = [...agg.session.driverCounts];
  if (prevIndex >= 0 && prevIndex < newDriverCounts.length) {
    newDriverCounts[prevIndex] = (newDriverCounts[prevIndex] ?? 0) + 1;
  }
  // 交代前の運転者を「直前のドライバー」として残す（#374。ナビが指す人）。
  // 飛ばされた席・強制指名で飛び越えた席の人は運転していないので、ここに入らない。
  const prevEntry = agg.session.rotation[prevIndex];

  return {
    session: {
      ...agg.session,
      currentIndex: nextIndex,
      driverCounts: newDriverCounts,
      totalSwitches: agg.session.totalSwitches + 1,
      previousDriverId: prevEntry !== undefined ? rotationEntryId(prevEntry) : agg.session.previousDriverId,
      extension,
    },
    clock: reanchoredClock,
  };
}

function evolveSessionPaused(agg: Aggregate, now: number): Aggregate {
  // F1(v2.3 #2a): 押下時点の残量を凍結する（満タンに戻るバグ修正）。
  return {
    session: { ...agg.session, isPaused: true },
    clock: freezeRunningClock(agg.clock, now),
  };
}

function evolveSessionResumed(agg: Aggregate, now: number): Aggregate {
  return {
    session: {
      ...agg.session,
      isPaused: false,
    },
    clock: {
      ...agg.clock,
      running: true,
      anchorServerTime: now,
      runningSince: now,
    },
  };
}

/**
 * Issue #14: 現ドライバーのまま持ち時間だけを満タンからやり直す（再スタート）。
 * session は isPaused の解除だけを行い、currentIndex / driverCounts / totalSwitches /
 * rotation は変えない（＝人も回数も動かさない）。clock は満タンで再アンカーして走行させる。
 * 稼働区間は accumulatedElapsedMs に確定加算する（セッション経過は実走時間の記録なので
 * 巻き戻さない。advanceDriver の現状維持分岐・evolveDriverSwitched と同じ扱い）。
 */
function evolveDriverTimerReset(agg: Aggregate, now: number): Aggregate {
  const addedMs =
    agg.clock.runningSince !== null ? now - agg.clock.runningSince : 0;
  return {
    // 持ち時間を最初からやり直すので、この番に足した秒は 0 に戻す（回数・積み上げは事実の記録なので戻さない。#742）
    // 消す前に、過ぎた時間を積み上げへ足す（「交代を待つ」。足さないと記録から消える）。
    session: { ...agg.session, isPaused: false, extension: { ...settleOvertime(agg, now).extension, secondsThisTurn: 0 } },
    clock: {
      ...clearOvertime(agg.clock),
      running: true,
      anchorServerTime: now,
      secondsLeftAtAnchor: agg.clock.intervalSeconds,
      accumulatedElapsedMs: agg.clock.accumulatedElapsedMs + addedMs,
      runningSince: now,
    },
  };
}

/**
 * いまの稼働時間と交代回数（休憩の基準・知らせの印に使う）。
 * 走行中の稼働区間は含めない（`accumulatedElapsedMs` は停止・交代で確定する値）。`BreakSuggested` は
 * 交代の直後（`DriverSwitched` が確定した直後）に当てるので、確定した値で足りる。
 */
function markOf(agg: Aggregate): BreakMark {
  return { elapsedMs: agg.clock.accumulatedElapsedMs, switches: agg.session.totalSwitches };
}

/**
 * 休憩開始（#402）。時計を凍結してから基準を取る（凍結で稼働区間が accumulatedElapsedMs に確定する）。
 * 一時停止は解く。止まっている状態を 2 つ重ねると、休憩明けに走り出さない（設計 §3.3）。
 */
function evolveBreakStarted(agg: Aggregate, now: number): Aggregate {
  const clock = freezeRunningClock(agg.clock, now);
  const frozen = { ...agg, clock };
  return {
    session: { ...closeAgentWait(agg.session, now), isPaused: false, break: { since: now, baseline: markOf(frozen), suggestedAt: null } },
    clock,
  };
}

/**
 * 休憩終了。凍結した残量から走行を再開する（休憩中の経過は消費しない）。
 * 休憩中でなければ何もしない。
 */
function evolveBreakEnded(agg: Aggregate, now: number): Aggregate {
  if (agg.session.break.since === null) return agg;
  // 休憩の印は、どの経路でも必ず消す
  const cleared: Aggregate = { ...agg, session: { ...agg.session, break: { ...agg.session.break, since: null } } };
  if (cleared.clock.running) return cleared;
  if (cleared.session.isPaused) return cleared;
  return { ...cleared, clock: { ...cleared.clock, running: true, anchorServerTime: now, runningSince: now } };
}

/** 待っていれば締めて、回数と時間を足す。待っていなければそのまま */
function closeAgentWait(session: Aggregate["session"], now: number): Aggregate["session"] {
  const { since, count, totalMs } = session.agentWait;
  if (since === null) return session;
  return { ...session, agentWait: { since: null, count: count + 1, totalMs: totalMs + Math.max(0, now - since) } };
}

/** 待ちに入る（#938）。走っている時計だけを凍結する（開始前・一時停止中・休憩中には何もしない） */
function evolveAgentWaitStarted(agg: Aggregate, now: number): Aggregate {
  if (!agg.clock.running) return agg;
  return {
    session: { ...agg.session, agentWait: { ...agg.session.agentWait, since: now } },
    clock: freezeRunningClock(agg.clock, now),
  };
}

/** 待ちを終える（#938）。凍結した残りから走り直す */
function evolveAgentWaitEnded(agg: Aggregate, now: number): Aggregate {
  if (!isAgentWaiting(agg.session)) return agg;
  return {
    session: closeAgentWait(agg.session, now),
    clock: { ...agg.clock, running: true, anchorServerTime: now, runningSince: now },
  };
}

function evolveBreakSuggested(agg: Aggregate): Aggregate {
  return { ...agg, session: { ...agg.session, break: { ...agg.session.break, suggestedAt: markOf(agg) } } };
}

/** 完成・中断（#402 設計 §3.5）。時計を止め、休憩を畳む。それまでは完成後のロビーでも時計が走り、自動交代が予約されていた */
function evolveSessionEnded(agg: Aggregate, now: number): Aggregate {
  // 一時停止も解く（残すと、完成・ロビーのあとも「止まっているが一時停止」に見え、足す命令が通る。#742）
  // エージェント待ちは締めて、回数と合計は残す（完成記録が読む・#938）
  return {
    session: { ...closeAgentWait(agg.session, now), break: INITIAL_BREAK_STATE, isPaused: false },
    clock: freezeRunningClock(agg.clock, now),
  };
}

/**
 * 設定変更を集約へ反映する。
 *
 * ⚠ **かつてここには `partial.members` から rotation を組み直す分岐があった。**
 * #95 S4a で `TimerConfig` から `members` が消え、型の上でも到達できなくなったので
 * 落とした（wire からも到達不能である。#294 より前は境界の `build-domain-command.ts` が
 * 捨てていたが、いまは `SessionConfigSchema` に項目そのものが無い）。
 * 輪の出入りは member.add/remove/move・addProxy・participant.remove だけが担う。
 */
function evolveConfigSet(
  agg: Aggregate,
  partial: Partial<TimerConfig>,
  _now: number,
): Aggregate {
  // 延長のルール（#742）。設定の方針を集約へ写す（回数・積み上げは触らない）。
  const session =
    partial.extension === undefined
      ? agg.session
      : { ...agg.session, extension: { ...agg.session.extension, policy: partial.extension } };
  let clock = agg.clock;

  // intervalMinutes 指定時のみ clock を更新する。
  // 稼働中は残り時間を凍結し（途中変更で残りが飛ばないように）、停止中のみ新間隔で初期化する。
  if (partial.intervalMinutes !== undefined) {
    const intervalSeconds = partial.intervalMinutes * 60;
    clock = {
      ...clock,
      intervalSeconds,
      secondsLeftAtAnchor: clock.running
        ? clock.secondsLeftAtAnchor
        : intervalSeconds,
    };
  }

  return { session, clock };
}

function evolveMemberAdded(agg: Aggregate, participantId: string): Aggregate {
  const entry: RotationEntry = { kind: "member", participantId, eligible: true };
  return {
    ...agg,
    session: {
      ...agg.session,
      rotation: [...agg.session.rotation, entry],
      driverCounts: [...agg.session.driverCounts, 0],
    },
  };
}

/**
 * 席を外す。添字が範囲外（`index` が席でない、または `nextDriverIndex` が外した後の輪の
 * `currentIndex` として正しくない）なら集約を変えない（#376。ほかの不正な入力と同じ扱い）。
 *
 * 運転中の人を外したら、次の担当は出す側が資格の規則で選んだ `nextDriverIndex`（外した後の添字）にする。
 * 運転中でない人を外したら、手前の席が抜けたときだけ 1 つ詰める。
 */
function evolveMemberRemoved(agg: Aggregate, index: number, nextDriverIndex: number, now: number): Aggregate {
  const { rotation, driverCounts, currentIndex } = agg.session;
  if (!isSeatIndex(index, rotation.length)) return agg;
  if (!isCurrentIndexFor(nextDriverIndex, rotation.length - 1)) return agg;
  const newRotation = rotation.filter((_, i) => i !== index);
  let newIndex: number;
  if (index !== currentIndex) {
    newIndex = index < currentIndex ? currentIndex - 1 : currentIndex;
  } else {
    newIndex = nextDriverIndex;
  }

  // 運転中の人が外れたら、運転は次の人へ移る。直前に運転していたのは外れた人である（#374）。
  // 残しておくと新しい運転者のナビに 2 つ前の人が出る。外れた人は輪に居ないので、
  // snapshot の添字では null になる（ナビは出ない）。
  // **セッションが始まっている間だけ書く。** ロビーの「運転中の席」は運転していないので、
  // 外したその人を直前のドライバーにすると、入れ直したとき開始直後からナビに出る（PR #396 のレビュー）。
  const removedEntry = rotation[index];
  const previousDriverId =
    index === currentIndex && removedEntry !== undefined && sessionHasStarted(agg)
      ? rotationEntryId(removedEntry)
      : agg.session.previousDriverId;

  // 運転中の人が外れたら番を閉じる（#742）。時計はアンカーし直さないので、過ぎた時間を足したときは数え直した時計になる。
  // 残りを引き継ぐときは、この番に足した秒も引き継ぐ（第 3 引数。画面の残りの上限と合わせる）。
  const turn = index === currentIndex ? closeTurn(agg, now, true) : { extension: agg.session.extension, clock: agg.clock };

  return {
    ...agg,
    session: {
      ...agg.session,
      rotation: newRotation,
      currentIndex: newIndex,
      driverCounts: driverCounts.filter((_, i) => i !== index),
      previousDriverId,
      extension: turn.extension,
    },
    clock: turn.clock,
  };
}

function evolveMemberMoved(
  agg: Aggregate,
  fromIndex: number,
  toIndex: number,
): Aggregate {
  const len = agg.session.rotation.length;
  if (!isSeatIndex(fromIndex, len) || !isSeatIndex(toIndex, len)) return agg;
  const newRotation = [...agg.session.rotation];
  const newDriverCounts = [...agg.session.driverCounts];

  const [movedEntry] = newRotation.splice(fromIndex, 1);
  const [movedCount] = newDriverCounts.splice(fromIndex, 1);

  if (movedEntry !== undefined) {
    newRotation.splice(toIndex, 0, movedEntry);
  }
  if (movedCount !== undefined) {
    newDriverCounts.splice(toIndex, 0, movedCount);
  }

  // currentIndex の追跡
  let newIndex = agg.session.currentIndex;
  if (agg.session.currentIndex === fromIndex) {
    newIndex = toIndex;
  } else if (fromIndex < agg.session.currentIndex && toIndex >= agg.session.currentIndex) {
    newIndex--;
  } else if (fromIndex > agg.session.currentIndex && toIndex <= agg.session.currentIndex) {
    newIndex++;
  }

  return {
    ...agg,
    session: {
      ...agg.session,
      rotation: newRotation,
      currentIndex: newIndex,
      driverCounts: newDriverCounts,
    },
  };
}

/**
 * メンバー順を order（順列）で並べ替える。
 * order[i] = 新しい i 番目に来る旧 rotation インデックス。driverCounts も同じ並びに追従させ、
 * 現ドライバーの席を新しい位置へ remap する（位置ではなく席の識別子で人を保持する）。
 */
function evolveMembersShuffled(agg: Aggregate, order: number[]): Aggregate {
  const oldRotation = agg.session.rotation;
  // 順列でない order は集約を変えない（#376。decideMembersShuffle も同じ前提を確かめて拒む）
  if (!isPermutation(order, oldRotation.length)) return agg;
  const oldCounts = agg.session.driverCounts;
  const currentEntry = oldRotation[agg.session.currentIndex];
  // `!`: order は直前で [0..len-1] の順列だと確かめた（添字は必ず範囲内）
  const newRotation = order.map((i) => oldRotation[i]!);
  const newDriverCounts = order.map((i) => oldCounts[i] ?? 0);
  const currentId = currentEntry !== undefined ? rotationEntryId(currentEntry) : undefined;
  const remapped =
    currentId !== undefined
      ? newRotation.findIndex((e) => rotationEntryId(e) === currentId)
      : -1;
  return {
    ...agg,
    session: {
      ...agg.session,
      rotation: newRotation,
      driverCounts: newDriverCounts,
      currentIndex: remapped >= 0 ? remapped : 0,
    },
  };
}

