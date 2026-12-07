# 参加者とルームを Tasuki 全体で共通化する（#95）— 設計正本

- **Issue**: [#95](https://github.com/tomohiroJin/tasuki-tools/issues/95)（epic / proposal）
- **日付**: 2026-09-06
- **実測時点**: main `caeb289`
- **前提となる規範**: [`docs/constitution.md`](../../constitution.md) 原則 III（揮発インメモリ）/
  IV（境界の型安全）/ VI（依存は内向き）/ VII（検査は壊して確かめる）/ VIII（記録が正本）/
  IX（小さく回す）/ X（抽象は実需で）
- **前提となる ADR**: [`docs/adr/0007`](../../adr/0007-abstraction-criteria.md)（抽象の導入基準）/
  [`docs/adr/0015`](../../adr/0015-web-layer-structure.md)（web 層の 3 責務）/
  [`docs/adr/0016`](../../adr/0016-core-domain-representation.md)（ドメインの表現は選択制）/
  [`docs/timer/adr/0007`](../../timer/adr/0007-volatile-in-memory-state.md)（揮発インメモリ状態）
- **番号の注意**: **`docs/adr/0007`（抽象の導入基準）と `docs/timer/adr/0007`（揮発インメモリ状態）は
  別の文書である。** 本文書では番号だけで指さず、必ずパスで書く
- **この文書の位置づけ**: **実測値と設計の正本はこの文書**。Issue 本文・PR・子 Issue へ
  表を転記せず、ここを参照する。
  **決定そのものの正本は ADR である**（憲法 原則 VIII が MUST とする）。§4 の決定のうち
  ADR を持つもの（D1・D2・D3・D5・D7・D10・D11・D12・D17・D19・D20）は S0 で
  `docs/adr/0017`〜`0019` および既存 ADR の改定へ移設済みであり、各節の冒頭が指す ADR が
  決定の正本である（**D5 のみ、廃止の決定は ADR が持ち、廃止対象の一覧は本文書が正本である**）。
  残りの決定（D4・D6・D8・D9・D13〜D16・D18・D21・D22）は ADR を持たず、
  本文書が引き続き正本である。

## 1. 範囲

#95 が掲げる「一度名乗れば持ち歩ける」を、**利用者の経路として成立させるところまで**扱う。

利用者から見た完成形は次の 4 つである。

1. 主催者は LP でルーム名と自分の名前を入れて新しいルームを作る
2. ルームができると**選択画面**が出る。そこにはツールの札・ルーム名・参加者一覧・参加用 URL が並ぶ
3. 参加者は参加用 URL から入り、名乗ると同じ選択画面に着く。**主催者と参加者に差は無い**
4. ツールを選ぶと今まで通り使える。**選択画面へ戻って別のツールへ移れる**

### 本 Issue で扱わないもの

- 通知・音・見た目の設定の共通化（決定 D13）
- ルームの永続化。揮発インメモリ（原則 III・`docs/timer/adr/0007`）は維持する
- 単一 SPA シェルへの統合。3 アプリのまま全ページ遷移で繋ぐ
- アプリケーション層のパッケージ化（`packages/*-app`）。実需が出るまで行わない

## 2. Issue #95 本文との差異

本文の実測時点は 2026-08-09 / main `ecd1652` で、1 か月古い。

**骨格の主張 6 点は 2026-09-06 時点でも成立していた。**
`packages/protocol/src/` が 2 ファイルであること、`index.ts` の再輸出が 3 記号であること、
`Participant` が `timer-core/src/aggregate.ts` と `poker-core/src/room.ts` に二重定義
されていること、`NAME_MAX_LENGTH = 24`、`display-name.ts` の存在、救済断片
`deploy/timer/caddy/40-timer-legacy-room.conf` の存在。いずれも実在した。

一方、**本文が列挙する「実装時に決めること」8 件のうち 6 件は、本文が想定していない
形で決着した**。詳細は §4 の決定表を参照。

本文に無く、着手時に見つかった事実が 3 つある（§3.4 / §3.5 / §3.6）。

## 3. 実測した事実（2026-09-06・main `caeb289`）

### 3.1 配信の構成

3 アプリは**同一オリジンの別パス**で配信されている（`/` = landing、`/timer/`、`/poker/`）。
`localStorage` は既に 3 アプリで共有されている。同一性を端末に持ち回ることは、
新しい機構を要しない。

同期サーバーは 2 本（timer `:8787` = `/timer/ws`、poker `:3311` = `/poker/ws`）。

### 3.2 timer-core では集約の分離が半分できている

`Aggregate = { session, clock }` は**セッションの集約**であり、参加者を持たない。
参加者を抱えているのは `Room` の方である。つまり timer-core の内部には既に
「セッション」と「メンバーシップ」の境界線が引かれている。

`decide` → `DomainEvent[]` → `evolve` の Decider パターンで実装されている。

### 3.3 poker-core は名簿と密結合している

`round.ts` の `castVote` / `shouldAutoReveal` / `requireHost` は、いずれも `Room` 全体
（参加者名簿込み）を引数に取る。投票ラウンドという概念が名簿から独立していない。

### 3.4 systemd ユニットは既に汎用名である

`deploy/timer/app.env` の `SERVICE=tasuki-sync`。ポート 8787、`APP_DIR=/opt/tasuki`、
`ENV_FILE=tasuki-sync.env`。**統合しても稼働ユニットの改名は発生しない。**
同ファイルには「稼働ユニットの改名は行わない」という決定が記録されている。

### 3.5 旧救済断片が新しい参加用 URL と衝突する

`deploy/timer/caddy/40-timer-legacy-room.conf` は「`/` かつ `?room=` が付いていたら
`/timer/` へ 301」する。これは本設計の参加用 URL `/?room=CODE` と**完全に同じ形**である。
放置すると新しい招待リンクが全部タイマーへ飛ばされ、選択画面に到達できない。

### 3.6 依存の向きを見る検査が無い

`scripts/*.mjs` の非テスト 14 本すべてを調べた結果、**パッケージ間の依存方向を見る検査は 1 つも無い**。
原則 VI「依存は内向き」は MUST でありながら、機械的な守りを持っていない。

紛らわしい隣接物が 2 つあるので区別しておく。

- `audit-web-sync-boundary.mjs` は **1 つの web アプリ内のファイル単位の import 許可リスト**
  （同期クライアントを import してよいファイルはどれか）であり、パッケージ間の方向は見ない
- `audit-assembly-wiring.mjs` は**組み立ての集約**（エントリが `create-sync-server` を
  経由すること）を見るもので、これも方向の検査ではない

### 3.7 影響範囲の実測

| 対象 | 件数 |
|---|---|
| 全テストファイル | 267 |
| 役割・ホストに触れるテストファイル | 96 |
| ── `apps/timer-web` | 45 |
| ── `apps/timer-sync` | 34 |
| ── `packages/timer-core` | 7 |
| ── `packages/poker-core` / `apps/poker-sync` / `apps/poker-web` | 各 3 |
| ── `e2e` | 1 |
| `Participant` に触れる非テストファイル | 44 |

判定に用いた正規表現は `\brole\b|isHost|hostParticipantId|"host"|hostToken|host\.transfer|role\.set`。
`location.host` を巻き込む素朴な `host` 検索では 143 本になり、**約 1.5 倍に膨らむ**。

### 3.8 両同期サーバーは Bun で揃っている

`apps/timer-sync` は `bun test`、`apps/poker-sync` も `bun test --timeout 15000`。
どちらも `bun run src/server.ts` で起動する。**ランナーの差は統合の障害にならない。**

### 3.9 `docs/timer/adr/0007` は自動委譲を明記している

同 ADR 本文（21〜22 行目）に「参加者は安定 ID（participantId）と接続 ID（connId）を分離し、
復帰トークンで再接続後も同一参加者・同一役割として扱う（FR-019）。**主催者が猶予 30 秒を
超えて不在なら最古のオンライン編集者へ自動委譲**（FR-018）」とある。

Issue 本文の記述はここについて正確だった。D5 はこの記述の改定を伴う。

### 3.10 `audit-web-sync-boundary.mjs` は `apps/landing` を見ていない

同スクリプトは走査対象を **`apps/*-web/package.json` から導出**している。
`apps/landing` はこの形に一致しないため、**LP が同期クライアントになっても検査の対象外の
まま**になる。スクリプト自身のコメントは「新設した web アプリ（例: `apps/admin-web`）が
宣言に載らないまま」という失敗を想定しているが、想定しているのは `-web` で終わる名前だけである。

同じ理由で `docs/adr/0015`（web 層の 3 責務）の適用範囲も **`apps/*-web`** と書かれており、
`apps/landing` を含まない。**規範の対象外で同期フックを持つアプリが 1 つできる。**

これは #135 が扱った「走査対象の健全性」（`docs/adr/0014`）と同じ機序である。

### 3.11 `audit-log-hygiene.mjs` は workspace の実体と全単射で照合する

`SCANNED_PACKAGES` は `apps/landing` を**既に含んでいる**。ハードコード配列をやめて
workspace の実体と突き合わせる形（#135 経路⑪）になっているため、**パッケージを足すか
名前を変えると、対象表を更新するまで検査が落ちる**。これは望ましい挙動であり、
本作業では S1・S2・S5a で必ず踏む。

### 3.12 上限とレート制限は 2 プロセスに分かれて効いている

`apps/timer-sync/src/config.ts` と `apps/poker-sync/src/config.ts` は、**どちらも独立に**
`MAX_CONNECTIONS`（既定 200）と `MAX_ROOMS`（既定 50）を持つ。現在の本番は 2 プロセスなので、
実効枠は合計 400 接続 / 100 ルームである。

`deploy/timer/env.example` は両方を有効な値として持ち、`deploy/poker/env.example` は
両方をコメントアウトしている（poker は `config.ts` の既定値 200 / 50 で動く）。

`@tasuki/rate-limit` も両サーバーがそれぞれのインスタンスを持つ。同一 IP の攻撃者は
現在 2 つのバケツを別々に消費できる。

**統合するとどちらも 1 つになる**（D9 の帰結）。値を据え置くと実効枠が半減し、
poker の接続が timer の枠を食う。レート制限は逆に厳しくなる（サービス全体で 1 IP 1 バケツ）。
#103 が値を決めた前提が変わるため、S2（サーバー統合）と同じ PR で見直す（D22）。

> **【S2（#243）実施時の訂正・2026-09-08】上の「どちらも 1 つになる」は 3 つのうち
> 1 つにしか当てはまらなかった。** 統合は「1 プロセスにする」ことであって、
> 資源の勘定を 1 つに束ねることではない。実装で確かめた結果は次のとおり。
>
> | 設定 | 実際にどうなったか | なぜ |
> |---|---|---|
> | `MAX_CONNECTIONS` | **1 つになる** | 接続レジストリは `Bun.serve` 1 つに対して 1 つしか持てない。実効枠を保つため 200 → 400 へ決め直した |
> | `MAX_ROOMS` | **文脈ごとのまま**（実効枠は変わらない） | timer と poker のルーム保管は別のままで、上限判定も各ストアの件数を見る。1 本に束ねるには保管を跨ぐ計数が要り、それは名簿を統合する **S4a** の仕事 |
> | レート制限のバケツ | **文脈ごとのまま**（1 IP が文脈ごとに 1 つ持つ。実効枠は変わらない） | 限定器は timer が `makeHandlers` の内側、poker が組み立て時に、それぞれ生成する。timer 側は「`room.join` と `ai.unlock` が同一インスタンスを共有する」ことを構造で保証しており、外から注入する形へ変えるとその保証が崩れる。S2 の「振る舞いを変えない」と衝突するため据え置いた |
>
> **したがって「レート制限はすでに 1 本に束ねられている」「`MAX_ROOMS` は半減済み」を
> 前提に S4a 以降を計画してはならない。** 束ねるのは join の経路が 1 つになってからである。
> 決定として記録した先は [`docs/adr/0004`](../../adr/0004-sync-server-ports-and-adapters.md) の追記。

> **【S4a（#245）実施時の訂正・2026-09-10】上表の `MAX_ROOMS` 行とレート制限行は S4a で解消する。**
> 名簿の保管を 1 つにするため、`MAX_ROOMS` はプロセス全体で 1 本になる。実効枠（50 × 2 = 100）を
> 保つ値へ決め直す。レート制限のバケツも 1 本にする（`create-sync-server` で 1 インスタンスを作り
> 両ハンドラへ注入する）。**S2 が据え置いた理由「timer 側は `room.join` と `ai.unlock` が同一
> インスタンスを共有することを構造で保証している」は、保証をテストへ移し替えることで対価を払う。**
>
> **あわせて §7 の S4a 行「変化なし」を訂正する。** 保管を 1 つにすると次の 2 つが利用者から見える。
>
> 1. **poker のルームの寿命が変わる。** 最後の接続が切れた瞬間の破棄をやめ、`room-reclaimer` の
>    TTL 回収に一本化する（R10・D8 の形）。全員が閉じても TTL の間はルームが残り、票も残る
> 2. **入口ごとに門を置く。** そのツールの状態があるルームにだけ入れる。門が無いと、パスフレーズ
>    保護された timer のルームへ poker の入口から入れてしまう（poker 側に合言葉の概念が無いため）。
>    この門は S5 で D8 の遅延生成に置き換わる

> **【S5b（#248）実施時の訂正・2026-09-13】上の 2（入口ごとの門）は廃止した。**
> D8 のツール状態の遅延生成を入れた結果、「そのツールの状態があるか」は参加の可否を
> 意味しなくなったためである。**越境の遮断は合言葉の関門
> （`apps/tasuki-sync/src/application/room-entry.ts`）が引き継いだ** ——
> timer・ハブ・poker の 3 つが同じ判定を通り、有効な復帰の組を持つ人だけが免除される。
>
> **poker の wire には合言葉の項目が無い。** したがって保護ルームへの poker からの新規参加は
> 成立せず、存在しないルームと同一の応答で拒む。選択画面で合言葉を通ってからツールを
> 選ぶのが正規の経路で、旧入口は S5c で消える。決定の記録は `docs/adr/0011` 決定 2 の追記。

### 3.12b `display-name` には timer-core の外にも利用者が居る

移設（S1）の可否に効くので、利用者を数えた。

- `packages/timer-core/src/schemas.ts` が `normalizeDisplayName` を import している
  （表示名を正規化してから長さを課す）
- `packages/timer-core/src/index.ts` が `nameSkeleton` / `conflictsWithExisting` を再輸出している
- **`apps/timer-web/src/ui/participant-label.ts` が `@tasuki/timer-core` から `nameSkeleton` を
  import している**（同名の参加者に識別子を添える判定）
- **`apps/timer-sync/src/application/handlers.ts` が `@tasuki/timer-core` から
  `conflictsWithExisting` を import している**（`participant.addProxy` と
  `participant.rename` のハンドラで 1 回ずつ呼ぶ）。**行番号は書かない** ——
  この節を書いた PR 自身が同じファイルにコメントを 2 行足したため、記入した時点で
  すでに 2 行ずれていた。数えるなら `grep -n conflictsWithExisting` を実行する

> **【S1（#242）実施時の訂正・2026-09-07】** 上の 4 つめは当初の数え上げが落としていた。
> 本節はもともと利用者を 3 つと数えており、S0・S1 の実装計画はそれを引き継いで
> 「`conflictsWithExisting` に製品コードの呼び出し元は無い」と書いていた。どちらも誤りである。
> **S4b で timer-core から表示名の扱いを外すときは、`apps/timer-sync` を数え直すこと**
> （当初は S4a と書いていた。S4a では取り込んだままなので S4b へ送り直した —— 上の依存表と
> [`docs/adr/0017`](../../adr/0017-bounded-contexts-and-packages.md) の改定節）。

**つまり `display-name` を `room-core` へ移すと、timer-core・timer-web・timer-sync の
3 つが `room-core` を要る。** D17 の依存表は web アプリに `room-core` を許しておらず、
D2（ツールのコアは room-core に依存しない）と正面から衝突する。対処は D17 と S1 の注記で行う。
アプリ層（`timer-web` / `timer-sync`）が `room-core` に依存するのは
[`docs/adr/0017`](../../adr/0017-bounded-contexts-and-packages.md) 決定 2 の対象外であり、
D17 の目標表（`tasuki-sync → room-core`）とも一致する。

### 3.13 参加者は明示的な退出でしか名簿から消えない

切断しても参加者は `presence: "offline"` のまま名簿に残り続ける。名簿から消える経路は
`participant.remove`（明示的な退出）だけである。`room-reclaimer` は**ルーム単位**で、
「全参加者が offline のまま TTL を超えた」ときにルームごと削除する。

猶予 30 秒（`presence.ts` の `HOST_ABSENCE_GRACE_MS` / `DRIVER_ABSENCE_GRACE_MS`）は
**ホスト委譲とドライバー繰り上げのためのもの**であり、名簿からの除去ではない。

**この事実が D12 の判断を変える。** タブを閉じたり別タブで開いたりするたびに新しい参加者が
増え、古い参加者は残り続ける。**幽霊が選択画面の参加者一覧に溜まる。**

### 3.13b 配備とテストの資材が `poker-sync` / `3311` を名指ししている

S2（サーバー統合）と同じ PR で直さないと、E2E も dev も落ちる。

| 箇所 | 内容 |
|---|---|
| `e2e/harness/sync.ts` | `{ name: 'poker-sync', entry: 'apps/poker-sync/src/server.ts', port: PORTS.pokerSync }` を起動する |
| `e2e/harness/paths.ts` | `PORTS = { caddy: 18080, timerSync: 8787, pokerSync: 3311 }` |
| `apps/poker-web/vite.config.ts` | dev の WS プロキシが `ws://localhost:3311` を指す |
| `deploy/timer/app.env` | `SYNC_ENTRY=apps/timer-sync/src/server.ts`（改名で宛先を失う） |

また `apps/landing/vite.config.ts` は `/timer` → 5173、`/poker` → 5174 を `ws: true` で
中継しているが、**`/ws` の中継を持たない**。S5a で LP が同期クライアントになるとき、
ここに `/ws` → 8787 の中継を足さないと dev で繋がらない。

### 3.13c `STATIC_ONLY` は他のキーとの併存を拒否する

`deploy/landing/app.env` が `STATIC_ONLY=1` の実例で、`deploy/lib/common.sh:80` は
**`STATIC_ONLY` なのに `SERVICE` 等を持っていたら die する**。したがって
`deploy/poker/app.env` を web 専用へ変えるときは、`SERVICE` / `PORT` / `ENV_FILE` /
`APP_DIR` / `SYNC_ENTRY` を**消す**必要がある。残すと deploy が失敗する（fail-closed で正しい挙動）。

### 3.14 ストレージの規範は `localStorage` と `sessionStorage` を区別しない

`docs/plans/resume-token-wiring/spec.md` の **FR-006** は「`resumeToken` は `sessionStorage`
に保持しなければならない（`localStorage` は用いない）」という MUST であり、その非機能要件は
根拠として `.claude/rules/security.md` を挙げている。

実測すると、

- **このリポジトリに `.claude/` の追跡ファイルは 0 件**で、`.claude/rules/` は存在しない。
  当該ルールは作業環境（claym ワークスペース）側のものである
- そのルールは **「localStorage / sessionStorage」を 1 つの節で扱い、「機密情報（トークン・
  パスワード等）の保存禁止」と両者を同列に禁じている**
- リポジトリ側の規範（`docs/guides/security.md`・17KB）には **`localStorage` /
  `sessionStorage` / ストレージ の語が 1 件も無い**

つまり**このルールは 2 つのストレージを区別する根拠にならない**。区別の根拠は FR-006 の
非機能要件が挙げるもう一方の理由 —— 「別タブで開いた同名参加者が誤って乗っ取る」 —— だけである。
なお `apps/poker-web/src/storage.ts` は participant token を `localStorage` に保存しており、
同じルールの下で既に別の判断が動いている。

## 4. 決定

### D1: 文脈を 3 つに割る。共有カーネルを作らない

> **決定の正本は [`docs/adr/0017`](../../adr/0017-bounded-contexts-and-packages.md) 決定 1 である。**
> 以下はその決定に至った論拠であり、規範としての効力は ADR が持つ。

「`Participant` が 2 箇所で定義されている」は症状であり、原因は**境界づけられた文脈が
切られていない**ことである。timer と poker はそれぞれ独立した文脈でありながら、
どちらも「メンバーシップ」という第三の文脈を各自で抱え込んでいる。

型を 1 つにまとめる共有カーネルを作ると、早晩「両方のツールが必要とするもの置き場」に
腐る。共通化するのは型ではなく、**文脈そのものを 1 つ立てて上流に置くこと**である。

```
        packages/room-core          メンバーシップ文脈（上流・純粋）
        ┌─────────┴─────────┐
  packages/timer-core   packages/poker-core   ツール文脈（下流・純粋）
        └─────────┬─────────┘
            apps/tasuki-sync        合成ルート
```

### D2: ツールのコアは room-core に依存しない

> **決定の正本は [`docs/adr/0017`](../../adr/0017-bounded-contexts-and-packages.md) 決定 2 である。**
> 以下はその決定に至った論拠であり、規範としての効力は ADR が持つ。

`ParticipantId` は不透明な文字列として受け取る。依存させれば型安全は上がるが、
下流が上流に縛られ、ツール単体で完結する性質を失う。つなぐのはアプリケーション層の責務。

### D3: 文脈間の整合は明示的なユースケースで合成する

> **決定の正本は [`docs/adr/0017`](../../adr/0017-bounded-contexts-and-packages.md) 決定 3 である。**
> 以下はその決定に至った論拠であり、規範としての効力は ADR が持つ。

イベントバスを入れない。購読者 2 つで導入するのは原則 X に反する。
合成が 1 関数に集まっていれば「ツールを足すときに触る場所は 1 箇所」という目的は
同じだけ果たせる。

### D4: 名簿は 1 つ。表示はツール別

ルームの名簿が唯一の正本（同じ人・同じ名前・同じ ID）。ただし各ツールの画面には
**そのツールを開いている人だけ**を出す。poker で未投票が永遠に埋まらない、timer の
ローテーションに不在者が並ぶ、といった破綻を避ける。

### D5: 役割とホストを廃止する

> **廃止の決定そのものの記録は [`docs/timer/adr/0007`](../../timer/adr/0007-volatile-in-memory-state.md) の「改定（2026-09-06・#95）」と [`docs/adr/0011`](../../adr/0011-threat-model-and-data-classification.md) 決定2 の脅威表 S1・S9 にある。ただし廃止対象の一覧（とくに poker の `isHost`）はどちらの ADR も持たないため、本節が引き続き正本である。**

ルームに居る全員が完全に同格になる。廃止対象は `Role` 型・`permissions.ts`・
`participants.ts`（「編集者以上が 1 名以上残る」不変条件）・`role.set`・`host.transfer`・
poker の `isHost`・`docs/timer/adr/0007` のホスト自動委譲。

timer で主催者が効いていたのは**開始前だけ**（`HOST_ONLY_BEFORE_START` の 13 コマンド）で、
開始後は既に全員同格である（FR-063）。したがって廃止は FR-066（開始前の主催者主導）の
撤廃を意味する。合言葉の設定（`room.passphrase.set`）も全員が行えるようになる。

**この決定は既存の振る舞いを変える。** `docs/timer/adr/0007` の改定と、timer の要求（FR-063〜073 系）の
改定を伴う。

### D6: 代理参加者はローテーション上のエントリにする

ブラウザを持たない代理参加者は D4 と衝突する（「そのツールを開いている人」に永遠に
該当しない）。代理は同一性も接続も持たずルームに名乗り出られないので、**メンバーシップ
文脈の住人ではない**。timer 文脈の中だけの概念にする。

```ts
type RotationEntry =
  | { kind: "member"; participantId: ParticipantId; eligible: boolean }
  | { kind: "proxy"; label: string; eligible: boolean };
```

代理に対する操作（追加・見送り・復帰・並べ替え・削除・ドライバーとして回る）は
**すべてローテーション操作なので残る**。`driverEligible` は今も参加者の属性というより
ローテーションの属性であり（`decide` は参加者ではなく `ineligible: ReadonlySet<number>` を
受け取る）、型の上で正直にするだけである。

副次的に `handlers.ts:893` の例外 —— 「オフラインの人は自動で見送る。ただし代理は常に
オフラインなので除外する」（`p.isPlaceholder !== true`）—— が**不要になる**。
オフライン自動見送りは `kind: "member"` のエントリにしか適用しようがないため。

**代理はハブの参加者一覧にも、timer の参加者一覧にも出ない。出るのはローテーションだけである。**
timer の画面には「そのツールに在席している参加者の一覧」（D4）と「ドライバーのローテーション」の
2 つが並ぶ。代理は後者にのみ現れる。この 2 つを 1 つの一覧として実装してはならない
（実装すると D4 と D6 のどちらかが必ず壊れる）。

### D7: 入口を LP に一本化する

> **決定の正本は [`docs/adr/0018`](../../adr/0018-single-entry-and-url-scheme.md) 決定 1 である。**
> 以下はその決定に至った論拠であり、規範としての効力は ADR が持つ。

ルーム作成と名乗りの場所を 1 つにする。`apps/timer-web` の `Setup.tsx` / `Join.tsx` と
`apps/poker-web` の `TopPage.tsx` / `NameForm.tsx` は廃止する。ルームコード無しで
`/timer/` や `/poker/` を開いた場合は `/` へ送る。

### D8: ツール状態はルームに属し、離脱で消えない

全員が選択画面に戻ってもタイマーは走り続け、戻れば続きから。poker の投票も保たれる。
「戻る」が安全な操作になる。ルーム自体の寿命は `docs/timer/adr/0007` のまま（全員切断から一定時間で消滅）。

ツール状態は `enterTool` の初回で遅延生成する。ルーム作成時には作らない。

### D9: 合成ルートは `apps/tasuki-sync`。`apps/poker-sync` を退役させる

`apps/timer-sync` をリポジトリ内で改名して合成ルートにする。逆向き（poker-sync を土台に
する）を採らないのは、timer-sync 側にレート制限ゲート・ルーム数上限・room-reclaimer・
ログ衛生・合言葉・resume トークン・admin が既にあり、統合サーバーにそのまま要るためである。

§3.4 のとおり本番の systemd ユニット名・ポート・`APP_DIR` は変わらない。

### D10: WebSocket の入口を `/ws` に一本化する

> **決定の正本は [`docs/adr/0018`](../../adr/0018-single-entry-and-url-scheme.md) 決定 3 である。**
> 以下はその決定に至った論拠であり、規範としての効力は ADR が持つ。

3 アプリすべてが同じ入口に繋ぐ。`sync-url.ts` にある「ルート直下の `/ws` に繋いでは
いけない」というコメントは、**その断片が存在しないから**であった。Caddy はマッチャの
具体性で並べるため、`handle /ws` を置けば包括フォールバックより先に評価される。
包括フォールバックは 1 本のままなので `apps/landing/tests/caddy-fragment-order.test.ts` の
不変条件は壊れない。

移行中（S2〜S5b）は `/ws`・`/timer/ws`・`/poker/ws` の 3 つを受け、S5c で `/ws` だけにする。

### D11: 参加用 URL は `/?room=CODE`。旧救済断片を撤去する

> **決定の正本は [`docs/adr/0018`](../../adr/0018-single-entry-and-url-scheme.md) 決定 2・決定 4 である。**
> 以下はその決定に至った論拠であり、規範としての効力は ADR が持つ。

§3.5 の衝突を解く。旧救済断片が救うのは 2026-08-05 以前に配られた `/?room=CODE` 形式の
リンクだが、**ルームは揮発インメモリでその頃のルームはとうに存在しない**。開いても
「ルームが見つからない」に着地する。実質的な価値はほぼ残っていない一方、放置すると
新しい招待リンクが機能しない。

poker の `/poker/room/<id>` というパス方式も `?room=` に揃える。ルームコードには日本語が
入りうる（`朝会モブ-a1b2`）ため、クエリの方が符号化を既存の `buildRoomUrl` に任せられる。

### D12: 同一性は 2 つに分ける

> **決定の正本は
> [`docs/plans/resume-token-wiring/spec.md`](../../plans/resume-token-wiring/spec.md) の
> FR-006 撤廃、および [`docs/adr/0011`](../../adr/0011-threat-model-and-data-classification.md)
> 決定1 の注記である。** 以下はその決定に至った論拠であり、規範としての効力はそちらが持つ。

- **復帰の組（`participantId` / `resumeToken` / 表示名）はサーバー発行・`localStorage` に
  ルームコード別で保存する。** poker が現在採っている形（`apps/poker-web/src/storage.ts`）に揃える
- **表示名は加えてルーム非依存の既定値としても `localStorage` に置く。** 次に別のルームへ
  入るときの初期値に使う

**`sessionStorage` を採らない。FR-006 を撤廃する。** これは §3.13 の実測から導かれた変更で、
当初は FR-006 のまま（`sessionStorage`）で設計していた。

理由は 3 つある。

1. **幽霊が溜まる。** §3.13 のとおり、切断した参加者は名簿に残り続ける。`sessionStorage` だと
   タブを閉じて参加用 URL を開き直すたびに**別人として join し、前の自分が残る**。
   選択画面の参加者一覧は #95 の中心的な成果物であり、そこが幽霊で埋まるのは受け入れられない
2. **FR-006 の根拠のうち規範側は成立しない。** §3.14 のとおり、引かれているルールは 2 つの
   ストレージを同列に禁じており、区別の根拠にならない。残る根拠は「別タブの同名参加者に
   よる誤った乗っ取り」だが、**ルームコード別に鍵を分けたサーバー発行トークン**では、
   復帰できるのは同じブラウザプロファイルの同じルームだけであり、それは同一人物である
3. **poker の既存挙動が実地の証拠になる。** poker は公開以来この形で動いており、
   本設計で `sessionStorage` を選ぶと poker 利用者にとっては後退になる

**同一人物の判定はサーバー発行のトークンで行う。表示名では照合しない。**
表示名で照合すると、他人が同じ名前を名乗るだけで成り済ませる。`localStorage` の鍵を
ルームコード別に分けているため、復帰できるのは同じブラウザプロファイルの同じルームに限られる。

**残る幽霊の経路**: 別のブラウザ・別プロファイル・ストレージを消した場合は復帰できず、
新しい参加者になる。この場合は前の自分が名簿に残る。**役割を廃止した（D5）ため
`participant.remove` は全員が実行でき**、選択画面から手で片付けられる。
自動退去（無接続が一定時間続いたら名簿から外す）は**入れない** —— ローテーションの
持ち順を失わせるうえ、この経路の頻度に見合わない。

**データ分類（原則 XI が MUST とする判断）。** `docs/adr/0011` 決定 1 の表で、表示名は
分類**「個人に紐づく」**（扱い: 揮発のみ・ログへ出さない）に当たる。

- **表示名の `localStorage` 保存は、この「揮発のみ」に抵触しない。** 同表の扱いは
  **サーバーが保持する共有状態**についての規範であり（原則 III が「クライアント側の
  ローカル保存はこの限りではない」と明示している）、端末内に留まり他者へ配信されない。
  **`apps/poker-web/src/storage.ts` が既に表示名を `localStorage` に保存している**という
  前例もある。ただし本 ADR の表がこの区別を明示していないため、**ADR-0011 に「分類は
  サーバー保持を対象とする」旨の明確化を加える**（§9）
- **在席（誰がいまどのツールを見ているか）の全員配信は新しい出力**である。
  分類は**「個人に紐づく」**とする。扱いは表示名と同じく
  「揮発のみ・ログへ出さない・ルーム内へは配信する」（`docs/adr/0011` 決定 3 と同じ形）
- `resumeToken` は分類**「資格情報」**。既存の扱い（ログへ出さない・自分の分だけ返す・
  定数時間比較）を変えない

> **【S4b 実施時の追記・2026-09-11】本節の後半（ルーム非依存の既定表示名）は S5a（#247）で行う。**
> 「表示名は加えてルーム非依存の既定値としても `localStorage` に置く」は、次に別のルームへ
> 入るときの**初期値**の話である。その初期値を使う画面（名乗るフォーム）がハブへ移るのは
> S5a なので、初期値を読む画面と書く場所を同じ段に置くことにした（2026-09-11・利用者承認）。
> **S4b（#246）で実装するのは復帰の組（`participantId` / `resumeToken` / 表示名）を
> ルームコード別に保存する部分だけである。** 宛先は #247 の完了条件に書いた。

### D13: 設定（通知・音）の共通化は見送る

poker には通知も音も無く、共通化すべき実体がまだ 1 つしかない（原則 X）。
2 つ目のツールが設定を持った時点（#91 / #94 が候補）で切り出す。

### D14: 在席は接続に紐づける。参加者は接続を複数持てる

画面遷移は全ページ読み込みで WS が張り直しになるため、**接続時にどのツールに居るかを
宣言する**（`room.join { code, resumeToken?, tool }`）。追加の退出コマンドなしに D4 の
表示規則が成立する。

**遷移中に部屋から落ちることはない。** §3.13 のとおり、切断は在室そのものを終わらせない
（名簿から消えるのは明示的な退出だけ）。当初ここに「30 秒の猶予が守る」と書いていたが、
あの猶予はホスト委譲とドライバー繰り上げのためのもので、在室の保護ではない。

**在席は参加者ではなく接続に属するので、参加者は接続を複数持てる。**
D12 で復帰の組を `localStorage` に置いた結果、**選択画面とツールを別々のタブで開いた同一人物**が
現実的な経路になった（従来は別人として 2 人並んでいた）。参加者が接続を 1 本しか持てない
模型のままだと、後から繋いだタブが前のタブの接続を奪い、前のタブは更新を受け取らなくなる。

```ts
export interface Participant {
  id: ParticipantId;
  displayName: string;
  /** 接続 ID → その接続が宣言しているツール（ハブなら null） */
  connections: ReadonlyMap<ConnId, ToolId | null>;
  joinedAt: number;
}
```

- **在席**（ツール T に居る）= `connections` の値に T があること
- **presence** = `connections` が空でなければ `online`、空なら `offline`
- 接続が 1 本閉じても、他が残っていれば `online` のまま

> **【S4b 実施時の追記・2026-09-11】ツールの宣言は wire へ足さない。入口が宣言である。**
> 本節は宣言の形を `room.join { code, resumeToken?, tool }` と書いているが、S4b では
> **`tool` を wire に足さなかった**（2026-09-11・利用者承認）。理由は 2 つある。
>
> 1. **接続の属するツールは既に経路で決まっている。** `adapters/ws-adapter.ts` は
>    `/poker/ws` に来た接続を poker、それ以外を timer として扱う（`ws.data.protocol`）。
>    timer の `room.join` に届いた接続は定義上 timer の接続であり、`tool` を受け取っても
>    「入口が知っていることをクライアントに言い直させる」だけになる。そのうえ
>    **クライアントが入口と矛盾する値を送れる**ようになるので、境界で突き合わせる検査が
>    新たに要る（poker の入口から `tool: "timer"` を宣言されたら在席が嘘になる）
> 2. **`tool: null`（ハブ）が要るのは S5a である。** ハブは `/ws` へ繋ぐが、
>    現在の `/ws` は timer 側として upgrade される（同ファイルの注記）。ハブを足す段で
>    「経路で分ける」か「wire で宣言させる」かを決めるほうが、実物を見て選べる。
>
> したがって S4b の実装は、timer の入口が定数 `"timer"`、poker の入口が定数 `"poker"` を
> `attachConnection` へ渡す形である。**`tool: null` を作る経路はまだ無い**（在席判定の
> テストだけが作る）。**この判断は S5a（#247）で見直す。** 宛先は #247 の完了条件に書いた。

> **【S5a 実施時の追記・2026-09-13】経路で分ける。ハブの入口は `/ws` とする。**
> 見直しの結果、**wire には引き続き `tool` を載せない**（2026-09-13・利用者承認）。
> `adapters/ws-adapter.ts` は `/poker/ws` を poker、**`/ws` をハブ**、それ以外を timer として
> 扱い、各メッセージ層が定数（`"timer"` / `"poker"` / `null`）を `attachConnection` へ渡す。
>
> **`/ws` は S4b まで timer が使っていた。** 本番の Caddy 断片が `/timer/ws` を `/ws` へ
> rewrite していたためで、S5a でその rewrite を外した（`deploy/timer/caddy/10-timer-ws.conf` /
> `apps/timer-web/vite.config.ts`）。外さずに入口だけ足すと、**timer の接続がハブとして
> 扱われて timer の参加者一覧から全員が消える**。
>
> **S5c（#249）でこの決まり方そのものが変わる。** 入口が `/ws` 1 本に畳まれるので、
> そのときツールの宣言は wire か接続 URL のクエリへ移る。宛先は #249 の完了条件に書いた。

### D15: `config.members` を廃止する

timer の `config.members` はローテーションの表示名ミラー（D6b）だが、timer-core は
もう名簿を持たないので表示名を解決できない。表示名の解決は DTO 組み立て
（アプリケーション層）の仕事になる。ローテーションの人数制約（2〜10）はミラーではなく
ローテーション自身の長さで判定する。

> **【S4a 実施時の追記・2026-09-10】完成記録は DTO では作れない。**
> `buildCompletionRecord`（`packages/timer-core/src/records.ts`）は `config.members` を読み、
> 結果は `room.sessionRecords` に**保存される履歴**になる。表示名の解決を DTO 組み立てへ
> 移すだけでは記録が名前を失う。`buildCompletionRecord` の署名に解決済みの表示名を渡す。

### D16: スナップショットの DTO はアプリケーション層で組む

選択画面には各ツールの様子（稼働中か・何人居るか）を出したくなる。**これをドメインに
持たせない。** `Room` がツールの状態を知った瞬間に「Room が tools を内包する大きすぎる
集約」に戻る。

名簿は room-core から、ツールの要約は各ツールストアから取り、**合成した結果だけを外へ
出す**。ドメインは互いを知らないままにする。

### D17: 依存の向きを許可リストで機械的に固定する

> **決定の正本は [`docs/adr/0017`](../../adr/0017-bounded-contexts-and-packages.md) 決定 4 である。**
> 以下はその決定に至った論拠であり、規範としての効力は ADR が持つ。

§3.6 のとおり原則 VI に守りが無い。表に無い依存を拒否する検査を足す。
判定は `package.json` の `dependencies` と `import` 文の**両方**を見る（片方だけだと、
宣言せずに import する経路が抜ける）。

```
room-core    → （workspace 依存なし）
timer-core   → （workspace 依存なし）  ※S1〜S4b に限り room-core への一時依存を許す
poker-core   → protocol                ※既存。下記の注を見よ
protocol     → （workspace 依存なし）
rate-limit   → （workspace 依存なし）
ui           → （workspace 依存なし）
sync-client  → protocol
tasuki-sync  → room-core, timer-core, poker-core, protocol, rate-limit
landing      → room-core, protocol, sync-client, ui
timer-web    → room-core, protocol, sync-client, timer-core, ui
poker-web    → room-core, protocol, sync-client, poker-core, ui
e2e          → landing, poker-web, timer-web
```

**`poker-core → protocol` は実在する既存の依存であり、本設計では外さない。**
`packages/poker-core/src/protocol.ts` が `parseBoundaryMessage` を取り込んでいる
（境界のパースを `@tasuki/protocol` に一本化している）。**timer-core には同じ依存が無い**
—— timer の wire スキーマは `timer-core/src/schemas.ts` が valibot を直に使い、
境界のパースは `apps/timer-sync` 側が `@tasuki/protocol` を呼ぶ。

この非対称は #95 の対象外である。**「ツールのドメインは何にも依存しない」と書くと
実体と食い違う**ので、表は実測どおりに書く（表と実体がずれると検査が嘘になる）。

**web アプリが `room-core` に依存してよいのは、D2 と矛盾しない。** D2 が禁じるのは
**ツールのドメイン**（`timer-core` / `poker-core`）が上流へ依存することであり、
アプリ層が純粋なドメインパッケージを使うのは元からの構図である（`timer-web` は既に
`timer-core` に依存している）。§3.12b のとおり `participant-label.ts` が `nameSkeleton` を
必要とするため、この辺は避けられない。

**`timer-core → room-core` は期限つきの一時依存である。** §3.12b のとおり、`display-name` を
移した S1 の時点では `timer-core/src/schemas.ts` がまだ表示名を検証している。
表示名の検証はメンバーシップ文脈の責務なので、S4b で `timer-core` から表示名の扱いが
消えるのと同時にこの辺も消す（当初は S4a と書いていたが、S4a（#245）では
`timer-core/src/schemas.ts` が `normalizeDisplayName` を取り込んだままである。
2026-09-10 に S4b へ送り直した —— [`docs/adr/0017`](../../adr/0017-bounded-contexts-and-packages.md)
の改定節）。**表には期限を書き、S4b の完了時に行を削除する**
（消し忘れれば表と実体がずれるだけで検査は緑のままなので、S4b の DoD に「表からこの行を
消したか」を入れる）。

**この表は本設計の完了時点の目標状態である**（現状は `timer-web` / `poker-web` が
`protocol` に依存していないなど、いくつか差がある）。段階ごとに表を更新しながら進める。

**表は全パッケージ・全アプリを網羅する。** 一部だけを列挙する形にすると、
表に載っていないものが「検査されていない」のか「依存が無い」のか区別できなくなる。

パッケージを足したら表を更新するまで赤になる。**それが望む挙動である** —— 新しい
パッケージの依存方向は決定であって、黙って通してよいものではない。

### D18: 同期クライアントの接続部分を `packages/sync-client` へ切り出す

timer-web（`sync/backoff.ts` / `join-retry.ts`）と poker-web（`join-retry.ts` /
`join-retry-plan.ts` / `connection-notice.ts`）が接続・指数バックオフ・再参加をそれぞれ
独自に実装している。ここに LP が 3 番目の利用者として加わる。呼び出し箇所が 3 つに
なるため原則 X の「1 つしか無いものを抽出しない」に抵触しない。
ツール固有のコマンドと画面状態は各アプリに残す。

### D19: `room-core` は `docs/adr/0016` の「必ず揃える点」に従う

> **決定の正本は [`docs/adr/0017`](../../adr/0017-bounded-contexts-and-packages.md) 決定 5 である。**
> 以下はその決定に至った論拠であり、規範としての効力は ADR が持つ。

同 ADR の決定 2 は、表現の選択に関わらず次を課す。`room-core` も例外ではない。

1. ドメイン操作の失敗は `Result<T, E>` で表す（MUST）
2. `index.ts` は公開記号を**明示列挙**する。`export *` を使わない（MUST NOT）
3. ドメインエラーは判別子（`type` または `code`）と機械可読な詳細のみを持ち、
   表示文言は文言生成関数が担う（MUST）
4. ドメイン内で `Date.now()` / `Math.random()` を呼ばない（MUST NOT）。時刻・乱数は引数で注入する

表現そのものは**直接遷移関数 ＋ `Result`** を採る。メンバーシップにイベント履歴・再生・
段階適用の要求は無く、`docs/adr/0007`（抽象の導入基準）の基準 3 を満たさないため。
同 ADR の決定 1 は「どちらを採ったかと理由を記録する（MUST）」を課しており、
**この選択は [`docs/adr/0017`](../../adr/0017-bounded-contexts-and-packages.md) 決定 5 に明記済みである**。

### D20: `docs/adr/0015` の適用範囲を `apps/landing` へ広げる

> **決定の正本は [`docs/adr/0019`](../../adr/0019-web-layer-scope-includes-landing.md) である。**
> 以下はその決定に至った論拠であり、規範としての効力は ADR が持つ。

§3.10 の穴を塞ぐ。LP が同期クライアントになる以上、web 層の 3 責務（純粋関数への切り出し・
同期フック 1 本への集約・画面は表示に徹する）は LP にも掛かるべきである。

同時に `scripts/audit-web-sync-boundary.mjs` の走査対象を **`apps/*-web` という名前の形から、
「web アプリであること」を判定できる実体へ**変える。名前の綴りに依存した走査は、
`apps/landing` のように規約から外れた名前が現れた瞬間に静かに空振りする
（`docs/adr/0014`）。

### D21: ローテーションの対象は「在席」で判定する。`presence` では判定しない

`computeIneligibleIndices`（`handlers.ts:887-901`）は、ドライバーの対象外を
`driverEligible === false || (presence === "offline" && !isPlaceholder)` で判定している。

**この判定は統合後に壊れる。** 現在 `presence === "offline"` が「timer を見ていない」と
同義なのは、参加者が持つ接続が timer にしか無いからである。D4（ツール別の表示）と
D8（離れても状態は残る）を入れると、**ハブや poker に居る人はルームに対して `online`** に
なり、**タイマーを見ていない人にドライバーが回る**。

判定を在席へ切り替える。

```
対象外 = eligible === false
       ∨ （kind === "member" かつ その参加者が timer に在席していない）
```

在席は D14 の `connections` から導く（`isPresentIn(p, "timer")`）。

代理（`kind === "proxy"`）は在席の概念を持たないため、常に対象である（D6 のとおり、
現行の `isPlaceholder` 例外はこの形で自然に吸収される）。

**対象者が 0 名になった場合は現在のドライバーを維持する。** これは現行の
「全員 ineligible なら現状維持」（`handlers.ts:224` 付近）と同じ縮退挙動であり、
D8（全員が離れてもタイマーは走り続ける）と整合する。

### D22: 統合に伴い上限とレート制限の値を見直す

§3.12 のとおり、`MAX_CONNECTIONS` / `MAX_ROOMS` の実効枠が半減し、レート制限は 1 IP
1 バケツへ厳しくなる。**さらに D14 の多接続模型が消費を押し上げる** —— 選択画面とツールを
別タブで開く利用者は 1 人で 2 接続を使う。半減と重なるので、`MAX_CONNECTIONS` は
据え置きではなく明示的に決め直す。**値の正本は `deploy/timer/env.example`（上限）と #103 設計正本
（レート制限）であり、本文書は値を転記しない。** S2 で両正本を参照して決める。

`deploy/poker/app.env` は sync を持たなくなるため、**web だけを配る形へ変える**
（`SYNC_ENTRY` / `SERVICE` / `PORT` / `ENV_FILE` が宛先を失う）。

### 決定と Issue 本文「実装時に決めること」の対応

| 本文の項目 | 決定 |
|---|---|
| 1. 共通の自分の範囲 | 表示名のみ（D12・D13） |
| 2. 同一性の保持場所 | 復帰の組はサーバー発行・`localStorage` にルームコード別（D12。FR-006 を撤廃する） |
| 3. ルーム共通化の深さ | 本文の (c)。ただし**ルームがツールを内包する形ではなく**、文脈を割って上流下流にする（D1・D16） |
| 4. sync サーバーの構成 | 1 本に統合（D9） |
| 5. ホストの概念の統一 | **どちらへも寄せず廃止**（D5） |
| 6. ルームの寿命 | `docs/timer/adr/0007` を維持。ツール状態はルームに属する（D8） |
| 7. 共通化した模型の置き場 | 新パッケージ `packages/room-core`（D1）。`protocol` は契約のまま |
| 8. 移行の道筋 | 旧救済断片は撤去する（D11）。段階分割は §7 |

## 5. 設計

### 5.1 `packages/room-core` — メンバーシップ文脈

```ts
export type ParticipantId = string;          // p_xxxx
export type ConnId = string;                 // 接続の識別子。再接続で変わる
export type RoomCode = string;               // slug-8文字（既存の生成規則を踏襲）
export type ToolId = string;                 // 不透明。room-core はツールを知らない

export interface Participant {
  id: ParticipantId;
  displayName: string;                       // normalizeDisplayName 済みの正規形
  /** 接続 ID → その接続が宣言しているツール（ハブなら null）。D14 */
  connections: ReadonlyMap<ConnId, ToolId | null>;
  joinedAt: number;
}

/** 在席・presence は connections から導く。参加者に持たせない（二重定義になるため） */
export function isPresentIn(p: Participant, tool: ToolId): boolean;
export function presenceOf(p: Participant): "online" | "offline";

export interface Room {
  code: RoomCode;
  name: string;
  createdAt: number;
  participants: Participant[];
}
```

`packages/timer-core/src/display-name.ts` を**そのまま移設する**。表示名の正規化（第1層）と
見え方による曖昧判定（第2層）を持つ実質的な値オブジェクトであり、敵対的検証を経た資産である。
poker は現在 `NAME_MAX_LENGTH = 24` しか持たず、なりすまし対策が無い。文脈を上流に立てる
だけで**poker がこの防御を無償で得る**。

`ToolId` を不透明にするのは、ツールを増やすときに room-core を触らせないためである。
境界での妥当性検証（原則 IV）に要るツール ID の許可リストは `packages/protocol` に置く。
見せ方（名前・要約・意匠・公開パス）は `apps/landing/src/tools.ts` が既に正本なので
そこに残す。**ID の正本は protocol、見せ方の正本は landing** という分担を機械的に固定する
（原則 VIII）。

### 5.2 `packages/timer-core` — モブタイマー文脈

| 残るもの | 消えるもの |
|---|---|
| `config` / `problem` / `session` / `clock` / `phase` / `sessionRecords` / `handoffNote` / `onBreak` | `participants` / `hostParticipantId` |
| `decide` / `evolve` / `events`（Decider はそのまま） | `permissions.ts` / `participants.ts` / `Role` / `role.set` / `host.transfer` |
| `RotationEntry[]` になったローテーション（D6） | `display-name.ts`（room-core へ移設）/ `config.members`（D15） |

### 5.3 `packages/poker-core` — 見積もり文脈

`Room` インターフェースが消え、**`Round` が集約ルートになる**。

```ts
export function castVote(round: Round, voter: ParticipantId, card: Card): Result<Round, RoundError>;
export function reveal(round: Round): Result<Round, RoundError>;
export function shouldAutoReveal(round: Round, presentIds: ReadonlySet<ParticipantId>): boolean;
```

必要な名簿の断片だけを引数で受け取る。`requireHost` は D5 で消える。
`Participant` / `isHost` / `findParticipantByToken` / `markDisconnected` のホスト継承も消える。

### 5.4 アプリケーション層（`apps/tasuki-sync`）

| ユースケース | 合成の内容 |
|---|---|
| `createRoom(roomName, displayName)` | メンバーシップのみ。ツール状態は作らない |
| `joinRoom(code, displayName, resumeToken?)` | メンバーシップのみ |
| `declareTool(connId, toolId \| null)` | その接続が居るツールを宣言する＋そのツールの状態が無ければ生成。`room.join` に含まれる |
| `leaveRoom(participantId)` | 名簿から除く → timer のローテーションから外す → poker の投票を捨てる。**明示的な退出のときだけ**呼ぶ |
| `onDisconnect(connId)` | その接続を `connections` から外す。**残りが 0 本でも名簿からは外さない**（§3.13・D12） |

**`exitTool` は要らない。** 選択画面へ戻る操作は全ページ読み込みで、新しい接続が
`tool: null` を宣言する。D14 のとおり追加の退出コマンドは不要である。
| `handleToolCommand(toolId, ...)` | 該当文脈へ委譲 |

**文脈間の整合は `leaveRoom` と `onDisconnect` に閉じ込める。** ツールを足すときに触るのは
ここだけである。

### 5.5 ポートとアダプタ

各文脈が自分のリポジトリポートを持つ。**単一の巨大ストアにはしない**（D16 と同じ理由）。

```
ports/     RoomStore  TimerStore  PokerStore  Clock  Broadcaster  CodeGen
           RateLimiter  ServerProblemProvider
adapters/  ws-adapter  in-memory-*-store  system-clock  nanoid-code-gen
           claude-cli-problem-provider
```

`Broadcaster` が配信範囲を持つ。D4 はここで実装される。

```ts
sendTo(connId, msg)
broadcastToRoom(code, msg)          // room.snapshot
broadcastToTool(code, toolId, msg)  // timer.snapshot / poker.snapshot
```

### 5.6 エラー処理

原則 IV のまま変えない。境界で Valibot（`packages/protocol`）、ドメインは `Result`、
ユースケースも `Result` を返し、WS ハンドラが `ErrorCode` に落として `sendError` で返す。

### 5.7 画面と経路

LP（`apps/landing`）を同期クライアント化し、URL と参加状態で下表のとおり分岐させる。

| URL | 参加状態 | 表示 |
|---|---|---|
| `/` | — | ルーム名＋自分の名前を入れて**作成** |
| `/?room=CODE` | 未参加 | 自分の名前を入れて**参加** |
| `/?room=CODE` | 参加済み | **選択画面**（ツールの札・ルーム名・参加者一覧・参加用 URL） |
| `/?room=CODE` | 見つからない | **不在の知らせ**（#274） |

選択画面の札は既存の `apps/landing/src/tools.ts` の `TOOLS` をそのまま使い、`href` に
`?room=CODE` を付ける。手札の意匠は変えない。新しいツールを足すときに触るのは、
今と同じくこの 1 ファイルである。

> 改定: §11（2026-11-23・#684・#673）

## 6. 検証

### 6.1 EARS

> **要求の正本は子 Issue である**（憲法 原則 VIII「要求は Issue（EARS 記法）に記録する」）。
> 下表は起票の元になった草案であり、**2026-09-06 に #241〜#250 へ移した**。
> 以後、要求の追加・変更は Issue 側で行い、この表は改訂しない。

| # | 要求 |
|---|---|
| R1 | 利用者がルーム名と表示名を入力してルームを作成したとき、システムは選択画面を表示し、ルーム名・参加者一覧・参加用 URL を示すこと |
| R2 | 利用者が参加用 URL を開いたとき、システムは表示名の入力を求め、入力後は作成者と同じ選択画面を表示すること |
| R3 | ルームに参加者が加わったとき、システムはそのルームの全参加者へ更新後の名簿を配信すること |
| R4 | 利用者がツールを選択したとき、システムはそのツールの画面を表示し、その接続が当該ツールに在席していると扱うこと |
| R5 | ツールの画面が表示されている間、システムはそのツールに在席している参加者のみを当該ツールの参加者一覧に示すこと |
| R6 | 利用者が選択画面へ戻ったとき、システムは当該ツールの状態を保持したまま、当該利用者を当該ツールの一覧から外すこと |
| R7 | ルームの全参加者がツールから離れている間も、システムはそのツールの状態を保持し続けること |
| R8 | 利用者がルームから退出したとき、システムはその利用者をローテーションから外し、その利用者の投票を破棄すること |
| R9 | 利用者がルームコードを伴わずにツールの URL を開いた場合、システムは選択画面の入口へ誘導すること |
| R10 | ルームの全参加者が切断され猶予時間が経過したならば、システムはルームとそのツール状態を破棄すること |
| R11 | 参加者が接続を失い猶予時間内に復帰トークンを伴って再接続した場合、システムは同じ参加者として同じルームへ復帰させること |
| R12 | ルームに参加する操作が行われるとき、システムは主催者と参加者を区別せず、同一の操作権限を与えること |
| R13 | 表示名が入力されたとき、システムはこれを正規化したうえで保持し、見え方が紛らわしい表示名には識別子を添えて示すこと |
| R14 | ドライバーの対象を決めるとき、システムは当該ツールに在席していない参加者を対象から外すこと |
| R15 | ドライバーの対象者が 1 名も居ないならば、システムは現在のドライバーを維持すること |
| R16 | 同じ端末・同じブラウザで参加用 URL を開き直したとき、システムは同じ参加者として復帰させ、新しい参加者を作らないこと |
| R17 | 1 人の参加者が複数の接続を持つ間、システムはいずれかの接続が生きている限りその参加者を在室として扱うこと |

### 6.2 EARS と検査の対応

完了条件の突合はこの表で行う（主張ではなく手段を固定する）。

| 要求 | 検査 |
|---|---|
| R1 / R2 | E2E（作成 → 選択画面 → 別ブラウザで参加 → 両者の一覧に相手が出る） |
| R3 | アプリケーション層のユースケーステスト＋`Broadcaster` の配信範囲テスト |
| R4 / R5 | E2E（timer に居る人だけが timer の一覧に出る）＋`broadcastToTool` の単体テスト |
| R6 / R7 | E2E（全員が選択画面に戻ってもタイマーが走り続ける） |
| R8 | `leaveRoom` のユースケーステスト（timer と poker 両方への波及を 1 本で検証） |
| R9 | E2E（ルームコード無しで `/timer/` を開くと `/` へ） |
| R10 | room-reclaimer のテスト（ツール状態も破棄されることを含む） |
| R11 | 既存の resume テストを新しい `room.join` へ向け直す |
| R12 | 権限判定の削除を変異検査で確かめる（何を壊しても通る状態になっていないこと） |
| R13 | `room-core` へ移設した `display-name` のテスト（poker からも通ること） |
| R14 | ローテーション適格判定の単体テスト（**ハブに居る `online` の参加者が対象外になること**を明示的に固定する。`offline` だけで判定していると通ってしまうため、`online` かつ timer に在席していない事例を必ず置く） |
| R15 | 同上（全員が離席した状態でドライバーが変わらないこと） |
| R16 | E2E（名乗って参加 → タブを閉じる → 同じ URL を開き直す → **名簿の人数が増えないこと**を数で固定する） |
| R17 | `presenceOf` / `isPresentIn` の単体テスト（2 接続のうち 1 本だけ閉じても `online` のまま） |
| D17 | 依存の向きの検査＋その破壊検証 |
| D19 | `audit-public-surface.mjs`（`export *` の禁止）と `audit-domain-side-effects.mjs`（`Date.now` / `Math.random`）の走査対象に `room-core` が載ること |
| D20 | `audit-web-sync-boundary.mjs` の走査対象に `apps/landing` が載ること。**載らない状態で赤になることを先に確かめる** |

### 6.3 破壊検証（原則 VII）

D17 の検査は、追加したら意図的に壊して赤を確認する。

1. `packages/timer-core` から `room-core` を import する → 赤になること
2. `package.json` にだけ書いて import しない → 赤になること
3. どちらもしない状態で緑になること（対照実行）

### 6.4 変異検査

S3・S4a・S4b の直後に `node scripts/mutation-check.mjs` を回す（作業ツリーが clean でないと
走らない）。ツールのコアから参加者を抜くと、**既存のテストが「参加者を渡さないので何を
壊しても通る」状態に倒れる**危険がある。`shouldAutoReveal` が典型で、名簿を引数で受け取る
形に変えたあと空集合しか渡さないテストは常に緑になる。

### 6.5 削除するテストの扱い

96 本のうち**消してよいのは、守っていた性質が概念ごと消えたものだけ**である。
`permissions-differential.test.ts` は「層②の権限が失われる回帰」を検出するもので、
役割が無くなればその回帰は起こりえない。一方 `display-name` 系は移設先があるので移す。
PR 本文で 1 本ずつ「消した／移した」と根拠を示す。

### 6.6 E2E

既存タグの語彙は増やさない。判定は文字列一致・`toContain`・否定の空振りを避ける
（通っていないのに緑になる型が過去に実際に出ている）。

- 作成 → 選択画面 → 参加用 URL を別ブラウザで開く → 名乗る → 両者の一覧に相手が出る
- timer を選ぶ → 使う → 選択画面へ戻る → poker を選ぶ → 使う
- timer に居る人だけが timer の一覧に出る（R5）
- 全員が選択画面に戻ってもタイマーが走り続ける（R7）
- ルームコード無しで `/timer/` を開いたら `/` へ送られる（R9）
- 全員が退出したらルームが消える（R10）

### 6.7 実画面検証（原則 V）

S5a〜S5c の各段のあと `pnpm dev` の実経路（`http://localhost:5175/`）で全遷移を通す。
ユニットテストはアセットパス・公開パス・SPA フォールバックの食い違いを検出できない。
デプロイ後は本番に対して `pnpm e2e:prod` を流す。

## 7. 段階分割

### スライスの原則（2026-09-06 に利用者が決定）

1. **長命なフィーチャーブランチを作らず、各段を直接 main へマージする。**
2. **どの段をマージした時点でも、E2E が緑で全機能が使えること。** ツールの片方が
   到達不能になる中間状態を作らない
3. **main は常にデプロイ可能に保つ。** 配備資材（Caddy 断片・`app.env`・`deploy.sh`）の更新は、
   それを必要とするコードと**同じ PR に入れる**。後段へまとめない

3 を採るのは、緊急のバグ修正を本番へ出す道を塞がないためである。デプロイの**回数**は
別の話で、揮発インメモリ（原則 III）ゆえに実際のデプロイは最小限に留める。
「デプロイしない」ことと「デプロイできない」ことを混同しない。

### 段階

| # | 内容 | 利用者から見た状態 | 同じ PR に含める配備資材 |
|---|---|---|---|
| S0 | 新規 ADR 3 本（0017/0018/0019）＋既存 ADR 2 本の改定（`docs/timer/adr/0007`・`docs/adr/0011`）＋FR-006 の撤廃と子 Issue（**#241**） | 変化なし | — |
| S1（**#242**） | `packages/room-core` 新設＋`display-name.ts` の移設（**`timer-core → room-core` の一時依存が生じる**。§3.12b）＋**依存方向の検査の新設**（D17） | 変化なし | — |
| S2（**#243**） | サーバー統合（`apps/timer-sync` → `apps/tasuki-sync`、poker を移設、`apps/poker-sync` 退役）＋上限とレート制限の見直し（D22） | 変化なし | `20-poker.conf` の WS を 8787 へ／**`deploy/poker/app.env` を `STATIC_ONLY=1` にし `SERVICE`/`PORT`/`ENV_FILE`/`APP_DIR`/`SYNC_ENTRY` を削除**（§3.13c）／**`deploy/timer/app.env` の `SYNC_ENTRY` を新パスへ**／`tasuki-poker-sync` の停止手順／**`e2e/harness/sync.ts`・`e2e/harness/paths.ts`・`apps/poker-web/vite.config.ts` の 3311 参照**（§3.13b） |
| S3（**#244**） | 役割・ホストの廃止（ドメイン・サーバー・両 Web・E2E を同時に） | 全員同格になる。**両ツールとも完全に使える** | — |
| S4a（**#245**） | 名簿統合（ツールのコアから参加者を抜く。`Round` を集約ルートに。`RotationEntry`） | **変わる**（poker のルームが全員切断後も TTL の間は残り、票も残る／入口ごとに門が付く。詳細は §3.12 の【S4a（#245）実施時の訂正】） | **`deploy/timer/env.example` の `MAX_ROOMS=100`**／**本番 `app.env` の `MAX_ROOMS` を手で 100 へ**（`deploy/setup.sh` は既存 env を上書きしないので、飛ばすと実効枠が 100 → 50 へ半減する。手順は [`deploy/timer/NOTES.md`](../../../deploy/timer/NOTES.md)） |
| S4b（**#246**） | 同一性と在席（D12 の `localStorage` 化・D14 の多接続模型・**D21 の在席による適格判定**） | **変わる**（同じ端末で開き直すと同一人物として復帰する／2 タブが 1 人になる） | — |
| S5a（**#247**） | LP のハブ化＋`packages/sync-client` の抽出＋**timer をハブ経由に対応** | ハブ経由でも従来経路でも timer が使える | `/ws` 断片の新設／**`apps/landing/vite.config.ts` に `/ws` → 8787 の dev 中継を追加**（§3.13b）／`90-landing.conf` の確認／**旧救済断片 `40-timer-legacy-room.conf` の撤去**（D11） |
| S5b（**#248**） | **poker をハブ経由に対応**（`?room=` を解する）＋**D8 の遅延生成と入口の門の廃止**＋表示名の規約の統合＋R8 の poker 側 | ハブから両ツールへ行ける（詳細は下の【S5b 実施時の訂正】） | — |
| S5c（**#249**） | 旧入口の廃止（`Setup` / `Join` / `TopPage` / `NameForm`・ルーム無しは `/` へ）＋`/timer/ws`・`/poker/ws` の撤去 | 入口が 1 つになる | 旧 WS 断片の削除 |
| S6（**#250**） | 振り返り（`docs/adr/0003` が epic に MUST） | — | — |

**S2 が要石である。** 純粋な移設で振る舞いを一切変えないので、既存の全テストが
「変更していない」ことの証拠になる。ここで振る舞いを変えると以降の段階すべてで足場を失う。
危険な移設なので、最後に旧実装を復元して突き合わせる。

**S3 と S4a を分けたのは、役割廃止と名簿統合が別の論理的変更だからである**（原則 IX）。
S3 を先に済ませると、S4a が運ぶ荷物から役割・ホスト・自動委譲・「編集者以上が 1 名以上残る」
不変条件がまるごと落ちる。

**S4a と S4b を分けたのは、片方が振る舞いを変えないからである。** 名簿統合（S4a）は
このリポジトリで最も危険な内部移設であり、「振る舞いが変わっていない」ことを既存テストで
示せる状態に保ちたい。同一性の保存先（D12）と多接続模型（D14）と在席による適格判定（D21）は
**利用者から見える変更**なので、混ぜると S4a の安全性の根拠が消える。

**S5a〜S5c の間は入口が二重になる。** これは「動き続ける」ための意図的な冗長であり、
S5c で畳む。ここを畳んだまま進めると、必ずどこかで片方のツールが到達不能になる。

### なぜ S5a と S5b を分け、S5b を落とせないのか

`apps/poker-web/src/router.ts` の `parseRoute` は `/poker/` と `/poker/room/<id>` しか解さない。
選択画面が出す `/poker/?room=CODE` は `{name:'top'}` に落ち、**クエリが捨てられて TopPage が出る**。
LP のハブ化（S5a）だけをマージすると、**選択画面から poker のルームへ入れない**。
timer は元から `?room=` を解するため影響を受けず、**poker だけが静かに落ちる**。

> **【S5b（#248）実施時の訂正・2026-09-13】この段で運んだ荷物は `?room=` だけではない。**
> 着手時の実測で、**poker の `handleJoinRoom` が合言葉の検査を一切持たない**ことが分かった
> （越境を止めていたのは入口の門だけ）。そのため D8 の遅延生成を入れるには、合言葉の関門を
> poker の入口にも置く必要があり、門の廃止と合言葉への集約が同じ段の仕事になった。
>
> 利用者から見える変化は 5 つある。
>
> 1. 選択画面から poker のルームへ入れる（ラウンドはそのとき生まれる）
> 2. poker の旧入口で作ったルームへ timer からも入れる（timer の状態も遅延生成する）
> 3. **合言葉で保護されたルームへは poker の旧入口から新規参加できない**（上の §3.12 の訂正）
> 4. poker で 25〜40 文字の名前が使える（表示名の規約を `room-core` に一本化した）
> 5. poker の一覧が在席で絞られる（R5。timer が S5a で入れた絞り込みと同じ規則）
>
> **S5a の裁定③（ハブの `room.create` が timer の状態も作る）はここで取り消した。**
> ルーム作成時にツールの状態を作らないのが D8 の形である。

### 既知の地雷

1. **9p マウントでディレクトリの rename が壊れる。** S2 の `apps/timer-sync` →
   `apps/tasuki-sync` が直撃する。`git mv` で行い、`git status --porcelain` で全ファイルが
   `R` として認識されているかを必ず確認する
2. **構造監査の指標が動く。** パッケージが増減するので `SC-039`・`SC-031`・`SC-032` の母数が
   変わる。段階ごとに `node scripts/audit-structure.mjs` を実測し、過去の記録と比べない
3. **リンク検査は `git ls-files` を見る。** 新規ファイルは `git add` するまで走査されない
4. **ツール ID の正本を 2 つ作らない。** `protocol` が ID、`landing/src/tools.ts` が見せ方
5. **96 本のテストを「消す」か「書き換える」かを取り違えると検査が恒真化する**（§6.4・§6.5）
6. **`pnpm e2e` は `pnpm dev` と 8787 / 3311 を共有する。** 同時に走らせない。
   S2 以降は 3311 が消えるので、e2e 側の前提も同じ PR で直す
7. **`deploy.sh` はアプリ単位。** 最終的に timer / poker / **landing の 3 つとも**配布対象になる
8. **`audit-log-hygiene.mjs` の `SCANNED_PACKAGES` は workspace の実体と全単射で照合する**（§3.11）。
   S1（`room-core` 追加）・S2（`timer-sync` 改名・`poker-sync` 削除）・S5a（`sync-client` 追加）で
   必ず落ちる。**落ちたら対象表を更新するのが正しい対応**であり、検査を緩めてはならない
9. **`audit-web-sync-boundary.mjs` は `apps/landing` を見ていない**（§3.10）。S5a で LP が
   同期クライアントになる**前に**、D20 の走査対象の付け替えを済ませる。順序を逆にすると、
   規範の外で同期フックが 1 本できる
10. **旧救済断片の撤去は、新しい参加用 URL を配り始める段（S5a）と同じ PR で行う**（D11）。
    先に撤去すると旧リンクの救済だけが消え、後で撤去すると新しい招待リンクが
    タイマーへ飛ばされる期間ができる

### デプロイ

**main は常にデプロイ可能に保つ**（上記の原則 3）。ただし**実際にデプロイするのは全段完了後の
1 回**を基本とする。揮発インメモリなのでデプロイのたびに稼働中のルームが全部消える
（原則 III・IX）。実行前に必ず利用者の承認を取る。

途中で緊急のバグ修正を出す必要が生じた場合は、その時点の main をデプロイできる。
これがこの分割の目的である。

## 8. 残るリスクと申し送り

- **D5（役割・ホストの廃止）は後戻りが高い。** `permissions.ts` の判定順序には過去の回帰が
  複数刻まれており、消したあとで「やはり主催者が要る」となった場合、同じ精度で書き直すのは
  容易でない。判断は利用者が 2026-09-06 に下しているが、この性質は記録しておく
- **合言葉の設定が全員可になる。** 参加者の誰でもルームの合言葉を変更でき、他の参加者を
  締め出しうる。#145 が定めたエントロピー規範は入力の強度の話であり、この権限の話ではない。
  運用上の問題が出たら別 Issue で扱う
- **S2 の統合サーバーは障害の影響範囲を 1 つに集約する。** これまで timer が落ちても
  poker は生きていたが、今後は両方が同時に落ちる。`docs/timer/adr/0007` の揮発設計のもとでは
  「ルームが消える」という結果は同じなので、影響の深さは変わらず広さだけが変わる
- **`packages/sync-client` の抽出（D18）は S5a に置いた。** S5a の時点で利用者は LP・
  timer-web の 2 つ、S5b で poker-web が加わり 3 つになる。**抽出だけを先行させてはならない**
  —— 利用者が 1 つの抽象になり原則 X（利用者が 1 つしか無いものを抽出しない・MUST NOT）に触れる。
  必ず「LP を作りながら抽出する」順にする
- **D12 は FR-006 を撤廃する。** 復帰の組を `localStorage` へ置く判断は、幽霊の蓄積
  （§3.13）を根拠にしている。資格情報の保存先を変えるため、D5（役割の廃止）と同じく
  既存の MUST を撤廃する。**2026-09-06 に利用者が承認済み**
- **同一ブラウザで同じルームを 2 タブ開くと、1 人が 2 接続を持つ。** D14 の多接続模型で
  正しく扱えるが、**timer の既存実装は `connId` を 1 本しか持たない**ので、S4b で
  模型を変えるまでは後から繋いだタブが前を奪う。段階の順序を守ること
- **別ブラウザ・ストレージ消去の場合は幽霊が 1 つ残る。** 頻度が低く、`participant.remove` で
  片付けられるため自動退去は入れない（D12）
- **#91（お題の LP 移設）と #94（ファシリテーター）は、この設計の完了後に軽くなる。**
  どちらも選択画面の一機能として置けるようになる。#92 / #93 は poker 内で完結するため
  この作業を待たない

## 9. 成果物

- 本設計文書（実測と設計の正本。決定の正本は ADR）
- 新規 ADR 3 本＋既存 ADR 2 本の改定＋FR-006 の撤廃
  - `docs/adr/`（横断・新規 3 本）: ①文脈分割とパッケージ構成（`room-core` の表現の選択と理由を含む。
    `docs/adr/0016` 決定 1 が MUST とする記録）／②入口一本化と URL 体系（旧救済断片の撤去を含む）／
    ③`docs/adr/0015` の適用範囲を `apps/landing` へ広げる（D20）
  - `docs/adr/0011` の改定: ①脅威 S9 に「#95 で廃止すると決定した。実施は S3（#244）で未了」の注記を前置する。
    **元の記述（役割による段階依存の権限判定）は残す** —— 役割は現存し、それが「対策（現行）」だからである。
    S3 の完了時に、残る守りを参加者同一性の検証へ書き換える。②S1 の対策文にも同じ注記を前置する。「新規参加者の既定
    role は editor」の記述は現行の振る舞いなので残す。③決定 1 の分類表が**サーバー保持を対象とする**
    ことを明確化し、在席（どのツールに居るか）を分類へ追加する（D12）
  - `docs/timer/adr/0007` の改定: 役割・ホストを廃止する**決定**の記録（D5）。実施は S3（#244）で未了であり、
    自動委譲は実施まで現行の振る舞いである
  - **FR-006 の撤廃**（`docs/plans/resume-token-wiring/spec.md`）: 復帰の組を `localStorage` へ
    移す（D12）。撤廃の理由と、代わりに満たす性質を ADR へ記録する
- 子 Issue（§7 の段階に対応。振る舞いは §6.1 の EARS を写す）
- 実装計画（`docs/superpowers/plans/` に別途）

## 10. 【S5c（#249）実施時の訂正・2026-09-14】

> **この節は S5c（旧入口の撤去）を実装しながら測った結果である。** 上の §3〜§5 に
> 書いた前提のうち、実測で覆ったものをここへ集める。**節は末尾へ足す** —— 途中へ挿すと
> 直後の小節が親を変える（ADR で 2 度踏んだ）。

### 10.1 実測で覆った前提

| # | 上の記述 | 実測 |
|---|---|---|
| 1 | D7 は poker の廃止対象を「`TopPage.tsx` / `NameForm.tsx`」と並べており、**別々の画面**として読める | `NameForm` は `TopPage` 専用ではなく、**`RoomPage` も使っていた**（参加用 URL から来た人の名乗り）。`TopPage` だけを消すと `RoomPage` が壊れるため、撤去は 2 つの呼び出し元を同時に外す作業になる |
| 2 | D7 は timer の旧入口を「ルーム作成と名乗りの場所」としか書いていない | `Join.tsx` は名乗り・合言葉に加えて**参加方法（ドライバー / 見学）の必須選択**を持っていた。ハブの名乗りにこの選択は無いので、**撤去は画面の移設ではなく仕様の縮小**である（輪への加入はロビーで行う） |
| 3 | §5.7 は完了記録を timer の内部に閉じたものとして扱っている | 記録の実体は **IndexedDB** で、玄関（`apps/landing`）と timer は**同一オリジン**である。玄関から読むことは技術的に可能だが、**読まない** —— 記録の形は timer のドメインであり、玄関が知ると文脈の境界が消える（`docs/adr/0017`）。入口だけを玄関に置き、描画は timer に残す |
| 4 | §3 も D7 も、玄関が接続の状態を利用者へ伝えることを前提にしていた | **玄関には接続の告知が無かった。** 未接続でも「ルームを作る」が押せ、送ったコマンドは黙って `pending` に積まれるだけだった（#76 F-2 と同じ形）。旧入口を撤去すると押せるボタンは玄関にしか無くなるため、告知と `disabled` を先に置く必要があった |
| 5 | D11 は「クエリの方が符号化を既存の `buildRoomUrl` に任せられる」とだけ書いている | **旧リンク側の復号が要る。** `/poker/room/朝会モブ-a1b2` を開くと、ブラウザは `location.pathname` を**百分率符号化した形で返す**（実測: `/poker/room/%E6%9C%9D%E4%BC%9A%E3%83%A2%E3%83%96-a1b2`）。復号せずに玄関の URL を組むと `%` がもう一度逃げ、**二重符号化で別のルームを指す** —— 「コードを落とさない」つもりで落としているのと同じになる |
| 6 | 完了後の「新しいセッション」は、**同じルームの選択画面へ戻せば済む**（S5c の実装計画がそう決めていた。§5.7 も選択画面を「ルームの居場所」として扱っている） | **戻せない。** `SessionCompleted` は集約（`session` / `clock`）を畳まない（`packages/timer-core/src/evolve.ts`）ので、完了したルームの `phase` は `celebration` のまま残る。選択画面から timer を開き直すと**また完了画面に着く恒久の閉路**になり（`celebration` を抜けられるのは `phase.set` だけで、その配線はセッション画面にしかない）、往復のたびに端末の履歴へ同じ完了記録が増える。**`phase.set` を伴わないと被害は押した本人に留まらない** —— 残った人も参加用 URL で戻った人も timer を開くたび完了画面に着き、**poker は使えるのに timer だけ死んだルーム**が TTL（既定 30 分）の間ずっと残る。**利用者の裁定（2026-09-14）で「`phase.set setup` を送ってから玄関（`/`）へ `location.replace`」に変えた** —— 玄関へ送るだけではルームが固まり、ロビーへ戻すだけでは「このルームでの作業は終わり」という押した人の意図に合わない。**Issue #249 の EARS「システムは選択画面を表示すること」はこの裁定で置き換わる。** 計画のテストは `navigateTo` が呼ばれることしか見ておらず、要求そのもの（次のセッションを始められる）を誰も見ていなかった |

### 10.2 ツールの宣言を wire に載せなかった理由

D10 は入口を `/ws` 1 本にすると決めたが、**どのツールとして扱うかの宣言をどこに置くかは
書いていない**。実装では**接続 URL のクエリ（`?tool=`）**に置いた。

**最初のフレームに載せる形（wire での宣言）は採れない。** メッセージ層のパーサが
ツールごとに別だからである（timer は `CommandSchema`、poker は `parseClientMessage`、
ハブは `parseBoundaryMessage`）。**どのパーサへ渡すかを、最初のフレームを読む前に
決めなければならない。** 宣言をフレームの中へ入れると、その宣言を読むためだけの
第 4 のパーサが要り、3 つの契約のどれとも重ならない層がもう 1 枚増える。

許可リストに無い値は `"unknown"` として接続を拒否する。timer へもハブへも落とさない ——
落とすと、綴りを間違えたクライアントが**繋がるのにコマンドが通らない**という静かな
壊れ方をする（S5a の rewrite で実際に起きた型）。

### 10.3 S5c が行き渡ったときに利用者から見える変化

- **入口が 1 つになる。** ルームを作る場所も名乗る場所も玄関だけになり、`/timer/` や
  `/poker/` をルームコード無しで開いた人は玄関へ送られる。旧リンク（`/poker/room/<id>`）は
  **コードを保ったまま**玄関のそのルームへ送られる
- **参加方法（ドライバー / 見学）の必須選択が消える。** 名乗るときに決めることは無くなり、
  輪への加入はロビーで行う
- **記録への入口が玄関と選択画面に出る。** ルームに入っていなくても端末の完了記録を
  見られるという、撤去した `Setup` の性質を保つ。見終わると**開いた元**（玄関なら `/`、
  選択画面なら `/?room=CODE`）へ戻る
- **ツールから選択画面へ戻れる。** 行き来の導線が片道でなくなる
- **完了後の「新しいセッション」が閉路にならない。** ルームをロビーへ戻してから玄関へ送るので、
  同じルームへ戻った人が毎回完了画面に着くことは無くなる
- **繋がっていないことが玄関で分かる。** 作成と参加は押せず、理由が読み上げに乗る形で出る

## 11. 【#684・#673 実施時の改定・2026-11-23】

§5.7 の「手札の意匠は変えない」のうち、**並び方**を見直した。札の中身（絵・名前・一行説明・左上の一語）と、
「新しいツールを足すときに触るのは `tools.ts` の 1 ファイル」は、§5.7 のまま変えない。

### 11.1 札の並び（#684）

札が 7 枚になり（#476）、折り返しに任せた並びが 3 + 3 + 1 に崩れた。640〜1023px では縦長の札が 1 列に 7 枚積まれ、
札だけで約 2400px あった。§5.7 は枚数が増えたときの並びを決めていなかったので、次のとおり決める。

- **段の割り方は枚数から決める。** 段の数は要る分だけ、段ごとの枚数の差は 1 枚以内、多い段が先（7 枚・4 列なら 4 + 3、3 列なら 3 + 2 + 2）。
  短い段は中央へ寄せる。割り方は `apps/landing/src/hand-rows.ts` が持ち、CSS は札ごとの置き場所を受け取って並べる。
  **枚数ごとの決め打ち（何枚目を傾ける・何枚目の遅れ）を CSS と E2E に置かない**
- **並びは 4 つ。** 40rem 未満は 1 列・40rem 以上は 2 列・64rem 以上は 3 列で、ここまでは横長の札（絵が左・名前と一行説明が右）。
  札の列の箱に実物大（15rem）の札が 4 枚入る幅（64.5rem）があるときだけ、縦長の札を 4 列の扇に並べる
- **縦長の札は実物大より小さくしない。** 15rem を割ると名前と一行説明が折り返す（12.5rem で試して、一行説明が 2 行になった）。
  4 枚が入らない幅では、縮めずに横長へ切り替える
- **傾けるのは段の両端の札。** 並び全体の最初と最後を傾けると、段をまたいで離れた 2 枚だけが傾く。1 枚だけの段は傾けない。
  横長の札は傾けない
- **2 列の幅（40rem 以上 64rem 未満）では、奇数の枚数のとき最後の段が 1 枚になる**（7 枚で 2 + 2 + 2 + 1。段の差は 1 枚以内で、
  1 枚は中央に置く）。2 列では避けられない。3 列にすると、札 1 枚の幅は 640px で約 11.8rem・768px で約 14.2rem（CSS からの計算）で、
  約 860px より狭い幅では 16rem（横長のまま名前の列が足りる幅）を割る。約 860〜1023px では 3 列でも 16rem 以上取れるが、
  幅の段（40・64rem）の途中で列の数を変えない形にした。
  ISSUE #684 の「最後の段だけ 1 枚にならない」の字面には当たるので、利用者が実物を見て 3 列（小さい札）を選んだら、この項を改定する
- 画面の幅で言うと、扇になるのは約 1122px 以上（箱の幅 64.5rem に、器の左右の余白を足した幅）。1024〜約 1121px は横長の 3 列（3 + 2 + 2）で、
  直す前はこの幅でも縦長の札だった
- 扇に切り替える境目は、幅の段（40・64・90rem）でなく箱の幅で決める（コンテナクエリ。`docs/adr/0025` 決定 1 の対象外）。
  器の幅は 72rem で頭打ちなので、画面の幅では「4 枚入るか」を言えない

3 案（扇 4 + 3 と横長の併用・全幅で横長・小ぶりの縦長）を実物の画面で撮って比べ、扇と横長の併用にした
（小ぶりの縦長は一行説明が折り返すので外した）。選んだのは実装した側（まとめ役の AI）で、利用者の
「推奨の方向で任せる」（2026-11-23）による。利用者が実物を見て別の案を選んだら、この節を改定する。

> 改定: 扇と 1 つの並びをやめ、区画ごとに割る（2026-12-07・#739・[設計](./2026-12-07-landing-table-redesign-design.md)）

### 11.2 札の下（#673）

合言葉（#638）が 3 枚目のパネルに入ってから、3 枚を 1 つの格子に流す並びが幅によって 2 + 1 に折れ、高さもばらついた。

- **参加者と招待を 2 枚に並べ、合言葉はその下に全幅で 1 行にたたむ。** たたんだ行は、見出し・状態の一言・開くボタン。
  設定する人は少なく、説明が長いため。押すと設定の口（入力・設定／変更・解除・注記）が開く。設定の失敗は、たたんだままでも見せる
- **参加者と招待は高さを揃える。** 以前は揃えなかった（参加者が 1 人のときに余白のあるパネルを作らない・QR コードを開くたびに
  参加者の欄まで伸びる、という理由。`docs/superpowers/specs/2026-11-06-layout-audit.md` の一覧 22 も「直さなかった」としている）。
  下に全幅の行が続く並びでは、段の下端が揃わないほうが崩れて見えるので、この決めを置き換える。
  代わりに、参加者が 1 人のときは参加者の欄に余白ができ、QR コードを開くと 2 枚とも伸びて合言葉の行が下へ送られる
  （QR コードを浮かべて下を押し下げない形は、各道具の見出し（`RoomHeader`）にはあるが、玄関には入れていない）
- 参加者と招待の 2 列は 40rem（640px）から始まる。以前は約 720px までは 1 列だった（欄の下限 20rem の auto-fit）
- 合言葉の口は、設定に成功しても開いたままにする（続けて変更・解除できる）。閉じると、入れかけた値は捨てる
  （見えない欄に合言葉の平文を残さない。#638 の「画面にも状態にも残さない」）。開閉のボタンの名前は、閉じているとき
  「設定する」（設定中のルームでは「変更・解除」）、開いているとき「閉じる」
- **「記録を見る」は作業領域の末尾で、パネルの右端に揃える。** 画面の下の中央に 1 つだけ浮いていた
- 40rem 未満では、参加者・招待・合言葉を 1 列に積む（これまでと同じ）

守る検査は 3 つの層に分かれる。段の割り方と置き場所（中央に来ること）は `apps/landing/tests/hand-rows.test.ts`、
画面が置き場所を渡すこと・合言葉のたたみ方は `room-choice-hub-arrangement.test.tsx`、CSS の作り方（列の数・扇の札の大きさ・傾ける札・
欄の高さを揃えること）は `packages/ui/tests/card-rows.test.mjs`（字面で固定し、変異で壊して確かめる）、
描かれた結果の矩形は `e2e/specs/landing-arrangement.spec.ts`。E2E の「枚数を変えた並び」は置き場所をテストの側で付け直すので、
見ているのは CSS だけである（割り方の実装は単体が見る）。

この節は `docs/superpowers/specs/2026-11-06-layout-audit.md` の一覧 21（「傾けた札の意匠は 64rem 以上のままで変更なし」）と
一覧 22（「高さを揃えないのは意図した設計」）も置き換える。
