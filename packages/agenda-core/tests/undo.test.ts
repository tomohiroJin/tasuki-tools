/**
 * 「次へ」の直後の取り消し（#771 の 1 切れ目）。
 *
 * 次へ（手で押した・時間切れの自動・最後のステップでの終了）の直後、`UNDO_WINDOW_MS` の間だけ、前のステップへ戻せる。
 * 戻すと前のステップは続きから進む（間に流れた時間は前のステップに足す）。進んだ先は始まっていなかった扱いに戻る。
 */
import { describe, expect, it } from "vitest";
import { INITIAL_AGENDA_STATE, advanceIfDue, deadlineOf, extend, next, pause, replaceScenario, reset, resume, setSkipped, start, toView, undoAdvance } from "../src/agenda.js";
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
/** 状態が持つ直前の進みの通番を載せて取り消す（記録が無いときは当たらない通番） */
const undoAt = (s: AgendaState, toId: string | null, now: number) => undoAdvance(s, { toId, seq: s.lastAdvance?.seq ?? -1, now });
/** s-1 を 10 秒で次へ → s-2 */
const advancedOnce = (): AgendaState => must(next(begin(), { stepId: "s-1", now: 11_000 }));
const finishedAt = (): AgendaState => {
  let s = begin(kptInput, 0);
  for (let i = 1; i <= 5; i++) s = must(next(s, { stepId: `s-${i}`, now: i * 1000 }));
  return s; // 終了は 5000
};

describe("undoAdvance（手で押した次へ）", () => {
  it("前のステップに戻り、間に流れた時間は前のステップに足される", () => {
    const s = must(undoAt(advancedOnce(), "s-2", 16_000));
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
    const s = must(undoAt(advancedOnce(), "s-2", 16_000));
    expect(s.steps[1]!.spentMs).toBeNull();
    expect(s.stepStartedAt).toBe(1000);
    expect(s.runningSince).toBe(1000);
    expect(s.accumulatedMs).toBe(0);
  });

  it("取り消した後にもう一度進むと、所要には間に流れた時間が入る", () => {
    const undone = must(undoAt(advancedOnce(), "s-2", 16_000));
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
    const back = must(undoAt(s, "s-3", 6000));
    expect(back.currentId).toBe("s-1");
    expect(back.steps[1]).toMatchObject({ skipped: true, spentMs: null });
  });

  it("取り消しの間に進んだ先を延長・後ろを飛ばしていても、その操作は残る", () => {
    let s = advancedOnce();
    s = must(extend(s, { stepId: "s-2", minutes: 3 }));
    s = must(setSkipped(s, { stepId: "s-4", skipped: true }));
    const back = must(undoAt(s, "s-2", 12_000));
    expect(back.steps[1]!.extensionSec).toBe(180);
    expect(back.steps[3]!.skipped).toBe(true);
  });

  it("一時停止中に押した次へは、取り消すと一時停止のまま戻る（止まっていた計時は動かない）", () => {
    const paused = must(pause(begin(), 4000));
    const s = must(next(paused, { stepId: "s-1", now: 6000 }));
    expect(s.phase).toBe("running");
    const back = must(undoAt(s, "s-2", 8000));
    expect(back.phase).toBe("paused");
    expect(back.currentId).toBe("s-1");
    expect(back.runningSince).toBeNull();
    expect(back.accumulatedMs).toBe(3000);
    expect(toView(back, 9000).stepTimerMs).toBe(3000);
  });

  it("手で押した次へで、戻した区切りの期限がまだ先なら running に戻る", () => {
    const s = must(next(begin(advanceInput, 0), { stepId: "s-1", now: 20_000 }));
    const back = must(undoAt(s, "s-2", 29_000));
    expect(back.phase).toBe("running");
    expect(deadlineOf(back)).toBe(60_000);
  });
});

