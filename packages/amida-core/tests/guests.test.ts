/**
 * ゲスト（ルームにいない人を、名前だけで割り振る人に足す）の振る舞い（#786）。
 *
 * - ゲストは共有の用意（`draft.guests`）に載る。始めたとき、割り振る人 = 開いていて外されていない参加者 + ゲスト
 * - ゲストは自分で選べない。ルームにいる割り振る人が全員選び終えた時点で、残りの縦線を乱数でゲストへ当てはめる
 * - 結果・持ち帰りには、ゲストの名前を参加者と同じ形で載せる
 */
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  INITIAL_AMIDA_STATE,
  MAX_GUESTS,
  MAX_GUEST_NAME_LENGTH,
  MAX_LINES,
  checkGuestNames,
  claim,
  claimableCount,
  fill,
  lineEstimate,
  pruneDraft,
  resultRows,
  setDraft,
  start,
  startBlockOf,
  swap,
  toCsv,
  toDraftView,
  toMarkdown,
  toView,
  trace,
  unclaim,
  type AmidaState,
  type DraftInput,
  type RevealedRound,
  type Round,
} from "../src/index.js";
import { alice, bob, carol, dave, guestA, guestB, guestC, roster, seeded, startWith, withDraft, zero } from "./support.js";

const rosterIds = roster.map((p) => p.id);
const ctx = { random: zero, nowMs: 1000 };
const row = (id: string, name: string, count = 1) => ({ id, name, count });
const input = (overrides: Partial<DraftInput> = {}): DraftInput => ({
  rows: [row("a", "朝会"), row("b", "レビュー")],
  excluded: [],
  hidden: true,
  guests: [],
  ...overrides,
});
const roundOf = (s: AmidaState): Round => {
  if (s.round === null) expect.fail("回が無い");
  return s.round;
};
const revealedOf = (s: AmidaState): RevealedRound => {
  const r = roundOf(s);
  if (r.phase !== "revealed") expect.fail("開いていない");
  return r;
};
const mustClaim = (s: AmidaState, line: number, by: string): AmidaState => claim(s, line, by, ctx)._unsafeUnwrap();
const countOf = (claims: readonly (string | null)[], id: string): number => claims.filter((c) => c === id).length;

