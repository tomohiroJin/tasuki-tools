# Tasuki

モブプログラミング × TDD を支援する**ツール群（単一 monorepo）**。
Tasuki は二本柱で成り立つ。**実用ツール集**（timer・poker 等、実務で使うツール群を提供する）と
**AI 駆動開発の実践場**（MCP・複数 AI エージェントによる開発プロセス自体の実践・実証）。

## 収録ツール

### 1. TDD Mob Pro Timer

モブプログラミングのドライバー交代タイマー。いまのお題を読んで表示する（お題はお題ツールで作る・#91）。**本番公開中。**

- **構成**
  - [`packages/timer-core`](packages/timer-core/) — ドメインロジック（集約・状態遷移・完成記録・検証）
  - [`apps/timer-web`](apps/timer-web/) — フロントエンド（React + Vite・`base=/timer/`）
  - [`apps/tasuki-sync`](apps/tasuki-sync/) — リアルタイム同期サーバー（Bun + WebSocket・揮発インメモリ）。
    **poker・お題と共用**（#95 S2 で 1 プロセスへ統合・#91 でお題の経路を追加）
- **特徴**
  - WebSocket による全参加者リアルタイム同期（サーバープッシュ）
  - モブ順ローテーション表示・「今は誰の番か」の明示
  - 現ドライバー不在時の次担当への自動繰上
  - 任意のルーム参加合言葉
  - ルームのお題の表示（読むだけ。完成記録にはそのときのお題のタイトルを残す）
  - AI エージェントの実行を待つ間は「エージェント待ち」で交代のカウントを止め、待ちの回数と合計をまとめに残す（#938）
  - エディタの上に浮かべるミニ表示（対応ブラウザだけ。押せるのは一時停止・再開・スキップと、エージェント待ちの終了）と、会議室の画面に出す読むだけの映す画面（#736）
- 概要: [`docs/timer/README.md`](docs/timer/README.md)
- アーキテクチャ: [`docs/timer/ARCHITECTURE.md`](docs/timer/ARCHITECTURE.md)
- 設計判断（ADR）: [`docs/timer/adr/`](docs/timer/adr/)

### 2. Planning Poker

