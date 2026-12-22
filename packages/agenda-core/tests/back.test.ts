/**
 * 済んだステップへ戻る（#771 の 2 切れ目・spec §17）。
 *
 * 戻り先は、確定していた所要から続きを数える。戻り先より後に済んだステップといまのステップは、次へで着く前と同じ未着手に戻す。
 * 戻した後は一時停止。流れた時間は足さない。期限は無い。
 */
import { describe, expect, it } from "vitest";
import { INITIAL_AGENDA_STATE, advanceIfDue, deadlineOf, extend, goBack, next, pause, replaceScenario, resume, setSkipped, start, toView, undoAdvance } from "../src/agenda.js";
import { summaryOf } from "../src/projection.js";
import type { AgendaState, ScenarioInput } from "../src/types.js";
import { kptInput } from "./support/fixtures.js";

const must = (r: { _unsafeUnwrap(): AgendaState }): AgendaState => r._unsafeUnwrap();

const begin = (input: ScenarioInput = kptInput, now = 1000): AgendaState => must(start(must(replaceScenario(INITIAL_AGENDA_STATE, input)), now));
/** 通番はいまの状態のものを載せて戻る */
const backTo = (s: AgendaState, toId: string, now: number) => goBack(s, { toId, seq: s.advanceSeq, now });

/** 開始 1000 → s-1 を 11000 で次へ（所要 10000）→ s-2 を 31000 で次へ（所要 20000）→ s-3 を実行中 */
const atS3 = (): AgendaState => {
  let s = begin();
  s = must(next(s, { stepId: "s-1", now: 11_000 }));
  return must(next(s, { stepId: "s-2", now: 31_000 }));
};

