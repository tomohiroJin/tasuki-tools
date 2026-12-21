/**
 * ゲストの受け入れの判定（`admitGuests`・#786）の性質テスト。
 *
 * 判定は、正規化 → 保存済みの見分け → 名簿・ほかのゲストとの同名、の順に 4 回続けて穴が出た所。
 * 例を足すのでなく、**出力に対する性質**で守る。同名の判定は `admitGuests` と別の書き方で計算する
 * （同名かは大文字側へ畳んで比べる。渡す `conflicts` は小文字側へ畳む）。
 * 「保存済み」の見分け（ID と正規化した後の名前が字面まで同じ）は仕様そのもので、性質の中でも同じ式を使う。
 * その仕様は下の例のテスト（同じ ID で名前を言い換えたゲストは新しいゲストとして検める）で固定する。
 * 「同名が無ければ通る」（完全性）も例のテストが守る（#786 の 5 回目のレビューの記録）。
 * 名前は大文字小文字・全角・前後と中の空白の言い換えを含む小さな字母から作り、同名がよく起きるようにする。
 */
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { admitGuests, type DraftGuest, type NameConflict } from "../src/index.js";

// ---- 渡す規約（同期サーバーの表示名の規約と同じ性質: NFKC・前後を落とす・中の空白を畳む・空は不可。同名は大文字小文字を区別しない） ----

const normalize = (name: string): string | null => {
  const n = name.normalize("NFKC").replace(/\s+/gu, " ").trim();
  return n === "" ? null : n;
};
const conflicts: NameConflict = (existing, name) =>
  existing.some((e) => e.displayName.trim().toLowerCase() === name.trim().toLowerCase());
const rules = { normalize, conflicts };

// ---- 期待値の側（admitGuests と別の書き方） ----

/** 同名か（大文字側へ畳む。渡す `conflicts` とは別の書き方） */
const sameName = (a: string, b: string): boolean => a.trim().toUpperCase() === b.trim().toUpperCase();
/** 正規化と同値な言い換え: 英字を全角にし、前後と中に空白を足す */
const widen = (name: string): string =>
  "　" + [...name].map((c) => (/[A-Za-z]/u.test(c) ? String.fromCharCode(c.charCodeAt(0) + 0xfee0) : c)).join("") + " ";

// ---- 入力の生成 ----

const FRAGMENTS = ["a", "A", "ａ", "Ａ", "b", "ｂ", "é", " ", "　", "\t"];
const rawName = fc.array(fc.constantFrom(...FRAGMENTS), { maxLength: 5 }).map((p) => p.join(""));
const cleanName = rawName.map(normalize).filter((n): n is string => n !== null);

interface Scenario {
  readonly roster: { id: string; name: string }[];
  readonly saved: DraftGuest[];
  /** 送ってきた並び（保存済みのゲストと同じ字面のものと、新しい名前が混ざる） */
  readonly next: DraftGuest[];
}

const scenario: fc.Arbitrary<Scenario> = fc
  .record({
    roster: fc.array(cleanName, { maxLength: 3 }),
    saved: fc.array(cleanName, { maxLength: 3 }),
    plan: fc.array(
      fc.oneof(
        // 新しいゲスト
        rawName.map((name) => ({ name })),
        // 保存済みのゲストを、そのまま送る
        fc.nat(5).map((ref) => ({ ref })),
        // 保存済みのゲストと同じ ID のまま、名前を言い換える（大文字小文字・全角・別の名前）
        fc.record({ ref: fc.nat(5), name: rawName }),
      ),
      { maxLength: 6 },
    ),
  })
  .map(({ roster, saved, plan }) => {
    const savedGuests = saved.map((name, i) => ({ id: `g-s${i}`, name }));
    const used = new Set<string>();
    const next: DraftGuest[] = [];
    plan.forEach((entry, i) => {
      if ("ref" in entry) {
        const s = savedGuests[entry.ref % Math.max(savedGuests.length, 1)];
        if (s !== undefined && !used.has(s.id)) {
          used.add(s.id);
          next.push({ id: s.id, name: "name" in entry ? entry.name : s.name });
        }
        return;
      }
      next.push({ id: `g-n${i}`, name: entry.name });
    });
    return { roster: roster.map((name, i) => ({ id: `p-${i}`, name })), saved: savedGuests, next };
  });

const runs = { numRuns: 400 };

