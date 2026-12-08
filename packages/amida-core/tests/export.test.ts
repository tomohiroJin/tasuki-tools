import { describe, expect, it } from "vitest";
import {
  INITIAL_AMIDA_STATE,
  claim,
  csvField,
  revealDurationMs,
  resultRows,
  start,
  swap,
  toCsv,
  toMarkdown,
  toView,
  type ResultRow,
} from "../src/index.js";
import { alice, bob, carol, zero } from "./support.js";

const rows: ResultRow[] = [
  { destination: "朝会", owner: alice, adjusted: false },
  { destination: "レビュー", owner: bob, adjusted: true },
  { destination: null, owner: carol, adjusted: true },
];

describe("resultRows", () => {
  const present = [alice, bob, carol];
  const opened = () => {
    let s = start(INITIAL_AMIDA_STATE, { destinations: ["朝会", "レビュー"], memberIds: [alice.id, bob.id, carol.id], hidden: true }, { by: alice, present, random: zero })._unsafeUnwrap();
    s = claim(s, 0, alice.id, { random: zero, nowMs: 0 })._unsafeUnwrap();
    s = claim(s, 1, bob.id, { random: zero, nowMs: 0 })._unsafeUnwrap();
    return claim(s, 2, carol.id, { random: zero, nowMs: 0 })._unsafeUnwrap();
  };

  it("行き先の順に、行き先・担当・手直しの有無を並べる", () => {
    // 3 本・乱数 0 → 横線の並べ替え σ も τ も [1, 2, 0]。列 → 行き先は [2, 0, 1]。行き先 0 はボブ・1 はキャロル・2 はアリス
    const view = toView(opened(), alice.id, 0)!;
    expect(resultRows(view)).toEqual([
      { destination: "朝会", owner: bob, adjusted: false },
      { destination: "レビュー", owner: carol, adjusted: false },
      { destination: null, owner: alice, adjusted: false },
    ]);
  });

  it("手直しした行に印が付き、戻すと消える", () => {
    const end = revealDurationMs(3);
    const swapped = swap(opened(), 0, 2, end)._unsafeUnwrap();
    expect(resultRows(toView(swapped, alice.id, end)!)).toEqual([
      { destination: "朝会", owner: alice, adjusted: true },
      { destination: "レビュー", owner: carol, adjusted: false },
      { destination: null, owner: bob, adjusted: true },
    ]);
    const back = swap(swapped, 2, 0, end)._unsafeUnwrap();
    expect(resultRows(toView(back, alice.id, end)!).some((r) => r.adjusted)).toBe(false);
  });

  it("結果が無い（選ぶ段）なら空。名簿に無い担当は null", () => {
    expect(resultRows({ members: [], destinations: ["a"] })).toEqual([]);
    expect(
      resultRows({ members: [alice], destinations: ["a", "b"], result: { owners: [alice.id, "p-gone"], drawnOwners: [alice.id, "p-gone"] } }),
    ).toEqual([
      { destination: "a", owner: alice, adjusted: false },
      { destination: "b", owner: null, adjusted: false },
    ]);
  });

  it("名前は id と name だけを写す", () => {
    const [row] = resultRows({ members: [{ ...alice, extra: 1 } as typeof alice], destinations: ["a"], result: { owners: [alice.id], drawnOwners: [alice.id] } });
    expect(row!.owner).toEqual(alice);
  });
});

describe("toMarkdown", () => {
  it("見出し・表・手直しの注記", () => {
    expect(toMarkdown(rows, 3)).toBe(
      [
        "## あみだくじ 3 回目",
        "",
        "| 行き先 | メンバー | 手直し |",
        "|---|---|---|",
        "| 朝会 | アリス |  |",
        "| レビュー | ボブ | あり |",
        "| お休み | キャロル | あり |",
        "",
        "手直しあり",
      ].join("\n"),
    );
  });

  it("手直しが 1 行も無ければ注記を出さない", () => {
    const text = toMarkdown([{ destination: "朝会", owner: alice, adjusted: false }], 1);
    expect(text).not.toContain("手直しあり");
    expect(text.endsWith("| 朝会 | アリス |  |")).toBe(true);
  });

  it("担当が居ない行は空", () => {
    expect(toMarkdown([{ destination: "朝会", owner: null, adjusted: false }], 1)).toContain("| 朝会 |  |  |");
  });

  it("セルの | と改行と Markdown の記号を逃がす（表が割れない）", () => {
    const text = toMarkdown([{ destination: "a|b\nc\r\nd", owner: { id: "x", name: "*e*|<f>" }, adjusted: false }], 1);
    expect(text).toContain("| a\\|b c d | \\*e\\*\\|\\<f\\> |  |");
    // 表の行は見出し・区切り・本文の 3 行だけ
    expect(text.split("\n").filter((l) => l.startsWith("|"))).toHaveLength(3);
  });
});

describe("toCsv", () => {
  it("見出しは囲まず、値はすべて引用符で囲む。CRLF・BOM なし", () => {
    expect(toCsv(rows)).toBe(
      ["行き先,メンバー,手直し", '"朝会","アリス",""', '"レビュー","ボブ","あり"', '"お休み","キャロル","あり"'].map((l) => l + "\r\n").join(""),
    );
    expect(toCsv(rows).startsWith("﻿")).toBe(false);
  });

  it("担当が居ない行は空", () => {
    expect(toCsv([{ destination: "a", owner: null, adjusted: false }])).toContain('"a","",""');
  });

  it("数式として読まれる字で始まる値は ' を付け、引用符は二重にする（track・dice と同じ）", () => {
    for (const lead of ["=", "+", "-", "@", "\t", "\r", "\n"]) {
      expect(csvField(`${lead}1`)).toBe(`"'${lead}1"`);
    }
    expect(csvField('a"b')).toBe('"a""b"');
    expect(csvField("a,b")).toBe('"a,b"');
    expect(csvField("")).toBe('""');
    const text = toCsv([{ destination: "=SUM(A1)", owner: { id: "x", name: "@cmd" }, adjusted: false }]);
    expect(text).toContain(`"'=SUM(A1)","'@cmd",""`);
  });
});
