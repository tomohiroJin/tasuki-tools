# 持ち帰り（会で使った道具の結果を 1 本の Markdown にまとめる）の設計と実装計画（#741）

> マージ後の節は書き換えない。後から分かったことは末尾の補遺の節に書き、置き換えた古い節の末尾に改定の印を足す（`docs/guides/design-doc-revision.md`）。

- ISSUE: [#741](https://github.com/tomohiroJin/tasuki-tools/issues/741)
- ADR の案: [`docs/adr/0040`](../../adr/0040-takeaway-box.md)（Proposed）・[`docs/adr/0011`](../../adr/0011-threat-model-and-data-classification.md) の追記（2026-12-07・#741。Proposed）
- 作業ツリー・枝: `/home/vscode/wt/741`・`feature/741-takeaway`（main `55ce9ca9` から）
- 変異 ID の帯: 4230〜4319（割り振りは §10）
- 書いた日: 2026-12-07。設計役が書き、実装はしていない

この文書は、設計の決め（§1〜§7）と、実装役（Sonnet）へ順に渡す実装計画（§8〜§13）を 1 つに置く。
**ADR を採択するまで実装を始めない**（ADR の採択は人の承認を待つ操作。`AGENTS.md`）。

## 目次

1. 背景と決め
2. 振る舞い（EARS）
3. wire の差分と配る順
4. 作り（層ごとの置き場）
5. 組み立ての純粋な関数
6. 道具ごとの節（いまの Markdown を作る処理とコピーの部品）
7. データの扱い（原則 III・XI）
8. Constitution Check
9. 実装計画（段とタスク）
10. 変異の宣言
11. E2E と実画面で確かめる項目
12. 検証の時間の見積もり
13. 足したときに当たらなくなりうる既存の変異・監査
14. ISSUE 本文との食い違い
15. まとめ役への相談

## 1. 背景と決め

### 1.1 背景（ISSUE の要約）

会で道具をまたいで使う（チェックイン → poker → 進行タイマー → チェックアウト）と、結果の Markdown を道具ごとに開いてコピーし、
手で貼り合わせる必要がある。サーバーに記録を残さないのが Tasuki の強みだが、持ち帰らなければ何も残らない。
`docs/guides/product-positioning.md` の「持ち出しはサーバーに保存するのでなく、コピーで渡す」を、道具をまたいで実現する。

### 1.2 まとめ役の決め（`decisions.md` の「#741」の写し）

1. 材料の集め方は **A**: 各道具の画面が、いまある Markdown を作る処理で 1 節を作り、ルームの揮発の「持ち帰り箱」に入れる。ハブ（room-core）が持つ。
   サーバーに預けるのは文字列。大きさの上限と、表示の XSS の対策（Markdown を HTML にせず文字として見せる）を決める
2. 入れるのは**利用者が押したとき**（各道具の Markdown のコピーの隣に「持ち帰りに入れる」）。自動では入れない
3. 見る場所は玄関の道具を選ぶ画面の区画「持ち帰り」。節を外せる・1 回でコピー・`.md` でダウンロード
4. 形は Markdown（GitHub 風）だけ
5. 題名は「日付 ＋ ルーム名（あれば）」。ルームのコードは載せない。参加者の名前は足さない
6. 端末への保存はしない
7. 知らせは、玄関の区画に「まだ持ち帰っていない節が N 件」と出すだけ
- 対象は Markdown を持つ道具（timer・poker・roulette・topic・agenda・checkin・track）と dice（#734 の持ち出しがある）
- wire に足す項目は任意。配る順は同期サーバーが先

### 1.3 細目の決め（設計役が決めたもの）

| 項目 | 決め | 理由 |
|---|---|---|
| 持ち帰り箱の形 | ルームごとに **節（section）の並び** 1 つ。節は `{ tool, slot, markdown, putAt }` | 道具の綴りと枠で 1 件を指す。`putAt` は入れた時刻（サーバーの壁時計の ms） |
| 枠（slot） | 道具の画面が選ぶ短い綴り（`^[a-z][a-z0-9-]{0,23}$`）。サーバーは意味を解釈しない | checkin はチェックインとチェックアウトを別の節にしたい（ISSUE の例も 2 節）。道具ごと 1 件だと、チェックアウトがチェックインを上書きする |
| 上書きか追加か | **同じ道具・同じ枠は上書き**（中身と `putAt` を替え、並びの位置は保つ）。違えば末尾に足す | まとめ役の推奨どおり。位置を保つと、会の流れ（最初に入れた順）が崩れない。poker の記録のように後から増えるものも、入れ直すだけで最新になる |
| 並び順 | 箱の並び（その枠を最初に入れた順） | ISSUE の「使った順」に最も近い、サーバーが知っている順 |
| 道具の綴り | **接続が決める**（コマンドに持たない） | 別の道具の枠を書き換える経路を作らない（`room.passphrase.set`・`room.call` の「宛先は接続が決める」と同じ考え） |
| 誰が入れた／外したか | **持たない**（状態・フレーム・ログのどれにも載せない） | うちわけ（`docs/adr/0038` 決定 2）と同じ。目的に要らない値を預からない（原則 XI） |
| 外す | **玄関から**、ルームに居る誰でも（役割は無い・#95）。外した節は戻らない（入れ直す） | 見る場所が玄関だけなので、外す口も玄関だけにする |
| 上限: 1 節 | **16,000 字**（UTF-16 の単位。valibot の `maxLength`） | 1 通の上限 64KiB（`config.ts` の `maxMessageBytes` の既定）に、全部が 3 バイトの字でも 48,000 バイトで収まる。いまの道具の出力は通常 1〜5 千字（§6.2）。最悪の形（track の区切り 200 件・poker の記録 100 行に長い題）は超えうるので、超えたら画面が「大きすぎる」と出し、コピーで持ち帰ってもらう |
| 上限: 送る前のバイト数 | コマンドを JSON にした長さが **60KiB**（61,440 バイト）を超えたら送らない | 制御文字の逃がし（`\u0000` で 6 バイト）などで 16,000 字でも 64KiB を超えうる。サーバーの超過（`MESSAGE_TOO_LARGE`）は道具ごとのエラーの帯に出て持ち帰りの知らせに結びつかないので、手前で止める |
| 上限: 節の数 | **12 節** | 道具 8 つ＋checkin の 2 枠目＝9 枠。将来の道具 3 つ分の余り。超えたら入れず「いっぱい」 |
| 上限: ルーム全体 | **64,000 字**（全節の `markdown` の長さの合計） | 箱をハブへ 1 通で配るので、1 通を約 390KB 以下に抑える（最悪は、JSON で 1 字 6 バイトに逃がされる制御文字だけの 64,000 字＝本文 384,000 バイト。節の枠組みを含めた最悪の実測は、節 12・枠の綴り 24 字・道具の綴り 8 字の形で 385,112 バイト〔6 節なら 384,422 バイト〕。日本語だけなら 1 字 3 バイトで約 192KB）。メモリはルーム 1 つで最大 128KB（JS の文字列は 2 バイト/字）、ルーム数の上限 100（`MAX_ROOMS` の既定）で 12.8MB |
| 上書きで超える | 上書きの後の合計が上限を超えるなら入れない（箱は変えない） | 上限の検めを足す・替えるで分けない |
| 空の中身 | 1 字以上（空白だけでも受ける。画面は空の文を送らない） | 境界で落とすのは形だけにする |
| レート制限 | `takeaway.put` と `takeaway.remove` に、**ルームと参加者ごとのトークンバケツ（容量 10・3 秒に 1 回補充）**。参加の総当たり用・dice の振りとは別のインスタンス | 1 回の入れるで、ハブの全接続へ最大約 390KB 以下（上の行の最悪の形）を配る（増幅）。dice（`docs/adr/0039` 決定 6）と同じ形で、普通の使い方（数分に 1 回）には当たらない。**消費の規則:** 入れるは箱が変わったときだけ（拒み〔invalid・too-large・full・not-in-room〕は小さな返事 1 通で、箱を配らない）。**外すは、外す節が無い空振りでも 1 回ぶん消費し、何も返さない**（空振りで箱の全体を返すと、70 バイトの要求の連打で 1,000 回に約 192MB（4 節・64,000 字の箱の実測 192,244 バイト × 1,000）を返させられた＝#741 のレビュー） |
| ハブのコマンドの名前 | `takeaway.remove`（`HubCommand` に足す） | ハブの言葉は `isHubCommand` で道具の接続から既定で拒まれる（`tool-message-handler.ts`）。外すのは玄関だけ、が型と既存の拒否で守られる |
| 道具の接続のコマンド | `takeaway.put`（`{ command, slot, markdown }`・strict）。**道具の core・スキーマに足さない** | 8 つの道具の core（timer-core・poker-core ほか）を触らずに済む。受け口は §4.2 の「前段で見分ける」 |
| フレーム | `takeaway`（箱の中身。**ハブの接続にだけ**配る）・`takeaway.receipt`（入れた結果。**送った接続にだけ**返す） | 道具の画面は箱を見ない。受け取りの返事を 1 つの形にして、道具ごとのエラーの語彙（poker のケバブ記法ほか）に触らない |
| 表示の XSS の対策 | 玄関は節の見出しを React の文字として、まとめた全文を `<textarea readOnly>` に出す。**Markdown として描かない**（`@tasuki/web-kit/reader` の `Markdown` も使わない）。`dangerouslySetInnerHTML` を使わない | `docs/adr/0011` の脅威 S4。描かなければ、悪意のあるリンク・HTML は文字のまま |
| ルームが消えると | 箱も消える（`destroy-room.ts` の破棄の束に入れる） | 原則 III。お題・呼びかけの時刻と同じ |
| 題名 | `# <日付> <題>（Tasuki）`。題は玄関の入力欄（任意・60 字まで・**端末のメモリだけ**。送らない・残さない）。空なら「会のまとめ」 | **ルーム名はサーバーに無い**（§14 の 2）。決め 5 の「ルーム名（あれば）」の代わり。§15 の相談 1 |
| 「まだ持ち帰っていない」 | その端末で最後に**コピーに成功した**か**保存した**ときの節の印（`tool/slot@putAt`）の集合に無い節の数。React の状態だけ（読み込み直すと全部が「まだ」に戻る） | 決め 6（端末に残さない）と決め 7（知らせは数だけ）の両立 |

> 改定: §17（2027-01-02・#956）

## 2. 振る舞い（EARS）

ID は `TK-<番号>`。テストの名前には番号を入れない（SC029）。

### 道具の画面

- **TK-1**: 利用者が道具の画面の「持ち帰りに入れる」を押したとき、システムは、同じ画面の「Markdown でコピー」と同じ文字列を、その道具と枠の節として、ルームの持ち帰り箱に入れること
- **TK-2**: 同じ道具・同じ枠の節が既に箱にあるとき、システムはそれを新しい中身と時刻で置き換え、箱の中の位置を保つこと
- **TK-3**: 箱に入れたとき、システムは押した画面に、結果を**ボタンの字そのもの**（「持ち帰りに入れました」）で示し、詳しい案内（「最初の画面で見られます」など）を、常に目に見えない `aria-live="polite"` の領域へ流すこと。流れの中に知らせの要素を出さない（周りのボタン・本文が動くため。#741 の 3 回目の直し）。役割 `status` は名乗らない（画面ごとの既存の知らせが「読み上げの領域は 1 つ」を前提にしているため）
- **TK-4**: 節が 1 節の上限（16,000 字）か、送る前のバイト数の上限（60KiB）を超えるとき、システムは送らずに、ボタンの字を「コピーで持ち帰って」にし、読み上げの領域へ「大きすぎて入れられません。コピーで持ち帰ってください」を流すこと
- **TK-5**: 箱が節の数か全体の字数の上限に達していて入らないとき、システムは箱を変えずに、ボタンの字を「先に外してください」にし、読み上げの領域へ「持ち帰りがいっぱいです。最初の画面で外してから入れてください」を流すこと
- **TK-6**: 同じ参加者の入れる・外すがレート制限に当たったとき、システムは箱を変えずに、ボタンの字を「少し待ってください」にし、読み上げの領域へ「少し待ってから押してください」を流すこと
- **TK-7**: 接続が開いていないときに押したとき、システムは送らずに（溜めずに）、ボタンの字を「押し直してください」にし、読み上げの領域へ「入れられませんでした。もう一度押してください」を流すこと。送った後、返事の前に接続が閉じたときも同じにすること。**返事が 10 秒（`TAKEAWAY_RECEIPT_TIMEOUT_MS`）来ないときも同じにし、押し直せるようにすること**（古い同期サーバーは受け取りを返さない。#741 のレビュー）
- **TK-7b**: 結果の字が戻る時計は**成功だけ**（4 秒で元の「持ち帰りに入れる」へ）。**失敗の字（TK-4〜TK-7）は、次に押すか、送る中身が変わるまで残す**（読む前に消えない）。失敗の見える字は、次の一手が分かる 10 字以内の短い字にする（#741 の 4 回目）。送っている間は `disabled` にせず `aria-disabled="true"` にし、押しても送らない（Enter で押した人のフォーカスを外さない）
- **TK-8**: 画面に出す行が無い（コピーのボタンが押せない）とき、システムは「持ち帰りに入れる」も押せなくすること
- **TK-9**: ダイスの節を作るとき、システムは未公開の伏せた出目を、振った本人の端末でも入れないこと（`exportRowsOf` の既存の守りをそのまま使う）
- **TK-10**: チェックインの匿名の回の節を作るとき、システムは名前を 1 文字も入れないこと（`revealMarkdown` の既存の守りをそのまま使う）

### 同期サーバー

- **TK-11**: 道具の接続から `takeaway.put` が届いたとき、システムは、その接続が**その道具として**在席しているルームの箱へ入れ、送った接続にだけ `takeaway.receipt`（`stored`）を返し、そのルームの**ハブの接続すべて**へ箱の中身（`takeaway` フレーム）を配ること
- **TK-12**: `takeaway.put` の形が契約に合わない（余剰の項目・枠の綴り・空・長すぎる）とき、システムは箱を変えずに `takeaway.receipt`（`invalid`、長すぎるなら `too-large`）を送った接続にだけ返すこと
- **TK-13**: ハブの接続から `takeaway.put` が届いたとき、システムはハブの言葉の検めで `INVALID_COMMAND` として拒むこと
- **TK-14**: 道具の接続から `takeaway.remove` が届いたとき、システムは既存のハブの言葉の拒否で拒むこと（timer・topic・roulette・agenda・checkin・track・dice は `INVALID_COMMAND`、poker の接続は poker の契約の `invalid-message`）
- **TK-15**: ハブの接続から `takeaway.remove` が届いたとき、システムはその道具と枠の節を外し、ハブの接続すべてへ箱の中身を配ること。外す節が無いときは、箱を変えず何も返さず、流量の枠だけ 1 回ぶん使うこと（連打に掛かったときは `TAKEAWAY_TOO_SOON` のエラーを送った接続にだけ返す）
- **TK-16**: ハブの接続がルームを作った・参加したとき、システムはその接続へいまの箱の中身（空なら空の並び）を 1 通送ること
- **TK-17**: ルームが破棄されたとき、システムは箱を捨てること（流量の記録は、満タンに戻ると自分で消えるので、破棄では消さない）
- **TK-18**: システムは箱の中身・枠の綴り・入れた人をログへ書かないこと

### 玄関

- **TK-19**: 玄関が箱の中身を受け取っていないとき（古い同期サーバー）、システムは「持ち帰り」の区画を描かないこと
- **TK-20**: 箱が空のとき、システムは区画に「まだ何も入っていません。道具の画面の「持ち帰りに入れる」で入れます」を出し、コピーと保存を押せなくすること
- **TK-21**: 箱に節があるとき、システムは節ごとに道具の名前・節の見出し・入れた時刻（`HH:MM`）と「外す」を並べ、まとめた全文を読むだけの欄に出すこと
- **TK-22**: 利用者が「まとめてコピー」を押したとき、システムは全文をクリップボードへ書き、失敗したら「コピーできませんでした。下の欄から選んでコピーしてください」を出すこと（#653 と同じ作法）
- **TK-23**: 利用者が「.md で保存」を押したとき、システムは全文を `tasuki-takeaway-YYYY-MM-DD-HHMM.md` としてダウンロードさせること（サーバーへは何も送らない）
- **TK-24**: 箱にその端末でまだ持ち帰っていない節があるとき、システムは区画に「まだ持ち帰っていないものが N 件あります」を出すこと
- **TK-25**: 利用者が「外す」を押したとき、システムは `takeaway.remove` を送り、届いた箱の中身で一覧を描き直すこと

## 3. wire の差分と配る順

### 3.1 足すもの（すべて `@tasuki/room-core` の `src/takeaway.ts`）

| 向き | 名前 | 形 | strict | 誰が送る・受ける |
|---|---|---|---|---|
| 画面 → サーバー | `takeaway.put` | `{ command: "takeaway.put"; slot: string; markdown: string }` | strict | 道具の接続（timer・poker・topic・roulette・agenda・checkin・track・dice） |
| 画面 → サーバー | `takeaway.remove`（`HubCommand` の 1 つ） | `{ command: "takeaway.remove"; tool: string; slot: string }` | strict | ハブの接続 |
| サーバー → 画面 | `takeaway` | `{ type: "takeaway"; sections: { tool; slot; markdown; putAt }[] }` | 非 strict | ハブの接続すべて |
| サーバー → 画面 | `takeaway.receipt` | `{ type: "takeaway.receipt"; slot?: string; result: string }` | 非 strict | 送った道具の接続にだけ |

- `result` の値は `stored`・`too-large`・`full`・`too-soon`・`not-in-room`・`invalid`。**画面は `v.string()` で受け、知らない値は「入れられませんでした」として扱う**（後から値を足しても古い画面が捨てない）
- `slot` は形が壊れたコマンドへの返事では省く（壊れた綴りを返さない）
- 既存の wire（各道具の snapshot・`HubServerMsg`・`room.call`）は**変えない**。どの項目も必須にしない

### 3.2 古い画面・古いサーバーの窓

| 組み合わせ | 起きること | 害 |
|---|---|---|
| 新しいサーバー ＋ 古い玄関 | `takeaway` フレームが届く。古い玄関の `classifyHubFrame` は契約に合わないフレームを黙って捨てる（`drop`） | 無い（区画が無いだけ） |
| 新しいサーバー ＋ 古い道具の画面 | 古い画面は `takeaway.put` を送らない。`takeaway.receipt` は送った接続にだけ返るので、古い画面には届かない | 無い |
| 古いサーバー ＋ 新しい玄関 | `takeaway` フレームが来ないので区画を描かない（TK-19） | 無い |
| 古いサーバー ＋ 新しい道具の画面 | `takeaway.put` を道具の接続が `INVALID_COMMAND`（poker は `invalid-message`）で拒み、画面の上の失敗の帯に出る。受け取りは返らない。ボタンの字は「入れています…」のまま待つが、10 秒（`TAKEAWAY_RECEIPT_TIMEOUT_MS`）で「押し直してください」（読み上げは「入れられませんでした。もう一度押してください」）に倒れ、押し直すまで残る | 押した人に失敗の帯が出て、約 10 秒「入れています…」が出る。**配る順を守れば起きない** |

**配る順は標準どおり、同期サーバーが先・画面が後**（`docs/guides/architecture.md`「wire に足す項目は任意」）。
同期サーバーを含む `timer` を先頭に置き、そのあと `landing` と道具の画面（poker・topic・roulette・agenda・checkin・track・dice）を流す。
`deploy/README.md` に節「持ち帰り（#741）」を足す（段 1 の T5）。root の用意は要らない（新しいアプリ・Caddy の断片は無い）。

## 4. 作り（層ごとの置き場）

`docs/guides/architecture.md` の層の表に当てた置き場。**既存のファイルへの差し込みは数行に留め、新しいファイルに書く**（#738・#739 と並行のため）。

### 4.1 ドメイン（`packages/room-core`）

| ファイル | 置くもの |
|---|---|
| `src/takeaway.ts`（新） | 上限の定数（`MAX_TAKEAWAY_SECTION_LENGTH = 16_000`・`MAX_TAKEAWAY_TOTAL_LENGTH = 64_000`・`MAX_TAKEAWAY_SECTIONS = 12`・`TAKEAWAY_PUT_MAX_BYTES = 61_440`）・型（`TakeawaySection`・`TakeawayBox`）・スキーマ（`TakeawayPutCommandSchema`・`TakeawayFrameSchema`・`TakeawayReceiptFrameSchema`）・純粋な遷移（`putSection`・`removeSection`）・送る前の組み立て（`takeawayPutCommand(slot, markdown)` が上限の内なら命令を、外なら `null` を返す） |
| `src/wire.ts`（差し込み） | `HubCommand` に `takeaway.remove` の 1 枝、`HubCommandSchema` に strict の 1 枝、`HUB_COMMAND_NAMES` に 1 行 |
| `src/index.ts`（差し込み） | `takeaway.ts` の公開する名前を列挙（`export *` は書かない。`audit-public-surface` の SC-039: 製品コードが使わない名前は出さない） |

- 表現は**直接遷移関数 ＋ `Result`**（`docs/adr/0016`）。`putSection(box, input): Result<TakeawayBox, "full">`・`removeSection(box, tool, slot): TakeawayBox`（無ければ同じ箱を返す）
- 時計は読まない（`putAt` は引数で受ける）。`TextEncoder` は使ってよい（決定的で、副作用の語の一覧に無い。`audit-domain-side-effects` で確かめる）
- **room-core はツールの語彙を持たない**（`wire.ts` 冒頭の規律）。`tool`・`slot` は不透明な文字列で、綴りの実在はサーバーが見る

### 4.2 同期サーバー（`apps/tasuki-sync`）

| 層 | ファイル | 置くもの |
|---|---|---|
| ポート | `src/ports/takeaway-store.ts`（新） | `TakeawayStore`（`get(code)`・`put(code, box)`・`remove(code)`） |
| アダプタ | `src/adapters/in-memory-takeaway-store.ts`（新） | `Map` の実装（`in-memory-topic-store.ts` と同じ形） |
| アプリケーション | `src/application/takeaway-handlers.ts`（新） | `makeTakeawayHandlers(deps)` が `claim(connId, tool, text): boolean`・`handleRemove(connId, cmd)`・`sendCurrent(connId, code)`・`clearRoom(code)` を返す。在席の確かめは `findRoomByToolConnection`（`room-lookup.ts`）。ハブの接続の一覧は名簿から引く |
| アプリケーション | `src/application/hub-handlers.ts`（差し込み） | `takeaway.remove` の枝 1 つ（`handleRemove` へ渡すだけ）と、作成・参加の後の `takeaway.sendCurrent` 2 行。deps に `takeaway` を必須で足す（`roomCalls` と同じ理由） |
| アプリケーション | `src/application/destroy-room.ts`（差し込み） | 破棄の束に `takeaways: { clearRoom(roomCode) }`（必須）と呼び出し 1 行 |
| アダプタ（接続層） | `src/adapters/ws/tool-channel.ts`（差し込み） | `TextChannelSpec` と `createPokerChannel` に任意の `claim?: (connId, text) => boolean`。**大きさの上限の後・解析の前**に呼び、真なら渡す先へ渡さない |
| アダプタ（接続層） | `src/adapters/ws-adapter.ts`（差し込み） | `WsAdapterOptions.takeaway`（`claim` だけを要る形で受ける）。ハブ以外の受け口（timer・poker・生テキストの道具）に `claim` を渡す（`buildChannels` の数行） |
| アダプタ（接続層） | `src/adapters/ws/raw-tools.ts`（差し込み） | `RawToolFrames.hub.out` に `TakeawayFrame | TakeawayReceiptFrame` を足す（ハブの口で任意の接続へ送る。`room.call` と同じ置き方） |
| 組み立て | `src/create-sync-server.ts`・`src/assembly/hub.ts`（差し込み） | 保管とレート制限器（`createTokenBucketLimiter`）を作り、`makeTakeawayHandlers` へ渡し、ハブ・WS アダプタ・破棄の束へつなぐ |

**前段で見分ける（`claim`）の決まり**:

1. 本文に `"takeaway.put"` の字が無ければ、解析せずに偽を返す（ほかのコマンドの解析を二重にしない）
2. 字があれば JSON として読み、`command` が `"takeaway.put"` のオブジェクトでなければ偽を返す（**読めない JSON も偽**。既存の受け口が `INVALID_JSON` を返す）
3. `takeaway.put` なら真を返し、以降は持ち帰りの処理が受け持つ: strict のスキーマで検める（落ちたら `invalid`、長さで落ちたら `too-large`）→ 道具として在席しているルームを引く（無ければ `not-in-room`）→ レート制限（`too-soon`）→ `putSection`（`full`）→ 保管・`stored` を本人へ・箱をハブへ
4. **接続層はコマンドを解析しない**。`claim` はアプリケーション層の関数で、接続層は呼ぶだけ（`docs/adr/0004`・`raw-tools.ts` の「境界の検証はメッセージ層に置く」を崩さない）
5. ハブの受け口には `claim` を渡さない（ハブからの `takeaway.put` は TK-13 のとおり既存の検めで拒まれる）

ログは書かない（TK-18）。`audit-log-hygiene` の対象に新しいファイルが入る。

### 4.3 web の共有部品（`packages/web-kit`）

web-kit は room-core・protocol を読めない（`audit-dependency-direction`。#677 の補遺）。見分けと上限は道具の側から関数で受ける。

| 入口 | ファイル | 置くもの |
|---|---|---|
| `@tasuki/web-kit/sync` | `src/sync/use-takeaway-put.ts`（新） | `useTakeawayPut({ sendIfOpen, encode })`。返すのは `port`（`put(slot, markdown)`・`statusOf(slot)`）と、同期フックが呼ぶ `onReceipt(receipt)`・`onClosed()`。`encode` は道具の側の `takeawayPutCommand`（上限の内なら命令、外なら null） |
| `@tasuki/web-kit/sync` | `src/sync/use-tool-room-sync.ts`（差し込み） | 任意の `takeaway?: { encode; parseReceipt }` を受け、`parseCall` の隣で受け取りの返事を道具の `parse` より先に見分け、戻り値に `takeaway: TakeawayPort | null` を足す。閉じたら `onClosed` |
| `@tasuki/web-kit/room` | `src/room/takeaway-put-button.tsx`（新） | `TakeawayPutButton`（`port`・`slot`・`markdown`・`disabled`）。押すと `port.put`。結果は**ボタンの字**で見せ（全部の字を同じ grid のセルに重ね、見せる 1 つ以外は `visibility: hidden`・`aria-hidden`。幅と高さは状態で変わらず、成功は数秒で元の字へ戻り、失敗は次に押すか中身が変わるまで残る。送っている間は `aria-disabled` にして押しても送らない）、詳しい文は常に目に見えない `aria-live="polite"` の領域へ流す（役割 `status` は名乗らない。押すたびに中身を付け直す）。文言は同じファイルの定数（詳しい文 `TAKEAWAY_PUT_TEXT`・ボタンの字 `TAKEAWAY_PUT_LABEL`） |
| `@tasuki/web-kit/room` | `src/room/takeaway-view.ts`（新） | web-kit が自分で持つ型 `TakeawayPort`・`TakeawayPutStatus`（`idle`・`sending`・`stored`・`too-large`・`full`・`too-soon`・`failed`） |
| `@tasuki/web-kit/room` | `src/room/index.ts`（差し込み） | 2 行の export |

- 部品のクラスは既存の `ui-button ui-button--secondary` と `ui-visually-hidden` を使い、新しい CSS を足さない（字を重ねる grid は inline style）。`scripts/audit-ui-components.mjs` の `SHARED_UI_ENTRIES` に `TakeawayPutButton` を 1 行足す
- 文言は書体の常用の層（base）で測った（§9 の T6 にテストを置く）。**「節」「玄関」「各」は base に無い**（2026-12-07 に `outsideBase` で実測）ので、画面の文言に使わない

### 4.4 玄関（`apps/landing`）

| 層 | ファイル | 置くもの |
|---|---|---|
| 純粋判断 | `src/hub/takeaway-markdown.ts`（新） | §5 の関数（全文の組み立て・題・ファイル名・まだ持ち帰っていない数・節の見出し） |
| 純粋判断 | `src/hub/hub-frames.ts`（差し込み） | `classifyHubFrame` に `{ kind: 'takeaway'; sections }` の 1 枝（`room.call` の後・ハブの言葉の前） |
| 純粋判断 | `src/hub/hub-commands.ts`（差し込み） | `removeTakeawayCommand(tool, slot)` |
| 端末 I/O | `src/platform/download.ts`（新） | `downloadTextFile`（dice・track の写し。20 行未満なので共有へ寄せない・`docs/adr/0015` の追記（#723）決定 3）。`scripts/lib/layer-direction.mjs` の `WEB_IO_FILES` に 1 行 |
| 同期フック | `src/hub/use-hub-sync.ts`（差し込み） | 箱の中身の状態（受け取るまで `null`）と `removeTakeaway(tool, slot)`（`sendIfOpen`。送れなければ失敗の文） |
| 画面 | `src/screens/TakeawayPanel.tsx`（新） | 区画「持ち帰り」。§2 の TK-19〜TK-25 |
| 画面 | `src/screens/RoomChoice.tsx`・`src/App.tsx`（差し込み） | `RoomChoice` に任意の 1 つの prop（`takeaway`）と、`.hub-room` の中の合言葉の区画の後に `<TakeawayPanel … />` を 1 行。App は同期フックの値を渡す 1 行 |
| CSS | `src/takeaway.css`（新）か `src/index.css` の末尾 | 区画の見た目（#739 の作り直しと衝突しないよう、新しいファイルを推す） |

`RoomChoice.tsx` は #739 が並べ方を変える。差し込むのは**区画 1 つの JSX 1 行と prop 1 つ**だけにし、マージの順（#741 が最後）で衝突を解く。

### 4.5 道具の画面

道具ごとに、**コピーの部品に任意の prop `takeaway` を 1 つ足し、コピーのボタンの隣に `TakeawayPutButton` を 1 行置く**。ルームの画面（または App）は同期フックの `takeaway` をその部品へ渡す 1 行。詳細は §6 と §9 の段 4。

> 改定: §17（2027-01-02・#956）

## 5. 組み立ての純粋な関数（`apps/landing/src/hub/takeaway-markdown.ts`）

```ts
interface TakeawaySectionView { tool: string; slot: string; markdown: string; putAt: number }

/** 全文。節が無ければ ''（画面はコピーと保存を押せなくする） */
function composeTakeaway(sections: readonly TakeawaySectionView[], heading: { dateText: string; title: string }, toolName: (id: string) => string | undefined): string

/** 題の 1 行。改行（CR・LF・U+2028・U+2029）は空白 1 つ、前後の空白を落とし、空なら「会のまとめ」 */
function takeawayHeading(dateText: string, title: string): string  // => '# 2026-12-07 会のまとめ（Tasuki）'

/** ダウンロードの名前。'tasuki-takeaway-2026-12-07-1530.md'（ルームのコードは入れない） */
function takeawayFileName(dateTimeText: string): string

/** 節の見出し（一覧に出す）。最初の空でない行が '## ' で始まればその後ろ、始まらなければその行そのもの（timer の「セッションまとめ」）。
 *  空の行しか無ければ道具の名前。checkin だけ、枠（checkin・checkout）で「チェックインの記録」「チェックアウトの記録」に分ける。60 字で切る。
 *  一覧は道具の名前の隣に並べるので、道具の名前を繰り返さず、全部の枠で見出しが重ならない（テストが 8 道具・9 枠の表で固定する） */
function sectionLabel(section, toolName): string

/** 節の終わりで開いたままのコードフェンスを、同じ記号・同じ長さの閉じ 1 行で閉じる（CommonMark に沿う。引用・リストの中までは追わない） */
function closeOpenFence(markdown: string): string

/** その端末でまだ持ち帰っていない節の数。印は `${tool}/${slot}@${putAt}` */
function pendingCount(sections, taken: ReadonlySet<string>): number
function takenMarks(sections): Set<string>
```

決まり:

1. **並び順**: 受け取った箱の並びのまま（サーバーの並び＝最初に入れた順）。玄関で並べ替えない
2. **題名**: 1 行目は `# <日付> <題>（Tasuki）`。日付は押した端末の時計の日付（`@tasuki/web-kit/pure` の `formatDateTime` の先頭 10 字。時刻は呼ぶ側が渡す）。題は入力欄の値（空なら「会のまとめ」）。**ルームのコード・参加者の名前は足さない**
3. **見出しの段**: 各節は 2 段目（`## `）から始まる前提にする。いまの道具の出力は timer を除いて `## ` で始まる（§6.1）。**最初の空でない行が `## ` で始まらない節は、前に `## <道具の名前>` と空行を足す**（timer の「セッションまとめ」がこれに当たる）。節の中の `#` の段は書き換えない（節を作る側の責任。お題の本文は topic の節を作る関数が下げる。§6.1）
4. **区切り**: 節の末尾の空白と改行を落とし、題の後と節の間に空行 1 つ。全文の末尾に改行 1 つ
5. **空のとき**: 節が 0 なら `''`
6. 中身の文字は**逃がさない・書き換えない**（貼る先で Markdown として読まれる文字列であり、画面では描かない）。**ただし、節の終わりで開いたままのコードフェンスだけは閉じる**（topic の本文が ```` ```js ```` で終わると、後ろの節の `## …` が全部コードの中になるため。どの道具の節でも、玄関が節ごとに閉じる）

例（checkin・poker・agenda・timer の順に入れた箱）:

```markdown
# 2026-12-07 リファインメント（Tasuki）

## チェックインの結果（2026-12-07 10:02）
…

## 見積もりの記録
…

## Agenda Timer（2026-12-07 10:48）
…

## TDD Mob Pro Timer
セッションまとめ
…
```

（見出しの字は各道具の定数のもの。上の例の字は形を示すだけで、実際の字は各道具の `copy` の定数で決まる）

## 6. 道具ごとの節

### 6.1 いまの Markdown を作る処理とコピーの部品（2026-12-07 に `git grep` で引いた）

| 道具 | Markdown を返す関数 | 1 行目 | コピーの部品（`useCopyText` を使う画面の部品） | 枠（slot） | 載せるルームの画面 |
|---|---|---|---|---|---|
| timer | `formatRecordMarkdown(record)`（`apps/timer-web/src/records/record-markdown.ts`） | `セッションまとめ`（見出しなし） | `RecordMarkdownCopy`（`apps/timer-web/src/ui/components/RecordMarkdownCopy.tsx`。まとめの画面 `Summary` が使う） | `session` | まとめの画面だけ（端末の記録の画面 `History` はルームに接続しないので置かない） |
| poker | `estimateLogMarkdown(groups, entryTime)`（`apps/poker-web/src/estimate-log-text.ts`） | `## <見積もりの記録の見出し>` | `EstimateLog`（`apps/poker-web/src/components/EstimateLog.tsx`） | `estimates` | ルームの画面 |
| roulette | `resultMarkdown(result, wallMs, tz)`（`apps/roulette-web/src/result-markdown.ts`） | `## <結果の見出し>（日時）` | `ResultCopy`（`apps/roulette-web/src/components/ResultCopy.tsx`） | `result` | ルームの画面（`History` には置かない） |
| topic | **無い**（`apps/topic-web/src/copy.ts` は文言の定数だけ） | — | **無い** | `topic` | ルームの画面の場のお題の表示（`src/components/CurrentTopic.tsx`）。新しい関数 `topicMarkdown(topic)`（`apps/topic-web/src/topic-markdown.ts`）を足す |
| agenda | `summaryMarkdown(view, at)`（`apps/agenda-web/src/summary-markdown.ts`） | `## <見出し>（日時）` | `SummaryCopy`（`apps/agenda-web/src/components/SummaryCopy.tsx`） | `summary` | ルームの画面（`RecordsScreen` には置かない） |
| checkin | `revealMarkdown(input)`（`apps/checkin-web/src/reveal-markdown.ts`） | `## <見出し>（日時）` | `RevealCopy`（`apps/checkin-web/src/components/RevealCopy.tsx`） | `checkin` か `checkout`（やり方の `METHODS[method].side`） | ルームの画面（`Records` には置かない） |
| track | `toMarkdown(view, nowMs, tz)`（**`packages/track-core/src/markdown.ts`**） | `## <見出し>（範囲）` | `TakeHome`（`apps/track-web/src/components/TakeHome.tsx`） | `breakdown` | ルームの画面（`SavedRecords` には置かない） |
| dice | `logMarkdown(rows, at)`（`apps/dice-web/src/result/log-markdown.ts`）。行は `exportRowsOf`（未公開の伏せた出目を落とす） | `## <見出し>（日時）` | `LogExport`（`apps/dice-web/src/components/result/LogExport.tsx`） | `log` | ルームの画面 |

- **入れる文字列は、同じ部品が `useCopyText` へ渡している文字列そのもの**にする（作り直さない。時刻の取り方も同じ）
- 端末の記録を見る画面（`?view=history` ほか）はルームに接続しないので置かない
- **topic の節**（新しい純粋な関数）: `## お題` の後に空行、`### <題>`（題は `escapeName` と同じ逃がし方）、空行、本文。本文の見出し（行頭の `#`〜`######` と空白）は、フェンス（```` ``` ```` と `~~~`）の外だけ 3 段下げる（6 段で止める）。お題が無いときはボタンを押せない

### 6.2 大きさの目安

いまの道具の上限から見た最悪の形と、普通の会の形（字数は UTF-16 の単位。上限の定数から数えた見積もりで、実測ではない）。

| 道具 | 最悪の形を決める上限 | 最悪の見積もり | 普通の会 |
|---|---|---|---|
| agenda | ステップ 60（`MAX_PLANNED_STEPS`）・名前 40 字（逃がして最大 80） | 約 8,000 | 1,000 未満 |
| poker | 記録 100 行（`MAX_ESTIMATE_ENTRIES`）・題 120 字（逃がして最大 240） | 約 30,000 | 2,000 未満 |
| track | 区切り 200（`MAX_SEGMENTS`）・作業名 80 字 | 約 40,000 | 2,000 未満 |
| dice | ログ 50 行（`LOG_LIMIT`） | 約 6,000 | 1,000 未満 |
| topic | 題 200・本文 4,000（`MAX_TOPIC_*`） | 約 4,500 | 1,000 未満 |
| roulette・checkin・timer | 名前の数（24・在室者・10） | 2,000 未満 | 500 未満 |

最悪の形の poker・track は 1 節の上限 16,000 字を超えうる。超えたら TK-4 で知らせ、コピーで持ち帰ってもらう（上限を 64KiB の 1 通に収める方を優先した）。
**実装役は、T1 で各道具の普通の会の出力を 1 つずつ作って長さを測り、この表の「普通の会」を実測で置き換える**（`docs/guides/counting-and-writing.md`）。

> 改定: §16（2026-12-29・#896）

## 7. データの扱い（原則 III・XI）

- **分類**（`docs/adr/0011` 決定 1）: 節の中身には、表示名（timer・checkin の名前つきの回・roulette・dice）・poker のアイテム名・進行タイマーのステップ名・うちわけの作業名が入りうる。
  どれも「個人に紐づく」か、その扱いの値なので、**節の中身を「個人に紐づく」として扱う**。揮発のみ・ログへ出さない・配るのは同じルームのハブの接続だけ
- **入れた人は預からない**（§1.3）。レート制限の鍵に参加者 ID を使うが、制限器の中の値で、箱にもフレームにも載らない（`docs/adr/0012` D3 の保持の規範）
- **匿名・伏せた値**: 節は押した人の画面に見えている内容から作る。checkin の匿名の回は、サーバーが名前を送らない（`docs/adr/0028`）ので押した人の画面にも無い。dice の伏せた出目は `exportRowsOf` が本人の端末でも落とす。**箱に入れると、ルームの全員（玄関に居る人）が読める**。各道具の画面で、その道具を開けばルームの誰でも読める中身と同じ範囲なので、新しく開示される値は無い（timer の完成記録の表示名は #408 の追記の範囲）
- **題**: 玄関の入力欄の値は端末のメモリだけ（送らない・残さない）
- **消える時機**: ルームの破棄（アイドル 30 分・在室者 0 人の退出・配布による再起動）で箱ごと消える（`destroy-room.ts`）。端末にも残さない（決め 6）
- **XSS**: §1.3 の「表示の XSS の対策」

## 8. Constitution Check

憲法（[`docs/constitution.md`](../../constitution.md) v2.1.4）のコンプライアンスゲート。

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. テスト駆動開発 | 通過 | 各タスクは Red（§9 のテスト名と期待）→ Green の順。純粋な関数（`putSection`・`composeTakeaway` ほか）を先に書く |
| II. 技術選定は ADR を通す | 通過 | 新しい依存は足さない。サーバーに足す状態と wire は ADR 0040（Proposed）を通してから実装する |
| III. 揮発インメモリと単純運用 | 通過 | 箱は同期サーバーのメモリにだけ置き、ルームの破棄で消す（TK-17）。永続化しない。端末にも残さない。配布は 1 回（同期サーバーが先） |
| IV. 境界の型安全 | 通過 | 新しいコマンドは strict の valibot で検める（`takeaway.put`・`takeaway.remove`）。フレームは画面の境界で検める。遷移の失敗は `Result` |
| V. 実画面検証 | 通過 | §11 の実画面の確認（まとめ役）。E2E を新しい spec で足す |
| VI. 依存は内向き | 通過 | room-core は純粋。時計は引数。web-kit は room-core を読まず関数で受ける。接続層は解析せずアプリケーション層の `claim` を呼ぶ |
| VII. 検査は壊して確かめる | 通過 | 足すテストごとに変異を足す（§10。帯 4230〜4319） |
| VIII. 記録が正本 | 通過 | 決定は ADR 0040 と 0011 の追記、契約の正本は `packages/room-core/src/takeaway.ts` 1 つ、設計と計画はこの文書 |
| IX. 小さく回す | 通過 | 段ごとに単独で緑になる形に割る（§9）。PR の粒度はまとめ役が決める（§15 の相談 3） |
| X. 抽象は実需で | 通過 | 共有するのは 8 つの道具が使う部品と hook（`TakeawayPutButton`・`useTakeawayPut`）だけ。組み立ては玄関だけが使うので玄関に置く。ダウンロードは 20 行未満なので写す |
| XI. 秘密と個人情報を持ち込まない | 通過 | 節の中身を「個人に紐づく」として扱い、揮発のみ・ログに出さない・ルームのハブにだけ配る。入れた人を預からない。0011 の追記（Proposed）に分類を書いた |

**逸脱なし。** Complexity Tracking での正当化を要する項目はない。

## 9. 実装計画（段とタスク）

### 共通の約束（どのタスクにも効く）

- 作業ツリーは `/home/vscode/wt/741`。Node 26 の `PATH` を前に付ける（`PATH=/home/vscode/.local/node-v26.13.1-linux-x64/bin:$PATH`）
- 検査のコマンドは実在を確かめたもの: `pnpm -C /home/vscode/wt/741/<pkg> test`・`… typecheck`・`… lint`（room-core・web-kit・landing・各道具の web は vitest、`apps/tasuki-sync` は `bun test`）、
  `node /home/vscode/wt/741/scripts/mutation-check.mjs --id <ID>`（作業ツリーが clean のときだけ動く。先にコミット）、
  `node --test /home/vscode/wt/741/scripts/mutation-check.test.mjs`、監査 `node /home/vscode/wt/741/scripts/audit-<名前>.mjs`
  （cwd で根を決める監査は、まとめ役が流す。`AGENTS.md`）
- テストの名前は Given / When / Then（SC032）で、番号を入れない（SC029）
- 変異は §10 の帯の中だけ。宣言を触ったら、全パッチの `git apply --check` と `node --test scripts/mutation-check.test.mjs` の「適用できる」を流す（`docs/guides/procedures/mutations.md`）
- 実装を直したら、同じファイルを壊す既存のパッチが当たるかを確かめる（§13 の一覧）
- コミットの題は英語の Conventional Commits、本文は日本語。閉鎖キーワードを書かない

### 段 1: room-core・同期サーバー・wire（この段だけで緑。画面は変わらない）

#### T1 room-core: 持ち帰り箱の型・スキーマ・遷移

- 触るファイル: `packages/room-core/src/takeaway.ts`（新）・`src/wire.ts`・`src/index.ts`・`tests/takeaway.test.ts`（新）・`tests/wire.test.ts`
- 先に書くテスト（Red）:
  - `Given 空の箱 / When 節を入れる / Then 末尾に足し putAt を持つ`
  - `Given 同じ道具と枠の節がある / When 入れ直す / Then 位置を保ったまま中身と時刻を替える`
  - `Given 枠だけが違う節がある / When 入れる / Then 別の節として末尾に足す`
  - `Given 節が上限の数ある / When 新しい枠を入れる / Then full で箱を変えない`
  - `Given 節が上限の数ある / When 既にある枠を入れ直す / Then 受け付ける`（数の上限は新しい枠にだけ効く）
  - `Given 合計が上限ちょうど / When 1 字増える入れ直しをする / Then full で箱を変えない`（境界は「以下なら受ける」）
  - `Given 節がある / When 外す / Then その節だけが消え並びは保つ` と `Given 無い枠 / When 外す / Then 同じ箱を返す`
  - `Given 1 節の上限ちょうどの中身 / When 送る命令を作る / Then 命令を返す`・`Given 上限を 1 字超える / Then null`・`Given 字数は内だが JSON のバイト数が上限を超える / Then null`
  - スキーマ: `takeaway.put` の余剰の項目・空の中身・大文字や長すぎる枠・上限を超える中身を拒む。`takeaway.remove` も strict。フレームは非 strict（未知の項目を残しても受ける）・`result` は知らない値でも受ける
  - `isHubCommand` が `takeaway.remove` を真、`takeaway.put` を偽にする
- 実装: §4.1 のとおり。`putSection` は箱を作り直して返す（破壊しない）
- 検査: `pnpm -C /home/vscode/wt/741/packages/room-core test`（カバレッジの下限 lines・branches 90）・`typecheck`・`lint`
- 変異: 4230〜4237（§10）
- コミットの題: `feat(room-core): add the takeaway box wire and transitions (#741)`

#### T2 同期サーバー: 保管と破棄

- 触るファイル: `apps/tasuki-sync/src/ports/takeaway-store.ts`（新）・`src/adapters/in-memory-takeaway-store.ts`（新）・`src/application/destroy-room.ts`・`test/destroy-room.test.ts`・`test/support/spy-destroyer.ts`（呼びかけの時と同じく、破棄の束の型が増えるので）
- 先に書くテスト: `Given 箱のあるルーム / When 破棄する / Then 箱を捨てる`（`destroy-room.test.ts` に足す）・保管の get / put / remove の往復
- 実装: `RoomDestroyerDeps` に `takeaways: { clearRoom(roomCode: string): void }`（**必須**。省略可にすると本番の配線から落ちても全テストが緑のまま）
- 検査: `pnpm -C /home/vscode/wt/741/apps/tasuki-sync test`・`typecheck`・`lint`
- 変異: 4240（§10）
- コミットの題: `feat(sync): keep the takeaway box per room and drop it on destroy (#741)`

#### T3 同期サーバー: 入れる・外す・配る

- 触るファイル: `apps/tasuki-sync/src/application/takeaway-handlers.ts`（新）・`src/application/hub-handlers.ts`・`test/takeaway-handlers.test.ts`（新）・`test/hub-takeaway.test.ts`（新）・`test/support/room-builder.ts`（要れば）
- 先に書くテスト:
  - `Given poker として在席する接続 / When takeaway.put を claim に渡す / Then 真を返し poker の節を入れ 本人にだけ stored を返し ハブの接続すべてへ箱を配る`
  - `Given 本文に takeaway.put の字が無い / When claim する / Then 偽を返し解析しない`（解析の関数を数える偽物で確かめる）
  - `Given 読めない JSON / When claim する / Then 偽を返す`・`Given 別のコマンドの本文に takeaway.put の字がある / Then 偽を返す`
  - `Given 余剰の項目つき / Then invalid を返し箱を変えない`・`Given 上限を超える中身 / Then too-large`
  - `Given ルームに居ない接続 / Then not-in-room`・`Given timer として在席する接続が topic の受け口から送る / Then not-in-room`（道具として在席するルームで引く）
  - `Given 容量を使い切った参加者 / When もう一度入れる / Then too-soon で箱を変えない`・`Given 別の参加者 / Then 受け付ける`
  - `Given 箱がいっぱい / Then full`
  - ハブ: `Given 箱に節がある / When ハブが takeaway.remove を送る / Then 外してハブの接続すべてへ配る`・`Given 無い枠 / Then 何も返さない`・`Given 無い枠を容量の数だけ外した / Then 次は歯止め`・`Given 無い枠を 1,000 回外す / Then 返事は容量を引いた通数で小さい`・`Given 知らない道具の綴り / Then INVALID_COMMAND`・`Given ルームに居ないハブの接続 / Then NOT_IN_ROOM`
  - `Given ハブの接続 / When ルームを作る・参加する / Then いまの箱（空なら空の並び）を 1 通送る`
  - `Given 道具の接続 / When takeaway.remove を送る / Then INVALID_COMMAND`（topic・roulette・agenda・checkin・track・dice の既存の拒否で落ちることを 1 つ確かめる）
  - ログ: 入れる・外す・拒む のどれでもロガーへ 1 行も書かない
- 実装: §4.2。レート制限は `createTokenBucketLimiter`（容量 10・3,000ms に 1 回）。鍵は `${roomCode}:${participantId}`。ハブの接続へ配るのは `deps.sendFrame(connIds, frame)`（実体は `to.hub.broadcast`）
- 検査: `pnpm -C /home/vscode/wt/741/apps/tasuki-sync test`・`typecheck`・`lint`
- 変異: 4241〜4251（§10）
- コミットの題: `feat(sync): accept takeaway puts and removals and deliver the box to the hub (#741)`

#### T4 同期サーバー: 受け口の前段と配線

- 触るファイル: `apps/tasuki-sync/src/adapters/ws/tool-channel.ts`・`src/adapters/ws-adapter.ts`・`src/adapters/ws/raw-tools.ts`・`src/create-sync-server.ts`・`src/assembly/hub.ts`・`test/live-ws.takeaway.test.ts`（新）・`test/ws/tool-channel.test.ts`（新。2026-12-07 の時点で `test/ws/` に受け口のテストのファイルは無い）
- 先に書くテスト:
  - 受け口: `Given claim が真を返す / When 1 通受ける / Then 渡す先を呼ばない`・`Given claim が偽 / Then 今までどおり解析して渡す`・`Given 大きさの上限を超える / Then claim を呼ばずに超過を返す`（poker の受け口も同じ 3 つ）
  - 実 WS（`live-ws.room-call.test.ts` の作りを写す）: `Given 玄関・timer・poker・topic の 4 接続 / When timer と poker と topic から入れる / Then 3 つの受け取りが本人にだけ届き 玄関に 3 節の箱が届く`・`Given 玄関から外す / Then 玄関に 2 節の箱が届く`・`Given 玄関から takeaway.put を送る / Then INVALID_COMMAND`
- 実装: §4.2 の「前段で見分ける」。`ws-adapter.ts` はハブ以外の受け口に `claim` を渡すだけ
- 検査: `pnpm -C /home/vscode/wt/741/apps/tasuki-sync test`・`typecheck`・`lint`。監査 `audit-assembly-wiring`・`audit-log-hygiene`・`audit-dependency-direction` はまとめ役が流す
- 変異: 4252〜4256（§10）
- コミットの題: `feat(sync): route takeaway puts from every tool connection before the tool schema (#741)`

#### T5 配る順の記録

- 触るファイル: `deploy/README.md`（節「持ち帰り（#741）」を「全員を同じ道具へ呼ぶ（#677）」の後に足す）
- 中身: §3.2 の窓の表・配る順・`e2e/specs/takeaway.spec.ts` は `local` だけ（タグ無し）であること
- 検査: `node /home/vscode/wt/741/scripts/check-links.mjs`
- コミットの題: `docs: describe the deploy order for the takeaway box (#741)`

### 段 2: web-kit の共有部品・sync の受け口・玄関の組み立て（この段だけで緑。画面に区画はまだ出ない）

sync-client は変えない（`sendIfOpen` が既にある・#677）。

#### T6 web-kit: `useTakeawayPut`・`TakeawayPutButton`・`useToolRoomSync` の受け口

- 触るファイル: `packages/web-kit/src/sync/use-takeaway-put.ts`（新）・`src/sync/use-tool-room-sync.ts`・`src/sync/index.ts`・`src/room/takeaway-put-button.tsx`（新）・`src/room/takeaway-view.ts`（新）・`src/room/index.ts`・`tests/use-takeaway-put.test.ts`（新）・`tests/takeaway-put-button.test.tsx`（新）・`tests/takeaway-copy-fits-font-base.test.ts`（新）・`tests/use-tool-room-sync.test.ts`・`packages/web-kit/README.md`・`scripts/audit-ui-components.mjs`（`SHARED_UI_ENTRIES` に 1 行）
- 先に書くテスト:
  - `Given 開いた接続 / When put する / Then encode の命令を sendIfOpen で送り sending になる`
  - `Given encode が null / When put する / Then 送らずに too-large になる`
  - `Given sendIfOpen が偽 / When put する / Then failed になり溜めない`
  - `Given sending の枠 / When stored の受け取りが届く / Then その枠だけ stored になる`（別の枠は変えない）
  - `Given 知らない result の受け取り / Then failed`
  - `Given sending の枠 / When 接続が閉じる / Then failed`
  - `useToolRoomSync`: `Given takeaway の見分けを渡した / When 受け取りの返事が届く / Then 道具の parse へ渡さず 同期の告知（syncStale）を変えない`
  - 部品: 押すと `port.put(slot, markdown)`・`disabled` なら押せない・状態ごとにボタンの字が替わり（幅と高さは同じ）、詳しい文が目に見えない `aria-live` の領域に出る（役割 `status` は名乗らない）
  - 書体: 部品の文言（§2 の TK-3〜TK-7 の文と「持ち帰りに入れる」「入れています…」）が `outsideBase` で空
- 実装: §4.3。文言の定数は部品のファイルに置く
- 検査: `pnpm -C /home/vscode/wt/741/packages/web-kit test`・`typecheck`・`lint`
- 変異: 4260〜4266（§10）
- コミットの題: `feat(web-kit): add the takeaway put hook and button (#741)`

#### T7 玄関の純粋な層: 組み立て・見分け・外すコマンド

- 触るファイル: `apps/landing/src/hub/takeaway-markdown.ts`（新）・`src/hub/hub-frames.ts`・`src/hub/hub-commands.ts`・`tests/hub/takeaway-markdown.test.ts`（新）・`tests/hub/hub-frames.test.ts`・`tests/hub/hub-commands.test.ts`
- 先に書くテスト（§5 の決まりを 1 つずつ）:
  - `Given 節が 0 / When まとめる / Then 空文字`
  - `Given 節が 2 つ / When まとめる / Then 題の行・空行・節・空行・節の順で 末尾に改行 1 つ`
  - `Given 題が空 / Then 会のまとめ`・`Given 題に改行 / Then 空白 1 つに替える`
  - `Given 1 行目が ## で始まらない節（timer の形） / Then 前に ## と道具の名前を足す`・`Given ## で始まる節 / Then 何も足さない`
  - `Given 節の中に # の行 / Then 書き換えない`
  - `Given 知らない道具の綴り / Then 綴りをそのまま見出しに使う`
  - ファイル名にコードが入らない（`takeawayFileName` の引数は日時だけ）
  - `Given コピーした後に 1 節を入れ直した / When 数える / Then 1`（`putAt` が変われば「まだ」に戻る）
  - 見分け: `takeaway` フレームは `{ kind: 'takeaway' }`・壊れた `takeaway` フレームは `drop`・お題と呼びかけの見分けは変わらない
- 実装: §5
- 検査: `pnpm -C /home/vscode/wt/741/apps/landing test`・`typecheck`・`lint`
- 変異: 4270〜4276（§10）
- コミットの題: `feat(landing): compose the takeaway Markdown and classify the box frame (#741)`

### 段 3: 玄関の区画

#### T8 玄関: 区画「持ち帰り」

- 触るファイル: `apps/landing/src/hub/use-hub-sync.ts`・`src/platform/download.ts`（新）・`src/screens/TakeawayPanel.tsx`（新）・`src/screens/RoomChoice.tsx`（1 行と prop 1 つ）・`src/App.tsx`（1 行）・`src/takeaway.css`（新）と読み込み 1 行・`scripts/lib/layer-direction.mjs`（`WEB_IO_FILES` に `apps/landing/src/platform/download.ts`）・`tests/hub/hub-takeaway.test.tsx`（新）・`tests/takeaway-panel.test.tsx`（新）・`tests/takeaway-copy-fits-font-base.test.ts`（新）
- 先に書くテスト:
  - `Given 箱を受け取っていない / Then 区画を描かない`（TK-19）
  - `Given 空の箱 / Then 空の文を出し コピーと保存を押せない`（TK-20）
  - `Given 2 節 / Then 道具の名前・見出し・時刻と外すを並べ 全文を読むだけの欄に出す`（TK-21）。欄は `textarea[readonly]` で、節の中の `<img src=x onerror=…>` が要素として DOM に現れない
  - `Given コピーに成功 / Then まだ持ち帰っていないものが消える`・`Given コピーに失敗 / Then 失敗の文を出し 数は変わらない`（TK-22・TK-24）
  - `Given 保存を押す / Then ダウンロードの関数を名前と全文で 1 回呼び 数が 0 になる`（TK-23。ダウンロードは偽物に差し替える）
  - `Given 外すを押す / Then takeaway.remove を送る`・`Given 接続が閉じている / Then 送らずに失敗の文`（TK-25）
  - `Given 題を入れる / Then 全文の 1 行目に出る`
  - 書体: 区画の文言が `outsideBase` で空
- 実装: §4.4。区画は合言葉の区画の後に置く。区画の見出しは「持ち帰り」、欄の名前は「持ち帰る Markdown」、題の欄は「題（なくてもよい）」
- 検査: `pnpm -C /home/vscode/wt/741/apps/landing test`・`typecheck`・`lint`。`audit-dependency-direction`・`audit-ui-components`・`audit-web-sync-boundary` はまとめ役が流す
- 変異: 4280〜4287（§10）
- コミットの題: `feat(landing): show the takeaway section on the room choice screen (#741)`

### 段 4: 各道具への配置（道具ごとに独立したタスク。どの順でもよい）

各タスクの共通の形:

1. 道具の受け口の純粋な層（`server-message.ts` か同期の見分けの所）に `parse<道具>TakeawayReceipt(raw)`（`parseBoundaryMessage(TakeawayReceiptFrameSchema, raw)` の 3 行。呼びかけの `parse<道具>RoomCall` と同じ形）を足す
2. 同期フックが `takeaway` の見分けと `encode`（room-core の `takeawayPutCommand`）を渡し、戻り値の `takeaway` を画面へ通す
3. コピーの部品に任意の prop `takeaway?: TakeawayPort` を足し、コピーのボタンの隣に `{takeaway && <TakeawayPutButton port={takeaway} slot="<枠>" markdown={markdown} disabled={<コピーが押せない条件>} />}` を 1 行置く
4. ルームの画面がその部品へ `takeaway={sync.takeaway}` を 1 行渡す（端末の記録の画面には渡さない）

先に書くテスト（道具ごとに同じ 3 つ）:

- `Given ルームの画面 / When 持ち帰りに入れるを押す / Then コピーと同じ文字列を <枠> の枠で送る`
- `Given 受け取り stored が届く / Then 入れましたを出し 同期の告知を出さない`
- `Given 端末の記録の画面 / Then 持ち帰りに入れるを描かない`

| タスク | 道具 | 触るファイル（主なもの） | 枠 | 道具に固有のテスト | 変異 | コミットの題 |
|---|---|---|---|---|---|---|
| T9 | agenda | `apps/agenda-web/src/server-message.ts`・`src/hooks/use-agenda-sync.ts`・`src/components/SummaryCopy.tsx`・`src/screens/AgendaRoom.tsx`・`tests/takeaway.test.tsx`（新） | `summary` | 映す表示に切り替えている間の出し方は、いまのコピーのボタンと同じにする（コピーが出ていなければ出さない） | 4290〜4292 | `feat(agenda): put the summary into the takeaway box (#741)` |
| T10 | checkin | `apps/checkin-web/src/server-message.ts`・`src/hooks/use-checkin-sync.ts`・`src/components/RevealCopy.tsx`・`src/screens/CheckinRoom.tsx`・`tests/takeaway.test.tsx`（新） | `checkin`・`checkout` | `Given 匿名の回 / Then 送る文字列に名前が 1 つも無い`（TK-10）・やり方の側で枠が決まる | 4293〜4295 | `feat(checkin): put the revealed result into the takeaway box (#741)` |
| T11 | roulette | `apps/roulette-web/src/server-message.ts`・`src/hooks/use-roulette-sync.ts`・`src/components/ResultCopy.tsx`・`src/screens/RouletteRoom.tsx`・`tests/takeaway.test.tsx`（新） | `result` | 結果が無いときは押せない | 4296〜4298 | `feat(roulette): put the result into the takeaway box (#741)` |
| T12 | track | `apps/track-web/src/server-message.ts`・`src/hooks/use-track-sync.ts`・`src/components/TakeHome.tsx`・`src/screens/TrackRoom.tsx`・`tests/takeaway.test.tsx`（新） | `breakdown` | 記録が無いときは押せない（`hasRecord`） | 4299〜4301 | `feat(track): put the breakdown into the takeaway box (#741)` |
| T13 | dice | `apps/dice-web/src/server-message.ts`・`src/hooks/use-dice-sync.ts`・`src/components/result/LogExport.tsx`・`src/screens/DiceRoom.tsx`・`tests/takeaway.test.tsx`（新） | `log` | `Given 自分の伏せた未公開の振り / Then 送る文字列に出目と合計が無い`（TK-9） | 4302〜4304 | `feat(dice): put the roll log into the takeaway box (#741)` |
| T14 | topic | `apps/topic-web/src/topic-markdown.ts`（新）・`src/server-message.ts`・`src/hooks/use-topic-sync.ts`・`src/components/CurrentTopic.tsx`（場のお題の表示）・`src/screens/TopicRoom.tsx`・`tests/topic-markdown.test.ts`（新）・`tests/takeaway.test.tsx`（新） | `topic` | `topicMarkdown`: 本文の `#` の行を 3 段下げ 6 段で止める・フェンスの中は下げない・題を逃がす・お題が無いと押せない | 4305〜4308 | `feat(topic): put the current topic into the takeaway box (#741)` |
| T15 | timer | `apps/timer-web/src/sync/dispatch.ts`・`src/sync/use-timer-sync.ts`・`src/ui/components/RecordMarkdownCopy.tsx`・まとめの画面（`Summary`）・`test/ui/takeaway.test.tsx`（新）・`test/sync/dispatch.test.ts` | `session` | `dispatch` が受け取りの返事を契約（`ServerMsgSchema`）より先に見分ける。`History` には描かない | 4309〜4311 | `feat(timer): put the session summary into the takeaway box (#741)` |
| T16 | poker | `apps/poker-web/src/hooks/useSync.ts`・`src/components/EstimateLog.tsx`・`src/App.tsx`（要れば）・`tests/takeaway.test.tsx`（新） | `estimates` | 受け取りの返事を poker の契約より先に見分け `syncStale` を立てない。記録が無いと押せない | 4312〜4314 | `feat(poker): put the estimate log into the takeaway box (#741)` |

- timer・poker は `useToolRoomSync` を使わないので、同期フックの中で `useTakeawayPut` を直接使う（`sendIfOpen` は `SyncConnection` のもの）
- 各タスクの検査: `pnpm -C /home/vscode/wt/741/apps/<道具の web> test`・`typecheck`・`lint`
- **#738 がフッターを各道具の画面へ 1 行で置く**。同じルームの画面のファイルに触るので、差し込みは JSX の 1 行と prop 1 つに留める

#### T17 E2E の spec（書くのは実装役、流すのはまとめ役）

- 触るファイル: `e2e/specs/takeaway.spec.ts`（新）。既存の spec に足さない
- シナリオは §11
- コミットの題: `test(e2e): cover the takeaway box across tools (#741)`

## 10. 変異の宣言（帯 4230〜4319 と、レビューで足した 4440〜4471）

宣言（`scripts/lib/mutation-declarations/`）から作った表（#741 の 3 回目の直しで、実物と全行を突き合わせた。件数は 97）。
番号は帯の中で実装役が決めたので、最初の割り振りの案とは違う。壊し方の正本は宣言の `label` とパッチ。

| ID | pkg | 壊し方（宣言の label） | 守るテスト |
|---|---|---|---|
| 4230 | packages/room-core | 持ち帰り箱の入れ直しが位置を保たず、節を末尾へ移す | `tests/takeaway.test.ts` |
| 4231 | packages/room-core | 持ち帰り箱の節の鍵を道具だけにする（同じ道具の別の枠を上書きする） | `tests/takeaway.test.ts` |
| 4232 | packages/room-core | 持ち帰り箱の節の数の上限の比較を 1 つずらす（>= を > にする） | `tests/takeaway.test.ts` |
| 4233 | packages/room-core | 持ち帰り箱の合計字数の上限を、入れ直しでは数えない | `tests/takeaway.test.ts` |
| 4234 | packages/room-core | 持ち帰りの送る前のバイト数の検めを外す | `tests/takeaway.test.ts` |
| 4235 | packages/room-core | 持ち帰りの節を入れるコマンド（takeaway.put）のスキーマを strict でない v.object にする | `tests/takeaway.test.ts` |
| 4236 | packages/room-core | 持ち帰りの枠の綴りの規則（小文字ではじまる 24 字以内の英数とハイフン）を外す | `tests/takeaway.test.ts` |
| 4237 | packages/room-core | HUB_COMMAND_NAMES から takeaway.remove を落とす（道具の接続が節を外せる） | `tests/wire.test.ts` |
| 4240 | apps/tasuki-sync | ルームの破棄で持ち帰り箱を捨てない | `test/destroy-room.test.ts` |
| 4241 | apps/tasuki-sync | 持ち帰りの claim が、本文に takeaway.put の字が無くても JSON を解析する | `test/takeaway-handlers.test.ts` |
| 4242 | apps/tasuki-sync | 持ち帰りの claim が、読めない JSON でも真を返す（INVALID_JSON が返らない） | `test/takeaway-handlers.test.ts` |
| 4243 | apps/tasuki-sync | 持ち帰りの claim が、受け口の道具として在席しているかを見ずに、接続のいるルームを引く | `test/takeaway-handlers.test.ts` |
| 4244 | apps/tasuki-sync | 持ち帰りの入れた結果（takeaway.receipt）を、送った接続でなくハブの全接続へ送る | `test/takeaway-handlers.test.ts` |
| 4245 | apps/tasuki-sync | 持ち帰りの箱の中身を、ハブの接続へ配らない | `test/takeaway-handlers.test.ts` |
| 4246 | apps/tasuki-sync | 持ち帰りの入れるに、レート制限を掛けない | `test/takeaway-handlers.test.ts` |
| 4247 | apps/tasuki-sync | 持ち帰りのレート制限の鍵から、ルームコードを落とす（参加者 ID だけにする） | `test/takeaway-handlers.test.ts` |
| 4248 | apps/tasuki-sync | 持ち帰りの箱がいっぱい（full）でも、節を保管してしまう | `test/takeaway-handlers.test.ts` |
| 4249 | apps/tasuki-sync | 持ち帰りの外すで、外す節が無いとき、送った接続に箱の全体を返す | `test/hub-takeaway.test.ts` |
| 4250 | apps/tasuki-sync | ハブからの参加の後に、いまの持ち帰りの箱を送らない | `test/hub-takeaway.test.ts` |
| 4251 | apps/tasuki-sync | 持ち帰りの外すで、道具の綴りが実在するかを見ない | `test/hub-takeaway.test.ts` |
| 4252 | apps/tasuki-sync | 受け口が、claim が真でも渡す先（道具の処理）を呼ぶ | `test/ws/tool-channel.test.ts` |
| 4253 | apps/tasuki-sync | 受け口が、大きさの上限の前に claim を呼ぶ | `test/ws/tool-channel.test.ts` |
| 4254 | apps/tasuki-sync | poker の受け口に claim を渡さない | `test/live-ws.takeaway.test.ts` |
| 4255 | apps/tasuki-sync | timer の受け口に claim を渡さない | `test/live-ws.takeaway.test.ts` |
| 4256 | apps/tasuki-sync | ハブの受け口にも claim を渡す（ハブの接続から節を入れられる） | `test/live-ws.takeaway.test.ts` |
| 4260 | packages/web-kit | 命令を作れない（上限の外）のに送ろうとする | `tests/use-takeaway-put.test.ts` |
| 4261 | packages/web-kit | 知らない結果の受け取りを「入れた」にする | `tests/use-takeaway-put.test.ts` |
| 4262 | packages/web-kit | 返事を待っていない枠にも受け取りで状態を作る | `tests/use-takeaway-put.test.ts` |
| 4263 | packages/web-kit | 接続が閉じても返事待ちの枠を失敗にしない | `tests/use-takeaway-put.test.ts` |
| 4264 | packages/web-kit | 持ち帰りの受け取りを、道具のフレームとしても解析に回す | `tests/use-tool-room-sync.test.ts` |
| 4265 | packages/web-kit | 送っている間もボタンを押せる | `tests/takeaway-put-button.test.tsx` |
| 4266 | packages/web-kit | 入れた後の文から、見られる場所の案内を外す | `tests/takeaway-put-button.test.tsx` |
| 4270 | apps/landing | 見出しの無い節（timer の形）に道具の名前の見出しを足さない | `tests/hub/takeaway-markdown.test.ts` |
| 4271 | apps/landing | 節と節の間を空行にせず改行 1 つで繋ぐ | `tests/hub/takeaway-markdown.test.ts` |
| 4272 | apps/landing | 題が空のとき「会のまとめ」を入れない | `tests/hub/takeaway-markdown.test.ts` |
| 4273 | apps/landing | 題の中の改行を空白に替えない | `tests/hub/takeaway-markdown.test.ts` |
| 4274 | apps/landing | 「まだ持ち帰っていない」の印に入れた時刻を含めない | `tests/hub/takeaway-markdown.test.ts` |
| 4275 | apps/landing | ハブの受信の見分けから takeaway の枝を外す | `tests/hub/hub-frames.test.ts` |
| 4276 | apps/landing | 外す命令で道具の綴りと枠を取り違える | `tests/hub/hub-commands.test.ts` |
| 4280 | apps/landing | 箱を受け取っていないのに区画を描く | `tests/takeaway-panel.test.tsx` |
| 4281 | apps/landing | 箱が空でもまとめてコピーを押せる | `tests/takeaway-panel.test.tsx` |
| 4282 | apps/landing | 全文の欄を読むだけにしない | `tests/takeaway-panel.test.tsx` |
| 4283 | apps/landing | 保存しても「まだ持ち帰っていない数」が減らない | `tests/takeaway-panel.test.tsx` |
| 4284 | apps/landing | コピーに失敗しても「持ち帰った」とする | `tests/takeaway-panel.test.tsx` |
| 4285 | apps/landing | 外す命令が送れなくても失敗の文を出さない | `tests/takeaway-panel.test.tsx` |
| 4286 | apps/landing | 題の欄の値を全文に入れない | `tests/takeaway-panel.test.tsx` |
| 4287 | apps/landing | 同期フックが箱のフレームを受けても状態にしない | `tests/hub/hub-takeaway.test.tsx` |
| 4288 | apps/landing | 全文の欄の字の大きさを 16px 未満の段にする | `tests/takeaway-panel.test.tsx` |
| 4290 | apps/agenda-web | 持ち帰りに入れるの枠の綴りを summary でなく別の綴りにする | `tests/takeaway.test.tsx` |
| 4291 | apps/agenda-web | 持ち帰りに入れる文字列をコピーと違うもの（末尾に改行を足したもの）にする | `tests/takeaway.test.tsx` |
| 4292 | apps/agenda-web | 持ち帰りの受け取りを見分けない（契約に合わないフレームとして捨てる） | `tests/takeaway.test.tsx` |
| 4293 | apps/checkin-web | 持ち帰りに入れるの枠を、やり方の側によらず checkin に固定する | `tests/takeaway.test.tsx` |
| 4294 | apps/checkin-web | 持ち帰りに入れる文字列を、匿名の回でも名前つきの回として作る | `tests/takeaway.test.tsx` |
| 4295 | apps/checkin-web | 持ち帰りの受け取りを見分けない（契約に合わないフレームとして捨てる） | `tests/takeaway.test.tsx` |
| 4296 | apps/roulette-web | 持ち帰りに入れるの枠の綴りを result でなく別の綴りにする | `tests/takeaway.test.tsx` |
| 4297 | apps/roulette-web | 持ち帰りに入れる文字列をコピーと違うもの（末尾に改行を足したもの）にする | `tests/takeaway.test.tsx` |
| 4298 | apps/roulette-web | 持ち帰りの受け取りを見分けない（契約に合わないフレームとして捨てる） | `tests/takeaway.test.tsx` |
| 4299 | apps/track-web | 持ち帰りに入れるの枠の綴りを breakdown でなく別の綴りにする | `tests/takeaway.test.tsx` |
| 4300 | apps/track-web | 記録が無くても持ち帰りに入れるを押せる | `tests/takeaway.test.tsx` |
| 4301 | apps/track-web | 持ち帰りの受け取りを見分けない（契約に合わないフレームとして捨てる） | `tests/takeaway.test.tsx` |
| 4302 | apps/dice-web | 持ち帰りに入れるの枠の綴りを log でなく別の綴りにする | `tests/takeaway.test.tsx` |
| 4303 | apps/dice-web | 見える行が無くても持ち帰りに入れるを押せる | `tests/takeaway.test.tsx` |
| 4304 | apps/dice-web | 持ち帰りの受け取りを見分けない（契約に合わないフレームとして捨てる） | `tests/takeaway.test.tsx` |
| 4305 | apps/topic-web | 場のお題の Markdown で、本文の見出しを 3 段でなく 2 段しか下げない | `tests/topic-markdown.test.ts` |
| 4306 | apps/topic-web | 場のお題の Markdown で、フェンスコードの開きを覚えない（コードの中の # の行も見出しとして下げる） | `tests/topic-markdown.test.ts` |
| 4307 | apps/topic-web | 持ち帰りに入れるの枠の綴りを topic でなく別の綴りにする | `tests/takeaway.test.tsx` |
| 4308 | apps/topic-web | 持ち帰りの受け取りを見分けない（契約に合わないフレームとして捨てる） | `tests/takeaway.test.tsx` |
| 4309 | apps/timer-web | 持ち帰りの受け取りを timer の契約より先に見分けない | `test/sync/dispatch-takeaway.test.ts`、`test/ui/takeaway.test.tsx` |
| 4310 | apps/timer-web | 接続が閉じても、返事を待つ持ち帰りを失敗にしない | `test/ui/takeaway.test.tsx` |
| 4311 | apps/timer-web | セッションのまとめを session 以外の枠で持ち帰りに入れる | `test/ui/takeaway.test.tsx` |
| 4312 | apps/poker-web | 見積もりの記録を estimates 以外の枠で持ち帰りに入れる | `tests/takeaway.test.tsx` |
| 4313 | apps/poker-web | 接続が閉じても、返事を待つ持ち帰りを失敗にしない | `tests/takeaway.test.tsx` |
| 4314 | apps/poker-web | 持ち帰りの受け取りを poker の契約より先に見分けない | `tests/takeaway.test.tsx` |
| 4315 | apps/topic-web | 場のお題の Markdown で、題の Markdown の記号を逃がさない | `tests/topic-markdown.test.ts` |
| 4316 | packages/web-kit | 持ち帰りの知らせに role=status を付ける | `tests/takeaway-put-button.test.tsx` |
| 4317 | packages/web-kit | 持ち帰りの読み上げの領域を、目に見える作りにして流れへ戻す | `tests/takeaway-put-button.test.tsx` |
| 4318 | apps/poker-web | 足の記録の持ち帰りに入れるを、シートが出るとき（4 件以上）だけにする | `tests/takeaway.test.tsx` |
| 4319 | apps/dice-web | 持ち帰りに入れるを CSV のボタンより後ろに置く | `tests/takeaway.test.tsx` |
| 4440 | apps/tasuki-sync | 持ち帰りの外すで、外す節が無い（空振り）とき、枠を使わない | `test/hub-takeaway.test.ts` |
| 4441 | apps/tasuki-sync | 持ち帰りの clearRoom（ルームの破棄で箱を捨てる処理そのもの）を何もしない形にする | `test/live-ws.takeaway.test.ts` |
| 4442 | apps/tasuki-sync | 持ち帰り箱のルーム全体の上限（64,000 字）を倍にする | `test/takeaway-handlers.test.ts` |
| 4443 | packages/web-kit | 持ち帰りに入れる同期の部品が、返事の時間切れの予約をしない | `tests/use-takeaway-put.test.ts` |
| 4444 | packages/web-kit | 持ち帰りに入れ直したとき、前の送信の時間切れの予約を外さない | `tests/use-takeaway-put.test.ts` |
| 4445 | packages/web-kit | 持ち帰りのボタンの結果の字を重ねず、状態で幅が変わる | `tests/takeaway-put-button.test.tsx` |
| 4446 | packages/web-kit | 持ち帰りの失敗が続いても、読み上げの中身を付け直さない | `tests/takeaway-put-button.test.tsx` |
| 4447 | packages/web-kit | 持ち帰りの結果が続いたとき、押し直しをボタンの字に出さない | `tests/takeaway-put-button.test.tsx` |
| 4448 | packages/web-kit | 持ち帰りのボタンの見せない字を、読み上げから隠さない | `tests/takeaway-put-button.test.tsx` |
| 4449 | packages/web-kit | 持ち帰りの結果の字が、いつまでも元に戻らない | `tests/takeaway-put-button.test.tsx` |
| 4450 | apps/poker-web | 足の記録の持ち帰りに入れるを、札の外の別の行でなく札の中へ戻す | `tests/takeaway.test.tsx` |
| 4451 | apps/landing | 持ち帰りの節の見出しを、文字でなく HTML として描く（dangerouslySetInnerHTML） | `tests/takeaway-panel.test.tsx` |
| 4452 | apps/landing | 持ち帰りの節の見出しの言い換えが枠を見ず、チェックアウトもチェックインの見出しになる | `tests/hub/takeaway-markdown.test.ts` |
| 4453 | apps/landing | 持ち帰りの節の見出しで、## の無い 1 行目を使わず道具の名前にする（timer の同語反復） | `tests/hub/takeaway-markdown.test.ts`、`tests/takeaway-panel.test.tsx` |
| 4454 | apps/landing | 持ち帰りの全文で、節の終わりの開いたままのコードフェンスを閉じない | `tests/hub/takeaway-markdown.test.ts` |
| 4455 | apps/landing | 持ち帰りのフェンスの閉じを、開きより短い並びでも閉じとして数える | `tests/hub/takeaway-markdown.test.ts` |
| 4456 | apps/landing | 持ち帰りの「外す」の読み上げ名を節ごとに分けず、どれも「外す」にする | `tests/takeaway-panel.test.tsx` |
| 4457 | apps/landing | 持ち帰りの項目を、格子でなく折り返す flex に戻す | `tests/takeaway-panel.test.tsx` |
| 4458 | apps/landing | 持ち帰りのコピーの失敗の領域が aria-live を持たない | `tests/takeaway-panel.test.tsx` |
| 4460 | apps/landing | 持ち帰りの項目を、画面の幅が 40rem 以上なら 4 列にする（見出しの列が区画の幅で潰れる） | `tests/takeaway-panel.test.tsx` |
| 4461 | packages/web-kit | 持ち帰りのボタンが、送っている間 disabled になる（aria-disabled でなく） | `tests/takeaway-put-button.test.tsx` |
| 4462 | packages/web-kit | 持ち帰りのボタンが、送っている間も押せる見た目のまま（aria-disabled を付けない） | `tests/takeaway-put-button.test.tsx` |
| 4463 | apps/landing | 持ち帰りのフェンスを閉じる行を、リストの項目の中でも行頭に足す | `tests/hub/takeaway-markdown.test.ts` |
| 4464 | apps/landing | 持ち帰りのフェンスを、リストの項目より浅い行が来ても閉じたとみなさない | `tests/hub/takeaway-markdown.test.ts` |
| 4465 | apps/landing | 持ち帰りのフェンスを、引用が終わっても閉じたとみなさない | `tests/hub/takeaway-markdown.test.ts` |
| 4466 | apps/landing | 持ち帰りの「少し待って」を、持ち帰りのエラーとして見分けない（合言葉の欄に出る） | `tests/hub/hub-frames.test.ts`、`tests/hub/hub-takeaway.test.tsx` |
| 4467 | apps/landing | 持ち帰りの外す直後のエラーを、呼びかけ・合言葉の応答を待っていても持ち帰りのものにする | `tests/hub/hub-frames.test.ts` |
| 4468 | apps/landing | 持ち帰りのエラーの文を、次に外しても消さない | `tests/hub/hub-takeaway.test.tsx` |
| 4469 | packages/web-kit | 持ち帰りの失敗の字も、4 秒で元の字へ戻す | `tests/takeaway-put-button.test.tsx` |
| 4470 | packages/web-kit | 持ち帰りの失敗の字を、送る中身が変わっても残す | `tests/takeaway-put-button.test.tsx` |
| 4471 | apps/tasuki-sync | 持ち帰りの枠の綴りの上限（24 字）を倍にする | `test/takeaway-handlers.test.ts` |

段 4 の ID は道具のタスクの表の帯の中で、実装役が 1 本ずつ決める（ラベル・パッチの名前は `docs/guides/procedures/mutations.md` の形）。

## 11. E2E と実画面で確かめる項目（まとめ役が流す）

### E2E（`e2e/specs/takeaway.spec.ts`・タグ無し＝`local` だけ）

本番の E2E（`e2e:prod`）は `@core` だけを流す。この spec は実ルームを作って中身を確かめるので、タグを付けない（`e2e/README.md`「シナリオとタグ」）。

1. `Given 玄関と checkin と poker の 3 枚 / When checkin の匿名の回を開いて入れ poker で見積もって入れる / Then 玄関の区画に 2 件が入れた順に並び まだ持ち帰っていないものが 2 件と出る`
2. `Given 2 件の箱 / When まとめてコピーする / Then クリップボードの 1 行目が # 日付 会のまとめ（Tasuki）で 2 節が続き ルームのコードも checkin の名前も含まない`（クリップボードは既存の spec〔`poker-estimate-log.spec.ts`〕と同じ許可の付け方）
3. `Given 2 件の箱 / When .md で保存する / Then ダウンロードの名前が tasuki-takeaway- で始まり .md で終わり 中身がコピーと同じ`
4. `Given 2 件の箱 / When poker の節を外す / Then 別の玄関の画面からも 1 件になる`
5. `Given poker の節がある / When poker で見積もりを足して入れ直す / Then 位置は 2 番目のまま中身が替わり まだ持ち帰っていないものが 1 件に戻る`
6. `Given 節の中に <img src=x onerror=…> を含む poker のアイテム名 / When 入れる / Then 玄関に img 要素が無く 欄に字のまま出る`

### 実画面で確かめる項目（`docs/guides/procedures/live-check.md`）

- 玄関の区画の置き場と見た目（幅 320px・768px・1280px）。#739 の新しい並べ方の中で、区画が崩れないか
- 8 つの道具それぞれで「持ち帰りに入れる」がコピーのボタンの隣に並び、押すと知らせが出ること（timer はまとめの画面、topic は場のお題の読む面）
- 長い箱（poker 30 件ほど）で欄が縦に伸びすぎないこと（欄の高さは固定で中がスクロール）
- 「節」「玄関」「各」の字が画面に出ていないこと（ext 層の読み込みが起きない。開発者ツールの通信で `*-ext.woff2` が無い）

## 12. 検証の時間の見積もり

直前の実測を根拠にする。#677 の計画（`docs/superpowers/plans/2026-11-27-room-call.md` の見積もりの表。同じ機械）を写す。
2026-12-07 にこの作業ツリーで `pnpm -C packages/room-core test` を流して通った（カバレッジ 100%）が、時間は測っていない。

| 検証 | 1 回 | 回数 |
|---|---|---|
| パッケージごとの単体テスト（room-core・web-kit・landing・道具の web） | 1 分 | 各タスク数回 |
| 同期サーバーの単体テスト（`bun test`） | 2〜3 分 | T2〜T4 で各数回 |
| 変異 `--id`（タスクごとに 3〜11 本） | 1〜3 分 | 各タスク 1〜2 回 |
| 当たらなくなった既存のパッチの `git apply --check`（§13） | 1 分 | 各タスク 1 回 |
| `pnpm check:fast`（統合後・まとめ役） | 15 分 | 2 回 |
| 新しい E2E の spec だけ（まとめ役） | 3 分 | 3 回 |
| E2E 全件（Chromium・まとめ役） | 15 分 | 1 回 |
| CI | 25 分 | 2 回 |

想定の 2 倍を超えたら人へ報告する。

## 13. 足したときに当たらなくなりうる既存の変異・監査

### 13.1 既存の変異のパッチ（触るファイルを壊すもの）

2026-12-07 に `scripts/mutations/*.patch` の `+++ b/<パス>` を引いた結果。**当たらなくなるかは差し込む行の位置で決まる**ので、各タスクの終わりに `git apply --check` で確かめ、当たらないものだけ文脈を作り直す（壊し方は変えない）。

| 触るファイル | そのファイルを壊す既存のパッチ |
|---|---|
| `packages/room-core/src/wire.ts` | m262・m264・m2022・m3490・m3491・m3492 |
| `apps/tasuki-sync/src/application/hub-handlers.ts` | m110・m2000・m2027・m2028 ほか（`grep -l -- "+++ b/apps/tasuki-sync/src/application/hub-handlers.ts" scripts/mutations/*.patch` で全件を引く。#677 の m3404〜m3408 を含む） |
| `apps/tasuki-sync/src/application/destroy-room.ts` | m80・m160・m510・m2500・m2501・m3405 ほか |
| `apps/tasuki-sync/src/adapters/ws-adapter.ts` | m13・m83・m1623・m1624 ほか |
| `apps/tasuki-sync/src/adapters/ws/tool-channel.ts` | m231・m232・m233・m234・m916・m919 |
| `apps/tasuki-sync/src/adapters/ws/raw-tools.ts` | m1622・m1628・m3850 |
| `apps/tasuki-sync/src/create-sync-server.ts` | m150・m438・m508・m1625・m2003 |
| `apps/landing/src/hub/hub-frames.ts` | m88・m1780・m3465 |
| `apps/landing/src/hub/use-hub-sync.ts` | m1783・m2009・m2030・m3475・m3479 ほか |
| `apps/landing/src/screens/RoomChoice.tsx` | m87・m2604・m2605・m2606・m4018 ほか |
| `packages/web-kit/src/sync/use-tool-room-sync.ts` | m92・m3434・m3437・m3483 ほか |
| `apps/timer-web/src/sync/dispatch.ts` | m99・m3469 |
| `apps/timer-web/src/sync/use-timer-sync.ts` | m62・m66・m1661・m1662・m1663 ほか |
| `apps/poker-web/src/hooks/useSync.ts` | m18・m19・m100・m3472・m616 ほか |
| `scripts/lib/layer-direction.mjs` | m1722・m1723・m1734・m3744 ほか |
| 道具のコピーの部品（`RecordMarkdownCopy`・`EstimateLog`・`ResultCopy`・`SummaryCopy`・`RevealCopy`・`TakeHome`）と `TopicRoom.tsx` | 各 3〜20 本（同じ `grep` で引く。`LogExport.tsx` を壊すパッチは 0 本） |

「ほか」は出力が長くて省いた分。件数は実装役が同じコマンドで数え直す（`docs/guides/counting-and-writing.md`）。

### 13.2 監査

- **新しい道具は足さない**ので、道具の列挙を持つ監査（`docs/guides/architecture.md` の `git grep -lw checkin -- scripts …` で引ける `audit-assembly-wiring`・`audit-dependency-direction`・`audit-domain-error-shape`・`audit-domain-side-effects`・`audit-log-hygiene`・`audit-structure`・`audit-ui-components`・`audit-web-sync-boundary`・`lib/layer-direction.mjs`・`lib/mutation-weights.mjs`）の道具の一覧は直さない
- **ハブのコマンドを足す**: `HUB_COMMAND_NAMES` は `Record` なので足し忘れは型検査が落とす。道具の接続での拒否は `isHubCommand` で自動に効く（T3 のテストで 1 つ確かめる）
- 直すもの: `scripts/audit-ui-components.mjs` の `SHARED_UI_ENTRIES`（`TakeawayPutButton`・T6）、`scripts/lib/layer-direction.mjs` の `WEB_IO_FILES`（玄関の `platform/download.ts`・T8）、`packages/web-kit/README.md`（入口の一覧）
- 新しいファイルが入る監査（直さないが、通ることを確かめる）: `audit-public-surface`（room-core・web-kit の公開の名前は製品コードで使う分だけ）・`audit-log-hygiene`（持ち帰りの処理はログを書かない）・`audit-domain-side-effects`（`takeaway.ts` に時計・乱数の語が無い）・`audit-assembly-wiring`（組み立ての部品を足すなら `parts` の 1 行。`assembly/` に新しいファイルを作らなければ不要）・`audit-structure`（テストの名前の規則）

## 14. ISSUE 本文との食い違い

1. **topic は Markdown を作る処理を持たない。** ISSUE の表の `apps/topic-web/src/copy.ts` は文言の定数だけで、コピーの部品も無い。新しい関数 `topicMarkdown` を足す（§6.1・T14）
2. **track の Markdown は `apps/track-web/src/copy.ts` ではなく `packages/track-core/src/markdown.ts` の `toMarkdown`。** コピーの部品は `TakeHome.tsx`
3. **ルーム名はサーバーに無い。** 作成の時にルームのコードの頭（slug）を作るのに使うだけで、名簿・snapshot に載らない（`create-room.ts`・`nanoid-code-gen.ts`）。決め 5 の「ルーム名（あれば）」は、そのままではコードの一部を載せることになるので、題の入力欄で代える（§15 の相談 1）
4. **道具は 8 つ**（ISSUE の 7 つに dice〔#725〕が加わった）
5. ISSUE の「会を締める」ボタン・「ルームが消える前の知らせ」・「閉じるときの確認」は、まとめ役の決め 3・7 で作らない
6. ISSUE の「使った順」は、サーバーが知る「最初に入れた順」で代える（§1.3）
7. **名前の重なり**: checkin のやり方に `takeaway-goal`（持ち帰りたいこと）、track に部品 `TakeHome`（持ち帰り〔#476〕）が既にある。識別子は `takeaway`（wire）・`Takeaway*`（部品）にし、track の画面の「Markdown で持ち帰れます」の文言はそのまま残す

## 15. まとめ役への相談

1. **題名（決め 5 の代案）**: ルーム名はサーバーに無い（§14 の 3）。案 (a) 玄関の題の入力欄（端末のメモリだけ・空なら「会のまとめ」）——この設計の推し。案 (b) ルームのコードの頭（slug）を題にする——コードの一部を載せるので決め 5 に反する。案 (c) 場のお題のタイトルを題の初期値にする——お題は会の題とは限らない。(a) で進めてよいか
2. **計画の置き場**: 指示どおり設計と計画をこの 1 つの文書（`docs/superpowers/specs/`）に置いた。`docs/guides/plan-writing.md` は実装計画を `docs/superpowers/plans/` に置き、検査 `audit-plan-gate` がそちらの Constitution Check を見る。計画を plans へ分けるなら、§8〜§13 を移す
3. **PR の分け方**: 段 1〜3 と段 4 の 8 つの道具を 1 本にすると差分が大きい（変異 50 本ほど）。案は「段 1〜3 で 1 本・段 4 で 1 本」の 2 本。段 1 だけで配っても画面は変わらない（wire は任意）
4. **ADR の番号**: 0040 を使った。並行の #738・#739 が新しい ADR を足すなら、後からマージする側が付け直す
5. **入れたときに「最初の画面で見られます」と案内するか**: 道具の画面に玄関への道は既にある（戻るのリンク）。見える字は「持ち帰りに入れました」だけにし、「最初の画面で見られます」は読み上げの文（`TAKEAWAY_PUT_TEXT.stored`）に入れた（変異 4266 が守る）

## 16. 改定（2026-12-29・#896） — ダイスの節の大きさ

§6.2 の表の dice の行（ログ 50 行・最悪の見積もり約 6,000）は、次に置き換わった。上の本文は書き換えない。

- 最悪の形を決める上限は、画面が見せるログ 200 行（`LOG_VIEW_LIMIT`）。測った字数は [`docs/adr/0039`](../../adr/0039-dice.md) の追記（2026-12-29・#896）の「持ち帰りとの関係」が正本
- 10 個ずつ振る形では 1 節の上限 16,000 字を超える。超えたら TK-4 の知らせを出し、コピーで持ち帰ってもらう（poker・track と同じ扱い）

## 17. 改定（2027-01-02・#956） — 節の数の上限

§1.3 の表の「上限: 節の数」と最悪の実測値、§4.1 の定数の値は、次に置き換わった。上の本文は書き換えない。

- 節の数の上限は 13（メモの枠の分）。1 通の最悪の実測は 385,202 バイト。理由と測り方は [`docs/adr/0040`](../../adr/0040-takeaway-box.md) の追記（2027-01-02・#956）が正本
