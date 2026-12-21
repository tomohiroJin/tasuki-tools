/**
 * 「次へ」の直後の取り消し（#771 の 1 切れ目）。
 *
 * 次へ（手で押した・時間切れの自動・最後のステップでの終了）の直後、`UNDO_WINDOW_MS` の間だけ、前のステップへ戻せる。
 * 戻すと前のステップは続きから進む（間に流れた時間は前のステップに足す）。進んだ先は始まっていなかった扱いに戻る。
 */
import { describe, expect, it } from "vitest";
import { INITIAL_AGENDA_STATE, advanceIfDue, deadlineOf, extend, next, pause, replaceScenario, reset, setSkipped, start, toView, undoAdvance } from "../src/agenda.js";
import { UNDO_WINDOW_MS } from "../src/limits.js";
import { summaryOf, advanceView } from "../src/projection.js";
import type { AgendaState, ScenarioInput } from "../src/types.js";
import { kptInput } from "./support/fixtures.js";

const must = (r: { _unsafeUnwrap(): AgendaState }): AgendaState => r._unsafeUnwrap();
const codeOf = (r: { _unsafeUnwrapErr(): { code: string } }): string => r._unsafeUnwrapErr().code;

const begin = (input: ScenarioInput = kptInput, now = 1000): AgendaState => must(start(must(replaceScenario(INITIAL_AGENDA_STATE, input)), now));
const advanceInput: ScenarioInput = {
  title: "自動",
  steps: [
    { name: "A", durationSec: 60, onTimeout: "advance" },
    { name: "B", durationSec: 60, onTimeout: "wait" },
    { name: "C", durationSec: 60, onTimeout: "wait" },
  ],
};
/** s-1 を 10 秒で次へ → s-2 */
const advancedOnce = (): AgendaState => must(next(begin(), { stepId: "s-1", now: 11_000 }));
const finishedAt = (): AgendaState => {
  let s = begin(kptInput, 0);
  for (let i = 1; i <= 5; i++) s = must(next(s, { stepId: `s-${i}`, now: i * 1000 }));
  return s; // 終了は 5000
};

describe("undoAdvance（手で押した次へ）", () => {
  it("前のステップに戻り、間に流れた時間は前のステップに足される", () => {
    const s = must(undoAdvance(advancedOnce(), { toId: "s-2", now: 16_000 }));
    expect(s.phase).toBe("running");
    expect(s.currentId).toBe("s-1");
    expect(s.steps[0]!.spentMs).toBeNull();
    // 開始 1000・次へ 11000・取り消し 16000: 前のステップは 1000 からずっと続いていた
    const v = toView(s, 16_000);
    expect(v.stepTimerMs).toBe(15_000);
    expect(v.stepSpentMs).toBe(15_000);
    expect(v.runElapsedMs).toBe(15_000);
  });

  it("進んだ先のステップは始まっていなかった扱いに戻る（所要は null・計時は前のステップのもの）", () => {
    const s = must(undoAdvance(advancedOnce(), { toId: "s-2", now: 16_000 }));
    expect(s.steps[1]!.spentMs).toBeNull();
    expect(s.stepStartedAt).toBe(1000);
    expect(s.runningSince).toBe(1000);
    expect(s.accumulatedMs).toBe(0);
  });

  it("取り消した後にもう一度進むと、所要には間に流れた時間が入る", () => {
    const undone = must(undoAdvance(advancedOnce(), { toId: "s-2", now: 16_000 }));
    const again = must(next(undone, { stepId: "s-1", now: 20_000 }));
    expect(again.steps[0]!.spentMs).toBe(19_000);
    expect(again.currentId).toBe("s-2");
  });

  it("飛ばした区切りを通り過ぎていたら、その所要も元の null に戻る（飛ばした印は残る）", () => {
    let s = begin();
    s = must(setSkipped(s, { stepId: "s-2", skipped: true }));
    s = must(next(s, { stepId: "s-1", now: 5000 }));
    expect(s.currentId).toBe("s-3");
    expect(s.steps[1]!.spentMs).toBe(0);
    const back = must(undoAdvance(s, { toId: "s-3", now: 6000 }));
    expect(back.currentId).toBe("s-1");
    expect(back.steps[1]).toMatchObject({ skipped: true, spentMs: null });
  });

  it("取り消しの間に進んだ先を延長・後ろを飛ばしていても、その操作は残る", () => {
    let s = advancedOnce();
    s = must(extend(s, { stepId: "s-2", minutes: 3 }));
    s = must(setSkipped(s, { stepId: "s-4", skipped: true }));
    const back = must(undoAdvance(s, { toId: "s-2", now: 12_000 }));
    expect(back.steps[1]!.extensionSec).toBe(180);
    expect(back.steps[3]!.skipped).toBe(true);
  });

  it("一時停止中に押した次へは、取り消すと一時停止のまま戻る（止まっていた計時は動かない）", () => {
    const paused = must(pause(begin(), 4000));
    const s = must(next(paused, { stepId: "s-1", now: 6000 }));
    expect(s.phase).toBe("running");
    const back = must(undoAdvance(s, { toId: "s-2", now: 8000 }));
    expect(back.phase).toBe("paused");
    expect(back.currentId).toBe("s-1");
    expect(back.runningSince).toBeNull();
    expect(back.accumulatedMs).toBe(3000);
    expect(toView(back, 9000).stepTimerMs).toBe(3000);
  });

  it("手で押した次へで、戻した区切りの期限がまだ先なら running に戻る", () => {
    const s = must(next(begin(advanceInput, 0), { stepId: "s-1", now: 20_000 }));
    const back = must(undoAdvance(s, { toId: "s-2", now: 29_000 }));
    expect(back.phase).toBe("running");
    expect(deadlineOf(back)).toBe(60_000);
  });
});

