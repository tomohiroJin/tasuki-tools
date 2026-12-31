/**
 * 変異の宣言（packages/memo-core）。束ねる入口は `../mutation-declarations.mjs`。
 */
export const PKG_MUTATIONS = [
  {
    label: "addMemo が nextId を進めず、id を使い回す",
    patch: "packages-memo-core--id-reuse.patch",
    pkg: "packages/memo-core",
    tests: ["tests/memo.test.ts","tests/invariant.test.ts"],
    note: "#956。別の 1 件が同じ id を持ち、後の操作が違う 1 件に当たる",
  },
  {
    label: "件数の上限の判定を 1 件ゆるめる",
    patch: "packages-memo-core--full-unchecked.patch",
    pkg: "packages/memo-core",
    tests: ["tests/memo.test.ts"],
    note: "#956。1 つのルームのメモが 201 件になる",
  },
];
