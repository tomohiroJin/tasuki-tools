import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  DOMAIN_ERROR_TARGETS,
  FORBIDDEN_FIELDS,
  NOT_DOMAIN_ERRORS,
  findDeclarationSpan,
  findDomainErrorProblems,
  findErrorTypeNames,
  findUndeclaredErrorProblems,
  findUnionMemberNames,
  isCoreSource,
} from "./audit-domain-error-shape.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const TARGET = { file: "packages/x-core/src/round.ts", type: "RoundError" };

/** 与えた本文で `sources` を組む（`null` を渡すとファイルが実在しない状態になる）。 */
function sourcesOf(source) {
  const m = new Map();
  if (source !== null) m.set(TARGET.file, source);
  return m;
}

describe("findDeclarationSpan: 実物にある 4 つの書き方を切り出せる", () => {
  test("1 行の type", () => {
    // Given / When
    const span = findDeclarationSpan("const a = 1;\nexport type RoomError = { code: 'x' };\n", "RoomError");
    // Then
    assert.deepEqual(span, {
      startLine: 2,
      endLine: 2,
      lines: ["export type RoomError = { code: 'x' };"],
    });
  });

  test("複数行の合併 type は最後のメンバーまで含む（1 メンバー目で切れない）", () => {
    // Given: メンバー行は `}` で終わる。ここで終端にしてしまうと 2 件目以降を読まなくなる
    const src = [
      "export type RoundError =",
      "  | { code: 'a'; op: 'x' }",
      "  | { code: 'b'; message: string };",
      "export const after = 1;",
    ].join("\n");
    // When
    const span = findDeclarationSpan(src, "RoundError");
    // Then
    assert.equal(span.startLine, 1);
    assert.equal(span.endLine, 3);
    assert.equal(span.lines.length, 3);
  });

  test("複数行の interface は閉じ中括弧の行で終える（`;` が無くても終端になる）", () => {
    // Given
    const src = ["export interface EmptyName {", '  type: "EmptyName";', "}", "export const after = 1;"].join("\n");
    // When
    const span = findDeclarationSpan(src, "EmptyName");
    // Then
    assert.equal(span.endLine, 3);
    assert.ok(!span.lines.join("\n").includes("after"));
  });

  test("名前を並べただけの合併 type も終端の `;` で終える", () => {
    // Given
    const src = ["export type DomainError =", "  | EmptyName", "  | DuplicateName;", "const after = 1;"].join("\n");
    // When
    const span = findDeclarationSpan(src, "DomainError");
    // Then
    assert.equal(span.endLine, 3);
  });

  test("宣言が無ければ null", () => {
    assert.equal(findDeclarationSpan("export type Other = { a: 1 };", "RoundError"), null);
  });

  test("終端に達しなければ endLine を null で返す（黙って全文を読んだことにしない）", () => {
    // Given: 閉じない interface
    const span = findDeclarationSpan("export interface Broken {\n  type: 'x';\n", "Broken");
    // Then
    assert.equal(span.startLine, 1);
    assert.equal(span.endLine, null);
  });

  test("export の付かない interface も切り出せる（非公開でもドメインエラー型は検査対象）", () => {
    // Given（#168 Task 1 で timer-core の合併メンバーが非公開になった形。
    // 型名は実在する非公開メンバーに合わせる —— #95 S3 で `Unauthorized` は消えた）
    const src = [
      "interface PhaseConflict {",
      "  type: 'PhaseConflict';",
      "  currentPhase: string;",
      "}",
      "",
    ].join("\n");
    // When
    const span = findDeclarationSpan(src, "PhaseConflict");
    // Then
    assert.equal(span.startLine, 1);
    assert.equal(span.endLine, 4);
  });

  test("export の付かない type も切り出せる", () => {
    // Given
    const src = "type RoomError = { code: 'x' };\n";
    // When
    const span = findDeclarationSpan(src, "RoomError");
    // Then
    assert.deepEqual(span, {
      startLine: 1,
      endLine: 1,
      lines: ["type RoomError = { code: 'x' };"],
    });
  });

  test("非公開の宣言でも禁止フィールドを見つける", () => {
    // Given
    const sources = new Map([
      ["packages/x-core/src/round.ts", "interface RoundError {\n  code: 'x';\n  message: string;\n}\n"],
    ]);
    // When
    const problems = findDomainErrorProblems(
      { file: "packages/x-core/src/round.ts", type: "RoundError" },
      sources,
    );
    // Then
    assert.equal(problems.length, 1);
    assert.match(problems[0], /message/);
  });
});

