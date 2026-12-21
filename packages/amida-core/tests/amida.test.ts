import { describe, expect, it } from "vitest";
import {
  INITIAL_AMIDA_STATE,
  MAX_DESTINATION_LENGTH,
  MAX_LINES,
  claim,
  claimableCount,
  fill,
  pruneDraft,
  quotaOf,
  reset,
  revealDurationMs,
  setDraft,
  start,
  swap,
  trace,
  unclaim,
  type AmidaState,
  type RevealedRound,
  type Round,
} from "../src/index.js";
import { alice, bob, carol, cycle, dave, roster, seeded, startWith, withDraft, zero } from "./support.js";

const started = (
  destinations: readonly string[],
  memberIds: readonly string[],
  options: { hidden?: boolean; state?: AmidaState } = {},
): AmidaState => startWith(destinations, { memberIds, ...options })._unsafeUnwrap();

const roundOf = (s: AmidaState): Round => {
  if (s.round === null) expect.fail("回が無い");
  return s.round;
};

const revealedOf = (s: AmidaState): RevealedRound => {
  const r = roundOf(s);
  if (r.phase !== "revealed") expect.fail("開いていない");
  return r;
};

const ctx = { random: zero, nowMs: 1000 };

const mustClaim = (s: AmidaState, line: number, by: string): AmidaState => claim(s, line, by, ctx)._unsafeUnwrap();

describe("quotaOf", () => {
  it("⌈縦線 ÷ 人数⌉", () => {
    expect(quotaOf(10, 5)).toBe(2);
    expect(quotaOf(11, 5)).toBe(3);
    expect(quotaOf(3, 3)).toBe(1);
    expect(quotaOf(2, 1)).toBe(2);
  });
});

