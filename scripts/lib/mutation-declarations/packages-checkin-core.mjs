/**
 * 変異の宣言のうち、置き場（`pkg`）が `packages/checkin-core` のもの（#723 で `scripts/lib/mutation-declarations.mjs` から pkg ごとに割った）。
 *
 * 項目の意味と足し方は、入口 `scripts/lib/mutation-declarations.mjs` の冒頭と `docs/guides/procedures/mutations.md`。
 * 足すときは、この配列の末尾へ。**ID は表全体（全部のファイル）で一意で、詰めない・使い回さない。**
 */
import {
  RESERVED_2300_2339,
} from "./reservations.mjs";

export const PKG_MUTATIONS = [
  {
    id: 495,
    label: "開く前の席に各人の札を載せる",
    patch: "m495-view-leaks-others-card-before-reveal.patch",
    pkg: "packages/checkin-core",
    tests: ["tests/projection.test.ts", "tests/projection-invariant.test.ts"],
    note: "#406 段 1。誰が何を出したかが開く前に全員へ届き、札を伏せる意味が無くなる（設計 §6・E5）。匿名をサーバーで守る変異。",
  },
  {
    id: 496,
    label: "匿名で開いた後の山に出した人の名前を載せる",
    patch: "m496-anonymous-piles-carry-names.patch",
    pkg: "packages/checkin-core",
    tests: ["tests/projection.test.ts"],
    note: "#406 段 1。匿名を選んだ回で誰がどの札かが全員に分かる（設計 §6・E6）。匿名をサーバーで守る変異。",
  },
  {
    id: 497,
    label: "匿名で開いた後も受け手に自分の札を返す",
    patch: "m497-anonymous-reveal-keeps-your-card.patch",
    pkg: "packages/checkin-core",
    tests: ["tests/projection.test.ts"],
    note: "#406 段 1。画面が自分の札の山を印すと、肩越しに見た人に自分の札が分かる（判断 7）。匿名をサーバーで守る変異。",
  },
  {
    id: 498,
    label: "札が出た後も公開の仕方を変えられる",
    patch: "m498-visibility-unlocked-after-play.patch",
    pkg: "packages/checkin-core",
    tests: ["tests/checkin.test.ts"],
    note: "#406 段 1。匿名のつもりで出した札が名前つきで開かれる（判断 5・E7）。匿名をサーバーで守る変異。",
  },
  {
    id: 499,
    label: "もう一回で前の回の公開の仕方を引き継ぐ",
    patch: "m499-again-keeps-visibility.patch",
    pkg: "packages/checkin-core",
    tests: ["tests/checkin.test.ts"],
    note: "#406 段 1。前の回で名前つきに切り替えた ROTI が、次の回も名前つきのまま始まる（判断 8）。",
  },
  {
    id: 500,
    label: "自動公開で players から見学者を除かない",
    patch: "m500-auto-reveal-counts-spectators.patch",
    pkg: "packages/checkin-core",
    tests: ["tests/checkin.test.ts"],
    note:
      "#406 段 1。見学者は札を出せないので、見学者が混じると全員が出しても開かない（E9）。" +
      "隣の「players が全員見学なら…開かない」はこの変異では赤にならない（除外の後の 0 人の判定を守る試験）。",
  },
  {
    id: 501,
    label: "くじの候補にいまのやり方を残す",
    patch: "m501-draw-includes-current-method.patch",
    pkg: "packages/checkin-core",
    tests: ["tests/checkin.test.ts"],
    note: "#406 段 1。引き直しても同じやり方が出る（E2）。",
  },
  {
    id: 502,
    label: "出し直しを受けず最初の札が残る",
    patch: "m502-replay-keeps-first-card.patch",
    pkg: "packages/checkin-core",
    tests: ["tests/checkin.test.ts"],
    note: "#406 段 1。札を選び直せない（E10）。",
  },
  {
    id: 503,
    label: "札を出す操作で回の番号を見ない",
    patch: "m503-stale-seq-applies.patch",
    pkg: "packages/checkin-core",
    tests: ["tests/checkin.test.ts"],
    note:
      "#406 段 1。もう一回の直後に届いた古い回の札が新しい回に入る（Review Focus 2）。" +
      "seq の検査を他の検査の後ろへ回す変形（playCard）も同じ試験が赤にすることを手で確かめた。setVisibility 側は m519 が受け持つ。",
  },
  {
    id: 504,
    label: "コマンドのスキーマが余計なフィールドを拒まない",
    patch: "m504-command-schema-loosened.patch",
    pkg: "packages/checkin-core",
    tests: ["tests/schemas.test.ts"],
    note: "#406 段 1。v.strictObject を v.object に緩める。`docs/adr/0011` 決定 2 S3 の MUST に反する。",
  },
  {
    id: 519,
    label: "公開の仕方を変える操作で回の番号を見ない",
    patch: "m519-stale-seq-sets-visibility.patch",
    pkg: "packages/checkin-core",
    tests: ["tests/checkin.test.ts"],
    note:
      "#406 段 1。古い回の「名前つきにする」が既定が匿名の新しい回に当たり、匿名のつもりで出す札が名前つきで開かれる（判断 5・8）。" +
      "帯の予備を統括の判断で使った（匿名の保護に直結する）。",
  },
  {
    id: 520,
    label: "開いた回の prune が札を落とす",
    patch: "m520-revealed-prune-drops-cards.patch",
    pkg: "packages/checkin-core",
    tests: ["tests/checkin.test.ts", "tests/projection.test.ts", "tests/projection-invariant.test.ts"],
    note:
      "#406 最終レビューの修正。匿名で開いた後に誰かが退出すると、前後 2 枚のフレームの山の差で抜けた人の札が分かる。" +
      "同期サーバーの試験（checkin-handlers.test.ts の〈m520〉）も赤になるが、宣言はパッケージ 1 つに絞る。帯の予備を統括の判断で使った。",
  },
  {
    id: 521,
    label: "公開の仕方を変えても回の番号を進めない",
    patch: "m521-visibility-change-keeps-seq.patch",
    pkg: "packages/checkin-core",
    tests: ["tests/checkin.test.ts"],
    note:
      "#406 PR の自動レビューの修正。匿名の画面で押した札が、先に届いた「名前つき」の後の回に受理され、名前が付いて開かれる（判断 5・設計 §6）。" +
      "同期サーバーの試験（checkin-handlers.test.ts の〈m521〉）も赤になるが、宣言はパッケージ 1 つに絞る。帯を 521 まで広げた（統括の判断）。",
  },
  {
    id: 522,
    label: "やり方を選ぶ・引く操作で置き換える回の番号を見ない",
    patch: "m522-method-ignores-replaced-seq.patch",
    pkg: "packages/checkin-core",
    tests: ["tests/checkin.test.ts"],
    note:
      "#406 PR の自動レビューの修正。ほぼ同時の「ランダム」2 回や開いたままの選択画面からの押下が、札の入った新しい回を黙って捨てる。" +
      "同期サーバーの試験（checkin-handlers.test.ts の〈m522〉）も赤になるが、宣言はパッケージ 1 つに絞る。統括の判断で帯の外に 1 本足した。",
  },
  {
    id: 2300,
    label: "小見出し（METHOD_GROUPS）から「準備の度合い」（readiness）が抜ける",
    patch: "m2300-readiness-not-in-picker.patch",
    pkg: "packages/checkin-core",
    tests: ["tests/methods.test.ts"],
    note: RESERVED_2300_2339 + " " + "#635。規則にはあるのに選択画面に出ず、足したやり方を選べない。小見出しの表を core へ移したときに作り直した（元は画面の method-groups.ts）。",
  },
  {
    id: 2301,
    label: "「いそがしさ」（busyness）の既定の公開の仕方が匿名でなく名前つきになる",
    patch: "m2301-busyness-default-named.patch",
    pkg: "packages/checkin-core",
    tests: ["tests/methods.test.ts", "tests/projection.test.ts"],
    note: RESERVED_2300_2339 + " " + "#635。匿名のつもりで出した忙しさが、開いた後に誰の札か分かる。",
  },
  {
    id: 2303,
    label: "「今日のバッテリー」（battery）の既定の公開の仕方が匿名でなく名前つきになる",
    patch: "m2303-battery-default-named.patch",
    pkg: "packages/checkin-core",
    tests: ["tests/methods.test.ts", "tests/projection.test.ts"],
    note: RESERVED_2300_2339 + " " + "#635。体の具合を、開いた後に名前つきで晒す。",
  },
  {
    id: 2304,
    label: "「この会の理解」（clarity）の既定の公開の仕方が匿名でなく名前つきになる",
    patch: "m2304-clarity-default-named.patch",
    pkg: "packages/checkin-core",
    tests: ["tests/methods.test.ts", "tests/projection.test.ts"],
    note: RESERVED_2300_2339 + " " + "#635。わかっていない人が、開いた後に名前つきで分かる。",
  },
  {
    id: 2306,
    label: "「なっとく度」（agreement）の既定の公開の仕方が匿名でなく名前つきになる",
    patch: "m2306-agreement-default-named.patch",
    pkg: "packages/checkin-core",
    tests: ["tests/methods.test.ts", "tests/projection.test.ts"],
    note: RESERVED_2300_2339 + " " + "#635。なっとくしていない人が、開いた後に名前つきで分かる。",
  },
  {
    id: 2307,
    label: "小見出し（METHOD_GROUPS）から「次の一手」（next-step）が抜ける",
    patch: "m2307-next-step-not-in-picker.patch",
    pkg: "packages/checkin-core",
    tests: ["tests/methods.test.ts"],
    note: RESERVED_2300_2339 + " " + "#635。チェックアウトの側で、足したやり方を選べない。小見出しの表を core へ移したときに作り直した。",
  },
  {
    id: 2308,
    label: "「話せたか」（voice）の既定の公開の仕方が匿名でなく名前つきになる",
    patch: "m2308-voice-default-named.patch",
    pkg: "packages/checkin-core",
    tests: ["tests/methods.test.ts", "tests/projection.test.ts"],
    note: RESERVED_2300_2339 + " " + "#635。話せなかった人が、開いた後に名前つきで分かる。",
  },
  {
    id: 2310,
    label: "「残った疲れ」（fatigue）の既定の公開の仕方が匿名でなく名前つきになる",
    patch: "m2310-fatigue-default-named.patch",
    pkg: "packages/checkin-core",
    tests: ["tests/methods.test.ts", "tests/projection.test.ts"],
    note: RESERVED_2300_2339 + " " + "#635。疲れた人が、開いた後に名前つきで分かる。",
  },
  {
    id: 2312,
    label: "小見出しから引くくじが、小見出しでなく側の全部から引く",
    patch: "m2312-draw-group-uses-whole-side.patch",
    pkg: "packages/checkin-core",
    tests: ["tests/checkin.test.ts"],
    note: RESERVED_2300_2339 + " " + "#635。「集中と準備からランダム」で、別の小見出しのやり方が出る。",
  },
  {
    id: 2313,
    label: "小見出しから引くコマンドのスキーマが、知らない小見出しを拒まない",
    patch: "m2313-draw-group-schema-any-group.patch",
    pkg: "packages/checkin-core",
    tests: ["tests/schemas.test.ts"],
    note: RESERVED_2300_2339 + " " + "#635。境界で拒むべき値がドメインまで届き、METHOD_GROUPS の引き当てで落ちる。",
  },
  {
    id: 2322,
    label: "古い画面のための側のくじが、#635 で足したやり方も候補にする",
    patch: "m2322-old-client-draw-includes-new-methods.patch",
    pkg: "packages/checkin-core",
    tests: ["tests/checkin.test.ts"],
    note: RESERVED_2300_2339 + " " + "#635 の PR の敵対的検証 1。同期サーバーを先に配ると、古い画面のランダムが知らないやり方を引き、その画面はフレームを捨てて止まる。",
  },
];
