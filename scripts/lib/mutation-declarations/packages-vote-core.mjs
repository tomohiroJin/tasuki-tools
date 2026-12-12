/**
 * 変異の宣言のうち、置き場（`pkg`）が `packages/vote-core` のもの（#573）。
 *
 * 項目の意味と足し方は、入口 `scripts/lib/mutation-declarations.mjs` の冒頭と `docs/guides/procedures/mutations.md`。
 * 足すときは、この配列の末尾へ。**ID は表全体（全部のファイル）で一意で、詰めない・使い回さない。**
 * 文脈（vote-core）の帯は 4480〜4499（`RESERVED_4480_4539` の内訳）。
 */
import { RESERVED_4480_4539, RESERVED_4950_5049 } from "./reservations.mjs";

export const PKG_MUTATIONS = [
  {
    id: 4480,
    label: "open の投影にも result（選択肢ごとの票数・名前）を載せる",
    patch: "m4480-vote-open-view-carries-result.patch",
    pkg: "packages/vote-core",
    tests: ["tests/projection.test.ts", "tests/projection-invariant.test.ts"],
    note: RESERVED_4480_4539 + " " + "#573。締め切る前に、他人の票の中身（票数・記名なら名前）が wire で全員へ届く。",
  },
  {
    id: 4481,
    label: "匿名の結果でも tallies に names のキーを作る",
    patch: "m4481-vote-anonymous-tally-has-names.patch",
    pkg: "packages/vote-core",
    tests: ["tests/projection.test.ts", "tests/projection-invariant.test.ts"],
    note: RESERVED_4480_4539 + " " + "#573。匿名の結果に names のキーが載る（docs/adr/0041 決定 3 の MUST NOT）。",
  },
  {
    id: 4482,
    label: "締め切った後の castVote を VOTE_CLOSED で拒まずに通す",
    patch: "m4482-vote-cast-after-close-accepted.patch",
    pkg: "packages/vote-core",
    tests: ["tests/vote.test.ts", "tests/projection-invariant.test.ts"],
    note: RESERVED_4480_4539 + " " + "#573。締め切った後の入れ直しで結果が動く。",
  },
  {
    id: 4483,
    label: "castVote で seq が今の投票と違っても、同じ参照を返さずに票を入れる",
    patch: "m4483-vote-cast-stale-seq-applies.patch",
    pkg: "packages/vote-core",
    tests: ["tests/vote.test.ts"],
    note: RESERVED_4480_4539 + " " + "#573。古い画面からの票が、立て直した別の投票に入る。",
  },
  {
    id: 4484,
    label: "closePoll で seq が今の投票と違っても、同じ参照を返さずに締め切る",
    patch: "m4484-vote-close-stale-seq-closes.patch",
    pkg: "packages/vote-core",
    tests: ["tests/vote.test.ts"],
    note: RESERVED_4480_4539 + " " + "#573。古い画面の「締め切る」で、立て直した別の投票が締め切られる。",
  },
  {
    id: 4485,
    label: "prune が締め切った後も去った人の票を落とす（凍結を外す）",
    patch: "m4485-vote-prune-after-close.patch",
    pkg: "packages/vote-core",
    tests: ["tests/vote.test.ts", "tests/projection-invariant.test.ts"],
    note: RESERVED_4480_4539 + " " + "#573。締め切った後の退出で票数が減り、前後のフレームの差で抜けた人の票が分かる。",
  },
  {
    id: 4486,
    label: "匿名の投票を締め切るときも closedNames に名前を写す",
    patch: "m4486-vote-close-copies-names-when-anonymous.patch",
    pkg: "packages/vote-core",
    tests: ["tests/vote.test.ts"],
    note: RESERVED_4480_4539 + " " + "#573。匿名の投票でもサーバーの中で名前と票が結びつく（投影が守っても、一段の歯止めが消える）。",
  },
  {
    id: 4487,
    label: "結果の Markdown で、人の書いた文の | を逃がさない",
    patch: "m4487-vote-markdown-pipe-unescaped.patch",
    pkg: "packages/vote-core",
    tests: ["tests/markdown.test.ts"],
    note: RESERVED_4480_4539 + " " + "#573。問い・選択肢・名前に | があると、コピーした結果の表の列が割れる。",
  },
  {
    id: 4488,
    label: "コマンドの配列（options・choices）の要素を、長さを確かめる前に検証する",
    patch: "m4488-vote-schema-array-length-not-first.patch",
    pkg: "packages/vote-core",
    tests: ["tests/schemas.test.ts"],
    note: RESERVED_4480_4539 + " " + "#573。巨大な配列の要素を全部走査し、要素ごとの問題を積む。",
  },
  {
    id: 4489,
    label: "closed の voters・数を締め切った時点の写しでなく、いまの seats から作る",
    patch: "m4489-vote-closed-voters-from-live-seats.patch",
    pkg: "packages/vote-core",
    tests: ["tests/projection.test.ts", "tests/projection-invariant.test.ts"],
    note: RESERVED_4480_4539 + " " + "#573。締め切った後の退出・改名で、結果の画面の人の並びと数が動く。",
  },
  {
    id: 4490,
    label: "openPoll で、空白を落とすと同じ文になる選択肢を拒まない",
    patch: "m4490-vote-open-allows-duplicate-options.patch",
    pkg: "packages/vote-core",
    tests: ["tests/vote.test.ts"],
    note: RESERVED_4480_4539 + " " + "#573。同じ文の選択肢が並び、票が割れる。",
  },
  {
    id: 4491,
    label: "結果の Markdown で、匿名でも写しが名前を持てば名前を書く",
    patch: "m4491-vote-markdown-anonymous-writes-names.patch",
    pkg: "packages/vote-core",
    tests: ["tests/markdown.test.ts"],
    note: RESERVED_4480_4539 + " " + "#573。匿名の投票の名前が、コピーした結果に紛れる（画面の側の歯止めが消える）。",
  },
  {
    id: 4492,
    label: "締め切り済みの投票をもう一度締め切ると、その時点の名簿で写し直す",
    patch: "m4492-vote-close-twice-refreezes.patch",
    pkg: "packages/vote-core",
    tests: ["tests/vote.test.ts"],
    note: RESERVED_4480_4539 + " " + "#573 の /code-review。ほぼ同時の開票の 2 回目で、凍結した結果（在席・名前）が動く。",
  },
  {
    id: 4950,
    label: "問いの上限を 1 字手前にする（120 字ちょうどの問いを拒む）",
    patch: "m4950-vote-core-question-limit-off-by-one.patch",
    pkg: "packages/vote-core",
    tests: ["tests/vote.test.ts"],
    note: RESERVED_4950_5049 + " " + "#765。問いは空でもよくなったので、上限（0〜120 字）の端の検査が残る唯一の守り。",
  },
  {
    id: 4951,
    label: "問い無しの結果の Markdown で「- 問い:」の欄を空のままにする",
    patch: "m4951-vote-core-markdown-empty-question-blank.patch",
    pkg: "packages/vote-core",
    tests: ["tests/markdown.test.ts"],
    note: RESERVED_4950_5049 + " " + "#765。持ち帰りの箱で並べたときに形がずれる（行は「なし」で残す）。",
  },
];
