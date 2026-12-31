/**
 * ドメインエラー定義
 * FR-010, FR-017
 */

/** メンバー名が空 */
export interface EmptyName {
  type: "EmptyName";
}

/** メンバー名が重複 */
export interface DuplicateName {
  type: "DuplicateName";
  name: string;
}

/** メンバー上限超過 */
export interface MemberLimitExceeded {
  type: "MemberLimitExceeded";
  limit: number;
}

/** 最小人数割れ */
export interface BelowMinMembers {
  type: "BelowMinMembers";
  min: number;
}

/**
 * 輪が空（#376）。空の輪では時計を走らせる操作（開始・再開・交代・やり直し）を拒む。
 * 通常の経路からは届かない（decide は最後の 1 人の member.remove を拒む）。
 */
export interface EmptyRotation {
  type: "EmptyRotation";
}

/** フェーズ競合 */
interface PhaseConflict {
  type: "PhaseConflict";
  currentPhase: string;
  requiredPhase: string;
}

/** 無効な交代間隔 */
export interface InvalidInterval {
  type: "InvalidInterval";
  value: number;
  allowed: number[];
}

/** 無効なインデックス */
interface InvalidIndex {
  type: "InvalidIndex";
  index: number;
  max: number;
}

// ⚠ かつてここには入力の配列長の上限超過を表すエラーがあった。
// 使っていたのは `problem.edit`（お題の要件の件数）だけで、#91 PR 3 でお題が
// timer-core から消えたときに発行元ごと落とした。

/** 休憩中（#402）。休憩中は時計を動かす操作（session.act の全種・driver.assign）と break.start を拒む */
export interface OnBreak {
  type: "OnBreak";
}

/** 休憩中ではない（#402）。break.end を拒む */
export interface NotOnBreak {
  type: "NotOnBreak";
}

/** エージェント待ちの間は時計を動かせない（#938） */
export interface AgentWaiting {
  type: "AgentWaiting";
}

/** 待っていないのに agentWait.end が届いた（#938） */
export interface NotAgentWaiting {
  type: "NotAgentWaiting";
}

/** 時間を足せないルール（禁止・交代を待つ）で session.extend が届いた（#742） */
export interface ExtensionNotAllowed {
  type: "ExtensionNotAllowed";
}

/** 上限つきルールで、この番の回数を使い切っている（#742） */
export interface ExtensionLimitReached {
  type: "ExtensionLimitReached";
}

/** session.extend が指す運転者が、いまの運転者と違う（番が変わった・行き違い。#742） */
export interface ExtensionTurnChanged {
  type: "ExtensionTurnChanged";
}

/** 時間リセット（RESTART）を許さないルール（禁止・上限つき）で届いた（#742） */
export interface RestartNotAllowed {
  type: "RestartNotAllowed";
}

/** ドメインエラーの合併型 */
export type DomainError =
  | EmptyName
  | DuplicateName
  | MemberLimitExceeded
  | BelowMinMembers
  | EmptyRotation
  | PhaseConflict
  | InvalidInterval
  | InvalidIndex
  | OnBreak
  | NotOnBreak
  | AgentWaiting
  | NotAgentWaiting
  | ExtensionNotAllowed
  | ExtensionLimitReached
  | ExtensionTurnChanged
  | RestartNotAllowed;

/**
 * **同期サーバー層（`apps/sync`）が固有に発行する失敗の種類**（FR-101）。
 *
 * ⚠ **値は wire に載る文字列そのものである。**変更・削除はクライアントの
 * `friendlyError(code)`（`ERROR_MESSAGES`）の引き当てを変えるため、挙動の変更にあたる。
 *
 * この一覧は `apps/sync/test/error-code-coverage.test.ts` が `apps/sync/src` を
 * 走査して集める 19 件を出発点にしている。走査は
 * `code: "..."` / `err("...")` という**リテラル**だけを拾うため、
 * 次の 4 件は走査に載らないが実際にはクライアントへ送られている
 * （`handlers.ts` が変数を経由して送るため正規表現に掛からない）。
 * 同テストの `EMITTED_VIA_VARIABLE` に明示的な集合として持たせ、走査結果へ合流させて
 * 検査対象に含めている:
 *
 * - `PASSPHRASE_REQUIRED` / `PASSPHRASE_MISMATCH`
 *   （変数 `code` へ代入してから送るため）
 * - `LEFT_ROOM` / `REMOVED_FROM_ROOM`
 *   （`removalNotificationFor()` が返す変数 `removalCode` を経由して送るため）
 *
 * `decide()` が返した `DomainError` の `type` も、そのまま `code` として送られる。
 * そちらは `ErrorCode` 側で合併している。
 *
 * 列挙を**値としても**持つのは、`apps/sync/test/error-code-coverage.test.ts` が
 * 「ソースに実在するコード」と「列挙」を突き合わせられるようにするためである
 * （型だけでは実行時に照合できず、列挙とソースの乖離を検出できない）。
 */
