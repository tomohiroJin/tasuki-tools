/**
 * 変異の宣言（apps/memo-web）。束ねる入口は `../mutation-declarations.mjs`。
 */
export const PKG_MUTATIONS = [
  {
    label: "欄の Enter が変換中かを見ない",
    patch: "apps-memo-web--composing-enter-ignored.patch",
    pkg: "apps/memo-web",
    tests: ["tests/memo-room.test.tsx"],
    note: "#956。日本語の変換を確定しただけで送られる",
  },
  {
    label: "欄に書きかけがあっても「欄に戻す」で上書きする",
    patch: "apps-memo-web--restore-overwrites.patch",
    pkg: "apps/memo-web",
    tests: ["tests/memo-room.test.tsx"],
    note: "#956。書きかけの字が消える",
  },
  {
    label: "途中を読んでいても、足されたら末尾へ送る",
    patch: "apps-memo-web--scroll-always-follows.patch",
    pkg: "apps/memo-web",
    tests: ["tests/memo-room.test.tsx"],
    note: "#956。読んでいる位置が飛ぶ",
  },
  {
    label: "切れたら、返事待ちの 1 件を捨てる",
    patch: "apps-memo-web--unconfirmed-dropped.patch",
    pkg: "apps/memo-web",
    tests: ["tests/memo-room.test.tsx"],
    note: "#956。送ったはずの字が、足されないまま画面からも消える",
  },
];