describe("start（共有の用意から始める）", () => {
  const rosterIds = roster.map((p) => p.id);
  const ctxOf = (present = roster) => ({ by: alice, present, random: zero, nowMs: 0 });

  it("行き先を展開して trim し、割り振る人を present から（外した人を除いて）名簿の順に写し、回の番号を進める", () => {
    const drafted = setDraft(
      INITIAL_AMIDA_STATE,
      { rows: [{ id: "a", name: "  朝会 ", count: 1 }, { id: "b", name: "レビュー", count: 2 }], excluded: [carol.id, dave.id], hidden: false },
      bob,
      rosterIds,
    )._unsafeUnwrap();
    const s = start(drafted, { rev: drafted.draft.rev }, ctxOf())._unsafeUnwrap();
    expect(s.seq).toBe(1);
    const r = roundOf(s);
    expect(r).toEqual({
      seq: 1,
      startedBy: alice,
      hidden: false,
      ladder: r.ladder,
      slots: r.slots,
      destinations: ["朝会", "レビュー 1", "レビュー 2"],
      members: [alice, bob],
      guestIds: [],
      claims: [null, null, null],
      phase: "picking",
    });
    expect(s.draft).toBe(drafted.draft);
  });

  it("割り振る人は、いまあみだを開いている人から外した人を引いた集まり（開いていない人・外した人は入らない）", () => {
    const present = [alice, carol, dave];
    const s = startWith(["a", "b"], { present, memberIds: [alice.id, carol.id, dave.id] });
    expect(roundOf(s._unsafeUnwrap()).members).toEqual([alice, carol, dave]);
    // 外した人は入らない
    const base = withDraft(INITIAL_AMIDA_STATE, ["a", "b"], { memberIds: [alice.id, bob.id, carol.id] });
    expect(base.draft.excluded).toEqual([dave.id]);
    const r = start(base, { rev: base.draft.rev }, { by: alice, present: [alice, bob, dave], random: zero, nowMs: 0 })._unsafeUnwrap();
    expect(roundOf(r).members).toEqual([alice, bob]);
  });

  it("後から開いた人（外されていない）は入った状態で割り振る人に入る", () => {
    const base = withDraft(INITIAL_AMIDA_STATE, ["a", "b"], { memberIds: [alice.id] });
    const r = start(base, { rev: base.draft.rev }, { by: alice, present: [alice, bob], random: zero, nowMs: 0 })._unsafeUnwrap();
    // 外したのは bob・carol・dave。bob は外されたまま
    expect(roundOf(r).members).toEqual([alice]);
    const open = setDraft(INITIAL_AMIDA_STATE, { rows: [{ id: "a", name: "a", count: 1 }, { id: "b", name: "b", count: 1 }], excluded: [], hidden: true }, alice, rosterIds)._unsafeUnwrap();
    const r2 = start(open, { rev: open.draft.rev }, { by: alice, present: [alice, bob, dave], random: zero, nowMs: 0 })._unsafeUnwrap();
    expect(roundOf(r2).members).toEqual([alice, bob, dave]);
  });

  it("名前は始めた時点の写し（present の余計なキーを持ち込まない）", () => {
    const drafted = withDraft(INITIAL_AMIDA_STATE, ["a", "b"], { memberIds: [bob.id] });
    const s = start(
      drafted,
      { rev: drafted.draft.rev },
      { by: { ...alice, extra: 1 } as typeof alice, present: [{ ...bob, extra: 2 } as typeof bob], random: zero, nowMs: 0 },
    )._unsafeUnwrap();
    expect(roundOf(s).members).toEqual([bob]);
    expect(roundOf(s).startedBy).toEqual(alice);
  });

  it("縦線の本数は行き先と人数の大きい方。足りない行き先は null（当番なし）", () => {
    const r = roundOf(started(["朝会"], [alice.id, bob.id, carol.id]));
    expect(r.destinations).toEqual(["朝会", null, null]);
    expect(r.claims).toEqual([null, null, null]);
    const r2 = roundOf(started(["a", "b", "c", "d"], [alice.id]));
    expect(r2.destinations).toEqual(["a", "b", "c", "d"]);
  });

  it("版（rev）が違えば AMIDA_DRAFT_CHANGED で拒み、状態は変えない", () => {
    const drafted = withDraft(INITIAL_AMIDA_STATE, ["a", "b"]);
    for (const rev of [drafted.draft.rev - 1, drafted.draft.rev + 1, 0]) {
      expect(start(drafted, { rev }, ctxOf())._unsafeUnwrapErr()).toEqual({ code: "AMIDA_DRAFT_CHANGED" });
    }
    expect(start(drafted, { rev: drafted.draft.rev }, ctxOf()).isOk()).toBe(true);
  });

  it("始まる回の中身は、その版の用意と一致する（用意が変わった後の古い版では始まらない）", () => {
    const first = withDraft(INITIAL_AMIDA_STATE, ["a", "b"]);
    const second = setDraft(first, { rows: [{ id: "x", name: "z", count: 1 }, { id: "y", name: "w", count: 1 }], excluded: [], hidden: true }, bob, rosterIds)._unsafeUnwrap();
    expect(start(second, { rev: first.draft.rev }, ctxOf())._unsafeUnwrapErr().code).toBe("AMIDA_DRAFT_CHANGED");
    expect(roundOf(start(second, { rev: second.draft.rev }, ctxOf())._unsafeUnwrap()).destinations.slice(0, 2)).toEqual(["z", "w"]);
  });

  it("空・空白だけ・長すぎる行き先は AMIDA_INVALID_DESTINATION（展開の後の長さで数える）", () => {
    for (const bad of ["", "   "]) {
      expect(startWith(["a", bad])._unsafeUnwrapErr()).toEqual({ code: "AMIDA_INVALID_DESTINATION" });
    }
    // 名前は 40 字ちょうどでも、回数で「 1」が付くと 42 字になって拒む
    const exactly = "x".repeat(MAX_DESTINATION_LENGTH);
    const drafted = setDraft(INITIAL_AMIDA_STATE, { rows: [{ id: "a", name: exactly, count: 2 }], excluded: [], hidden: true }, alice, rosterIds)._unsafeUnwrap();
    expect(start(drafted, { rev: drafted.draft.rev }, ctxOf())._unsafeUnwrapErr().code).toBe("AMIDA_INVALID_DESTINATION");
  });

  it("割り振る人（members）が、始める人の画面に出ていたものと違えば AMIDA_DRAFT_CHANGED。並びは問わない", () => {
    const drafted = setDraft(INITIAL_AMIDA_STATE, { rows: [{ id: "a", name: "x", count: 1 }, { id: "b", name: "y", count: 1 }], excluded: [carol.id, dave.id], hidden: true }, alice, rosterIds)._unsafeUnwrap();
    const rev = drafted.draft.rev;
    expect(start(drafted, { rev, members: [bob.id, alice.id] }, ctxOf()).isOk()).toBe(true);
    for (const members of [[alice.id], [alice.id, bob.id, carol.id], [], [alice.id, "p-x"]]) {
      expect(start(drafted, { rev, members }, ctxOf())._unsafeUnwrapErr(), members.join()).toEqual({ code: "AMIDA_DRAFT_CHANGED" });
    }
  });

  it("外した人が名簿から抜けて刈られ、戻ってくると、版は同じでも割り振る人が増えるので、前の顔ぶれのままでは始められない", () => {
    const drafted = setDraft(INITIAL_AMIDA_STATE, { rows: [{ id: "a", name: "x", count: 1 }, { id: "b", name: "y", count: 1 }], excluded: [carol.id], hidden: true }, alice, rosterIds)._unsafeUnwrap();
    const seen = [alice.id, bob.id, dave.id];
    const pruned = pruneDraft(drafted, [alice.id, bob.id, dave.id]);
    expect(pruned.draft.rev).toBe(drafted.draft.rev);
    expect(start(pruned, { rev: drafted.draft.rev, members: seen }, { by: alice, present: [alice, bob, dave], random: zero, nowMs: 0 }).isOk()).toBe(true);
    expect(start(pruned, { rev: drafted.draft.rev, members: seen }, ctxOf())._unsafeUnwrapErr()).toEqual({ code: "AMIDA_DRAFT_CHANGED" });
  });

  it("名前が空・空白だけの行は、回数が 2 以上でも（「 1」「 2」に展開される前に）AMIDA_INVALID_DESTINATION で拒む", () => {
    for (const [name, count] of [["", 3], ["  ", 2]] as const) {
      const drafted = setDraft(INITIAL_AMIDA_STATE, { rows: [{ id: "a", name, count }], excluded: [], hidden: true }, alice, rosterIds)._unsafeUnwrap();
      expect(start(drafted, { rev: drafted.draft.rev }, ctxOf())._unsafeUnwrapErr()).toEqual({ code: "AMIDA_INVALID_DESTINATION" });
    }
  });

  it("ちょうど上限の長さの行き先は通る", () => {
    const name = "x".repeat(MAX_DESTINATION_LENGTH);
    const r = roundOf(startWith([name, "b"], { memberIds: [alice.id] })._unsafeUnwrap());
    expect(r.destinations[0]).toBe(name);
  });

  it("行き先が 1 つも無ければ AMIDA_NO_DESTINATIONS", () => {
    expect(startWith([])._unsafeUnwrapErr()).toEqual({ code: "AMIDA_NO_DESTINATIONS" });
  });

  it("割り振る人が居なければ AMIDA_NO_MEMBERS（全員を外した・誰も開いていない）", () => {
    expect(startWith(["a", "b"], { memberIds: [] })._unsafeUnwrapErr()).toEqual({ code: "AMIDA_NO_MEMBERS" });
    expect(startWith(["a", "b"], { present: [] })._unsafeUnwrapErr()).toEqual({ code: "AMIDA_NO_MEMBERS" });
  });

  it("縦線が 2 本未満・上限を超えると拒む。ちょうど上限は通る", () => {
    expect(startWith(["a"], { memberIds: [alice.id] })._unsafeUnwrapErr()).toEqual({ code: "AMIDA_TOO_FEW_LINES" });
    const names = (n: number) => Array.from({ length: n }, (_, i) => `d${i}`);
    expect(startWith(names(MAX_LINES), { memberIds: [alice.id] })._unsafeUnwrap().round!.claims).toHaveLength(MAX_LINES);
    // 行の数の上限（30）の内でも、回数の展開で 31 本になれば拒む
    const drafted = setDraft(
      INITIAL_AMIDA_STATE,
      { rows: [{ id: "a", name: "a", count: MAX_LINES }, { id: "b", name: "b", count: 1 }], excluded: [], hidden: true },
      alice,
      roster.map((p) => p.id),
    )._unsafeUnwrap();
    expect(start(drafted, { rev: drafted.draft.rev }, ctxOf())._unsafeUnwrapErr()).toEqual({ code: "AMIDA_TOO_MANY_LINES" });
  });

  it("人数が縦線の上限を超えると AMIDA_TOO_MANY_LINES", () => {
    const many = Array.from({ length: MAX_LINES + 1 }, (_, i) => ({ id: `p-${i}`, name: `n${i}` }));
    const drafted = setDraft(
      INITIAL_AMIDA_STATE,
      { rows: [{ id: "a", name: "a", count: 1 }], excluded: [], hidden: true },
      alice,
      many.map((p) => p.id),
    )._unsafeUnwrap();
    const r = start(drafted, { rev: drafted.draft.rev }, { by: alice, present: many, random: zero, nowMs: 0 });
    expect(r._unsafeUnwrapErr()).toEqual({ code: "AMIDA_TOO_MANY_LINES" });
  });

  it("選んでいる段の回があれば AMIDA_ALREADY_PICKING。開いた段からは始められ、番号が進む", () => {
    const s = started(["a", "b"], [alice.id, bob.id]);
    expect(start(s, { rev: s.draft.rev }, ctxOf())._unsafeUnwrapErr()).toEqual({ code: "AMIDA_ALREADY_PICKING" });

    const opened = fill(s, ctx)._unsafeUnwrap();
    expect(roundOf(opened).phase).toBe("revealed");
    const next = start(opened, { rev: opened.draft.rev }, { by: bob, present: roster, random: zero, nowMs: 0 })._unsafeUnwrap();
    expect(next.seq).toBe(2);
    expect(roundOf(next).seq).toBe(2);
    expect(roundOf(next).phase).toBe("picking");
  });

  it("検めの順: 選んでいる途中 → 版 → 行き先なし → 行き先の不正 → 割り振る人なし → 縦線の数", () => {
    const picking = started(["a", "b"], [alice.id, bob.id]);
    // 選んでいる途中は、版が違っても ALREADY_PICKING
    expect(start(picking, { rev: 999 }, ctxOf())._unsafeUnwrapErr().code).toBe("AMIDA_ALREADY_PICKING");
    // 版が違えば、行き先なしより先に DRAFT_CHANGED
    expect(start(INITIAL_AMIDA_STATE, { rev: 5 }, ctxOf())._unsafeUnwrapErr().code).toBe("AMIDA_DRAFT_CHANGED");
    // 行き先なし・割り振る人なしが両方なら行き先なしが先
    expect(startWith([], { memberIds: [] })._unsafeUnwrapErr().code).toBe("AMIDA_NO_DESTINATIONS");
    expect(startWith(["", "b"], { memberIds: [] })._unsafeUnwrapErr().code).toBe("AMIDA_INVALID_DESTINATION");
  });

  it("伏せない回は始める時に τ（slots）を引く。伏せる回は null", () => {
    const open = roundOf(startWith(["a", "b", "c"], { hidden: false, random: seeded(7) })._unsafeUnwrap());
    expect(open.slots).not.toBeNull();
    expect([...open.slots!].sort()).toEqual([0, 1, 2, 3].slice(0, open.destinations.length));
    const hid = roundOf(startWith(["a", "b", "c"], { hidden: true, random: seeded(7) })._unsafeUnwrap());
    expect(hid.slots).toBeNull();
  });

  it("横線（σ）を引いた後で τ を引く（伏せるでも σ は同じ引き方）", () => {
    const hidden = roundOf(startWith(["a", "b", "c"], { hidden: true, random: seeded(11) })._unsafeUnwrap());
    const open = roundOf(startWith(["a", "b", "c"], { hidden: false, random: seeded(11) })._unsafeUnwrap());
    expect(open.ladder).toEqual(hidden.ladder);
  });
});

