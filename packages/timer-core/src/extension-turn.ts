/**
 * 時間を足す判定・適用と、番の切れ目の積み上げ（#742）。集約を読み書きする純粋関数だけを置く。
 *
 * 方針・導く関数・定数は `extension.ts`（こちらは `aggregate.ts` の値を使うので、循環を避けて別ファイルにしてある）。
 * `decide.ts`・`evolve.ts` へは数行の呼び出しだけを差し込み、判定と適用の本体はここに置く。
 */
import { ok, err, type Result } from "neverthrow";
import type { Aggregate, ServerClock } from "./aggregate.js";
import { isOnBreak, rotationEntryId, secondsLeft } from "./aggregate.js";
import type { DomainError } from "./errors.js";
import type { DomainEvent } from "./events.js";
import {
  allowsExtend,
  overtimeSeconds,
  type ExtensionRecord,
  type ExtensionState,
  type ExtensionTally,
} from "./extension.js";

type DriverTimeExtended = Extract<DomainEvent, { type: "DriverTimeExtended" }>;

/** いまの運転者の席の識別子。空の輪では undefined */
function currentDriverId(agg: Aggregate): string | undefined {
  const entry = agg.session.rotation[agg.session.currentIndex];
  return entry === undefined ? undefined : rotationEntryId(entry);
}

/**
 * `session.extend` の判定。確かめる順は、空の輪 → 開始前・完成のあと → ルール → 番（行き違い）→ この番の回数。
 * 休憩中は呼ぶ前に `decide` が `OnBreak` で断る。
 *
 * **残りの秒では断らない**（ADR 0012 決定 9）。「残り 60 秒を切ったら出す」は画面の決まりで、
 * サーバーが秒で断ると画面の時計の補正の誤差で押せるボタンが断られる。行き違いで次の人の番を延ばす害は
 * `driverId`（足した番の運転者）で塞ぐ。
 */
export function decideExtend(driverId: string, agg: Aggregate, now: number): Result<DomainEvent[], DomainError> {
  const { session, clock } = agg;
  if (session.rotation.length === 0) return err({ type: "EmptyRotation" });
  // 開始前・完成のあと（時計が止まり、一時停止でもない）には足す時計が無い
  if (!clock.running && !session.isPaused) {
    return err({ type: "PhaseConflict", currentPhase: "stopped", requiredPhase: "session" });
  }
  const { policy, usedThisTurn } = session.extension;
  if (!allowsExtend(policy)) return err({ type: "ExtensionNotAllowed" });
  if (driverId !== currentDriverId(agg)) return err({ type: "ExtensionTurnChanged" });
  if (policy.kind === "limited" && usedThisTurn >= policy.perTurn) return err({ type: "ExtensionLimitReached" });
  return ok([{ type: "DriverTimeExtended", driverId, seconds: policy.minutes * 60, now }]);
}

/** 過ぎた時間の焼き付けを外した時計（無い項目は 0 と同じ。既存の時計の形を変えないため、値 0 を書かず項目ごと外す） */
export function clearOvertime(clock: ServerClock): ServerClock {
  const { overtimeSecondsAtAnchor: _dropped, ...rest } = clock;
  return rest;
}

/** 過ぎた時間を `seconds` に焼き付けた時計。0 以下なら項目を外す */
export function withOvertime(clock: ServerClock, seconds: number): ServerClock {
  return seconds > 0 ? { ...clock, overtimeSecondsAtAnchor: seconds } : clearOvertime(clock);
}

/**
 * `DriverTimeExtended` の適用。残りを `seconds` 延ばし、この番・席ごとの回数を増やす。
 *
 * 走行中は、いまの残りを焼いてアンカーを置き直す（`secondsLeftAtAnchor` だけに足すと、アンカーからの経過が二重に引かれる）。
 * 止まっている時計（一時停止中）は止めた残りにそのまま足す。**稼働の累計（`accumulatedElapsedMs`・`runningSince`）は触らない**
 * ので、休憩の「交代の切れ目」の判定には入らない。足すと過ぎた時間は 0 に戻る。
 *
 * いまの運転者を指さないイベント・休憩中・止まっていて一時停止でもない集約には何もしない（decide が通したイベントは無視されない）。
 */
export function applyExtension(agg: Aggregate, event: DriverTimeExtended): Aggregate {
  const { session, clock } = agg;
  if (isOnBreak(session) || (!clock.running && !session.isPaused)) return agg;
  if (event.driverId !== currentDriverId(agg)) return agg;

  const extended: ServerClock = clock.running
    ? {
        ...clock,
        anchorServerTime: event.now,
        secondsLeftAtAnchor: secondsLeft(clock, event.now) + event.seconds,
      }
    : { ...clock, secondsLeftAtAnchor: clock.secondsLeftAtAnchor + event.seconds };

  const ext = session.extension;
  return {
    session: {
      ...session,
      extension: {
        ...ext,
        usedThisTurn: ext.usedThisTurn + 1,
        secondsThisTurn: ext.secondsThisTurn + event.seconds,
        tally: addToTally(ext.tally, event.driverId, { count: 1, seconds: event.seconds, overtimeSeconds: 0 }),
      },
    },
    clock: clearOvertime(extended),
  };
}