describe("undoAdvance（自動で次へ）", () => {
  it("期限を過ぎた自動の次へを取り消すと、一時停止で戻る（すぐまた自動で進まない）", () => {
    const s = advanceIfDue(begin(advanceInput, 0), 62_000);
    expect(s.currentId).toBe("s-2");
    const back = must(undoAdvance(s, { toId: "s-2", now: 65_000 }));
    expect(back.phase).toBe("paused");
    expect(back.currentId).toBe("s-1");
    expect(back.runningSince).toBeNull();
    // 期限の 60 秒を超えて、取り消した 65 秒までを前のステップの計時に足す
    expect(back.accumulatedMs).toBe(65_000);
    expect(deadlineOf(back)).toBeNull();
    expect(advanceIfDue(back, 999_999)).toBe(back);
  });

  it("自動で進んだ期限ちょうどから数えて窓の中なら取り消せる（発火の遅れで窓を食わない）", () => {
    const s = advanceIfDue(begin(advanceInput, 0), 62_000);
    // 進んだのは期限 60000。取り消しは 60000 + 窓の手前まで
    expect(must(undoAdvance(s, { toId: "s-2", now: 60_000 + UNDO_WINDOW_MS - 1 })).currentId).toBe("s-1");
    expect(undoAdvance(s, { toId: "s-2", now: 60_000 + UNDO_WINDOW_MS })._unsafeUnwrap()).toBe(s);
  });

  it("手で押した次へでも、押してから戻すまでに期限を過ぎた区切りは一時停止で戻る", () => {
    const s = must(next(begin(advanceInput, 0), { stepId: "s-1", now: 55_000 }));
    // 取り消しが 62 秒（前のステップの期限 60 秒を過ぎた）。窓は 55 秒からの 10 秒
    const back = must(undoAdvance(s, { toId: "s-2", now: 62_000 }));
    expect(back.phase).toBe("paused");
    expect(back.accumulatedMs).toBe(62_000);
  });

  it("期限ちょうどでの取り消しも一時停止で戻る（期限 = 取り消しの時刻）", () => {
    const s = must(next(begin(advanceInput, 0), { stepId: "s-1", now: 55_000 }));
    const back = must(undoAdvance(s, { toId: "s-2", now: 60_000 }));
    expect(back.phase).toBe("paused");
  });

  it("押すまで待つ区切りは、持ち時間を過ぎていても（オーバー中でも）running のまま戻る（止めない）", () => {
    // kpt の s-1 は 5 分（300 秒）の wait。開始 1000 の 400_000 でオーバー中に次へ → 405_000 に取り消す
    const s = must(next(begin(), { stepId: "s-1", now: 400_000 }));
    const back = must(undoAdvance(s, { toId: "s-2", now: 405_000 }));
    expect(back.phase).toBe("running");
    expect(toView(back, 405_000).stepTimerMs).toBe(404_000);
  });

  it("期限の 1ms 前の取り消しは running のまま戻る", () => {
    const s = must(next(begin(advanceInput, 0), { stepId: "s-1", now: 55_000 }));
    const back = must(undoAdvance(s, { toId: "s-2", now: 59_999 }));
    expect(back.phase).toBe("running");
  });
});

describe("undoAdvance（終了）", () => {
  it("終了を取り消すと最後のステップに戻り、終了の確定が消えて続きから進む", () => {
    const s = finishedAt();
    expect(s.phase).toBe("finished");
    const back = must(undoAdvance(s, { toId: null, now: 7000 }));
    expect(back.phase).toBe("running");
    expect(back.currentId).toBe("s-5");
    expect(back.finishedAtMs).toBeNull();
    expect(back.steps[4]!.spentMs).toBeNull();
    // 最後のステップは 4000 から続いている
    expect(toView(back, 7000).stepTimerMs).toBe(3000);
    expect(toView(back, 7000).runElapsedMs).toBe(7000);
  });

  it("取り消した後にもう一度終了すると、所要は取り消し分を含み、一覧の合計の差が合う", () => {
    const back = must(undoAdvance(finishedAt(), { toId: null, now: 7000 }));
    const again = must(next(back, { stepId: "s-5", now: 9000 }));
    expect(again.phase).toBe("finished");
    expect(again.finishedAtMs).toBe(9000);
    const v = toView(again, 9000);
    const sum = summaryOf(v);
    expect(sum.rows.at(-1)!.spentMs).toBe(5000);
    expect(sum.rows.reduce((t, r) => t + r.diffMs, 0)).toBe(sum.driftMs);
  });

  it("終了を取り消すのに、ステップの ID を載せても合わない（終了は null で識別する）", () => {
    const s = finishedAt();
    expect(undoAdvance(s, { toId: "s-5", now: 6000 })._unsafeUnwrap()).toBe(s);
  });
});