describe("用意のゲスト", () => {
  it("初期の用意のゲストは空", () => {
    expect(INITIAL_AMIDA_STATE.draft.guests).toEqual([]);
  });

  it("ゲストは用意に載り、版を 1 進める。用意の写し（toDraftView）にも同じ順で載る（配列は状態と共有しない）", () => {
    const s = setDraft(INITIAL_AMIDA_STATE, input({ guests: [guestA, guestB] }), bob, rosterIds)._unsafeUnwrap();
    expect(s.draft.guests).toEqual([guestA, guestB]);
    expect(s.draft.rev).toBe(1);
    expect(s.draft.editedBy).toEqual(bob);
    const view = toDraftView(s)!;
    expect(view.guests).toEqual([guestA, guestB]);
    expect(view.guests).not.toBe(s.draft.guests);
  });

  it("ゲストだけが違っても中身が変わったとして扱う（足す・消す・名前・順）。同じ中身は同じ参照", () => {
    const base = setDraft(INITIAL_AMIDA_STATE, input({ guests: [guestA, guestB] }), alice, rosterIds)._unsafeUnwrap();
    const variants = [
      input({ guests: [guestA] }),
      input({ guests: [guestA, guestB, guestC] }),
      input({ guests: [guestB, guestA] }),
      input({ guests: [guestA, { id: guestB.id, name: "別の名前" }] }),
      input({ guests: [guestA, { id: "g-zzz", name: guestB.name }] }),
    ];
    for (const v of variants) {
      const next = setDraft(base, v, bob, rosterIds)._unsafeUnwrap();
      expect(next).not.toBe(base);
      expect(next.draft.rev).toBe(2);
    }
    expect(setDraft(base, input({ guests: [guestA, guestB] }), bob, rosterIds)._unsafeUnwrap()).toBe(base);
  });

  it("後に書いた人が勝つ（ゲストも丸ごと置き換える）", () => {
    const first = setDraft(INITIAL_AMIDA_STATE, input({ guests: [guestA] }), alice, rosterIds)._unsafeUnwrap();
    const second = setDraft(first, input({ guests: [guestB] }), bob, rosterIds)._unsafeUnwrap();
    expect(second.draft.guests).toEqual([guestB]);
  });

  it("形が崩れたゲスト（人数の超過・ID の形・重複 ID・空・長すぎる名前）は AMIDA_INVALID_DRAFT で、状態は変えない", () => {
    const many = Array.from({ length: MAX_GUESTS + 1 }, (_, i) => ({ id: `g-${i}`, name: `ゲスト${i}` }));
    const bad: NonNullable<DraftInput["guests"]>[] = [
      many,
      [{ id: "aaa", name: "ID に g- が無い" }],
      [{ id: "g-", name: "ID が空" }],
      [{ id: "g-aaaaaaaaaaaaaaaaa", name: "ID が長い" }],
      [{ id: "g-a b", name: "ID に空白" }],
      [guestA, { id: guestA.id, name: "別の名前" }],
      [{ id: "g-x", name: "" }],
      [{ id: "g-x", name: "あ".repeat(MAX_GUEST_NAME_LENGTH + 1) }],
    ];
    for (const guests of bad) {
      expect(setDraft(INITIAL_AMIDA_STATE, input({ guests }), alice, rosterIds)._unsafeUnwrapErr()).toEqual({ code: "AMIDA_INVALID_DRAFT" });
    }
    const ok = Array.from({ length: MAX_GUESTS }, (_, i) => ({ id: `g-${i}`, name: `ゲスト${i}` }));
    expect(setDraft(INITIAL_AMIDA_STATE, input({ guests: ok }), alice, rosterIds).isOk()).toBe(true);
    expect(setDraft(INITIAL_AMIDA_STATE, input({ guests: [{ id: "g-x", name: "あ".repeat(MAX_GUEST_NAME_LENGTH) }] }), alice, rosterIds).isOk()).toBe(true);
  });

  it("名簿から人が去っても（pruneDraft）ゲストは残る。外した人だけが落ちる", () => {
    // ゲストは名簿の人ではない
    const s = setDraft(INITIAL_AMIDA_STATE, input({ guests: [guestA], excluded: [dave.id, carol.id] }), alice, rosterIds)._unsafeUnwrap();
    const pruned = pruneDraft(s, rosterIds.filter((id) => id !== dave.id));
    expect(pruned.draft.excluded).toEqual([carol.id]);
    expect(pruned.draft.guests).toEqual([guestA]);
  });

  it("ゲストは回が進んでいる間の書き換えを受けない（用意と同じ）", () => {
    const picking = startWith(["a", "b"], { guests: [guestA] })._unsafeUnwrap();
    expect(setDraft(picking, input({ guests: [] }), alice, rosterIds)._unsafeUnwrap()).toBe(picking);
  });
});

describe("checkGuestNames（名前の重複）", () => {
  // 同名の判定は渡された関数だけで決める（`room-core` の `conflictsWithExisting` と同じ形。ここでは大文字小文字を畳んで比べる）
  const conflicts = (existing: readonly { participantId: string; displayName: string }[], name: string): boolean =>
    existing.some((e) => e.displayName.trim().toLowerCase() === name.trim().toLowerCase());
  const people = roster.map((p) => ({ id: p.id, name: p.name }));

  it("名簿の全参加者（在室を問わない）と同じ名前のゲストは AMIDA_GUEST_NAME_TAKEN", () => {
    expect(checkGuestNames([{ id: "g-1", name: "アリス" }], people, conflicts)).toEqual({ code: "AMIDA_GUEST_NAME_TAKEN" });
    expect(checkGuestNames([{ id: "g-1", name: "ALICE" }], [{ id: "p-a", name: "alice" }], conflicts)).toEqual({ code: "AMIDA_GUEST_NAME_TAKEN" });
  });

  it("ゲスト同士の重複も AMIDA_GUEST_NAME_TAKEN（後ろのゲストが前と同じ）", () => {
    expect(checkGuestNames([guestA, { id: "g-2", name: guestA.name }], people, conflicts)).toEqual({ code: "AMIDA_GUEST_NAME_TAKEN" });
  });

  it("重ならなければ null。ゲストが空でも null", () => {
    expect(checkGuestNames([guestA, guestB], people, conflicts)).toBeNull();
    expect(checkGuestNames([], people, conflicts)).toBeNull();
  });

  it("ゲスト自身を相手にしない（同じ ID のゲストは 1 回しか数えない）", () => {
    // 1 人のゲストが自分と衝突して拒まれない
    expect(checkGuestNames([guestA], people, conflicts)).toBeNull();
  });
});