describe("admitGuests（ゲストの受け入れ）", () => {
  it("P1 不動点: 保存済みのゲストをそのまま送れば、名簿がどうでも通る（入室で書き換えが拒まれ続けない）", () => {
    fc.assert(
      fc.property(scenario, ({ roster, saved }) => {
        const result = admitGuests(saved, saved, roster, rules);
        expect(result.isOk() && result.value).toEqual(saved);
      }),
      runs,
    );
  });

  it("P2 正規化の不変: 名前を同値な生の名前（全角・空白の違い）に置き換えても、結果は変わらない", () => {
    fc.assert(
      fc.property(scenario, ({ roster, saved, next }) => {
        const widened = next.map((g) => ({ id: g.id, name: widen(g.name) }));
        const a = admitGuests(next, saved, roster, rules);
        const b = admitGuests(widened, saved, roster, rules);
        expect(b.isOk()).toBe(a.isOk());
        if (a.isOk() && b.isOk()) expect(b.value).toEqual(a.value);
        if (a.isErr() && b.isErr()) expect(b.error).toEqual(a.error);
      }),
      runs,
    );
  });

  it("P3 新しい同名の不在: 通ったとき、保存済みと一致しないゲストは、名簿・ほかのどのゲストとも同名にならない", () => {
    fc.assert(
      fc.property(scenario, ({ roster, saved, next }) => {
        const result = admitGuests(next, saved, roster, rules);
        if (result.isErr()) return;
        const out = result.value;
        out.forEach((g, j) => {
          const isSaved = saved.some((s) => s.id === g.id && s.name === g.name);
          if (isSaved) return;
          expect(roster.some((r) => sameName(g.name, r.name))).toBe(false);
          expect(out.some((o, k) => k !== j && sameName(g.name, o.name))).toBe(false);
        });
      }),
      runs,
    );
  });

  it("P4 順序の保存: 通ったとき、出力の ID の並びは入力の並びと同じ（保存済みと新しいが混ざっても）", () => {
    fc.assert(
      fc.property(scenario, ({ roster, saved, next }) => {
        const result = admitGuests(next, saved, roster, rules);
        if (result.isErr()) return;
        expect(result.value.map((g) => g.id)).toEqual(next.map((g) => g.id));
      }),
      runs,
    );
  });

  it("P5 拒否: 新しいゲストに名簿の名前を、正規化前の形（全角・大文字・空白つき）で入れると、必ず AMIDA_GUEST_NAME_TAKEN", () => {
    fc.assert(
      fc.property(scenario.filter((s) => s.roster.length > 0), fc.nat(), ({ roster, saved }, pick) => {
        const target = roster[pick % roster.length]!;
        const guest = { id: "g-new", name: widen(target.name).toUpperCase() };
        const result = admitGuests([guest], saved, roster, rules);
        expect(result.isErr() && result.error).toEqual({ code: "AMIDA_GUEST_NAME_TAKEN" });
      }),
      runs,
    );
  });

  it("出力は正規化した名前で、入力の配列と共有しない（新しい配列・新しいオブジェクト）", () => {
    const next = [{ id: "g-1", name: "　Ａ  b " }];
    const result = admitGuests(next, [], [], rules)._unsafeUnwrap();
    expect(result).toEqual([{ id: "g-1", name: "A b" }]);
    expect(result).not.toBe(next);
    expect(result[0]).not.toBe(next[0]);
  });
});

describe("admitGuests（拒否の理由と、同名の相手）", () => {
  const people = [
    { id: "p-a", name: "アリス" },
    { id: "p-b", name: "bob" },
  ];

  it("規約に通らない名前（空・空白だけ）は AMIDA_INVALID_GUEST_NAME。同名より先に見る", () => {
    expect(admitGuests([{ id: "g-1", name: " 　 " }], [], people, rules)._unsafeUnwrapErr()).toEqual({ code: "AMIDA_INVALID_GUEST_NAME" });
    expect(admitGuests([{ id: "g-1", name: "アリス" }, { id: "g-2", name: "" }], [], people, rules)._unsafeUnwrapErr()).toEqual({
      code: "AMIDA_INVALID_GUEST_NAME",
    });
  });

  it("名簿の全参加者と同じ名前は AMIDA_GUEST_NAME_TAKEN（大文字小文字・全角も同じ名前）", () => {
    expect(admitGuests([{ id: "g-1", name: "アリス" }], [], people, rules)._unsafeUnwrapErr()).toEqual({ code: "AMIDA_GUEST_NAME_TAKEN" });
    expect(admitGuests([{ id: "g-1", name: "ＢＯＢ" }], [], people, rules)._unsafeUnwrapErr()).toEqual({ code: "AMIDA_GUEST_NAME_TAKEN" });
  });

  it("ゲスト同士の同名も拒む（後ろが前と同じ）", () => {
    const err = admitGuests([{ id: "g-1", name: "Zed" }, { id: "g-2", name: "Ｚｅｄ" }], [], people, rules)._unsafeUnwrapErr();
    expect(err).toEqual({ code: "AMIDA_GUEST_NAME_TAKEN" });
  });

  it("保存済みのゲストと同名の新しいゲスト（別の ID）は拒む。保存済みの側は照らし直さない", () => {
    const saved = [{ id: "g-s", name: "carol" }];
    expect(admitGuests([...saved, { id: "g-n", name: "Carol" }], saved, people, rules)._unsafeUnwrapErr()).toEqual({ code: "AMIDA_GUEST_NAME_TAKEN" });
    // 消したゲスト（今の用意に残さないもの）は相手にしない
    expect(admitGuests([{ id: "g-n", name: "Carol" }], saved, people, rules).isOk()).toBe(true);
    // 保存後に同名の人が入室しても、保存済みのまま送れば通る
    const joined = [...people, { id: "p-c", name: "Carol" }];
    expect(admitGuests(saved, saved, joined, rules)._unsafeUnwrap()).toEqual(saved);
  });

  it("保存済みと同じ ID でも、名前が字面まで同じでなければ新しいゲストとして検める（別の名前・大文字小文字の違い）", () => {
    const saved = [{ id: "g-s", name: "carol" }];
    // 名簿の人の名前に変えた
    expect(admitGuests([{ id: "g-s", name: "アリス" }], saved, people, rules)._unsafeUnwrapErr()).toEqual({ code: "AMIDA_GUEST_NAME_TAKEN" });
    // 大文字小文字だけを変えた。保存済みではなく新しいゲストなので、名簿の同名（大文字小文字の違い）を拒む
    const withCarol = [...people, { id: "p-c", name: "Carol" }];
    expect(admitGuests([{ id: "g-s", name: "Carol" }], saved, withCarol, rules)._unsafeUnwrapErr()).toEqual({ code: "AMIDA_GUEST_NAME_TAKEN" });
  });

  it("重ならなければ通る。ゲストが空でも通る", () => {
    expect(admitGuests([{ id: "g-1", name: "ゲストA" }, { id: "g-2", name: "ゲストB" }], [], people, rules).isOk()).toBe(true);
    expect(admitGuests([], [], people, rules)._unsafeUnwrap()).toEqual([]);
  });
});
