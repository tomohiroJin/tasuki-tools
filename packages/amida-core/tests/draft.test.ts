import { describe, expect, it } from "vitest";
import {
  INITIAL_AMIDA_STATE,
  MAX_DESTINATION_LENGTH,
  MAX_DRAFT_ROWS,
  MAX_EXCLUDED,
  MAX_LINES,
  MAX_ROW_COUNT,
  claim,
  clampCount,
  expandDestinations,
  fill,
  lineEstimate,
  pruneDraft,
  reset,
  setDraft,
  startBlockOf,
  toDraftView,
  type AmidaState,
  type DraftInput,
} from "../src/index.js";
import { alice, bob, carol, dave, roster, startWith, zero } from "./support.js";

const rosterIds = roster.map((p) => p.id);
const row = (id: string, name: string, count = 1) => ({ id, name, count });
const input = (overrides: Partial<DraftInput> = {}): DraftInput => ({
  rows: [row("a", "朝会"), row("b", "レビュー", 2)],
  excluded: [],
  hidden: true,
  ...overrides,
});
const set = (s: AmidaState, i: DraftInput, by = alice) => setDraft(s, i, by, rosterIds);

describe("初期の用意", () => {
  it("空・伏せる・版 0・だれも変えていない", () => {
    expect(INITIAL_AMIDA_STATE.draft).toEqual({ rows: [], excluded: [], guests: [], hidden: true, rev: 0, editedBy: null });
  });
});

