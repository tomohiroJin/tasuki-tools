/**
 * @tasuki/timer-core パッケージのエントリポイント
 *
 * **公開記号は明示列挙する。`export *` は使わない**（ADR-0016 決定 2 項目 2）。
 *
 * ## 何を載せるか（ADR-0016 追記 2026-09-01・#182 / #220）
 *
 * - **値**（関数・定数）は、このパッケージの外の製品コードが取り込むものだけを載せる。
 *   代わりの入口があるなら載せない。落としてもパッケージ内部の相対 import は
 *   変わらないので、振る舞いは変わらない。将来外から使いたくなったら 1 行足せばよい。
 * - **型**は、載せた値の**署名から到達できる**なら載せる。取り込まれていなくても
 *   契約の一部である —— `decide(…): Result<DomainEvent[], DomainError>` は型推論が
 *   効くので誰も `DomainError` を書かないが、注釈を書きたい利用者は名前を要求する。
 *   **下の型はすべてこの理由で残している**（署名から到達しなくなった型は落とす。
 *   2026-09-02 に定型のお題の型を、参照していた唯一の値を落としたときに落とした）。
 *
 * **値を落とすと、その値を型の位置で使う署名が書けなくなることがある。**
 * かつてのお題の検証関数は、失敗型が `v.ValiError<typeof （お題のスキーマ）>` だったので、
 * スキーマ（値）を落とすと外から名前で書けなくなり、型別名を与えて解いていた
 * （お題ごと #91 PR 3 で timer-core から撤去した）。**値を落とす前に、その値が型の位置に
 * 現れないか見ること。**
 *
 * 値の側は `scripts/audit-structure.mjs` の SC-039④ が見張る（型は数えない）。
 *
 * ## サブパス入口があるものは、ここに載せない（#220）
 *
 * このパッケージには `index.ts` のほかに**モジュール単位のサブパス入口**がある
 * （`@tasuki/timer-core/aggregate` など）。上限値の定数（`MAX_ROOM_NAME` など）と
 * `elapsedMs` `VALID_INTERVAL_MINUTES` は `apps/timer-web` が**このサブパスから**取り込んでおり、
 * index を通らない。**index の列挙が使われた根拠にならない**ので、2026-09-02 に
 * ここから落とした（利用側は無変更。SC-039④ の判定も同じ理由でサブパスを数えない）。
 *
 * **サブパスの解決の正本は `packages/timer-core/package.json` の `exports` である**（#592。
 * かつて `apps/timer-web` が持っていた vite/vitest の alias と、各 app の tsconfig の `paths` は消した）。
 * **`exports` に無いサブパスを import すると tsc・vite・vitest・bun のどれも落ちる**（tsc は TS2307）。
 * 新しいサブパスを使うときは `exports` に 1 行足すこと。層の向きの監査（`scripts/lib/layer-direction.mjs`）も、
 * `exports` に無い入口の参照を止める。
 *
 * 同じ理由で、テストだけが取り込む値も載せない（FR-090。テストからの参照は
 * 公開の根拠にしない）。`SYNC_ERROR_CODES` と `DEFAULT_ERROR_MESSAGE` は
 * `apps/tasuki-sync/test/error-code-coverage.test.ts` がサブパスから取り込む。
 */

// 集約・型（サーバー側）
export type {
  ServerClock,
  Aggregate,
  TimerConfig,
  TimerState,
  RotationEntry,
  RoomPhase,
  CompletionRecord,
  IntervalMinutes,
  BreakState,
  BreakMark,
  AgentWaitState,
  AgentWaitRecord,
  // #660: `TimerState.session.randomRotation` と `TimerConfig.rotationMode` から到達する
  RandomRotation,
  RotationMode,
} from "./aggregate.js";
export { secondsLeft, initialAggregate, rotationEntryId } from "./aggregate.js";
// wire の投影（クライアントへ送る形。ドメインの集約ではない・#95 S4a）
// Seat / SeatSkipReason は #276 D2 で追加。apps/timer-web と apps/tasuki-sync の両方が
// 取り込むため、サブパスではなく index に載せる（他の wire 型と同じ扱い）。
export type { Room, Participant, SessionConfig, Seat, SeatSkipReason } from "./wire.js";
export { ERROR_MESSAGES, displayMessageFor, errorMessageFor } from "./error-messages.js";
// イベント
export type {
  DomainEvent,
} from "./events.js";
// エラー
export type {
  EmptyName,
  DuplicateName,
  MemberLimitExceeded,
  BelowMinMembers,
  EmptyRotation,
  InvalidInterval,
  DomainError,
  ErrorCode,
} from "./errors.js";
// decide / evolve
export { decide } from "./decide.js";
export { evolve, advanceDriver } from "./evolve.js";
// スキーマ
export type { ServerMsg, Command } from "./schemas.js";
export { CommandSchema, ServerMsgSchema } from "./schemas.js";
// ⚠ お題（型・検証・定型の選択・プロンプトの組み立て）は #91 PR 3 で timer-core から
// 撤去した。お題はルームの共有資産になり、`@tasuki/topic-core` が持つ。
// 記録
export { buildCompletionRecord, createRecordIdGenerator, type RecordIdGenerator } from "./records.js";
export type { RemovalNotification } from "./removal-notification.js";
export { removalNotificationFor } from "./removal-notification.js";
// 休憩の設定（#402）。`isValidBreakPolicy` はパッケージの外で使わないので出さない（SC-039③）
export {
  BREAK_TRIGGERS,
  BREAK_MODES,
  BREAK_ELAPSED_MINUTES,
  BREAK_ROUNDS,
  DEFAULT_BREAK_EVERY,
  breakPolicyOf,
  isBreakDue,
  type BreakPolicy,
  type BreakTrigger,
  type BreakMode,
} from "./break-policy.js";
// 延長のルール（#742）。判定の本体（`decideExtend` など）は decide を通るので出さない
export {
  EXTENSION_KINDS,
  EXTENSION_MINUTES,
  EXTENSION_PER_TURN,
  EXTEND_WINDOW_SECONDS,
  OVERTIME_ALERT_SECONDS,
  DEFAULT_EXTENSION_POLICY,
  extensionPolicyOf,
  allowsExtend,
  allowsRestart,
  switchesAtTimeUp,
  overtimeSeconds,
  extendsLeftThisTurn,
  type ExtensionKind,
  type ExtensionPolicy,
  type ExtensionRecord,
  type ExtensionState,
  type ExtensionTally,
} from "./extension.js";
