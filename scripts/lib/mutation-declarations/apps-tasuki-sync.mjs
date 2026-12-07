/**
 * 変異の宣言のうち、置き場（`pkg`）が `apps/tasuki-sync` のもの（#723 で `scripts/lib/mutation-declarations.mjs` から pkg ごとに割った）。
 *
 * 項目の意味と足し方は、入口 `scripts/lib/mutation-declarations.mjs` の冒頭と `docs/guides/procedures/mutations.md`。
 * 足すときは、この配列の末尾へ。**ID は表全体（全部のファイル）で一意で、詰めない・使い回さない。**
 */
import {
  RESERVED_250_259,
  RESERVED_910_919,
  RESERVED_1620_1639,
  RESERVED_2300_2339,
  RESERVED_2470_2599,
  RESERVED_3150_3179,
  RESERVED_2830_2879,
  RESERVED_3400_3499,
  RESERVED_2000_2049,
  RESERVED_1760_1779,
  RESERVED_2080_2109,
  RESERVED_3830_3899,
  RESERVED_4040_4059,
  RESERVED_4230_4319,
  RESERVED_4440_4459,
  RESERVED_4460_4479,
} from "./reservations.mjs";

const RESERVED_1080_1089 =
  "**対応表より後に足した変異。** 1080〜1089 は #566（presence の切断の重なり・猶予中の操作）に割り当てた範囲。";

const RESERVED_1600_1619 =
  "**対応表より後に足した変異。** 1600〜1619 は #590（道具の列挙を 1 か所から）に割り当てた範囲。";

const RESERVED_1980_1999 =
  "**対応表より後に足した変異。** 1980〜1999 は #459（AI お題生成の認証を API キーへ切り替える）に割り当てた範囲。";

const RESERVED_3700_3719 =
  "**対応表より後に足した変異。** 3700〜3719 は #723（道具のメッセージ層の骨組みを 1 つに寄せる）に割り当てた範囲。";

const RESERVED_4190_4204 =
  "**対応表より後に足した変異。** 4190〜4204 は #742（時間を足すルール）の段 2（同期サーバー）に割り当てた範囲。";