describe("start（ゲストを割り振る人に含める）", () => {
  it("割り振る人 = 開いていて外されていない参加者（名簿の順）+ ゲスト（足した順）。ゲストの ID を持つ", () => {
    const s = startWith(["a", "b", "c", "d"], { memberIds: [alice.id, bob.id], guests: [guestA, guestB] })._unsafeUnwrap();
    expect(roundOf(s).members).toEqual([alice, bob, guestA, guestB]);
    expect(roundOf(s).guestIds).toEqual([guestA.id, guestB.id]);
    expect(roundOf(s).claims).toEqual([null, null, null, null]);
    expect(roundOf(s).phase).toBe("picking");
  });

  it("ゲストの名前は始めた時点の写し（余計なキーを持ち込まない）", () => {
    const drafted = withDraft(INITIAL_AMIDA_STATE, ["a", "b"], { memberIds: [alice.id], guests: [{ ...guestA, extra: 1 } as typeof guestA] });
    const s = start(drafted, { rev: drafted.draft.rev }, { by: alice, present: roster, random: zero, nowMs: 0 })._unsafeUnwrap();
    expect(roundOf(s).members).toEqual([alice, guestA]);
    expect(Object.keys(roundOf(s).members[1]!)).toEqual(["id", "name"]);
  });

  it("members（始める人の画面の顔ぶれ）はルームにいる人だけで比べる。ゲストは版（rev）が守る", () => {
    const drafted = withDraft(INITIAL_AMIDA_STATE, ["a", "b", "c"], { memberIds: [alice.id, bob.id], guests: [guestA] });
    const ctxOf = { by: alice, present: roster, random: zero, nowMs: 0 };
    // ルームにいる人だけで一致すれば通る（ゲストの ID を含めて送ってきたら、顔ぶれの違いとして拒む）
    expect(start(drafted, { rev: drafted.draft.rev, members: [bob.id, alice.id] }, ctxOf).isOk()).toBe(true);
    expect(start(drafted, { rev: drafted.draft.rev, members: [alice.id, bob.id, guestA.id] }, ctxOf)._unsafeUnwrapErr()).toEqual({ code: "AMIDA_DRAFT_CHANGED" });
    expect(start(drafted, { rev: drafted.draft.rev, members: [alice.id] }, ctxOf)._unsafeUnwrapErr()).toEqual({ code: "AMIDA_DRAFT_CHANGED" });
    // 古い版では、ゲストが違うので始まらない
    const changed = setDraft(drafted, { rows: drafted.draft.rows, excluded: drafted.draft.excluded, hidden: true, guests: [] }, bob, rosterIds)._unsafeUnwrap();
    expect(start(changed, { rev: drafted.draft.rev }, ctxOf)._unsafeUnwrapErr()).toEqual({ code: "AMIDA_DRAFT_CHANGED" });
  });

  it("ルームにいる人が 0 人でも、ゲストが居れば始められる。誰も居なければ AMIDA_NO_MEMBERS", () => {
    expect(startWith(["a", "b"], { memberIds: [] })._unsafeUnwrapErr()).toEqual({ code: "AMIDA_NO_MEMBERS" });
    expect(startWith(["a", "b"], { memberIds: [], guests: [guestA] }).isOk()).toBe(true);
  });

  it("縦線の本数は行き先と（参加者 + ゲスト）の大きい方。合計が上限を超えると AMIDA_TOO_MANY_LINES、ちょうど上限は通る", () => {
    const guests = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `g-${i}`, name: `ゲスト${i}` }));
    expect(roundOf(startWith(["a"], { memberIds: [alice.id], guests: [guestA, guestB] })._unsafeUnwrap()).claims.length).toBe(3);
    expect(roundOf(startWith(["a", "b"], { memberIds: [alice.id, bob.id], guests: guests(MAX_LINES - 2) })._unsafeUnwrap()).claims.length).toBe(MAX_LINES);
    expect(startWith(["a", "b"], { memberIds: [alice.id, bob.id], guests: guests(MAX_LINES - 1) })._unsafeUnwrapErr()).toEqual({ code: "AMIDA_TOO_MANY_LINES" });
  });

  it("ゲストだけ（ルームの人が 0 人）なら、始めた時点で全部の縦線をゲストへ当てはめて開く（開いた時刻は渡した時刻）", () => {
    const drafted = withDraft(INITIAL_AMIDA_STATE, ["a", "b", "c"], { memberIds: [], guests: [guestA, guestB] });
    const s = start(drafted, { rev: drafted.draft.rev }, { by: alice, present: roster, random: zero, nowMs: 777 })._unsafeUnwrap();
    const r = revealedOf(s);
    expect(r.claims.every((c) => c === guestA.id || c === guestB.id)).toBe(true);
    // 3 本・2 人: 1 人 2 本・もう 1 人 1 本（持っている本数が少ない人から当てる）
    expect([countOf(r.claims, guestA.id), countOf(r.claims, guestB.id)].sort()).toEqual([1, 2]);
    expect(r.reveal.revealedAt).toBe(777);
    expect(s.seq).toBe(1);
  });

  it("ゲストだけで伏せる回なら、τ は開く時に初めて引く（選ぶ段が無いので、始める時の σ のあとに続けて引く）", () => {
    const drafted = withDraft(INITIAL_AMIDA_STATE, ["a", "b"], { memberIds: [], guests: [guestA, guestB], hidden: true });
    const r = revealedOf(start(drafted, { rev: drafted.draft.rev }, { by: alice, present: roster, random: seeded(3), nowMs: 0 })._unsafeUnwrap());
    expect([...r.reveal.slots].sort()).toEqual([0, 1]);
    const owners = r.reveal.permutation.map((_, line) => r.claims[line]);
    r.reveal.permutation.forEach((slot, line) => expect(r.reveal.drawnOwners[slot]).toBe(owners[line]));
  });
});

