/**
 * audit-adr-index.mjs の判定の自己テスト（#723）。
 *
 * 作り物の README・ADR・追記の索引の文字列で、違反の型を 1 つずつ見る。
 * 実物のリポジトリに対する起動は `wiring-audit-adr-index.test.mjs`。
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  ADR_DIRS,
  isAddendumHeading,
  parseStatus,
  parseAdrHeader,
  parseIndexTable,
  classifyAdrDirFiles,
  findAdrDirs,
  checkIndex,
  checkTopicMap,
  checkAddenda,
} from "./audit-adr-index.mjs";

const DIR = "docs/adr";

/** 作り物の ADR。 */
function adr(num, title, { status = "Accepted（2026-01-01）", body = "" } = {}) {
  return [`# ADR-${num}: ${title}`, "", `- **ステータス**: ${status}`, "- **日付**: 2026-01-01", "", "## 背景", "", "本文。", body].join("\n");
}

/** 作り物の一覧。`rows` は [番号, ファイル, 題, ステータス]。 */
function readme(rows, { map = rows.map((r) => `- [${r[0]}](./${r[1]}) — 説明`) } = {}) {
  return [
    "# ADR",
    "",
    "## 置き場の使い分け",
    "",
    "| 置き場 | 範囲 |",
    "|---|---|",
    "| `docs/adr/` | 横断 |",
    "",
    "## 主題別の地図",
    "",
    "### 主題",
    "",
    ...map,
    "",
    "## 一覧",
    "",
    "| # | タイトル | ステータス | 備考 |",
    "|---|---|---|---|",
    ...rows.map((r) => `| [${r[0]}](./${r[1]}) | ${r[2]} | ${r[3]} | ${r[4] ?? ""} |`),
    "",
    "## 追記の索引",
    "",
    "- [0001](./0001-a.md) は地図の外",
  ].join("\n");
}

const A = { file: "0001-a.md", text: adr("0001", "一つ目の決定") };
const B = { file: "0002-b.md", text: adr("0002", "二つ目の `code` の決定", { status: "Rejected（2026-01-02。却下）" }) };
const ROW_A = ["0001", "0001-a.md", "一つ目の決定", "Accepted"];
const ROW_B = ["0002", "0002-b.md", "二つ目の `code` の決定", "Rejected", "採らなかった案"];

describe("parseStatus（ステータスの語と、置換先）", () => {
  test("先頭の語を読み、括弧書きは比べる対象にしない", () => {
    assert.deepEqual(parseStatus("Accepted（2026-08-09）", DIR), { kind: "Accepted" });
    assert.deepEqual(parseStatus("Accepted（0005 を置換）", DIR), { kind: "Accepted" });
    assert.deepEqual(parseStatus("**Accepted**（追記）", DIR), { kind: "Accepted" });
    assert.deepEqual(parseStatus("Rejected（2026-11-06。却下）", DIR), { kind: "Rejected" });
    assert.deepEqual(parseStatus("Proposed", DIR), { kind: "Proposed" });
  });

  test("Superseded は置換先を「置き場/番号」まで読む（番号だけ・置き場つき・リンクのどれでも同じ値）", () => {
    // Given: 同じ置き場の番号だけ・リンク・別の置き場
    const dir = "docs/timer/adr";
    // When / Then
    assert.deepEqual(parseStatus("Superseded by 0008", dir), { kind: "Superseded", target: "docs/timer/adr/0008" });
    assert.deepEqual(parseStatus("Superseded by [ADR-0008](./0008-x.md)", dir), { kind: "Superseded", target: "docs/timer/adr/0008" });
    assert.deepEqual(parseStatus("Superseded by docs/adr/0002", dir), { kind: "Superseded", target: "docs/adr/0002" });
    assert.deepEqual(parseStatus("Superseded by [docs/adr/0002](../../adr/0002-x.md)（決定 4）", dir), { kind: "Superseded", target: "docs/adr/0002" });
    assert.deepEqual(parseStatus("Superseded by ADR-0008（2026-01-01）", dir), { kind: "Superseded", target: "docs/timer/adr/0008" });
  });

  test("読めない語・宛先の無い Superseded は null（黙って通さない）", () => {
    assert.equal(parseStatus("採択済み", DIR), null);
    assert.equal(parseStatus("Acceptedish", DIR), null);
    assert.equal(parseStatus("Superseded", DIR), null);
    assert.equal(parseStatus("Superseded by 後継", DIR), null);
    assert.equal(parseStatus("", DIR), null);
  });

  test("語の後ろに括弧書きでない字が続くものは null（別のステータスを後ろに書いても通さない）", () => {
    // Given: 先頭の語は読めるが、後ろに括弧なしで別の語が続く字（#723 のレビュー）
    // When / Then
    assert.equal(parseStatus("Accepted → Rejected", DIR), null);
    assert.equal(parseStatus("Accepted / Superseded by 0019", DIR), null);
    assert.equal(parseStatus("Proposed Accepted", DIR), null);
    // 空白を挟んだ括弧書きは読める
    assert.deepEqual(parseStatus("Accepted (2026-08-09)", DIR), { kind: "Accepted" });
  });
});

