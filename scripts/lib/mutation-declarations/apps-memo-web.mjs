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
  {
    label: "自分が足した分も読み上げる",
    patch: "apps-memo-web--own-items-announced.patch",
    pkg: "apps/memo-web",
    tests: ["tests/view.test.ts","tests/memo-room.test.tsx"],
    note: "#956。書くたびに自分の字が読み返される",
  },
  {
    label: "欄の Enter の長押しを無視しない",
    patch: "apps-memo-web--enter-repeat-accepted.patch",
    pkg: "apps/memo-web",
    tests: ["tests/memo-room.test.tsx"],
    note: "#956。押し続けると欄を移って送ってしまう",
  },
  {
    label: "一覧の時刻を UTC のまま出す",
    patch: "apps-memo-web--time-shown-in-utc.patch",
    pkg: "apps/memo-web",
    tests: ["tests/memo-room.test.tsx"],
    note: "#956。日本の端末で 9 時間ずれる",
  },
  {
    label: "返事が遅い 1 件を出さない",
    patch: "apps-memo-web--slow-send-hidden.patch",
    pkg: "apps/memo-web",
    tests: ["tests/unsent.test.ts","tests/memo-room.test.tsx"],
    note: "#956。返事が来ない間、書いた字がどこにも無い",
  },
  {
    label: "入り直しの知らせを出さない",
    patch: "apps-memo-web--retry-notice-hidden.patch",
    pkg: "apps/memo-web",
    tests: ["tests/memo-room.test.tsx"],
    note: "#956。「足す」が理由も無く効かなくなる",
  },
];
