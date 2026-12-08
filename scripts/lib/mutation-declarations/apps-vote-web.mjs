/**
 * 変異の宣言のうち、置き場（`pkg`）が `apps/vote-web` のもの（#573）。
 *
 * 項目の意味と足し方は、入口 `scripts/lib/mutation-declarations.mjs` の冒頭と `docs/guides/procedures/mutations.md`。
 * 足すときは、この配列の末尾へ。**ID は表全体（全部のファイル）で一意で、詰めない・使い回さない。**
 * 画面（vote-web）の帯は 4515〜4529（`RESERVED_4480_4539` の内訳）。
 */
import { RESERVED_4480_4539 } from "./reservations.mjs";

export const PKG_MUTATIONS = [
  {
    id: 4515,
    label: "開票したかの判定から「状態が closed」を外す（結果が載っていれば開票前でも描く）",
    patch: "m4515-vote-web-result-before-close.patch",
    pkg: "apps/vote-web",
    tests: ["tests/vote-view.test.ts", "tests/vote-room.test.tsx"],
    note: RESERVED_4480_4539 + " " + "#573。サーバーが誤って投票中の写しに結果を載せたとき、開票前に票数が画面に出る。",
  },
  {
    id: 4516,
    label: "投票中の「入れる」「開票する」を、送ってから返事が届くまでの間（送信中）も押せるままにする",
    patch: "m4516-vote-web-ballot-allows-double-press.patch",
    pkg: "apps/vote-web",
    tests: ["tests/ballot-panel.test.tsx", "tests/vote-room.test.tsx"],
    note: RESERVED_4480_4539 + " " + "#573。二重押しで同じ vote.cast・vote.close を 2 回送る（ダイスの「振る」の直しと同じ歯止め）。",
  },
  {
    id: 4517,
    label: "始める形の「始める」を、送ってから返事が届くまでの間（送信中）も押せるままにする",
    patch: "m4517-vote-web-open-allows-double-press.patch",
    pkg: "apps/vote-web",
    tests: ["tests/open-form.test.tsx", "tests/vote-room.test.tsx"],
    note: RESERVED_4480_4539 + " " + "#573。二重押しで vote.open を 2 回送り、2 回目は VOTE_ALREADY_OPEN で拒まれる。",
  },
  {
    id: 4518,
    label: "最多の印の判定から「0 票には付けない」を外す",
    patch: "m4518-vote-web-top-mark-on-zero.patch",
    pkg: "apps/vote-web",
    tests: ["tests/vote-view.test.ts", "tests/result-panel.test.tsx"],
    note: RESERVED_4480_4539 + " " + "#573。0 票で開票すると、全部の候補に「最多」が付く（設計 §4.4）。",
  },
  {
    id: 4519,
    label: "最多の印を、同数のときも最初の 1 つにしか付けない",
    patch: "m4519-vote-web-top-mark-first-tie-only.patch",
    pkg: "apps/vote-web",
    tests: ["tests/vote-view.test.ts", "tests/result-panel.test.tsx", "tests/vote-room.test.tsx"],
    note: RESERVED_4480_4539 + " " + "#573。同数の最多の片方に印が付かない（設計 §4.4 は「同数は全部に」）。",
  },
  {
    id: 4520,
    label: "同期フックが、送ったコマンドの失敗（error フレーム）を受けても「送信中」を下ろさない",
    patch: "m4520-vote-web-error-keeps-sending.patch",
    pkg: "apps/vote-web",
    tests: ["tests/vote-room.test.tsx"],
    note: RESERVED_4480_4539 + " " + "#573。サーバーが拒んだ後、押し直せないまま固まる。",
  },
  {
    id: 4521,
    label: "送る形にするとき、候補の前後の空白を落とさない",
    patch: "m4521-vote-web-options-sent-untrimmed.patch",
    pkg: "apps/vote-web",
    tests: ["tests/draft.test.ts", "tests/open-form.test.tsx"],
    note: RESERVED_4480_4539 + " " + "#573。設計 §4.1 の「前後の空白は落とす」を画面が守らない（サーバーは落とすが、画面の重複の判定と送る中身が食い違う）。",
  },
  {
    id: 4522,
    label: "下書きの問題から、同じ候補の重複を外す",
    patch: "m4522-vote-web-duplicate-not-flagged.patch",
    pkg: "apps/vote-web",
    tests: ["tests/draft.test.ts", "tests/open-form.test.tsx"],
    note: RESERVED_4480_4539 + " " + "#573。画面で先に示さず、送ってからサーバーに VOTE_INVALID_OPTIONS で拒まれる。",
  },
  {
    id: 4523,
    label: "開票したことを読み上げの領域（aria-live）へ流さない",
    patch: "m4523-vote-web-close-not-announced.patch",
    pkg: "apps/vote-web",
    tests: ["tests/vote-room.test.tsx"],
    note: RESERVED_4480_4539 + " " + "#573。画面を見ていない人に開票が伝わらない。",
  },
  {
    id: 4524,
    label: "始める形の理由を alert で読み上げない",
    patch: "m4524-vote-web-problems-not-announced.patch",
    pkg: "apps/vote-web",
    tests: ["tests/open-form.test.tsx"],
    note: RESERVED_4480_4539 + " " + "#573 のレビュー。読み上げでは「始める」を押しても何も起きないように聞こえる。",
  },
  {
    id: 4525,
    label: "長すぎる問いの欄に aria-invalid を付けない",
    patch: "m4525-vote-web-long-question-not-invalid.patch",
    pkg: "apps/vote-web",
    tests: ["tests/open-form.test.tsx"],
    note: RESERVED_4480_4539 + " " + "#573 のレビュー（差分の回）。読み上げで、どの欄を直すかが分からない。",
  },
  {
    id: 4526,
    label: "どの vote フレームでも「送信中」を下ろす（自分のコマンドの結果かを見ない）",
    patch: "m4526-vote-web-any-frame-ends-sending.patch",
    pkg: "apps/vote-web",
    tests: ["tests/vote-room.test.tsx"],
    note: RESERVED_4480_4539 + " " + "#573 の /code-review。名簿の変化で届いたフレームで返事の前に押し直せ、いま始めた投票に VOTE_ALREADY_OPEN が出る。",
  },
];
