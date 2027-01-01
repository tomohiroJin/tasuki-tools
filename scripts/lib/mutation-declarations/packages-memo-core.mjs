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
  {
    label: "直しても、前の字が残る（後勝ちでない）",
    patch: "packages-memo-core--memo-edit-old-wins.patch",
    pkg: "packages/memo-core",
    tests: ["tests/change.test.ts"],
    note: "#956",
  },
  {
    label: "字の変わらない直しでも状態を作り直す",
    patch: "packages-memo-core--memo-edit-unchanged-new-ref.patch",
    pkg: "packages/memo-core",
    tests: ["tests/change.test.ts","tests/invariant.test.ts"],
    note: "#956",
  },
  {
    label: "戻した 1 件が元の場所でなく末尾へ行く",
    patch: "packages-memo-core--memo-restore-to-end.patch",
    pkg: "packages/memo-core",
    tests: ["tests/change.test.ts"],
    note: "#956",
  },
  {
    label: "消した控えの期限を見ない",
    patch: "packages-memo-core--memo-removed-never-expires.patch",
    pkg: "packages/memo-core",
    tests: ["tests/change.test.ts"],
    note: "#956",
  },
  {
    label: "消した控えが 60 秒ちょうどで切れる",
    patch: "packages-memo-core--memo-removed-expires-early.patch",
    pkg: "packages/memo-core",
    tests: ["tests/change.test.ts"],
    note: "#956",
  },
  {
    label: "消した控えを何件でも持つ",
    patch: "packages-memo-core--memo-removed-unbounded.patch",
    pkg: "packages/memo-core",
    tests: ["tests/change.test.ts"],
    note: "#956",
  },
  {
    label: "件数の上限を、消した分も数えて判定する",
    patch: "packages-memo-core--memo-count-includes-removed.patch",
    pkg: "packages/memo-core",
    tests: ["tests/change.test.ts"],
    note: "#956",
  },
  {
    label: "超えた分を、消した時でなく並びの前から捨てる",
    patch: "packages-memo-core--memo-removed-evicts-by-position.patch",
    pkg: "packages/memo-core",
    tests: ["tests/change.test.ts"],
    note: "#956",
  },
  {
    label: "消した 1 件が、配る形に載る",
    patch: "packages-memo-core--memo-view-leaks-removed.patch",
    pkg: "packages/memo-core",
    tests: ["tests/change.test.ts"],
    note: "#956",
  },
];
