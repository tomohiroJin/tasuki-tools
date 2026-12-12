import { describe, expect, it } from "vitest";
import {
  INITIAL_AMIDA_STATE,
  claim,
  fill,
  revealDurationMs,
  start,
  swap,
  toView,
  type AmidaState,
} from "../src/index.js";
import { alice, bob, carol, zero } from "./support.js";

const present = [alice, bob, carol];

const started = (hidden: boolean): AmidaState =>
  start(INITIAL_AMIDA_STATE, { destinations: ["朝会", "レビュー"], memberIds: [alice.id, bob.id, carol.id], hidden }, { by: alice, present, random: zero })._unsafeUnwrap();

const opened = (hidden: boolean): AmidaState => fill(started(hidden), { random: zero, nowMs: 1000 })._unsafeUnwrap();

describe("toView", () => {
  it("回が無ければ null", () => {
    expect(toView(INITIAL_AMIDA_STATE, alice.id, 0)).toBeNull();
  });

  it("伏せた選ぶ段: destinations と result のキーを作らない", () => {
    const s = claim(started(true), 2, bob.id, { random: zero, nowMs: 0 })._unsafeUnwrap();
    const v = toView(s, alice.id, 0)!;
    expect(v).toEqual({
      seq: 1,
      phase: "picking",
      hidden: true,
      lineCount: 3,
      quota: 1,
      members: [alice, bob, carol],
      lines: [{ owner: null }, { owner: null }, { owner: bob.id }],
      startedBy: alice,
      ladder: { rungs: s.round!.ladder.rungs, rows: s.round!.ladder.rows },
    });
    expect("destinations" in v).toBe(false);
    expect("result" in v).toBe(false);
    expect(JSON.stringify(v)).not.toContain("朝会");
  });

  it("選ぶ段でも横線（ladder）を配るが、slots・permutation のキーはどこにも無い", () => {
    for (const hidden of [true, false]) {
      const text = JSON.stringify(toView(started(hidden), alice.id, 0));
      expect(text).toContain('"ladder"');
      expect(text).not.toContain("slots");
      expect(text).not.toContain("permutation");
    }
  });

  it("伏せない選ぶ段: 行き先は載せるが、result のキーは作らない", () => {
    const v = toView(started(false), alice.id, 0)!;
    expect(v.destinations).toEqual(["朝会", "レビュー", null]);
    expect("result" in v).toBe(false);
  });

  it("伏せていても、開いた後は行き先と結果を載せる", () => {
    const s = opened(true);
    const round = s.round!;
    if (round.phase !== "revealed") expect.fail("開いていない");
    const v = toView(s, bob.id, 1500)!;
    expect(v.phase).toBe("revealed");
    expect(v.destinations).toEqual(["朝会", "レビュー", null]);
    expect(v.result).toEqual({
      permutation: round.reveal.permutation,
      slots: round.reveal.slots,
      owners: round.reveal.owners,
      drawnOwners: round.reveal.drawnOwners,
      durationMs: revealDurationMs(3),
      elapsedMs: 500,
    });
  });

  it("経過は 0 から durationMs の間に収め、整数に切り捨てる", () => {
    const s = opened(true);
    const duration = revealDurationMs(3);
    expect(toView(s, alice.id, 900)!.result!.elapsedMs).toBe(0);
    expect(toView(s, alice.id, 1000.9)!.result!.elapsedMs).toBe(0);
    expect(toView(s, alice.id, 1234.7)!.result!.elapsedMs).toBe(234);
    expect(toView(s, alice.id, 1000 + duration + 10_000)!.result!.elapsedMs).toBe(duration);
  });

  it("手直しした担当を載せ、くじで決まった担当も残す", () => {
    const s = opened(false);
    const end = 1000 + revealDurationMs(3);
    const v = toView(swap(s, 0, 1, end)._unsafeUnwrap(), alice.id, end)!;
    expect(v.result!.owners).toEqual([v.result!.drawnOwners[1], v.result!.drawnOwners[0], v.result!.drawnOwners[2]]);
  });

  it("投影は状態の配列を共有しない（書き換えても状態に響かない）", () => {
    const s = opened(false);
    const v = toView(s, alice.id, 0)!;
    v.destinations![0] = "x";
    v.members[0]!.name = "x";
    v.result!.owners[0] = "x";
    expect(s.round!.destinations[0]).toBe("朝会");
    expect(s.round!.members[0]!.name).toBe(alice.name);
    if (s.round!.phase === "revealed") expect(s.round!.reveal.owners[0]).not.toBe("x");
  });
});