describe("setDraft", () => {
  it("用意を丸ごと置き換え、版を 1 進め、送り主を写す", () => {
    const s = set(INITIAL_AMIDA_STATE, input(), bob)._unsafeUnwrap();
    expect(s.draft).toEqual({
      rows: [row("a", "朝会"), row("b", "レビュー", 2)],
      excluded: [],
      guests: [],
      hidden: true,
      rev: 1,
      editedBy: bob,
    });
  });

  it("後に書いた人が勝つ（項目ごとに混ぜない）", () => {
    const first = set(INITIAL_AMIDA_STATE, input({ rows: [row("a", "A1")], hidden: false }), alice)._unsafeUnwrap();
    const second = set(first, input({ rows: [row("b", "B1")], hidden: true }), bob)._unsafeUnwrap();
    expect(second.draft.rows).toEqual([row("b", "B1")]);
    expect(second.draft.hidden).toBe(true);
    expect(second.draft.editedBy).toEqual(bob);
    expect(second.draft.rev).toBe(2);
  });

  it("名前は打っている途中の字のまま持つ（空白も空の名前も落とさない）", () => {
    const s = set(INITIAL_AMIDA_STATE, input({ rows: [row("a", "  朝 "), row("b", "")] }))._unsafeUnwrap();
    expect(s.draft.rows.map((r) => r.name)).toEqual(["  朝 ", ""]);
  });

  it("editedBy は送り主の写し（余計なキーを持ち込まない）", () => {
    const s = set(INITIAL_AMIDA_STATE, input(), { ...bob, extra: 1 } as typeof bob)._unsafeUnwrap();
    expect(s.draft.editedBy).toEqual(bob);
    expect(Object.keys(s.draft.editedBy!)).toEqual(["id", "name"]);
  });

  it("同じ中身では版も送り主も変えず、同じ参照を返す", () => {
    const first = set(INITIAL_AMIDA_STATE, input(), alice)._unsafeUnwrap();
    const again = set(first, input(), bob)._unsafeUnwrap();
    expect(again).toBe(first);
    expect(again.draft.rev).toBe(1);
    expect(again.draft.editedBy).toEqual(alice);
  });

  it("一部だけ違っても中身が変わったとして扱う（行・回数・名前・外した人・伏せる）", () => {
    const base = set(INITIAL_AMIDA_STATE, input())._unsafeUnwrap();
    const variants: DraftInput[] = [
      input({ rows: [row("a", "朝会"), row("b", "レビュー", 3)] }),
      input({ rows: [row("a", "朝会!"), row("b", "レビュー", 2)] }),
      input({ rows: [row("a", "朝会"), row("c", "レビュー", 2)] }),
      input({ rows: [row("b", "レビュー", 2), row("a", "朝会")] }),
      input({ rows: [row("a", "朝会")] }),
      input({ excluded: [bob.id] }),
      input({ hidden: false }),
    ];
    for (const v of variants) {
      const next = set(base, v)._unsafeUnwrap();
      expect(next).not.toBe(base);
      expect(next.draft.rev).toBe(2);
    }
  });

  it("名簿に居ない外した人を落とし、重なりをまとめ、名簿の順にそろえる", () => {
    const s = set(INITIAL_AMIDA_STATE, input({ excluded: [dave.id, "p-ghost", bob.id, dave.id] }))._unsafeUnwrap();
    expect(s.draft.excluded).toEqual([bob.id, dave.id]);
    // 順が違うだけの同じ集まりは、同じ中身
    const again = set(s, input({ excluded: [bob.id, dave.id] }))._unsafeUnwrap();
    expect(again).toBe(s);
    // 名簿に居ない人だけが違うのも、同じ中身
    expect(set(s, input({ excluded: [dave.id, bob.id, "p-ghost"] }))._unsafeUnwrap()).toBe(s);
  });

  it("回が進んでいる間は書き換えを受けず、何も変えない（失敗も返さない）", () => {
    const picking = startWith(["a", "b"], { memberIds: [alice.id, bob.id] })._unsafeUnwrap();
    const r = set(picking, input({ rows: [row("z", "ほか")] }), bob);
    expect(r._unsafeUnwrap()).toBe(picking);
    const opened = fill(picking, { random: zero, nowMs: 0 })._unsafeUnwrap();
    expect(set(opened, input({ rows: [row("z", "ほか")] }))._unsafeUnwrap()).toBe(opened);
  });

  it("やり直した後（回が無い）は、また書き換えられる", () => {
    const picking = startWith(["a", "b"])._unsafeUnwrap();
    const back = reset(picking)._unsafeUnwrap();
    const next = set(back, input({ rows: [row("z", "ほか")] }), carol)._unsafeUnwrap();
    expect(next.draft.rev).toBe(back.draft.rev + 1);
    expect(next.draft.editedBy).toEqual(carol);
  });

  it("同じ id が 2 つある用意は拒む（状態は変えない）", () => {
    const r = set(INITIAL_AMIDA_STATE, input({ rows: [row("a", "x"), row("a", "y")] }));
    expect(r._unsafeUnwrapErr()).toEqual({ code: "AMIDA_INVALID_DRAFT" });
  });

  it("id の形・回数・名前の長さ・行の数・外した人の数・長さの上限を超えたら拒む。ちょうど上限は通る", () => {
    const bad = (i: Partial<DraftInput>) => set(INITIAL_AMIDA_STATE, input(i))._unsafeUnwrapErr().code;
    expect(bad({ rows: [row("", "x")] })).toBe("AMIDA_INVALID_DRAFT");
    expect(bad({ rows: [row("a".repeat(17), "x")] })).toBe("AMIDA_INVALID_DRAFT");
    expect(bad({ rows: [row("a b", "x")] })).toBe("AMIDA_INVALID_DRAFT");
    expect(bad({ rows: [row("a", "x", 0)] })).toBe("AMIDA_INVALID_DRAFT");
    expect(bad({ rows: [row("a", "x", MAX_ROW_COUNT + 1)] })).toBe("AMIDA_INVALID_DRAFT");
    expect(bad({ rows: [row("a", "x", 1.5)] })).toBe("AMIDA_INVALID_DRAFT");
    expect(bad({ rows: [row("a", "x".repeat(MAX_DESTINATION_LENGTH + 1))] })).toBe("AMIDA_INVALID_DRAFT");
    const many = Array.from({ length: MAX_DRAFT_ROWS + 1 }, (_, i) => row(`r${i}`, "x"));
    expect(bad({ rows: many })).toBe("AMIDA_INVALID_DRAFT");
    expect(bad({ excluded: Array.from({ length: MAX_EXCLUDED + 1 }, (_, i) => `p${i}`) })).toBe("AMIDA_INVALID_DRAFT");
    expect(bad({ excluded: ["x".repeat(65)] })).toBe("AMIDA_INVALID_DRAFT");

    const okMany = Array.from({ length: MAX_DRAFT_ROWS }, (_, i) => row(`r${i}`, "x"));
    expect(set(INITIAL_AMIDA_STATE, input({ rows: okMany })).isOk()).toBe(true);
    expect(set(INITIAL_AMIDA_STATE, input({ rows: [row("a".repeat(16), "x".repeat(MAX_DESTINATION_LENGTH), MAX_ROW_COUNT)] })).isOk()).toBe(true);
    expect(set(INITIAL_AMIDA_STATE, input({ rows: [] })).isOk()).toBe(true);
    // 部屋が大きいと、1 回の人数の上限より多くの人を外せる
    expect(set(INITIAL_AMIDA_STATE, input({ excluded: Array.from({ length: MAX_LINES + 1 }, (_, i) => `p${i}`) })).isOk()).toBe(true);
    expect(set(INITIAL_AMIDA_STATE, input({ excluded: Array.from({ length: MAX_EXCLUDED }, (_, i) => `p${i}`) })).isOk()).toBe(true);
  });

  it("元の状態も入力も書き換えない", () => {
    const i = input({ excluded: [bob.id] });
    const copy = structuredClone(i);
    const before = structuredClone(INITIAL_AMIDA_STATE);
    const s = set(INITIAL_AMIDA_STATE, i)._unsafeUnwrap();
    expect(INITIAL_AMIDA_STATE).toEqual(before);
    expect(i).toEqual(copy);
    expect(s.draft.rows).not.toBe(i.rows);
  });

  it("座席の番号 seq と回には触れない", () => {
    const s = set(INITIAL_AMIDA_STATE, input())._unsafeUnwrap();
    expect(s.seq).toBe(0);
    expect(s.round).toBeNull();
  });
});