describe("findDomainErrorProblems", () => {
  test("判別子と機械可読な詳細だけなら問題を返さない", () => {
    // Given / When
    const problems = findDomainErrorProblems(
      TARGET,
      sourcesOf("export type RoundError =\n  | { code: 'a'; op: 'x' }\n  | { code: 'b' };\n"),
    );
    // Then
    assert.deepEqual(problems, []);
  });

  test("message フィールドを足すと検出し、行番号と型名を名指しする", () => {
    // Given: 実際に型へ書き戻したときの形（型システムはこれを止めない）
    const src = ["export type RoundError =", "  | { code: 'a'; op: 'x' }", "  | { code: 'b'; message: string };"].join("\n");
    // When
    const problems = findDomainErrorProblems(TARGET, sourcesOf(src));
    // Then
    assert.equal(problems.length, 1);
    assert.match(problems[0], /round\.ts:3 ドメインエラー型 RoundError に message フィールドがあります/);
  });

  test("`message?:` と引用符つきのキーも検出する", () => {
    for (const field of ["message?: string", "'message': string", '"message": string']) {
      // Given / When
      const problems = findDomainErrorProblems(
        TARGET,
        sourcesOf(`export type RoundError = { code: 'a'; ${field} };`),
      );
      // Then
      assert.equal(problems.length, 1, `検出できていません: ${field}`);
    }
  });

  test("宣言の範囲の外にある message は検出しない（同じファイルの別の型を巻き込まない）", () => {
    // Given: 検査対象の型は健全で、同じファイルの別の型だけが message を持つ。
    // これが「ProtocolError / ServerMessage を巻き込まない」性質の最小形である
    const src = [
      "export type RoundError = { code: 'a' };",
      "export type ProtocolError = { code: 'invalid-message'; message: string };",
    ].join("\n");
    // When
    const problems = findDomainErrorProblems(TARGET, sourcesOf(src));
    // Then
    assert.deepEqual(problems, []);
  });

  test("ファイルが実在しなければ検出する", () => {
    const problems = findDomainErrorProblems(TARGET, sourcesOf(null));
    assert.equal(problems.length, 1);
    assert.match(problems[0], /宣言にあるが実在しない/);
  });

  test("型が改名・削除されていれば検出する（検査が静かに空振りする経路）", () => {
    const problems = findDomainErrorProblems(TARGET, sourcesOf("export type RoundFailure = { code: 'a' };"));
    assert.equal(problems.length, 1);
    assert.match(problems[0], /RoundError の型宣言が見つかりません/);
  });

  test("終端に達しない宣言は範囲を決められないものとして検出する", () => {
    const problems = findDomainErrorProblems(TARGET, sourcesOf("export interface RoundError {\n  code: 'a';\n"));
    assert.equal(problems.length, 1);
    assert.match(problems[0], /終端が見つかりません/);
  });
});

describe("findErrorTypeNames: 名前が Error で終わる宣言を集める", () => {
  test("type・interface・class の宣言を、公開・非公開・型引数つきのどれでも拾う", () => {
    // Given
    const src = [
      "export type AError = { code: 'a' };",
      "export interface BError<C extends string = string> {",
      "  code: C;",
      "}",
      "type CError =",
      "  | { code: 'c' };",
      "interface DError extends BError {}",
      "export class EError extends Error {}",
      "export declare abstract class FError {}",
    ].join("\n");
    // When / Then
    assert.deepEqual(findErrorTypeNames(src), ["AError", "BError", "CError", "DError", "EError", "FError"]);
  });

  test("import・re-export の並びと、Error で終わらない名前は拾わない", () => {
    // Given: `type GameError,` は宣言ではなく取り込み
    const src = [
      "import {",
      "  type GameError,",
      "  type LastError",
      "} from './card-game.js';",
      "export type { RoundError } from './round.js';",
      "export type ErrorCode = 'x';",
      "export type RoomErrorCode = 'y';",
      "// type CommentError = 1;",
    ].join("\n");
    // When / Then
    assert.deepEqual(findErrorTypeNames(src), []);
  });
});