describe("claim とゲスト", () => {
  const started = (names: readonly string[], memberIds: readonly string[], guests = [guestA]): AmidaState =>
    startWith(names, { memberIds, guests })._unsafeUnwrap();

  it("ゲストの ID では選べない（AMIDA_NOT_MEMBER）。外すこともできない", () => {
    const s = started(["a", "b", "c"], [alice.id, bob.id]);
    expect(claim(s, 0, guestA.id, ctx)._unsafeUnwrapErr()).toEqual({ code: "AMIDA_NOT_MEMBER" });
    expect(unclaim(s, 0, guestA.id)._unsafeUnwrapErr()).toEqual({ code: "AMIDA_NOT_YOUR_LINE" });
  });

  it("ルームにいる人が全員選び終えるまで、ゲストの縦線は埋まらず選ぶ段のまま。選び終えた時点で、残りをゲストへ当てはめて開く", () => {
    // 3 本・3 人（アリス・ボブ・ゲスト）。1 人 1 本
    let s = started(["a", "b", "c"], [alice.id, bob.id]);
    s = mustClaim(s, 0, alice.id);
    expect(roundOf(s).phase).toBe("picking");
    expect(roundOf(s).claims).toEqual([alice.id, null, null]);
    s = claim(s, 2, bob.id, { random: zero, nowMs: 55 })._unsafeUnwrap();
    const r = revealedOf(s);
    expect(r.claims).toEqual([alice.id, guestA.id, bob.id]);
    expect(r.reveal.revealedAt).toBe(55);
  });

  it("ゲストの取り分は、ルームにいる人が選べる数から引かれる（3 本・3 人でゲストの 1 本を残す）", () => {
    const s = mustClaim(started(["a", "b", "c"], [alice.id, bob.id]), 0, alice.id);
    // アリスは 1 本選んだので、もう選べない。ボブはゲストの分を残して 1 本選べる
    expect(claim(s, 1, alice.id, ctx)._unsafeUnwrapErr()).toEqual({ code: "AMIDA_QUOTA_REACHED" });
    const ids = roundOf(s).members.map((m) => m.id);
    expect(claimableCount(roundOf(s).claims, ids, bob.id)).toBe(1);
    expect(claimableCount(roundOf(s).claims, ids, alice.id)).toBe(0);
  });

  it("余りが出る回（4 本・3 人 = 2 + ゲスト）でも、ゲストに 1 本以上を残す。ルームの人が枠いっぱい選ぶと、ゲストは残りを持つ", () => {
    let s = started(["a", "b", "c", "d"], [alice.id, bob.id]);
    s = mustClaim(s, 0, alice.id);
    s = mustClaim(s, 1, alice.id);
    // アリス 2 本（枠）。ボブはゲストの 1 本を残して 1 本だけ選べる
    expect(roundOf(s).phase).toBe("picking");
    s = mustClaim(s, 2, bob.id);
    const r = revealedOf(s);
    expect(r.claims).toEqual([alice.id, alice.id, bob.id, guestA.id]);
  });

  it("ゲストが複数なら、残りを持つ本数が少ない人から（同じ本数なら乱数で）当てはめる。誰も枠を超えない", () => {
    // 7 本・4 人（アリス + ゲスト 3）。枠は 2。アリスが 2 本選ぶと、残り 5 本をゲスト 3 人へ（2・2・1）
    let s = startWith(["a", "b", "c", "d", "e", "f", "g"], { memberIds: [alice.id], guests: [guestA, guestB, guestC], random: seeded(9) })._unsafeUnwrap();
    s = mustClaim(s, 0, alice.id);
    expect(roundOf(s).phase).toBe("picking");
    s = claim(s, 1, alice.id, { random: seeded(5), nowMs: 0 })._unsafeUnwrap();
    const r = revealedOf(s);
    const counts = [guestA, guestB, guestC].map((g) => countOf(r.claims, g.id)).sort();
    expect(counts).toEqual([1, 2, 2]);
    expect(countOf(r.claims, alice.id)).toBe(2);
  });

  it("ゲストの当てはめに引く乱数は、ゲストの分だけ（開く時の τ を除く）。乱数源が契約を破ると AMIDA_INVALID_RANDOM で状態は変わらない", () => {
    const s = mustClaim(started(["a", "b", "c"], [alice.id, bob.id]), 0, alice.id);
    const asked: number[] = [];
    const counting = { randomInt: (n: number) => (asked.push(n), 0) };
    claim(s, 1, bob.id, { random: counting, nowMs: 0 })._unsafeUnwrap();
    // 伏せる回なので τ（3 本 → 2 回）の前に、ゲスト 1 人・空き 1 本の候補選びと縦線選びで 2 回（それぞれ n = 1）
    expect(asked.slice(0, 2)).toEqual([1, 1]);
    const bad = claim(s, 1, bob.id, { random: { randomInt: (n) => n }, nowMs: 0 });
    expect(bad._unsafeUnwrapErr()).toEqual({ code: "AMIDA_INVALID_RANDOM" });
  });

  it("伏せない回でも、ゲストの当てはめで開くとき τ は始めた時のまま（引き直さない）", () => {
    const s = startWith(["a", "b", "c"], { memberIds: [alice.id, bob.id], guests: [guestA], hidden: false, random: seeded(4) })._unsafeUnwrap();
    const slots = roundOf(s).slots;
    const done = claim(mustClaim(s, 0, alice.id), 2, bob.id, { random: seeded(1), nowMs: 0 })._unsafeUnwrap();
    expect(revealedOf(done).reveal.slots).toEqual(slots);
  });

  it("のこりをランダムに決める（fill）は、ゲストの分も含めて埋めて開く。誰も枠を超えない", () => {
    const s = fill(started(["a", "b", "c", "d", "e", "f"], [alice.id, bob.id]), ctx)._unsafeUnwrap();
    const r = revealedOf(s);
    expect([alice.id, bob.id, guestA.id].map((id) => countOf(r.claims, id))).toEqual([2, 2, 2]);
  });

  it("ルームの人が 1 人も選ばないまま fill しても、ゲストへも均等に当たる", () => {
    const s = fill(startWith(["a", "b", "c", "d"], { memberIds: [alice.id], guests: [guestA, guestB, guestC], random: seeded(2) })._unsafeUnwrap(), { random: seeded(6), nowMs: 0 })._unsafeUnwrap();
    const r = revealedOf(s);
    for (const id of [alice.id, guestA.id, guestB.id, guestC.id]) expect(countOf(r.claims, id)).toBe(1);
  });
});