describe("undoAdvance（自動で次へ）", () => {
  it("期限を過ぎた自動の次へを取り消すと、進む前の位相で戻り、その区切りの自動の次へは止まる（すぐまた自動で進まない）", () => {
    const s = advanceIfDue(begin(advanceInput, 0), 62_000);
    expect(s.currentId).toBe("s-2");
    const back = must(undoAt(s, "s-2", 65_000));
    // 進む前の位相（running）で戻る。計時は進む前の続き（開始 0 から）
    expect(back.phase).toBe("running");
    expect(back.currentId).toBe("s-1");
    expect(back.runningSince).toBe(0);
    expect(back.accumulatedMs).toBe(0);
    // 超過を許して、自動の次へを止める。取り消した後に時間が経っても進まない
    expect(deadlineOf(back)).toBeNull();
    expect(advanceIfDue(back, 999_999)).toBe(back);
  });

  it("自動の次へを止めた区切りは、人の「次へ」で進め、所要は実際の経過と合う", () => {
    const s = advanceIfDue(begin(advanceInput, 0), 62_000);
    const back = must(undoAt(s, "s-2", 68_000));
    expect(advanceIfDue(back, 188_000)).toBe(back);
    const moved = must(next(back, { stepId: "s-1", now: 188_000 }));
    expect(moved.currentId).toBe("s-2");
    expect(moved.steps[0]!.spentMs).toBe(188_000);
    const v = toView(moved, 188_000);
    expect(summaryOf(v).rows[0]!.spentMs).toBe(188_000);
  });

  it("一時停止で戻した後に再開しても、自動で進まない（止めた区切りは超過を続ける）", () => {
    const s = advanceIfDue(begin(advanceInput, 0), 62_000);
    const back = must(undoAt(s, "s-2", 68_000));
    const p = must(pause(back, 70_000));
    const r = must(resume(p, 188_000));
    expect(r.phase).toBe("running");
    expect(deadlineOf(r)).toBeNull();
    expect(advanceIfDue(r, 999_999)).toBe(r);
  });

  it("自動の次へを止めた区切りを離れたら解ける（次の自動で次への区切りはまた自動で進む）", () => {
    const both: ScenarioInput = {
      title: "自動 2 つ",
      steps: [
        { name: "A", durationSec: 60, onTimeout: "advance" },
        { name: "B", durationSec: 60, onTimeout: "advance" },
        { name: "C", durationSec: 60, onTimeout: "wait" },
      ],
    };
    const s = advanceIfDue(begin(both, 0), 62_000);
    const back = must(undoAt(s, "s-2", 65_000));
    expect(deadlineOf(back)).toBeNull();
    const moved = must(next(back, { stepId: "s-1", now: 70_000 }));
    expect(moved.currentId).toBe("s-2");
    expect(deadlineOf(moved)).toBe(130_000);
    expect(advanceIfDue(moved, 130_000).currentId).toBe("s-3");
  });

  it("止めた区切りで取り消した進みをもう一度取り消すと、取り消した先でも期限が過ぎていれば止まる", () => {
    const both: ScenarioInput = {
      title: "自動 2 つ",
      steps: [
        { name: "A", durationSec: 60, onTimeout: "advance" },
        { name: "B", durationSec: 60, onTimeout: "advance" },
      ],
    };
    const s = advanceIfDue(begin(both, 0), 62_000);
    const back = must(undoAt(s, "s-2", 65_000));
    const moved = must(next(back, { stepId: "s-1", now: 70_000 }));
    const again = must(undoAt(moved, "s-2", 72_000));
    expect(again.currentId).toBe("s-1");
    expect(deadlineOf(again)).toBeNull();
  });

  it("一時停止を挟んだ区切りは、積算した計時を含めて持ち時間を過ぎたかを判断する", () => {
    let s = begin(advanceInput, 0);
    s = must(pause(s, 50_000));
    s = must(resume(s, 52_000));
    s = must(next(s, { stepId: "s-1", now: 57_000 }));
    // 計時は、止める前の積算 50_000 ＋ 再開（52_000）から取り消し（62_000）までの 10_000 ＝ 60_000（持ち時間ちょうど）
    const back = must(undoAt(s, "s-2", 62_000));
    expect(deadlineOf(back)).toBeNull();
    expect(advanceIfDue(back, 999_999)).toBe(back);
  });

  it("期限をまだ過ぎていない自動の区切りへ戻したときは止めない（自動の次へが続きから効く）", () => {
    const s = must(next(begin(advanceInput, 0), { stepId: "s-1", now: 20_000 }));
    const back = must(undoAt(s, "s-2", 25_000));
    expect(deadlineOf(back)).toBe(60_000);
    expect(advanceIfDue(back, 60_000).currentId).toBe("s-2");
  });

  it("自動で進んだ期限ちょうどから数えて窓の中なら取り消せる（発火の遅れで窓を食わない）", () => {
    const s = advanceIfDue(begin(advanceInput, 0), 62_000);
    // 進んだのは期限 60000。取り消しは 60000 + 窓の手前まで
    expect(must(undoAt(s, "s-2", 60_000 + UNDO_WINDOW_MS - 1)).currentId).toBe("s-1");
    expect(undoAt(s, "s-2", 60_000 + UNDO_WINDOW_MS)._unsafeUnwrap()).toBe(s);
  });

  it("手で押した次へでも、押してから戻すまでに期限を過ぎた区切りは、自動の次へを止めて戻る", () => {
    const s = must(next(begin(advanceInput, 0), { stepId: "s-1", now: 55_000 }));
    // 取り消しが 62 秒（前のステップの期限 60 秒を過ぎた）。窓は 55 秒からの 10 秒
    const back = must(undoAt(s, "s-2", 62_000));
    expect(back.phase).toBe("running");
    expect(back.accumulatedMs).toBe(0);
    expect(deadlineOf(back)).toBeNull();
    expect(advanceIfDue(back, 999_999)).toBe(back);
  });

  it("期限ちょうどでの取り消しも、自動の次へを止めて戻る（期限 = 取り消しの時刻）", () => {
    const s = must(next(begin(advanceInput, 0), { stepId: "s-1", now: 55_000 }));
    const back = must(undoAt(s, "s-2", 60_000));
    expect(back.phase).toBe("running");
    expect(deadlineOf(back)).toBeNull();
  });

  it("押すまで待つ区切りは、持ち時間を過ぎていても（オーバー中でも）running のまま戻る（止めない）", () => {
    // kpt の s-1 は 5 分（300 秒）の wait。開始 1000 の 400_000 でオーバー中に次へ → 405_000 に取り消す
    const s = must(next(begin(), { stepId: "s-1", now: 400_000 }));
    const back = must(undoAt(s, "s-2", 405_000));
    expect(back.phase).toBe("running");
    expect(toView(back, 405_000).stepTimerMs).toBe(404_000);
    // 止めるのは自動で次へだけ。押すまで待つ区切りの期限（オーバーの数え始め）は動かさない
    expect(deadlineOf(back)).toBe(301_000);
  });

  it("期限の 1ms 前の取り消しは、止めずに running のまま戻る", () => {
    const s = must(next(begin(advanceInput, 0), { stepId: "s-1", now: 55_000 }));
    const back = must(undoAt(s, "s-2", 59_999));
    expect(back.phase).toBe("running");
    expect(deadlineOf(back)).toBe(60_000);
  });
});