describe("findUnionMemberNames: 合併に並ぶ型の名前だけを返す", () => {
  test("オブジェクトの中の合併・文字列・コメントは拾わない", () => {
    const lines = [
      "export type AError =",
      "  | { code: 'a'; op: 'x' | Inner | 'y'; deep: { z: P | Q } }",
      "  // | Commented",
      "  | First /* | Hidden */",
      "  | 'literal'",
      "  | Second;",
    ];
    assert.deepEqual(findUnionMemberNames(lines), ["First", "Second"]);
  });

  test("型引数つきのメンバーは、先頭の名前を返す", () => {
    assert.deepEqual(findUnionMemberNames(["export type AError = First<'a' | 'b'> | Second;"]), ["First", "Second"]);
  });

  test("宣言側の型引数に既定値があっても、先頭のメンバーを落とさない", () => {
    const line = "export type AError<C extends Code = Code, D = Box<C>> = First | Second;";
    assert.deepEqual(findUnionMemberNames([line]), ["First", "Second"]);
  });

  test("合併でない interface は空を返す", () => {
    assert.deepEqual(findUnionMemberNames(["export interface AError {", "  code: X;", "}"]), []);
  });
});

describe("isCoreSource", () => {
  test("core の src の下（入れ子も）だけを見て、テストと core でないパッケージは見ない", () => {
    assert.equal(isCoreSource("packages/x-core/src/errors.ts"), true);
    assert.equal(isCoreSource("packages/x-core/src/deep/errors.ts"), true);
    assert.equal(isCoreSource("packages/x-core/src/errors.test.ts"), false);
    assert.equal(isCoreSource("packages/x-core/test/src/errors.ts"), false);
    assert.equal(isCoreSource("packages/protocol/src/boundary.ts"), false);
  });
});

describe("findUndeclaredErrorProblems: 宣言の漏れと、除外の腐り", () => {
  const FILE = "packages/x-core/src/errors.ts";
  const sources = new Map([[FILE, "export type AError = { code: 'a' };\nexport type BError = { code: 'b' };\n"]]);
  const a = { file: FILE, type: "AError" };
  const b = { file: FILE, type: "BError" };

  test("宣言か理由つきの除外のどちらかに全部あれば、問題を返さない", () => {
    assert.deepEqual(findUndeclaredErrorProblems(sources, [a], [{ ...b, reason: "境界の型" }]), []);
  });

  test("どちらにも無い型を、ファイルと名前で名指しする", () => {
    const problems = findUndeclaredErrorProblems(sources, [a], []);
    assert.equal(problems.length, 1);
    assert.match(problems[0], /packages\/x-core\/src\/errors\.ts の BError/);
  });

  test("同じ名前でも、別のファイルの宣言では埋め合わせにならない", () => {
    const problems = findUndeclaredErrorProblems(sources, [a, { file: "packages/y-core/src/errors.ts", type: "BError" }], []);
    assert.match(problems[0], /x-core\/src\/errors\.ts の BError が DOMAIN_ERROR_TARGETS にありません/);
  });

  test("宣言した型が、集めた範囲に無ければ問題にする（走査の置き場が狭まって漏れを見なくなる経路）", () => {
    const problems = findUndeclaredErrorProblems(sources, [a, b, { file: "packages/y-core/src/errors.ts", type: "YError" }], []);
    assert.equal(problems.length, 1);
    assert.match(problems[0], /集めた範囲に.*y-core\/src\/errors\.ts の YError/);
  });

  test("宣言した合併のメンバーが宣言に無ければ、名前が Error で終わらなくても名指しする", () => {
    // Given: timer-core の形。OnBreak だけが宣言から漏れている
    const union = new Map([[FILE, [
      "export interface EmptyName {",
      '  type: "EmptyName";',
      "}",
      "export interface OnBreak {",
      '  type: "OnBreak";',
      "}",
      "export type AError =",
      "  | EmptyName",
      "  | OnBreak;",
    ].join("\n")]]);
    const targets = [a, { file: FILE, type: "EmptyName" }];
    // When
    const problems = findUndeclaredErrorProblems(union, targets, []);
    // Then
    assert.equal(problems.length, 1);
    assert.match(problems[0], /AError の合併にある OnBreak/);
    // 別のファイルの同じ名前の宣言では埋め合わせにならない（このファイルで宣言されているため）
    const other = { file: "packages/y-core/src/errors.ts", type: "OnBreak" };
    assert.equal(findUndeclaredErrorProblems(union, [...targets, other], []).length, 1);
    // このファイルの宣言を足せば消える
    assert.deepEqual(findUndeclaredErrorProblems(union, [...targets, { file: FILE, type: "OnBreak" }], []), []);
  });

  test("別のファイルから取り込んだメンバーは、名前が宣言にあればよい", () => {
    const G = "packages/x-core/src/game.ts";
    const two = new Map([
      [FILE, "import {\n  type GError,\n} from './game.js';\nexport type AError = { code: 'a' } | GError;\n"],
      [G, "export type GError = { code: 'g' };\n"],
    ]);
    assert.deepEqual(findUndeclaredErrorProblems(two, [a, { file: G, type: "GError" }], []), []);
  });

  test("実在しない型の除外・理由の無い除外・宣言と除外の両方にある型は、どれも問題にする", () => {
    const gone = findUndeclaredErrorProblems(sources, [a, b], [{ file: FILE, type: "GoneError", reason: "昔あった" }]);
    assert.equal(gone.length, 1);
    assert.match(gone[0], /除外にあるが実在しない.*GoneError/);
    const noReason = findUndeclaredErrorProblems(sources, [a], [{ ...b, reason: " " }]);
    assert.equal(noReason.length, 1);
    assert.match(noReason[0], /理由がありません.*BError/);
    const both = findUndeclaredErrorProblems(sources, [a, b], [{ ...b, reason: "境界の型" }]);
    assert.equal(both.length, 1);
    assert.match(both[0], /宣言と除外の両方.*BError/);
  });
});