describe("undoAdvance（拒む・何もしない）", () => {
  it("進んだ先と違う ID なら何もしない（古い画面の押下で二重に戻らない）", () => {
    const s = advancedOnce();
    expect(undoAdvance(s, { toId: "s-3", now: 12_000 })._unsafeUnwrap()).toBe(s);
    expect(undoAdvance(s, { toId: null, now: 12_000 })._unsafeUnwrap()).toBe(s);
  });

  it("期限（窓）を過ぎたら何もしない。窓の最後の 1ms 前までは戻せる", () => {
    const s = advancedOnce(); // 進んだのは 11000
    expect(must(undoAdvance(s, { toId: "s-2", now: 11_000 + UNDO_WINDOW_MS - 1 })).currentId).toBe("s-1");
    expect(undoAdvance(s, { toId: "s-2", now: 11_000 + UNDO_WINDOW_MS })._unsafeUnwrap()).toBe(s);
    expect(undoAdvance(s, { toId: "s-2", now: 11_000 + UNDO_WINDOW_MS + 1 })._unsafeUnwrap()).toBe(s);
  });

  it("窓は 10 秒である", () => {
    expect(UNDO_WINDOW_MS).toBe(10_000);
  });

  it("取り消した後にもう一度取り消しても何もしない（2 人目の押下で二重に戻らない）", () => {
    const back = must(undoAdvance(advancedOnce(), { toId: "s-2", now: 12_000 }));
    expect(undoAdvance(back, { toId: "s-2", now: 12_500 })._unsafeUnwrap()).toBe(back);
  });

  it("直前に進んだのが別のステップなら、前の進みは取り消せない（取り消せるのは直前の 1 回だけ）", () => {
    let s = advancedOnce();
    s = must(next(s, { stepId: "s-2", now: 12_000 }));
    expect(undoAdvance(s, { toId: "s-2", now: 13_000 })._unsafeUnwrap()).toBe(s);
    expect(must(undoAdvance(s, { toId: "s-3", now: 13_000 })).currentId).toBe("s-2");
  });

  it("開始前は AGENDA_NOT_STARTED", () => {
    const idle = must(replaceScenario(INITIAL_AGENDA_STATE, kptInput));
    expect(codeOf(undoAdvance(idle, { toId: "s-2", now: 0 }))).toBe("AGENDA_NOT_STARTED");
  });

  it("進んだ記録が無い（開始しただけ）なら何もしない", () => {
    const s = begin();
    expect(undoAdvance(s, { toId: "s-2", now: 2000 })._unsafeUnwrap()).toBe(s);
  });

  it("最初からやり直すと、進んだ記録は消える", () => {
    const s = must(reset(advancedOnce()));
    expect(s.lastAdvance).toBeNull();
  });
});

describe("toView の undo", () => {
  it("進んだ直後は、進んだ先と窓の残りを載せる", () => {
    const v = toView(advancedOnce(), 14_000);
    expect(v.undo).toEqual({ toId: "s-2", remainingMs: UNDO_WINDOW_MS - 3000 });
  });

  it("終了のときの進んだ先は null", () => {
    expect(toView(finishedAt(), 5000).undo).toEqual({ toId: null, remainingMs: UNDO_WINDOW_MS });
  });

  it("窓を過ぎたら null", () => {
    expect(toView(advancedOnce(), 11_000 + UNDO_WINDOW_MS).undo).toBeNull();
  });

  it("進んだ記録が無ければ null", () => {
    expect(toView(begin(), 2000).undo).toBeNull();
    expect(toView(INITIAL_AGENDA_STATE, 0).undo).toBeNull();
  });

  it("取り消した後は null", () => {
    const back = must(undoAdvance(advancedOnce(), { toId: "s-2", now: 12_000 }));
    expect(toView(back, 12_000).undo).toBeNull();
  });
});

describe("advanceView の undo", () => {
  it("経過で窓の残りが減り、尽きたら null になる（終了・開始前でも）", () => {
    const v = toView(advancedOnce(), 12_000);
    expect(advanceView(v, 4000).undo).toEqual({ toId: "s-2", remainingMs: v.undo!.remainingMs - 4000 });
    expect(advanceView(v, v.undo!.remainingMs).undo).toBeNull();
    const f = toView(finishedAt(), 5000);
    expect(advanceView(f, 3000).undo).toEqual({ toId: null, remainingMs: UNDO_WINDOW_MS - 3000 });
    expect(advanceView(f, UNDO_WINDOW_MS).undo).toBeNull();
  });

  it("窓が無ければそのまま null", () => {
    expect(advanceView(toView(begin(), 2000), 3000).undo).toBeNull();
  });
});
