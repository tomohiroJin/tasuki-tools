import { describe, expect, it } from "vitest";
import {
  INITIAL_AMIDA_STATE,
  claim,
  fill,
  revealDurationMs,
  swap,
  toView,
  trace,
  type AmidaState,
} from "../src/index.js";
import { alice, bob, carol, seeded, startWith, zero } from "./support.js";

const started = (hidden: boolean, seed?: number): AmidaState =>
  startWith(["朝会", "レビュー"], {
    hidden,
    memberIds: [alice.id, bob.id, carol.id],
    random: seed === undefined ? zero : seeded(seed),
  })._unsafeUnwrap();

const opened = (hidden: boolean): AmidaState => fill(started(hidden), { random: zero, nowMs: 1000 })._unsafeUnwrap();

describe("toView", () => {
  it("回が無ければ null", () => {
    expect(toView(INITIAL_AMIDA_STATE, alice.id, 0)).toBeNull();
  });

  it("伏せた選ぶ段: 名前の一覧は載せる。slots・permutation・result のキーは作らない", () => {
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
      destinations: ["朝会", "レビュー", null],
    });
    expect("slots" in v).toBe(false);
    expect("result" in v).toBe(false);
    expect("permutation" in v).toBe(false);
  });

  it("選ぶ段でも横線（ladder）を配る。伏せる回は slots・permutation のキーがどこにも無い", () => {
    const text = JSON.stringify(toView(started(true), alice.id, 0));
    expect(text).toContain('"ladder"');
    expect(text).not.toContain("slots");
    expect(text).not.toContain("permutation");
  });

  it("伏せない選ぶ段: 行き先の名前と slots を載せる。result のキーは作らない", () => {
    const s = started(false, 3);
    const v = toView(s, alice.id, 0)!;
    expect(v.destinations).toEqual(["朝会", "レビュー", null]);
    expect(v.slots).toEqual([...s.round!.slots!]);
    expect(v.slots).toHaveLength(3);
    expect("result" in v).toBe(false);
    expect(JSON.stringify(v)).not.toContain("permutation");
  });

  it("伏せない回の写しから組んだ行き先（slots[trace(縦線)]）は、開いた後の permutation と一致する", () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const picking = toView(started(false, seed), alice.id, 0)!;
      const bottoms = trace(picking.ladder.rungs, picking.ladder.rows, picking.lineCount);
      const seen = bottoms.map((b) => picking.slots![b]);
      const opened = fill(started(false, seed), { random: seeded(99), nowMs: 0 })._unsafeUnwrap();
      const after = toView(opened, alice.id, 0)!;
      expect(after.result!.permutation).toEqual(seen);
      expect(after.result!.slots).toEqual(picking.slots);
    }
  });

  it("伏せない回の slots は、開いた後も写しに残る。伏せる回は開いても上の層に slots は無い（result の中だけ）", () => {
    const open = toView(fill(started(false), { random: zero, nowMs: 0 })._unsafeUnwrap(), alice.id, 0)!;
    expect(open.slots).toEqual(open.result!.slots);
    const hid = toView(fill(started(true), { random: zero, nowMs: 0 })._unsafeUnwrap(), alice.id, 0)!;
    expect("slots" in hid).toBe(false);
    expect(hid.result!.slots).toHaveLength(3);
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
    v.destinations[0] = "x";
    v.slots![0] = 99;
    v.members[0]!.name = "x";
    v.result!.owners[0] = "x";
    expect(s.round!.destinations[0]).toBe("朝会");
    expect(s.round!.slots![0]).not.toBe(99);
    expect(s.round!.members[0]!.name).toBe(alice.name);
    if (s.round!.phase === "revealed") expect(s.round!.reveal.owners[0]).not.toBe("x");
  });
});