describe("性質: ゲストが居ても、開いた結果の対応が成り立つ", () => {
  it("permutation[line] = slots[σ(line)]（下の位置をたどった先）・drawnOwners[permutation[line]] = claims[line]・各人は ⌊L÷N⌋ 以上 ⌈L÷N⌉ 以下", () => {
    const people = [alice, bob, carol];
    const guestPool = [guestA, guestB, guestC];
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 7 }),
        fc.integer({ min: 0, max: 3 }),
        fc.integer({ min: 0, max: 3 }),
        fc.boolean(),
        fc.integer(),
        (names, roomCount, guestCount, hidden, seed) => {
          fc.pre(roomCount + guestCount >= 1);
          const random = seeded(seed);
          const drafted = withDraft(INITIAL_AMIDA_STATE, Array.from({ length: names }, (_, i) => `行き先${i}`), {
            memberIds: people.slice(0, roomCount).map((p) => p.id),
            guests: guestPool.slice(0, guestCount),
            hidden,
          });
          let s = start(drafted, { rev: drafted.draft.rev }, { by: alice, present: roster, random, nowMs: 0 })._unsafeUnwrap();
          const room = people.slice(0, roomCount);
          // ルームの人が、選べる限り空いている縦線を順に選ぶ
          for (let guard = 0; guard < 100 && roundOf(s).phase === "picking"; guard++) {
            const round = roundOf(s);
            const ids = round.members.map((m) => m.id);
            let moved = false;
            for (const p of room) {
              if (claimableCount(round.claims, ids, p.id) <= 0) continue;
              const line = round.claims.findIndex((c) => c === null);
              s = claim(s, line, p.id, { random, nowMs: 0 })._unsafeUnwrap();
              moved = true;
              break;
            }
            // 選べる人が居ないのに選ぶ段のままなら、ゲストへの当てはめが働いていない
            if (!moved) expect.fail("選べる人が居ないのに選ぶ段のまま");
          }
          const r = revealedOf(s);
          const n = r.members.length;
          const total = r.claims.length;
          for (const m of r.members) {
            expect(countOf(r.claims, m.id)).toBeGreaterThanOrEqual(Math.floor(total / n));
            expect(countOf(r.claims, m.id)).toBeLessThanOrEqual(Math.ceil(total / n));
          }
          expect(r.claims.every((c) => c !== null)).toBe(true);
          const bottoms = trace(r.ladder.rungs, r.ladder.rows, total);
          r.reveal.permutation.forEach((slot, line) => {
            expect(slot).toBe(r.reveal.slots[bottoms[line]!]);
            expect(r.reveal.drawnOwners[slot]).toBe(r.claims[line]);
          });
        },
      ),
      { numRuns: 200 },
    );
  });
});

