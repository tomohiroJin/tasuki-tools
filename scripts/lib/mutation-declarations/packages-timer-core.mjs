/**
 * 変異の宣言のうち、置き場（`pkg`）が `packages/timer-core` のもの（#723 で `scripts/lib/mutation-declarations.mjs` から pkg ごとに割った）。
 *
 * 項目の意味と足し方は、入口 `scripts/lib/mutation-declarations.mjs` の冒頭と `docs/guides/procedures/mutations.md`。
 * 足すときは、この配列の末尾へ。**ID は表全体（全部のファイル）で一意で、詰めない・使い回さない。**
 */
import {
  RESERVED_250_259,
  RESERVED_2830_2879,
  RESERVED_1760_1779,
} from "./reservations.mjs";

const RESERVED_220_229 =
  "**対応表より後に足した変異。** 200〜249 は 2026-10-15 の並列修正（#373・#374・#376・#381・#382）に 10 ずつ割り当てた予約の範囲（#376 は 220〜229）。";

const RESERVED_4150_4189 =
  "**対応表より後に足した変異。** 4150〜4189 は #742（時間を足すルール）の段 1（timer-core）に割り当てた範囲。";

const RESERVED_965_969 =
  "**対応表より後に足した変異。** 965〜969 は #534 に割り当てた範囲。";

const RESERVED_980_984 =
  "**対応表より後に足した変異。** 980〜984 は #534 に追加で割り当てた範囲（965〜969 を使い切ったため）。";

const RESERVED_930_934 =
  "**対応表より後に足した変異。** 930〜934 は #522 の timer-core に割り当てた範囲。";

