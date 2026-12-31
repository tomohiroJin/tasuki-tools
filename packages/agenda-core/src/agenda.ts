/**
 * 進行タイマーの状態の遷移（#429 spec §4.6）。
 *
 * **表現は直接遷移関数＋`Result`**（ルーレットの `roulette.ts` と同じ）。時計は引数で受ける（ドメインは環境を読まない）。
 * **状態が変わらないときは同じ参照を `ok` で返す**。同期サーバーは参照の比較で「配るか」を決める。
 */
import { err, ok, type Result } from "neverthrow";
import type { AgendaError } from "./errors.js";
import { MAX_STEP_BUDGET_SEC, UNDO_WINDOW_MS } from "./limits.js";
import { definitionOf, expand, roundsOf } from "./scenario.js";
import type { AgendaState, AgendaView, PlannedStep, ScenarioInput, UndoView } from "./types.js";

export const INITIAL_AGENDA_STATE: AgendaState = {
  phase: "idle",
  title: "",
  rounds: 1,
  steps: [],
  currentId: null,
  startedAt: null,
  stepStartedAt: null,
  runningSince: null,
  accumulatedMs: 0,
  finishedAtMs: null,
  lastAdvance: null,
  advanceSeq: 0,
  holdId: null,
  parking: { items: [], nextId: 1 },
};

type R<C extends AgendaError["code"] = never> = Result<AgendaState, AgendaError<C>>;

const fail = <C extends AgendaError["code"]>(code: C): Result<never, AgendaError<C>> => err({ code });

/** シナリオを置き換える。idle のときだけ。 */
export function replaceScenario(
  s: AgendaState,
  input: ScenarioInput,
): R<"AGENDA_IN_PROGRESS" | "AGENDA_FINISHED" | "INVALID_SCENARIO"> {
  if (s.phase === "running" || s.phase === "paused") return fail("AGENDA_IN_PROGRESS");
  if (s.phase === "finished") return fail("AGENDA_FINISHED");
  // 境界で検証済みの入力を前提にする。ドメイン側の守りは空の区切りだけ
  if (input.steps.length === 0) return fail("INVALID_SCENARIO");
  // 進みの通番は引き継ぐ（置き換える前の遅れた取り消しが、置き換えた後の同じ進みに当たらないように）
  return ok({ ...INITIAL_AGENDA_STATE, title: input.title, rounds: roundsOf(input), steps: expand(input), advanceSeq: s.advanceSeq, parking: s.parking });
}

/** 開始する。最初の区切りが始まる。 */
export function start(s: AgendaState, now: number): R<"AGENDA_EMPTY" | "AGENDA_ALREADY_STARTED"> {
  if (s.phase !== "idle") return fail("AGENDA_ALREADY_STARTED");
  const first = s.steps[0];
  if (first === undefined) return fail("AGENDA_EMPTY");
  return ok({
    ...s,
    phase: "running",
    currentId: first.id,
    startedAt: now,
    stepStartedAt: now,
    runningSince: now,
    accumulatedMs: 0,
    finishedAtMs: null,
    lastAdvance: null,
  });
}

/**
 * 次の区切りへ進む。区切り ID が違えば何もしない（古い押下を捨てる）。一時停止中なら次は動いて始まる。
 *
 * `seq` は押した時点の進みの通番（#833）。**載っていて、いまの通番と違えば何もしない**
 * （次へ → 取り消す の後に、取り消し前の画面から届いた「次へ」は、`stepId` が合ってしまうので通番で捨てる）。
 * **載っていない「次へ」（古い画面）は受けて、今までどおり `stepId` だけで判断する**（配る順は同期サーバーが先・画面が後）。
 */
export function next(s: AgendaState, input: { stepId: string; seq?: number | undefined; now: number }): R<"AGENDA_NOT_STARTED"> {
  if (s.phase === "idle") return fail("AGENDA_NOT_STARTED");
  if (s.phase === "finished" || s.currentId !== input.stepId) return ok(s);
  if (input.seq !== undefined && input.seq !== s.advanceSeq) return ok(s);
  return ok(advanceStep(s, input.now));
}