describe("goBack（済んだステップへ戻る）", () => {
  it("戻り先を現在にし、確定していた所要から続きを数える。位相は一時停止", () => {
    const s = must(backTo(atS3(), "s-1", 40_000));
    expect(s.currentId).toBe("s-1");
    expect(s.phase).toBe("paused");
    expect(s.runningSince).toBeNull();
    expect(s.accumulatedMs).toBe(10_000);
    // 流れた時間（31000 → 40000）は足さない: 画面の所要は確定した 10000 のまま
    const v = toView(s, 40_000);
    expect(v.stepTimerMs).toBe(10_000);
    expect(v.stepSpentMs).toBe(10_000);
    expect(s.steps[0]!.spentMs).toBeNull();
  });

  it("再開すると、確定した所要の続きから数える", () => {
    const resumed = must(resume(must(backTo(atS3(), "s-1", 40_000)), 50_000));
    expect(toView(resumed, 55_000).stepTimerMs).toBe(15_000);
  });

  it("戻り先より後に済んだステップと、いまのステップは、未着手（所要 null）に戻る。前のステップは残る", () => {
    const s = must(backTo(atS3(), "s-2", 40_000));
    expect(s.steps.map((x) => x.spentMs)).toEqual([10_000, null, null, null, null]);
    expect(s.currentId).toBe("s-2");
    expect(s.accumulatedMs).toBe(20_000);
  });

  it("進みの通番を 1 進め、直前の取り消しの記録は消す（戻した後の取り消しは何もしない）", () => {
    const before = atS3();
    const s = must(backTo(before, "s-1", 40_000));
    expect(s.advanceSeq).toBe(before.advanceSeq + 1);
    expect(s.lastAdvance).toBeNull();
    const undone = undoAdvance(s, { toId: "s-3", seq: before.advanceSeq, now: 41_000 })._unsafeUnwrap();
    expect(undone).toBe(s);
  });

  it("通番が合わなければ何もしない（古い画面・2 人目の押下）", () => {
    const s = atS3();
    expect(goBack(s, { toId: "s-1", seq: s.advanceSeq - 1, now: 40_000 })._unsafeUnwrap()).toBe(s);
    const back = must(backTo(s, "s-1", 40_000));
    // 2 人目が同じ通番で押しても、二重に戻らない
    expect(goBack(back, { toId: "s-1", seq: s.advanceSeq, now: 41_000 })._unsafeUnwrap()).toBe(back);
  });

  it("戻れない先は何もしない（いまのステップ・まだのステップ・飛ばしたステップ・無い ID）", () => {
    let s = begin();
    s = must(setSkipped(s, { stepId: "s-2", skipped: true }));
    s = must(next(s, { stepId: "s-1", now: 11_000 }));
    // s-2 は飛ばして通り過ぎた（所要 0・飛ばしの印あり）。いまは s-3
    expect(s.currentId).toBe("s-3");
    for (const toId of ["s-3", "s-4", "s-2", "s-99"]) {
      expect(goBack(s, { toId, seq: s.advanceSeq, now: 12_000 })._unsafeUnwrap()).toBe(s);
    }
  });

  it("開始前は拒む（AGENDA_NOT_STARTED）", () => {
    const idle = must(replaceScenario(INITIAL_AGENDA_STATE, kptInput));
    expect(goBack(idle, { toId: "s-1", seq: 0, now: 0 })._unsafeUnwrapErr().code).toBe("AGENDA_NOT_STARTED");
  });

  it("飛ばしたステップを越えて戻れる。飛ばしの印は残り、所要は null に戻る", () => {
    let s = begin();
    s = must(setSkipped(s, { stepId: "s-2", skipped: true }));
    s = must(next(s, { stepId: "s-1", now: 11_000 }));
    const back = must(backTo(s, "s-1", 20_000));
    expect(back.steps[1]).toMatchObject({ skipped: true, spentMs: null });
    expect(back.currentId).toBe("s-1");
  });

  it("ラウンドをまたいで戻れる", () => {
    let s = begin({ title: "r", rounds: 2, steps: [{ name: "A", durationSec: 60, onTimeout: "wait" }, { name: "B", durationSec: 60, onTimeout: "wait" }] });
    s = must(next(s, { stepId: "s-1", now: 5_000 }));
    s = must(next(s, { stepId: "s-2", now: 9_000 }));
    expect(s.steps.find((x) => x.id === s.currentId)!.round).toBe(2);
    // 2 ラウンド目の A（s-3）にいる。1 ラウンド目の B（s-2）へ戻る
    const back = must(backTo(s, "s-2", 12_000));
    expect(back.currentId).toBe("s-2");
    expect(back.steps.find((x) => x.id === "s-2")!.round).toBe(1);
    expect(back.steps.map((x) => x.spentMs)).toEqual([4_000, null, null, null]);
    expect(back.accumulatedMs).toBe(4_000);
  });

  it("終了の後からも戻れる。終了の確定は消え、位相は一時停止", () => {
    let s = begin(kptInput, 0);
    for (let i = 1; i <= 5; i++) s = must(next(s, { stepId: `s-${i}`, now: i * 1000 }));
    expect(s.phase).toBe("finished");
    const back = must(backTo(s, "s-4", 60_000));
    expect(back.phase).toBe("paused");
    expect(back.finishedAtMs).toBeNull();
    expect(back.currentId).toBe("s-4");
    expect(back.steps.map((x) => x.spentMs)).toEqual([1000, 1000, 1000, null, null]);
    expect(toView(back, 60_000).stepTimerMs).toBe(1000);
  });

  it("期限は無い（何分たっても戻れる）", () => {
    const s = must(backTo(atS3(), "s-1", 31_000 + 3_600_000));
    expect(s.currentId).toBe("s-1");
  });

  it("戻り先の延長は残る", () => {
    let s = begin();
    s = must(extend(s, { stepId: "s-1", minutes: 3 }));
    s = must(next(s, { stepId: "s-1", now: 11_000 }));
    expect(must(backTo(s, "s-1", 20_000)).steps[0]!.extensionSec).toBe(180);
  });

  it("後ろのステップの延長も残す（未着手のステップが延長を持つ形は、取り消しでもすでに生じる）", () => {
    let s = begin();
    s = must(next(s, { stepId: "s-1", now: 11_000 }));
    s = must(extend(s, { stepId: "s-2", minutes: 5 }));
    s = must(next(s, { stepId: "s-2", now: 21_000 }));
    const back = must(backTo(s, "s-1", 30_000));
    expect(back.steps[1]).toMatchObject({ extensionSec: 300, spentMs: null });
  });

  it("一時停止中に押しても一時停止で戻る。戻した直後は自動の次へで進まない", () => {
    const input: ScenarioInput = { title: "a", steps: [{ name: "A", durationSec: 60, onTimeout: "advance" }, { name: "B", durationSec: 60, onTimeout: "wait" }, { name: "C", durationSec: 60, onTimeout: "wait" }] };
    let s = begin(input, 0);
    s = must(next(s, { stepId: "s-1", now: 70_000 })); // A は 70 秒かかって確定（持ち時間 60 秒を超過）
    s = must(pause(s, 80_000));
    const back = must(backTo(s, "s-1", 90_000));
    expect(back.phase).toBe("paused");
    expect(deadlineOf(back)).toBeNull();
    // 再開しても、持ち時間を過ぎた戻り先は自動で次へ進まない
    const resumed = must(resume(back, 100_000));
    expect(deadlineOf(resumed)).toBeNull();
    expect(advanceIfDue(resumed, 200_000)).toBe(resumed);
  });

  it("自動で次へ進んだステップ（所要が持ち時間ちょうど）へ戻っても、再開した瞬間にまた自動で進まない", () => {
    const input: ScenarioInput = { title: "a", steps: [{ name: "A", durationSec: 60, onTimeout: "advance" }, { name: "B", durationSec: 60, onTimeout: "wait" }] };
    // 開始 0・期限ちょうど 60_000 で自動で次へ進む（A の所要は 60_000 = 持ち時間）
    const advanced = advanceIfDue(begin(input, 0), 70_000);
    expect(advanced.steps[0]!.spentMs).toBe(60_000);
    const back = must(backTo(advanced, "s-1", 80_000));
    const resumed = must(resume(back, 90_000));
    expect(deadlineOf(resumed)).toBeNull();
    expect(advanceIfDue(resumed, 500_000)).toBe(resumed);
  });

  it("持ち時間に満たない自動の次へのステップへ戻った場合は、再開後に残りで自動の次へが働く", () => {
    const input: ScenarioInput = { title: "a", steps: [{ name: "A", durationSec: 60, onTimeout: "advance" }, { name: "B", durationSec: 60, onTimeout: "wait" }, { name: "C", durationSec: 60, onTimeout: "wait" }] };
    let s = begin(input, 0);
    s = must(next(s, { stepId: "s-1", now: 20_000 }));
    const back = must(backTo(s, "s-1", 30_000));
    expect(back.holdId).toBeNull();
    const resumed = must(resume(back, 100_000));
    expect(deadlineOf(resumed)).toBe(100_000 + 40_000);
  });

  it("戻した後の進行の Markdown の所要が、戻した後の値と合う（戻り先以降は未着手の 0）", () => {
    const back = must(backTo(atS3(), "s-2", 40_000));
    const rows = summaryOf(toView(back, 40_000)).rows;
    expect(rows.map((r) => r.spentMs)).toEqual([10_000, 0, 0, 0, 0]);
  });
});