describe("undoAdvance（終了）", () => {
  it("終了を取り消すと最後のステップに戻り、終了の確定が消えて続きから進む", () => {
    const s = finishedAt();
    expect(s.phase).toBe("finished");
    const back = must(undoAt(s, null, 7000));
    expect(back.phase).toBe("running");
    expect(back.currentId).toBe("s-5");
    expect(back.finishedAtMs).toBeNull();
    expect(back.steps[4]!.spentMs).toBeNull();
    // 最後のステップは 4000 から続いている
    expect(toView(back, 7000).stepTimerMs).toBe(3000);
    expect(toView(back, 7000).runElapsedMs).toBe(7000);
  });

  it("取り消した後にもう一度終了すると、所要は取り消し分を含み、一覧の合計の差が合う", () => {
    const back = must(undoAt(finishedAt(), null, 7000));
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
    expect(undoAt(s, "s-5", 6000)._unsafeUnwrap()).toBe(s);
  });
});

describe("undoAdvance（拒む・何もしない）", () => {
  it("進んだ先と違う ID なら何もしない（古い画面の押下で二重に戻らない）", () => {
    const s = advancedOnce();
    expect(undoAt(s, "s-3", 12_000)._unsafeUnwrap()).toBe(s);
    expect(undoAt(s, null, 12_000)._unsafeUnwrap()).toBe(s);
  });

  it("期限（窓）を過ぎたら何もしない。窓の最後の 1ms 前までは戻せる", () => {
    const s = advancedOnce(); // 進んだのは 11000
    expect(must(undoAt(s, "s-2", 11_000 + UNDO_WINDOW_MS - 1)).currentId).toBe("s-1");
    expect(undoAt(s, "s-2", 11_000 + UNDO_WINDOW_MS)._unsafeUnwrap()).toBe(s);
    expect(undoAt(s, "s-2", 11_000 + UNDO_WINDOW_MS + 1)._unsafeUnwrap()).toBe(s);
  });

  it("窓は 10 秒である", () => {
    expect(UNDO_WINDOW_MS).toBe(10_000);
  });

  it("取り消した後にもう一度取り消しても何もしない（2 人目の押下で二重に戻らない）", () => {
    const back = must(undoAt(advancedOnce(), "s-2", 12_000));
    expect(undoAt(back, "s-2", 12_500)._unsafeUnwrap()).toBe(back);
  });

  it("進むたびに通番が 1 増え、進みの記録と写しの取り消しがその通番を運ぶ", () => {
    const first = advancedOnce();
    expect(first.advanceSeq).toBe(1);
    expect(first.lastAdvance!.seq).toBe(1);
    const second = must(next(first, { stepId: "s-2", now: 12_000 }));
    expect(second.advanceSeq).toBe(2);
    expect(toView(second, 13_000).undo).toMatchObject({ toId: "s-3", seq: 2 });
  });

  it("取り消した後に同じ先へもう一度進むと、遅れて届いた古い取り消し（同じ toId・前の通番）は当たらない", () => {
    const first = advancedOnce(); // s-1 → s-2・通番 1
    const undone = must(undoAdvance(first, { toId: "s-2", seq: 1, now: 12_000 }));
    const again = must(next(undone, { stepId: "s-1", now: 13_000 })); // もう一度 s-1 → s-2・通番 2
    expect(again.currentId).toBe("s-2");
    expect(again.lastAdvance!.seq).toBe(2);
    // 古い取り消し（通番 1）は何もしない
    expect(undoAdvance(again, { toId: "s-2", seq: 1, now: 14_000 })._unsafeUnwrap()).toBe(again);
    // 新しい取り消し（通番 2）は効く
    expect(must(undoAdvance(again, { toId: "s-2", seq: 2, now: 14_000 })).currentId).toBe("s-1");
  });

  it("最初からやり直しても、シナリオを置き換えても、通番は 0 に戻らず引き継ぐ", () => {
    expect(must(reset(advancedOnce())).advanceSeq).toBe(1);
    expect(must(replaceScenario(must(reset(advancedOnce())), kptInput)).advanceSeq).toBe(1);
    expect(INITIAL_AGENDA_STATE.advanceSeq).toBe(0);
  });

  it("最初からやり直して同じ先へ進んでも、やり直す前の遅れた取り消し（同じ toId・前の通番）は当たらない（/code-review の指摘）", () => {
    const before = advancedOnce(); // s-1 → s-2・通番 1
    const again = must(next(must(start(must(reset(before)), 12_000)), { stepId: "s-1", now: 13_000 })); // やり直して s-1 → s-2
    expect(again.currentId).toBe("s-2");
    expect(undoAdvance(again, { toId: "s-2", seq: 1, now: 14_000 })._unsafeUnwrap()).toBe(again);
    expect(must(undoAt(again, "s-2", 14_000)).currentId).toBe("s-1");
  });

  it("直前に進んだのが別のステップなら、前の進みは取り消せない（取り消せるのは直前の 1 回だけ）", () => {
    let s = advancedOnce();
    s = must(next(s, { stepId: "s-2", now: 12_000 }));
    expect(undoAt(s, "s-2", 13_000)._unsafeUnwrap()).toBe(s);
    expect(must(undoAt(s, "s-3", 13_000)).currentId).toBe("s-2");
  });

  it("開始前は AGENDA_NOT_STARTED", () => {
    const idle = must(replaceScenario(INITIAL_AGENDA_STATE, kptInput));
    expect(codeOf(undoAt(idle, "s-2", 0))).toBe("AGENDA_NOT_STARTED");
  });

  it("進んだ記録が無い（開始しただけ）なら何もしない", () => {
    const s = begin();
    expect(undoAt(s, "s-2", 2000)._unsafeUnwrap()).toBe(s);
  });

  it("最初からやり直すと、進んだ記録は消える", () => {
    const s = must(reset(advancedOnce()));
    expect(s.lastAdvance).toBeNull();
  });
});