/** いまの区切りを `at` で確定して次へ進める（running / paused の状態だけが渡る）。 */
function moveForward(s: AgendaState, at: number): AgendaState {
  const idx = s.steps.findIndex((x) => x.id === s.currentId);
  const spent = at - (s.stepStartedAt ?? at);
  const nextIdx = s.steps.findIndex((x, i) => i > idx && !x.skipped);
  // 終えた区切り・通り過ぎた飛ばし済みの区切りの所要を確定する
  const settle = (limit: number): PlannedStep[] =>
    s.steps.map((x, i) => (i === idx ? { ...x, spentMs: spent } : i > idx && i < limit && x.skipped ? { ...x, spentMs: 0 } : x));
  if (nextIdx === -1) {
    return {
      ...s,
      phase: "finished",
      steps: settle(s.steps.length),
      currentId: null,
      stepStartedAt: null,
      runningSince: null,
      accumulatedMs: 0,
      finishedAtMs: at - (s.startedAt ?? at),
    };
  }
  return {
    ...s,
    phase: "running",
    steps: settle(nextIdx),
    currentId: s.steps[nextIdx]!.id,
    stepStartedAt: at,
    runningSince: at,
    accumulatedMs: 0,
  };
}

/**
 * 区切りを進めて、取り消しに要る記録（`lastAdvance`）を残す。`next` と `advanceIfDue` が共有する。
 * 記録するのは、所要を確定した区切り（終えた区切りと通り過ぎた飛ばし済み）と、進む前の計時の基準。
 */
function advanceStep(s: AgendaState, at: number): AgendaState {
  const moved = moveForward(s, at);
  const seq = s.advanceSeq + 1;
  return {
    ...moved,
    advanceSeq: seq,
    // 進んだら、前のステップで止めていた自動の次へは解ける
    holdId: null,
    lastAdvance: {
      fromId: s.currentId!,
      toId: moved.currentId,
      seq,
      at,
      settledIds: moved.steps.filter((x, i) => x.spentMs !== s.steps[i]!.spentMs).map((x) => x.id),
      // running / paused の状態だけが渡る
      phase: s.phase as "running" | "paused",
      stepStartedAt: s.stepStartedAt,
      runningSince: s.runningSince,
      accumulatedMs: s.accumulatedMs,
    },
  };
}

/**
 * 直前の進み（次へ・自動で次へ・終了）を取り消して、前の区切りを続きから進める（#771）。
 *
 * - `toId` は取り消す対象（進んだ先の区切り。終了なら null）、`seq` はその進みの通番。**どちらかがいまの記録と違えば何もしない**
 *   （古い画面・2 人目の押下で二重に戻らない。取り消した後に同じ先へもう一度進んでも、遅れて届いた古い取り消しは通番で捨てる）
 * - 進んでから `UNDO_WINDOW_MS` を過ぎたら何もしない。**期限はここ（サーバー）が経過で確かめる**
 * - 取り消せるのは直前の 1 回だけ（取り消した後は記録を消す）
 * - 間に流れた時間は前の区切りに足す（計時の基準を進む前へ戻す）。進んだ先は始まっていなかった扱い。会全体の経過は途切れない
 * - 位相は進む前の位相（running か paused）に戻す
 * - 戻した区切りが自動で次へで、すでに持ち時間を過ぎているときは、**その区切りの自動の次へを止める**（`holdId`。すぐまた自動で進まず、
 *   取り消すまでの時間も次の区切りへ移らない。超過を許して続け、進める・終えるのは人の「次へ」だけ）。まだ過ぎていなければ止めない
 * - 進んだ後の延長・飛ばしは残す
 */
export function undoAdvance(s: AgendaState, input: { toId: string | null; seq: number; now: number }): R<"AGENDA_NOT_STARTED"> {
  if (s.phase === "idle") return fail("AGENDA_NOT_STARTED");
  const la = s.lastAdvance;
  if (la === null || la.toId !== input.toId || la.seq !== input.seq || input.now - la.at >= UNDO_WINDOW_MS) return ok(s);
  const steps = s.steps.map((x) => (la.settledIds.includes(x.id) ? { ...x, spentMs: null } : x));
  const restored: AgendaState = {
    ...s,
    phase: la.phase,
    steps,
    currentId: la.fromId,
    stepStartedAt: la.stepStartedAt,
    runningSince: la.runningSince,
    accumulatedMs: la.accumulatedMs,
    finishedAtMs: null,
    lastAdvance: null,
  };
  const from = steps.find((x) => x.id === la.fromId);
  // 戻した区切りの計時が、取り消した時刻までに持ち時間に達しているか（一時停止中の計時は動かない）
  const timerMs = la.accumulatedMs + (la.runningSince === null ? 0 : input.now - la.runningSince);
  const overdue = from !== undefined && from.onTimeout === "advance" && timerMs >= budgetOf(from);
  return ok({ ...restored, holdId: overdue ? la.fromId : null });
}

