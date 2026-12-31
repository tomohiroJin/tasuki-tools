/**
 * 道具の一覧の読み取り（`scripts/lib/tools.mjs`・#856 の D8）の自己テスト。
 *
 * 監査の宣言は一覧から導くので、読み取りが黙って一部だけを返すと、走査対象が静かに減る。
 * 読めない形で**投げる**ことを、壊れ方ごとに見る。
 */
import assert from "node:assert/strict";
import path from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { corePackageOf, parseToolIds, readToolIds, webPackageOf, withToolExceptions } from "./tools.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const HUB = "export const TOOL_HUB: ToolId | null = null;";
const TIMER = 'export const TOOL_TIMER = "timer";';
const POKER = 'export const TOOL_POKER = "poker";';
const list = (body) => `export const TOOL_IDS = [${body}] as const;`;
const source = (...lines) => lines.join("\n");

describe("readToolIds: 本物の tool-id.ts", () => {
  test("いまの 11 個の綴りと並びを読む", () => {
    // Given / When: 監査の宣言はすべてここから導くので、一覧が壊れても監査どうしは食い違わない。綴りを字で固定する
    const ids = readToolIds(REPO_ROOT);
    // Then: 道具を足したらここへ 1 つ足す
    assert.deepEqual(ids, ["timer", "poker", "topic", "roulette", "agenda", "checkin", "track", "dice", "vote", "amida", "memo"]);
  });
});

describe("parseToolIds: 読める形", () => {
  test("定数の順でなく配列の並び順で返し、ハブは道具に数えない", () => {
    // Given: 配列の並びが定数の並びと違う
    const src = source(TIMER, POKER, HUB, list("TOOL_POKER, TOOL_TIMER"));
    // When / Then
    assert.deepEqual(parseToolIds(src), ["poker", "timer"]);
  });

  test("複数行の配列と末尾のカンマを読む", () => {
    // Given
    const src = source(TIMER, POKER, list("\n  TOOL_TIMER,\n  TOOL_POKER,\n"));
    // When / Then
    assert.deepEqual(parseToolIds(src), ["timer", "poker"]);
  });

  test("コメントの中の宣言と配列の要素は数えない", () => {
    // Given: 行コメント・塊のコメント・配列の中のコメントに、宣言と同じ字がある
    const src = source(
      '// export const TOOL_OLD = "old";',
      '/**\n * export const TOOL_GONE = "gone";\n */',
      TIMER,
      POKER,
      list("TOOL_TIMER, /* TOOL_GONE, */ TOOL_POKER // TOOL_OLD\n"),
    );
    // When / Then
    assert.deepEqual(parseToolIds(src), ["timer", "poker"]);
  });
});

describe("parseToolIds: 読めない形は投げる（空や一部を返さない）", () => {
  const cases = [
    ["一覧の配列が無い", source(TIMER), /TOOL_IDS の宣言がありません/],
    ["道具が 0 件", source(HUB, list("")), /0 件/],
    ["配列に足し忘れた定数がある", source(TIMER, POKER, list("TOOL_TIMER")), /入っていない定数があります: TOOL_POKER/],
    ["配列に未知の名前がある", source(TIMER, list("TOOL_TIMER, TOOL_POKER")), /道具の定数でないものがあります: TOOL_POKER/],
    ["配列にハブがある", source(TIMER, HUB, list("TOOL_TIMER, TOOL_HUB")), /道具の定数でないものがあります: TOOL_HUB/],
    ["配列に生の文字列がある", source(TIMER, list('TOOL_TIMER, "poker"')), /道具の定数でないものがあります: "poker"/],
    ["配列に展開がある", source(TIMER, list("TOOL_TIMER, ...MORE")), /道具の定数でないものがあります: \.\.\.MORE/],
    ["配列に同じ定数が 2 回ある", source(TIMER, list("TOOL_TIMER, TOOL_TIMER")), /同じ定数が 2 回/],
    ["同じ綴りの定数が 2 つある", source(TIMER, 'export const TOOL_CLOCK = "timer";', list("TOOL_TIMER, TOOL_CLOCK")), /綴り "timer" の定数が 2 つ/],
    ["同じ名前の定数が 2 つある", source(TIMER, 'export const TOOL_TIMER = "clock";', list("TOOL_TIMER")), /TOOL_TIMER の宣言が 2 つ/],
    ["配列の宣言が 2 つある", source(TIMER, list("TOOL_TIMER"), list("TOOL_TIMER")), /TOOL_IDS の宣言が 2 つ/],
    ["export の無い定数", source(TIMER, 'const TOOL_POKER = "poker";', list("TOOL_TIMER")), /TOOL_POKER の宣言の形/],
    ["文字列でない定数", source(TIMER, "export const TOOL_POKER = pokerId;", list("TOOL_TIMER")), /TOOL_POKER の宣言の形/],
    ["型注釈つきの定数", source(TIMER, 'export const TOOL_POKER: ToolId = "poker";', list("TOOL_TIMER")), /TOOL_POKER の宣言の形/],
    ["大文字の綴り", source('export const TOOL_TIMER = "Timer";', list("TOOL_TIMER")), /TOOL_TIMER の宣言の形/],
    ["1 行に 2 つの宣言", source(`${TIMER} ${POKER}`, list("TOOL_TIMER")), /TOOL_POKER の宣言の形/],
    ["null でないハブ", source(TIMER, 'export const TOOL_HUB = "hub";', list("TOOL_TIMER")), /TOOL_HUB の宣言の形/],
    ["式で作った配列", source(TIMER, "export const TOOL_IDS = ALL.filter(Boolean);"), /TOOL_IDS の宣言の形/],
  ];
  for (const [name, src, message] of cases) {
    test(name, () => {
      // Given: 形の崩れたソース / When / Then: どこが読めないかを名指しして投げる
      assert.throws(() => parseToolIds(src), message);
    });
  }
});

describe("道具のパッケージの名前", () => {
  test("画面は apps/<id>-web、ドメインは packages/<id>-core", () => {
    // Given / When / Then
    assert.equal(webPackageOf("timer"), "apps/timer-web");
    assert.equal(corePackageOf("timer"), "packages/timer-core");
  });
});

describe("withToolExceptions: 道具だけの例外", () => {
  test("例外のある道具だけ違うところが変わり、並びは一覧のまま", () => {
    // Given
    const base = { test: "tests", entry: "index.ts" };
    // When
    const got = withToolExceptions(["poker", "timer"], base, { timer: { test: "test" } });
    // Then
    assert.deepEqual(got, [
      { id: "poker", value: { test: "tests", entry: "index.ts" } },
      { id: "timer", value: { test: "test", entry: "index.ts" } },
    ]);
  });

  test("一覧に無い道具の例外は、名指しして投げる", () => {
    // Given: 道具を消したのに例外だけが残った / When / Then
    assert.throws(() => withToolExceptions(["poker"], {}, { timer: {} }), /一覧（.*）に無い道具があります: timer/);
  });
});