describe("parseAdrHeader（H1 と冒頭のステータスの行）", () => {
  test("番号・題・ステータスを読む", () => {
    assert.deepEqual(parseAdrHeader(A.text, DIR), { number: "0001", title: "一つ目の決定", status: { kind: "Accepted" }, problems: [] });
  });

  test("全角のコロンの H1 も読む", () => {
    assert.equal(parseAdrHeader("# ADR-0003：題\n\n- **ステータス**: Accepted\n", DIR).title, "題");
  });

  test("H1 が形に合わなければ「読めない」と報告する", () => {
    // Given: ADR- の接頭辞が無い
    const r = parseAdrHeader("# 題だけ\n\n- **ステータス**: Accepted\n", DIR);
    // Then
    assert.equal(r.title, null);
    assert.deepEqual(r.problems, ["H1 が読めません（「# ADR-NNNN: 題」の形でない）"]);
  });

  test("ステータスの行が無い・語が読めないと報告する", () => {
    assert.deepEqual(parseAdrHeader("# ADR-0001: 題\n\n## 背景\n", DIR).problems, ["冒頭のステータスの行（- **ステータス**: …）がありません"]);
    assert.deepEqual(parseAdrHeader("# ADR-0001: 題\n\n- **ステータス**: 採択\n", DIR).problems, ["冒頭のステータスの行が読めません → 「採択」"]);
  });

  test("ステータスは最初の ## より前の行だけを読む（追記のステータスを冒頭のものと取り違えない）", () => {
    // Given: 冒頭に行が無く、追記の中にだけある
    const text = "# ADR-0001: 題\n\n## 追記（2026-01-02・#1）\n\n- **ステータス**: **Accepted**\n";
    // Then
    assert.equal(parseAdrHeader(text, DIR).status, null);
  });
});

describe("parseIndexTable（一覧の表）", () => {
  test("見出しの行が「# | タイトル | ステータス」の表だけを読み、ほかの表は読まない", () => {
    // When
    const { rows, problems } = parseIndexTable(readme([ROW_A, ROW_B]));
    // Then
    assert.deepEqual(problems, []);
    assert.deepEqual(
      rows.map((r) => [r.number, r.file, r.title, r.status]),
      [ROW_A.slice(0, 4), ROW_B.slice(0, 4)],
    );
    assert.equal(rows[0].line, 20);
  });

  test("表が無ければ報告する", () => {
    assert.deepEqual(parseIndexTable("# ADR\n\n本文だけ\n").problems, ["一覧の表（見出しの行が「| # | タイトル | ステータス | …」）が見つかりません"]);
  });

  test("先頭のセルが [NNNN](./NNNN-….md) の形でない行を、行番号つきで報告する", () => {
    // Given: 2 行目のリンクが外れている
    const text = readme([ROW_A]).replace("| [0001](./0001-a.md) |", "| 0001 |");
    // When
    const { rows, problems } = parseIndexTable(text);
    // Then
    assert.deepEqual(rows, []);
    assert.deepEqual(problems, ["19 行: 一覧の行が読めません（先頭のセルが [NNNN](./NNNN-….md) の形でない）"]);
  });
});