/**
 * 済んだステップへ戻る（#771 の 2 切れ目・spec §17）。
 *
 * - 戻れるのは、所要が確定していて飛ばしていないステップ（ラウンドをまたいでよい・終了の後でもよい）。**期限は無い**
 * - `seq` は押した時点の進みの通番。**いまの通番と違えば何もしない**（古い画面・2 人目の押下で二重に戻らない）。戻ったら通番を 1 進める
 * - 戻り先は確定していた所要から続きを数える。戻り先より後に済んだステップと、いまのステップは、着く前と同じ未着手（所要 null）に戻す。
 *   **流れた時間は足さない**（取り消し `undoAdvance` と違い、後から気付いて戻すのは、もう一度話す決め）
 * - 延長・飛ばしの印は残す（未着手のステップが延長を持つ形は、取り消しでもすでに生じる）
 * - 位相は一時停止。戻り先が自動で次へで持ち時間を過ぎていれば、再開しても自動の次へを止める（`holdId`）
 * - 直前の取り消しの記録は消す（戻した後の「取り消す」が古い進みに当たらない）。戻りそのものは取り消せない
 */
export function goBack(s: AgendaState, input: { toId: string; seq: number; now: number }): R<"AGENDA_NOT_STARTED"> {
  if (s.phase === "idle") return fail("AGENDA_NOT_STARTED");
  if (input.seq !== s.advanceSeq) return ok(s);
  const idx = s.steps.findIndex((x) => x.id === input.toId);
  const target = s.steps[idx];
  if (target === undefined || target.skipped || target.spentMs === null) return ok(s);
  const spent = target.spentMs;
  const steps = s.steps.map((x, i) => (i >= idx ? { ...x, spentMs: null } : x));
  const overdue = target.onTimeout === "advance" && spent >= budgetOf(target);
  return ok({
    ...s,
    phase: "paused",
    steps,
    currentId: target.id,
    stepStartedAt: input.now - spent,
    runningSince: null,
    accumulatedMs: spent,
    finishedAtMs: null,
    lastAdvance: null,
    advanceSeq: s.advanceSeq + 1,
    holdId: overdue ? target.id : null,
  });
}

/** いまの区切りの持ち時間（ms） */
const budgetOf = (step: PlannedStep): number => (step.durationSec + step.extensionSec) * 1000;

/** 計時が持ち時間に達する単調時計の時刻。running のときだけ値を持つ（一時停止・開始前・終了は null）。 */
export function deadlineOf(s: AgendaState): number | null {
  if (s.phase !== "running" || s.runningSince === null) return null;
  // 取り消して戻した、持ち時間を過ぎたステップは、自動の次へを止めている（超過を許す）
  if (s.holdId !== null) return null;
  const step = s.steps.find((x) => x.id === s.currentId);
  if (step === undefined) return null;
  return s.runningSince + budgetOf(step) - s.accumulatedMs;
}

/**
 * 期限を過ぎた「自動で次へ」の区切りを進める。前の確定も次の始まりも**期限ちょうど**で行う（発火の遅れを持ち込まない）。
 * 次も期限を過ぎていれば繰り返す。進める区切りがなければ同じ参照を返す。
 */
export function advanceIfDue(s: AgendaState, now: number): AgendaState {
  let cur = s;
  for (;;) {
    const deadline = deadlineOf(cur);
    const step = cur.steps.find((x) => x.id === cur.currentId);
    if (deadline === null || step === undefined || step.onTimeout !== "advance" || deadline > now) return cur;
    cur = advanceStep(cur, deadline);
  }
}

