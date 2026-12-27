import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { SC040_LIMIT, sc040OversizedLines, findStaleSizeExceptions } from "./size.mjs";

const linesOf = (n) => "x\n".repeat(n);

describe("sc040OversizedLines: 300 行を超えた分の合計", () => {
  test("ちょうど上限のファイルは数えず、1 行超えたら 1 行と数える", () => {
    const at = sc040OversizedLines(new Map([["a.ts", linesOf(SC040_LIMIT)]]), []);
    assert.deepEqual(at, { excess: 0, files: [] });
    const over = sc040OversizedLines(new Map([["a.ts", linesOf(SC040_LIMIT + 1)]]), []);
    assert.deepEqual(over, { excess: 1, files: [{ file: "a.ts", lines: SC040_LIMIT + 1 }] });
  });

  test("既に大きいファイルがさらに伸びたら、数も増える", () => {
    const before = sc040OversizedLines(new Map([["a.ts", linesOf(600)]]), []).excess;
    const after = sc040OversizedLines(new Map([["a.ts", linesOf(700)]]), []).excess;
    assert.equal(after - before, 100);
  });

  test("大きいファイルを 2 つに分けたら、どちらも上限を超えていても数は減る", () => {
    const whole = sc040OversizedLines(new Map([["a.ts", linesOf(700)]]), []).excess;
    const split = sc040OversizedLines(new Map([["a.ts", linesOf(350)], ["b.ts", linesOf(350)]]), []).excess;
    assert.ok(split < whole, `${whole} → ${split}`);
  });

  test("例外に載せたファイルは数えない。大きい順に並べる", () => {
    const files = new Map([["a.ts", linesOf(310)], ["bank.ts", linesOf(900)], ["c.ts", linesOf(400)]]);
    const r = sc040OversizedLines(files, [{ file: "bank.ts", reason: "定型文" }]);
    assert.equal(r.excess, 110);
    assert.deepEqual(r.files.map((f) => f.file), ["c.ts", "a.ts"]);
  });
});

describe("findStaleSizeExceptions: 腐った例外を名指しする", () => {
  const files = new Map([["bank.ts", linesOf(900)], ["small.ts", linesOf(10)]]);

  test("実在して理由があれば問題なし。上限以内に縮んでも落とさない", () => {
    assert.deepEqual(findStaleSizeExceptions([{ file: "bank.ts", reason: "定型文" }, { file: "small.ts", reason: "定型文" }], files), []);
  });

  test("理由が無い・走査対象に無い例外を挙げる", () => {
    const one = (e) => {
      const problems = findStaleSizeExceptions([e], files);
      assert.equal(problems.length, 1, JSON.stringify(e));
      return problems[0];
    };
    assert.match(one({ file: "bank.ts", reason: " " }), /理由.*bank\.ts/);
    assert.match(one({ file: "gone.ts", reason: "定型文" }), /gone\.ts.*ありません/);
  });
});