describe("checkIndex（一覧と ADR の 1 対 1・題・ステータス）", () => {
  const check = (rows, adrs = [A, B]) => checkIndex({ dir: DIR, readme: readme(rows), adrs });

  test("揃っていれば違反なし", () => {
    assert.deepEqual(check([ROW_A, ROW_B]), []);
  });

  test("一覧に行の無い ADR を名指しする", () => {
    assert.deepEqual(check([ROW_A]), ["docs/adr/README.md: 一覧に行がありません → 0002-b.md"]);
  });

  test("ADR の無い行を名指しする", () => {
    assert.deepEqual(check([ROW_A, ROW_B], [A]), ["docs/adr/README.md:21 一覧の行に当たる ADR のファイルがありません → 0002-b.md"]);
  });

  test("リンク先のファイル名の食い違いは、行と ADR の両方で名指しする", () => {
    // Given: 行のリンク先が 0002-x.md
    const problems = check([ROW_A, ["0002", "0002-x.md", ROW_B[2], "Rejected"]]);
    // Then
    assert.deepEqual(problems, [
      "docs/adr/README.md:21 一覧の行に当たる ADR のファイルがありません → 0002-x.md",
      "docs/adr/README.md: 一覧に行がありません → 0002-b.md",
    ]);
  });

  test("行の番号とリンク先の番号が違えば名指しする", () => {
    assert.deepEqual(check([ROW_A, ["0003", ...ROW_B.slice(1)]]), [
      "docs/adr/README.md:21 行の番号 0003 が、リンク先 0002-b.md の番号と違います",
    ]);
  });

  test("同じ ADR の行が 2 つあれば名指しする", () => {
    assert.deepEqual(check([ROW_A, ROW_B, ROW_B]), ["docs/adr/README.md:23 同じ ADR の行が重複しています → 0002-b.md"]);
  });

  test("題が 1 字違えば名指しする", () => {
    // Given
    const problems = check([["0001", "0001-a.md", "一つ目の決定。", "Accepted"], ROW_B]);
    // Then
    assert.deepEqual(problems, ["docs/adr/README.md:20 題が ADR の H1 と違います → 0001-a.md（一覧: 一つ目の決定。 / H1: 一つ目の決定）"]);
  });

  test("ステータスの語の取り違え（Accepted と Rejected）を名指しする", () => {
    assert.deepEqual(check([["0001", "0001-a.md", "一つ目の決定", "Rejected"], ROW_B]), [
      "docs/adr/README.md:20 ステータスが ADR の冒頭の行と違います → 0001-a.md（一覧: Rejected / ADR: Accepted）",
    ]);
  });

  test("Superseded の宛先違いを名指しし、宛先が同じなら書き方が違っても通す", () => {
    // Given: ADR はリンクで 0001 を指す
    const c = { file: "0003-c.md", text: adr("0003", "三つ目", { status: "Superseded by [ADR-0001](./0001-a.md)（決定 4）" }) };
    const row = (status) => ["0003", "0003-c.md", "三つ目", status];
    // When / Then
    assert.deepEqual(check([ROW_A, ROW_B, row("Superseded by 0001")], [A, B, c]), []);
    assert.deepEqual(check([ROW_A, ROW_B, row("Superseded by docs/adr/0001")], [A, B, c]), []);
    assert.deepEqual(check([ROW_A, ROW_B, row("Superseded by 0002")], [A, B, c]), [
      "docs/adr/README.md:23 ステータスが ADR の冒頭の行と違います → 0003-c.md（一覧: Superseded by docs/adr/0002 / ADR: Superseded by docs/adr/0001）",
    ]);
  });

  test("一覧のステータスが読めなければ名指しする（黙って通さない）", () => {
    assert.deepEqual(check([["0001", "0001-a.md", "一つ目の決定", "採択"], ROW_B]), [
      "docs/adr/README.md:20 一覧のステータスが読めません → 0001-a.md「採択」",
    ]);
  });

  test("ADR の H1 が読めない・番号がファイル名と違うと名指しする", () => {
    // Given
    const noH1 = { file: "0001-a.md", text: A.text.replace("# ADR-0001: ", "# ") };
    const wrongNumber = { file: "0001-a.md", text: A.text.replace("# ADR-0001: ", "# ADR-0009: ") };
    // Then
    assert.deepEqual(check([ROW_A, ROW_B], [noH1, B]), ["docs/adr/0001-a.md: H1 が読めません（「# ADR-NNNN: 題」の形でない）"]);
    assert.deepEqual(check([ROW_A, ROW_B], [wrongNumber, B]), ["docs/adr/0001-a.md: H1 の番号 ADR-0009 が、ファイル名の番号 0001 と違います"]);
  });

  test("表が読めなければ、置き場の名前つきで報告する", () => {
    assert.deepEqual(checkIndex({ dir: DIR, readme: "# ADR\n", adrs: [A] }), [
      "docs/adr/README.md: 一覧の表（見出しの行が「| # | タイトル | ステータス | …」）が見つかりません",
      "docs/adr/README.md: 一覧に行がありません → 0001-a.md",
    ]);
  });
});

