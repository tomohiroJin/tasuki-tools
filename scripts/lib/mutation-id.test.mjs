/**
 * 変異の ID の形（#802・ADR 0043）の自己テスト。
 *
 * - 既存の変異（数字の ID）は凍結し、新しい変異は ID を書かず、パッチのファイル名から導く
 * - 並列の枝がそれぞれ変異を足しても ID がぶつからない（ぶつかるのは同じファイル名＝git の衝突になる場合だけ）
 */
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { LEGACY_ID_CEILING, parseIdList, pkgSlug, withMutationId } from "./mutation-id.mjs";

const base = { label: "x", pkg: "packages/room-core", tests: ["a.test.ts"], note: "#1" };

describe("withMutationId: 新しい変異の ID はパッチのファイル名から導く", () => {
  test("ID を書かない宣言は、パッチ名から .patch を除いた文字列が ID になる", () => {
    const m = withMutationId({ ...base, patch: "packages-room-core--seat-limit.patch" });
    assert.equal(m.id, "packages-room-core--seat-limit");
  });

  test("置き場の接頭辞が pkg と合わない名前は拒む（別の pkg の名前を借りられない）", () => {
    assert.throws(
      () => withMutationId({ ...base, patch: "apps-landing--seat-limit.patch" }),
      /接頭辞/,
    );
  });

  test("形に合わない名前（大文字・数字の m 接頭辞・区切り無し）は拒む", () => {
    for (const patch of ["m5691-seat.patch", "packages-room-core--Seat.patch", "packages-room-core.patch"]) {
      assert.throws(() => withMutationId({ ...base, patch }), /パッチ/, patch);
    }
  });

  test("既存の数字の ID は凍結値以下ならそのまま通す", () => {
    const m = withMutationId({ ...base, id: 12, patch: "m12-old.patch" });
    assert.equal(m.id, 12);
  });

  test("凍結値を超える数字の ID は拒む（通しの連番へ戻らない）", () => {
    assert.throws(
      () => withMutationId({ ...base, id: LEGACY_ID_CEILING + 1, patch: `m${LEGACY_ID_CEILING + 1}-new.patch` }),
      /数字の ID/,
    );
  });
});

describe("並列の枝が別々に足しても ID がぶつからない（#802 の完了条件）", () => {
  const main = [withMutationId({ ...base, id: 5690, patch: "m5690-old.patch" })];
  const branchA = [...main, withMutationId({ ...base, patch: "packages-room-core--seat-limit.patch" })];
  const branchB = [...main, withMutationId({ ...base, patch: "packages-room-core--host-leave.patch" })];

  test("同じ pkg に別々の名前で足した 2 つの枝を合わせても、ID は全部違う", () => {
    const merged = [...branchA, ...branchB.filter((m) => !main.includes(m))];
    const ids = merged.map((m) => m.id);
    assert.equal(new Set(ids).size, ids.length);
  });

  test("同じ名前を足した枝は、同じ ID になる＝同じパッチのファイル名なので git が衝突として見せる", () => {
    const a = withMutationId({ ...base, patch: "packages-room-core--same.patch" });
    const b = withMutationId({ ...base, patch: "packages-room-core--same.patch" });
    assert.equal(a.id, b.id);
  });
});

describe("pkgSlug", () => {
  test("/ を - に替える（宣言のファイル名と同じ規則）", () => {
    assert.equal(pkgSlug("apps/agenda-web"), "apps-agenda-web");
    assert.equal(pkgSlug("scripts"), "scripts");
  });
});

describe("parseIdList: --id の値", () => {
  test("数字は数に、名前は文字列にして、カンマで分ける", () => {
    assert.deepEqual(parseIdList("150,scripts--foo-bar"), [150, "scripts--foo-bar"]);
  });

  test("0・空・形に合わない名前は拒む", () => {
    for (const v of ["0", "", "150,", "Scripts--x", "a b"]) {
      assert.throws(() => parseIdList(v), /--id/, v);
    }
  });
});
