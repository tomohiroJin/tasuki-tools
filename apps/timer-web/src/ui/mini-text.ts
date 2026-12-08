/**
 * ミニ表示（Document Picture-in-Picture・#736）の文言。
 *
 * 窓の中の見出し（ドライバー・次・残り時間・交代の時刻から）は映す画面と同じ語なので `display-text.ts` の `DISPLAY_TEXT` を使い、
 * 状態と急ぎの札は `glance-view.ts` の `GLANCE_TEXT` を使う。ここはミニ表示だけの語を持つ。
 * 字は書体の常用の層に収める（`test/ui/display-copy-fits-font-base.test.ts`）。
 */
export const MINI_TEXT = {
  /** 見せ方の区画のボタン（閉じているとき） */
  open: "ミニ表示で出す",
  /** 見せ方の区画のボタン（開いているとき） */
  close: "ミニ表示を閉じる",
  /** 窓の中の区画の名前 */
  region: "ミニ表示",
  /** 窓の中の一時停止（メインの画面と同じ語） */
  pause: "一時停止",
  /** 窓の中の再開（メインの画面と同じ語） */
  resume: "再開",
  /** 窓の中のスキップ（メインの画面と同じ語。送るのも同じ SWITCH・#768） */
  skip: "スキップ",
} as const;