describe("checkTopicMap（主題別の地図）", () => {
  const files = [A.file, B.file];

  test("全 ADR が 1 回以上出ていれば違反なし（リンクの数を返す）", () => {
    assert.deepEqual(checkTopicMap({ dir: DIR, readme: readme([ROW_A, ROW_B]), adrFiles: files }), { problems: [], links: 2 });
  });

  test("地図に出ない ADR を名指しする（一覧や、地図の後ろの節に出ていても数えない）", () => {
    // Given: 地図には 0002 だけ。0001 は一覧と「追記の索引」の節にある
    const text = readme([ROW_A, ROW_B], { map: ["- [0002](./0002-b.md) — 説明"] });
    // Then
    assert.deepEqual(checkTopicMap({ dir: DIR, readme: text, adrFiles: files }).problems, [
      "docs/adr/README.md: 「主題別の地図」に出てこない ADR があります → 0001-a.md",
    ]);
  });

  test("地図の見出しが無ければ報告する", () => {
    const text = readme([ROW_A, ROW_B]).replace("## 主題別の地図", "## 主題から探す");
    assert.deepEqual(checkTopicMap({ dir: DIR, readme: text, adrFiles: files }).problems, [
      "docs/adr/README.md: 「## 主題別の地図」の見出しがありません（地図の範囲を決められない）",
    ]);
  });

  test("地図のリンクの番号とリンク先の番号が違えば名指しする", () => {
    const text = readme([ROW_A, ROW_B], { map: ["- [0001](./0001-a.md)・[0001](./0002-b.md)"] });
    assert.deepEqual(checkTopicMap({ dir: DIR, readme: text, adrFiles: files }).problems, [
      "docs/adr/README.md:13 地図のリンクの番号 0001 が、リンク先 0002-b.md の番号と違います",
    ]);
  });
});