describe("τ（slots）を引くとき", () => {
  const openMembers = [alice.id, bob.id];

  it("伏せない回は全部埋まっても τ を引き直さない（始めた時の値のまま）。結果の担当は選ぶ段で見えていた対応と一致する", () => {
    for (const seed of [1, 2, 3, 5, 8, 13, 21]) {
      const picking = startWith(["a", "b", "c", "d"], { hidden: false, memberIds: openMembers, random: seeded(seed) })._unsafeUnwrap();
      const slotsAtStart = [...roundOf(picking).slots!];
      const random = cycle([3, 1, 4, 1, 5, 9, 2, 6]);
      const opened = fill(picking, { random, nowMs: 5 })._unsafeUnwrap();
      const r = revealedOf(opened);
      expect(r.slots).toEqual(slotsAtStart);
      expect(r.reveal.slots).toEqual(slotsAtStart);
      // 選ぶ段で見えていた対応: 縦線 line の下は slots[trace(line)]
      const bottoms = trace(r.ladder.rungs, r.ladder.rows, r.claims.length);
      expect(r.reveal.permutation).toEqual(bottoms.map((b) => slotsAtStart[b]));
    }
  });

  it("伏せない回の settle は乱数を引かない（σ・τ は始める時に引き終わっている）", () => {
    const picking = startWith(["a", "b"], { hidden: false, memberIds: openMembers })._unsafeUnwrap();
    let s = mustClaim(picking, 0, alice.id);
    const counting = cycle([0]);
    s = claim(s, 1, bob.id, { random: counting, nowMs: 0 })._unsafeUnwrap();
    expect(revealedOf(s).phase).toBe("revealed");
    expect(counting.asked).toEqual([]);
  });

  it("伏せる回は全部の縦線が埋まるまで τ を引かず、埋まった時に初めて引く", () => {
    const picking = startWith(["a", "b", "c"], { hidden: true, memberIds: openMembers })._unsafeUnwrap();
    expect(roundOf(picking).slots).toBeNull();
    const half = mustClaim(picking, 0, alice.id);
    expect(roundOf(half).slots).toBeNull();
    const counting = cycle([1]);
    const opened = fill(half, { random: counting, nowMs: 0 })._unsafeUnwrap();
    const r = revealedOf(opened);
    expect(r.slots).toBeNull();
    expect(r.reveal.slots).toHaveLength(r.claims.length);
    expect([...r.reveal.slots].sort()).toEqual([0, 1, 2, 3].slice(0, r.claims.length));
  });
});

