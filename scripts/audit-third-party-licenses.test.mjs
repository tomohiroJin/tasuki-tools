/**
 * audit-third-party-licenses.mjs の判定（許可していないライセンス・文の欠け・表記の古さ）の単体テスト（#740）。
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  extractCoreLicense,
  extractLicenseComment,
  findLicenseProblems,
  parseLicensesOutput,
  renderNotices,
} from "./audit-third-party-licenses.mjs";

const entry = (over = {}) => ({ name: "a", license: "MIT", text: "Copyright A", platformBinary: false, ...over });

describe("findLicenseProblems", () => {
  test("許可したライセンスで文があれば問題なし", () => {
    assert.deepEqual(findLicenseProblems([entry(), entry({ name: "b", license: "ISC" })]), []);
  });

  test("許可していないライセンスは名前とライセンスを挙げる", () => {
    const problems = findLicenseProblems([entry({ name: "gpl-lib", license: "GPL-3.0" })]);
    assert.equal(problems.length, 1);
    assert.match(problems[0], /gpl-lib/);
    assert.match(problems[0], /GPL-3\.0/);
  });

  test("許可した名前を含むだけの式（MIT OR GPL-3.0）は通さない", () => {
    assert.equal(findLicenseProblems([entry({ license: "MIT OR GPL-3.0" })]).length, 1);
  });

  test("ライセンス文が無い依存を挙げる（空白だけの文も無いとみなす）", () => {
    assert.equal(findLicenseProblems([entry({ text: null })]).length, 1);
    assert.equal(findLicenseProblems([entry({ text: " \n" })]).length, 1);
  });

  test("OS ごとの実行ファイルも、許可していないライセンスなら挙げる", () => {
    assert.equal(findLicenseProblems([entry({ license: "GPL-3.0", platformBinary: true })]).length, 1);
  });
});

describe("renderNotices", () => {
  test("名前の順に並び、入力の順に依らない", () => {
    const a = entry({ name: "a" });
    const b = entry({ name: "b", text: "Copyright B" });
    assert.equal(renderNotices([b, a]), renderNotices([a, b]));
    const text = renderNotices([b, a]);
    assert.ok(text.indexOf("Copyright A") < text.indexOf("Copyright B"));
  });

  test("OS ごとの実行ファイルは載せない（手元と CI で出力を変えない）", () => {
    const text = renderNotices([entry(), entry({ name: "bin-linux", platformBinary: true })]);
    assert.doesNotMatch(text, /bin-linux/);
  });

  test("同じ名前の別の版は、文が同じなら 1 つにまとめ、違えば両方載せる", () => {
    const count = (s) => s.split("\na (MIT)\n").length - 1;
    assert.equal(count(renderNotices([entry(), entry()])), 1);
    assert.equal(count(renderNotices([entry(), entry({ text: "Copyright A2" })])), 2);
  });

  test("CRLF を LF に揃える", () => {
    assert.doesNotMatch(renderNotices([entry({ text: "x\r\ny" })]), /\r/);
  });
});

describe("parseLicensesOutput", () => {
  test("ライセンスごとの一覧を、置き場 1 つにつき 1 件へ開く", () => {
    const out = JSON.stringify({ MIT: [{ name: "a", paths: ["/p1", "/p2"] }], ISC: [{ name: "b", paths: ["/p3"] }] });
    assert.deepEqual(parseLicensesOutput(out), [
      { name: "a", license: "MIT", dir: "/p1" },
      { name: "a", license: "MIT", dir: "/p2" },
      { name: "b", license: "ISC", dir: "/p3" },
    ]);
  });

  test("JSON でない出力は例外にする（空の一覧として緑にしない）", () => {
    assert.throws(() => parseLicensesOutput("No licenses in packages found"));
  });
});

describe("extractCoreLicense", () => {
  test("本体の文だけを取り出し、道具が抱える依存の一覧は落とす", () => {
    const md = "# Vite core license\nMIT License\n\nCopyright (c) V\n\n# Licenses of bundled dependencies\nApache-2.0";
    assert.equal(extractCoreLicense(md), "MIT License\n\nCopyright (c) V");
  });

  test("見出しの無い文は、MIT License から終わりまでを返す", () => {
    assert.equal(extractCoreLicense("MIT License\n\nCopyright (c) R\n"), "MIT License\n\nCopyright (c) R");
  });

  test("MIT でなくなったら例外にする", () => {
    assert.throws(() => extractCoreLicense("Apache License"));
  });
});

describe("extractLicenseComment", () => {
  test("MIT License からコメントの終わりまでを、行頭の * を外して取り出す", () => {
    const css = "/* 由来\n *\n * MIT License\n *\n * Copyright (c) X\n * SOFTWARE. */\nbody {}";
    assert.equal(extractLicenseComment(css), "MIT License\n\nCopyright (c) X\nSOFTWARE.");
  });

  test("許諾文が無ければ例外にする", () => {
    assert.throws(() => extractLicenseComment("body {}"));
  });
});