describe("isAddendumHeading（追記の見出しの型）", () => {
  test("##〜#### で、追記・改定・実施状況・更新・却下の理由で始まるか、「訂正（」を含むもの", () => {
    for (const text of ["追記（2026-01-02・#1）", "改定（2026-01-02）", "実施状況", "更新 (2026-07-31)", "却下の理由（2026-11-06）", "削除判定の訂正（2026-08-29・#152）", "追記の決定 1: 題"]) {
      assert.equal(isAddendumHeading(3, text), true, text);
    }
    for (const text of ["背景", "決定", "影響", "退けた案", "訂正の方針"]) assert.equal(isAddendumHeading(2, text), false, text);
  });

  test("H1 と ##### 以下は型に入れない", () => {
    assert.equal(isAddendumHeading(1, "追記"), false);
    assert.equal(isAddendumHeading(2, "追記"), true);
    assert.equal(isAddendumHeading(4, "追記"), true);
    assert.equal(isAddendumHeading(5, "追記"), false);
  });
});

describe("checkAddenda（追記の索引と ADR の見出し）", () => {
  const withAddenda = {
    file: "0001-a.md",
    text: adr("0001", "一つ目の決定", {
      body: [
        "",
        "## 影響",
        "",
        "## 追記（2026-01-02・#1）",
        "",
        "### 影響",
        "",
        "### 改定（2026-01-03・#2）",
        "",
        "## 追記（2026-01-04・#3）: `deny` で拒む",
        "",
        "## 最初の実測（2026-01-05）",
      ].join("\n"),
    }),
  };
  const second = {
    file: "0002-b.md",
    text: adr("0002", "二つ目の `code` の決定", { body: ["", "## 追記（2026-01-02・#1）", "", "## 追記（2026-01-02・#1）"].join("\n") }),
  };
  const plain = { file: "0003-c.md", text: adr("0003", "追記の無い決定") };

  const SECTION_1 = [
    "## 0001 一つ目の決定",
    "",
    "- [追記（2026-01-02・#1）](./0001-a.md#追記2026-01-021) — 要旨",
    "  - [改定（2026-01-03・#2）](./0001-a.md#改定2026-01-032) — 要旨",
    "- [追記（2026-01-04・#3）: deny で拒む](./0001-a.md)（見出しにコードを含む）",
    "- 本文の中:",
    "  - 決定 1: 改定の印（[template](./template.md) を指す）",
  ];
  const SECTION_2 = [
    "## 0002 二つ目の code の決定",
    "",
    "- [追記（2026-01-02・#1）](./0002-b.md#追記2026-01-021)",
    "- [追記（2026-01-02・#1）](./0002-b.md#追記2026-01-021-1)",
  ];
  const addenda = (...sections) => ["# 追記の索引", "", "正本は [`docs/adr/0002`](./0002-b.md) です。", "", ...sections.flatMap((s) => [...s, ""])].join("\n");
  const check = (text, adrs = [withAddenda, second, plain]) => checkAddenda({ dir: DIR, addendaPath: "docs/adr/addenda.md", addenda: text, adrs });

  test("揃っていれば違反なし（型の見出しの数・索引の行の数を返す）", () => {
    // When
    const r = check(addenda(SECTION_1, SECTION_2));
    // Then: 型の見出しは 0001 に 3 つ・0002 に 2 つ。索引の行は 5 つ
    assert.deepEqual(r, { problems: [], headings: 5, entries: 5, sections: 2 });
  });

  test("型に入らない見出しを索引に載せるのは認める（指す先の見出しが在ること・字が同じことは見る）", () => {
    // Given: 「最初の実測」は型の外
    const section = [...SECTION_1.slice(0, 5), "- [最初の実測（2026-01-05）](./0001-a.md#最初の実測2026-01-05)"];
    // Then
    assert.deepEqual(check(addenda(section, SECTION_2)).problems, []);
  });

  test("ADR にある追記の見出しが索引に無ければ名指しする", () => {
    // Given: 改定の行を消す
    const section = SECTION_1.filter((l) => !l.includes("改定（2026-01-03"));
    // Then
    assert.deepEqual(check(addenda(section, SECTION_2)).problems, [
      "docs/adr/addenda.md: 追記の見出しが索引にありません → 0001-a.md:16「改定（2026-01-03・#2）」（「## 0001 …」の節に - [見出し](./0001-a.md#改定2026-01-032) を足す）",
    ]);
  });

  test("コードを含む追記の見出しが索引に無ければ、ファイルへのリンクの形を示して名指しする", () => {
    const section = SECTION_1.filter((l) => !l.includes("見出しにコードを含む"));
    assert.deepEqual(check(addenda(section, SECTION_2)).problems, [
      "docs/adr/addenda.md: 追記の見出しが索引にありません → 0001-a.md:18「追記（2026-01-04・#3）: `deny` で拒む」（「## 0001 …」の節に - [バッククォートを除いた見出し](./0001-a.md)（見出しにコードを含む） を足す）",
    ]);
  });

  test("追記のある ADR の節が丸ごと無ければ、見出しごとに名指しする", () => {
    const problems = check(addenda(SECTION_1)).problems;
    assert.equal(problems.length, 2);
    assert.match(problems[0], /追記の見出しが索引にありません → 0002-b\.md:10「追記（2026-01-02・#1）」/);
    assert.match(problems[1], /追記の見出しが索引にありません → 0002-b\.md:12「追記（2026-01-02・#1）」.*#追記2026-01-021-1\)/);
  });

  test("索引の行が指す見出しが ADR に無ければ名指しする", () => {
    // Given: 無い見出しを指す行を足す
    const section = [...SECTION_1, "- [追記（2026-02-01・#9）](./0001-a.md#追記2026-02-019)"];
    // Then
    assert.deepEqual(check(addenda(section, SECTION_2)).problems, [
      "docs/adr/addenda.md:12 索引の行が指す見出しが ADR にありません → 0001-a.md#追記2026-02-019",
    ]);
  });

  test("アンカーを別の見出しへ向けると、字との食い違いと、載らなくなった見出しの両方を名指しする", () => {
    // Given: 改定の行のアンカーを「影響」へ向ける
    const section = SECTION_1.map((l) => l.replace("#改定2026-01-032", "#影響-1"));
    // Then
    assert.deepEqual(check(addenda(section, SECTION_2)).problems, [
      "docs/adr/addenda.md:8 索引の行の字が、指す先の見出しと違います → 0001-a.md#影響-1（索引: 改定（2026-01-03・#2） / 見出し: 影響）",
      "docs/adr/addenda.md: 追記の見出しが索引にありません → 0001-a.md:16「改定（2026-01-03・#2）」（「## 0001 …」の節に - [見出し](./0001-a.md#改定2026-01-032) を足す）",
    ]);
  });

  test("同名の見出しの 2 つ目（-1）を 1 つ目と同じアンカーで載せると、重複と欠けを名指しする", () => {
    // Given: 0002 の 2 行とも -1 なしのアンカー
    const section = SECTION_2.map((l) => l.replace("#追記2026-01-021-1", "#追記2026-01-021"));
    // Then
    assert.deepEqual(check(addenda(SECTION_1, section)).problems, [
      "docs/adr/addenda.md:16 同じ見出しを指す索引の行が重複しています → 0002-b.md#追記2026-01-021",
      "docs/adr/addenda.md: 追記の見出しが索引にありません → 0002-b.md:12「追記（2026-01-02・#1）」（「## 0002 …」の節に - [見出し](./0002-b.md#追記2026-01-021-1) を足す）",
    ]);
  });

  test("別の ADR の節に置いた行を名指しする（その見出しは載っていない扱いにする）", () => {
    // Given: 0001 の改定の行を 0002 の節へ移す
    const moved = "- [改定（2026-01-03・#2）](./0001-a.md#改定2026-01-032) — 要旨";
    const s1 = SECTION_1.filter((l) => !l.includes("改定（2026-01-03"));
    const s2 = [...SECTION_2, moved];
    // Then
    assert.deepEqual(check(addenda(s1, s2)).problems, [
      "docs/adr/addenda.md:16 別の ADR の節に置かれた行です → 0001-a.md へのリンクが「## 0002 …」の節にある",
      "docs/adr/addenda.md: 追記の見出しが索引にありません → 0001-a.md:16「改定（2026-01-03・#2）」（「## 0001 …」の節に - [見出し](./0001-a.md#改定2026-01-032) を足す）",
    ]);
  });

  test("コードを含む見出しの行は、字が見出しと 1 語でも違えば名指しする（言い換えを通さない）", () => {
    // Given: 「`deny` で拒む」を「deny する」と言い換えた行
    const section = SECTION_1.map((l) => l.replace("deny で拒む]", "deny する]"));
    // Then
    assert.deepEqual(check(addenda(section, SECTION_2)).problems, [
      "docs/adr/addenda.md:9 「（見出しにコードを含む）」の行の字に当たる、コードを含む見出しが ADR にありません → 0001-a.md「追記（2026-01-04・#3）: deny する」",
      "docs/adr/addenda.md: 追記の見出しが索引にありません → 0001-a.md:18「追記（2026-01-04・#3）: `deny` で拒む」（「## 0001 …」の節に - [バッククォートを除いた見出し](./0001-a.md)（見出しにコードを含む） を足す）",
    ]);
  });

  test("コードを含む見出しの行は、字にバッククォートを残していても通す", () => {
    const section = SECTION_1.map((l) => l.replace("deny で拒む]", "`deny` で拒む]"));
    assert.deepEqual(check(addenda(section, SECTION_2)).problems, []);
  });

  test("コードを含まない見出しを「見出しにコードを含む」の形で載せると名指しする", () => {
    // Given: 追記（#1）をファイルへのリンクだけにする
    const section = SECTION_1.map((l) => (l.startsWith("- [追記（2026-01-02・#1）]") ? "- [追記（2026-01-02・#1）](./0001-a.md)（見出しにコードを含む）" : l));
    // Then
    assert.deepEqual(check(addenda(section, SECTION_2)).problems, [
      "docs/adr/addenda.md:7 「（見出しにコードを含む）」の行の字に当たる、コードを含む見出しが ADR にありません → 0001-a.md「追記（2026-01-02・#1）」",
      "docs/adr/addenda.md: 追記の見出しが索引にありません → 0001-a.md:12「追記（2026-01-02・#1）」（「## 0001 …」の節に - [見出し](./0001-a.md#追記2026-01-021) を足す）",
    ]);
  });

  test("節の番号が実在の ADR でない・題が H1 と違う・同じ番号の節が 2 つあると名指しする", () => {
    // Given
    const ghost = ["## 0009 無い決定", "", "- 本文の中:"];
    const wrongTitle = ["## 0001 一つ目の決定（旧題）", ...SECTION_1.slice(1)];
    // Then
    assert.deepEqual(check(addenda(SECTION_1, SECTION_2, ghost)).problems, ["docs/adr/addenda.md:18 節の番号 0009 に当たる ADR がありません"]);
    assert.deepEqual(check(addenda(wrongTitle, SECTION_2)).problems, [
      "docs/adr/addenda.md:5 節の題が ADR の H1 と違います → 0001-a.md（索引: 一つ目の決定（旧題） / H1: 一つ目の決定）",
    ]);
    assert.deepEqual(check(addenda(SECTION_1, SECTION_2, ["## 0003 追記の無い決定"], ["## 0003 追記の無い決定"])).problems, [
      "docs/adr/addenda.md:20 同じ番号の節が重複しています → 0003",
    ]);
  });

  test("節の題は、H1 のバッククォートを除いた字とも一致とみなす", () => {
    // Given: 0002 の H1 は `code` を含み、節の題は含まない（SECTION_2）。含む書き方も通す
    const withCode = ["## 0002 二つ目の `code` の決定", ...SECTION_2.slice(1)];
    // Then
    assert.deepEqual(check(addenda(SECTION_1, withCode)).problems, []);
  });

  test("「## NNNN 題」の形でない ## の見出しを名指しする（節の範囲を取り違えない）", () => {
    const text = addenda(SECTION_1, ["## その他", "", "- [追記（2026-01-02・#1）](./0002-b.md#追記2026-01-021)"], SECTION_2);
    assert.deepEqual(check(text).problems, ["docs/adr/addenda.md:13 節の見出しが読めません（「## NNNN 題」の形でない）→ 「その他」"]);
  });

  test("ADR 側で追記の見出しが増えたら（索引はそのまま）名指しする", () => {
    // Given: 0003 に追記を足す
    const grown = { file: "0003-c.md", text: `${plain.text}\n## 追記（2026-03-01・#7）\n` };
    // Then
    assert.deepEqual(check(addenda(SECTION_1, SECTION_2), [withAddenda, second, grown]).problems, [
      "docs/adr/addenda.md: 追記の見出しが索引にありません → 0003-c.md:10「追記（2026-03-01・#7）」（「## 0003 …」の節に - [見出し](./0003-c.md#追記2026-03-017) を足す）",
    ]);
  });

  test("フェンスの中の見出しは追記として数えない", () => {
    const fenced = { file: "0003-c.md", text: `${plain.text}\n\`\`\`md\n## 追記（2026-03-01・#7）\n\`\`\`\n` };
    assert.deepEqual(check(addenda(SECTION_1, SECTION_2), [withAddenda, second, fenced]).problems, []);
  });
});

describe("classifyAdrDirFiles・findAdrDirs（走査対象）", () => {
  test("番号で始まるファイルを ADR とし、宣言した索引のファイルのほかは名指しする", () => {
    // Given
    const tracked = ["docs/adr/0001-a.md", "docs/adr/0002-b.md", "docs/adr/README.md", "docs/adr/template.md", "docs/adr/1-short.md", "docs/adr/sub/0003-c.md", "docs/timer/adr/0001-x.md"];
    // When
    const r = classifyAdrDirFiles({ dir: DIR, others: ["README.md", "template.md"] }, tracked);
    // Then: 別の置き場のファイルは見ない
    assert.deepEqual(r.adrFiles, ["0001-a.md", "0002-b.md"]);
    assert.deepEqual(r.problems, [
      "docs/adr/1-short.md: ADR の名前の形（NNNN-….md）でも、宣言した索引のファイルでもありません",
      "docs/adr/sub/0003-c.md: ADR の名前の形（NNNN-….md）でも、宣言した索引のファイルでもありません",
    ]);
  });

  test("宣言した索引のファイルが追跡下に無ければ名指しする", () => {
    const r = classifyAdrDirFiles({ dir: DIR, others: ["README.md", "addenda.md"] }, ["docs/adr/0001-a.md", "docs/adr/README.md"]);
    assert.deepEqual(r.problems, ["docs/adr/addenda.md: 宣言した索引のファイルが追跡下にありません"]);
  });

  test("同じ番号の ADR が 2 つあれば名指しする", () => {
    const r = classifyAdrDirFiles({ dir: DIR, others: [] }, ["docs/adr/0001-a.md", "docs/adr/0001-b.md"]);
    assert.deepEqual(r.problems, ["docs/adr/0001-b.md: 同じ番号の ADR が重複しています（0001-a.md）"]);
  });

  test("追跡下の *.md から、adr/ の置き場を導く", () => {
    const tracked = ["docs/adr/0001-a.md", "docs/adr/README.md", "docs/timer/adr/0001-x.md", "docs/new-app/adr/0001-y.md", "docs/guides/adr-howto.md"];
    assert.deepEqual(findAdrDirs(tracked), ["docs/adr", "docs/new-app/adr", "docs/timer/adr"]);
  });

  test("宣言は 3 つの置き場で、追記の索引を持つのは docs/adr だけ", () => {
    assert.deepEqual(
      ADR_DIRS.map((d) => [d.dir, d.addenda, d.topicMap]),
      [
        ["docs/adr", "addenda.md", true],
        ["docs/timer/adr", null, false],
        ["docs/poker/adr", null, false],
      ],
    );
  });
});