describe("見積もりと始められない理由（ゲストを人数に数える）", () => {
  it("割り振る人の数は参加者 + ゲスト。行き先が足りなければ当番なしの列になる", () => {
    expect(lineEstimate(1, 3)).toEqual({ lines: 3, quota: 1, noDuty: 2 });
    expect(startBlockOf([{ name: "a", count: 1 }], 0)).toBe("no-members");
    expect(startBlockOf([{ name: "a", count: 1 }], 1)).toBe("too-few");
    expect(startBlockOf([{ name: "a", count: 1 }], 2)).toBeNull();
    expect(startBlockOf([{ name: "a", count: 1 }], MAX_LINES + 1)).toBe("too-many");
  });
});

describe("結果・持ち帰りにゲストの名前を参加者と同じ形で載せる", () => {
  const opened = (): RevealedRound =>
    revealedOf(fill(startWith(["朝会", "レビュー", "掃除"], { memberIds: [alice.id, bob.id], guests: [guestA] })._unsafeUnwrap(), ctx)._unsafeUnwrap());

  it("配る写し（members）にゲストが同じ形で入り、担当は ID から引ける", () => {
    const r = opened();
    const view = toView(startWith(["朝会", "レビュー", "掃除"], { memberIds: [alice.id, bob.id], guests: [guestA] }).map((s) => fill(s, ctx)._unsafeUnwrap())._unsafeUnwrap(), "v", 0)!;
    expect(view.members).toEqual([alice, bob, guestA]);
    expect(Object.keys(view)).not.toContain("guestIds");
    const rows = resultRows(view);
    expect(rows.map((x) => x.owner?.name).sort()).toEqual([alice.name, bob.name, guestA.name].sort());
    expect(rows.every((x) => x.adjusted === false)).toBe(true);
    expect(r.members.length).toBe(3);
  });

  it("Markdown と CSV にゲストの名前が載り、ゲストだとわかる印は付かない（手直しの印の規則は変えない）", () => {
    const s = fill(startWith(["朝会", "レビュー", "掃除"], { memberIds: [alice.id, bob.id], guests: [guestA] })._unsafeUnwrap(), ctx)._unsafeUnwrap();
    const rows = resultRows(toView(s, "v", 0)!);
    const markdown = toMarkdown(rows, 1);
    const csv = toCsv(rows);
    expect(markdown).toContain(guestA.name);
    expect(csv).toContain(`"${guestA.name}"`);
    expect(markdown).not.toContain("ゲスト（");
    expect(markdown).not.toContain("手直しあり");
    expect(csv.split("\r\n")[0]).toBe("行き先,メンバー,手直し");
  });

  it("ゲストの行を入れ替えて手直しすると、入れ替えた 2 行にだけ手直しの印が付く（Markdown・CSV）", () => {
    const filled = fill(startWith(["朝会", "レビュー", "掃除"], { memberIds: [alice.id, bob.id], guests: [guestA] })._unsafeUnwrap(), ctx)._unsafeUnwrap();
    const before = resultRows(toView(filled, "v", 0)!);
    const guestLine = before.findIndex((x) => x.owner?.id === guestA.id);
    const otherLine = before.findIndex((x) => x.owner?.id === alice.id);
    expect(before.every((x) => x.adjusted === false)).toBe(true);

    const swapped = swap(filled, guestLine, otherLine, 1_000_000_000)._unsafeUnwrap();
    const rows = resultRows(toView(swapped, "v", 0)!);

    const marked = rows.flatMap((x, i) => (x.adjusted ? [i] : []));
    expect(marked.sort()).toEqual([guestLine, otherLine].sort());
    expect(rows[guestLine]!.owner?.id).toBe(alice.id);
    expect(rows[otherLine]!.owner?.id).toBe(guestA.id);
    // 印の付かない行（入れ替えていない 3 行目）は空のまま
    const untouched = rows.findIndex((_, i) => i !== guestLine && i !== otherLine);
    expect(rows[untouched]!.adjusted).toBe(false);
    expect(toMarkdown(rows, 1)).toContain("手直し");
    const csvRows = toCsv(rows).split("\r\n").slice(1, -1);
    expect(csvRows.length).toBe(3);
    expect(csvRows.filter((l) => l.endsWith(`,""`))).toHaveLength(1); // 印が空なのは入れ替えていない行だけ
  });
});
