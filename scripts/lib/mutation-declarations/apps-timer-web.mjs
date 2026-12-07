/**
 * 変異の宣言のうち、置き場（`pkg`）が `apps/timer-web` のもの（#723 で `scripts/lib/mutation-declarations.mjs` から pkg ごとに割った）。
 *
 * 項目の意味と足し方は、入口 `scripts/lib/mutation-declarations.mjs` の冒頭と `docs/guides/procedures/mutations.md`。
 * 足すときは、この配列の末尾へ。**ID は表全体（全部のファイル）で一意で、詰めない・使い回さない。**
 */
import {
  RESERVED_4380_4439,
  RESERVED_900_909,
  RESERVED_4230_4319,
  RESERVED_1260_1269,
  RESERVED_1220_1229,
  RESERVED_1200_1209,
  RESERVED_1210_1219,
  RESERVED_1250_1259,
  RESERVED_1270_1279,
  RESERVED_1280_1289,
  RESERVED_1340_1349,
  RESERVED_2200_2229,
  RESERVED_3640_3669,
  RESERVED_2830_2879,
  RESERVED_3400_3499,
  RESERVED_2000_2049,
  RESERVED_1420_1429,
  RESERVED_1410_1419,
} from "./reservations.mjs";

const RESERVED_1660_1679 =
  "**対応表より後に足した変異。** 1660〜1679 は #595（#482-6）に割り当てた範囲。";

const RESERVED_3500_3519 =
  "**対応表より後に足した変異。** 3500〜3519 は #705（timer のランダム交代の帯の番号とナビの強調）に割り当てた範囲。";

const RESERVED_4205_4229 =
  "**対応表より後に足した変異。** 4205〜4229 は #742（時間を足すルール）の段 3（timer-web の画面）に割り当てた範囲。";

const RESERVED_1850_1869 =
  "**対応表より後に足した変異。** 1850〜1869 は #595（RosterPanel を責務で分ける）に割り当てた範囲。";