describe("toView の undo", () => {
  it("進んだ直後は、進んだ先と窓の残りを載せる", () => {
    const v = toView(advancedOnce(), 14_000);
    expect(v.undo).toEqual({ toId: "s-2", seq: 1, remainingMs: UNDO_WINDOW_MS - 3000 });
  });

  it("終了のときの進んだ先は null", () => {
    expect(toView(finishedAt(), 5000).undo).toEqual({ toId: null, seq: 5, remainingMs: UNDO_WINDOW_MS });
  });

  it("窓を過ぎたら null", () => {
    expect(toView(advancedOnce(), 11_000 + UNDO_WINDOW_MS).undo).toBeNull();
  });

  it("進んだ記録が無ければ null", () => {
    expect(toView(begin(), 2000).undo).toBeNull();
    expect(toView(INITIAL_AGENDA_STATE, 0).undo).toBeNull();
  });

  it("取り消した後は null", () => {
    const back = must(undoAt(advancedOnce(), "s-2", 12_000));
    expect(toView(back, 12_000).undo).toBeNull();
  });
});

describe("advanceView の undo", () => {
  it("経過で窓の残りが減り、尽きたら null になる（終了・開始前でも）", () => {
    const v = toView(advancedOnce(), 12_000);
    expect(advanceView(v, 4000).undo).toEqual({ toId: "s-2", seq: 1, remainingMs: v.undo!.remainingMs - 4000 });
    expect(advanceView(v, v.undo!.remainingMs).undo).toBeNull();
    const f = toView(finishedAt(), 5000);
    expect(advanceView(f, 3000).undo).toEqual({ toId: null, seq: 5, remainingMs: UNDO_WINDOW_MS - 3000 });
    expect(advanceView(f, UNDO_WINDOW_MS).undo).toBeNull();
  });

  it("窓が無ければそのまま null", () => {
    expect(advanceView(toView(begin(), 2000), 3000).undo).toBeNull();
  });
});