/** 席の識別子の積み上げへ足す（無ければ末尾に作る。並べ替え・外すで揃え直さないので、席の識別子で持つ） */
function addToTally(
  tally: readonly ExtensionTally[],
  id: string,
  add: Pick<ExtensionTally, "count" | "seconds" | "overtimeSeconds">,
): ExtensionTally[] {
  const found = tally.some((t) => t.id === id);
  const next = found ? [...tally] : [...tally, { id, count: 0, seconds: 0, overtimeSeconds: 0 }];
  return next.map((t) =>
    t.id === id
      ? { ...t, count: t.count + add.count, seconds: t.seconds + add.seconds, overtimeSeconds: t.overtimeSeconds + add.overtimeSeconds }
      : t,
  );
}

/**
 * いまの番を閉じる（交代・運転中の人を外したとき。適用前の集約と、その時刻で呼ぶ）。
 *
 * どのルールでも、この番の回数と秒を 0 に戻す。「交代を待つ」なら、閉じる時点の過ぎた時間を出ていく人の積み上げに足す。
 * 過ぎた時間を足したときは、時計の過ぎた時間を数え直す（`clock`）。運転中の人を外すときは時計をアンカーし直さないので、
 * 数え直さないと、続く運転者の番にも同じ過ぎた時間が乗って二重に数える。
 *
 * `inheritsClock`（運転中の人を外すとき）が真で、残りがあって時計を引き継ぐなら、この番に足した秒（`secondsThisTurn`）も引き継ぐ。
 * 画面は残りを `min(間隔 + secondsThisTurn, 残り)` で見せるので、秒を 0 に戻すと、次の人の残りが間隔を超えている間
 * （足した分だけ）「間隔」のまま止まって見える。この番の回数（`usedThisTurn`）は次の人のものではないので引き継がない。
 * 時計を満タンから数え直すとき（交代・過ぎた状態で外れたとき）は 0 に戻す。
 */
export function closeTurn(
  agg: Aggregate,
  now: number,
  inheritsClock = false,
): { extension: ExtensionState; clock: ServerClock } {
  const { extension } = settleOvertime(agg, now);
  // 「交代を待つ」で時間切れ（残り 0 以下）のとき、続く運転者は交代と同じく満タンの持ち時間で始める。
  // 引き継ぐと、次の人が残り 0・過ぎた時間つきで始まる。残りがあるときは引き継ぐ（既存の動き）。
  const exhausted =
    agg.session.extension.policy.kind === "wait" && currentDriverId(agg) !== undefined && secondsLeft(agg.clock, now) <= 0;
  const clock = exhausted ? freshTurnClock(agg.clock, now) : agg.clock;
  const secondsThisTurn = inheritsClock && !exhausted ? extension.secondsThisTurn : 0;
  return { extension: { ...extension, usedThisTurn: 0, secondsThisTurn }, clock };
}

/**
 * 「交代を待つ」で、いま過ぎている時間を、いまの運転者の積み上げへ足す（回数・秒は触らない）。足した秒を `over` で返す。
 * 時計の過ぎた時間を消す操作（交代・時間リセット）は、消す前にこれを通す。通さないと、その時間は記録から消える。
 */
export function settleOvertime(agg: Aggregate, now: number): { extension: ExtensionState; over: number } {
  const ext = agg.session.extension;
  const driver = currentDriverId(agg);
  const over = ext.policy.kind === "wait" && driver !== undefined ? overtimeSeconds(agg.clock, now) : 0;
  if (over <= 0 || driver === undefined) return { extension: ext, over: 0 };
  return { extension: { ...ext, tally: addToTally(ext.tally, driver, { count: 0, seconds: 0, overtimeSeconds: over }) }, over };
}

/** 満タンの持ち時間から数え直す時計（過ぎた時間は 0。稼働の累計には触らない。止まっていれば止めたまま満タンにする） */
function freshTurnClock(clock: ServerClock, now: number): ServerClock {
  const fresh = { ...clearOvertime(clock), secondsLeftAtAnchor: clock.intervalSeconds };
  return clock.running ? { ...fresh, anchorServerTime: now } : fresh;
}

/**
 * 完成記録の `extension`（#742）。`memberIds` は記録の `members` と同じ順の席の識別子。
 * 輪から外れた人の回数も合計に入る。「交代を待つ」なら、完成の時点の運転者の過ぎた時間
 * （時計に残っている分。止めた時計なら焼き付けた値）も合計に入る。
 */
export function extensionRecordOf(
  extension: ExtensionState,
  clock: ServerClock,
  now: number,
  memberIds: readonly string[],
): ExtensionRecord {
  const { policy, tally } = extension;
  const settled = tally.reduce((sum, t) => sum + t.overtimeSeconds, 0);
  const pending = policy.kind === "wait" ? overtimeSeconds(clock, now) : 0;
  return {
    policy,
    counts: memberIds.map((id) => tally.find((t) => t.id === id)?.count ?? 0),
    totalCount: tally.reduce((sum, t) => sum + t.count, 0),
    totalSeconds: tally.reduce((sum, t) => sum + t.seconds, 0),
    overtimeSeconds: settled + pending,
  };
}