describe("reset と用意", () => {
  it("やり直しても用意は前の回を始めた時のまま残り、rev・editedBy も変わらない", () => {
    const s = started(["a", "b"], [alice.id, bob.id]);
    const back = reset(s)._unsafeUnwrap();
    expect(back.round).toBeNull();
    expect(back.draft).toBe(s.draft);
    expect(back.seq).toBe(1);
  });
});

describe("claim", () => {
  it("空いている縦線を取る", () => {
    const s = mustClaim(started(["a", "b", "c"], [alice.id, bob.id]), 1, bob.id);
    expect(roundOf(s).claims).toEqual([null, bob.id, null]);
  });

  it("回が無い・割り振る人でない・範囲外・取られている", () => {
    expect(claim(INITIAL_AMIDA_STATE, 0, alice.id, ctx)._unsafeUnwrapErr().code).toBe("AMIDA_NO_ROUND");
    const s = started(["a", "b", "c"], [alice.id, bob.id]);
    expect(claim(s, 0, carol.id, ctx)._unsafeUnwrapErr().code).toBe("AMIDA_NOT_MEMBER");
    for (const line of [-1, 3, 0.5, Number.NaN]) {
      expect(claim(s, line, alice.id, ctx)._unsafeUnwrapErr().code).toBe("AMIDA_LINE_OUT_OF_RANGE");
    }
    const taken = mustClaim(s, 0, alice.id);
    expect(claim(taken, 0, bob.id, ctx)._unsafeUnwrapErr().code).toBe("AMIDA_LINE_TAKEN");
    expect(claim(taken, 0, alice.id, ctx)._unsafeUnwrapErr().code).toBe("AMIDA_LINE_TAKEN");
  });

  it("持っている本数が枠（⌈L ÷ 人数⌉）に達したら AMIDA_QUOTA_REACHED", () => {
    // 5 本・2 人 → 枠は 3
    let s = started(["a", "b", "c", "d", "e"], [alice.id, bob.id]);
    s = mustClaim(s, 0, alice.id);
    s = mustClaim(s, 1, alice.id);
    s = mustClaim(s, 2, alice.id);
    expect(claim(s, 3, alice.id, ctx)._unsafeUnwrapErr().code).toBe("AMIDA_QUOTA_REACHED");
    expect(roundOf(mustClaim(s, 3, bob.id)).claims).toEqual([alice.id, alice.id, alice.id, bob.id, null]);
  });

  it("ほかの人の取り分（⌊L ÷ 人数⌋）を残せない選び方は AMIDA_QUOTA_REACHED（4 本・3 人で、早く選んだ 2 人が全部取らない。/code-review の指摘）", () => {
    // 枠は 2、取り分は 1。alice 2 本・bob 1 本の時点で空きは 1 本で、それは carol の取り分
    let s = started(["a", "b", "c", "d"], [alice.id, bob.id, carol.id]);
    s = mustClaim(s, 0, alice.id);
    s = mustClaim(s, 1, alice.id);
    s = mustClaim(s, 2, bob.id);
    expect(claim(s, 3, bob.id, ctx)._unsafeUnwrapErr().code).toBe("AMIDA_QUOTA_REACHED");
    expect(claimableCount(roundOf(s).claims, [alice.id, bob.id, carol.id], bob.id)).toBe(0);
    expect(claimableCount(roundOf(s).claims, [alice.id, bob.id, carol.id], carol.id)).toBe(1);
    expect(revealedOf(mustClaim(s, 3, carol.id)).claims).toEqual([alice.id, alice.id, bob.id, carol.id]);
  });

  it("余りが 2 以上（5 本・3 人）では、取り分でなく枠（⌈L ÷ 人数⌉ = 2）が止める（差分レビュー 3 回目の指摘 1）", () => {
    // 取り分は 1。alice 2・bob 1 の時点で空きは 2、carol の取り分 1 を残しても 1 本空くが、alice は枠に達している
    let s = started(["a", "b", "c", "d", "e"], [alice.id, bob.id, carol.id]);
    s = mustClaim(s, 0, alice.id);
    s = mustClaim(s, 1, alice.id);
    s = mustClaim(s, 2, bob.id);
    expect(claimableCount(roundOf(s).claims, [alice.id, bob.id, carol.id], alice.id)).toBe(0);
    expect(claim(s, 3, alice.id, ctx)._unsafeUnwrapErr().code).toBe("AMIDA_QUOTA_REACHED");
    expect(claimableCount(roundOf(s).claims, [alice.id, bob.id, carol.id], bob.id)).toBe(1);
  });

  it("どの選び方でも、全部埋まったとき各人は ⌊L ÷ 人数⌋ 本以上・⌈L ÷ 人数⌉ 本以下を持つ（7 本・3 人で 3/3/1 にならない）", () => {
    const members = [alice.id, bob.id, carol.id];
    // 早い 2 人が交互に取れるだけ取り、最後の人がのこりを取る
    let s = started(["a", "b", "c", "d", "e", "f", "g"], members);
    for (const who of [alice.id, bob.id, alice.id, bob.id, alice.id, bob.id, carol.id, carol.id, carol.id]) {
      const round = roundOf(s);
      if (round.phase !== "picking") break;
      const line = round.claims.indexOf(null);
      const next = claim(s, line, who, ctx);
      if (next.isOk()) s = next.value;
    }
    const counts = members.map((id) => revealedOf(s).claims.filter((c) => c === id).length);
    expect(counts.every((n) => n >= 2 && n <= 3)).toBe(true);
  });

  it("枠は 1 本ずつでも効く（3 本・3 人）", () => {
    const s = mustClaim(started(["a", "b", "c"], [alice.id, bob.id, carol.id]), 0, alice.id);
    expect(claim(s, 1, alice.id, ctx)._unsafeUnwrapErr().code).toBe("AMIDA_QUOTA_REACHED");
  });

  it("全部の縦線が埋まったら、その場で開く", () => {
    let s = started(["a", "b"], [alice.id, bob.id]);
    s = mustClaim(s, 1, alice.id);
    expect(roundOf(s).phase).toBe("picking");
    s = claim(s, 0, bob.id, { random: zero, nowMs: 5000 })._unsafeUnwrap();
    const r = revealedOf(s);
    expect(r.claims).toEqual([bob.id, alice.id]);
    expect(r.reveal.revealedAt).toBe(5000);
    expect(r.reveal.durationMs).toBe(revealDurationMs(2));
  });

  it("開いた後は AMIDA_NOT_PICKING", () => {
    const s = fill(started(["a", "b"], [alice.id, bob.id]), ctx)._unsafeUnwrap();
    expect(claim(s, 0, alice.id, ctx)._unsafeUnwrapErr().code).toBe("AMIDA_NOT_PICKING");
  });

  it("開くときの乱数源が契約を破ると AMIDA_INVALID_RANDOM で、状態は変わらない", () => {
    const s = mustClaim(started(["a", "b"], [alice.id, bob.id]), 0, alice.id);
    const r = claim(s, 1, bob.id, { random: { randomInt: () => -1 }, nowMs: 0 });
    expect(r._unsafeUnwrapErr().code).toBe("AMIDA_INVALID_RANDOM");
  });
});