describe("pruneDraft（名簿から去った人を外した人から落とす）", () => {
  it("名簿に居ない外した人を落とすが、版と送り主は変えない（顔ぶれの違いは、始めるが members で見る）", () => {
    const s = set(INITIAL_AMIDA_STATE, input({ excluded: [bob.id, dave.id] }), carol)._unsafeUnwrap();
    const pruned = pruneDraft(s, [alice.id, bob.id, carol.id]);
    expect(pruned.draft.excluded).toEqual([bob.id]);
    expect(pruned.draft.rev).toBe(s.draft.rev);
    expect(pruned.draft.editedBy).toEqual(carol);
  });

  it("名簿に居る人は落とさない。落とすものが無ければ同じ参照を返す", () => {
    const s = set(INITIAL_AMIDA_STATE, input({ excluded: [bob.id, dave.id] }))._unsafeUnwrap();
    expect(pruneDraft(s, rosterIds)).toBe(s);
    expect(pruneDraft(INITIAL_AMIDA_STATE, [])).toBe(INITIAL_AMIDA_STATE);
  });

  it("回が進んでいる間も落とす（用意は回の間も残る）", () => {
    const picking = startWith(["a", "b"], { memberIds: [alice.id, bob.id] })._unsafeUnwrap();
    expect(picking.draft.excluded).toEqual([carol.id, dave.id]);
    const pruned = pruneDraft(picking, [alice.id, bob.id, carol.id]);
    expect(pruned.draft.excluded).toEqual([carol.id]);
    expect(pruned.round).toBe(picking.round);
  });
});