export const SYNC_ERROR_CODES = [
  // ─── 接続・プロトコル層（apps/sync/src/adapters/ws-adapter.ts）───
  "INTERNAL_ERROR",
  "INVALID_COMMAND",
  "INVALID_JSON",
  "MESSAGE_TOO_LARGE",
  // ─── ルームの入退室 ───
  "ROOM_LIMIT_EXCEEDED",
  "ROOM_NOT_FOUND",
  "NOT_IN_ROOM",
  "REMOVED_FROM_ROOM",
  "LEFT_ROOM",
  "PASSPHRASE_REQUIRED",
  "PASSPHRASE_MISMATCH",
  "RATE_LIMITED",
  // ─── 参加者 ───
  "PARTICIPANT_NOT_FOUND",
  // ⚠ PARTICIPANT_OFFLINE / CANNOT_CHANGE_HOST / LAST_MANAGER は
  // Issue #29（H2/H3）で全ての拒否箇所を操作ごとの新コードへ差し替え済みのため、
  // ここから削除した（もうどこからも返らない）。文言は error-messages.ts の
  // ERROR_MESSAGES に残してある（配備前から開かれた画面が旧サーバーの応答を
  // 受け取り得るため。FR-137・SC-047・詳細は同ファイルの該当コメント参照）。
  // ─── 指名（driver.assign） ───
  "DRIVER_ASSIGN_OFFLINE",
  "NOT_IN_ROTATION",
  // ─── 休憩と設定（#402） ───
  "NOT_IN_SESSION",
  "CONFIG_LOCKED_IN_SESSION",
  "BREAK_DISABLED",
  // ⚠ UNAUTHORIZED / HOST_TRANSFER_OFFLINE / CANNOT_CHANGE_HOST_ROLE / ALREADY_HOST /
  // LAST_MANAGER_LEAVE / LAST_MANAGER_DEMOTE は #95 S3（役割とホストの廃止）で
  // 発行元ごと消えたため、ここから削除した。可否判定・ホスト移譲・役割変更・
  // 「進行できる人が残る」不変条件のいずれも概念ごと無くなった。
  //
  // ⚠ この削除で、上の 3 件（PARTICIPANT_OFFLINE / CANNOT_CHANGE_HOST /
  // LAST_MANAGER）との対比は**過去の経緯の説明に変わった**。「それらは細分化であって
  // 廃止ではなかった」は #29 時点の事情としては正しいが、その細分化の後継は
  // いま全部消えている。3 件の文言が error-messages.ts に残る根拠は
  // FR-137・SC-047（#29 より前のサーバーの応答を引けること）だけであり、
  // 落とすかどうかの判断は同ファイルの該当コメントに預けてある。
  // なお #95 S3 は ServerMsg から必須フィールドも落としており、その非互換を
  // 受容した記録は error-messages.ts の「wire の後方互換について」にある。
  // ⚠ かつてここには「お題の委譲」の 2 件（委譲が使えない・投入が古い）と
  // 「AI 解錠」の 1 件（合言葉の不一致）があった。**#91 PR 3 で発行元ごと消えたため、
  // 見出しごと削除した。** 旧いサーバーの応答として届く経路も無い —— 新しい timer は
  // これらを起こすコマンド（`problem.request` / `problem.submit` / `ai.unlock`）を送らない。
  // そのため、上の PARTICIPANT_OFFLINE などと違って文言も error-messages.ts に残さない
  // （FR-137・SC-047 の「旧いサーバーの応答を引ける」の対象外である根拠）。
  // お題の AI 解錠は topic の文脈へ移り、合言葉の不一致のコードはいま
  // `@tasuki/topic-core` の `TOPIC_ERROR_CODES` と文言表が持つ（別の列挙・別の文言）。
  // ─── ルームへの参加 ───
  "JOIN_RATE_LIMITED",
  // ─── コマンドの解釈 ───
  "UNKNOWN_COMMAND",
] as const;

/**
 * 製品コードは `ErrorCode` だけを使うため、この別名は export しない
 * （`export` が不要な公開記号を増やさない・SC-039③）。
 */
type SyncErrorCode = (typeof SYNC_ERROR_CODES)[number];

/**
 * **クライアントへ送られ得る失敗の種類の列挙**（FR-101）。
 *
 * サーバー層固有のコード（`SyncErrorCode`）と、`decide()` が返した
 * `DomainError` の `type`（そのまま `code` として送られる）の合併である。
 *
 * ⚠ `ServerMsgSchema` の `code` は `nonEmptyString` のままにしてある。
 * スキーマを列挙へ狭めると**受信側の検証が変わり**、未知コードを弾くようになる
 * （＝挙動の変更）。ここは送信側を型で縛るための列挙であって、wire の制約ではない。
 */
export type ErrorCode = SyncErrorCode | DomainError["type"];
