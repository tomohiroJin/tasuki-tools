/**
 * 変異の宣言のうち、置き場（`pkg`）が `packages/agenda-core` のもの（#723 で `scripts/lib/mutation-declarations.mjs` から pkg ごとに割った）。
 *
 * 項目の意味と足し方は、入口 `scripts/lib/mutation-declarations.mjs` の冒頭と `docs/guides/procedures/mutations.md`。
 * 足すときは、この配列の末尾へ。**ID は表全体（全部のファイル）で一意で、詰めない・使い回さない。**
 */

const RESERVED_925_929 =
  "**対応表より後に足した変異。** 925〜929 は #522 の agenda-core に割り当てた範囲。";

export const PKG_MUTATIONS = [
  {
    id: 430,
    label: "次へが区切り ID を見ず、古い押下で区切りが飛ぶ",
    patch: "m430-next-ignores-step-id.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/agenda.test.ts"],
    note: "#429 区切り ID が違う `next` を捨てず進めてしまう（古い押下で飛ぶ）。",
  },
  {
    id: 431,
    label: "区切りの所要から一時停止の時間が落ちる",
    patch: "m431-spent-excludes-pause.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/agenda-invariant.test.ts"],
    note: "#429 区切りの所要を一時停止を除いた計時から計算する。所要は実時間であるべき。",
  },
  {
    id: 432,
    label: "終わる見込みに、飛ばした区切りの持ち時間が入る",
    patch: "m432-projection-counts-skipped.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/projection.test.ts"],
    note: "#429 終わる見込みに、飛ばした未開始の区切りの持ち時間を含める。",
  },
  {
    id: 433,
    label: "自動で次へが期限ではなく発火した時刻を境にし、発火の遅れを持ち込む",
    patch: "m433-auto-advance-starts-at-fire-time.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/agenda.test.ts"],
    note: "#429 自動で次へが、期限ではなく発火した時刻を境にする。発火の遅れが次の区切りへ持ち込まれる。",
  },
  {
    id: 434,
    label: "延長が区切り ID を見ず、違う区切りの延長も受け付ける",
    patch: "m434-extend-ignores-step-id.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/agenda.test.ts"],
    note: "#429 区切り ID が違う延長を捨てず、いまの区切りに適用してしまう。",
  },
  {
    id: 435,
    label: "一時停止中に次へを押すと、次の区切りが止まったまま始まる",
    patch: "m435-next-while-paused-stays-paused.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/agenda.test.ts"],
    note: "#429 一時停止中の次へで、次の区切りが動いて始まらず一時停止のまま残る。",
  },
  {
    id: 436,
    label: "コマンドの検めが緩み、余計なフィールドを通す",
    patch: "m436-command-schema-loosened.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/schemas.test.ts"],
    note: "#429 `agenda.next` のコマンドの検めが `v.strictObject` から `v.object` に緩み、余計なフィールドを通す。",
  },
  {
    id: 437,
    label: "進行中でもシナリオを置き換えられる",
    patch: "m437-replace-allowed-while-running.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/agenda.test.ts"],
    note: "#429 進行中でもシナリオの置き換えを許す。",
  },
  {
    id: 452,
    label: "最初からに戻すとき、展開済みの区切りをまた回数倍して展開する",
    patch: "m452-reset-expands-already-expanded-steps.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/agenda.test.ts", "tests/agenda-invariant.test.ts"],
    note: "#429 第 2 段。`reset` が展開済みの区切りを定義として再展開すると、回数 3 の進行が戻すたびに 3 倍（N²）に増える。",
  },
  {
    id: 453,
    label: "合計の上限を 1 回あたりで見て、回数を掛けない",
    patch: "m453-total-limit-ignores-rounds.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/schemas.test.ts"],
    note: "#429 第 2 段。1 区切り 25 分 × 29 回（725 分）が 1 回あたり 25 分で通り、720 分の上限を回数で破れる（#455 で値を改めた）。",
  },
  {
    id: 454,
    label: "展開後の区切りの数の上限を見ない",
    patch: "m454-expanded-step-count-unchecked.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/schemas.test.ts"],
    note: "#429 第 2 段。4 区切り × 16 回（64 区切り）が定義の上限 40 以下で通り、展開後の上限 60 を破れる。",
  },
  // #522 agenda-core の変異を宣言しない形（id 48 の書き方）。**等価なもの（宣言しても殺せない）と、925 と観測が同じもの（重複になる）の 2 つがある。**
  // - agenda.ts:117 `step === undefined` → `false`: 等価。`deadlineOf` が同じ `currentId` で区切りを探し、
  //   無ければ `null` を返すので、`deadline === null` が先に効いて `step` は未定義にならない。
  // - agenda.ts:73 の `i > idx` → `i >= idx`・`i > idx` → `true`: 等価。`i === idx` は前の分岐で済み、
  //   現在より前の飛ばし済みの区切りは通り過ぎた時点で spentMs がすでに 0。
  // - agenda.ts:73 の `i < limit` → `i <= limit`: 等価。limit は飛ばしていない次の区切り（終了なら steps.length）で、
  //   その位置は `x.skipped` が偽になる。
  // - agenda.ts:73 の `x.skipped` → `true`: 等価。(idx, nextIdx) の区間は定義上すべて飛ばし済み。
  // - agenda.ts:73 の論理演算の変異（`(i > idx || i < limit) && x.skipped`・`(i > idx && i < limit) || x.skipped`・
  //   `i > idx && (i < limit || x.skipped)`）: 等価ではないが、観測できる振る舞いが 925 と同じ（現在より前の飛ばし済みは
  //   すでに 0 なので、書き換わるのは次より後ろの飛ばし済みだけ）。ランダムな操作列 2 万件で 925 と出力の差 0 を確かめたので、
  //   重複を避けて 925 だけを宣言する（これらも足したテストが殺す）。
  // - agenda.ts:73 の `settle(nextIdx)` → `settle(nextIdx + 1)`: 等価（nextIdx の位置は飛ばしていない）。
  //   （ランダムな操作列 10 万件で元と比べて差 0。等価でない `i < limit` → `true` は 3,822 件で差が出る。）
  {
    id: 925,
    label: "next が所要を確定するとき、次に来る区切りより後ろの飛ばし済みの区切りまで spentMs を 0 にする（i < limit の条件を外す）",
    patch: "m925-agenda-settle-skipped-beyond-next.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/agenda-bounds.test.ts"],
    note: RESERVED_925_929 + " " + "#522。まだ来ていない飛ばし済みの区切りが「所要 0 で通り過ぎた」ことになり、後で飛ばしを戻しても所要が 0 のまま残る。代表は条件を外す形。範囲の条件の論理演算を入れ替えた形も観測が同じなので、これで代表する。",
  },
  {
    id: 926,
    label: "next が終了へ進むとき、所要の確定の範囲を steps.length - 1 までにする（最後の区切りが飛ばし済みでも 0 にならない）",
    patch: "m926-agenda-settle-finish-misses-last.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/agenda-bounds.test.ts", "tests/agenda.test.ts"],
    note: RESERVED_925_929 + " " + "#522。残りをすべて飛ばして終えるとき、最後の飛ばし済みの区切りの所要が 0 にならず null のまま残る（範囲の上端）。前からある agenda.test.ts の「残りをすべて飛ばした後」も落ちる。足した性質テストと「最後だけが飛ばし済み」の例は、最後の区切りだけが飛ばし済みの場合でも守る。",
  },
  {
    id: 927,
    label: "next の所要の確定の範囲を i < idx にする（現在の直後から先の、通り過ぎた飛ばし済みが 0 にならない）",
    patch: "m927-agenda-settle-before-current.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/agenda-bounds.test.ts"],
    note: RESERVED_925_929 + " " + "#522。通り過ぎた飛ばし済みの区切りが 0 にならず null のまま残る（範囲の向きを逆にして、現在の直後から先を外す）。現在より前の飛ばし済みはすでに 0 なので、書き換わりそのものは観測できない。",
  },
  {
    id: 928,
    label: "advanceIfDue が、期限を過ぎても「次へ自動」の区切りを進めない（onTimeout の判定を常に真にして早期に返す）",
    patch: "m928-agenda-advance-if-due-never-advances.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/agenda-bounds.test.ts", "tests/agenda.test.ts"],
    note: RESERVED_925_929 + " " + "#522。agenda.ts:117 の判断を常に「進めない」にする形。期限が来ても自動で次へ移らず、会議が止まったままになる。この形は前からある agenda.test.ts でも落ちる（足したテストで初めて殺されるわけではない）。:117 の判断そのものを壊す形として、既存のテストが守っていることの記録に残す。",
  },
  {
    id: 929,
    label: "advanceIfDue が、期限ちょうどの「次へ自動」の区切りを進めない（deadline > now を deadline >= now にする）",
    patch: "m929-agenda-advance-if-due-at-deadline-held.patch",
    pkg: "packages/agenda-core",
    tests: ["tests/agenda-bounds.test.ts"],
    note: RESERVED_925_929 + " " + "#522。期限ちょうどの時刻に呼ばれても次へ移らず、1ms 後まで区切りが残る（期限ちょうどで確定する約束が崩れ、所要が 1 回の呼び出しぶん遅れる）。前からある agenda.test.ts は期限ちょうどを見ないので、足したテスト（期限の -1・0・+1ms を機械に選ばせる性質テストと、期限ちょうどで呼ぶ例）が殺す。",
  },
];