describe("宣言（DOMAIN_ERROR_TARGETS）と実物の突合", () => {
  test("ProtocolError は理由つきの除外にあり、宣言には無い", () => {
    assert.ok(NOT_DOMAIN_ERRORS.some((e) => e.type === "ProtocolError"));
    assert.ok(!DOMAIN_ERROR_TARGETS.some((t) => t.type === "ProtocolError"));
  });

  test("宣言した全ファイル・全型が実在し、いま問題は 0 件", () => {
    // Given: 実物を読む（検査本体と同じ読み方）
    const sources = new Map();
    for (const t of DOMAIN_ERROR_TARGETS) {
      const abs = path.join(REPO_ROOT, t.file);
      if (fs.existsSync(abs)) sources.set(t.file, fs.readFileSync(abs, "utf8"));
    }
    // When
    const problems = DOMAIN_ERROR_TARGETS.flatMap((t) => findDomainErrorProblems(t, sources));
    // Then
    assert.deepEqual(problems, [], problems.join("\n"));
  });

  test("WS プロトコルと文言生成のファイルは宣言に入っていない（ADR-0016 の逐語が対象外と定めた）", () => {
    // Then: 誤検出の芽を宣言の段で断つ
    const files = DOMAIN_ERROR_TARGETS.map((t) => t.file);
    assert.ok(!files.includes("packages/poker-core/src/protocol.ts"), "protocol.ts は対象外のはず");
    assert.ok(!files.includes("packages/poker-core/src/error-messages.ts"), "error-messages.ts は対象外のはず");
  });

  test("対象外だと言っている ProtocolError は、現に message フィールドを持つ（誤検出の危険が実在する）", () => {
    // Given: 「巻き込むと誤検出になる」が机上の話でないことを実物で確かめる。
    // ここが空振りしたら、上の 2 つの assert は守るものが無くなっている
    const protocolSrc = fs.readFileSync(path.join(REPO_ROOT, "packages/poker-core/src/protocol.ts"), "utf8");
    const span = findDeclarationSpan(protocolSrc, "ProtocolError");
    assert.notEqual(span, null, "ProtocolError の宣言が見つかりません");
    // When: 検査と同じ判定を、あえて対象外のはずの型へ当ててみる
    const problems = findDomainErrorProblems(
      { file: "packages/poker-core/src/protocol.ts", type: "ProtocolError" },
      new Map([["packages/poker-core/src/protocol.ts", protocolSrc]]),
    );
    // Then: 宣言に入れていたら赤くなっていた。入れていないので実際には見に行かない
    assert.equal(problems.length, 1);
    assert.match(problems[0], /ProtocolError に message フィールドがあります/);
  });

  test("禁止フィールドの宣言は空にならない", () => {
    assert.ok(FORBIDDEN_FIELDS.length > 0);
  });
});