export const PKG_MUTATIONS = [
  // id 2（checkPermission の viewer 拒否を反転）と id 5（canRemoveParticipant の
  // 呼び出しを削る）は #95 S3 で削除した。役割とホストを廃止したことで、
  // どちらも「守っていた性質が概念ごと消えた」変異である（設計正本 §6.5）。
  // 番号は詰めない —— 過去の記録が id で変異を指しているため。
  {
    id: 3,
    label: "computeIneligibleIndices から placeholder の除外を削る",
    patch: "m03-ineligible-placeholder.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/proxy-auto-switch.test.ts", "test/manual-skip-eligible.test.ts"],
  },
  {
    id: 77,
    label: "お題生成の起動引数から --tools \"\" を落とす",
    patch: "m77-topic-provider-tools-flag-dropped.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/claude-cli-topic-provider.test.ts"],
    note:
      "#91・E12・docs/adr/0012 D10・spec §10。起動引数から `--tools \"\"` を消す。" +
      "本番の CLI（2.1.178）で `--tools \"\"` を落とすと、利用者設定のプラグインが" +
      "足す LSP 等の組み込みツールが残ることを実測している（2026-09-24）。",
  },
  {
    id: 78,
    label: "topic.set が進行中の生成を止めずに書く",
    patch: "m78-topic-set-skips-cancel.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/topic-handlers.test.ts"],
    note:
      "#91・E11。`topic.set` から `generator.cancel(roomCode)` を消す。止めずに掲げると、" +
      "あとから届いた生成の結果が利用者の掲げたお題を上書きしうる。",
  },
  {
    id: 79,
    label: "クールダウンの判定を中断（cancel）より後ろへ移す",
    patch: "m79-cooldown-check-after-cancel.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/topic-generation.test.ts"],
    note:
      "#91・E22・spec §5.3。`isCoolingDown` の判定を `cancel` より後ろへ移す。" +
      "先に中断すると、作り直しを拒んだはずのクールダウン中でも進行中の生成が" +
      "消え（signal が abort され）、「進行中の生成とお題を残す」という契約が壊れる。",
  },
  {
    id: 80,
    label: "ルーム破棄がお題の生成を中断しない",
    patch: "m80-destroy-room-skips-topic-cancel.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/destroy-room.test.ts"],
    note:
      "#91・E6。ルーム破棄から `topicGenerator.cancel(roomCode)` を消す。" +
      "破棄されたルームの進行中のお題生成（子プロセス・AI の枠）が止まらないまま" +
      "走り続ける欠陥。#91 PR 3 で隣の `delegator?.cancel` が消えたので作り直した。",
  },
  {
    id: 81,
    label: "お題の ai.unlock へ room.join と別のレート制限ゲートを渡す",
    patch: "m81-topic-unlock-fresh-rate-limit-gate.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/live-ws.topic.test.ts"],
    note:
      "#91・E21・spec §9。`makeTopicHandlers` へ渡す `rateLimitGate` を" +
      "`handlers.rateLimitGate`（room.join と共有する 1 個）ではなく、" +
      "`createRateLimitGate(rateLimiter)` で新しく作った別インスタンスにする。" +
      "バケツが connId→clientKey の登録ごと分かれるため、room.join を枯渇させても" +
      "ai.unlock は素通りし（逆も同様）、同じ IP からの総当たりが片方のツールを" +
      "迂回すれば通ってしまう。 #591 で、ゲートを渡す行が `assembly/topic.ts` へ移ったのでパッチを作り直した（壊し方は同じ）。",
  },
  {
    id: 82,
    label: "お題の接続を poker の早期 return に乗せる",
    patch: "m82-topic-takes-poker-early-return.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/ws-adapter-tool-query.test.ts", "test/live-ws.topic.test.ts"],
    note:
      "#91・E21・spec §5.3 の MUST。お題の接続を poker と同じ早期 return（onConnect を" +
      "呼ばずに抜ける）に乗せる。onConnect が呼ばれないと `rateLimitGate.open` が" +
      "接続とクライアント鍵を結ばず、鍵が connId へ落ちる —— ai.unlock の総当たりが" +
      "接続を張り直すだけで枠を回避できる（直前の行のコメントが禁じている変更そのもの）。",
  },
  {
    id: 83,
    label: "timer の生 JSON が TopicCommandSchema に通るとお題の経路へ奪われる",
    patch: "m83-timer-messages-hijacked-by-topic-schema.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/live-ws.topic.test.ts"],
    note:
      "#91・E5・spec T4「お題を変えられるのはお題ツールの接続だけ」。timer の接続の" +
      "メッセージも、生 JSON が `TopicCommandSchema` に通ればお題の経路" +
      "（`onTopicMessage`）へ回してしまう。2 段目（`roomCodeOf` がお題ツールの接続だけを" +
      "数える。m86 が壊す）があるのでお題そのものは変わらないが、timer 側の INVALID_COMMAND" +
      "ではなくお題の経路の NOT_IN_ROOM が返り、テストは応答コードの違いで検出する。 #591 で、メッセージ層が `options.raw` へ畳まれたのでパッチを作り直した（壊し方は同じ）。",
  },
  {
    id: 84,
    label: "お題生成の起動引数から --setting-sources \"\" を落とす",
    patch: "m84-topic-provider-setting-sources-dropped.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/claude-cli-topic-provider.test.ts"],
    note:
      "R11・docs/adr/0012 D10・spec §10。起動引数から `--setting-sources \"\"` を消す" +
      "（`--tools \"\"` は残す）。本番の CLI（2.1.178）で `--tools \"\"` だけでは" +
      "利用者設定のプラグインが足す LSP 等の組み込みツールが残ることを実測している" +
      "（2026-09-24）——`--setting-sources \"\"` はその実測を埋める側であり、これを" +
      "落とすと利用者・プロジェクト設定を読み込む状態へ戻る。",
  },
  {
    id: 85,
    label: "お題の配信先からハブを落とす",
    patch: "m85-topic-broadcast-drops-hub.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/topic-handlers.test.ts"],
    note:
      "R9・spec §9。`TOPIC_RECIPIENT_TOOLS` からハブ（`TOOL_HUB`）を落とし、" +
      "お題の接続だけへ配る。ハブ（玄関の選択画面）はお題の掲げ直しを見られなくなり、" +
      "「玄関で待っている間もお題が読める」という契約（spec §9・E2・E4）が壊れる。" +
      "#91 PR 3 で配信先に timer・poker が加わり行が変わったので作り直した" +
      "（timer を落とす形は m96）。#590 で一覧から導く形に作り直した。",
  },
  {
    id: 86,
    label: "お題の在室判定がツールを見ず、接続 ID だけでルームを引く",
    patch: "m86-topic-room-lookup-ignores-tool.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/topic-handlers.test.ts"],
    note:
      "#91・E5・spec T4 の 2 段目。`roomCodeOf` がお題ツールの接続かどうかを見ない。" +
      "1 段目（ws-adapter の `?tool=topic` による振り分け。m83 が壊す）が崩れると、" +
      "timer やハブの接続として在席している接続がお題を掲げ・下ろせてしまう。",
  },
  {
    id: 10,
    label: "createRefEncoder.room が相関 ID ではなくルームコードをそのまま返す",
    patch: "m10-ref-encoder-passthrough.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/log/ref-encoder.test.ts", "test/log/reclaim-log.test.ts"],
    note:
      "資格情報がログへ戻る欠陥の型。ADR 0012 D2 の「部分表示も生の値も出さない」" +
      "という決定がテストで固定されていることを確かめる。",
  },
  {
    id: 12,
    label: "レート制限の判定をルーム照会の後ろへ移す",
    patch: "m12-rate-limit-check-after-lookup.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/join-rate-limit.test.ts", "test/live-ws.rate-limit.test.ts"],
    note:
      "残量が無いときに ROOM_NOT_FOUND が返り、トークンを消費せずに存在確認を" +
      "続けられる欠陥。設計正本 D3 が API を分けている理由そのもの。" +
      "in-process（join-rate-limit）と実 WS（live-ws.rate-limit）の両方で検出することを" +
      "実測で確認済み（設計正本 6.2 は実 WS を指定している）。",
  },
  {
    id: 13,
    label: "WS アダプタの鍵導出が X-Real-IP を（X-Forwarded-For より優先して）読む",
    patch: "m13-adapter-reads-x-real-ip.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/fail-closed.test.ts", "test/live-ws.rate-limit.test.ts"],
    note:
      "最終レビュー W-1。X-Real-IP は攻撃者が自由に付けられるヘッダ（Caddy は除去・" +
      "上書きしない）。接続のたびに値を変えるだけで毎回まっさらな鍵になり、#103 が" +
      "塞いだ「再接続でリセット」が復活する欠陥。poker 側にも同型のテストを足したが、" +
      "mutation-check の対象は timer 側の 1 件のみとした（W-1 の指示どおり）。",
  },
  {
    id: 25,
    label: "ドライバーの適格判定を presence へ戻す（timer の在席を見なくする）",
    patch: "m25-ineligible-by-presence.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/presence-model.test.ts"],
    note:
      "#95 S4b（D21）。S4a までは `presence === \"online\"` が「timer を見ている」と" +
      "同義だった（参加者が持てる接続が timer のものだけだったため）。多接続模型では" +
      "**ハブや poker のタブが生きている人も online** なので、この変異は" +
      "「タイマーを見ていない人にドライバーが回る」を作る。" +
      "**S4a のテストでは殺せない変異である** —— 殺すには「online だが timer に" +
      "在席していない参加者」を作るテストが要る（設計正本 §6.2 が R14 に要求した形）。",
  },
  {
    id: 27,
    label: "timer の参加者一覧から在席の絞り込みを外す（選択画面に居る人が出る）",
    patch: "m27-timer-roster-not-filtered.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/timer-snapshot-dto.test.ts"],
    note:
      "#95 S5a（R5 / R6）。選択画面へ戻った人が timer の一覧に残り続ける欠陥。" +
      "**名簿からは消えないので、サーバーの状態を見ても気づけない** —— wire の形だけが違う。" +
      "#91 PR 3 で直前の行（AI の鍵を持つ人の集合）が消えたので、同じ壊し方で作り直した。",
  },
  {
    id: 28,
    label: "ハブへの配信先を timer の接続へすり替える（選択画面が更新されない）",
    patch: "m28-hub-broadcast-to-timer.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/live-ws.hub.test.ts"],
    note:
      "#95 S5a（R3）。名簿が変わっても選択画面に届かない欠陥。" +
      "**timer は正しく動き続ける**ので、ハブの実 WS テストでしか捕まらない。",
  },
  {
    id: 29,
    label: "参加の合言葉の照合を落とす（保護ルームの名簿が読める）",
    patch: "m29-join-skips-passphrase.patch",
    pkg: "apps/tasuki-sync",
    tests: [
      "test/live-ws.hub.test.ts",
      "test/passphrase.test.ts",
      "test/live-ws.tool-entry.test.ts",
    ],
    note:
      "#95 S5a で timer とハブが守りを共有し、**S5b で poker も同じ関門を通る**ように" +
      "なった（`room-entry.ts`。入口の門の置き換え）。照合そのものを落とす。" +
      "S4a では同型の欠陥（合言葉を通さずに保護ルームの snapshot が読めた）が実機で出ている。",
  },
  {
    id: 33,
    label: "poker の参加者一覧から在席の絞り込みを外す（選択画面に居る人が切断中として出る）",
    patch: "m33-poker-roster-not-filtered.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/live-ws.tool-entry.test.ts"],
    note:
      "#95 S5b（R5）。timer 側の m27 と対になる。**実画面で見つけた欠陥である** ——" +
      "1 つのルームが両ツールを持つようになり、選択画面に居るだけの人が poker の一覧に" +
      "「切断中」として並んだ。接続は生きているので事実に反する。",
  },
  {
    id: 30,
    label: "poker のラウンドを遅延生成しない（選択画面から poker へ入れない）",
    patch: "m30-poker-round-not-lazily-created.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/live-ws.tool-entry.test.ts"],
    note:
      "#95 S5b（D8）。ハブで作ったルームはラウンドを持たないので、遅延生成が無いと" +
      "**選択画面から poker を選んだ人が「ルームが見つかりません」に落ちる**。" +
      "poker の既存テストは自分で作ったルームしか見ないので、この欠陥を捕まえない。",
  },
  {
    id: 31,
    label: "timer の状態を遅延生成しない（poker で作ったルームへ timer から入れない）",
    patch: "m31-timer-state-not-lazily-created.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/live-ws.tool-entry.test.ts"],
    note:
      "#95 S5b（D8）。m30 の裏返し。**片方だけ遅延生成にしても気づけない**ので、" +
      "両方向に変異を置く。",
  },
  {
    id: 32,
    label: "退出しても票を捨てない（名簿に居ない人の票が集計に混ざる）",
    patch: "m32-discard-vote-noop.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/live-ws.tool-entry.test.ts"],
    note:
      "#95 S5b（R8）。S4a では到達経路が無く実装ごと落としていた。1 つのルームが" +
      "両ツールを持てるようになって経路が生まれたので、呼び出し元ごと戻した。" +
      "**`packages/poker-core` を変異させ、配線側のテストで殺す**（純関数のテストだけだと" +
      "呼び出し元が外れても緑のまま）。",
  },
  {
    id: 36,
    label: "接続 URL の ?tool= を無視して常に timer の層へ流す",
    patch: "m36-tool-query-always-timer.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/ws-adapter-tool-query.test.ts"],
    note:
      "#95 S5c（#249）。入口を `/ws` の 1 本に畳んだので、**経路ではツールを決められない**。" +
      "振り分けの根拠はクエリだけになった。無視すると poker のコマンドが timer の " +
      "メッセージ層へ落ち、**繋がるのにコマンドが通らない**という静かな壊れ方をする。" +
      "`?tool=` 無し（ハブ）は変えないので、**ハブの接続を見るテストでは緑のまま**である。" +
      "#590 で一覧から導く形に作り直した。",
  },
  // id 39・40（「新しいセッション」でロビーへ戻るときに前のお題を落とす規則を壊す。#273）は
  // #91 PR 3 で削除した。お題は timer のルームの状態ではなくなり、落とす規則ごと廃止した
  // （spec T11。お題は掲げた人が下ろすまで残る）。番号は詰めない。
  {
    id: 41,
    label: "seatSkipReason から一時離脱の優先を削る",
    patch: "m41-seat-skip-reason-ignores-standdown.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/timer-snapshot-dto.test.ts"],
    note:
      "#276 D3。一時離脱（entry.eligible === false）は在席より先に見る。" +
      "削ると、timer に在席したまま一時離脱している人の理由が null（番が回る）に" +
      "化けるか、away/disconnected という別の理由に化ける。" +
      "**画面が言う理由とサーバーの判断がずれる**という #276 そのものの欠陥。",
  },
  {
    id: 42,
    label: "snapshot の nextIndex を (currentIndex + 1) % len へ戻す",
    patch: "m42-next-index-naive.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/timer-snapshot-dto.test.ts", "test/handlers.driver-advance.test.ts"],
    note:
      "#276 が直した欠陥そのもの。飛ばされる席を数に入れるため、画面が出す「次」と" +
      "実際の交代先が食い違う。殺せないなら、直したことの証拠が無い。",
  },
  // id 43〜47（お題の生成の帳簿 `ProblemDelegator` と `pickFallback` を壊す。#283）は
  // #91 PR 3 で削除した。`problem-delegation.ts` と timer-core の `problem.ts` が実装ごと消えた
  // （お題の生成はお題ツールの `TopicGenerator` が担う。そちらは m80 などが守る）。番号は詰めない。
  {
    id: 69,
    label: "繰り上げの在席優先を潰す（presenceRank が常に同じ値を返す）",
    patch: "m69-pick-promotion-target-presence-rank-flat.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/pick-promotion-target.test.ts"],
    note:
      "#290・D2。`presenceRank` が在席・離席を区別しなくなると、joinedAt の早い順だけで" +
      "繰り上げ先が決まる。**先に参加した離席者が、後から来た在席者より優先される** —— " +
      "#276 が扱った「席は在るのに誰も居ない」状態を、繰り上げ自身が作り直すことになる。",
  },
  {
    id: 96,
    label: "お題の配信先から timer を落とす",
    patch: "m96-topic-broadcast-drops-timer.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/live-ws.topic.test.ts"],
    note:
      "#91 PR 3・spec T3・E2。`TOPIC_RECIPIENT_TOOLS` から `TOOL_TIMER` を落とす。" +
      "timer を開いている人には、お題の掲げ直しも取り下げも届かなくなる" +
      "（参加の直後の 1 通だけが届き、そのあと古いお題を読み続ける）。" +
      "#590 で一覧から導く形に作り直した。",
  },
  {
    id: 97,
    label: "お題を掲げて完了したときだけ完成記録を作る",
    patch: "m97-record-only-with-topic.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/handlers.lifecycle.test.ts"],
    note:
      "#91 PR 3・spec T9・E17。`SessionCompleted` で `event.topicTitle === null` なら記録を作らずに" +
      "celebration へ移す。お題なしが既定なので、大半のセッションで完成記録が消える" +
      "（#273 の欠陥の拡大版）。",
  },
  {
    id: 98,
    label: "timer の参加でいまのお題を送らない",
    patch: "m98-timer-join-skips-topic.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/live-ws.topic.test.ts"],
    note:
      "#91 PR 3・E4。timer の `room.join`（`command-handlers/room-join.ts`）から" +
      "`topicBroadcaster.sendCurrent` を消す。後から timer を開いた人・再読込した人は、" +
      "次にお題が掲げ直されるまで、いま掲げられているお題を読めない。",
  },
  {
    id: 105,
    label: "完了の topicTitle をお題の保管から埋めない（常に null）",
    patch: "m105-complete-skips-topic-title.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/handlers.lifecycle.test.ts"],
    note:
      "#91 PR 3・spec T9・E17。`handleRoomCommand` で `session.complete` の `topicTitle` を埋める" +
      "3 行を消す。お題を掲げて完了しても、完成記録はすべて「お題なし」になる。",
  },
  {
    id: 108,
    label: "ハブの room.join が二重参加を拒まない",
    patch: "m108-hub-join-allows-double.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/live-ws.hub.test.ts"],
    note:
      "#91 PR 3（Task 5 のレビュー）。`hub-handlers.ts` の `room.join` から `isInAnyRoom` による" +
      "拒否を外す。1 本のハブ接続が 2 つのルームの名簿に載り（同じルームなら人数が増え）、" +
      "お題の配信先と在席の数え上げがずれる。",
  },
  {
    id: 109,
    label: "サーバーの完成記録の表示名を輪ではなく名簿の並びから引く",
    patch: "m109-record-names-from-roster-order.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/handlers.lifecycle.test.ts"],
    note:
      "#294 → #91 PR 3（Task 6）。m72 の引き継ぎ（端末が記録を組み立てなくなり、性質の住所が" +
      "サーバーへ移った）。記録の `members` は `driverCounts` と添字で対になって描かれる" +
      "（timer-web の `ui/Summary.tsx`）ので、**別人の回数が別人の名前の横に並ぶ**。" +
      "名簿は輪の外の人も含み、代理を含まないので長さも合わない。",
  },
  {
    id: 110,
    label: "ハブの room.create が二重参加を拒まない",
    patch: "m110-hub-create-allows-double.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/live-ws.hub.test.ts"],
    note:
      "#91 PR 3（Task 5 のレビュー）。m108 の片割れ。既にルームに居るハブ接続が新しいルームを" +
      "作れてしまい、1 本の接続が 2 つのルームの名簿に載る。1 本の変異で両方を外すと" +
      "片方のテストだけで殺せてしまうので、入口ごとに分けた。",
  },
  {
    id: 160,
    label: "ルーム破棄でルーレットの状態を消さない",
    patch: "m160-destroy-keeps-roulette.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/destroy-room.test.ts"],
    note: "#94 E10・spec §5.4。破棄したルームのコードを引き継いだ別のルームに、古い一周の記録が残る。",
  },
  {
    id: 156,
    label: "ゲストの名前を表示名の規約に通さない",
    patch: "m156-guest-name-skips-display-rule.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/roulette-handlers.test.ts"],
    note: "#94 E13・spec R13。空白だけ・不可視文字だけの名前が全員の画面に出る。",
  },
  {
    id: 161,
    label: "elapsedMs を回した時点の値のまま送る",
    patch: "m161-elapsed-sent-as-started.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/roulette-handlers.test.ts"],
    note: "#94 E7・E8・spec R5。回転の途中で参加した接続で見る（回した直後の 1 通では見分けが付かない）。",
  },
  {
    id: 150,
    label: "ハブの層からルーレットのハンドラも呼ぶ",
    patch: "m150-hub-message-reaches-roulette.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/live-ws.roulette.test.ts"],
    note: "#94 E9・spec R11。ルーレットの層は『ルーレットとして在席しているか』で 2 段目を守るので状態は変わらないが、ハブの接続が 2 通目の拒否を受け取る。4 種の接続で拒否が 1 通ずつであることを見る。 #591 で、WsAdapter へ渡す表（`raw`）に合わせてパッチを作り直した（壊し方は同じ）。",
  },
  {
    id: 158,
    label: "名簿の宛先からルーレットの接続を落とす",
    patch: "m158-roster-excludes-roulette.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/live-ws.roulette.test.ts"],
    note: "#94 E11・spec R14。ルーレットの画面が入る人を描けない。",
  },
  {
    id: 159,
    label: "お題の配信先からルーレットを落とす",
    patch: "m159-topic-excludes-roulette.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/live-ws.roulette.test.ts"],
    note: "#94 E12・spec R15。ルーレットの画面が『お題「…」の進行役を決めます』を出せない。#590 で一覧から導く形に作り直した。",
  },
  {
    id: 167,
    label: "ルーレットの接続の受理で onConnect を通さない",
    patch: "m167-roulette-skips-on-connect.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/live-ws.roulette.test.ts"],
    note: "#94 §5.2。poker の早期 return に足す。レート制限の鍵が接続 ID に落ち、room.join の総当たりが接続を張り直すだけで枠を回避できる。",
  },
  {
    id: 171,
    label: "ルーレットの commit が状態の変わらないときも保管・配信する",
    patch: "m171-commit-publishes-unchanged.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/roulette-handlers.test.ts"],
    note: "#94 §5.2（PR #355 のレビュー）。知らない ID の押下や連打のたびに全接続へ同じフレームが飛ぶ。",
  },
  {
    id: 172,
    label: "回す要求の失敗の経路で状態を保管する",
    patch: "m172-failed-spin-stores-pruned.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/roulette-handlers.test.ts"],
    note: "#94 §5.2（PR #355 のレビュー）。名簿から消えた記録を落とした状態を保管だけして配らず、保管と画面が食い違う。",
  },
  {
    id: 240,
    label: "INVALID_SETTLE を受けてもログを残さない",
    patch: "m240-invalid-settle-without-log.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/roulette-handlers.test.ts"],
    note: "#382。**対応表より後に足した変異。** 乱数源の契約違反の片方だけが痕跡を残さない元の欠陥。内部の誤りを本番で知る手がかりが消える。",
  },
  {
    id: 241,
    label: "INVALID_SETTLE のログを error より軽い水準にする",
    patch: "m241-invalid-settle-log-below-error.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/roulette-handlers.test.ts"],
    note: "#382。**対応表より後に足した変異。** INVALID_RANDOM の行（error）と水準を揃える。warn では error を拾う監視から外れる。",
  },
  {
    id: 242,
    label: "INVALID_SETTLE を INVALID_RANDOM と同じ行で残す",
    patch: "m242-invalid-settle-logs-as-range-error.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/roulette-handlers.test.ts"],
    note: "#382。**対応表より後に足した変異。** 2 つの契約違反がログで区別できなくなる（理由を語彙に置いた意味が消える）。",
  },
  {
    id: 243,
    label: "乱数源の契約違反の判定を全失敗に広げる",
    patch: "m243-violation-check-always-true.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/roulette-handlers.test.ts"],
    note: "#382（/code-review）。**対応表より後に足した変異。** `isRandomViolation` を常に真にする。人数不足など利用者の操作で起きる失敗が、契約違反として扱われる（本物の違反でない失敗にログと INTERNAL_ERROR を返す）。",
  },
  {
    id: 244,
    label: "INVALID_RANDOM の reason を invalid-settle にする",
    patch: "m244-invalid-random-reason-is-invalid-settle.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/roulette-handlers.test.ts"],
    note: "#382（/code-review）。**対応表より後に足した変異。** 監視が reason で 2 つの契約違反を区別できなくなる。",
  },
  {
    id: 230,
    label: "timer の内部エラーが、また timer だけの別の文を返す",
    patch: "m230-timer-internal-error-own-text.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/connection-error-text.test.ts", "test/connection-error-text-sources.test.ts"],
    note:
      "#381。**対応表より後に足した変異。** timer の内部エラーのフレームを正本（`connectionErrorFrame`）から" +
      "取らず「内部エラーが発生しました」を直書きすると、timer だけ文が違う状態（#381 以前）に戻る。 #591 で、エラーフレームが定数（RAW_ERROR_FRAMES）になったのでパッチを作り直した（壊し方は同じ）。 #591 の見直しで、エラーフレームの定数名が CONNECTION_ERROR_FRAMES に変わったのでパッチを作り直した（壊し方は同じ）。",
  },
  {
    id: 231,
    label: "メッセージ層の reject で on-message-error を残さない",
    patch: "m231-reject-without-log.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/connection-error-text.test.ts"],
    note:
      "#381。**対応表より後に足した変異。** 非同期の失敗（reject）のログを落とすと、かつての timer のように" +
      "失敗が無言になる。4 つの接続で同じログが出ることを固定したテストが検出する。",
  },
  {
    id: 232,
    label: "on-message-error に、どの接続の失敗かを示す protocol を出さない",
    patch: "m232-log-without-protocol.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/connection-error-text.test.ts", "test/ws-adapter.message.test.ts"],
    note:
      "#381。**対応表より後に足した変異。** 4 つの接続が同じログ行を出すので、`protocol` が無いと" +
      "ログからどの接続の失敗か分からない。接続ごとの `protocol` の値を固定したテストが検出する。",
  },
  {
    id: 233,
    label: "poker の失敗のログに protocol を出さない",
    patch: "m233-poker-log-without-protocol.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/ws-adapter.message.test.ts", "test/connection-error-text.test.ts"],
    note:
      "#381。**対応表より後に足した変異。** poker の受け口は `createTextChannel` ではなく自前の `try/catch` でログを" +
      "出すので、m232 では検出されない。poker の隔離のテストが `protocol=poker` を固定している。",
  },
  {
    id: 234,
    label: "poker の close 失敗のログに protocol を出さない",
    patch: "m234-poker-close-failure-log-without-protocol.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/connection-error-text.test.ts"],
    note:
      "#381。**対応表より後に足した変異。** m233 は poker の失敗の 1 行目だけで、close 自体の失敗の 2 行目は" +
      "実 WS では起こしにくい。受け口を直接呼び、close も throw させるテストが検出する。",
  },
  {
    id: 253,
    label: "participant.remove が資格を見ずに次の担当を選ぶ",
    patch: "m253-participant-remove-without-ineligible.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/manual-skip-eligible.test.ts"],
    note:
      RESERVED_250_259 +
      "#376（PR #392 の 2 巡目）。運転中の人がルームを抜けると、一時離脱・不在の人に運転が回る（本番の経路）。",
  },
  {
    id: 254,
    label: "member.remove に資格の集合を埋めない",
    patch: "m254-member-remove-without-ineligible-filled.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/manual-skip-eligible.test.ts"],
    note:
      RESERVED_250_259 +
      "#376（PR #392 の 2 巡目）。decide は全員適格として次の担当を選び、一時離脱の人に運転が回る。",
  },
  {
    id: 211,
    label: "snapshot が直前のドライバーの席を送らない（常に null）",
    patch: "m211-dto-drops-previous-driver-index.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/timer-snapshot-dto.test.ts", "test/manual-skip-eligible.test.ts"],
    note: "#374。**対応表より後に足した変異。** 集約が正しくても wire に載らなければ画面はナビを出さない。",
  },
  {
    id: 215,
    label: "snapshot が、いまの運転者と同じ席を直前のドライバーとして送る",
    patch: "m215-dto-sends-current-as-previous.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/timer-snapshot-dto.test.ts"],
    note: "#374（PR #396 のレビュー）。**対応表より後に足した変異。** wire の注記（同じ席なら null）と食い違う。",
  },
  {
    id: 217,
    label: "名簿の変化で席の情報が変わっても timer の画面へ配らない",
    patch: "m217-tool-join-skips-timer-broadcast.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/live-ws.timer-seat-presence.test.ts", "test/save-roster.timer-seat.test.ts"],
    note: "#374。**対応表より後に足した変異。** timer から選択画面へ移った人が、ほかの人の timer で「未接続」のまま残り、ナビが隠れる。",
  },
  {
    id: 219,
    label: "呼び出し側が自分で配るときも timer へ配る（二重に配る）",
    patch: "m219-save-roster-double-broadcast.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/save-roster.timer-seat.test.ts"],
    note: "#374（PR #396 のレビュー）。**対応表より後に足した変異。** timer のコマンドで名簿が変わるたびに snapshot が 2 通届く。",
  },
  {
    id: 260,
    label: "上限まで空いたコードが出なくても、最後に引いたコードでルームを作る",
    patch: "m260-create-room-proceeds-with-taken-code.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/create-room.test.ts", "test/handlers.room.test.ts"],
    note: "#375。**対応表より後に足した変異。** 事後条件（返すコードは空いている）が外れ、既にあるルームを上書きする。",
  },
  {
    id: 261,
    label: "poker のルーム ID が上限まで空かなくても、最後に引いた ID で作る",
    patch: "m261-poker-room-id-returns-taken-id.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/poker/create-sync-server.substitution.test.ts"],
    note: "#375。**対応表より後に足した変異。** 既にあるルーム（名簿・ラウンド）を上書きする。",
  },
  {
    id: 263,
    label: "timer の受け口が合言葉の長さの規約を当てない",
    patch: "m263-timer-receiver-skips-passphrase-rule.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/live-ws.passphrase-limit.test.ts"],
    note: "#377。**対応表より後に足した変異。** timer の wire スキーマは形だけを見るので、timer の入口だけが上限なしになる。",
  },
  {
    id: 265,
    label: "timer の既定のエラーの文言だけを句点付きに戻す",
    patch: "m265-timer-default-error-with-period.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/default-error-text.test.ts"],
    note: "#378。**対応表より後に足した変異。** コードの分からないエラーの文言が、timer だけほかのツールと違う。",
  },
  {
    id: 294,
    label: "交代が無くても休憩を判定する",
    patch: "m294-break-after-switch-without-switch-check.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/break-after-switch.test.ts"],
    note: "#402。**対応表より後に足した変異。** 交代の無いコミット（メモ更新など）のあとに休憩に入る。",
  },
  {
    id: 295,
    label: "休憩明けの運転者の繰り上げを外す",
    patch: "m295-break-end-skips-advance.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/break-after-switch.test.ts"],
    note: "#402。**対応表より後に足した変異。** 席を外した運転者のまま休憩が明ける。",
  },
  {
    id: 306,
    label: "同期サーバーが送られた人数を使わない",
    patch: "m306-sync-pick-set-ignores-count.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/roulette-handlers.test.ts"],
    note: "#401 PR 1・spec M2・E1。人数を変えても全員の画面が 1 人のまま。",
  },
  {
    id: 364,
    label: "next-round を次のアイテムへ向ける",
    patch: "m364-sync-next-round-closes-group.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/poker/estimate-log.test.ts", "test/poker/next-round.test.ts"],
    note: "#93。古いクライアントの next-round で束が閉じ item が消える。",
  },
  {
    id: 326,
    label: "同期サーバーが決め方を使わない",
    patch: "m326-sync-mode-set-ignores-mode.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/roulette-handlers.test.ts"],
    note: "#401 順番に回す T1。同期サーバーが送られた決め方を使わない。1 回で決めるへ戻せない。",
  },
  {
    id: 344,
    label: "押した人の名前が載らない",
    patch: "m344-sync-stop-drops-presser.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/roulette-handlers.test.ts"],
    note: "#401 押して止める §4.1。同期サーバーが押した人の名前を載せない。「○○ さんが止めました」が出ない。",
  },
  {
    id: 374,
    label: "同期サーバーが止まり方を引かない",
    patch: "m374-sync-never-draws-style.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/roulette-handlers.test.ts"],
    note: "#420 spec S1。同期サーバーが止まり方の乱数を渡さない。変わった止まり方が一度も出ない。",
  },
  {
    id: 394,
    label: "commitRoomAction が名簿に居ない人を通す",
    patch: "m394-sync-commit-room-action-skips-roster-check.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/poker/commit-room-action.test.ts"],
    note: "#419。**対応表より後に足した変異。** 390〜399 は #419 に割り当てた。G-9。片付けで外された人の接続が状態を動かす。",
  },
  {
    id: 395,
    label: "remove-participant が接続中の人も外す",
    patch: "m395-sync-remove-participant-removes-connected.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/poker/commit-room-action.test.ts"],
    note: "#419。**対応表より後に足した変異。** 390〜399 は #419 に割り当てた。G-5。dispatch の門だけから接続中の対象を拒む条件を抜く。m395 は dispatch 側の門、m398 は removeFromRoom 側の門を守る。殺すテストは removeFromRoom を呼ばれたら throw するスタブにした commit-room-action.test.ts の dispatch 側の門。",
  },
  {
    id: 396,
    label: "removeFromRoom が timer の状態の無いルームで timers.put する",
    patch: "m396-sync-remove-from-room-creates-timer.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/poker/remove-participant.test.ts"],
    note: "#419。**対応表より後に足した変異。** 390〜399 は #419 に割り当てた。G-6。poker だけのルームに timer の初期状態ができ、のちの timer 入室の遅延生成（D8）が働かない。",
  },
  {
    id: 398,
    label: "removeFromRoom の二段目の門が接続中の対象を拒まない",
    patch: "m398-sync-remove-from-room-gate-skips-connected.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/room-removal.test.ts"],
    note: "#419。**対応表より後に足した変異。** 390〜399 は #419 に割り当てた。G-5。m395 は dispatch 側の門、m398 は removeFromRoom 側の門だけを守る。removeFromRoom の「接続中の対象を拒む条件」だけを外す（dispatch の門は触らない）ので、dispatch を通らずに直接呼ぶ単体テストだけが殺せる。",
  },
  {
    id: 413,
    label: "同期サーバーが set-group-item を受けても名前を捨てる",
    patch: "m413-sync-set-group-item-drops-name.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/poker/estimate-log.test.ts"],
    note: "#427 設計 E。dispatch の枝が ok(round) を返し、束の名前が変わらない。",
  },
  {
    id: 439,
    label: "ルーム破棄で進行タイマーの状態を消さない",
    patch: "m439-destroy-keeps-agenda.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/destroy-room.test.ts"],
    note: "#429 設計 §5.2。ルーム破棄で進行タイマーの状態を消さない。破棄したルームのコードを引き継いだ別のルームに、古い進行の状態が残る。",
  },
  {
    id: 440,
    label: "延長しても自動で次へ進む期限を張り直さない",
    patch: "m440-extend-does-not-rearm.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/agenda-handlers.test.ts"],
    note: "#429 延長しても期限を張り直さない。延長した区切りが、元の期限で自動で次へ進んでしまう。",
  },
  {
    id: 438,
    label: "ハブの層から進行タイマーのハンドラも呼ぶ",
    patch: "m438-hub-message-reaches-agenda.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/live-ws.agenda.test.ts"],
    note: "#429 進行タイマーの層は『進行タイマーとして在席しているか』で 2 段目を守るので状態は変わらないが、ハブの接続が 2 通目の拒否を受け取る。5 種の接続で拒否が 1 通ずつであることを見る。 #591 で、WsAdapter へ渡す表（`raw`）に合わせてパッチを作り直した（壊し方は同じ）。",
  },
  {
    id: 441,
    label: "お題の宛先から進行タイマーの接続を外す",
    patch: "m441-topic-excludes-agenda.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/live-ws.agenda.test.ts"],
    note: "#429 進行タイマーを開いている人に、お題の掲げ直しも取り下げも届かなくなる。#590 で一覧から導く形に作り直した。",
  },
  {
    id: 442,
    label: "進行タイマーの接続の受理で onConnect を通さない",
    patch: "m442-agenda-skips-on-connect.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/live-ws.agenda.test.ts"],
    note: "#429 poker の早期 return に足す。レート制限の鍵が接続 ID に落ち、room.join の総当たりが接続を張り直すだけで枠を回避できる。",
  },
  {
    id: 443,
    label: "途中参加の画面へ届く経過が開始の瞬間で計られ 0 になる",
    patch: "m443-elapsed-sent-as-zero-on-join.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/agenda-handlers.test.ts"],
    note: "#429 状態を送るとき、経過を送る時点でなく開始の瞬間で計り、途中参加の画面の経過が 0 になる。publish の経路の経過にも効く。",
  },
  {
    id: 451,
    label: "操作を当てる前に自動で次へ進めない",
    patch: "m451-command-skips-advance-if-due.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/agenda-handlers.test.ts"],
    note: "#429 PR #431 のレビュー。期限を過ぎてから予約が発火するまでの隙に届いた操作が古い区切りに当たり、所要が持ち時間を超えて確定し、一時停止なら終わったはずの区切りで止まる。",
  },
  {
    id: 505,
    label: "配信が受け手ごとでなく全員へ同じ投影を送る",
    patch: "m505-broadcast-one-view-to-all.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/checkin-handlers.test.ts"],
    note: "#406 段 2。開く前に名簿の先頭の人の札が全員へ届く（設計 §6・E5）。匿名をサーバーで守る変異。",
  },
  {
    id: 506,
    label: "札を出す人をチェックインでなくルームの在席で数える",
    patch: "m506-players-by-presence-not-tool.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/checkin-handlers.test.ts"],
    note: "#406 段 2。分母の誤り（選択画面〔ハブ〕だけに居る人が数えられ、チェックインを開いている全員が出しても開かない。判断 10）。匿名の漏れではなく、自動で開く判断が狂う実害を固定する。",
  },
  {
    id: 507,
    label: "名簿の変化で自動公開を測り直さない",
    patch: "m507-roster-change-skips-auto-reveal.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/checkin-handlers.test.ts"],
    note: "#406 段 2。最後のまだの人がタブを閉じても、残った全員が出していながら開かない（Review Focus 3）。",
  },
  {
    id: 508,
    label: "合成ルートで名簿の変化をチェックインへ渡さない",
    patch: "m508-roster-hook-unwired.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/live-ws.checkin.test.ts"],
    note: "#406 段 2。ハンドラの試験は rosterChanged を直に呼ぶので緑のまま。実 WS で、まだの人が閉じても開かないことを見る（Review Focus 3）。 #591 で、名簿配信の契機が道具の表を回す形になったのでパッチを作り直した（壊し方は同じ）。",
  },
  {
    id: 509,
    label: "チェックインの接続の受け口がハブの層へ渡す",
    patch: "m509-hub-message-reaches-checkin.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/ws-adapter-tool-query.test.ts", "test/live-ws.checkin.test.ts"],
    note: "#406 段 2。?tool=checkin の振り分けを崩す。チェックインの接続の札の操作がハブの層で拒まれる。 #591 で、受け口を表から作る形になったのでパッチを作り直した（壊し方は同じ）。 #591 の見直しで、受け口を作る行が mapRawTools になったのでパッチを作り直した（壊し方は同じ）。",
  },
  {
    id: 510,
    label: "ルーム破棄でチェックインの状態を消さない",
    patch: "m510-destroy-keeps-checkin.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/destroy-room.test.ts"],
    note: "#406 段 2。破棄したルームのコードを引き継いだ別のルームに、古い回の札が残る。",
  },
  {
    id: 511,
    label: "お題の宛先からチェックインの接続を外す",
    patch: "m511-topic-excludes-checkin.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/live-ws.checkin.test.ts"],
    note: "#406 段 2。チェックインを開いている人に、お題の掲げ直しも取り下げも届かなくなる。#590 で一覧から導く形に作り直した。",
  },
  {
    id: 512,
    label: "チェックインの接続の受理で onConnect を通さない",
    patch: "m512-checkin-skips-on-connect.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/live-ws.checkin.test.ts"],
    note: "#406 段 2。poker の早期 return に足す。レート制限の鍵が接続 ID に落ち、room.join の総当たりが接続を張り直すだけで枠を回避できる。",
  },
  {
    id: 523,
    label: "切断による自動公開に猶予を置かない",
    patch: "m523-disconnect-reveals-without-grace.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/checkin-handlers.test.ts"],
    note:
      "#406 PR のレビューの修正。まだの人が再読み込みで一瞬切れただけで匿名の回が開き、戻った人には山 1 枚で残った人の札が分かる（ADR 0028）。" +
      "統括の判断で帯を 523 まで広げた。",
  },
  {
    id: 544,
    label: "ゲームの最中も見積もりの操作を通す",
    patch: "m544-vote-during-game.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/poker/card-game.test.ts"],
    note: "#403 G-11。テーブルに隠れた画面の裏で見積もりが動く。拒むのは振り分けの受けてよい操作の一覧 1 か所（コードレビュー 2026-10-28 の指摘 7 でドメインの 4 か所から寄せた）。",
  },
  {
    id: 570,
    label: "同期サーバーが束の名前に表示名の規約を当てない",
    patch: "m570-sync-batch-skips-name-rule.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/roulette-handlers.test.ts"],
    note: "#458。`roulette.guest.addMany` が `applyDisplayNameRule` を通さず生の名前を足す。制御文字や見えない名前が円盤に入り、正規化しないので同名の判定もすり抜ける。",
  },
  {
    id: 916,
    label: "poker の受け口の上限の判定を `bytes > max` から `bytes >= max` にする",
    patch: "m916-poker-frame-limit-inclusive.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/poker/guards.test.ts"],
    note: RESERVED_910_919 + " " + "#521。フレームの上限（poker の受け口）の代表。上限ちょうどのメッセージが message-too-large で弾かれる。",
  },
  {
    id: 919,
    label: "テキスト受け口（hub・topic・roulette・agenda・checkin・timer）の上限の判定を `bytes > max` から `bytes >= max` にする",
    patch: "m919-text-frame-limit-inclusive.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/ws-adapter.message.test.ts"],
    note: RESERVED_910_919 + " " + "#521。フレームの上限（テキストの受け口。createTextChannel 経由の全ツール）の代表。上限ちょうど（64KB）のメッセージが MESSAGE_TOO_LARGE で弾かれる。",
  },
  {
    id: 1080,
    label: "handleDisconnect が、ドライバーでない人の切断も「現ドライバーの切断」と見なす",
    patch: "m1080-presence-disconnect-any-participant-is-driver.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/driver-absence.test.ts"],
    note: RESERVED_1080_1089 + " " + "#566。ドライバーの切断の猶予中に別の人が切断すると、保留中のドライバー不在タイマーが別の人のものに張り替わり、繰り上げが失われる。",
  },
  {
    id: 1081,
    label: "handleDisconnect が、タイマーから居なくなった人の切断なら、稼働中か・現ドライバーかを問わず不在タイマーを張る（running && isCurrentDriver を || でつなぐ）",
    patch: "m1081-presence-disconnect-schedules-when-not-watching.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/driver-absence.test.ts"],
    note: RESERVED_1080_1089 + " " + "#566。ドライバーでない人の切断が、保留中のドライバー不在タイマーを上書きして消す。",
  },
  {
    id: 1082,
    label: "ドライバー不在の発火時に、セッションが稼働中かを見ない",
    patch: "m1082-presence-absence-fires-when-clock-stopped.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/driver-absence.test.ts"],
    note: RESERVED_1080_1089 + " " + "#566。猶予中に別の人がタイマーを止めても、止まったセッションで繰り上げが発火する。",
  },
  {
    id: 1083,
    label: "ドライバー不在の発火時に、現ドライバーが同一人物かを見ない",
    patch: "m1083-presence-absence-fires-after-driver-changed.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/driver-absence.test.ts"],
    note: RESERVED_1080_1089 + " " + "#566。猶予中に別の人が手動でドライバーを進めても、古い切断のタイマーが新しいドライバーを重ねて繰り上げる。",
  },
  {
    id: 1600,
    label: "isKnownToolId が常に true を返す（?tool= の許可リストが消える）",
    patch: "m1600-is-known-tool-id-always-true.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/ws/connection-gate.test.ts"],
    note: RESERVED_1600_1619 + " " + "#590。許可リストに無い宣言（?tool=hub・?tool=Timer）が unknown にならず、「繋がるのにコマンドが通らない」静かな壊れ方になる。",
  },
  {
    id: 1601,
    label: "TOOL_IDS から TOOL_CHECKIN を落とす",
    patch: "m1601-tool-ids-drops-checkin.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/ws/connection-gate.test.ts"],
    note: RESERVED_1600_1619 + " " + "#590。一覧から導く許可リストが checkin を知らなくなり、チェックインの接続が unknown に落ちて拒否される。",
  },
  {
    id: 1602,
    label: "isKnownToolId を前方一致（startsWith）にする",
    patch: "m1602-is-known-tool-id-prefix-match.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/ws/connection-gate.test.ts"],
    note: RESERVED_1600_1619 + " " + "#590 の敵対的レビュー（記録 4）。綴りの末尾に余計な字がついた宣言（?tool=timerx）が unknown にならずに通る。述語にした今は 1 行で開く穴。",
  },
  {
    id: 1620,
    label: "前方参照（late）が、値が入る前に引かれても落ちずに undefined を返す",
    patch: "m1620-late-get-returns-undefined.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/assembly-late.test.ts"],
    note: RESERVED_1620_1639 + " " + "#591。組み立ての順序の誤りが、名前つきの例外ではなく後ろの TypeError になる。",
  },
  {
    id: 1621,
    label: "前方参照（late）が、2 度目の値の差し替えを許す",
    patch: "m1621-late-set-allows-overwrite.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/assembly-late.test.ts"],
    note: RESERVED_1620_1639 + " " + "#591。組み立ての誤りで、先に入れた値が黙って差し替わる。",
  },
  {
    id: 1622,
    label: "生テキストのツールの表からハブを落とす",
    patch: "m1622-raw-tool-ids-drops-hub.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/ws/raw-tools.test.ts"],
    note: RESERVED_1620_1639 + " " + "#591。ハブの受け口が作られず、`?tool=` 無しの接続が受け口を持たない。",
  },
  {
    id: 1623,
    label: "表から作る生テキストの受け口が、ログの protocol を常に hub にする",
    patch: "m1623-raw-channel-protocol-always-hub.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/connection-error-text.test.ts"],
    note: RESERVED_1620_1639 + " " + "#591。受け口を表から作るとき、鍵をそのまま `protocol` へ渡す部分（以前は行ごとに手で書いていた名前）。取り違えると接続ごとの `protocol=` の値がずれる。",
  },
  {
    id: 1624,
    label: "表から導く to.<ツール>.broadcast が、宛先の先頭 1 本にしか送らない",
    patch: "m1624-outbound-broadcast-first-only.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/ws-adapter.message.test.ts"],
    note: RESERVED_1620_1639 + " " + "#591。以前は 8 つの手書きのメソッドが持っていた「宛先にだけ全員届く」を、表から導く 1 つの実装が持つ。",
  },
  {
    id: 1625,
    label: "破棄の共通経路へ渡す束からチェックインの分を落とす",
    patch: "m1625-destroy-drops-checkin-part.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/live-ws.checkin.test.ts", "test/live-ws.topic.test.ts"],
    note: RESERVED_1620_1639 + " " + "#591。各道具の組み立てが返す `destroy` を展開して渡す形にしたので、展開の行を落とすと実行時にも検出される（型検査も落ちる）。",
  },
  {
    id: 1628,
    label: "チェックインにも実行時に broadcast を作る（旗の表を読まない）",
    patch: "m1628-outbound-always-has-broadcast.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/ws/raw-tools.test.ts"],
    note: RESERVED_1620_1639 + " " + "#591。型は表のままなので型検査は緑で、実行時にだけ全員へ同じものを送る口ができる（チェックインは受け手ごとに中身が違う・#406）。",
  },
  {
    id: 1629,
    label: "破棄の束の合成（mergeDisjoint）が、重なった鍵を後勝ちで黙って上書きする",
    patch: "m1629-merge-disjoint-last-wins.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/assembly-late.test.ts"],
    note: RESERVED_1620_1639 + " " + "#591。片方の道具の保管が破棄から黙って外れる。",
  },
  {
    id: 2314,
    label: "同期サーバーが、小見出しから引くコマンドの小見出しを使わない",
    patch: "m2314-sync-draw-group-fixed-group.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/checkin-handlers.test.ts"],
    note: RESERVED_2300_2339 + " " + "#635。どの小見出しのランダムを押しても、同じ小見出しから引かれる。",
  },
  // id 2323（同期サーバーが、古い画面の側のくじを側の全部から引く）は #655 で削除した。
  // #635 より前の画面のための側のくじのコマンドを接続から外し、守っていた性質が概念ごと無くなったためである。
  // 番号は詰めない —— 過去の記録が id で変異を指しているため。
  {
    id: 1760,
    label: "お題の合言葉（ai.unlock）のレート判定へ、単調時計でなく壁時計の now を渡す",
    patch: "m1760-topic-unlock-uses-wall-clock.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/rate-limit-monotonic-clock.test.ts"],
    note: RESERVED_1760_1779 + " " + "#596。壁時計と単調時計は同じ number で型では混ざる。壁時計が NTP で戻ると窓が壊れ、総当たりを止められなくなる。",
  },
  {
    id: 1761,
    label: "poker のレート制限のゲートが、消費のときに単調時計を読み直す（判定と別の時刻になる）",
    patch: "m1761-poker-gate-rereads-clock.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/rate-limit-monotonic-clock.test.ts"],
    note: RESERVED_1760_1779 + " " + "#596。時計は 1 判定につき 1 度だけ読む契約。別の時刻を渡すと差のぶんトークンが補充され、判定と消費が食い違う。",
  },
  {
    id: 1762,
    label: "復帰の判定が、有効な復帰の組でも成立させない（常に miss を返す）",
    patch: "m1762-resume-never-succeeds.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/room-entry.test.ts"],
    note: RESERVED_1760_1779 + " " + "#596。復帰が成立しないと、正規の復帰客が合言葉の関門へ回されて入れなくなる（関門は ResumeMiss を要求する型）。",
  },
  {
    id: 1763,
    label: "poker の join 完了で、joined を保管と配信の後に送る（room-state が joined より先に届く）",
    patch: "m1763-poker-join-sends-joined-after-state.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/poker/handler-order-contracts.test.ts"],
    note: RESERVED_1760_1779 + " " + "#596。completeJoin の順序の不変条件（socket 登録 → 接続状態 → joined → 保管と配信）。画面は joined で自分の ID を知る前に状態を受ける。",
  },
  {
    id: 1764,
    label: "poker の join 完了で、socket の登録を保管と配信の後に回す（本人に最初の room-state が届かない）",
    patch: "m1764-poker-join-attaches-socket-after-state.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/poker/handler-order-contracts.test.ts"],
    note: RESERVED_1760_1779 + " " + "#596。登録より先に配信すると、入った本人だけが最初の状態を受け取れず、次の更新まで画面が空になる。",
  },
  {
    id: 1765,
    label: "名簿から外す退出で、poker の票の後始末を名簿の更新より先に流す（古い名簿で配信し書き戻す）",
    patch: "m1765-poker-discard-before-roster-saved.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/poker/handler-order-contracts.test.ts"],
    note: RESERVED_1760_1779 + " " + "#596。handleParticipantRemoved は名簿を更新し終えた後に呼ぶ契約。逆だと外した幽霊が配信に載り、保管へ書き戻されて復活する。",
  },
  {
    id: 1766,
    label: "TopicGenerator.cancel が帳簿の配信（publish）まで行う",
    patch: "m1766-topic-cancel-publishes.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/topic-generation.test.ts"],
    note: RESERVED_1760_1779 + " " + "#596。cancel は帳簿を触らず、次の状態は呼び出し側が書く契約。cancel が配信すると、作り直す前の古い状態が全員へ届く。",
  },
  {
    id: 1767,
    label: "表示名を運ぶコマンドの一覧に、wire スキーマに displayName が無いコマンドを足す（一覧の腐り）",
    patch: "m1767-display-name-list-has-stale-entry.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/normalize-command-names.test.ts"],
    note: RESERVED_1760_1779 + " " + "#596。一覧は wire スキーマと同じ集合であることを突き合わせる。腐った一覧は表示名の無いコマンドを正規化へ通して落とす。",
  },
  {
    id: 1768,
    label: "コマンドの表示名の正規化が、空の判定を持つ規約を通さず normalizeDisplayName を直接呼ぶ",
    patch: "m1768-normalizer-called-outside-rule.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/display-name-rule-sources.test.ts"],
    note: RESERVED_1760_1779 + " " + "#596。正規化の結果は空になりうる（型は string）。空の可否を判定する applyDisplayNameRule 以外が呼ぶと、空の名前や巨大な名前が素通りする（S5a のハブの実害）。",
  },
  {
    id: 1769,
    label: "退出で、輪の最後の 1 席の持ち主を外すときの見学者の繰り上げを飛ばす",
    patch: "m1769-removal-skips-promotion-of-last-seat.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/room-removal.test.ts"],
    note: RESERVED_1760_1779 + " " + "#596。輪を空にしない不変条件（名簿に人が残るなら輪は空にならない）。空の輪は担当の居ない部屋になる。",
  },
  {
    id: 1775,
    label: "進行タイマーの期限の解除が、予約したハンドルを TimerPort.clear へ返さない（待ちが残る）",
    patch: "m1775-agenda-deadline-clear-keeps-timer.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/agenda-deadlines.test.ts"],
    note: RESERVED_1760_1779 + " " + "#596。TimerPort は set が返したハンドルをそのまま clear が受ける。返さないと解除したはずの期限が後で発火する。",
  },
  {
    id: 1776,
    label: "進行タイマーの期限の解除が、ハンドルの値が undefined の予約を「無い」と見て解除しない",
    patch: "m1776-agenda-clear-skips-undefined-handle.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/agenda-deadlines.test.ts"],
    note: RESERVED_1760_1779 + " " + "#596 のレビュー。TimerPort<H> の H は undefined を含みうる。値で有無を決めると、解除も表からの削除もされず待ちが残る。",
  },
  {
    id: 1777,
    label: "checkin の猶予の解除が、ハンドルの値が undefined のタイマーを「無い」と見て解除しない",
    patch: "m1777-checkin-grace-clear-skips-undefined-handle.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/checkin-handlers.test.ts"],
    note: RESERVED_1760_1779 + " " + "#596 のレビュー。解除されない猶予が残り、開いた後や破棄の後に発火して古い回を扱う。",
  },
  {
    id: 2430,
    label: "AI が使えないときの定型の落ち先で、型 refactoring の依頼だけを TDD の定型へ落とす",
    patch: "m2430-topic-ai-fallback-refactoring-to-tdd.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/topic-generation.test.ts"],
    note:
      "#634 のレビュー（PR #643）。topic-generation.ts の fallback。1 つの型だけの取り違えは、2 つの型しか見ない" +
      "縮退のテストをすり抜けた。壊れると、リファクタリングを選んで AI が使えなかった人に TDD のお題が出る。",
  },
  {
    id: 2000,
    label: "ハブが合言葉の有無を変えても名簿を配り直さない",
    patch: "m2000-hub-passphrase-set-no-roster-broadcast.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/live-ws.hub-passphrase.test.ts"],
    note: RESERVED_2000_2049 + " " + "#638。ハブ（玄関）の合言葉の設定。付いているかの印が画面に届かず、設定したのに「付いていません」のまま残る。",
  },
  {
    id: 2001,
    label: "合言葉の保持で前後の空白を落とさない",
    patch: "m2001-room-passphrase-not-trimmed.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/passphrase.test.ts"],
    note: RESERVED_2000_2049 + " " + "#638。参加側は前後の空白を落として比べるので、空白つきで設定された合言葉は、正しく打っても一致しない。空白だけの設定も解除にならない。",
  },
  {
    id: 2002,
    label: "名簿の合言葉の印を常に「付いていない」にする",
    patch: "m2002-roster-passphrase-marker-always-false.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/timer-ws-broadcaster.test.ts"],
    note: RESERVED_2000_2049 + " " + "#638。玄関が合言葉の付いたルームを「付いていません」と映し、設定した人が付いたか分からない（変更・解除の口も出ない）。",
  },
  {
    id: 2003,
    label: "組み立てで名簿の合言葉の印を保管から引かない",
    patch: "m2003-composition-root-passphrase-marker-unwired.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/live-ws.hub-passphrase.test.ts"],
    note: RESERVED_2000_2049 + " " + "#638。配信の単体試験は印を直に渡すので緑のまま、実 WS でだけ、設定しても名簿の印が立たないことが分かる。",
  },
  {
    id: 2004,
    label: "お題ツールの接続が合言葉の設定を受け付ける",
    patch: "m2004-topic-accepts-passphrase-set.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/live-ws.hub-passphrase.test.ts"],
    note: RESERVED_2000_2049 + " " + "#638。合言葉の設定はハブだけの言葉。道具の接続から届くと、振り分けの想定外の形がお題のコマンドの処理へ流れる。#723: 拒否を共通の骨組み（tool-message-handler.ts）へ寄せたので、壊す場所はそこ。壊すのはこの道具の接続だけ（ほかの道具の場合のテストでは検出されない）。",
  },
  {
    id: 2023,
    label: "すでに合言葉が付いているルームでは、合言葉の変更を無視する",
    patch: "m2023-room-passphrase-change-ignored.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/live-ws.hub-passphrase.test.ts","test/passphrase.test.ts"],
    note: RESERVED_2000_2049 + " " + "#638 のレビュー。変更したのに古い合言葉が効き続け、新しい合言葉で入れない（設定・変更・解除の「変更」を誰も確かめていなかった）。",
  },
  {
    id: 2024,
    label: "ルーレットの接続が合言葉の設定を受け付ける",
    patch: "m2024-roulette-accepts-passphrase-set.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/live-ws.hub-passphrase.test.ts"],
    note: RESERVED_2000_2049 + " " + "#638 のレビュー。合言葉の設定はハブだけの言葉。ルーレットの接続から届くと、振り分けの想定外の形がルーレットのコマンドの処理へ流れる。#723: 拒否を共通の骨組み（tool-message-handler.ts）へ寄せたので、壊す場所はそこ。壊すのはこの道具の接続だけ（ほかの道具の場合のテストでは検出されない）。",
  },
  {
    id: 2025,
    label: "進行タイマーの接続が合言葉の設定を受け付ける",
    patch: "m2025-agenda-accepts-passphrase-set.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/live-ws.hub-passphrase.test.ts"],
    note: RESERVED_2000_2049 + " " + "#638 のレビュー。進行タイマーの接続から届いた合言葉の設定が、進行タイマーのコマンドの処理へ流れる。#723: 拒否を共通の骨組み（tool-message-handler.ts）へ寄せたので、壊す場所はそこ。壊すのはこの道具の接続だけ（ほかの道具の場合のテストでは検出されない）。",
  },
  {
    id: 2026,
    label: "チェックインの接続が合言葉の設定を受け付ける",
    patch: "m2026-checkin-accepts-passphrase-set.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/live-ws.hub-passphrase.test.ts"],
    note: RESERVED_2000_2049 + " " + "#638 のレビュー。チェックインの接続から届いた合言葉の設定が、チェックインのコマンドの処理へ流れる。#723: 拒否を共通の骨組み（tool-message-handler.ts）へ寄せたので、壊す場所はそこ。壊すのはこの道具の接続だけ（ほかの道具の場合のテストでは検出されない）。",
  },
  {
    id: 2027,
    label: "合言葉の変更（印が変わらない）でも、名簿を全員へ配り直す",
    patch: "m2027-hub-passphrase-set-always-broadcast.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/live-ws.hub-passphrase.test.ts"],
    note: RESERVED_2000_2049 + " " + "#638 の code-review。名簿が変わらないのに各道具の名簿の変化の測り直し（チェックインの席・自動の開票）が走る。",
  },
  {
    id: 2028,
    label: "合言葉の変更（印が変わらない）で、送った人へ何も返さない",
    patch: "m2028-hub-passphrase-set-no-reply-to-sender.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/live-ws.hub-passphrase.test.ts"],
    note: RESERVED_2000_2049 + " " + "#638 の code-review。変更を送った人の画面に成功が届かず、設定の失敗の表示が消えないままになる。",
  },
  {
    id: 2097,
    label: "同期サーバーが動きを引かない",
    patch: "m2097-handler-no-random-motion.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/roulette-handlers.test.ts"],
    note: RESERVED_2080_2109 + " " + "#640 振る舞い 1。同期サーバーが動きの乱数を渡さず、変わった動きが一度も出ない。",
  },
  {
    id: 1980,
    label: "API キーが無いとき、旧 CLAUDE_CODE_OAUTH_TOKEN を API キーとして読む",
    patch: "m1980-config-falls-back-to-legacy-oauth-token.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/config-ai.test.ts"],
    note: RESERVED_1980_1999 + " " + "#459。config.ts。旧トークンが残った本番が、API キーに替えたつもりでサブスクの上限を消費し続ける。",
  },
  {
    id: 1981,
    label: "AI 子プロセスの env に親の環境をそのまま渡す",
    patch: "m1981-child-env-inherits-parent-env.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/claude-cli-topic-provider.test.ts"],
    note: RESERVED_1980_1999 + " " + "#459。claude-cli-topic-provider.ts。親の旧 OAuth トークンが子へ漏れ、API キーでなくサブスク側で認証・精算される。",
  },
  {
    id: 1982,
    label: "AI の有効判定が API キーを見ず、合言葉だけで有効にする",
    patch: "m1982-ai-ready-ignores-api-key.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/ai-budget.test.ts"],
    note: RESERVED_1980_1999 + " " + "#459。assembly/topic.ts。キー未設定でも AI が有効に見え、生成のたびに失敗する（定型への縮退が使われない）。",
  },
  {
    id: 1983,
    label: "exit 0 でも外側の is_error を見ず、result の埋め込みの JSON をお題の下書きとして返す",
    patch: "m1983-outer-is-error-ignored.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/claude-cli-topic-provider.test.ts"],
    note: RESERVED_1980_1999 + " " + "#459 の /code-review。claude-cli-topic-provider.ts。API のエラーの文が下書きとして扱われ、理由が検証の失敗としてログに出る。",
  },
  {
    id: 1984,
    label: "非ゼロ終了のとき、stdout の JSON の result を理由に含めない",
    patch: "m1984-exit-error-drops-stdout-reason.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/claude-cli-topic-provider.test.ts"],
    note: RESERVED_1980_1999 + " " + "#459 の /code-review。claude-cli-topic-provider.ts。クレジット切れの理由が stdout にだけ出る CLI で、失敗の文が空になり原因が分からない。",
  },
  {
    id: 1985,
    label: "旧トークンの警告の印が、API キーがあっても立つ",
    patch: "m1985-legacy-warning-ignores-api-key.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/config-ai.test.ts"],
    note: RESERVED_1980_1999 + " " + "#459 の /code-review。config.ts。切り替え済みの本番でも毎回警告が出て、本物の取り残しの警告が埋もれる。",
  },
  {
    id: 2494,
    label: "変わらない操作（同じ作業名の押し直し・古い取り消し）も全員へ配る",
    patch: "m2494-track-handlers-broadcast-noop.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/track-handlers.test.ts"],
    note: RESERVED_2470_2599 + " " + "ADR 0038 決定 6。",
  },
  {
    id: 2495,
    label: "うちわけの写しを、うちわけの接続でなくハブの接続へ配る",
    patch: "m2495-track-broadcast-to-hub.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/track-handlers.test.ts","test/live-ws.track.test.ts"],
    note: RESERVED_2470_2599 + " " + "宛先はうちわけの接続だけ。",
  },
  {
    id: 2496,
    label: "1 人でも不在なら、全員が不在と数える",
    patch: "m2496-track-autostop-any-absent.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/track-auto-stop.test.ts"],
    note: RESERVED_2470_2599 + " " + "ADR 0038 決定 7。誰かが見ているのに記録が止まる。",
  },
  {
    id: 2497,
    label: "全員切断の停止が、切断の時刻でなく猶予の後の時刻で閉じる",
    patch: "m2497-track-autostop-closes-at-fire-time.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/track-auto-stop.test.ts"],
    note: RESERVED_2470_2599 + " " + "FR-24。猶予のぶんが作業の時間に足される。",
  },
  {
    id: 2498,
    label: "不在のまま名簿が配られるたびに、猶予を張り直す",
    patch: "m2498-track-autostop-rearms.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/track-auto-stop.test.ts"],
    note: RESERVED_2470_2599 + " " + "古い予約が残り、覚える時刻が後ろへずれる。",
  },
  {
    id: 2499,
    label: "猶予の発火の時点で、誰かが戻っていても閉じる",
    patch: "m2499-track-autostop-fires-without-recheck.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/track-auto-stop.test.ts"],
    note: RESERVED_2470_2599 + " " + "古い予約の誤発火。",
  },
  {
    id: 2500,
    label: "ルーム破棄でうちわけの状態を消さない",
    patch: "m2500-destroy-keeps-track.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/destroy-room.test.ts"],
    note: RESERVED_2470_2599 + " " + "破棄したルームのコードを引き継いだ別のルームに、古い記録が残る。",
  },
  {
    id: 2501,
    label: "ルーム破棄でうちわけの全員切断の猶予を止めない",
    patch: "m2501-destroy-keeps-track-grace.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/destroy-room.test.ts"],
    note: RESERVED_2470_2599 + " " + "消えたルームの予約が残る。",
  },
  {
    id: 2502,
    label: "TOOL_IDS から TOOL_TRACK を落とす",
    patch: "m2502-tool-ids-drops-track.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/ws/connection-gate.test.ts"],
    note: RESERVED_2470_2599 + " " + "うちわけの接続が拒まれる。",
  },
  {
    id: 2510,
    label: "うちわけへ、小数の ms を返す単調時計をそのまま渡す",
    patch: "m2510-track-assembly-fractional-clock.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/live-ws.track.test.ts"],
    note: RESERVED_2470_2599 + " " + "#476 の /code-review。区切りの位置が小数になり、画面の ± のボタンが送る位置が境界（整数だけ）で拒まれる。",
  },
  {
    id: 2844,
    label: "snapshot の予告（nextIndex）を、ランダム交代でも輪の順で求める",
    patch: "m2844-random-rotation-forecast-walks-ring.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/random-rotation.test.ts"],
    note: RESERVED_2830_2879 + " " + "#660。画面の「次: 〈名前〉」と、実際に替わる人が食い違う。",
  },
  {
    id: 2845,
    label: "時間切れの交代（autoSwitch）が、ランダム交代の引く順を作り直す順列を渡さない",
    patch: "m2845-random-rotation-auto-switch-keeps-order.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/random-rotation.test.ts"],
    note: RESERVED_2830_2879 + " " + "#660。誰も「交代」を押さないセッションで、毎周が同じ並びになる。",
  },
  {
    id: 2846,
    label: "輪の順のモードでも、ランダム交代の順列を作る（乱数を引く）",
    patch: "m2846-random-rotation-draws-in-order-mode.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/random-rotation.test.ts"],
    note: RESERVED_2830_2879 + " " + "#660。使わない乱数を交代のたびに引く。",
  },
  {
    id: 2847,
    label: "開始（START）に、ランダム交代の引く順を作る順列を付けない",
    patch: "m2847-random-rotation-start-without-order.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/random-rotation.test.ts"],
    note: RESERVED_2830_2879 + " " + "#660。作成のときにランダムを選んだルームで、最初の交代が輪の順になる。",
  },
  {
    id: 2848,
    label: "リセット（2 回目以降の開始）に、ランダム交代の引く順を作る順列を付けない",
    patch: "m2848-random-rotation-reset-without-order.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/random-rotation.test.ts"],
    note: RESERVED_2830_2879 + " " + "#660。ロビーで入った人が、2 回目のセッションの最初の周だけ輪の順で並ぶ。",
  },
  {
    id: 2849,
    label: "ランダム交代を入れる設定に、最初の引く順を作る順列を付けない",
    patch: "m2849-random-rotation-enable-without-order.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/random-rotation.test.ts"],
    note: RESERVED_2830_2879 + " " + "#660。ランダムを選んだ直後の予告が、輪の隣の人になる。",
  },
  {
    id: 2850,
    label: "運転者の一時離脱・休憩明けの繰り上げが、ランダム交代の引く順を作り直す順列を渡さない",
    patch: "m2850-random-rotation-skip-advance-keeps-order.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/random-rotation.test.ts"],
    note: RESERVED_2830_2879 + " " + "#660。繰り上げのあとの並びが、前の周と同じになる。",
  },
  {
    id: 2857,
    label: "snapshot の session に、ランダム交代の袋（引く順・運転した人）を載せる",
    patch: "m2857-random-rotation-bag-leaks-to-wire.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/timer-snapshot-dto.test.ts"],
    note: RESERVED_2830_2879 + " " + "#660 のレビュー。次の次の人以降の順が画面へ配られる。",
  },
  {
    id: 2858,
    label: "手動の交代（SWITCH）に、ランダム交代の引く順を作り直す順列を付けない",
    patch: "m2858-random-rotation-manual-switch-keeps-order.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/random-rotation.test.ts"],
    note: RESERVED_2830_2879 + " " + "#660 のレビュー。「交代」を押して回すセッションで、毎周が同じ並びになる。",
  },
  {
    id: 3400,
    label: "呼びかけの宛先から、その道具に居る人を外さない",
    patch: "m3400-room-call-includes-people-in-tool.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/room-call.test.ts"],
    note: RESERVED_3400_3499 + " " + "#677。すでにその道具に居る人にも「移る」の知らせが出る。",
  },
  {
    id: 3401,
    label: "呼びかけの宛先から、呼んだ本人を外さない",
    patch: "m3401-room-call-includes-caller.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/room-call.test.ts"],
    note: RESERVED_3400_3499 + " " + "#677。呼んだ人の別のタブに、自分の呼びかけの知らせが出る。",
  },
  {
    id: 3402,
    label: "呼びかけの連打の歯止めの境界を 1 つずらす（ちょうど 5 秒でも拒む）",
    patch: "m3402-room-call-interval-boundary-off-by-one.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/room-call.test.ts"],
    note: RESERVED_3400_3499 + " " + "#677。5 秒ちょうどに押し直しても拒まれ、決めた間隔より長く待たされる。",
  },
  {
    id: 3403,
    label: "拒んだ呼びかけでも歯止めの時刻を更新する",
    patch: "m3403-room-call-refused-updates-time.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/room-call.test.ts"],
    note: RESERVED_3400_3499 + " " + "#677。押し続けるかぎり呼びかけが通らなくなる（待つほど遠のく）。",
  },
  {
    id: 3404,
    label: "呼びかけの道具の綴りが一覧にあるかを見ない（空でなければ通す）",
    patch: "m3404-hub-call-accepts-unknown-tool.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/hub-room-call.test.ts"],
    note: RESERVED_3400_3499 + " " + "#677。存在しない道具への呼びかけが全員の画面に出て、移る先が無い。",
  },
  {
    id: 3405,
    label: "ルームの破棄で呼びかけの歯止めの時刻を消さない",
    patch: "m3405-destroy-keeps-room-call-time.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/destroy-room.test.ts"],
    note: RESERVED_3400_3499 + " " + "#677。消えたルームの時刻がメモリに残り続ける（揮発インメモリの寿命の規則に反する）。",
  },
  {
    id: 3406,
    label: "呼びかけの受け付け（room.called）を呼んだ人だけでなくルームの全接続へ送る",
    patch: "m3406-hub-call-accepted-to-everyone.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/hub-room-call.test.ts"],
    note: RESERVED_3400_3499 + " " + "#677。受け付けを受けた全員の玄関が、その道具へ勝手に移る。",
  },
  {
    id: 3407,
    label: "呼びかけの知らせの呼んだ人の名前に、表示名でなく参加者 ID を載せる",
    patch: "m3407-hub-call-from-name-is-id.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/hub-room-call.test.ts"],
    note: RESERVED_3400_3499 + " " + "#677。知らせに「<ID>さんが呼んでいます」と出て、誰が呼んだか分からない。",
  },
  {
    id: 3408,
    label: "呼びかけを、ハブとして在席していない接続（ほかの道具の接続）からも受ける",
    patch: "m3408-hub-call-allows-tool-connection.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/hub-room-call.test.ts"],
    note: RESERVED_3400_3499 + " " + "#677。合言葉の設定と同じ「ハブからだけ受ける」の守りが外れ、道具の接続の宛先の取り違えが通る。",
  },
  {
    id: 3160,
    label: "同期サーバーが track.stop の atMs をドメインへ渡さず、いまで止める",
    patch: "m3160-sync-track-stop-atms-dropped.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/track-handlers.test.ts"],
    note: RESERVED_3150_3179 + " " + "#476 第 2 段 PR C。同期サーバーが track.stop の atMs をドメインへ渡さず、いまで止める。",
  },
  {
    id: 3161,
    label: "同期サーバーが track.away を受けても何もしない",
    patch: "m3161-sync-track-away-noop.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/track-handlers.test.ts"],
    note: RESERVED_3150_3179 + " " + "#476 第 2 段 PR C。同期サーバーが track.away を受けても何もしない。",
  },
  {
    id: 3700,
    label: "うちわけの接続が合言葉の設定を受け付ける",
    patch: "m3700-track-accepts-passphrase-set.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/live-ws.hub-passphrase.test.ts"],
    note: RESERVED_3700_3719 + " " + "#723 のレビュー。合言葉の設定はハブだけの言葉。うちわけの接続から届くと、うちわけのコマンドの処理へ流れる。track だけ、この拒否を守るテストと変異が無かった（m2004・m2024・m2025・m2026 の track 版）。",
  },
  {
    id: 3850,
    label: "RAW_BROADCAST.dice を true にする（全員へ同じフレームを送る口ができる）",
    patch: "m3850-dice-raw-broadcast-enabled.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/ws/raw-tools.test.ts"],
    note: RESERVED_3830_3899 + " " + "#725。受け手ごとに中身が違う投影の前提が崩れ、伏せた出目を全員へ同じフレームで送れてしまう。",
  },
  {
    id: 3851,
    label: "ダイス以外のツール（timer など）として在席している接続からも dice.* を通す",
    patch: "m3851-dice-accepts-non-dice-connection.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/dice-handlers.test.ts"],
    note: RESERVED_3830_3899 + " " + "#725。別のツールの接続がダイスを操作できる。",
  },
  {
    id: 3852,
    label: "在席していない接続のコマンドを NOT_IN_ROOM で拒む確認を外す",
    patch: "m3852-dice-not-in-room-unchecked.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/dice-handlers.test.ts"],
    note: RESERVED_3830_3899 + " " + "#725。参加していない接続の dice.* が処理へ進む。",
  },
  {
    id: 3853,
    label: "振りの名前を名簿の表示名でなく接続 ID から作る",
    patch: "m3853-dice-by-name-from-connection.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/dice-handlers.test.ts"],
    note: RESERVED_3830_3899 + " " + "#725。振った人の名前が接続 ID になり、ログに本名でなく ID が並ぶ。",
  },
  {
    id: 3854,
    label: "配信で、各接続へその接続の参加者でなく名簿の先頭の参加者の投影を送る",
    patch: "m3854-dice-publish-projects-for-first-participant.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/dice-handlers.test.ts"],
    note: RESERVED_3830_3899 + " " + "#725。接続ごとの投影の取り違え。先頭の人以外へ、先頭の人の伏せた出目が漏れる。",
  },
  {
    id: 3855,
    label: "参加・復帰した接続へ送る状態を、その接続の参加者でなく名簿の先頭の参加者の投影にする",
    patch: "m3855-dice-send-current-projects-for-first-participant.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/dice-handlers.test.ts"],
    note: RESERVED_3830_3899 + " " + "#725。あとから入った人へ、先頭の人の伏せた出目が届く。",
  },
  {
    id: 3856,
    label: "振るコマンドの枠が尽きたら RATE_LIMITED で拒む確認を外す",
    patch: "m3856-dice-rate-limit-unchecked.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/dice-handlers.test.ts"],
    note: RESERVED_3830_3899 + " " + "#725。転がり終わった後の連打を止められない。",
  },
  {
    id: 3857,
    label: "振るコマンドの枠を、成功したときだけでなく拒まれた振りでも消費する",
    patch: "m3857-dice-rate-limit-consumes-on-failure.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/dice-handlers.test.ts"],
    note: RESERVED_3830_3899 + " " + "#725。DICE_STILL_ROLLING で拒まれた連打で枠が減り、本当に振れる回数が減る。",
  },
  {
    id: 3858,
    label: "振るコマンドの枠の鍵からルームコードを外す（参加者 ID だけにする）",
    patch: "m3858-dice-rate-limit-key-without-room.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/dice-handlers.test.ts"],
    note: RESERVED_3830_3899 + " " + "#725。別のルームの同じ参加者 ID が枠を食い合う。参加者 ID は入るたびに作られるので別のルームで同じ ID が出ることは実質無く、この変異は試験で同じ ID を作ったときにだけ検出される（鍵にルームを含めるのは守りを重ねるため）。",
  },
  {
    id: 3859,
    label: "ルームの破棄でダイスの状態を消さない",
    patch: "m3859-dice-destroy-keeps-state.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/destroy-room.test.ts"],
    note: RESERVED_3830_3899 + " " + "#725。同じコードで作り直したルームに前の振りが残り、状態が増え続ける。",
  },
  {
    id: 3860,
    label: "DICE_INVALID_RANDOM を INTERNAL_ERROR に写さず、そのまま返す",
    patch: "m3860-dice-invalid-random-not-mapped.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/dice-handlers.test.ts"],
    note: RESERVED_3830_3899 + " " + "#725。乱数の故障の語が利用者に見える。",
  },
  {
    id: 3873,
    label: "ダイスの配信で、宛先をダイスの接続に絞る判定（tool !== TOOL_DICE なら飛ばす）を外す",
    patch: "m3873-dice-broadcast-tool-filter.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/dice-broadcast.test.ts"],
    note: RESERVED_3830_3899 + " " + "#725 のレビュー。ハブ・timer など、ダイスでない接続へ dice フレームが届く（軽い単体で守る。実 WS の試験は重い）。",
  },
  {
    id: 4050,
    label: "サーバーが配るダイスの色を、振りの中の通し番号でなく 0 番の色にする（colors[dice.length] を colors[0] にする）",
    patch: "m4050-dice-server-color-index-fixed.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/dice-handlers.test.ts"],
    note: RESERVED_4040_4059 + " " + "#725。おまかせの振りの全部のダイスが同じ色で配られ、画面の「これから振るダイス」の色と食い違う（置き場は dice-core の `dice.ts`。同期サーバーの経路で守る）。",
  },
  {
    id: 4240,
    label: "ルームの破棄で持ち帰り箱を捨てない",
    patch: "m4240-takeaway-destroy-keeps-box.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/destroy-room.test.ts"],
    note: RESERVED_4230_4319 + " " + "#741。消えたルームの節（個人に紐づく値）がメモリに残り続ける（憲法 III・XI）。",
  },
  {
    id: 4241,
    label: "持ち帰りの claim が、本文に takeaway.put の字が無くても JSON を解析する",
    patch: "m4241-takeaway-claim-parses-every-message.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/takeaway-handlers.test.ts"],
    note: RESERVED_4230_4319 + " " + "#741。全道具の全メッセージが二重に解析され、ほかのコマンドの受け口の負荷と遅延が増える。",
  },
  {
    id: 4242,
    label: "持ち帰りの claim が、読めない JSON でも真を返す（INVALID_JSON が返らない）",
    patch: "m4242-takeaway-claim-claims-unreadable-json.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/takeaway-handlers.test.ts"],
    note: RESERVED_4230_4319 + " " + "#741。壊れた JSON が道具の受け口へ渡らず、利用者が失敗の知らせを受け取れない。",
  },
  {
    id: 4243,
    label: "持ち帰りの claim が、受け口の道具として在席しているかを見ずに、接続のいるルームを引く",
    patch: "m4243-takeaway-claim-ignores-connection-tool.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/takeaway-handlers.test.ts"],
    note: RESERVED_4230_4319 + " " + "#741。別の道具として在席する接続が、別の受け口から節を入れられる（道具の綴りは接続が決める、の崩れ）。",
  },
  {
    id: 4244,
    label: "持ち帰りの入れた結果（takeaway.receipt）を、送った接続でなくハブの全接続へ送る",
    patch: "m4244-takeaway-receipt-sent-to-hub.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/takeaway-handlers.test.ts"],
    note: RESERVED_4230_4319 + " " + "#741。入れた結果が玄関に届き、入れた道具の画面には届かない（知らせが「送っています」のまま止まる）。",
  },
  {
    id: 4245,
    label: "持ち帰りの箱の中身を、ハブの接続へ配らない",
    patch: "m4245-takeaway-box-not-delivered-to-hub.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/takeaway-handlers.test.ts"],
    note: RESERVED_4230_4319 + " " + "#741。入れても玄関の区画が更新されない。",
  },
  {
    id: 4246,
    label: "持ち帰りの入れるに、レート制限を掛けない",
    patch: "m4246-takeaway-put-no-rate-limit.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/takeaway-handlers.test.ts"],
    note: RESERVED_4230_4319 + " " + "#741。連打でハブの全接続へ最大約 390KB 以下を何度も配る増幅の歯止めが外れる。",
  },
  {
    id: 4247,
    label: "持ち帰りのレート制限の鍵から、ルームコードを落とす（参加者 ID だけにする）",
    patch: "m4247-takeaway-rate-key-drops-room.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/takeaway-handlers.test.ts"],
    note: RESERVED_4230_4319 + " " + "#741。同じ参加者 ID が別のルームの枠を食う（枠がルームをまたいで共有される）。",
  },
  {
    id: 4248,
    label: "持ち帰りの箱がいっぱい（full）でも、節を保管してしまう",
    patch: "m4248-takeaway-stores-even-when-full.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/takeaway-handlers.test.ts"],
    note: RESERVED_4230_4319 + " " + "#741。full を返しながら箱は上限を超えて膨らむ（メモリ・配信の上限が外れる）。",
  },
  {
    id: 4249,
    label: "持ち帰りの外すで、外す節が無いとき、送った接続に箱の全体を返す",
    patch: "m4249-takeaway-remove-missing-sends-box.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/hub-takeaway.test.ts"],
    note: RESERVED_4230_4319 + " " + "#741 のレビュー。存在しない節を外す要求を連打すると、毎回箱の全体（最大約 390KB 以下）が返り、1,000 回で 6,400 万字級の返事になる（当初は「何も返さない」を守る変異だった。空振りは何も返さない形に直した）。",
  },
  {
    id: 4250,
    label: "ハブからの参加の後に、いまの持ち帰りの箱を送らない",
    patch: "m4250-takeaway-join-sends-no-box.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/hub-takeaway.test.ts"],
    note: RESERVED_4230_4319 + " " + "#741。途中から参加した玄関に、すでに入っている節が出ない。",
  },
  {
    id: 4251,
    label: "持ち帰りの外すで、道具の綴りが実在するかを見ない",
    patch: "m4251-takeaway-remove-skips-tool-spelling-check.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/hub-takeaway.test.ts"],
    note: RESERVED_4230_4319 + " " + "#741。知らない道具の綴りで外す命令が通り、箱に無いものを探す処理が走る（INVALID_COMMAND が返らない）。",
  },
  {
    id: 4252,
    label: "受け口が、claim が真でも渡す先（道具の処理）を呼ぶ",
    patch: "m4252-takeaway-channel-delivers-claimed.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/ws/tool-channel.test.ts"],
    note: RESERVED_4230_4319 + " " + "#741。持ち帰りの命令が道具のスキーマにも渡り、道具の画面に「知らないコマンド」の失敗が出る。",
  },
  {
    id: 4253,
    label: "受け口が、大きさの上限の前に claim を呼ぶ",
    patch: "m4253-takeaway-channel-claims-before-size-check.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/ws/tool-channel.test.ts"],
    note: RESERVED_4230_4319 + " " + "#741。上限を超える巨大な本文まで解析にかけ、受け口の大きさの守りが外れる。",
  },
  {
    id: 4254,
    label: "poker の受け口に claim を渡さない",
    patch: "m4254-takeaway-poker-channel-no-claim.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/live-ws.takeaway.test.ts"],
    note: RESERVED_4230_4319 + " " + "#741。poker の画面から持ち帰りに入れられない（poker の解析が拒む）。",
  },
  {
    id: 4255,
    label: "timer の受け口に claim を渡さない",
    patch: "m4255-takeaway-timer-channel-no-claim.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/live-ws.takeaway.test.ts"],
    note: RESERVED_4230_4319 + " " + "#741。timer のまとめの画面から持ち帰りに入れられない。",
  },
  {
    id: 4256,
    label: "ハブの受け口にも claim を渡す（ハブの接続から節を入れられる）",
    patch: "m4256-takeaway-hub-channel-claims.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/live-ws.takeaway.test.ts"],
    note: RESERVED_4230_4319 + " " + "#741。入れるのは道具の画面だけ、が崩れ、玄関から道具の名前を騙って節を入れる経路ができる。",
  },
  {
    id: 4440,
    label: "持ち帰りの外すで、外す節が無い（空振り）とき、枠を使わない",
    patch: "m4440-takeaway-remove-missing-no-consume.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/hub-takeaway.test.ts"],
    note: RESERVED_4440_4459 + " " + "#741 のレビュー。存在しない節を外す要求が枠を使わず、連打の歯止めが空振りに効かない。",
  },
  {
    id: 4441,
    label: "持ち帰りの clearRoom（ルームの破棄で箱を捨てる処理そのもの）を何もしない形にする",
    patch: "m4441-takeaway-clear-room-noop.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/live-ws.takeaway.test.ts"],
    note: RESERVED_4440_4459 + " " + "#741 のレビュー。破棄の束の呼び出し（4240）は残っても、処理が空なら箱がメモリに残る。単体の spy の破棄は箱のストアを直接消すので、本番の配線を通る live の試験でだけ守れる。",
  },
  {
    id: 4442,
    label: "持ち帰り箱のルーム全体の上限（64,000 字）を倍にする",
    patch: "m4442-takeaway-total-length-doubled.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/takeaway-handlers.test.ts"],
    note: RESERVED_4440_4459 + " " + "#741 のレビュー。箱を配る 1 通の最悪（約 390KB 以下と文書に書いた値）が、上限を倍にしても守られているように見える（文書の数字の根拠が崩れる）。",
  },
  {
    id: 4471,
    label: "持ち帰りの枠の綴りの上限（24 字）を倍にする",
    patch: "m4471-takeaway-slot-length-doubled.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/takeaway-handlers.test.ts"],
    note: RESERVED_4460_4479 + " " + "#741 の 4 回目の直し（V6）。箱を配る 1 通の最悪（約 390KB 以下と文書に書いた値の根拠の 1 つ）が、枠の綴りを長くしても守られているように見える（文書の数字の根拠が崩れる）。",
  },
  {
    id: 4190,
    label: "reconcileSchedule が「交代を待つ」でも時間切れの交代を予約する",
    patch: "m4190-reconcile-schedules-under-wait.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/timer-extension.test.ts"],
    note: RESERVED_4190_4204 + " " + "#742。「交代を待つ」のルームで時間が切れると自動で交代してしまい、待てない。",
  },
  {
    id: 4191,
    label: "build-domain-command が session.extend の driverId を空にして渡す",
    patch: "m4191-build-domain-command-empties-driver-id.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/build-domain-command.test.ts", "test/timer-extension.test.ts"],
    note: RESERVED_4190_4204 + " " + "#742。足す命令がすべて ExtensionTurnChanged で断られ、時間を足せない。",
  },
  {
    id: 4192,
    label: "snapshot の DTO が session.extension を載せない",
    patch: "m4192-snapshot-dto-omits-session-extension.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/timer-snapshot-dto.test.ts", "test/live-ws.timer-extension.test.ts"],
    note: RESERVED_4190_4204 + " " + "#742。この番の回数・会の合計が画面に届かず、「あと何回」が出ない。",
  },
  {
    id: 4193,
    label: "snapshot の DTO が session.extension に方針と席ごとの積み上げをそのまま載せる",
    patch: "m4193-snapshot-dto-exposes-policy-and-tally.patch",
    pkg: "apps/tasuki-sync",
    tests: ["test/timer-snapshot-dto.test.ts"],
    note: RESERVED_4190_4204 + " " + "#742。明示列挙の約束（増えた項目を既定で載せない）が破れ、席ごとの内訳が wire に漏れる。",
  },
];