/** 画面へ送る写し。経過は `now` で計り、単調時計の値は載せない。 */
export function toView(s: AgendaState, now: number): AgendaView {
  const finished = s.phase === "finished";
  const runElapsedMs = finished ? (s.finishedAtMs ?? 0) : s.startedAt === null ? 0 : now - s.startedAt;
  const stepTimerMs = finished ? 0 : s.accumulatedMs + (s.runningSince === null ? 0 : now - s.runningSince);
  const stepSpentMs = finished || s.stepStartedAt === null ? 0 : now - s.stepStartedAt;
  const la = s.lastAdvance;
  const undo: UndoView | null = la !== null && now - la.at < UNDO_WINDOW_MS ? { toId: la.toId, seq: la.seq, remainingMs: UNDO_WINDOW_MS - (now - la.at) } : null;
  return { phase: s.phase, title: s.title, rounds: s.rounds, steps: s.steps, currentId: s.currentId, runElapsedMs, stepTimerMs, stepSpentMs, undo, advanceSeq: s.advanceSeq, parking: s.parking.items };
}

/** 一時停止。区切りの計時は止まり、実時間は進む。 */
export function pause(s: AgendaState, now: number): R<"AGENDA_NOT_STARTED"> {
  if (s.phase === "idle") return fail("AGENDA_NOT_STARTED");
  if (s.phase !== "running") return ok(s);
  return ok({ ...s, phase: "paused", accumulatedMs: s.accumulatedMs + (now - (s.runningSince ?? now)), runningSince: null });
}

/** 再開。 */
export function resume(s: AgendaState, now: number): R<"AGENDA_NOT_STARTED"> {
  if (s.phase === "idle") return fail("AGENDA_NOT_STARTED");
  if (s.phase !== "paused") return ok(s);
  return ok({ ...s, phase: "running", runningSince: now });
}

/** いまの区切りを延長する。区切り ID が違えば何もしない。持ち時間が上限を超えれば拒む。時刻は要らない（期限は `deadlineOf` が持ち時間から導く）。 */
export function extend(
  s: AgendaState,
  input: { stepId: string; minutes: number },
): R<"AGENDA_NOT_STARTED" | "STEP_BUDGET_EXCEEDED"> {
  if (s.phase === "idle") return fail("AGENDA_NOT_STARTED");
  if (s.phase === "finished" || s.currentId !== input.stepId) return ok(s);
  const step = s.steps.find((x) => x.id === input.stepId);
  if (step === undefined) return ok(s);
  const extensionSec = step.extensionSec + input.minutes * 60;
  if (step.durationSec + extensionSec > MAX_STEP_BUDGET_SEC) return fail("STEP_BUDGET_EXCEEDED");
  return ok({ ...s, steps: s.steps.map((x) => (x.id === step.id ? { ...x, extensionSec } : x)) });
}

/** まだ始まっていない区切りを飛ばす／戻す。 */
export function setSkipped(
  s: AgendaState,
  input: { stepId: string; skipped: boolean },
): R<"AGENDA_NOT_STARTED" | "AGENDA_FINISHED" | "STEP_NOT_FOUND" | "STEP_NOT_SKIPPABLE"> {
  if (s.phase === "idle") return fail("AGENDA_NOT_STARTED");
  if (s.phase === "finished") return fail("AGENDA_FINISHED");
  const idx = s.steps.findIndex((x) => x.id === input.stepId);
  if (idx === -1) return fail("STEP_NOT_FOUND");
  const cur = s.steps.findIndex((x) => x.id === s.currentId);
  if (idx <= cur) return fail("STEP_NOT_SKIPPABLE");
  if (s.steps[idx]!.skipped === input.skipped) return ok(s);
  return ok({ ...s, steps: s.steps.map((x, i) => (i === idx ? { ...x, skipped: input.skipped } : x)) });
}

/** シナリオを残して idle に戻す。展開をやり直し、延長・飛ばし・所要を消す。 */
export function reset(s: AgendaState): R {
  if (s.phase === "idle") return ok(s);
  // 展開済みの steps をまた回数倍しない。1 回目の定義へ戻してから展開する
  const steps = expand(definitionOf(s));
  // 進みの通番は引き継ぐ（やり直す前の遅れた取り消しが、やり直した後の同じ進みに当たらないように）
  return ok({ ...INITIAL_AGENDA_STATE, title: s.title, rounds: s.rounds, steps, advanceSeq: s.advanceSeq, parking: s.parking });
}