見積り合意のためのプランニングポーカー。**本番公開中**（初回公開は 2026-08-28・[#66](https://github.com/tomohiroJin/tasuki-tools/issues/66)）。

- **構成**
  - [`packages/poker-core`](packages/poker-core/) — ドメインロジック（デッキ・ラウンド・集計）
  - [`apps/poker-web`](apps/poker-web/) — フロントエンド（React + Vite・`base=/poker/`）
  - [`apps/tasuki-sync`](apps/tasuki-sync/) — リアルタイム同期サーバー（timer・お題と共用）
- **特徴**
  - ルームのお題の表示（読むだけ・#91）
- 概要: [`docs/poker/README.md`](docs/poker/README.md)
- SDD 成果物: [`docs/poker/specs/`](docs/poker/specs/)

### 3. 玄関（ツール選択 LP）

訪問者がツールを選ぶための入口。ツール選択そのものを「手札」にしており、poker と同じ
象牙の札が並ぶ。**本番公開中**（初回公開は 2026-08-28・[#66](https://github.com/tomohiroJin/tasuki-tools/issues/66)）。

- **構成**: [`apps/landing`](apps/landing/) — Vite + React・静的サイト（同期サーバー無し・`base=/`）
- 世界観は [`packages/ui`](packages/ui/) の「夜のカードテーブル」を共有
- ルームの「いまどこ」の一行メモ（80 字まで・ルームの誰でも書ける）を、玄関と timer で見て直せる。途中から入った人の最初の画面に出る。サーバーのメモリにだけ置き、ルームの破棄で消える（[#941](https://github.com/tomohiroJin/tasuki-tools/issues/941)）

### 4. お題（Topic Board）

お題を用意して、ルームの全員（玄関・timer・poker・ルーレット）に見せるツール。玄関の「進める」の区画の札から開く。**本番公開中**（初回公開は 2026-09-27・[#91](https://github.com/tomohiroJin/tasuki-tools/issues/91)。配布の手順は [`deploy/topic/NOTES.md`](deploy/topic/NOTES.md)）。

- **構成**
  - [`packages/topic-core`](packages/topic-core/) — ドメインロジック（お題・定型バンク・検証・AI 生成のプロンプト）
  - [`apps/topic-web`](apps/topic-web/) — フロントエンド（React + Vite・`base=/topic/`）
  - [`apps/tasuki-sync`](apps/tasuki-sync/) — リアルタイム同期サーバー（timer・poker と共用）
  - [`packages/markdown`](packages/markdown/) — お題の本文の Markdown の解析（描画は各アプリ）
- **特徴**
  - 手入力・定型バンク・AI 生成（任意・運営者の Console の API キーで認証し、クレジット切れ・失敗時は定型へ縮退・未設定時は定型お題へ安全縮退）の 3 つで作る
  - 定型と AI は、お題の型（TDD／リファクタリング／設計・モデリング／デバッグの 4 つ）・言語・難易度を選んで作る。定型は 100 件以上で、どのお題も選んだ言語（10 言語）のコードで出す
  - お題はルームの持ち物で、timer のセッションをまたいで残る
  - 話し合う話題を全員で一覧に出し（まとめて貼れる）、順を決めて 1 つずつ場に出せる。場に出した話題には印が付き、消した話題はその場で元に戻せる。投票で順を戻した話題には票数が付き、持ち帰りの Markdown にも載る
- 設計判断: [`docs/adr/0021`](docs/adr/0021-topic-as-shared-context.md)

### 5. 進行役ルーレット（Facilitator Roulette）

その場の入る人から次の進行役をルーレットで決めるツール。玄関の「始める」の区画の札から開く。**本番公開中**（初回公開は 2026-10-14・[#94](https://github.com/tomohiroJin/tasuki-tools/issues/94)。配布の手順は [`deploy/roulette/NOTES.md`](deploy/roulette/NOTES.md)）。

- **構成**
  - [`packages/roulette-core`](packages/roulette-core/) — ドメインロジック（入る人・当たりの引き方（毎回入る人から一様に引く））
  - [`apps/roulette-web`](apps/roulette-web/) — フロントエンド（React + Vite・`base=/roulette/`）
  - [`apps/tasuki-sync`](apps/tasuki-sync/) — リアルタイム同期サーバー（共用。当たりはサーバーが引く）
- **特徴**
  - 円盤（SVG）が回って止まり、指し針の先に伏せた象牙の札がめくれる。どの画面も同じ席に止まる
  - 毎回、入る人から一様に引く（1 回の回転で 2〜4 人を選ぶときだけ、同じ人は重ならない）。ルームにいない人も名前を追加して入れられる
  - 動きを減らす設定では回さずに結果を出す
  - 入る人の全員を組に分ける（組の人数かグループの数を選ぶ）。直前と同じ組はできるだけ作らない（[#940](https://github.com/tomohiroJin/tasuki-tools/issues/940)）
  - 結果が出たら「結果をコピー」で、決まった人（2 人以上は全員・順番に回す回は 1 番から・組に分ける回は組ごと）と決め方を Markdown でコピーできる。見出しの日時は、その端末で結果を最初に出した時刻。コピーに失敗したら、同じ文を手で選べる欄に出す（[#676](https://github.com/tomohiroJin/tasuki-tools/issues/676)）
- 設計判断: [`docs/adr/0026`](docs/adr/0026-facilitator-roulette.md)・設計正本 [`docs/superpowers/specs/2026-10-12-facilitator-roulette-design.md`](docs/superpowers/specs/2026-10-12-facilitator-roulette-design.md)

### 6. 進行タイマー（Agenda Timer）

会の進行表（名前と長さを持つステップの並び）をルームの全員で同じ懐中時計の盤に映し、いまのステップの残りと、会全体が予定より押しているか巻いているかを見せるツール。玄関の「進める」の区画の札から開く。**本番公開中**（初回公開は 2026-10-21・[#429](https://github.com/tomohiroJin/tasuki-tools/issues/429) の第 1 段。配布の手順は [`deploy/agenda/NOTES.md`](deploy/agenda/NOTES.md)）。

- **構成**
  - [`packages/agenda-core`](packages/agenda-core/) — ドメインロジック（シナリオの検証と展開・進行の遷移・押し巻きと終了見込みの計算）
  - [`apps/agenda-web`](apps/agenda-web/) — フロントエンド（React + Vite・`base=/agenda/`）
  - [`apps/tasuki-sync`](apps/tasuki-sync/) — リアルタイム同期サーバー（共用。「自動で次へ」の判断と期限はサーバーが持つ）
- **特徴**
  - 時間切れの振る舞いをステップごとに選べる（押すまで待ってオーバーを数える／自動で次へ）。会の最中は延長（+1 / +3 / +5 分）と飛ばすだけで組み替える
  - お題の一覧があれば、組む画面の「お題の一覧から足す」で、まだ足していない話題を一覧の順にまとめてステップにできる（1 件の分を選ぶ。足してあるかはステップの名前で見分ける。「足した N 件を消す」で、足した行だけを消せる）。写すだけで、後の一覧の変更は時間割に届かない（[#423](https://github.com/tomohiroJin/tasuki-tools/issues/423)）
  - 盤は 1 周が予定の合計。12 時の竜頭（予定の終わり）と終了見込みの印の位置で押し巻きが読める。スクリーンに映す表示を持つ
  - シナリオは端末に保存して読み直せる。「サンプルから選ぶ」で、定例・リファインメント・ふりかえり・仕様レビュー会・学習会などの型を下書きに入れて編集できる。「下書きを空にする」で、手元の下書き（会の名前・ステップ・くりかえし）をまとめて空に戻せる（ルームのシナリオは変えない）。自分で組んだ下書きなど取り戻せない中身があるときは確かめ、ルームのシナリオの写しのままなら確かめずに空にする（サンプルのくりかえしの欄を持つときは、欄が戻らないので確かめる）。「ルームのシナリオに戻す」で戻るのはルームのシナリオで、空にした手元の下書きではない（ルームにシナリオが無いときは、このボタン自体が出ない）
  - 会の一部をくりかえすサンプルでは、下書きの「サンプルのくりかえし」で、その部分だけの回数を変えられる
  - 「くりかえし」でシナリオ全体を指定の回数だけ繰り返せる（朝会の 6 回、LT 会の 5 回など。回ごとの見出しで進行表を区切る）
  - 会が終わったら「Markdown でコピー」で、終了の一覧（かかった時間・予定との差・各ステップの押し巻き）を Markdown でコピーできる。見出しの日時は、その端末が会の終了を最初に受け取った時刻。コピーに失敗したら、同じ文を手で選べる欄に出す（[#676](https://github.com/tomohiroJin/tasuki-tools/issues/676)）
  - 会の脱線した話は「あとで話す」に置いて先へ進める（ルームの全員で同じ一覧。30 件まで・1 件 80 字まで。置いた人は出さない）。終了の一覧の Markdown の末尾に載り、会を終えなくてもコピー・持ち帰りできる（[#942](https://github.com/tomohiroJin/tasuki-tools/issues/942)）
- 設計判断: [`docs/adr/0027`](docs/adr/0027-agenda-timer.md)・設計正本 [`docs/superpowers/specs/2026-10-19-agenda-timer-design.md`](docs/superpowers/specs/2026-10-19-agenda-timer-design.md)

### 7. チェックイン・チェックアウト（Check-in Cards）

会の始まり（チェックイン）と終わり（チェックアウト）に、全員が絞り込んだ札から 1 枚を伏せて出し、一斉に開いて、誰がどれを出したか（匿名なら分布）を見せるツール。玄関の「始める」の区画の札から開く。2026-10-30 に本番へ配った（[#406](https://github.com/tomohiroJin/tasuki-tools/issues/406)・配布の記録は [`deploy/checkin/NOTES.md`](deploy/checkin/NOTES.md)）。

- **構成**
  - [`packages/checkin-core`](packages/checkin-core/) — ドメインロジック（やり方の表・回の遷移・受け手ごとの投影・境界のスキーマ）
  - [`apps/checkin-web`](apps/checkin-web/) — フロントエンド（React + Vite・`base=/checkin/`・dev は :5179）
  - [`apps/tasuki-sync`](apps/tasuki-sync/) — リアルタイム同期サーバー（共用。`?tool=checkin`。受け手ごとに写しを作って送る）
- **特徴**
  - 26 種のやり方（天気・数・ひとこと など。チェックイン・チェックアウトに 13 ずつ。選ぶ画面は目的ごとの小見出しで分ける）から 1 つ選び、全員が出したら自動で開く（待たずに開くこともできる）
  - **匿名はサーバーが送らないことで守る**。開く前は他人の札の中身を載せず、匿名で開いた後は札ごとの枚数だけを載せる。公開の仕方は誰かが出したら変えられない
  - 開いた後は札ごとに山に寄せる（一番多い山は金の縁）。動きを減らす設定では動かさず、開いた形をすぐ出す
  - 結果は保存しない（揮発インメモリ）。見学の人は札を出さず、数にも入らない
  - 札が開いたら「Markdown でコピー」で、やり方・公開の仕方・札ごとの人数を Markdown でコピーできる。名前つきの回は名前と答えを書き、**匿名の回は名前を 1 文字も書かない**（人数だけ）。見出しの日時は、その端末が回が開いたのを最初に受け取った時刻。コピーに失敗したら、同じ文を手で選べる欄に出す（[#676](https://github.com/tomohiroJin/tasuki-tools/issues/676)）
- 設計判断: [`docs/adr/0028`](docs/adr/0028-checkin-cards.md)・設計正本 [`docs/superpowers/specs/2026-10-28-checkin-checkout-design.md`](docs/superpowers/specs/2026-10-28-checkin-checkout-design.md)

### 8. うちわけ（Uchiwake）

モブ・ペア・勉強会の最中に、ルームの全員が同じ画面で「いまやっていること」を切り替え、何に何分使ったかを積み上げるツール。終わりに、作業名ごとの合計・割合と時系列を Markdown でコピーして持ち帰る。玄関の「記録する」の区画の札から開く。**本番公開中**（初回公開は 2026-12-01・[#476](https://github.com/tomohiroJin/tasuki-tools/issues/476)。配布の記録は [`deploy/track/NOTES.md`](deploy/track/NOTES.md)）。

- **構成**
  - [`packages/track-core`](packages/track-core/) — ドメインロジック（区切りの列の遷移・手直し・集計と候補・Markdown の組み立て・境界のスキーマ）
  - [`apps/track-web`](apps/track-web/) — フロントエンド（React + Vite・`base=/track/`・dev は :5180）
  - [`apps/tasuki-sync`](apps/tasuki-sync/) — リアルタイム同期サーバー（共用。`?tool=track`。全員に同じ写しを配る）
- **特徴**
  - 切り替えは 1 回の操作。名前を付けずに始められ、後から付けられる。候補（お題・定番・最近使った作業名）は数字キー 1〜9 でも選べる
  - 止め忘れ・切り替え忘れを直せる（「◯分前から」・始まりと終わりの調整・分割・後からの追加・直前の操作の取り消し）
  - 休憩は作業と分けて数え、合計と割合から外す。合計と割合は丸める前の値から計算する
  - **誰が切り替えたかを残さない**。記録が持つのは作業名と時間だけで、個人ごとの集計はできない
  - 記録は保存しない（揮発インメモリ）。全員が離れると区切りを閉じ、戻った人に再開するかを尋ねる
- 設計判断: [`docs/adr/0038`](docs/adr/0038-track-uchiwake.md)・設計正本 [`docs/superpowers/specs/2026-11-23-track-uchiwake-design.md`](docs/superpowers/specs/2026-11-23-track-uchiwake-design.md)

### 9. ダイス（Dice）

ルームの全員が同じ出目を同時に見られるダイスの道具。誰かが振ると、ダイスが盤の上を転がり（見た目は「ふつう」「クリスタル」「宝石」「金属」「石」「木」「骨」から選べ、材質ごとに転がり方の重さも違い、どれも軽い表示にできる。既定は 1 個ずつ色が違う。盤に同時に出すのは全員の分で 10 個まで）、全員の画面に同じ出目が出て、その場のログに残る。玄関の札の脇に置いた小道具（卓の上のダイス）から開く（札には並べない）。**本番公開中**（初回公開は 2026-12-17・[#725](https://github.com/tomohiroJin/tasuki-tools/issues/725)。配布の記録は [`deploy/dice/NOTES.md`](deploy/dice/NOTES.md)）。

- **構成**
  - [`packages/dice-core`](packages/dice-core/) — ドメインロジック（出目の決め方・式の解釈・境界のスキーマ）
  - [`apps/dice-web`](apps/dice-web/) — フロントエンド（React + Vite・`base=/dice/`・dev は :5181）
  - [`apps/tasuki-sync`](apps/tasuki-sync/) — リアルタイム同期サーバー（共用。`?tool=dice`。出目は同期サーバーが決める）
- 設計判断: [`docs/adr/0039`](docs/adr/0039-dice.md)・設計正本 [`docs/superpowers/specs/2026-12-04-dice-design.md`](docs/superpowers/specs/2026-12-04-dice-design.md)

### 10. 投票（Quick Vote）

会の途中でその場で問いを立て、ルームの全員が票を入れて、締め切ったら全員に同じ結果を出すツール。玄関の「決める」の区画の札から開く。**本番公開中**（初回公開は 2026-12-17・[#573](https://github.com/tomohiroJin/tasuki-tools/issues/573)。配布の記録は [`deploy/vote/NOTES.md`](deploy/vote/NOTES.md)）。

- **構成**
  - [`packages/vote-core`](packages/vote-core/) — ドメインロジック（投票の遷移・受け手ごとの投影・結果の Markdown・境界のスキーマ）
  - [`apps/vote-web`](apps/vote-web/) — フロントエンド（React + Vite・`base=/vote/`・dev は :5182）
  - [`apps/tasuki-sync`](apps/tasuki-sync/) — リアルタイム同期サーバー（共用。`?tool=vote`。受け手ごとに写しを作って送る）
- **特徴**
  - 型は単一選択・複数選択・持ち票の 3 つ。選択肢は始める人が 2〜10 個（持ち票は 30 個まで）書く。締め切るまで何度でも入れ直せる
  - 持ち票は、1 人 1〜10 票を候補へ分ける（同じ候補に何票でも）。開票の結果は票の多い順に並ぶ
  - お題の一覧に話題が 2 件以上あれば「お題の一覧を候補にする」で、一覧の順の候補と持ち票がまとめて入る（書きかけの候補があれば、消す前に確かめる）
  - 一覧を候補にした持ち票の開票後は「この順をお題の一覧に戻す」で、お題の一覧が票の多い順になり、行に票数が出る（今の順は置き換わる。投票で書き換えた・足した候補は、同じ題の話題があれば結び、無ければ入れずに名前を伝える）
  - **締め切るまで、他人の票の中身はサーバーが送らない**。途中に見えるのは、誰が入れ終えたかと何人中何人かだけ
  - 記名か匿名かは始めるときに選ぶ（既定は匿名）。**匿名の結果には名前を載せない**。締め切った結果は凍結する
  - 投票は保存しない（揮発インメモリ。端末にも残さない）。結果は Markdown でコピーでき、持ち帰りの箱にも入れられる
- 設計判断: [`docs/adr/0041`](docs/adr/0041-vote.md)・設計正本 [`docs/superpowers/specs/2026-12-07-vote-design.md`](docs/superpowers/specs/2026-12-07-vote-design.md)

### 11. あみだくじ（Amida）

スプリントのイベントの進行役や係のように、**「人の並び × 行き先の並び」を一度に割り振る**あみだくじの道具。ルームの参加者が自分の手元で縦線を選び、全員が選び終わると、たどる様子と結果を全員が同時に見る。行き先を伏せて始めると、開くまで行き先の名前はどの端末にも届かない。結果は手直しの印つきで Markdown・CSV に持ち出せる。玄関の札の「決める」の区画から開く。**本番公開中**（初回公開は 2026-12-17・[#735](https://github.com/tomohiroJin/tasuki-tools/issues/735)。配布の記録は [`deploy/amida/NOTES.md`](deploy/amida/NOTES.md)）。

- **構成**
  - [`packages/amida-core`](packages/amida-core/) — ドメインロジック（縦線の枠・並べ替えと横線の組み立て・たどる・手直し・受け手ごとの投影・境界のスキーマ）
  - [`apps/amida-web`](apps/amida-web/) — フロントエンド（React + Vite・`base=/amida/`・dev は :5183）
  - [`apps/tasuki-sync`](apps/tasuki-sync/) — リアルタイム同期サーバー（共用。`?tool=amida`。並べ替えと横線は同期サーバーが開く時に引く）
- 設計判断: [`docs/adr/0042`](docs/adr/0042-amida.md)・設計正本 [`docs/superpowers/specs/2026-12-07-amida-design.md`](docs/superpowers/specs/2026-12-07-amida-design.md)

### 12. メモ（Memo）

ルームの全員で同時に取るメモの道具。下の固定の入力欄から、キーワードと内容の 1 件を足すと、全員の画面の一覧に書いた人の名前と並ぶ。1 件は同じ欄で直せて、消せて、消した直後は元に戻せる。直している間は、ほかの人の画面に編集中と出る。一覧は、話題ごとの見出しと「キーワード … 内容」の箇条書きの Markdown でコピーでき、持ち帰りの箱にも入れられる（書いた人の名前は、入れる人が選んだ時だけ）。ほかの人が足しても消しても、自分の入力欄の位置・書きかけの字・日本語入力の変換は変わらない。ルームが消えると消える（端末にも残さない）。玄関の札の「記録する」の区画から開く。**未公開**（[#956](https://github.com/tomohiroJin/tasuki-tools/issues/956)。配る手順は [`deploy/memo/NOTES.md`](deploy/memo/NOTES.md)）。

- **構成**
  - [`packages/memo-core`](packages/memo-core/) — ドメインロジック（1 件の検め・足す・直す・消す・戻す・境界のスキーマ・上限）
  - [`apps/memo-web`](apps/memo-web/) — フロントエンド（React + Vite・`base=/memo/`・dev は :5184）
  - [`apps/tasuki-sync`](apps/tasuki-sync/) — リアルタイム同期サーバー（共用。`?tool=memo`）
- 設計判断: [`docs/adr/0045`](docs/adr/0045-memo.md)・設計正本 [`docs/superpowers/specs/2027-01-01-memo-design.md`](docs/superpowers/specs/2027-01-01-memo-design.md)

## 🔗 ライブデモ

**<https://tasuki.niku9.click/>** — 玄関（ツール選択 LP）が開きます。玄関でルームを作り、札からツールを選んでください
（ルーム作成 → 招待リンクで参加 → リアルタイム同期）。

| ツール | URL |
|---|---|
| 玄関 LP | <https://tasuki.niku9.click/> |
| TDD Mob Pro Timer | <https://tasuki.niku9.click/timer/> |
| Planning Poker | <https://tasuki.niku9.click/poker/> |
| お題（Topic Board） | <https://tasuki.niku9.click/topic/> |
| 進行役ルーレット | <https://tasuki.niku9.click/roulette/> |
| 進行タイマー | <https://tasuki.niku9.click/agenda/> |
| チェックイン・チェックアウト（Check-in Cards） | <https://tasuki.niku9.click/checkin/> |
| うちわけ（Uchiwake） | <https://tasuki.niku9.click/track/> |
| ダイス（Dice） | <https://tasuki.niku9.click/dice/> |
| 投票（Quick Vote） | <https://tasuki.niku9.click/vote/> |
| あみだくじ（Amida） | <https://tasuki.niku9.click/amida/> |

> ルームを作るのも名乗るのも**玄関 1 つだけ**です（#95 S5c）。ルームコードを伴わずに各ツールの URL を開くと、
> 玄関へ送られます。
>
> Slack などに URL を貼ると、Tasuki の紹介（題名・一行の説明・画像）が出ます（[#434](https://github.com/tomohiroJin/tasuki-tools/issues/434)）。
> 検索エンジンに出すのは、玄関と説明のページだけです（[#943](https://github.com/tomohiroJin/tasuki-tools/issues/943)）。ルームの URL と道具の画面は出しません（`X-Robots-Tag: noindex`）。
>
> 玄関と各道具の画面の下端のフッターから、説明のページを開けます（[#738](https://github.com/tomohiroJin/tasuki-tools/issues/738)）:
> [Tasuki について](https://tasuki.niku9.click/about/)・[使い方](https://tasuki.niku9.click/guide/)・
> [データの扱い](https://tasuki.niku9.click/privacy/)・[お問い合わせ](https://tasuki.niku9.click/contact/)。
> 玄関の中の画面で、ルームには接続しません。お問い合わせの窓口は GitHub の Issues（要望・困りごとのテンプレートがあります）です。

## クイックスタート

### 前提

- **Node.js 26 系**（版の下限の正本は `toolchain.json` の `node`。`package.json` の `engines` も同じ下限を求める。ここには版を写さない。pnpm 11 系が `node:sqlite` を使うため、20 では起動しません）
- pnpm（版は `package.json` の `packageManager` が決める。`corepack enable` すればその版が使われる）
- **Bun** — 同期サーバー（`apps/tasuki-sync`）の起動とテストに必要

```bash
corepack enable
pnpm install
pnpm dev     # 全アプリの dev サーバーを並列起動する
pnpm test    # 全パッケージのテストを実行する
```

**起動したら <http://localhost:5175/> を開いてください。** `pnpm dev` は玄関・各ツールの画面と同期サーバーの
プロセスをまとめて立ち上げ、ログには複数のポートが並びますが、**入口はこの 1 つだけ**です（本番と同じ形）。

> ⚠ **ツールの dev サーバー（:5173 / :5174 / :5176 / :5177 / :5178 / :5179 / :5180 / :5181 / :5182 / :5183）を直接開かないでください。**
> #95 S5c で入口を玄関 1 つに畳んだため、ルームコードを伴わずに開くと玄関（`/`）へ
> 送り返されます。:5173 / :5174 / :5176 / :5177 / :5178 / :5179 / :5180 / :5181 / :5182 / :5183 では `/` がそのツール自身なので、Vite の base
> リダイレクトと噛み合って**ページの再読み込みが止まらなくなります**。

起動・個別プロセスの内訳・検査コマンドの詳しい手順は
[`docs/guides/development.md`](docs/guides/development.md) を参照してください。

## ドキュメント

- [`AGENTS.md`](AGENTS.md) — AI エージェント向けの絶対規則と二本柱
- [`docs/README.md`](docs/README.md) — 文書地図（目的別の入口）
- [`docs/guides/development.md`](docs/guides/development.md) — 起動・テストの流し方と、検査・CI・依存の更新ほかの手順への入口

バックログは GitHub Issues で管理しています。

## 技術スタック

TypeScript / React 19 + Vite / Bun / WebSocket / Valibot / neverthrow / Vitest / bun:test / Playwright（E2E） / turbo

## ライセンス

コードも文書（`docs/` の ADR・ガイドを含む）も [MIT License](LICENSE) です。ただし、次の第三者のものは除きます。

- **使っているソフトウェアと書体**: それぞれのライセンスに従います（書体は SIL Open Font License 1.1）
- **読み上げの音声**（timer と agenda の `public/sounds/` の `voice-*`・`count-*`・`timeout-*`）: AivisSpeech で合成しました。
  音声モデルのライセンスは [ACML 1.0](https://github.com/Aivis-Project/ACML/blob/master/ACML-1.0.md) です。
  本人や公式と誤解させる使い方などが禁じられているので、音声を取り出して使うときは原文を確かめてください

使っているソフトウェアと書体のライセンスは
[`apps/landing/public/third-party-licenses.txt`](apps/landing/public/third-party-licenses.txt) にまとめ、サイトの「Tasuki について」からも読めます。

## 貢献のしかた

要望や不具合は GitHub Issues へお寄せください。Pull Request の受け方と、AI を使った Issue・Pull Request の扱いは [`CONTRIBUTING.md`](CONTRIBUTING.md) にあります。

## ステータス

| ツール | 公開パス | 状態 |
|---|---|---|
| TDD Mob Pro Timer | `/timer/` | 本番公開中 |
| Planning Poker | `/poker/` | 本番公開中 |
| 玄関 LP | `/` | 本番公開中 |
| Topic Board | `/topic/` | 本番公開中 |
| Facilitator Roulette | `/roulette/` | 本番公開中 |
| Agenda Timer | `/agenda/` | 本番公開中 |
| Check-in Cards | `/checkin/` | 本番公開中 |
| Uchiwake（うちわけ） | `/track/` | 本番公開中 |
| Dice（ダイス） | `/dice/` | 本番公開中 |
| Quick Vote（投票） | `/vote/` | 本番公開中 |
| Amida（あみだくじ） | `/amida/` | 本番公開中 |
| Memo（メモ） | `/memo/` | 未公開 |

公開の履歴は次のとおりです（GitHub Releases は使っていません。大きめの配布には注釈付きタグを打ち、変更点の要約をタグの本文に書いています。配布の詳しい記録は各 Issue と [`deploy/RELEASES.md`](deploy/RELEASES.md) にあります）。

| 日付 | 内容 | Issue |
|---|---|---|
| 2026-08-28 | `v3.0.0`。単一 monorepo への統合を本番へ反映。玄関 LP と Planning Poker を初回公開し、timer を `/timer/` へ移設 | [#66](https://github.com/tomohiroJin/tasuki-tools/issues/66) |
| 2026-09-06 | `v3.1.0`。同期と入室まわりを整え（同期できていないことの表示・混雑時の入り直し）、ルームコードの接尾辞を 8 文字にした | [#144](https://github.com/tomohiroJin/tasuki-tools/issues/144) ほか |
| 2026-09-23 | `v4.0.0`。入口を玄関 1 つにし、全員を同格にして、同期サーバーを 1 本に統合 | [epic #95](https://github.com/tomohiroJin/tasuki-tools/issues/95) |
| 2026-09-27 | お題（Topic Board）を初回公開し、timer・poker・玄関にお題を表示（配布時にはタグを打たず、`v4.1.0` に含めた） | [#91](https://github.com/tomohiroJin/tasuki-tools/issues/91) |
| 2026-10-14 | `v4.1.0`（v4.0.0 以降の 36 PR）。進行役ルーレットを初回公開。デザインシステムの部品層（#320）・timer から Tailwind を外す（#321）・PC の幅の収まり（#316）などをまとめて反映。09-27 に配ったお題（#91）もこのタグに含む | [#94](https://github.com/tomohiroJin/tasuki-tools/issues/94)・[#91](https://github.com/tomohiroJin/tasuki-tools/issues/91) |
| 2026-10-19 | `v4.2.0`（v4.1.0 以降の 31 PR）。timer の休憩・poker の見積もりの記録と見学者・ルーレットの決め方を増やした | [#402](https://github.com/tomohiroJin/tasuki-tools/issues/402)・[#93](https://github.com/tomohiroJin/tasuki-tools/issues/93)・[#419](https://github.com/tomohiroJin/tasuki-tools/issues/419)・[#401](https://github.com/tomohiroJin/tasuki-tools/issues/401) ほか |
| 2026-10-21 | `v4.3.0`（v4.2.0 以降の 1 PR）。進行タイマー（Agenda Timer）を初回公開。玄関に 5 枚目の札を出し、同期サーバーが `?tool=agenda` を受けるようにした | [#429](https://github.com/tomohiroJin/tasuki-tools/issues/429) |
| 2026-10-24 | `v4.4.0`（v4.3.0 以降の 6 PR）。進行タイマーのくりかえしと利用者フィードバックの直し、Slack などに貼ったときの紹介・共通のアイコン・robots.txt などサイトの外側を揃えた。本番の Caddy 2.6.2 に合わせてキャッシュの指定を直した（#437） | [#429](https://github.com/tomohiroJin/tasuki-tools/issues/429)・[#434](https://github.com/tomohiroJin/tasuki-tools/issues/434) |
| 2026-10-30 | `v4.5.0`（v4.4.0 以降の 14 PR）。会の始まりと終わりの札（Check-in Cards）を初回公開し、玄関に 6 枚目の札を出した。ルーム画面の見出しを各道具で揃え、進行タイマーで 12 時間までの会・poker の隠しモード・ルーレットの「いつものメンツ」を足した。推移依存の脆弱性の解き直し（fast-uri）と、E2E・CI の Caddy を本番の 2.11.7 へ揃えたのもこの回 | [#406](https://github.com/tomohiroJin/tasuki-tools/issues/406)・[#447](https://github.com/tomohiroJin/tasuki-tools/issues/447)・[#455](https://github.com/tomohiroJin/tasuki-tools/issues/455)・[#403](https://github.com/tomohiroJin/tasuki-tools/issues/403)・[#458](https://github.com/tomohiroJin/tasuki-tools/issues/458)・[#444](https://github.com/tomohiroJin/tasuki-tools/issues/444) ほか |
| 2026-11-12 | `v4.6.0`（v4.5.0 以降の 66 PR）。画面の崩れ（余白の持ち主・共通の見出しと下端の帯・札と行の並び）を部品で直し、隣り合うブロックの重なりと間を E2E で測るようにした。Check-in Cards のやり方を 8 枚の揃った札で選べるようにし、手札の札に名前と意味を添えた。ルーレットの「いつものメンツ」をいまの人から作れるようにし、timer の休憩の時刻比較を直した。AI 駆動開発の運用（ADR・フック・check:fast / check:full・変異検査のシャード）を整えたのもこの回 | [#479](https://github.com/tomohiroJin/tasuki-tools/issues/479)・[#480](https://github.com/tomohiroJin/tasuki-tools/issues/480)・[#465](https://github.com/tomohiroJin/tasuki-tools/issues/465)・[#468](https://github.com/tomohiroJin/tasuki-tools/issues/468)・[#469](https://github.com/tomohiroJin/tasuki-tools/issues/469)・[#574](https://github.com/tomohiroJin/tasuki-tools/issues/574) ほか |
| 2026-11-18 | `v4.6.1`（v4.6.0 以降の 29 PR）。機能の追加は無く、timer の名簿の改名・代理追加の欄でかな漢字変換の確定の Enter で送らないように直した。同期サーバーを道具ごとの組み立てに分け、timer・poker・agenda・roulette・玄関の大きいフックと部品を責務で分けるなど、アーキテクチャと設計原則を見直したのもこの回 | [#482](https://github.com/tomohiroJin/tasuki-tools/issues/482)・[#595](https://github.com/tomohiroJin/tasuki-tools/issues/595)（IME の直しは [PR #627](https://github.com/tomohiroJin/tasuki-tools/pull/627)） ほか |
| 2026-11-22 | `v4.7.0`（v4.6.1 以降の 21 PR）。合言葉の設定を timer から玄関へ移してルーム全体で使えるようにし、お題に型（TDD・リファクタリング・設計・デバッグ）と選んだ言語の定型を足した。ルーレットの変わった動き・poker の開票の演出と見積もりの記録の通し番号・Check-in Cards のやり方の追加・timer のまとめの Markdown コピーなど、7 つの道具に機能を足した。AI お題生成の認証を Console の API キーへ切り替え、Node を 26 系の LTS へ移したのもこの回 | [#638](https://github.com/tomohiroJin/tasuki-tools/issues/638)・[#634](https://github.com/tomohiroJin/tasuki-tools/issues/634)・[#640](https://github.com/tomohiroJin/tasuki-tools/issues/640)・[#639](https://github.com/tomohiroJin/tasuki-tools/issues/639)・[#635](https://github.com/tomohiroJin/tasuki-tools/issues/635)・[#459](https://github.com/tomohiroJin/tasuki-tools/issues/459) ほか |
| 2026-11-22 | `v4.7.1`（v4.7.0 以降の 2 PR）。機能の追加は無く、本番の Caddy を 2.11.9・同期サーバーの Bun を 1.4.4 へ上げた（2.11.7 のビルドに使われた Go・`golang.org/x/net` に HTTP/2 サーバーの脆弱性が残っていたため。Bun は 1.4.4 の HTTP/1.1・WebSocket・`Bun.serve` のセキュリティ修正のため）。画面とメッセージの形は変わらない。上限を超えたフレームの close のコードだけが 1006 から 1009 になった（Bun の変更。画面は close のコードを見ない） | [#668](https://github.com/tomohiroJin/tasuki-tools/issues/668) |
| 2026-12-01 | `v4.8.0`（v4.7.1 以降の 36 PR）。作業の内訳をルームで記録する道具「うちわけ」を初回公開し、玄関に 7 枚目の札を出した。玄関から全員を同じ道具へ呼べるようにし、timer のランダム交代・poker と Check-in Cards の開票のカットイン・agenda の時間切れの音・agenda・roulette・checkin の結果の Markdown コピーと端末に残す記録などを足した。同期サーバーの Bun を 1.4.5 へ上げた（llhttp・BoringSSL ほかのセキュリティ修正） | [#476](https://github.com/tomohiroJin/tasuki-tools/issues/476)・[#677](https://github.com/tomohiroJin/tasuki-tools/issues/677)・[#660](https://github.com/tomohiroJin/tasuki-tools/issues/660)・[#670](https://github.com/tomohiroJin/tasuki-tools/issues/670)・[#671](https://github.com/tomohiroJin/tasuki-tools/issues/671)・[#679](https://github.com/tomohiroJin/tasuki-tools/issues/679) ほか |
| 2026-12-17 | `v4.9.0`（v4.8.0 以降の 48 PR）。ダイス・投票（Quick Vote）・あみだくじを初回公開し、玄関を区画に分けた卓へ並べ直した。各道具の結果を玄関で 1 本にまとめて持ち帰る箱・サイトのフッターと説明の 4 ページ・timer の時間切れの延長のルールとミニ表示・映す画面・poker のキーボード操作などを足した | [#725](https://github.com/tomohiroJin/tasuki-tools/issues/725)・[#573](https://github.com/tomohiroJin/tasuki-tools/issues/573)・[#735](https://github.com/tomohiroJin/tasuki-tools/issues/735)・[#741](https://github.com/tomohiroJin/tasuki-tools/issues/741)・[#738](https://github.com/tomohiroJin/tasuki-tools/issues/738)・[#742](https://github.com/tomohiroJin/tasuki-tools/issues/742) ほか |

単一 monorepo への統合（[epic #15](https://github.com/tomohiroJin/tasuki-tools/issues/15)・
設計: [`docs/superpowers/specs/2026-08-04-monorepo-unification-design.md`](docs/superpowers/specs/2026-08-04-monorepo-unification-design.md)）、
基盤整備（[epic #67](https://github.com/tomohiroJin/tasuki-tools/issues/67)）、
E2E テストの新設（[#73](https://github.com/tomohiroJin/tasuki-tools/issues/73)）はいずれも完了しています。