describe("開く（reveal の中身）", () => {
  it("横線は始める時に決まり、選んでいる間は変わらない。たどった下の位置を τ で行き先へ引く", () => {
    // 4 本・4 人。縦線 i を members[i] が持つ
    let s = started(["a", "b", "c", "d"], [alice.id, bob.id, carol.id, dave.id]);
    const ladder = roundOf(s).ladder;
    s = mustClaim(s, 0, alice.id);
    s = mustClaim(s, 1, bob.id);
    s = mustClaim(s, 2, carol.id);
    expect(roundOf(s).ladder).toEqual(ladder);
    s = claim(s, 3, dave.id, { random: zero, nowMs: 0 })._unsafeUnwrap();
    const r = revealedOf(s);
    expect(r.ladder).toEqual(ladder);
    // randomInt がいつも 0 → 横線の並べ替え σ も τ も Fisher–Yates で [1, 2, 3, 0]。permutation[line] = τ[σ[line]]
    expect(trace(ladder.rungs, ladder.rows, 4)).toEqual([1, 2, 3, 0]);
    expect(r.reveal.slots).toEqual([1, 2, 3, 0]);
    expect(r.reveal.permutation).toEqual([2, 3, 0, 1]);
    // 行き先 slot の担当 = permutation[line] === slot の縦線の持ち主
    expect(r.reveal.drawnOwners).toEqual([carol.id, dave.id, alice.id, bob.id]);
    expect(r.reveal.owners).toEqual(r.reveal.drawnOwners);
  });

  it("どの乱数でも、行き先 slot の担当は、permutation[line] === slot の縦線の持ち主（逆向きに引かない）", () => {
    for (let seed = 1; seed <= 20; seed++) {
      let s = started(["a", "b", "c", "d", "e"], [alice.id, bob.id, carol.id, dave.id]);
      s = fill(s, { random: seeded(seed), nowMs: 0 })._unsafeUnwrap();
      const { reveal, claims } = revealedOf(s);
      reveal.permutation.forEach((slot, line) => expect(reveal.drawnOwners[slot]).toBe(claims[line]));
    }
  });

  it("伏せる回の開く前の状態に τ（slots は null）も permutation も無い", () => {
    const s = mustClaim(started(["a", "b", "c"], [alice.id, bob.id, carol.id], { hidden: true }), 0, alice.id);
    const r = roundOf(s);
    expect("reveal" in r).toBe(false);
    expect(r.slots).toBeNull();
    expect(JSON.stringify(r)).not.toContain("permutation");
    expect(JSON.stringify(r)).not.toMatch(/"slots":\[/);
  });

  it("開く時に引く乱数は τ の分だけ（横線は始める時に引いている）", () => {
    const s = started(["a", "b", "c"], [alice.id, bob.id, carol.id]);
    const random = cycle([0]);
    fill(s, { random, nowMs: 0 })._unsafeUnwrap();
    // fill の割り当て（人 + 位置を 3 回ずつ）の後、τ の Fisher–Yates（3, 2 を引く）で終わる
    expect(random.asked.slice(-2)).toEqual([3, 2]);
  });

  it("どの列を選んでもどの行き先に着く確率も等しい（τ が一様）", () => {
    // 横線を固定（σ = 一定）にして、τ を全列挙に近い回数で引き、行き先ごとの回数を数える
    const counts = [0, 0, 0, 0];
    const trials = 4000;
    const random = seeded(7);
    for (let i = 0; i < trials; i++) {
      const s0 = started(["a", "b", "c", "d"], [alice.id, bob.id, carol.id, dave.id]);
      const opened = fill(s0, { random, nowMs: 0 })._unsafeUnwrap();
      counts[revealedOf(opened).reveal.permutation[0]!]!++;
    }
    for (const c of counts) expect(Math.abs(c - trials / 4)).toBeLessThan(trials * 0.05);
  });

  it("横線を固定しても τ の分だけ列 0 の着く先は散る（横線が公開でも行き先は当てられない）", () => {
    const s0 = started(["a", "b", "c", "d"], [alice.id, bob.id, carol.id, dave.id]);
    const seen = new Set<number>();
    const random = seeded(3);
    for (let i = 0; i < 200; i++) {
      const opened = fill(s0, { random, nowMs: 0 })._unsafeUnwrap();
      seen.add(revealedOf(opened).reveal.permutation[0]!);
    }
    expect([...seen].sort()).toEqual([0, 1, 2, 3]);
  });
});

describe("unclaim", () => {
  it("自分の縦線を外す", () => {
    const s = unclaim(mustClaim(started(["a", "b", "c"], [alice.id, bob.id]), 2, bob.id), 2, bob.id)._unsafeUnwrap();
    expect(roundOf(s).claims).toEqual([null, null, null]);
  });

  it("他人の縦線・空いた縦線は AMIDA_NOT_YOUR_LINE、範囲外は AMIDA_LINE_OUT_OF_RANGE", () => {
    const s = mustClaim(started(["a", "b", "c"], [alice.id, bob.id]), 2, bob.id);
    expect(unclaim(s, 2, alice.id)._unsafeUnwrapErr().code).toBe("AMIDA_NOT_YOUR_LINE");
    expect(unclaim(s, 0, alice.id)._unsafeUnwrapErr().code).toBe("AMIDA_NOT_YOUR_LINE");
    expect(unclaim(s, 3, bob.id)._unsafeUnwrapErr().code).toBe("AMIDA_LINE_OUT_OF_RANGE");
  });

  it("回が無い・開いた後は拒む", () => {
    expect(unclaim(INITIAL_AMIDA_STATE, 0, alice.id)._unsafeUnwrapErr().code).toBe("AMIDA_NO_ROUND");
    const s = fill(started(["a", "b"], [alice.id, bob.id]), ctx)._unsafeUnwrap();
    const owner = roundOf(s).claims[0]!;
    expect(unclaim(s, 0, owner)._unsafeUnwrapErr().code).toBe("AMIDA_NOT_PICKING");
  });
});

describe("fill", () => {
  it("持っている本数が少ない人から当て、全部埋めて開く", () => {
    // 6 本・3 人（枠 2）。アリス 2・ボブ 1・キャロル 0
    let s = started(["a", "b", "c", "d", "e", "f"], [alice.id, bob.id, carol.id]);
    s = mustClaim(s, 0, alice.id);
    s = mustClaim(s, 1, alice.id);
    s = mustClaim(s, 2, bob.id);
    s = fill(s, { random: zero, nowMs: 7 })._unsafeUnwrap();
    const r = revealedOf(s);
    const count = (id: string) => r.claims.filter((c) => c === id).length;
    expect([count(alice.id), count(bob.id), count(carol.id)]).toEqual([2, 2, 2]);
    expect(r.reveal.revealedAt).toBe(7);
  });

  it("同じ本数の人どうしは乱数で選び、空いた縦線も乱数で選ぶ", () => {
    // 2 本・2 人・誰も持っていない。1 手目: 候補 2 人から randomInt(2)=1 → ボブ、空き 2 本から randomInt(2)=1 → 縦線 1
    const random = cycle([1, 1, 0, 0]);
    const s = fill(started(["a", "b"], [alice.id, bob.id]), { random, nowMs: 0 })._unsafeUnwrap();
    expect(roundOf(s).claims).toEqual([alice.id, bob.id]);
    expect(random.asked.slice(0, 4)).toEqual([2, 2, 1, 1]);
  });

  it("人より縦線が多くても枠を超えない（7 本・3 人 → 枠 3）", () => {
    const s = fill(started(["a", "b", "c", "d", "e", "f", "g"], [alice.id, bob.id, carol.id]), ctx)._unsafeUnwrap();
    const claims = roundOf(s).claims;
    for (const id of [alice.id, bob.id, carol.id]) {
      expect(claims.filter((c) => c === id).length).toBeLessThanOrEqual(quotaOf(7, 3));
    }
    expect(claims.every((c) => c !== null)).toBe(true);
  });

  it("回が無い・開いた後は拒む。乱数源が契約を破ると AMIDA_INVALID_RANDOM", () => {
    expect(fill(INITIAL_AMIDA_STATE, ctx)._unsafeUnwrapErr().code).toBe("AMIDA_NO_ROUND");
    const opened = fill(started(["a", "b"], [alice.id, bob.id]), ctx)._unsafeUnwrap();
    expect(fill(opened, ctx)._unsafeUnwrapErr().code).toBe("AMIDA_NOT_PICKING");
    const bad = fill(started(["a", "b"], [alice.id, bob.id]), { random: { randomInt: (n) => n }, nowMs: 0 });
    expect(bad._unsafeUnwrapErr().code).toBe("AMIDA_INVALID_RANDOM");
  });
});

describe("swap", () => {
  const opened = (): AmidaState => {
    let s = started(["a", "b", "c"], [alice.id, bob.id, carol.id]);
    s = mustClaim(s, 0, alice.id);
    s = mustClaim(s, 1, bob.id);
    return claim(s, 2, carol.id, { random: zero, nowMs: 1000 })._unsafeUnwrap();
  };
  const end = 1000 + revealDurationMs(3);

  it("演出が終わった後、2 つの行き先の担当を入れ替える（くじで決まった担当は残す）", () => {
    const s = opened();
    const before = revealedOf(s).reveal;
    const after = revealedOf(swap(s, 0, 2, end)._unsafeUnwrap()).reveal;
    expect(after.owners).toEqual([before.owners[2], before.owners[1], before.owners[0]]);
    expect(after.drawnOwners).toEqual(before.drawnOwners);
    // 戻すと元どおり
    const back = revealedOf(swap(swap(s, 0, 2, end)._unsafeUnwrap(), 2, 0, end)._unsafeUnwrap()).reveal;
    expect(back.owners).toEqual(before.owners);
  });

  it("演出の途中（ちょうど終わる 1 ms 前）は AMIDA_STILL_REVEALING。ちょうど終わる時刻からは通る", () => {
    const s = opened();
    expect(swap(s, 0, 1, end - 1)._unsafeUnwrapErr().code).toBe("AMIDA_STILL_REVEALING");
    expect(swap(s, 0, 1, end).isOk()).toBe(true);
  });

  it("回が無い・選んでいる段・範囲外・同じ番号は拒む", () => {
    expect(swap(INITIAL_AMIDA_STATE, 0, 1, end)._unsafeUnwrapErr().code).toBe("AMIDA_NO_ROUND");
    expect(swap(started(["a", "b"], [alice.id]), 0, 1, end)._unsafeUnwrapErr().code).toBe("AMIDA_NOT_REVEALED");
    const s = opened();
    expect(swap(s, 0, 3, end)._unsafeUnwrapErr().code).toBe("AMIDA_LINE_OUT_OF_RANGE");
    expect(swap(s, -1, 0, end)._unsafeUnwrapErr().code).toBe("AMIDA_LINE_OUT_OF_RANGE");
    expect(swap(s, 1, 1, end)._unsafeUnwrapErr().code).toBe("AMIDA_SAME_SLOT");
  });
});

describe("reset", () => {
  it("回を消し、番号は保つ", () => {
    const s = reset(started(["a", "b"], [alice.id]))._unsafeUnwrap();
    expect(s).toEqual({ seq: 1, round: null, draft: s.draft });
    expect(s.draft.rows.map((r) => r.name)).toEqual(["a", "b"]);
  });

  it("回が無ければ AMIDA_NO_ROUND", () => {
    expect(reset(INITIAL_AMIDA_STATE)._unsafeUnwrapErr()).toEqual({ code: "AMIDA_NO_ROUND" });
  });
});