describe("next の通番（#833・取り消した後の古い画面の「次へ」）", () => {
  it("次へ → 取り消す → 取り消し前の通番を載せた古い「次へ」は、もう一度進まない（同じ参照）", () => {
    // A: s-1 → s-2（通番 0 → 1）。取り消すと s-1 に戻る（通番は 1 のまま）
    const undone = must(undoAt(advancedOnce(), "s-2", 12_000));
    expect(undone.advanceSeq).toBe(1);
    // B の画面は進む前（s-1・通番 0）のまま。stepId だけなら一致するが、通番が違うので捨てる
    expect(must(next(undone, { stepId: "s-1", seq: 0, now: 13_000 }))).toBe(undone);
  });

  it("いまの通番と同じなら進む", () => {
    const undone = must(undoAt(advancedOnce(), "s-2", 12_000));
    const s = must(next(undone, { stepId: "s-1", seq: undone.advanceSeq, now: 13_000 }));
    expect(s.currentId).toBe("s-2");
  });

  it("通番を載せない「次へ」（古い画面）は、今までどおり stepId だけで判断して進む", () => {
    const undone = must(undoAt(advancedOnce(), "s-2", 12_000));
    expect(must(next(undone, { stepId: "s-1", now: 13_000 })).currentId).toBe("s-2");
  });
});