describe("toDraftView", () => {
  it("用意の段なら用意を写す（配列は共有しない）", () => {
    const s = set(INITIAL_AMIDA_STATE, input({ excluded: [bob.id] }), carol)._unsafeUnwrap();
    const v = toDraftView(s)!;
    expect(v).toEqual({
      rows: [row("a", "朝会"), row("b", "レビュー", 2)],
      excluded: [bob.id],
      guests: [],
      hidden: true,
      rev: 1,
      editedBy: carol,
    });
    v.rows[0]!.name = "x";
    v.excluded.push("x");
    expect(s.draft.rows[0]!.name).toBe("朝会");
    expect(s.draft.excluded).toEqual([bob.id]);
  });

  it("まだ誰も変えていなければ editedBy は null", () => {
    expect(toDraftView(INITIAL_AMIDA_STATE)!.editedBy).toBeNull();
  });

  it("回があれば（選ぶ段・開いた後）undefined。キーを作らせないため", () => {
    const picking = startWith(["a", "b"])._unsafeUnwrap();
    expect(toDraftView(picking)).toBeUndefined();
    const opened = fill(picking, { random: zero, nowMs: 0 })._unsafeUnwrap();
    expect(toDraftView(opened)).toBeUndefined();
    expect(toDraftView(claim(picking, 0, alice.id, { random: zero, nowMs: 0 })._unsafeUnwrap())).toBeUndefined();
  });

  it("やり直すと、前の回を始めた時の用意がそのまま出る", () => {
    const picking = startWith(["a", "b"], { memberIds: [alice.id, bob.id] })._unsafeUnwrap();
    const back = reset(picking)._unsafeUnwrap();
    expect(toDraftView(back)).toEqual({ ...picking.draft, rows: picking.draft.rows, excluded: picking.draft.excluded });
    expect(toDraftView(back)!.rows.map((r) => r.name)).toEqual(["a", "b"]);
  });
});

describe("展開（回数 → 名前の並び）", () => {
  it("回数 1 は名前のまま、2 以上は「名前 k」。名前は前後の空白を落とす", () => {
    expect(expandDestinations([{ name: " 朝会 ", count: 1 }, { name: "レビュー", count: 3 }])).toEqual([
      "朝会",
      "レビュー 1",
      "レビュー 2",
      "レビュー 3",
    ]);
  });

  it("回数は 1〜上限に収める", () => {
    expect(clampCount(0)).toBe(1);
    expect(clampCount(-3)).toBe(1);
    expect(clampCount(Number.NaN)).toBe(1);
    expect(clampCount(Number.POSITIVE_INFINITY)).toBe(1);
    expect(clampCount(2.9)).toBe(2);
    expect(clampCount(MAX_ROW_COUNT + 5)).toBe(MAX_ROW_COUNT);
    expect(MAX_ROW_COUNT).toBe(MAX_LINES);
    expect(expandDestinations([{ name: "x", count: 99 }])).toHaveLength(MAX_LINES);
  });

  it("縦線の本数・1 人あたり・当番なしの数", () => {
    expect(lineEstimate(5, 2)).toEqual({ lines: 5, quota: 3, noDuty: 0 });
    expect(lineEstimate(1, 3)).toEqual({ lines: 3, quota: 1, noDuty: 2 });
    expect(lineEstimate(4, 0)).toEqual({ lines: 4, quota: 0, noDuty: 0 });
  });
});

describe("startBlockOf（始められない理由。サーバーの検めと同じ順）", () => {
  const rows = (...names: string[]) => names.map((name) => ({ name, count: 1 }));
  it("理由を順に返し、始められるなら null", () => {
    expect(startBlockOf([], 2)).toBe("no-destinations");
    expect(startBlockOf(rows("a", " "), 2)).toBe("empty-name");
    expect(startBlockOf(rows("x".repeat(MAX_DESTINATION_LENGTH + 1)), 2)).toBe("name-too-long");
    expect(startBlockOf(rows("a", "b"), 0)).toBe("no-members");
    expect(startBlockOf(rows("a"), 1)).toBe("too-few");
    expect(startBlockOf([{ name: "a", count: MAX_LINES }, { name: "b", count: 1 }], 2)).toBe("too-many");
    expect(startBlockOf(rows("a", "b"), 2)).toBeNull();
  });
});