export const PKG_MUTATIONS = [
  {
    id: 1,
    label: "advanceDriver の交代を (i+1)%n → (i+2)%n",
    patch: "m01-advance-driver-plus2.patch",
    pkg: "packages/timer-core",
    tests: ["test/evolve.test.ts"],
    note:
      "advanceDriver は nextEligibleIndex(aggregate.ts) に委譲しているため、" +
      "実際の変異先は同ファイルの (currentIndex + 1) % len。関数の分割位置が" +
      "異なるだけで、同じ「交代先の計算式が1つずれる」欠陥の型。",
  },
  {
    id: 6,
    label: "freezeRunningClock の凍結を外す（一時停止で満タンに戻る）",
    patch: "m06-freeze-running-clock.patch",
    pkg: "packages/timer-core",
    tests: ["test/pause-freeze.test.ts", "test/break-freeze.test.ts"],
  },
  {
    id: 220,
    label: "空の輪・範囲外の添字で次の担当に NaN を返す",
    patch: "m220-evolve-empty-rotation-nan.patch",
    pkg: "packages/timer-core",
    tests: ["test/aggregate.test.ts"],
    note:
      RESERVED_220_229 +
      "#376。空の輪で `(removedIndex + 1) % 0` が NaN を作る（修正前の evolve の `% 0` と同じ欠陥の型）。",
  },
  {
    id: 221,
    label: "範囲外の添字の MemberRemoved を無視しない",
    patch: "m221-evolve-remove-out-of-range-index.patch",
    pkg: "packages/timer-core",
    tests: ["test/evolve.test.ts", "test/properties.test.ts"],
    note:
      RESERVED_220_229 +
      "#376（PR #392 のレビュー）。誰も外さずに現ドライバーの番号だけを詰める。decide の InvalidIndex が止めるので、evolve へ直接渡すテストで殺す。",
  },
  {
    id: 222,
    label: "範囲外の添字の MemberMoved を無視しない",
    patch: "m222-evolve-move-out-of-range-index.patch",
    pkg: "packages/timer-core",
    tests: ["test/evolve.test.ts", "test/properties.test.ts"],
    note:
      RESERVED_220_229 +
      "#376（PR #392 のレビュー）。負の添字は splice が末尾から数え、別の席を動かす。",
  },
  {
    id: 223,
    label: "運転中の末尾の人を外したとき先頭へ回さない",
    patch: "m223-evolve-remove-without-wrap.patch",
    pkg: "packages/timer-core",
    tests: ["test/decide.test.ts", "test/evolve.test.ts", "test/properties.test.ts"],
    note:
      RESERVED_220_229 +
      "#376（PR #392 のレビュー）。末尾の運転者を外すと次の担当が輪の長さちょうどになり、範囲外を指す。",
  },
  {
    id: 224,
    label: "輪が空でも時計を止めない",
    patch: "m224-evolve-empty-rotation-keeps-running.patch",
    pkg: "packages/timer-core",
    tests: ["test/evolve.test.ts", "test/properties.test.ts"],
    note:
      RESERVED_220_229 +
      "#376（PR #392 のレビュー）。担当の居ない輪でタイマーが回る。",
  },
  {
    id: 225,
    label: "整数でない添字を席の添字として受け入れる",
    patch: "m225-evolve-fractional-seat-index.patch",
    pkg: "packages/timer-core",
    tests: ["test/decide.test.ts", "test/evolve.test.ts", "test/properties.test.ts"],
    note:
      RESERVED_220_229 +
      "#376（PR #392）。decide と evolve が共有する述語。0.5 は splice が 0 に切り捨て、先頭の席を動かす。",
  },
  {
    id: 226,
    label: "範囲外の交代先の DriverSwitched を無視しない",
    patch: "m226-evolve-switch-out-of-range-index.patch",
    pkg: "packages/timer-core",
    tests: ["test/evolve.test.ts", "test/properties.test.ts"],
    note:
      RESERVED_220_229 +
      "#376（PR #392）。currentIndex が範囲外を指し、担当回数・交代回数も進む。",
  },
  {
    id: 227,
    label: "順列でない order の MembersShuffled を無視しない",
    patch: "m227-evolve-shuffle-non-permutation.patch",
    pkg: "packages/timer-core",
    tests: ["test/evolve.test.ts", "test/properties.test.ts"],
    note:
      RESERVED_220_229 +
      "#376（PR #392）。席が欠ける・増える・undefined が入る。",
  },
  {
    id: 228,
    label: "順列の判定から長さの一致を外す",
    patch: "m228-evolve-permutation-without-length.patch",
    pkg: "packages/timer-core",
    tests: ["test/evolve.test.ts", "test/properties.test.ts"],
    note:
      RESERVED_220_229 +
      "#376（PR #392）。重複で集合の大きさだけが輪の長さに一致する長い order を順列とみなし、席が 1 つ増える。",
  },
  {
    id: 229,
    label: "順列の判定から重複の無さを外す",
    patch: "m229-evolve-permutation-without-distinct.patch",
    pkg: "packages/timer-core",
    tests: ["test/decide.test.ts", "test/evolve.test.ts", "test/properties.test.ts"],
    note:
      RESERVED_220_229 +
      "#376（PR #392）。重複する order を順列とみなし、同じ席が 2 つ並び別の席が消える。",
  },
  {
    id: 250,
    label: "運転中の人を外したとき、運ばれた次の担当を使わない",
    patch: "m250-evolve-remove-ignores-next-driver.patch",
    pkg: "packages/timer-core",
    tests: ["test/evolve.test.ts"],
    note:
      RESERVED_250_259 +
      "#376（PR #392 の 2 巡目）。decide が資格で選んだ次の担当が捨てられ、位置で次の席（一時離脱の人でも）に運転が回る。",
  },
  {
    id: 251,
    label: "運ばれた次の担当を範囲を確かめずに使う",
    patch: "m251-evolve-remove-trusts-next-driver.patch",
    pkg: "packages/timer-core",
    tests: ["test/evolve.test.ts", "test/properties.test.ts"],
    note:
      RESERVED_250_259 +
      "#376（PR #392 の 3 巡目）。範囲外の nextDriverIndex で currentIndex が範囲外を指す（ほかの不正な入力と違い、集約が変わる）。",
  },
  {
    id: 252,
    label: "decide の member.remove が資格を見ずに次の担当を選ぶ",
    patch: "m252-decide-remove-without-ineligible.patch",
    pkg: "packages/timer-core",
    tests: ["test/decide.test.ts"],
    note:
      RESERVED_250_259 +
      "#376（PR #392 の 2 巡目）。運転中の人が外れると、一時離脱・不在の人に運転が回る（本番の経路）。",
  },
  {
    id: 255,
    label: "止まっている時計にも空の輪で一時停止を立てる",
    patch: "m255-evolve-empty-rotation-pauses-stopped-clock.patch",
    pkg: "packages/timer-core",
    tests: ["test/evolve.test.ts"],
    note:
      RESERVED_250_259 +
      "#376（PR #392 の 2 巡目）。休憩中に輪が空になると一時停止が立ち、席を足し直しても BreakEnded で走り出せない。",
  },
  {
    id: 256,
    label: "空の輪の時計を走らせる操作を拒まない",
    patch: "m256-decide-switch-on-empty-rotation.patch",
    pkg: "packages/timer-core",
    tests: ["test/decide.test.ts"],
    note:
      RESERVED_250_259 +
      "#376（PR #392 の 3 巡目）。空の輪へ開始・再開・交代・やり直しを出す（evolve は時計を止め直すが、拒否は decide の仕事）。",
  },
  {
    id: 257,
    label: "次の担当を外した後の添字へ詰めない",
    patch: "m257-next-driver-without-shift.patch",
    pkg: "packages/timer-core",
    tests: ["test/decide.test.ts", "test/aggregate.test.ts"],
    note:
      RESERVED_250_259 +
      "#376（PR #392 の 2 巡目）。外した席より後ろの人を選ぶと、1 つ後ろの人に運転が回る（外した後の輪で数え直していない）。",
  },
  {
    id: 258,
    label: "外した後の輪が空のとき、次の担当 0 を正しい値とみなさない",
    patch: "m258-current-index-rejects-empty-rotation.patch",
    pkg: "packages/timer-core",
    tests: ["test/evolve.test.ts", "test/properties.test.ts"],
    note:
      RESERVED_250_259 +
      "#376（PR #392 の 3 巡目）。最後の 1 席を外す MemberRemoved が常に無視され、空の輪へ届かない（evolve の全域の主張が、空の輪を作らないことで成り立ってしまう）。",
  },
  {
    id: 259,
    label: "空の輪の拒否を BelowMinMembers で返す",
    patch: "m259-decide-empty-rotation-as-below-min.patch",
    pkg: "packages/timer-core",
    tests: ["test/decide.test.ts"],
    note:
      RESERVED_250_259 +
      "#376（PR #392 の 3 巡目）。「最後のドライバーは外れられません。」が出て、状況と食い違う。",
  },
  {
    id: 210,
    label: "evolve が交代のときに直前のドライバーを書かない",
    patch: "m210-evolve-forgets-previous-driver.patch",
    pkg: "packages/timer-core",
    tests: ["test/evolve.test.ts"],
    note: "#374。**対応表より後に足した変異。** 集約が直前のドライバーを持たなければ、ナビは常に出ない。",
  },
  {
    id: 214,
    label: "運転中の人が輪から外れても、直前のドライバーを書き換えない",
    patch: "m214-removal-keeps-stale-previous-driver.patch",
    pkg: "packages/timer-core",
    tests: ["test/evolve.test.ts"],
    note: "#374（PR #396 のレビュー）。**対応表より後に足した変異。** 新しい運転者のナビに 2 つ前の人が出る。",
  },
  {
    id: 218,
    label: "開始が直前のドライバーを null に戻さない",
    patch: "m218-start-keeps-previous-driver.patch",
    pkg: "packages/timer-core",
    tests: ["test/evolve.test.ts"],
    note: "#374（PR #396 のレビュー）。**対応表より後に足した変異。** ロビーの名残の人が、開始直後からナビに出る。",
  },
  {
    id: 290,
    label: "isBreakDue が適格 0/1 席の周回でも休憩を入れる",
    patch: "m290-is-break-due-ignores-single-seat.patch",
    pkg: "packages/timer-core",
    tests: ["test/break-policy.test.ts"],
    note: "#402。**対応表より後に足した変異。** 席が 1 つ以下だと閾値が 0 席ぶんになり、交代のたびに休憩に入る。",
  },
  {
    id: 291,
    label: "知らせるだけの基準を常に baseline にする（知らせ直しを間隔まで待たない）",
    patch: "m291-suggest-uses-baseline.patch",
    pkg: "packages/timer-core",
    tests: ["test/break-policy.test.ts"],
    note: "#402。**対応表より後に足した変異。** 知らせたあとも毎回の交代で知らせ直す。",
  },
  {
    id: 292,
    label: "休憩中の拒否から driver.assign を外す",
    patch: "m292-decide-allows-assign-on-break.patch",
    pkg: "packages/timer-core",
    tests: ["test/decide-v3.test.ts"],
    note: "#402。**対応表より後に足した変異。** 休憩中に担当の指定で時計が走り出す。",
  },
  {
    id: 293,
    label: "完成・中断で時計を止めない",
    patch: "m293-session-ended-keeps-clock-running.patch",
    pkg: "packages/timer-core",
    tests: ["test/evolve.test.ts"],
    note: "#402。**対応表より後に足した変異。** 完成・中断のあとも時計が走り、自動交代が予約される。",
  },
  {
    id: 930,
    label: "代理の参加者を足す上限の判定を rotation.length >= MAX_MEMBERS → > にする（上限ちょうどの人数でも足せてしまう）",
    patch: "m930-timer-core-addproxy-limit-off-by-one.patch",
    pkg: "packages/timer-core",
    tests: ["test/bounds.properties.test.ts"],
    note: RESERVED_930_934 + " " + "#522。上限ちょうど（10 人）の輪にもう 1 人入り、11 人になる。上限の検査を丸ごと外す変異も同じテストが落とす（代表は 1 つずれの形）。",
  },
  {
    id: 931,
    label: "席の移動で、運転手より前の席を運転手の席ちょうどへ動かす判断を toIndex >= currentIndex → > にする（運転手の位置がずれない）",
    patch: "m931-timer-core-move-driver-lands-on-seat-forward.patch",
    pkg: "packages/timer-core",
    tests: ["test/bounds.properties.test.ts"],
    note: RESERVED_930_934 + " " + "#522。運転手より前の席を運転手の席へ動かすと、運転手が 1 つ前へずれるのに currentIndex が追わず、別の人の番になる。",
  },
  {
    id: 932,
    label: "席の移動で、運転手より後ろの席を運転手の席ちょうどへ動かす判断を toIndex <= currentIndex → < にする（運転手の位置がずれない）",
    patch: "m932-timer-core-move-driver-lands-on-seat-backward.patch",
    pkg: "packages/timer-core",
    tests: ["test/bounds.properties.test.ts"],
    note: RESERVED_930_934 + " " + "#522。運転手より後ろの席を運転手の席へ動かすと、運転手が 1 つ後ろへずれるのに currentIndex が追わず、別の人の番になる。",
  },
  {
    id: 933,
    label: "周回での休憩の判定を totalSwitches - base.switches → totalSwitches + base.switches にする（基準が 0 でないと狂う）",
    patch: "m933-timer-core-break-rounds-adds-baseline.patch",
    pkg: "packages/timer-core",
    tests: ["test/bounds.properties.test.ts"],
    note: RESERVED_930_934 + " " + "#522。休憩のあと（基準の交代回数が 0 でない）に、次の休憩が早く来すぎる。",
  },
  {
    id: 934,
    label: "稼働経過時間の時計のずれを now + clockOffset → now - clockOffset にする（ずれの符号が逆）",
    patch: "m934-timer-core-elapsed-clock-offset-sign.patch",
    pkg: "packages/timer-core",
    tests: ["test/bounds.properties.test.ts"],
    note: RESERVED_930_934 + " " + "#522。クライアントの時計がずれているとき、稼働時間の表示と休憩の判定がずれの向きと逆に狂う。",
  },
  {
    id: 965,
    label: "メンバー追加の上限の検査を rotation.length >= MAX_MEMBERS → > にする（上限ちょうどの 10 人の輪にも足せて 11 人になる）",
    patch: "m965-timer-core-member-add-limit-gt.patch",
    pkg: "packages/timer-core",
    tests: ["test/bounds.properties.test.ts"],
    note: RESERVED_965_969 + " " + "#534。メンバー追加（member.add）の 1 つずれ。上限（10 人）の輪にさらに足せて 11 人になる。上限の検査を丸ごと外す・`>= MAX + 1` は、席が MAX を超えない不変条件（test/properties.test.ts:129）の下で同じ振る舞いなので宣言しない（代表は 1 つずれの形）。",
  },
  {
    id: 966,
    label: "メンバー追加の上限の検査を >= MAX_MEMBERS → >= MAX_MEMBERS - 1 にする（上限の 1 つ手前の 9 人の輪に足せない）",
    patch: "m966-timer-core-member-add-limit-minus-one.patch",
    pkg: "packages/timer-core",
    tests: ["test/bounds.properties.test.ts"],
    note: RESERVED_965_969 + " " + "#534。メンバー追加の上限が 1 人少なく、9 人の輪に足せない。既存の「10人超過はエラー」では生き残る形。",
  },
  {
    id: 967,
    label: "メンバー追加の上限の数え方を、席の数 → member の席だけ（代理を数えない）にする（代理を混ぜた満員の輪にも足せる）",
    patch: "m967-timer-core-member-add-limit-counts-members-only.patch",
    pkg: "packages/timer-core",
    tests: ["test/bounds.properties.test.ts"],
    note: RESERVED_965_969 + " " + "#534のレビュー。代理の席が上限に数えられず、member 9 人＋代理 1 人の輪にも足せて 11 席になる。",
  },
  {
    id: 968,
    label: "メンバー追加で、上限の判定を重複（DuplicateName）の判定より先に行う（満員の輪に既にいる ID の送り直しが上限の誤りになる）",
    patch: "m968-timer-core-member-add-limit-before-duplicate.patch",
    pkg: "packages/timer-core",
    tests: ["test/bounds.properties.test.ts"],
    note: RESERVED_965_969 + " " + "#534のレビュー。満員の輪で送り直し（既にいる ID）が重複の誤りでなく上限の誤りになり、再送の吸収の合図が変わる。",
  },
  {
    id: 969,
    label: "メンバー追加が上限で断るときのエラーの limit を MAX_MEMBERS → MAX_MEMBERS - 1 にする（種類は同じで上限の値だけが狂う）",
    patch: "m969-timer-core-member-add-limit-value.patch",
    pkg: "packages/timer-core",
    tests: ["test/bounds.properties.test.ts"],
    note: RESERVED_965_969 + " " + "#534のレビュー。上限で断られたときに画面へ伝わる上限の人数が実際とずれる（エラーの種類だけを見るテストでは気づけない）。",
  },
  {
    id: 980,
    label: "メンバー追加の上限の数え方を、席の数 → 一時離脱でない席（eligible）だけにする（離脱中の人がいる満員の輪にも足せる）",
    patch: "m980-timer-core-member-add-limit-counts-eligible-only.patch",
    pkg: "packages/timer-core",
    tests: ["test/bounds.properties.test.ts"],
    note: RESERVED_980_984 + " " + "#534のレビュー。一時離脱中の人が席を持つのに上限に数えられず、10 席の輪にも足せて 11 席になる。",
  },
  {
    id: 981,
    label: "メンバー追加の上限の数え方を、席の数 → member の席と一時離脱でない席だけにする（離脱中の代理の席を数えず、満員の輪にも足せる）",
    patch: "m981-timer-core-member-add-limit-skips-away-proxy.patch",
    pkg: "packages/timer-core",
    tests: ["test/bounds.properties.test.ts"],
    note: RESERVED_980_984 + " " + "#534のレビュー。一時離脱中の代理が席を持つのに上限に数えられず、10 席の輪にも足せて 11 席になる。",
  },
  {
    id: 1770,
    label: "wire の参加者の presence から idle を落とす（ドメインより狭くする）",
    patch: "m1770-wire-presence-drops-idle.patch",
    pkg: "packages/timer-core",
    tests: ["test/schemas.test.ts"],
    note: RESERVED_1760_1779 + " " + "#596。wire はドメインより広く idle を受ける（古い送り手の snapshot を壊さない）。値域がドメインで狭いので型検査では気づけない。",
  },
  {
    id: 2830,
    label: "ランダム交代の抽選が、いまの運転者を候補から外さない",
    patch: "m2830-random-rotation-picks-current-driver.patch",
    pkg: "packages/timer-core",
    tests: ["test/random-rotation.test.ts"],
    note: RESERVED_2830_2879 + " " + "#660。同じ人が続けて運転者になる（交代しても運転者が変わらない）。",
  },
  {
    id: 2831,
    label: "ランダム交代の抽選が、適格でない席（一時離脱・切断・見学）を候補から外さない",
    patch: "m2831-random-rotation-picks-ineligible.patch",
    pkg: "packages/timer-core",
    tests: ["test/random-rotation.test.ts"],
    note: RESERVED_2830_2879 + " " + "#660。席を外した人に運転が回る。",
  },
  {
    id: 2832,
    label: "ランダム交代の抽選が、この周で運転した人を見ずに引く順の先頭を選ぶ",
    patch: "m2832-random-rotation-ignores-drove.patch",
    pkg: "packages/timer-core",
    tests: ["test/random-rotation.test.ts"],
    note: RESERVED_2830_2879 + " " + "#660。1 周のうちに全員へ回らず、同じ人が何度も当たる。",
  },
  {
    id: 2833,
    label: "適格な全員が運転し終えても、ランダム交代の周を始め直さない（運転した人を足し続ける）",
    patch: "m2833-random-rotation-never-starts-new-round.patch",
    pkg: "packages/timer-core",
    tests: ["test/random-rotation.test.ts"],
    note: RESERVED_2830_2879 + " " + "#660。2 周目から「まだ運転していない人」が居なくなり、担当回数が偏る。",
  },
  {
    id: 2834,
    label: "ランダム交代の抽選が、引く順に居ない席（作り直したあとに入った人）を候補に入れない",
    patch: "m2834-random-rotation-drops-seats-outside-order.patch",
    pkg: "packages/timer-core",
    tests: ["test/random-rotation.test.ts"],
    note: RESERVED_2830_2879 + " " + "#660。途中で入った人に、次の交代まで番が回らない。ほかに適格な人が居なければ交代が止まる。",
  },
  {
    id: 2835,
    label: "ランダム交代の交代で、サーバーが渡した順列を使わず引く順を作り直さない",
    patch: "m2835-random-rotation-switch-keeps-old-order.patch",
    pkg: "packages/timer-core",
    tests: ["test/random-rotation.test.ts"],
    note: RESERVED_2830_2879 + " " + "#660。毎周が同じ並びになり、順番が固まる。",
  },
  {
    id: 2836,
    label: "ランダム交代の SWITCH が、順列でない randomOrder を断らない",
    patch: "m2836-random-rotation-switch-accepts-non-permutation.patch",
    pkg: "packages/timer-core",
    tests: ["test/random-rotation.test.ts"],
    note: RESERVED_2830_2879 + " " + "#660。乱数の契約違反を黙って通す（引く順が作り直されないまま進む）。",
  },
  {
    id: 2837,
    label: "指名（driver.assign）を交代と同じに扱い、運転し終えた人の指名で周を始め直す",
    patch: "m2837-random-rotation-assign-restarts-round.patch",
    pkg: "packages/timer-core",
    tests: ["test/random-rotation.test.ts"],
    note: RESERVED_2830_2879 + " " + "#660。指名のたびに周が切れ、まだ運転していない人が後回しになる。",
  },
  {
    id: 2838,
    label: "既にランダム交代でも、設定でランダムが選ばれるたびに袋を作り直す",
    patch: "m2838-random-rotation-config-redraws-when-already-random.patch",
    pkg: "packages/timer-core",
    tests: ["test/random-rotation.test.ts"],
    note: RESERVED_2830_2879 + " " + "#660。周の途中の「運転した人」が消える。",
  },
  {
    id: 2839,
    label: "設定を輪の順へ戻しても、集約のランダム交代の袋を捨てない",
    patch: "m2839-random-rotation-config-order-keeps-bag.patch",
    pkg: "packages/timer-core",
    tests: ["test/random-rotation.test.ts"],
    note: RESERVED_2830_2879 + " " + "#660。画面は輪の順と出すのに、交代はランダムのまま続く。",
  },
  {
    id: 2840,
    label: "ランダム交代の開始で、引く順を作らず運転した人も始め直さない",
    patch: "m2840-random-rotation-start-keeps-stale-bag.patch",
    pkg: "packages/timer-core",
    tests: ["test/random-rotation.test.ts"],
    note: RESERVED_2830_2879 + " " + "#660。ロビーで入った人が引く順に居らず、最初の周が輪の順になる。",
  },
  {
    id: 2841,
    label: "ランダム交代で運転中の人を外したとき、繰り上がった人をこの周で運転した人に足さない",
    patch: "m2841-random-rotation-removal-does-not-mark-driver.patch",
    pkg: "packages/timer-core",
    tests: ["test/random-rotation.test.ts"],
    note: RESERVED_2830_2879 + " " + "#660。繰り上がった人が同じ周でもう一度当たる。",
  },
  {
    id: 2842,
    label: "輪の順の集約に袋を載せたイベントが届くと、ランダム交代に変わる",
    patch: "m2842-random-rotation-event-turns-order-mode-random.patch",
    pkg: "packages/timer-core",
    tests: ["test/random-rotation.test.ts"],
    note: RESERVED_2830_2879 + " " + "#660。モードを変えるのは設定（ConfigSet）だけ、が崩れる。",
  },
  {
    id: 2843,
    label: "リセットでランダム交代の袋を捨て、輪の順に戻す",
    patch: "m2843-random-rotation-reset-drops-mode.patch",
    pkg: "packages/timer-core",
    tests: ["test/random-rotation.test.ts"],
    note: RESERVED_2830_2879 + " " + "#660。2 回目のセッション（リセットで始まる）が、設定はランダムのまま輪の順で回る。",
  },
  {
    id: 2855,
    label: "ランダム交代で運転中の人を外し、位置で次の席へ繰り上げたとき、その人をこの周で運転した人に足さない",
    patch: "m2855-random-rotation-positional-removal-does-not-mark-driver.patch",
    pkg: "packages/timer-core",
    tests: ["test/random-rotation.test.ts"],
    note: RESERVED_2830_2879 + " " + "#660 のレビュー。ほかの全員が不適格のときに繰り上がった人が、全員が戻ったあと同じ周でもう一度当たる。",
  },
  {
    id: 2856,
    label: "wire の設定のスキーマから rotationMode を落とす",
    patch: "m2856-random-rotation-schema-drops-mode.patch",
    pkg: "packages/timer-core",
    tests: ["test/schemas.test.ts"],
    note: RESERVED_2830_2879 + " " + "#660 のレビュー。サーバーが項目を捨て、画面からランダム交代を入れられなくなる。",
  },
  {
    id: 2859,
    label: "運転者が替わらない交代のイベントでも、イベントの袋を集約へ写す",
    patch: "m2859-random-rotation-noop-switch-advances-bag.patch",
    pkg: "packages/timer-core",
    tests: ["test/random-rotation.test.ts"],
    note: RESERVED_2830_2879 + " " + "#660 のレビュー。交代していないのに「運転した人」が進む（decide はこの形を出さない。evolve 単体の守り）。",
  },
  {
    id: 2860,
    label: "席が外れなかった MemberRemoved（範囲外の添字）でも、イベントの袋を集約へ写す",
    patch: "m2860-random-rotation-ignored-removal-advances-bag.patch",
    pkg: "packages/timer-core",
    tests: ["test/random-rotation.test.ts"],
    note: RESERVED_2830_2879 + " " + "#660 のレビュー。無視するイベントが袋だけを変える（evolve 単体の守り）。",
  },
  {
    id: 2861,
    label: "指名（driver.assign）された人を、この周で運転した人に足さない",
    patch: "m2861-random-rotation-assign-does-not-mark-driver.patch",
    pkg: "packages/timer-core",
    tests: ["test/random-rotation.test.ts"],
    note: RESERVED_2830_2879 + " " + "#660 の 2 巡目のレビュー。指名で運転した人が、同じ周でもう一度当たる。",
  },
  {
    id: 2862,
    label: "運転中の人を外して位置で繰り上げたとき、繰り上がった人が運転し終えていると周を始め直す",
    patch: "m2862-random-rotation-positional-removal-restarts-round.patch",
    pkg: "packages/timer-core",
    tests: ["test/random-rotation.test.ts"],
    note: RESERVED_2830_2879 + " " + "#660 の 2 巡目のレビュー。袋から引いていないのに周が切れ、まだ運転していない人が後回しになる。",
  },
  {
    id: 2863,
    label: "ランダム交代のリセットで、先頭の席でなくリセット前の運転者を「運転した人」にする",
    patch: "m2863-random-rotation-reset-marks-old-driver.patch",
    pkg: "packages/timer-core",
    tests: ["test/random-rotation.test.ts"],
    note: RESERVED_2830_2879 + " " + "#660 の 2 巡目のレビュー。リセット後の運転者（先頭）が同じ周でもう一度当たり、前の運転者に回らない。",
  },
  {
    id: 2864,
    label: "ランダム交代のセッション中に運転中の人を外したとき、袋でなく輪の順で次の担当を選ぶ",
    patch: "m2864-random-rotation-removal-walks-ring.patch",
    pkg: "packages/timer-core",
    tests: ["test/random-rotation.test.ts"],
    note: RESERVED_2830_2879 + " " + "#660 の 2 巡目のレビュー。運転者が抜けると、予告と違う人（輪の隣）が運転者になる。",
  },
  {
    id: 2865,
    label: "開始前（ロビー）に先頭の席を外したときも、ランダム交代の袋から次の席を引く",
    patch: "m2865-random-rotation-lobby-removal-draws-from-bag.patch",
    pkg: "packages/timer-core",
    tests: ["test/random-rotation.test.ts"],
    note: RESERVED_2830_2879 + " " + "#660 の 2 巡目のレビュー。開始の運転者が輪の途中の席になり、画面が最初の開始をリセットで送る（知らせが 1 つ余計に出る）。",
  },
  {
    id: 2866,
    label: "運転中の人を外すとき袋を見るかを、始まっているかでなく時計が走っているかで分ける",
    patch: "m2866-random-rotation-stopped-clock-removal-walks-ring.patch",
    pkg: "packages/timer-core",
    tests: ["test/random-rotation.test.ts"],
    note: RESERVED_2830_2879 + " " + "#660 の 3 巡目のレビュー。一時停止中・休憩中に運転者が抜けると、予告と違う人（輪の隣）が運転者になる。",
  },
  {
    id: 2867,
    label: "「セッションが始まっているか」が、走行中を見ない",
    patch: "m2867-session-started-ignores-running.patch",
    pkg: "packages/timer-core",
    tests: ["test/random-rotation.test.ts"],
    note: RESERVED_2830_2879 + " " + "#660 の 4 巡目のレビュー。開始の直後に運転者が抜けると、ランダム交代でも輪の隣が運転者になる（予告と食い違う）。",
  },
  {
    id: 2868,
    label: "「セッションが始まっているか」が、一時停止中を見ない",
    patch: "m2868-session-started-ignores-paused.patch",
    pkg: "packages/timer-core",
    tests: ["test/random-rotation.test.ts"],
    note: RESERVED_2830_2879 + " " + "#660 の 4 巡目のレビュー。稼働の累計が 0 のまま一時停止した間に運転者が抜けると、予告と違う人が運転者になる。",
  },
  {
    id: 2869,
    label: "「セッションが始まっているか」が、休憩中を見ない",
    patch: "m2869-session-started-ignores-break.patch",
    pkg: "packages/timer-core",
    tests: ["test/random-rotation.test.ts"],
    note: RESERVED_2830_2879 + " " + "#660 の 4 巡目のレビュー。稼働の累計が 0 のまま休憩に入った間に運転者が抜けると、予告と違う人が運転者になる。",
  },
  {
    id: 2870,
    label: "「セッションが始まっているか」が、稼働の累計を見ない",
    patch: "m2870-session-started-ignores-elapsed.patch",
    pkg: "packages/timer-core",
    tests: ["test/random-rotation.test.ts"],
    note: RESERVED_2830_2879 + " " + "#660 の 4 巡目のレビュー。完成のあとロビーへ戻った間に運転中の席を外すと、袋の予告と違う席が先頭になる。",
  },
  {
    id: 4150,
    label: "overtimeSeconds の max(0, …) を外す（時間切れの前に負の過ぎた時間）",
    patch: "m4150-overtime-seconds-no-floor.patch",
    pkg: "packages/timer-core",
    tests: ["test/extension-policy.test.ts"],
    note: RESERVED_4150_4189 + " " + "#742。時間切れの前に過ぎた時間が負になり、画面の「時間を過ぎています」が早く出る・合計が減る。",
  },
  {
    id: 4151,
    label: "switchesAtTimeUp が「交代を待つ」でも真を返す",
    patch: "m4151-switches-at-time-up-always.patch",
    pkg: "packages/timer-core",
    tests: ["test/extension-policy.test.ts"],
    note: RESERVED_4150_4189 + " " + "#742。「交代を待つ」でも時間切れで自動交代の予約が残り、待たずに交代する（同期サーバーの試験も守る）。",
  },
  {
    id: 4152,
    label: "isValidExtensionPolicy が 1 回に足す分の範囲を見ない",
    patch: "m4152-extension-policy-minutes-unchecked.patch",
    pkg: "packages/timer-core",
    tests: ["test/extension-policy.test.ts"],
    note: RESERVED_4150_4189 + " " + "#742。範囲の外の長さ（0 分・4 分・小数）が設定に通り、足す操作が 0 秒や長すぎる時間になる。",
  },
  {
    id: 4175,
    label: "設定のスキーマから extension を落とす",
    patch: "m4175-config-schema-drops-extension.patch",
    pkg: "packages/timer-core",
    tests: ["test/schemas.test.ts"],
    note: RESERVED_4150_4189 + " " + "#742。ロビーで選んだルールが境界で捨てられ、全員が「自由に足す」のまま始まる。",
  },
  {
    id: 4176,
    label: "時間切れのルールのスキーマの v.check（長さ・回数の範囲）を外す",
    patch: "m4176-extension-schema-no-check.patch",
    pkg: "packages/timer-core",
    tests: ["test/schemas.test.ts"],
    note: RESERVED_4150_4189 + " " + "#742。room.create は decide を通らないので、範囲の外の長さ・回数が設定に入る。",
  },
  {
    id: 4153,
    label: "initialAggregate が設定の時間切れのルールを集約へ写さない",
    patch: "m4153-initial-aggregate-drops-policy.patch",
    pkg: "packages/timer-core",
    tests: ["test/extension-state.test.ts"],
    note: RESERVED_4150_4189 + " " + "#742。ルームを作るとき選んだルールが集約に届かず、全員が「自由に足す」のまま始まる。",
  },
  {
    id: 4178,
    label: "完成記録のスキーマから extension を落とす",
    patch: "m4178-record-schema-drops-extension.patch",
    pkg: "packages/timer-core",
    tests: ["test/schemas.test.ts"],
    note: RESERVED_4150_4189 + " " + "#742。足した回数・合計が記録の境界で捨てられ、まとめに出ない。",
  },
  {
    id: 4154,
    label: "回数を決めて足すの上限の比較が 1 つずれる（>= → >）",
    patch: "m4154-extend-limit-off-by-one.patch",
    pkg: "packages/timer-core",
    tests: ["test/extension.test.ts"],
    note: RESERVED_4150_4189 + " " + "#742。決めた回数より 1 回多く足せてしまう。",
  },
  {
    id: 4155,
    label: "「足さない」でも時間を足せる",
    patch: "m4155-forbid-allows-extend.patch",
    pkg: "packages/timer-core",
    tests: ["test/extension.test.ts"],
    note: RESERVED_4150_4189 + " " + "#742。足さないと決めたチームで時間が延びる。",
  },
  {
    id: 4156,
    label: "「交代を待つ」でも時間を足せる",
    patch: "m4156-wait-allows-extend.patch",
    pkg: "packages/timer-core",
    tests: ["test/extension.test.ts"],
    note: RESERVED_4150_4189 + " " + "#742。交代を待つチームで時間を足す操作が通る。",
  },
  {
    id: 4157,
    label: "時間を足す命令が、指す運転者（driverId）を見ない",
    patch: "m4157-extend-ignores-driver-id.patch",
    pkg: "packages/timer-core",
    tests: ["test/extension.test.ts"],
    note: RESERVED_4150_4189 + " " + "#742。行き違いで次の人の番を延ばす（断られず、イベントも無視されて「通ったのに延びない」）。",
  },
  {
    id: 4158,
    label: "休憩中の拒否の一覧から session.extend を外す",
    patch: "m4158-break-guard-omits-extend.patch",
    pkg: "packages/timer-core",
    tests: ["test/extension.test.ts"],
    note: RESERVED_4150_4189 + " " + "#742。休憩中に足す操作が OnBreak でなく別の理由で断られる（文言が変わる）。",
  },
  {
    id: 4159,
    label: "開始前・完成のあとの時間を足す命令を断らない",
    patch: "m4159-extend-allowed-before-start.patch",
    pkg: "packages/timer-core",
    tests: ["test/extension.test.ts"],
    note: RESERVED_4150_4189 + " " + "#742。走っていない時計に足すイベントが出て、回数だけが増える。",
  },
  {
    id: 4160,
    label: "走行中に足すとき、アンカーを置き直さずいまの残りに足した値を書く",
    patch: "m4160-extend-keeps-old-anchor.patch",
    pkg: "packages/timer-core",
    tests: ["test/extension.test.ts"],
    note: RESERVED_4150_4189 + " " + "#742。アンカーからの経過が二重に引かれ、足した直後に残りが 0 になる。",
  },
  {
    id: 4161,
    label: "時間を足すと稼働の累計（accumulatedElapsedMs）を確定させる",
    patch: "m4161-extend-settles-elapsed.patch",
    pkg: "packages/timer-core",
    tests: ["test/extension.test.ts"],
    note: RESERVED_4150_4189 + " " + "#742。足すたびに稼働の累計が二重に増え、休憩の条件・完成記録の所要時間が狂う。",
  },
  {
    id: 4162,
    label: "交代で、この番の足した回数（usedThisTurn）を戻さない",
    patch: "m4162-switch-keeps-used-this-turn.patch",
    pkg: "packages/timer-core",
    tests: ["test/extension.test.ts"],
    note: RESERVED_4150_4189 + " " + "#742。前の人の足した回数が次の人の番に残り、「この番であと何回」が減ったまま始まる。",
  },
  {
    id: 4163,
    label: "運転中の人を外しても、この番の足した回数を戻さない",
    patch: "m4163-remove-driver-keeps-used-this-turn.patch",
    pkg: "packages/timer-core",
    tests: ["test/extension.test.ts"],
    note: RESERVED_4150_4189 + " " + "#742。外した人の足した回数が、次の運転者の番に残る。",
  },
];