export const PKG_MUTATIONS = [
  {
    id: 55,
    label: "同名の代理追加を理由も出さずにフォームごと畳む（黙って失敗する姿へ戻す）",
    patch: "m55-proxy-duplicate-silent.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/RosterPanel.duplicate-proxy.test.tsx"],
    note:
      "#291。**対応表より後に足した変異。** 拒否そのものは残し、**押した場所に何も残さない**形へ戻す" +
      "（理由を出さず、フォームを閉じ、入力を捨てる）。利用者が実画面で踏んだのはこの姿である ——" +
      "サーバーの `DuplicateName` バナーはページ上端に出ていたが、名簿を下までスクロールした操作地点からは" +
      "**ビューポートの 1075px 上**で、4 秒で自動消去されていた。**「フォームを閉じる処理を共通化した」で" +
      "実際に起こりうる形**にしてあり、判定も早期 return も残るのでコードを読んだだけでは欠陥に見えない。",
  },
  {
    id: 56,
    label: "代理を送った直後に無条件でフォームを畳む（サーバーの返事を待たない）",
    patch: "m56-proxy-closes-before-server-answers.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/RosterPanel.duplicate-proxy.test.tsx"],
    note:
      "#291 の敵対的レビュー。**#291 の最初の修正が実際にこの形だった。** 画面の同名判定は名簿と席しか" +
      "見ておらず、サーバーの `occupants` より狭い。**選択画面に居るだけの人との同名**は実 WS で" +
      "`DuplicateName` が返ることを測ってある（輪が満席・表示名の規約違反も画面には予測できない）。" +
      "畳むとその経路だけで入力ごと消え、**#291 の症状が戻る**。",
  },
  {
    id: 57,
    label: "改名の同名判定から自分自身の除外を落とす（画面がサーバーより厳しくなる）",
    patch: "m57-rename-forgets-to-exclude-self.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/RosterPanel.duplicate-proxy.test.tsx"],
    note:
      "#291 の敵対的レビュー。サーバーは `conflictsWithExisting(residents, displayName, target.participantId)` と" +
      "対象を除外して比べる。落とすと**こちら向きの誤り（画面のほうが厳しい）**になり、" +
      "**保険が無い** —— サーバーが通す操作を画面が拒むので、利用者は正当な操作をできなくなる。",
  },
  {
    id: 58,
    label: "拒否の理由を名簿の変化に追随させない（もう追加できる名前に「まだ駄目」と言う）",
    patch: "m58-rejection-ignores-roster-change.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/RosterPanel.duplicate-proxy.test.tsx"],
    note:
      "#291 の敵対的レビュー。**理由の文言そのものを state に置く素朴な実装は必ずこうなる。**" +
      "正規形を持って描画時にいまの名簿へ尋ねる形にしてあるのはそのためである。",
  },
  {
    id: 59,
    label: "代理が現れたとき入力欄の中身を見ずに畳む（打ちかけの入力が黙って消える）",
    patch: "m59-arrival-discards-retyped-input.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/RosterPanel.duplicate-proxy.test.tsx"],
    note:
      "#291。**対策そのものが持つ欠陥である**（[[countermeasures-carry-the-flaw-they-fix]]）。" +
      "送ったあと返事を待つ間に別の名前を打ち始めていると、あとから届いた名簿で畳んだ拍子に" +
      "**打ちかけの入力が黙って消える** —— #291 が直しているものとまったく同じ形。",
  },
  // id 7（帳簿を持たない snapshot を生成中側へ倒す）は #91 PR 3 で削除した。
  // お題の生成中の帳簿（`Room.problemGeneration`）と timer-web の生成中の表示
  // （`ui/problem-generation.ts`）が実装ごと消えた —— お題はお題ツールが作り、timer は配られた
  // お題を読むだけになった（spec T11）。番号は詰めない —— 過去の記録が id で変異を指しているため。
  {
    id: 8,
    label: "deriveConnectionStatus の sessionLost 分岐を反転",
    patch: "m08-derive-connection-status-invert.patch",
    pkg: "apps/timer-web",
    // ⚠ apps/timer-web/test/ui/connection-status.test.tsx ではない。同名の別ファイルで、
    // そちらは StatusStrip コンポーネントの表示を検証する別物（plan.md 参照）。
    tests: ["test/connection-status.test.ts"],
  },
  {
    id: 9,
    label: "buildNoticeMessage の「あなた」判定を反転",
    patch: "m09-build-notice-message-invert.patch",
    pkg: "apps/timer-web",
    tests: ["test/sync/notice-message.test.ts"],
    note:
      "#276 の呼び名プールの統一（labelPool・敵対的レビュー #276 指摘1）で label() 周辺に" +
      "行が足されて当たらなくなったので当て直した。反転する条件式" +
      "（`participantId === ctx.selfParticipantId` → `!==`）自体は元のパッチと一字一句同じで、" +
      "作る欠陥（実行者が自分なのに「あなた」と出ない／他人なのに「あなた」と出る）も変わらない。",
  },
  {
    id: 16,
    label: "indicatesStaleRoom から room 配下の経路の判定を落とす",
    patch: "m16-stale-frame-room-prefix.patch",
    pkg: "apps/timer-web",
    tests: ["test/sync/stale-frame.test.ts"],
    note:
      "#209 で新設した判定。plan.md の対応表より後に書いたので、そちらには載っていない。" +
      "落とすと壊れた snapshot（room.config.members.0）が「画面を古くしない」側へ回り、" +
      "利用者への表出そのものが消える。",
  },
  {
    id: 17,
    label: "handleRoom から syncStale の解除を落とす",
    patch: "m17-sync-stale-never-cleared.patch",
    pkg: "apps/timer-web",
    tests: ["test/sync/use-timer-sync.test.tsx"],
    note:
      "#209 で新設した解除点。plan.md の対応表より後に書いたので、そちらには載っていない。" +
      "（#595 で解除点は `use-stale-frame-notice.ts` の `onFreshSnapshot` へ移り、パッチはそちらを壊す。label は `handleRoom` のまま）" +
      "落とすと「同期できていません」が一度立ったきり二度と下りない。" +
      "**立てる側だけを変異させても、この欠陥は捕まらない。**",
  },
  {
    id: 34,
    label: "?view=history でも room.join を送る（判定の正本を decideEntry から外す）",
    patch: "m34-history-view-joins-room.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/App.entry.test.tsx"],
    note:
      "#95 S5c（#249）。**レビューで実際に見つかった欠陥である。** 入口の判定を " +
      "`decideEntry` 1 つに寄せる前は、ここが独自に `?room=` だけを見ていた。" +
      "選択画面の「記録を見る」は `?view=history&room=CODE` を作り、開く人は必ず " +
      "そのルームの復帰の組を持っているので、**記録を見るだけのつもりの人が " +
      "`room.join` を送り、他の参加者の名簿に現れた**（在席は接続に紐づく・#95 S4b）。" +
      "変異は当時の実装そのもので、`?view=` が無い経路は変えない —— " +
      "**対照（`?room=` だけなら送る）を持つテストでしか殺せない**。",
  },
  {
    id: 35,
    label: "「新しいセッション」でルームをロビーへ戻さない（phase.set を送らない）",
    patch: "m35-new-session-keeps-celebration.patch",
    pkg: "apps/timer-web",
    tests: ["test/sync/use-timer-sync.test.tsx"],
    note:
      "#95 S5c（C-1）。**実画面で見つけた欠陥である。** 玄関へ送るだけで `celebration` を " +
      "残すと、同じルームへ戻った人は timer を開くたび完了画面に着き、往復のたびに " +
      "端末の完了記録が増え続ける。**poker は使えるのに timer だけ死んだルーム**になる。" +
      "遷移（`redirectTo`）は残すので、**行き先だけを見るテストでは捕まらない** —— " +
      "送るコマンドを見て初めて殺せる。",
  },
  {
    id: 38,
    label: "ルームコードが無くても玄関へ送り返さない（空のコードでルーム扱いにする）",
    patch: "m38-entry-without-code-stays.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/entry.test.ts"],
    note:
      "#95 S5c（R9）。旧入口（`Setup` / `Join`）を撤去した以上、**ルームコードを伴わない " +
      "URL には行き先が無い**。送り返さないと、空のコードのまま入室しようとして " +
      "**名乗る場所の無い画面に取り残される**（撤去前はそこに `Setup` が居た）。" +
      "この段の前提そのものなので、退化を無言で許さないように置く。",
  },
  {
    id: 60,
    label: "room.join の答えを待つ期限を張らない（無言で永久に待つ状態へ戻る）",
    patch: "m60-join-deadline-never-armed.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/App.loading-timeout.test.tsx"],
    note:
      "#292。**対応表より後に足した変異。** 入口の effect が `room.join` を送った直後の" +
      "期限を張らなくなる。切断ならバナーが出るが、**繋がっているのに答えが返らない場合は" +
      "「読み込んでいます…」だけが永久に出続ける** —— #292 が塞いだ欠陥そのものである。",
  },
  {
    id: 61,
    label: "混雑で入室を拒まれたときに期限を畳まない（待てば入れる人を無応答と断じる）",
    patch: "m61-join-deadline-survives-rate-limit.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/App.loading-timeout.test.tsx"],
    note:
      "#292。**対応表より後に足した変異。** `JOIN_RATE_LIMITED` は「待てば入れる」経路で、" +
      "#147 の待ちは回を追うごとに倍になり最大 30 秒＋ばらつき。**期限（10 秒）を必ず追い越す。**" +
      "⚠ **1 回目の拒否だけでは検出できない** —— 入り直しの送信が期限を張り直してしまうため、" +
      "検出には**待ちが期限を追い越す回**まで進める必要がある（テスト側の注記を参照）。",
  },
  {
    id: 62,
    label: "退出が成立したときに期限を畳まない（去った後に行き止まりが出る）",
    patch: "m62-join-deadline-survives-leave.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/App.loading-timeout.test.tsx"],
    note:
      "#292。**対応表より後に足した変異。** `leave-room` は `mode` を `null` に戻すので、" +
      "玄関へ遷移し終えるまでの間この受け皿が出る。畳まないと、抜けたはずの人が最後に" +
      "「ルームの情報を読み込めませんでした」を見る（`cancelJoinRetry` が #147 で塞いだのと同じ型）。",
  },
  {
    id: 63,
    label: "待っている間の接続状態を Loading から落とす（読み込み中に接続が読めなくなる）",
    patch: "m63-loading-hides-connection-state.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/App.loading-timeout.test.tsx", "test/ui/Loading.test.tsx"],
    note:
      "#292 EARS 2。**対応表より後に足した変異。** `StatusStrip` は `mode !== null` の" +
      "ときしか描かれないので、ここを落とすと**ルームの画面が決まる前は接続状態を読む場所が" +
      "どこにも無くなる**。切断と無応答の区別が付かなくなるのが実害である。",
  },
  {
    id: 64,
    label: "snapshot が届いても期限のタイマーを畳まない（印が立ったまま残る）",
    patch: "m64-join-deadline-survives-snapshot.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/App.loading-timeout.test.tsx"],
    note:
      "#292。**対応表より後に足した変異。** ⚠ **画面には何も出ない** —— ルームの画面が" +
      "決まった後は `Loading` が描かれないので、印が立っても誰の目にも触れない。" +
      "「表示が出ないこと」を見るアサーションでは**畳んでも畳まなくても緑になる**ため、" +
      "検出しているのは残っているタイマーの数そのものを測るテストである。",
  },
  {
    id: 65,
    label: "混雑の入り直しを使い切っても待ち続ける（諦めのバナーの下で読み込み中が残る）",
    patch: "m65-join-retry-exhausted-keeps-waiting.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/App.loading-timeout.test.tsx"],
    note:
      "#292 のレビュー。使い切りの枝は**送信せずに `return` する**ので、" +
      "期限を張り直す相手が居ない。印を立てないと、諦めのバナー（`autoDismiss: false`）の下で" +
      "本文が「読み込んでいます…」と言い続け、**次にできることが出ない**。" +
      "⚠ 期限の発火を待つ形では直らない —— **張られていないものは切れない。**",
  },
  {
    id: 66,
    label: "接続状態の初期値を online へ戻す（繋がる前から接続中と断言する）",
    patch: "m66-conn-state-starts-online.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/App.loading-timeout.test.tsx"],
    note:
      "#292 のレビュー。`SyncConnection` が通知するのは `onopen` と `onclose` だけで、" +
      "**確立前は何も来ない**。ソケットが `CONNECTING` のまま滞留する状況（中間装置が " +
      "SYN を落とす・キャプティブポータル）で、行き止まりの横に「接続中」が並ぶ —— " +
      "接続状態を読める場所を足した目的と逆向きになる。",
  },
  {
    id: 67,
    label: "再読み込みを置き換え遷移で代用する（# を持つ URL で効かない）",
    patch: "m67-reload-via-replace.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/App.loading-timeout.test.tsx"],
    note:
      "#292 のレビュー。`location.replace()` はフラグメントだけが違う URL への遷移を" +
      "**同一文書内のスクロール**として扱うため、`#` があると再読み込みが起きない。" +
      "いま timer に `#` を作る経路は無いが、**行き止まりの唯一の主操作がこの一行に乗る。**",
  },
  {
    id: 68,
    label: "入り直しの時刻に復帰の組が無くても待ち続ける（送れないまま読み込み中が残る）",
    patch: "m68-resume-missing-keeps-waiting.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/App.loading-timeout.test.tsx"],
    note:
      "#292 のレビュー。m65 と同じ穴のもう 1 つの枝。**別タブが同じルームの復帰の組を" +
      "捨てた場合**（鍵は `localStorage`・ルームコード別）に成立し、送信が無いので" +
      "期限も張られない。2 つの枝を別の変異にしてあるのは、片方だけ直しても" +
      "もう片方が残るためである。",
  },
  {
    id: 71,
    label: "自分を引けないときの縮退で輪の先頭の席の名前を借りる",
    patch: "m71-self-name-borrows-first-seat.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/App.self-name.test.tsx"],
    note:
      "#294。#294 以前の縮退（当時の出所は `config.members[0]`。値は席の 0 番と同じ）へ" +
      "戻す変異。輪は並べ替えられるので、出るのは自分でも作成者でもない他人である。" +
      "**復帰トークンが拒まれてから新しい participantId が届くまでの窓**で実際に効く。",
  },
  // id 72（端末が完成記録の表示名を席ではなく名簿の並びから引く。#294）は #91 PR 3 で削除した。
  // 端末は完成記録を組み立てなくなり（Task 6）、サーバーが作った記録をそのまま保存する。
  // 同じ性質（記録の表示名は輪の順）を守る場所はサーバーへ移ったので、m109 が引き継ぐ。
  {
    id: 99,
    label: "timer-web の dispatch がお題のフレームを先に見分けない",
    patch: "m99-timer-dispatch-drops-topic-frame.patch",
    pkg: "apps/timer-web",
    tests: ["test/sync/dispatch.test.ts"],
    note:
      "#91 PR 3・spec §5.5・E15。`TopicFrameSchema` で先に見分ける分岐を消す。`topic` フレームが" +
      "timer の契約で落ち、お題が画面に出ないうえ、届くたびに「同期できていません」（#209）が立つ。",
  },
  {
    id: 101,
    label: "端末の旧い記録の problemTitle を読まない",
    patch: "m101-stored-record-ignores-problem-title.patch",
    pkg: "apps/timer-web",
    tests: ["test/records/stored-record.test.ts"],
    note:
      "#91 PR 3・E18。`normalizeStoredRecord` が旧い記録の `problemTitle` を読まず null にする。" +
      "#91 PR 3 より前に端末へ保存した記録が、履歴ですべて「お題なし」に化ける" +
      "（端末の記録には他所に写しが無いので取り返せない）。",
  },
  {
    id: 102,
    label: "履歴の削除ボタンの名前から完了日時を落とす",
    patch: "m102-history-delete-name-without-date.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/History.test.tsx"],
    note:
      "#91 PR 3・E23。お題なしが既定になったので「お題なし」の記録が並びやすく、" +
      "支援技術からどの記録の削除ボタンかを区別できなくなる。",
  },
  {
    id: 103,
    label: "完了へ入ったとき、記録が増えたかを見ずに保存する",
    patch: "m103-intents-persist-without-new-record.patch",
    pkg: "apps/timer-web",
    tests: ["test/sync/snapshot-intents.test.ts"],
    note:
      "#91 PR 3（Task 6）・E17。記録が 1 件でもあれば末尾を保存して「完成」と出す。" +
      "別の人が中断した回でも、押していない端末は前の回の記録をもう一度保存し、" +
      "画面は「完成」と言う（終わり方は記録が増えたかでしか分からない）。",
  },
  {
    id: 104,
    label: "前の snapshot が無くても完了の判定をする",
    patch: "m104-intents-decide-without-prev.patch",
    pkg: "apps/timer-web",
    tests: ["test/sync/snapshot-intents.test.ts"],
    note:
      "#91 PR 3（Task 6）・spec §10。比べる相手が無いのに「前は 0 件」とみなす。" +
      "再読込や完了の後に入ってきた端末が、その回に居なかった人の端末にも記録を保存し、" +
      "終わり方を決めてしまう。",
  },
  {
    id: 118,
    label: "design-tokens.test の ALLOW に使われない項目が残る",
    patch: "m118-design-tokens-unused-allow.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/design-tokens.test.ts"],
    note:
      "#321 PR 1・設計正本 D10。生の色を直した後に例外だけが残ると、同じ場所に生の色を書き戻しても通る。",
  },
  {
    id: 130,
    label: "まとめの器を部屋の器から外す（完了の瞬間に帯ごと幅が跳ねる）",
    patch: "m130-timer-summary-page-prose.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/App.page-tier.test.tsx"],
    note: "#352・設計 D1。まとめはロビー・セッションと同じ部屋の段階。器を変えると、上のステータスの帯ごと 1536px から 640px へ縮む。",
  },
  {
    id: 131,
    label: "器の既定の枝を wide にする（読み込み中まで 96rem になる）",
    patch: "m131-timer-default-page-wide.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/App.page-tier.test.tsx"],
    note: "#352・設計 D1。「全部 wide にすれば跳ねない」という直し方を止める。読み込み中と行き先の無い URL の画面は読む画面の段のまま。",
  },
  {
    id: 212,
    label: "ナビが直前のドライバーの席の飛ばされる状態を見ない",
    patch: "m212-navigator-ignores-skip-state.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/session-view.test.ts"],
    note: "#374。**対応表より後に足した変異。** 運転した後に見送り・切断した人（ナビを務められない人）をナビに出す。",
  },
  {
    id: 213,
    label: "ナビを輪の上の 1 つ前の席へ戻す",
    patch: "m213-navigator-is-seat-before-current.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/session-view.test.ts", "test/ui/Session.derived.test.tsx"],
    note: "#374。**対応表より後に足した変異。** 欠陥そのもの —— 飛ばされた席の人（運転していない人）をナビに出す。",
  },
  {
    id: 216,
    label: "不在（away）でもナビを隠す",
    patch: "m216-navigator-hides-on-away.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/session-view.test.ts"],
    note: "#374（PR #396 のレビュー）。**対応表より後に足した変異。** timer のタブを切り替えるたびに全員の画面でナビが点滅する。",
  },
  {
    id: 296,
    label: "休憩に入る交代の全画面の知らせを抑えない",
    patch: "m296-switch-alert-ignores-suppressed.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/Session.break.test.tsx"],
    note: "#402。**対応表より後に足した変異。** 休憩の知らせと全画面の知らせが二重に出る。",
  },
  {
    id: 487,
    label: "timer のセッションで見出しに compact を渡さない",
    patch: "m487-timer-session-not-compact.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/App.room-header.test.tsx"],
    note: "#447 段 2。見出しが通常の高さになり、390×844 で計器が下端の帯に潜る。",
  },
  {
    id: 488,
    label: "timer の完了の画面で見出しを描かない",
    patch: "m488-timer-header-hidden-on-celebration.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/App.room-header.test.tsx"],
    note: "#447 段 2。帯から戻るリンクを外したので、完了の画面からルームの選択画面へ戻る道が無くなる。",
  },
  {
    id: 489,
    label: "timer の休憩中に見出しを包む要素の inert を外す",
    patch: "m489-timer-header-not-inert-on-break.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/App.room-header.test.tsx"],
    note: "#447 段 2。休憩の覆いの裏の戻るリンクと「仲間を招く」に Tab で入れ、覆いから抜け出せる。",
  },
  {
    id: 490,
    label: "timer でルームを失っても見出しを描く",
    patch: "m490-timer-header-after-room-lost.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/App.room-header.test.tsx"],
    note: "#447 段 2。失ったルームの招待（コード・URL・QR）を配れてしまい、描かない帯とも食い違う。",
  },
  {
    id: 491,
    label: "timer の見出しの戻る先を /（ルームを付けない）にする",
    patch: "m491-timer-back-link-to-root.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/App.room-header.test.tsx"],
    note: "#447 段 2。ルームの選択画面ではなく玄関の入口へ戻され、ルームを離れる（m477 の、timer の配線の側）。",
  },
  {
    id: 900,
    label: "timer-web の vitest 設定が、vi.fn() の呼び出しの記録をテストごとに消さない（clearMocks を外す）",
    patch: "m900-timer-web-clear-mocks-removed.patch",
    pkg: "apps/timer-web",
    tests: ["test/config/mock-isolation.test.ts"],
    note: RESERVED_900_909 + " " + "#499。vi.mock の工場の vi.fn() の記録が次のテストへ漏れ、ランダムな順で App.session-lost などが落ちる。このテストは記録をファイルの読み込み時（テストより前）に作り、各テストの前に消えていることを見る。テスト同士の順に頼らないので、ランダムな順でも -t で 1 本だけ流しても検出される。",
  },
  {
    id: 1206,
    label: "timer の `SectionHeader` から `.ui-section-head` を外す",
    patch: "m1206-timer-section-header-not-part.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/section-head-parts.test.tsx"],
    note: RESERVED_1200_1209 + " " + "#553。timer の見出しの行の横の間が 3px に戻る（一覧 #33 の再発）。",
  },
  {
    id: 1207,
    label: "timer の名簿の「ランダム」を見出しの行の外へ出す",
    patch: "m1207-timer-shuffle-outside-header.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/RosterPanel.shuffle-in-header.test.tsx"],
    note: RESERVED_1200_1209 + " " + "#553。「ランダム」がどの一覧に効く操作か読めない位置（見出しの外）に戻る（一覧 #6 の再発）。",
  },
  {
    id: 1209,
    label: "timer の見出しの行の操作の塊を右寄せ（flex-end）に戻す",
    patch: "m1209-timer-head-actions-right-aligned.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/spacing-css.test.ts"],
    note: RESERVED_1200_1209 + " " + "#553。折り返したときに操作が見出しから離れて右寄せで下の行に落ち、どの見出しに効くか読めない（レビュー指摘）。",
  },
  {
    id: 1218,
    label: "timer の名簿の「ランダム」を ShuffleButton でなくボタンの写しにする",
    patch: "m1218-roster-own-shuffle-button.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/RosterPanel.shuffle-in-header.test.tsx"],
    note: RESERVED_1210_1219 + " " + "#553。ロビーと名簿で「ランダム」のボタンが別々に書かれ、片方だけ直って見た目がずれる。",
  },
  {
    id: 1250,
    label: "timer の `SectionHeader` から `--beside` の修飾を外す",
    patch: "m1250-timer-section-header-not-beside.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/section-head-parts.test.tsx"],
    note: RESERVED_1250_1259 + " " + "#553。広い幅（ロビー 768・ルームのタブ 1024）で「ランダム」が見出しから行の反対の端まで 400〜580px 離れる。",
  },
  {
    id: 1251,
    label: "timer の名簿の見出しの行から `beside` を外す",
    patch: "m1251-timer-roster-not-beside.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/section-head-parts.test.tsx"],
    note: RESERVED_1250_1259 + " " + "#553。名簿の見出しの行が部品の両端寄せに戻り、操作が見出しから離れる。",
  },
  {
    id: 1271,
    label: "timer のロビーが ShuffleButton に輪の人数を渡さない（常に 0 人）",
    patch: "m1271-lobby-shuffle-button-without-rotation.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/Lobby.rotation.test.tsx"],
    note: RESERVED_1270_1279 + " " + "#553。ロビーで「ランダム」が 2 人以上でも出なくなる（出す条件は ShuffleButton の 1 か所が持つので、人数を渡し忘れると消える）。",
  },
  {
    id: 1272,
    label: "timer の `ShuffleButton` のアイコンから `session-action-icon` のクラスを外す",
    patch: "m1272-timer-shuffle-button-icon-class-removed.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/section-head-parts.test.tsx"],
    note: RESERVED_1270_1279 + " " + "#553。「ランダム」のアイコンの大きさ（1rem）が当たらなくなる（セッションの操作ボタンと同じクラスを使う形に 9 回目で寄せたあとの作り直し）。E2E の `spacing.spec.ts`（アイコンは 16px 角）でも赤になる。",
  },
  {
    id: 1276,
    label: "`ShuffleButton` の出す条件を 2 人以上から 1 人以上にする",
    patch: "m1276-shuffle-button-shown-for-one.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/Session.shuffle.test.tsx"],
    note: RESERVED_1270_1279 + " " + "#553。1 人の輪でも「ランダム」が出る（並べ替える意味が無い）。ロビーと名簿が同じ条件（ShuffleButton の 1 か所）を使う。",
  },
  {
    id: 1273,
    label: "timer の共有メモの `.shared-memo-lead` を縮められない形（main の形）に戻す",
    patch: "m1273-timer-shared-memo-lead-no-shrink.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/spacing-css.test.ts"],
    note: RESERVED_1270_1279 + " " + "#553。22rem の脇（1280 以上）で「編集」が見出しの下の行へ落ちる（一覧 #18 の再発）。E2E の `spacing.spec.ts`（1280・1920 で同じ行が必須）でも赤になる。",
  },
  {
    id: 1284,
    label: "timer の `.section-header` に `column-gap: 3px` を足す（一覧 #33 の再発）",
    patch: "m1284-timer-section-header-column-gap-3px.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/spacing-css.test.ts"],
    note: RESERVED_1280_1289 + " " + "#553。timer の見出しの行の横の間が 3px に詰まる。E2E の `spacing.spec.ts`（横の間の下限 11px）でも赤になる。",
  },
  {
    id: 1343,
    label: "timer の `.section-header` に `@media` の中で `column-gap: 3px` を書き戻す（一覧 #33 の再発）",
    patch: "m1343-timer-media-section-header-gap.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/spacing-css.test.ts"],
    note: RESERVED_1340_1349 + " " + "#553。見出しの行の横の間が、ある幅で 3px に詰まる。すべての規則を集める形で赤になる。",
  },
  {
    id: 1229,
    label: "timer のセッションの帯のボタンの左右の余白を詰める指定を消す",
    patch: "m1229-timer-dock-button-padding-removed.patch",
    pkg: "apps/timer-web",
    tests: ["test/session-actions-fit.test.ts"],
    note: RESERVED_1220_1229 + " " + "#554。320px で timer の帯の「時間リセット」が 2 行に折れ、帯が高くなる。",
  },
  {
    id: 1267,
    label: "timer の Tab の送り先の既定の余白（6rem）を、帯の無い画面にも 2 段の帯の高さにする",
    patch: "m1267-timer-scroll-padding-everywhere.patch",
    pkg: "apps/timer-web",
    tests: ["test/session-actions-fit.test.ts"],
    note: RESERVED_1260_1269 + " " + "#554 のレビュー。帯の無い画面（ロビー）にまで 152px の余白が掛かる。E2E は timer のロビーで 96px でなく 152px になって赤。",
  },
  {
    id: 1415,
    label: "timer の共有メモの見出しの印が題の下へ折り返したとき、行の間を 0 に戻す",
    patch: "m1415-shared-memo-lead-row-gap-zero.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/spacing-css.test.ts"],
    note: RESERVED_1410_1419 + " " + "#557。印（Markdown）が題の字と 3px で詰まる（重なりと間の E2E が見つけた崩れの再発）。",
  },
  {
    id: 1426,
    label: "timer のロビーの参加者の行の折り返しの間を 0.375rem（6px）に戻す",
    patch: "m1426-lobby-participant-row-gap-6px.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/spacing-css.test.ts"],
    note: RESERVED_1420_1429 + " " + "#557 のレビュー。名前の段と操作の段が 6px に詰まる（ボタンの当たりは 44px だが、見た目では 2 段が接する。重なりと間の E2E が見つけた）。",
  },
  {
    id: 1440,
    label: "上端の帯の下端を描画後に測り、休憩の最初の描画で覆いの見出しを隠す",
    patch: "m1440-top-band-after-paint.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/use-top-band-height.test.tsx"],
    note: "#574 のレビュー。通常の effect では初回の描画前に --top-band-height が空のままで、320px の長い名前の休憩の知らせが見出しを覆う。",
  },
  {
    id: 1441,
    label: "休憩から再開した最初の表示へ、休憩中の古い時刻を持ち越す",
    patch: "m1441-resumed-tick-stale.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/use-now-tick.test.tsx"],
    note: "#574 のレビュー。秒境界に揃わない休憩で2秒の不正消費が1秒に見え、E2Eの下限を通る。",
  },
  {
    id: 1442,
    label: "休憩中の別コミットで知らせが増えても、描画前に帯の下端を測り直さない",
    patch: "m1442-top-band-separate-notice-stale.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/use-top-band-height.test.tsx"],
    note: "#574 のレビュー。enabledが変わらない知らせの更新ではResizeObserverの通知前に古い余白が残る。",
  },
  {
    id: 1660,
    label: "applySnapshotIntents が set-end（終わり方）を受け皿へ渡さない",
    patch: "m1660-apply-snapshot-intents-drops-set-end.patch",
    pkg: "apps/timer-web",
    tests: ["test/sync/apply-snapshot-intents.test.ts"],
    note: RESERVED_1660_1679 + " " + "#595。意図の実行を use-timer-sync から分けた先。終わり方（完成／中断）が画面へ届かず、中断した回が完成として見える。",
  },
  {
    id: 1661,
    label: "handleRoom が終わり方（set-end）を state へ反映しない",
    patch: "m1661-handle-room-drops-set-end.patch",
    pkg: "apps/timer-web",
    tests: ["test/sync/use-timer-sync.test.tsx"],
    note: RESERVED_1660_1679 + " " + "#595 のレビュー。分けた先の純粋な実行（1660）ではなく、handleRoom から受け皿への配線を突く。",
  },
  {
    id: 1662,
    label: "handleRoom が画面遷移（set-screen）を state へ反映しない",
    patch: "m1662-handle-room-drops-set-screen.patch",
    pkg: "apps/timer-web",
    tests: ["test/sync/use-timer-sync.test.tsx"],
    note: RESERVED_1660_1679 + " " + "#595 のレビュー。受け皿 setScreen の配線を突く。",
  },
  {
    id: 1663,
    label: "完了から抜けたとき終了種別を complete へ戻さない",
    patch: "m1663-handle-room-clear-completion-keeps-end-type.patch",
    pkg: "apps/timer-web",
    tests: ["test/sync/use-timer-sync.test.tsx"],
    note: RESERVED_1660_1679 + " " + "#595 のレビュー。受け皿 clearCompletion の配線を突く。",
  },
  {
    id: 1850,
    label: "ドライバーが 1 人だけでも並べ替えの上/下を出す",
    patch: "m1850-roster-move-for-single-driver.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/roster-row-plan.test.ts"],
    note: RESERVED_1850_1869 + " " + "#595。roster-row-plan.ts。動かす先が無いボタンが並ぶ。",
  },
  {
    id: 1851,
    label: "自分の行にも「退出させる」を出す",
    patch: "m1851-roster-remove-on-own-row.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/roster-row-plan.test.ts"],
    note: RESERVED_1850_1869 + " " + "#595。roster-row-plan.ts。自己退出は SelfDriverToggle の担当で、ここに出すと二重になる（FR-078）。",
  },
  {
    id: 1852,
    label: "見学（輪の外）の行にも一時離脱を出す",
    patch: "m1852-roster-skip-toggle-for-watcher.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/roster-row-plan.test.ts"],
    note: RESERVED_1850_1869 + " " + "#595。roster-row-plan.ts。一時離脱は輪の上の席の属性で、席の無い人には効かない。",
  },
  {
    id: 1853,
    label: "オフラインの実在の人にも「ドライバーにする」を出す",
    patch: "m1853-roster-assign-offline-real-member.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/roster-row-plan.test.ts"],
    note: RESERVED_1850_1869 + " " + "#595。roster-row-plan.ts。無人のドライバーができて番が止まる（Issue #13）。",
  },
  {
    id: 1854,
    label: "RosterPanel から行への配線で、復帰が一時離脱の操作を呼ぶ",
    patch: "m1854-roster-resume-calls-skip.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/RosterPanel.row-actions.test.tsx"],
    note: RESERVED_1850_1869 + " " + "#595。RosterPanel.tsx の RosterRow への配線。復帰したつもりが離脱が重なる。",
  },
  {
    id: 1855,
    label: "改名の入力を打ち直しても拒否の理由を降ろさない",
    patch: "m1855-roster-rename-retype-keeps-reason.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/RosterPanel.duplicate-proxy.test.tsx"],
    note: RESERVED_1850_1869 + " " + "#595。RosterPanel.tsx の改名の配線。直したのに赤いままで、「まだ駄目なのか」と読める（#291）。",
  },
  {
    id: 1856,
    label: "改名の入力で Enter を押しても送られない",
    patch: "m1856-roster-rename-enter-not-submit.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/RosterPanel.duplicate-proxy.test.tsx"],
    note: RESERVED_1850_1869 + " " + "#595。RosterRow.tsx。閉じずにその場で直させる形にした以上、直後の自然な操作が効かなくなる。",
  },
  {
    id: 1857,
    label: "かな漢字変換の確定の Enter でも送る",
    patch: "m1857-roster-enter-during-composition-submits.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/RosterPanel.duplicate-proxy.test.tsx"],
    note: RESERVED_1850_1869 + " " + "#595。submit-on-enter.ts。変換を確定しただけで、打ちかけの改名・代理の名前が送られる。",
  },
  {
    id: 1858,
    label: "代理追加の入力で Enter を押しても送られない",
    patch: "m1858-roster-proxy-enter-not-submit.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/RosterPanel.duplicate-proxy.test.tsx"],
    note: RESERVED_1850_1869 + " " + "#595。RosterProxyForm.tsx。閉じずにその場で直させる形にした以上、直後の自然な操作が効かなくなる。",
  },
  {
    id: 1859,
    label: "代理追加の入力を打ち直しても拒否の理由を降ろさない",
    patch: "m1859-roster-proxy-retype-keeps-reason.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/RosterPanel.duplicate-proxy.test.tsx"],
    note: RESERVED_1850_1869 + " " + "#595。RosterPanel.tsx の代理追加の配線。直したのに赤いままで、「まだ駄目なのか」と読める（#291）。",
  },
  {
    id: 2200,
    label: "Markdown の担当回数を次の参加者から取る",
    patch: "m2200-record-markdown-shift-counts.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/Summary.test.tsx"],
    note: RESERVED_2200_2229 + " " + "#408。コピーしたまとめで、表示名に別の人の担当回数が付く。",
  },
  {
    id: 2201,
    label: "履歴のどのボタンでも最新の記録をコピーする",
    patch: "m2201-history-copy-newest-record.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/History.test.tsx"],
    note: RESERVED_2200_2229 + " " + "#408。過去の記録のボタンを押すと、別のセッションのまとめがクリップボードに入る。",
  },
  {
    id: 2202,
    label: "クリップボードへの書き込みに失敗しても成功と知らせる",
    patch: "m2202-record-copy-failure-reports-success.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/Summary.test.tsx"],
    note: RESERVED_2200_2229 + " " + "#408。書き込みに失敗した直後も「コピーしました」と表示される。",
  },
  {
    id: 2203,
    label: "記録済みの周回数を Markdown で 0 周に固定する",
    patch: "m2203-record-markdown-zero-rounds.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/Summary.test.tsx"],
    note: RESERVED_2200_2229 + " " + "#408 のレビュー。1 周以上の記録も 0 周として貼り付けられる。",
  },
  {
    id: 2204,
    label: "Markdown で文字参照を始めない & までエスケープする",
    patch: "m2204-record-markdown-escape-plain-ampersand.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/Summary.test.tsx"],
    note: RESERVED_2200_2229 + " " + "#408 のレビュー。Slack などプレーンテキストの貼り付け先で、R&D に不要なバックスラッシュが見える。",
  },
  {
    id: 2205,
    label: "Markdown の数値文字参照をエスケープしない",
    patch: "m2205-record-markdown-numeric-references.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/Summary.test.tsx"],
    note: RESERVED_2200_2229 + " " + "#408 のレビュー。お題に含まれる数値文字参照を、Markdown の貼り付け先が別の字に置き換える。",
  },
  {
    id: 2016,
    label: "timer が玄関へ送るとき、元の道具を運ばない",
    patch: "m2016-timer-entry-drops-return-tool.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/App.entry.test.tsx"],
    note: RESERVED_2000_2049 + " " + "#638。timer の URL から合言葉つきのルームへ入った人が、玄関で通っても timer へ戻らない。",
  },
  {
    id: 2206,
    label: "Markdown の山括弧をエスケープしない",
    patch: "m2206-record-markdown-angle-brackets.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/Summary.test.tsx"],
    note: RESERVED_2200_2229 + " " + "#408 のレビュー。貼り付け先がお題の一部を HTML タグとして扱う。",
  },
  {
    id: 2207,
    label: "Markdown のバックスラッシュをエスケープしない",
    patch: "m2207-record-markdown-backslash.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/Summary.test.tsx"],
    note: RESERVED_2200_2229 + " " + "#408 のレビュー。貼り付け先が入力されたバックスラッシュを Markdown の記法として扱う。",
  },
  {
    id: 2208,
    label: "Markdown のバッククォートとチルダをエスケープしない",
    patch: "m2208-record-markdown-code-and-strike.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/Summary.test.tsx"],
    note: RESERVED_2200_2229 + " " + "#408 のレビュー。お題がコードや打ち消し線として表示される。",
  },
  {
    id: 2209,
    label: "Markdown で LF 以外の改行を畳まない",
    patch: "m2209-record-markdown-only-lf.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/Summary.test.tsx"],
    note: RESERVED_2200_2229 + " " + "#408 のレビュー。題名が複数行に分かれてしまう。",
  },
  {
    id: 2210,
    label: "Markdown で単語中のアンダースコアもエスケープする",
    patch: "m2210-record-markdown-escape-word-underscores.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/Summary.test.tsx"],
    note: RESERVED_2200_2229 + " " + "#408 のレビュー。プレーンテキストで貼り付けた表示名に不要なバックスラッシュが入る。",
  },
  {
    id: 2211,
    label: "コピー失敗時に Markdown の手動選択欄を出さない",
    patch: "m2211-record-copy-no-manual-field.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/Summary.test.tsx"],
    note: RESERVED_2200_2229 + " " + "#408 のレビュー。自動コピーを拒否した端末で本文を取り出せない。",
  },
  {
    id: 2213,
    label: "URL を Markdown の自動リンクで囲まない",
    patch: "m2213-record-markdown-linkify-escaped-url.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/Summary.test.tsx"],
    note: RESERVED_2200_2229 + " " + "#408 のレビュー。貼り付け先が下線のエスケープや直後の本文まで URL として扱う。",
  },
  {
    id: 2214,
    label: "URL に含まれる対応した括弧でリンクを切る",
    patch: "m2214-record-markdown-cut-balanced-url-parentheses.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/Summary.test.tsx"],
    note: RESERVED_2200_2229 + " " + "#408 のレビュー。パス中の括弧から先がリンクの行き先に含まれない。",
  },
  {
    id: 2215,
    label: "URL の直後の全角疑問符をリンクの一部にする",
    patch: "m2215-record-markdown-url-consumes-japanese-punctuation.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/Summary.test.tsx"],
    note: RESERVED_2200_2229 + " " + "#408 のレビュー。URL に続けて書いた疑問符が、リンクの行き先に入る。",
  },
  {
    id: 2216,
    label: "URL の候補に山括弧を含める",
    patch: "m2216-record-markdown-url-consumes-angle-brackets.patch",
    pkg: "apps/timer-web",
    tests: ["test/records/record-markdown.test.ts"],
    note: RESERVED_2200_2229 + " " + "#408 のレビュー。隣のタグ風の本文がリンクに入り、描画器が HTML として扱う。",
  },
  {
    id: 2217,
    label: "URL の直後の半角句読点をリンクの一部にする",
    patch: "m2217-record-markdown-url-keeps-ascii-punctuation.patch",
    pkg: "apps/timer-web",
    tests: ["test/records/record-markdown.test.ts"],
    note: RESERVED_2200_2229 + " " + "#408 のレビュー。文末のピリオドがリンク先に入る。",
  },
  {
    id: 2218,
    label: "URL の直後の句点と読点をリンクの一部にする",
    patch: "m2218-record-markdown-url-consumes-japanese-full-stop.patch",
    pkg: "apps/timer-web",
    tests: ["test/records/record-markdown.test.ts"],
    note: RESERVED_2200_2229 + " " + "#408 のレビュー。後続の日本語がリンク先に入る。",
  },
  {
    id: 2219,
    label: "コピー失敗を保持するオプションを画面から渡さない",
    patch: "m2219-record-copy-forgets-manual-field.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/Summary.test.tsx"],
    note: RESERVED_2200_2229 + " " + "#408 のレビュー。本文を選ぶ前に選択欄が消える。",
  },
  {
    id: 2220,
    label: "解析できない URL の前後を別々にエスケープする",
    patch: "m2220-record-markdown-splits-invalid-url.patch",
    pkg: "apps/timer-web",
    tests: ["test/records/record-markdown.test.ts"],
    note: RESERVED_2200_2229 + " " + "#408 のレビュー。後ろの本文まで字句をつなげたときに、文字参照が別の文字に変わる。",
  },
  {
    id: 2221,
    label: "アンダースコアの直後の URL を囲まない",
    patch: "m2221-record-markdown-underscore-blocks-url.patch",
    pkg: "apps/timer-web",
    tests: ["test/records/record-markdown.test.ts"],
    note: RESERVED_2200_2229 + " " + "#408 のレビュー。直後の URL の行き先にエスケープ用の記号が入る。",
  },
  {
    id: 2851,
    label: "並び順の帯が、ランダム交代でも輪を歩いて「あと N 人」を振る",
    patch: "m2851-random-rotation-lineup-walks-ring.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/RotationLineup.test.tsx", "test/ui/Session.random-rotation.test.tsx"],
    note: RESERVED_2830_2879 + " " + "#660。実際の交代と合わない順番（あと N 人・約 M 分後）を画面に出す。",
  },
  {
    id: 2852,
    label: "セッション画面が、設定がランダムでもランダム交代として描かない",
    patch: "m2852-random-rotation-session-hides-mode.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/Session.random-rotation.test.tsx"],
    note: RESERVED_2830_2879 + " " + "#660。モードの名前が出ず、輪の並びと違う人が次に出る理由が分からない。",
  },
  {
    id: 2853,
    label: "ランダム交代のトグルを外しても、輪の順を送らない",
    patch: "m2853-random-rotation-toggle-never-returns-to-order.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/SessionConfigPanel.test.tsx"],
    note: RESERVED_2830_2879 + " " + "#660。一度ランダムにしたルームを輪の順へ戻せない。",
  },
  {
    id: 2854,
    label: "順番が決まっていない自分の席に「順番はランダムです」と出さない",
    patch: "m2854-random-rotation-lineup-summary-says-null.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/RotationLineup.test.tsx"],
    note: RESERVED_2830_2879 + " " + "#660。「あなた: あとnull人」が出る。",
  },
  {
    id: 2871,
    label: "ランダム交代の文言に、書体の常用の層に無い字（運・転）が混ざる",
    patch: "m2871-random-rotation-copy-outside-font-base.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/random-rotation-copy-fits-font-base.test.ts"],
    note: RESERVED_2830_2879 + " " + "#660 のマージ前のレビュー。詳細設定を開くと、その字のためだけに ext 層（約 210 KB）を読みに行く。",
  },
  {
    id: 3469,
    label: "timer の dispatchServerMessage が呼びかけの知らせを契約より先に見分けない",
    patch: "m3469-timer-dispatch-misses-room-call.patch",
    pkg: "apps/timer-web",
    tests: ["test/sync/dispatch.test.ts", "test/sync/use-timer-sync.test.tsx", "test/ui/App.room-call.test.tsx"],
    note: RESERVED_3400_3499 + " " + "#677。知らせが「契約に合わないフレーム」として捨てられ、timer に「同期できていません」の告知が立つ。",
  },
  {
    id: 3470,
    label: "timer の dismissRoomCall が知らせを消さない",
    patch: "m3470-timer-dismiss-keeps-call.patch",
    pkg: "apps/timer-web",
    tests: ["test/sync/use-timer-sync.test.tsx", "test/ui/App.room-call.test.tsx"],
    note: RESERVED_3400_3499 + " " + "#677。閉じられない知らせが timer の上端に居座る。",
  },
  {
    id: 3471,
    label: "timer がルームから抜けても呼びかけの知らせを畳まない",
    patch: "m3471-timer-leave-keeps-call.patch",
    pkg: "apps/timer-web",
    tests: ["test/sync/use-timer-sync.test.tsx"],
    note: RESERVED_3400_3499 + " " + "#677。抜けた（外された）ルームへの「移る」が、次に入った別ルームの画面にも残る。",
  },
  {
    id: 3643,
    label: "timer の履歴で「すべて消す」を、確かめを出さずに押してすぐ全件を消す",
    patch: "m3643-timer-history-clear-without-confirm.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/History.test.tsx"],
    note: RESERVED_3640_3669 + " " + "#671。timer の履歴で「すべて消す」を、確かめを出さずに押してすぐ全件を消す。",
  },
  {
    id: 3644,
    label: "timer の履歴で全件の削除が失敗しても、一覧を空にして消えたように見せる",
    patch: "m3644-timer-history-clear-failure-empties-list.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/History.test.tsx"],
    note: RESERVED_3640_3669 + " " + "#671。timer の履歴で全件の削除が失敗しても、一覧を空にして消えたように見せる。",
  },
  {
    id: 3645,
    label: "timer の履歴で、一巡が 0 回の記録の周回数を出さない（無いのと同じ扱いにする）",
    patch: "m3645-timer-history-rounds-hides-zero.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/History.test.tsx"],
    note: RESERVED_3640_3669 + " " + "#671。timer の履歴で、一巡が 0 回の記録の周回数を出さない（無いのと同じ扱いにする）。",
  },
  {
    id: 3646,
    label: "timer の履歴の名前の行で、担当回数を 1 つずれた添字で組む（名前と回数の組がずれる）",
    patch: "m3646-timer-history-member-counts-off-by-one.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/History.test.tsx"],
    note: RESERVED_3640_3669 + " " + "#671。timer の履歴の名前の行で、担当回数を 1 つずれた添字で組む（名前と回数の組がずれる）。",
  },
  {
    id: 3648,
    label: "clearRecords の transaction を readonly で開く（消せない）",
    patch: "m3648-timer-clear-records-readonly.patch",
    pkg: "apps/timer-web",
    tests: ["test/records/indexeddb.test.ts"],
    note: RESERVED_3640_3669 + " " + "#671。clearRecords の transaction を readonly で開く（消せない）。",
  },
  {
    id: 3649,
    label: "timer の履歴の名前の行で、回数の見出しを回数の長さが members と合うかを見ずに出す",
    patch: "m3649-timer-history-counts-label-ignores-length.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/History.test.tsx"],
    note: RESERVED_3640_3669 + " " + "#671。timer の履歴の名前の行で、回数の見出しを回数の長さが members と合うかを見ずに出す。",
  },
  {
    id: 3650,
    label: "clearRecords が、transaction の中断を成功として返す",
    patch: "m3650-timer-clear-records-abort-resolves.patch",
    pkg: "apps/timer-web",
    tests: ["test/records/indexeddb.test.ts"],
    note: RESERVED_3640_3669 + " " + "#671。clearRecords が、transaction の中断を成功として返す。",
  },
  {
    id: 3500,
    label: "ランダム交代でも、交代順の帯の行が席の位置の番号（order）を持つ",
    patch: "m3500-timer-random-lineup-keeps-order.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/rotation-status.test.ts", "test/ui/RotationLineup.test.tsx"],
    note: RESERVED_3500_3519 + " " + "#705。ランダム交代なのに、帯に ①②③ が出て「この順に回る」と誤解させる。",
  },
  {
    id: 3501,
    label: "帯のナビの印が、ナビの席ではなくそれ以外の席に付く（isNavigator の反転）",
    patch: "m3501-timer-lineup-navigator-inverted.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/rotation-status.test.ts"],
    note: RESERVED_3500_3519 + " " + "#705。ナビでない人の行に「ナビ」の印が付き、ナビの行には付かない。",
  },
  {
    id: 3502,
    label: "ナビの席の添字が、飛ばされる席（見送り・切断）や輪の外でも直前のドライバーのまま出る",
    patch: "m3502-timer-navigator-index-ignores-hide-rule.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/session-view.test.ts"],
    note: RESERVED_3500_3519 + " " + "#705。「次」の行の名前は隠れるのに、帯にだけナビの印が残る（決め方が 2 つになる）。",
  },
  {
    id: 3503,
    label: "セッション画面が帯へナビの席の添字を渡さない",
    patch: "m3503-timer-session-drops-navigator-index.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/Session.derived.test.tsx"],
    note: RESERVED_3500_3519 + " " + "#705。ナビが出ているのに、交代順の帯に「ナビ」の印が付かない。",
  },
  {
    id: 3504,
    label: "ナビの切り替えの説明が「次の人」へ戻る（実際の決め方は直前にドライバーをした人）",
    patch: "m3504-timer-navigator-hint-says-next.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/SessionConfigPanel.test.tsx"],
    note: RESERVED_3500_3519 + " " + "#705。説明と実際のナビが食い違い、次の人がナビだと誤解させる。",
  },
  {
    id: 3505,
    label: "帯が、ランダム交代でも順を持たない印に替えず番号のバッジの経路を通る",
    patch: "m3505-timer-lineup-always-numbered-badge.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/RotationLineup.test.tsx"],
    note: RESERVED_3500_3519 + " " + "#705。ランダム交代の帯で番号のバッジが空のまま出て、順を持たない印（中黒）が消える。",
  },
  {
    id: 3506,
    label: "参加者の一覧の行が、ランダム交代でも番号を出す（順を持たない印と並んで出る）",
    patch: "m3506-timer-roster-row-always-numbered.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/RosterPanel.test.tsx"],
    note: RESERVED_3500_3519 + " " + "#705。ランダム交代なのに、右の参加者の一覧に 1 2 3 が出て「この順に回る」と誤解させる。",
  },
  {
    id: 3507,
    label: "セッション画面が参加者の一覧へランダム交代かを渡さない",
    patch: "m3507-timer-session-roster-drops-random.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/Session.random-rotation.test.tsx"],
    note: RESERVED_3500_3519 + " " + "#705。部品は直っているのに、セッション画面の参加者の一覧だけ番号が残る。",
  },
  {
    id: 3508,
    label: "ロビーの参加者の一覧が、ランダム交代でも「ドライバー1」の番号を出す",
    patch: "m3508-timer-lobby-badge-always-numbered.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/Lobby.rotation.test.tsx"],
    note: RESERVED_3500_3519 + " " + "#705。ロビーでランダムに切り替えた直後も、参加者に番号が出て順番と誤解させる。",
  },
  {
    id: 3509,
    label: "交代順の帯が、ランダム交代でも順のある一覧（ol）のままになる",
    patch: "m3509-timer-lineup-random-stays-ordered-list.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/RotationLineup.test.tsx"],
    note: RESERVED_3500_3519 + " " + "#705。読み上げが「3 項目中 1」と順番として読む。",
  },
  {
    id: 3510,
    label: "「ルーム」タブの参加者の一覧へランダム交代かを渡さない（セッションタブの一覧だけ直る）",
    patch: "m3510-timer-room-tab-roster-drops-random.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/Session.random-rotation.test.tsx"],
    note: RESERVED_3500_3519 + " " + "#705。「ルーム」タブの参加者の一覧にだけ 1 2 3 が残る。",
  },
  {
    id: 3511,
    label: "ロビーのランダム交代で、輪の先頭（最初の運転者）に印が付かない",
    patch: "m3511-timer-lobby-random-first-marker-missing.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/Lobby.rotation.test.tsx"],
    note: RESERVED_3500_3519 + " " + "#705。並べ替えても、誰が最初に運転するかが画面に出ない。",
  },
  {
    id: 3512,
    label: "参加者の一覧の順を持たない印が、読み上げで「ドライバー」と読まれない",
    patch: "m3512-timer-roster-random-mark-silent.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/RosterPanel.test.tsx"],
    note: RESERVED_3500_3519 + " " + "#705。輪の中の人かどうかが、読み上げで伝わらない。",
  },
  {
    id: 4309,
    label: "持ち帰りの受け取りを timer の契約より先に見分けない",
    patch: "m4309-timer-takeaway-receipt-not-dispatched.patch",
    pkg: "apps/timer-web",
    tests: ["test/sync/dispatch-takeaway.test.ts", "test/ui/takeaway.test.tsx"],
    note: RESERVED_4230_4319 + " " + "#741。受け取りが契約に合わないフレームとして捨てられ、押した人は結果を知れず「同期できていません」が出る。",
  },
  {
    id: 4310,
    label: "接続が閉じても、返事を待つ持ち帰りを失敗にしない",
    patch: "m4310-timer-takeaway-not-failed-on-close.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/takeaway.test.tsx"],
    note: RESERVED_4230_4319 + " " + "#741。返事が来ないまま「入れています」が残り続ける。",
  },
  {
    id: 4311,
    label: "セッションのまとめを session 以外の枠で持ち帰りに入れる",
    patch: "m4311-timer-takeaway-wrong-slot.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/takeaway.test.tsx"],
    note: RESERVED_4230_4319 + " " + "#741。枠が違うと、サーバーに断られるか別の節として積まれる。",
  },
  {
    id: 4392,
    label: "休憩の覆いから data-hides-site-footer を外す",
    patch: "m4392-break-overlay-keeps-site-footer.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/break-overlay-hides-site-footer.test.tsx"],
    note: RESERVED_4380_4439 + " " + "#738。休憩の覆い（全面）の裏のフッターのリンクへ Tab が届き、見えない所にフォーカスが行く。",
  },
  {
    id: 4397,
    label: "休憩の覆いが出ているときにフッターを隠す規則を、display: none から block に変える",
    patch: "m4397-break-footer-shown.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/break-overlay-hides-site-footer.test.tsx"],
    note: RESERVED_4380_4439 + " " + "#738。休憩の覆いの上にサイトのフッターが出たままになる。",
  },
  {
    id: 4406,
    label: "舞台（.instrument-stage）が自分で min-height: 100dvh を持つ（フッターの分だけページが画面より高くなる）",
    patch: "m4406-timer-stage-keeps-own-100dvh.patch",
    pkg: "apps/timer-web",
    tests: ["test/site-footer-fits-viewport.test.ts"],
    note: RESERVED_4380_4439 + " " + "#738。中身の短い画面でもフッターの高さぶん縦にスクロールでき、まとめの画面の要素の位置の読みが 10 回に 1 回食い違う。",
  },
  {
    id: 4407,
    label: "根（#root）が縦の列でなくなる（舞台とフッターが横に並ぶ）",
    patch: "m4407-timer-root-not-a-column.patch",
    pkg: "apps/timer-web",
    tests: ["test/site-footer-fits-viewport.test.ts"],
    note: RESERVED_4380_4439 + " " + "#738。フッターが舞台の横に並び、画面の下端に出ない。",
  },
  {
    id: 4205,
    label: "足す操作を出す残りの秒が 60 秒でなく 120 秒になる",
    patch: "m4205-extend-window-doubled.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/extension-view.test.ts"],
    note: RESERVED_4205_4229 + " " + "#742。残り 2 分を切ったところで足す操作が出て、「キリのいいところまで」でなく早出しになる。",
  },
  {
    id: 4206,
    label: "足す操作の可否がルールの型を見ない（足さない・交代を待つも許す）",
    patch: "m4206-extend-offered-for-any-rule.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/extension-view.test.ts"],
    note: RESERVED_4205_4229 + " " + "#742。足さない・交代を待つで使い切りの字が出る（回数 0 を使い切りと取り違える）。",
  },
  {
    id: 4207,
    label: "回数を使い切っても足す操作を出す",
    patch: "m4207-extend-offered-when-exhausted.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/extension-view.test.ts"],
    note: RESERVED_4205_4229 + " " + "#742。使い切った番で押せるボタンが出て、押すと ExtensionLimitReached で断られる。",
  },
  {
    id: 4208,
    label: "残りの数字の上限が、足した秒を無視して間隔のままになる",
    patch: "m4208-display-remaining-ignores-extra.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/session-view.test.ts"],
    note: RESERVED_4205_4229 + " " + "#742。足した直後も残りが交代間隔で頭打ちになり、足した分が画面に出ない。",
  },
  {
    id: 4209,
    label: "時間切れのルールの文言に、書体の base 層に無い字（「延」）が入る",
    patch: "m4209-copy-uses-char-outside-base.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/extension-copy-fits-font-base.test.ts"],
    note: RESERVED_4205_4229 + " " + "#742。その字のためだけに書体の拡張の層（210KB）を読みに行く。",
  },
  {
    id: 4210,
    label: "ロビーの欄が、回数を決めて足すでも 1 人の番で足せる回数の段を出さない",
    patch: "m4210-extension-settings-hides-per-turn.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/ExtensionSettings.test.tsx"],
    note: RESERVED_4205_4229 + " " + "#742。回数を選べず、「回数を決めて足す」が常に 1 回のままになる。",
  },
  {
    id: 4211,
    label: "旧サーバー（session.extension を配らない）でもロビーにルールの欄を出す",
    patch: "m4211-config-panel-shows-rule-without-support.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/SessionConfigPanel.test.tsx"],
    note: RESERVED_4205_4229 + " " + "#742。選んでも旧サーバーが捨てる欄が出て、選べたつもりになる。",
  },
  {
    id: 4212,
    label: "足した知らせの領域が polite の読み上げでなくなる",
    patch: "m4212-extension-notice-not-live.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/ExtensionStatus.test.tsx", "test/ui/Session.extension.test.tsx"],
    note: RESERVED_4205_4229 + " " + "#742。足されたことが、画面を見ていない人（支援技術）に届かない。",
  },
  {
    id: 4213,
    label: "足す操作が、いまの運転者でなく次の運転者の席で session.extend を送る",
    patch: "m4213-extend-sends-next-driver.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/Session.extension.test.tsx"],
    note: RESERVED_4205_4229 + " " + "#742。足した直後に ExtensionTurnChanged で断られ、時間を足せない（サーバーが行き違いを塞ぐ前提が壊れる）。",
  },
  {
    id: 4214,
    label: "過ぎた時間の帯が、交代を待つ以外のルールでも出る",
    patch: "m4214-overtime-band-for-any-rule.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/extension-view.test.ts", "test/ui/Session.extension.test.tsx"],
    note: RESERVED_4205_4229 + " " + "#742。自動で交代するルールでも、時間切れの一瞬に「交代を待っています」と出る。",
  },
  {
    id: 4215,
    label: "過ぎた時間が 2 分を越えても、「2分を過ぎました」の字と印を出さない（色だけになる）",
    patch: "m4215-overtime-alert-text-and-mark-dropped.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/ExtensionStatus.test.tsx", "test/ui/Session.extension.test.tsx"],
    note: RESERVED_4205_4229 + " " + "#742。色を抜くと、2 分を過ぎたことが見分けられない（色だけに頼らない約束の破れ）。",
  },
  {
    id: 4216,
    label: "回数を決めて足すでも、画面で時間リセットを押せる",
    patch: "m4216-limited-allows-restart-in-view.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/extension-view.test.ts", "test/ui/Session.extension.test.tsx"],
    note: RESERVED_4205_4229 + " " + "#742。押せるのにサーバーが RestartNotAllowed で断り、文言の表に無い既定の文言が出る。",
  },
  {
    id: 4217,
    label: "動きを減らす設定でも、足した知らせに動きの印を付ける",
    patch: "m4217-notice-motion-ignores-reduced-setting.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/ExtensionStatus.test.tsx", "test/ui/Session.extension.test.tsx"],
    note: RESERVED_4205_4229 + " " + "#742。動きを減らしたい人にも知らせが動く。",
  },
  {
    id: 4222,
    label: "足した知らせが、運転者が替わった snapshot の増分にも出る",
    patch: "m4222-extension-notice-ignores-driver-change.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/use-extension-alert.test.ts"],
    note: RESERVED_4205_4229 + " " + "#742。別の番の分の増分に「〈次の人〉の番に足しました」と出る。",
  },
  {
    id: 4218,
    label: "端末に保存した記録を読むとき、時間切れのルール（extension）を落とす",
    patch: "m4218-stored-record-drops-extension.patch",
    pkg: "apps/timer-web",
    tests: ["test/records/stored-record.test.ts"],
    note: RESERVED_4205_4229 + " " + "#742。保存した記録を開き直すと、足した回数・過ぎた時間が消える。",
  },
  {
    id: 4219,
    label: "端末の記録の席ごとの回数が members と長さが違っても残す",
    patch: "m4219-stored-record-keeps-mismatched-counts.patch",
    pkg: "apps/timer-web",
    tests: ["test/records/stored-record.test.ts"],
    note: RESERVED_4205_4229 + " " + "#742。別人の足した回数が別人の名前の横に並ぶ。",
  },
  {
    id: 4220,
    label: "記録の行（まとめ・Markdown）が、足した回数の行を出さない",
    patch: "m4220-record-lines-omit-extended-count.patch",
    pkg: "apps/timer-web",
    tests: ["test/records/record-extension.test.ts", "test/records/record-markdown.test.ts", "test/ui/Summary.test.tsx"],
    note: RESERVED_4205_4229 + " " + "#742。足した回数と合計がまとめに残らない。",
  },
  {
    id: 4221,
    label: "まとめの画面が、時間切れのルールの行を出さない",
    patch: "m4221-summary-screen-omits-extension.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/Summary.test.tsx"],
    note: RESERVED_4205_4229 + " " + "#742。Markdown にはあるのに、画面のまとめには出ない。",
  },
  {
    id: 4223,
    label: "既定のルールのまま何も足さなかった記録にも、時間切れのルールの行を出す",
    patch: "m4223-record-lines-for-untouched-default.patch",
    pkg: "apps/timer-web",
    tests: ["test/records/record-extension.test.ts", "test/records/record-markdown.test.ts", "test/ui/Summary.test.tsx"],
    note: RESERVED_4205_4229 + " " + "#742。この機能に触れなかった会のまとめと Markdown が、毎回今までと変わる（既存の Markdown の試験が落ちる）。",
  },
  {
    id: 4187,
    label: "一時停止から再開した最初の描画で帯が 1 描画だけ消えたのを「消えた」と数え、時間切れの知らせを鳴らし直す",
    patch: "m4187-time-up-rerings-after-resume.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/use-extension-alert.test.ts"],
    note: "**対応表より後に足した変異。** 4187〜4189 は #742 の直し（再開で時間切れの知らせが二度出る）に割り当てた範囲。再開の snapshot の最初の描画は画面の時計（now）がまだ古く、残りがあるように見える。",
  },
  {
    id: 4224,
    label: "「交代を待つ」の時間切れの知らせが、一時停止中（時計が止まっているとき）にも鳴る",
    patch: "m4224-time-up-rings-while-paused.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/use-extension-alert.test.ts"],
    note: RESERVED_4205_4229 + " " + "#742 のレビュー。止めている間に鳴り、利用者が時間切れと取り違える。",
  },
  {
    id: 4225,
    label: "「交代を待つ」の時間切れの知らせが、帯が出ている間は再描画のたびに鳴る",
    patch: "m4225-time-up-rings-every-render.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/use-extension-alert.test.ts"],
    note: RESERVED_4205_4229 + " " + "#742 のレビュー。入り直した直後・2 分を越えたときにも鳴る。",
  },
  {
    id: 4226,
    label: "「交代を待つ」の時間切れの知らせが、利用者の通知の設定（切）を見ずに鳴る",
    patch: "m4226-time-up-ignores-notify-setting.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/use-extension-alert.test.ts"],
    note: RESERVED_4205_4229 + " " + "#742 のレビュー。通知を切った人にも音・振動が出る。",
  },
  {
    id: 4227,
    label: "「+N 分」を押したあとも、結果が届くまでボタンを押せるままにする",
    patch: "m4227-extend-button-not-held-while-pending.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/ExtensionStatus.test.tsx"],
    note: RESERVED_4205_4229 + " " + "#742 のレビュー。連打すると 2 回分の時間が足される。",
  },
  {
    id: 4228,
    label: "「+N 分」の押せない状態が、足した回数が増えた・番が替わった snapshot で外れない",
    patch: "m4228-extend-button-not-released-by-snapshot.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/ExtensionStatus.test.tsx"],
    note: RESERVED_4205_4229 + " " + "#742 のレビュー。足したあと数秒間、次の人の番でも押せない。",
  },
  {
    id: 4194,
    label: "「+N 分」を、描き直しを挟まない 2 回目の押下でも送る（送った直後を ref で持たない）",
    patch: "m4194-extend-double-click-in-one-render.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/ExtensionStatus.test.tsx"],
    note: "**対応表より後に足した変異。** 4194 は #742（時間を足すルール）の 4190〜4204 の帯から。 #742 の 2 回目のレビュー。同じ処理の中で 2 回押すと、古い pending を読んで 2 回送られ、2 回分の時間が足される。",
  },
  {
    id: 4229,
    label: "ロビーの時間切れのルールの型の選択肢が、折り返した段の間を 4px に戻す",
    patch: "m4229-extension-options-gap-4px.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/spacing-css.test.ts"],
    note: RESERVED_4205_4229 + " " + "#742 のレビュー。折り返した段が 4px で接する（隣り合うブロックの間の E2E が見つけた）。",
  },

  {
    id: 4184,
    label: "ロビーの時間切れのルールの型の選択肢が、折り返しで詰めた行の高さのまま当たりの下限を持たない",
    patch: "m4184-extension-options-no-tap-target.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/spacing-css.test.ts"],
    note: "#742 の E2E の 2 回目の直し。選択肢が 42px（文字 200% で 43.83px）になり、44px の当たりを割る。",
  },

  {
    id: 4185,
    label: "セッション画面のルールの 1 行の区画が、下の「次: …」との間を持たず 0px で接する",
    patch: "m4185-extension-status-no-bottom-gap.patch",
    pkg: "apps/timer-web",
    tests: ["test/ui/spacing-css.test.ts"],
    note: "#742 の E2E の 2 回目の直し。ルールの 1 行と「次: …」の間が 0px（隣り合うブロックの間の E2E が見つけた）。",
  },
];
