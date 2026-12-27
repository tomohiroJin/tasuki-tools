import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { SC041_WINDOW, normalizeLines, sc041DuplicatedLines } from "./duplicates.mjs";

/** 互いに違う n 行の文。`tag` を変えると別の塊になる。 */
const block = (tag, n) => Array.from({ length: n }, (_, i) => `const ${tag}${i} = ${i};`).join("\n") + "\n";
const measure = (files) => sc041DuplicatedLines(new Map(Object.entries(files)));

describe("normalizeLines: 写しの比べに使わない行を落とす", () => {
  test("空行・コメント・取り込み・閉じ括弧だけの行を落とし、字下げを揃える", () => {
    const src = [
      'import a from "a";',
      "import {",
      "  b,",
      '} from "b";',
      'export { c } from "c";',
      'export * from "d";',
      "/** 説明",
      " * 続き",
      " */",
      "/* 1 行 */",
      "// 行コメント",
      "",
      "function f() {",
      "    return 1;",
      "}",
    ].join("\n");
    assert.deepEqual(normalizeLines(src), ["function f() {", "return 1;"]);
  });

  test("行頭の import(…) と import.meta は取り込み文ではない。続く行を飲み込まない", () => {
    const src = "import('qrcode')\n  .then(show)\nimport.meta.env.DEV\nconst x = 1;\n";
    assert.deepEqual(normalizeLines(src), ["import('qrcode')", ".then(show)", "import.meta.env.DEV", "const x = 1;"]);
  });

  test("続けて書いた閉じ括弧と、JSX の中のコメントも落とす", () => {
    const src = ["],", "}));", "]);", ")}", "{/* 1 行 */}", "{/* 複数行の", "  続き */}", "<p>残る</p>"].join("\n");
    assert.deepEqual(normalizeLines(src), ["<p>残る</p>"]);
  });

  test("複数行の取り込みの後の行は落とさない", () => {
    assert.deepEqual(normalizeLines('import {\n  a,\n} from "a";\nconst x = 1;\n'), ["const x = 1;"]);
  });
});

describe("sc041DuplicatedLines: 別のファイルと同じ塊に入る行の合計", () => {
  test("ちょうど窓の長さで写しになり、1 行短ければ写しにならない", () => {
    const hit = measure({ "a.ts": block("a", SC041_WINDOW), "b.ts": block("a", SC041_WINDOW) });
    assert.equal(hit.lines, SC041_WINDOW * 2);
    const miss = measure({ "a.ts": block("a", SC041_WINDOW - 1), "b.ts": block("a", SC041_WINDOW - 1) });
    assert.deepEqual(miss, { lines: 0, files: [] });
  });

  test("重なる窓の行を二重に数えない", () => {
    const r = measure({ "a.ts": block("a", 35), "b.ts": block("a", 35) });
    assert.equal(r.lines, 70);
  });

  test("同じファイルの中だけの繰り返しは数えない", () => {
    assert.equal(measure({ "a.ts": block("a", 25) + block("a", 25) }).lines, 0);
  });

  test("ファイルごとの行数と写しの相手を、行の多い順に出す", () => {
    const r = measure({
      "a.ts": block("a", 20) + block("z", 30),
      "b.ts": block("a", 20),
      "c.ts": block("z", 30),
      "d.ts": block("d", 40),
    });
    assert.deepEqual(r.files, [
      { file: "a.ts", lines: 50, partners: ["b.ts", "c.ts"] },
      { file: "c.ts", lines: 30, partners: ["a.ts"] },
      { file: "b.ts", lines: 20, partners: ["a.ts"] },
    ]);
  });

  test("3 つ目の写しを足せば増え、長い写しの途中を消して 2 つに割れば減る", () => {
    const long = block("a", 60);
    const two = measure({ "a.ts": long, "b.ts": long }).lines;
    assert.ok(measure({ "a.ts": long, "b.ts": long, "c.ts": block("a", 20) }).lines > two);
    const cut = long.split("\n").filter((_, i) => i < 25 || i >= 35).join("\n");
    assert.ok(measure({ "a.ts": long, "b.ts": cut }).lines < two);
  });
});
