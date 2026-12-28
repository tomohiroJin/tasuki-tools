# ADR-0007: 揮発インメモリ状態と再起動安全

- **ステータス**: Accepted（[#95](https://github.com/tomohiroJin/tasuki-tools/issues/95) による役割・ホストの廃止の決定に伴い 2026-09-06 改定。実施は S3・#244・2026-09-08 完了）
- **関連要件**: FR-012, FR-018（旧）, FR-019, FR-020, FR-028, NFR 可用性・プライバシー
  - **FR-018（旧）** は `docs/plans/tdd-mob-pro-timer/spec.md` の「主催者不在時の自動委譲」であり、
    [#95](https://github.com/tomohiroJin/tasuki-tools/issues/95) S3 で廃止した（下の改定を見よ）。
    `docs/plans/tdd-mob-pro-timer-v2-experience/spec.md` の **FR-018（完成／中断／リセットを
    別個の操作として提供する）は別番号体系の現役の要求**であり、こちらではない。

## 背景

リアルタイム協調ツールでは、サーバーの状態管理方式が運用性とプライバシーを左右します。永続 DB を
持つと、スキーマ移行・バックアップ・障害復旧の運用が必要になり、個人データ（表示名）の保持責任も
生じます。一方、恒久的な完成記録はチームに残したいニーズもあります。

## 決定

サーバー側のルーム状態は **揮発インメモリ**（`InMemoryRoomStore`）とし、永続化しません。
恒久記録はクライアント側に置きます。

- ルーム・参加者・セッション・タイマーはメモリ上のみ。サーバー再起動で失われてよい（再起動安全）。
- **完成記録は各端末のローカル（IndexedDB）に永続化**し、JSON で入出力できる（FR-028）。
  サーバーが持つ記録は表示用の揮発コピー。
- 参加者は安定 ID（participantId）と接続 ID（connId）を分離し、復帰トークンで再接続後も同一参加者と
  して扱う（FR-019）。ルームに居る全員は同格であり、参加者ごとに区別される権限は持たない
  （#95 S3。改定（2026-09-08）を参照）。
- 復帰トークンは `makeHandlers` のクロージャ内 `Map` に保持し、モジュールグローバルを
  避ける（テスト間の状態汚染を防ぐ）。

## 影響

- **利点**: サーバーは秘密も永続データも持たないため運用が単純で、再起動に復旧手順が要らない。
  プライバシー面でも保持する個人データは表示名のみ・揮発。記録は端末に残るため再起動で失われない。
- **代償**: サーバー再起動で進行中セッションは終了する（これは仕様）。トークンや記録は揮発 Map のため、
  資源上限・アイドル回収（M4）が無い現状では長時間運用でメモリが増え得る。これは将来枠で対応する。
- 将来枠: チーム横断の永続記録ストアは M4 以降で検討（その場合は本 ADR を補足する新 ADR を追加）。

## 追記（2026-08-17・#72 E1）

**決定の最後の項目「ホストトークン・復帰トークンは `makeHandlers` のクロージャ内 `Map` に
保持し、モジュールグローバルを避ける」について、保持の実装が移動している。**

3 個の可変 `Map`（`hostTokens` / `resumeTokens` / `roomPassphrases`）は
`apps/tasuki-sync/src/application/token-store.ts` の `createTokenStore()` へ切り出された。
同ファイル冒頭は「`handlers.ts` の `makeHandlers` が抱えていた 3 個の可変 `Map` …を、
ロジックを変えずに 1 モジュールへ切り出したもの（フェーズ 2・純粋な移動）」と記している。

**ただし決定が名指しした性質は、字義どおりの意味でも今なお満たされている。**
`createTokenStore()` は `apps/tasuki-sync/src/application/handlers.ts:143` で、
つまり `makeHandlers` の中で呼ばれ、**ハンドラインスタンスごとに 1 個生成される**。
同ファイル 140〜142 行のコメントも「ハンドラインスタンスごとに1個生成し、
モジュール共有を避けてテスト間汚染を防ぐ」と明記している。モジュールグローバルは無い。

変わったのは、`Map` を直接 3 個持つか `TokenStore` オブジェクト経由で持つかという
保持の形だけである。**本追記は、決定の文面が名指しする `Map` が別モジュールの
ファクトリへ移ったことを記録するものであり、決定を覆すものではない**
（`docs/adr/0002` の「ADR は追記のみ」）。

**改定（2026-09-06・#95）**: [#95](https://github.com/tomohiroJin/tasuki-tools/issues/95) で
役割（`host` / `editor` / `viewer`）とホストの概念を**廃止すると決定した**。決定した時点の
本 ADR 本文は「同一役割として扱う」「主催者が猶予 30 秒を超えて不在なら最古のオンライン
編集者へ自動委譲（FR-018）」と書いており、実施までのあいだはそれが現行の振る舞いであった。

復帰トークンによる同一参加者としての再接続は維持する。猶予 30 秒はドライバーの
繰り上げ（R2-1）にのみ残る。

廃止の決定そのものの記録は [`docs/adr/0011`](../../adr/0011-threat-model-and-data-classification.md)
決定2 の脅威表 S1・S9 と本改定である。廃止対象の一覧（`Role` 型・`permissions.ts`・
`participants.ts` の不変条件・`role.set`・`host.transfer`・poker の `isHost`）は
どちらの ADR も持たないため、[設計正本](../../superpowers/specs/2026-09-06-shared-identity-and-rooms-design.md) D5 が正本である。

**改定（2026-09-08・#95 S3 実施）**: 上の改定が定めた廃止を
[#244](https://github.com/tomohiroJin/tasuki-tools/issues/244) で実施した。本 ADR に関わる
範囲で実際に消えたものは次のとおりで、**本文の該当箇所はこの実施に合わせて直してある**。

- 本文「同一役割として扱う（FR-019）」の「同一役割」を落とした。`Role` 型と
  `Participant.role` が無くなり、区別される役割そのものが存在しない。
- 本文「主催者が猶予 30 秒を超えて不在なら最古のオンライン編集者へ自動委譲（FR-018）」を
  落とした。ホスト不在時の自動委譲（`transferHostBeforeRemoval`）と `Room.hostParticipantId` を
  削除しており、委譲する対象が無い。**猶予 30 秒はドライバーの繰り上げ（R2-1）に残っている**
  （`scheduleDriverAbsence`）。
- 本文「ホストトークン・復帰トークンは…」から「ホストトークン」を落とした。`hostToken` の
  発行と検証を削除したため、`createTokenStore()` が保持する `Map` は
  `resumeTokens` / `roomPassphrases` の 2 個である。これに伴い、上の
  追記（2026-08-17・#72 E1）が引用する `token-store.ts` 冒頭の「3 個の可変 `Map`」という
  文面も 2 個へ変わっている。**追記は #72 E1 時点の記録なので、引用はそのまま残す。**

**決定の骨格（揮発インメモリ・再起動安全・記録は端末側）は変えていない。**
参加者の同一性そのもの（`config.members` による名簿の一本化、`localStorage` への同一性の
保存）は S4a 以降の範囲であり、**まだ実施していない**。

**改定（2026-09-10・#95 S4a 実施）**: 直前の改定は「参加者の同一性そのもの（`config.members`
による名簿の一本化、`localStorage` への同一性の保存）は S4a 以降の範囲であり、まだ実施していない」
と書いた。2026-09-08 時点の記録としてその文はそのまま残すが、S4a
（[#245](https://github.com/tomohiroJin/tasuki-tools/issues/245)）で前半が動いたので現在地を足す。

- **名簿の一本化は S4a で行った。** ただし `config.members`（wire の `SessionConfig.members`）を
  名簿の実体にする形ではない。名簿は `@tasuki/room-core` の `Room` / `Participant` が持ち、
  timer と poker が 1 つの `RoomStore` を共有する。`config.members` は
  ローテーション順の表示名を映す wire の投影として残り、DTO 側で組み立てる。
- **`localStorage` への同一性の保存（D12）は依然として未実施**であり、S4b 以降の範囲である。
- **ルームが消える契機を 2 つに固定した**（アイドル回収と在室者 0 人になる退出。
  `apps/tasuki-sync/src/application/destroy-room.ts`）。poker が持っていた
  「最後の接続が切れた瞬間に破棄する」経路は撤去したので、**poker のルームも
  `ROOM_IDLE_TTL_MS` まで残る**。**決定の骨格（揮発インメモリ・再起動安全・記録は端末側）は
  変えていない** —— 再起動でルームが失われる点は poker でも同じである。

**改定（2026-09-22・#294 実施）**: 直前の改定は「`config.members` は ローテーション順の
表示名を映す wire の投影として**残り**、DTO 側で組み立てる」と書いた。2026-09-10 時点の
記録としてその文はそのまま残すが、[#294](https://github.com/tomohiroJin/tasuki-tools/issues/294)
で**その投影は wire から落ちた**ので現在地を足す。

- **表示名を映す wire の投影は `session.seats[].displayName` である**（#276 D2）。
  席は識別子を持つので、画面は添字ではなく識別子で照合できる。
- **`config.members` はもう存在しない。** wire の設定（`SessionConfig`）は
  サーバー側の `TimerConfig` と同じ形になった。解決は DTO 側で組み立てるという点は
  変わっていない（`apps/tasuki-sync/src/application/timer-snapshot-dto.ts` の
  `rotationDisplayNames` 1 つが席・交代の通知・サーバー側の完成記録へ配る）。
  > 改定: `rotationDisplayNames` は `apps/tasuki-sync/src/application/occupants.ts` へ移した。解決が 1 か所なのは同じ（2026-12-28・#856）
- **決定の骨格（揮発インメモリ・再起動安全・記録は端末側）は変えていない。**

**改定（2026-09-23・#250）**: 「改定（2026-09-10・#95 S4a 実施）」は「**`localStorage` への
同一性の保存（D12）は依然として未実施**であり、S4b 以降の範囲である」と書いた。2026-09-10 時点の
記録としてその文はそのまま残すが、[#246](https://github.com/tomohiroJin/tasuki-tools/issues/246)
（#95 S4b・2026-09-12）で**実施済み**なので現在地を足す。

- **復帰の組は端末の `localStorage` にルームコード別で保存する**（`tasuki:resume:<ルームコード>`）。
  読み書きは `@tasuki/sync-client` の `resume-identity.ts` 1 か所に集め、`saveResumeIdentity` を
  玄関・timer・poker の 3 つの画面が呼ぶ。
- **サーバー側の保持は変えていない。** 復帰トークンは引き続き `createTokenStore()` の中の `Map` にあり、
  再起動で失われる。端末に組が残っていても、再起動後のサーバーはそれを知らないので同一人物としては戻れない。
- **決定の骨格（揮発インメモリ・再起動安全・記録は端末側）は変えていない。**

## 追記（2026-11-20・#408） 完成記録の Markdown コピー

決定にある JSON 入出力は未実装。現行の完成記録は端末の IndexedDB に保存し、完了画面と履歴から Markdown で取り出せる。

表示名は [ADR-0011](../../adr/0011-threat-model-and-data-classification.md) の「個人に紐づく」データに当たる。
担当回数を参加者ごとに振り返れるよう、利用者が選んだ記録の表示名を Markdown に含める。コピーと手動選択は端末内で完結し、アプリはコピーした本文を外部サービスやログに送らない。貼り付け先は利用者が選ぶ。
