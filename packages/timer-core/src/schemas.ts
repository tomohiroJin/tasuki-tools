/**
 * Valibot スキーマ（Command / ServerMsg / SessionConfig）
 * FR-021, FR-023, NFRセキュリティ(S3)
 */

import * as v from "valibot";
import {
  VALID_INTERVAL_MINUTES,
  ROTATION_MODES,
  MAX_ROOM_NAME,
  MAX_HANDOFF_NOTE,
  ROOM_PHASES,
  SESSION_ACTIONS,
} from "./aggregate.js";
import { BREAK_TRIGGERS, BREAK_MODES, isValidBreakPolicy } from "./break-policy.js";
import { EXTENSION_KINDS, isValidExtensionPolicy } from "./extension.js";
// ─── 共通 ───────────────────────────────────────────────────────────────────

const nonEmptyString = v.pipe(v.string(), v.minLength(1));
const participantId = nonEmptyString;

// 表示名は**この層では形だけを見る**（#95 S4b）。
//
// S4a まで、ここで正規化（`normalizeDisplayName`）と上限（正規化前後の二重）を
// 課していた。そのために `timer-core` が `@tasuki/room-core` を取り込んでいた ——
// 期限つきの一時依存として記録されていたものである（`docs/adr/0017` 決定 4）。
// **表示名の規約はメンバーシップ文脈のものなので、S4b で適用場所を境界の
// アプリケーション層（`apps/tasuki-sync/src/application/normalize-command-names.ts`）へ
// 移した。** 規約そのもの（正規則と上限）は `@tasuki/room-core` に住んでいる。
//
// **この変更で利用者が受け取るフレームは変わらない** —— 正規化の失敗は、ここで
// スキーマが落としていたときと同じ `INVALID_COMMAND`（同じ文言）で返る。
// 経路の検査は `apps/tasuki-sync/test/live-ws.display-name.test.ts`。
//
// ⚠ **ここに上限を書き戻さないこと。** 書き戻すと上限の正本が 2 つになり、
// `MAX_DISPLAY_NAME` を動かす段（S5b・#248 で poker の 24 と統合する）で片方が取り残される。
// 巨大入力そのものは接続層のフレーム上限（`maxMessageBytes`）が先に弾く。
const displayNameStr = v.string();
// パスフレーズも**この層では形だけを見る**（#377。上の表示名と同じ理由）。
//
// 上限（`MAX_PASSPHRASE`）は `@tasuki/room-core` に 1 つだけ置き、timer の入口では
// アプリケーション層（`apps/tasuki-sync/src/application/passphrase-rule.ts`）が当てる。
// timer の wire が合言葉を運ぶのは `room.join` だけである（設定の `room.passphrase.set` は #638 で玄関のコマンドへ移った）。
// かつてはここで 128 を掛けていたが、玄関の `room.join` は上限なしで、入口ごとに契約が
// 違っていた。`timer-core` は `@tasuki/*` に依存しない（`docs/adr/0017` 決定 4）ので、
// 正本を room-core に置くとここからは参照できない。超過は同じ `INVALID_COMMAND` で返る。
//
// ⚠ **ここに上限を書き戻さないこと。** 書き戻すと上限の正本が 2 つになる。
const passphraseStr = v.string();

// ─── SessionConfig スキーマ ─────────────────────────────────────────────────

// `SessionConfig` は**入ってくるコマンド（`room.create` / `config.set`）と
// 出ていく snapshot の両方**が通るスキーマである。
//
// ⚠ かつてここには `members`（ローテーション順の表示名）があった。**#294 で落とした。**
// 読み手は席（`session.seats`）へ移っている。落としたことで 2 つの効果がある ——
//
// 1. **入ってくる `members` はここで消える。** v.object の出力に未知のキーは残らない
//    （`test/schemas.test.ts` が固定している）。輪の出入りを表示名の配列から組み直す
//    経路は、境界で取り除くまでもなく通れない（D6b）
// 2. **出ていく空文字で snapshot 全体が落ちなくなった。** 要素が `nonEmptyString` だった
//    ため、名簿から引けない席の空文字が 1 つ載るだけで画面は全フレームを捨てていた
//    （`docs/adr/0005`）。席の `displayName` は #276 D2 で `v.string()` にしてある
//
// ⚠ 同じく `language` / `difficulty` とお題機能を使うかの切り替えも **#91 PR 3 で落とした**
// （お題はルームの共有資産 `@tasuki/topic-core` へ移った）。上の 1 と同じ理由で、
// 古い画面が `config.set` / `room.create` に載せて送ってきても出力に残らない。
// 必須だった 2 つを落としたので、**古い画面の `config.set` はそのまま受理される**
// （必須を足す向きではないので、窓 3 = 古い画面 × 新しいサーバーでも落ちない）。
// 休憩の条件（#402）。`every` の許される値は条件ごとに違うので、組み合わせで検証する。
// room.create は decide を通らない（`initial-timer-state.ts` が設定をそのまま持つ）ので、検証はここに置く。
const BreakPolicySchema = v.pipe(
  v.object({
    trigger: v.picklist(BREAK_TRIGGERS),
    every: v.pipe(v.number(), v.integer()),
    mode: v.picklist(BREAK_MODES),
  }),
  v.check(isValidBreakPolicy),
);

// 延長のルール（#742）。長さ・回数は型を問わず選択肢の中だけを許す（読まない型でも値の範囲は守る）。
// room.create は decide を通らないので、検証はここが唯一の境界になる。
const ExtensionPolicySchema = v.pipe(
  v.object({
    kind: v.picklist(EXTENSION_KINDS),
    minutes: v.pipe(v.number(), v.integer()),
    perTurn: v.pipe(v.number(), v.integer()),
  }),
  v.check(isValidExtensionPolicy),
);

const SessionConfigSchema = v.object({
  intervalMinutes: v.picklist(VALID_INTERVAL_MINUTES),
  navigatorEnabled: v.optional(v.boolean()),
  break: v.optional(BreakPolicySchema),
  assertiveSwitch: v.optional(v.boolean()),
  // 交代先の決め方（#660）。任意なので、古い画面の config.set・room.create はそのまま通る（省略は輪の順）。
  rotationMode: v.optional(v.picklist(ROTATION_MODES)),
  // 延長のルール（#742）。任意なので、古い画面の config.set・room.create はそのまま通る（省略は「自由」）。
  extension: v.optional(ExtensionPolicySchema),
});

// ─── Command スキーマ ────────────────────────────────────────────────────────

const RoomCreateCommand = v.object({
  command: v.literal("room.create"),
  displayName: displayNameStr,
  config: v.optional(SessionConfigSchema),
  // 任意のルーム名。コード生成のシードに使う（slug-接尾辞）。
  roomName: v.optional(v.pipe(v.string(), v.maxLength(MAX_ROOM_NAME))),
});

const RoomJoinCommand = v.object({
  command: v.literal("room.join"),
  code: nonEmptyString,
  displayName: displayNameStr,
  // ⚠ かつてここには AI の鍵を持つかの印（必須の boolean）があった。#91 PR 3 で落とした。
  // 古い画面はまだ載せて送ってくるが、v.object は未知のキーを出力に残さないので参加できる
  // （窓 3 = 古い画面 × 新しいサーバー。`apps/tasuki-sync/test/live-ws.room-ops.test.ts` が固定）。
  resumeToken: v.optional(v.string()),
  passphrase: v.optional(passphraseStr),
});

const ConfigSetCommand = v.object({
  command: v.literal("config.set"),
  config: v.partial(SessionConfigSchema),
});

const PhaseSetCommand = v.object({
  command: v.literal("phase.set"),
  phase: v.picklist(ROOM_PHASES),
});

// T057: 自ファイル内でのみ使われるため export を外した（FR-119③・SC-039）。
/**
 * セッション操作アクション（wire が受け付けるもの）。
 *
 * ドメインが扱う 5 つ（`SESSION_ACTIONS`）に、**受けるが扱わない** `COMPLETE`・`RESET` を足したもの。
 * 後ろの 2 つは同期サーバーの翻訳で落ち、UNKNOWN_COMMAND になる（#363。
 * `apps/tasuki-sync/test/build-domain-command.test.ts` が固定）。
 */
const SessionActionValues = [...SESSION_ACTIONS, "COMPLETE", "RESET"] as const;

const SessionActCommand = v.object({
  command: v.literal("session.act"),
  action: v.picklist(SessionActionValues),
});

const SessionCompleteCommand = v.object({
  command: v.literal("session.complete"),
});

const SessionResetCommand = v.object({
  command: v.literal("session.reset"),
});

const MemberAddCommand = v.object({
  command: v.literal("member.add"),
  // ローテーションは参加者IDで持つ（D6b）。名前で受けると同名の解決が曖昧になるため、
  // 発生源であるコマンドの時点で識別子にする。
  participantId,
});

const MemberRemoveCommand = v.object({
  command: v.literal("member.remove"),
  index: v.pipe(v.number(), v.integer(), v.minValue(0)),
});

const MemberMoveCommand = v.object({
  command: v.literal("member.move"),
  fromIndex: v.pipe(v.number(), v.integer(), v.minValue(0)),
  toIndex: v.pipe(v.number(), v.integer(), v.minValue(0)),
});

// 順列はサーバーが生成するため、wire コマンドにはフィールドを持たせない。
const MemberShuffleCommand = v.object({ command: v.literal("member.shuffle") });

const HandoffNoteSetCommand = v.object({
  command: v.literal("handoff.note.set"),
  text: v.pipe(v.string(), v.maxLength(MAX_HANDOFF_NOTE)),
});

const BreakStartCommand = v.object({
  command: v.literal("break.start"),
});

const BreakEndCommand = v.object({
  command: v.literal("break.end"),
});

// エージェント待ち（#938）。余分な項目は断る。古いサーバーは未知のコマンドとして INVALID_COMMAND で返す。
const AgentWaitStartCommand = v.strictObject({
  command: v.literal("agentWait.start"),
});

const AgentWaitEndCommand = v.strictObject({
  command: v.literal("agentWait.end"),
});

// ─── v2 新コマンド ────────────────────────────────────────────────────────────

const SessionAbortCommand = v.object({
  command: v.literal("session.abort"),
});

const ParticipantAddProxyCommand = v.object({
  command: v.literal("participant.addProxy"),
  participantId,
  displayName: displayNameStr,
});

const ParticipantRenameCommand = v.object({
  command: v.literal("participant.rename"),
  participantId,
  displayName: displayNameStr,
});

const ParticipantRemoveCommand = v.object({
  command: v.literal("participant.remove"),
  participantId,
});

const DriverSkipCommand = v.object({
  command: v.literal("driver.skip"),
  participantId,
});

const DriverResumeCommand = v.object({
  command: v.literal("driver.resume"),
  participantId,
});

const DriverAssignCommand = v.object({
  command: v.literal("driver.assign"),
  participantId,
});

// 時間を足す（#742）。driverId は足す番の運転者の席の識別子（押した人ではない）。
// 古いサーバーは未知のコマンドとして INVALID_COMMAND で返す（画面は古いサーバーには送らない）。
const SessionExtendCommand = v.object({
  command: v.literal("session.extend"),
  driverId: participantId,
});

const PresencePingCommand = v.object({
  command: v.literal("presence.ping"),
});

const TimePingCommand = v.object({
  command: v.literal("time.ping"),
  clientTime: v.number(),
});

/**
 * クライアント→サーバー コマンドの合併スキーマ。
 *
 * ⚠ かつてはお題のコマンド（`problem.request` / `problem.submit` / `problem.edit` /
 * `problem.mode.set` / `ai.unlock`）も並んでいた。**#91 PR 3 で落とした。** 古い画面が
 * 送ってきても、ここで `INVALID_COMMAND` になり状態は変わらない（接続も切れない。
 * `apps/tasuki-sync/test/live-ws.room-ops.test.ts` が固定）。
 */
export const CommandSchema = v.variant("command", [
  RoomCreateCommand,
  RoomJoinCommand,
  ConfigSetCommand,
  PhaseSetCommand,
  SessionActCommand,
  SessionCompleteCommand,
  SessionAbortCommand,
  SessionResetCommand,
  MemberAddCommand,
  MemberRemoveCommand,
  MemberMoveCommand,
  MemberShuffleCommand,
  HandoffNoteSetCommand,
  BreakStartCommand,
  BreakEndCommand,
  AgentWaitStartCommand,
  AgentWaitEndCommand,
  ParticipantAddProxyCommand,
  ParticipantRenameCommand,
  ParticipantRemoveCommand,
  DriverSkipCommand,
  DriverResumeCommand,
  DriverAssignCommand,
  SessionExtendCommand,
  PresencePingCommand,
  TimePingCommand,
]);

/** クライアント→サーバー コマンドの合併型（wire スキーマから導出。ServerMsg と対の型）。 */
export type Command = v.InferOutput<typeof CommandSchema>;

// T057: 自ファイル内でも使われていなかったため、export を外すだけでなく削除した
// （FR-119③・SC-039。`private` にしても未使用のままでは死んだ記号が残るだけのため）。

// ─── ServerMsg スキーマ ──────────────────────────────────────────────────────

// Room のスキーマ（Valibot で検証用）
// T057: 自ファイル内でのみ使われるため export を外した（FR-119③・SC-039）。
const ParticipantSchema = v.object({
  participantId,
  // ⚠ `connId` は #95 S4b で落とした（多接続では「接続 1 本」が嘘になる。`wire.ts` の注記）。
  displayName: nonEmptyString,
  presence: v.picklist(["online", "idle", "offline"]),
  joinedAt: v.number(),
  // v2 追加フィールド（任意化で後方互換）
  isPlaceholder: v.optional(v.boolean()),
  driverEligible: v.optional(v.boolean()),
});

// T057: 自ファイル内でのみ使われるため export を外した（FR-119③・SC-039）。
const ServerClockSchema = v.object({
  running: v.boolean(),
  intervalSeconds: v.number(),
  anchorServerTime: v.number(),
  secondsLeftAtAnchor: v.number(),
  accumulatedElapsedMs: v.number(),
  runningSince: v.nullable(v.number()),
  // #742: 「交代を待つ」で過ぎた時間の焼き付け。任意（古いサーバーの snapshot には無い。無ければ 0）。
  overtimeSecondsAtAnchor: v.optional(v.pipe(v.number(), v.minValue(0))),
});

// #276 D2: displayName に nonEmptyString を使わない。名簿から引けない席は
// 空文字になりうる（設計 §3.3 の縮退）ため、ここで弾くと名前が引けない席が
// あるだけで snapshot 全体が落ちてしまう。
const SeatSchema = v.object({
  id: nonEmptyString,
  displayName: v.string(),
  isProxy: v.boolean(),
  skipReason: v.nullable(v.picklist(["stood-down", "away", "disconnected"])),
});

// T057: 自ファイル内でのみ使われるため export を外した（FR-119③・SC-039）。
const SessionStateSchema = v.object({
  rotation: v.array(v.string()),
  currentIndex: v.pipe(v.number(), v.integer(), v.minValue(0)),
  isPaused: v.boolean(),
  driverCounts: v.array(v.pipe(v.number(), v.integer(), v.minValue(0))),
  totalSwitches: v.pipe(v.number(), v.integer(), v.minValue(0)),
  // #276 D7: 任意にしない。省略可にすると画面側にフォールバック経路が戻る。
  // **#294 で判断はより強くなった** —— 当時の補い元だった `config.members` は wire から
  // 落ちたので、席が欠けたときに「画面が推測する席」を組む材料はもう存在しない。
  // 任意にすると、席の無い snapshot で輪が丸ごと消えるか、推測の材料を**作り直す**ことになる。
  // 配布時の窓・後方互換の扱いは台帳を参照する
  // （`apps/tasuki-sync/src/application/timer-snapshot-dto.ts` の項目 7）。
  seats: v.array(SeatSchema),
  nextIndex: v.nullable(v.pipe(v.number(), v.integer(), v.minValue(0))),
  // #374: 直前に実際に運転した人の席。**わざと任意にしている**（上の `seats` と逆の判断）。
  // 画面が先に配られる窓で旧サーバーの snapshot を捨てないため。無ければ画面はナビを出さない
  // （席から推測する経路は作らない）。理由は `wire.ts` の `Room.session.previousDriverIndex`。
  previousDriverIndex: v.optional(v.nullable(v.pipe(v.number(), v.integer(), v.minValue(0)))),
  // #402: 休憩の状態。**任意にする**（`previousDriverIndex` と同じ判断。画面が先に配られる窓で
  // 旧サーバーの snapshot を捨てない）。無ければ画面は休憩中でないとみなす。
  // `suggestedAtSwitches` は「知らせるだけ」で知らせた交代の回数。帯はこれが totalSwitches と
  // 一致する間だけ出る（設計 §5.5）。基準（baseline）は画面が使わないので載せない。
  // `suggestedAtElapsedMs` は知らせた時点の稼働の累計（PR #416 の再レビュー）。1 人の輪などの現状維持の交代は
  // 回数を増やさないので、回数だけでは帯が消えず、2 回目の知らせも検知できない。**この項目も任意**（後から
  // 足したので、旧サーバーは載せない）。無ければ画面は帯を出さない。
  break: v.optional(
    v.object({
      since: v.nullable(v.number()),
      suggestedAtSwitches: v.nullable(v.pipe(v.number(), v.integer(), v.minValue(0))),
      suggestedAtElapsedMs: v.optional(v.nullable(v.pipe(v.number(), v.minValue(0)))),
    }),
  ),
  // #938: エージェント待ち。任意にする（古いサーバーの snapshot には無い。無ければ画面は待ちの操作を出さない）。
  agentWait: v.optional(
    v.object({
      since: v.nullable(v.number()),
      count: v.pipe(v.number(), v.integer(), v.minValue(0)),
      totalMs: v.pipe(v.number(), v.minValue(0)),
    }),
  ),
  // #742: 延長のルールの回数。**任意にする**（`break` と同じ判断。画面が先に配られる窓で旧サーバーの
  // snapshot を捨てない）。無ければ画面は、ルールの欄も時間を足す操作も出さない（旧サーバーは足せない）。
  // 方針は `config.extension` が運ぶ。ここは「この番の回数・秒」と「会の合計」だけ。
  extension: v.optional(
    v.object({
      usedThisTurn: v.pipe(v.number(), v.integer(), v.minValue(0)),
      secondsThisTurn: v.pipe(v.number(), v.integer(), v.minValue(0)),
      totalCount: v.pipe(v.number(), v.integer(), v.minValue(0)),
      totalSeconds: v.pipe(v.number(), v.integer(), v.minValue(0)),
    }),
  ),
});

// T057: 自ファイル内でのみ使われるため export を外した（FR-119③・SC-039）。
const CompletionRecordSchema = v.object({
  id: nonEmptyString,
  roomId: v.optional(v.string()),
  // お題なしで完了した記録は null（#91・spec T9）。**`nonEmptyString` にしない** ——
  // 1 件の値で snapshot 全体が落ちる型の欠陥は #276 D2 で直している。
  topicTitle: v.nullable(v.string()),
  elapsedSeconds: v.pipe(v.number(), v.minValue(0)),
  members: v.array(nonEmptyString),
  totalSwitches: v.pipe(v.number(), v.integer(), v.minValue(0)),
  completedAt: v.number(),
  driverCounts: v.optional(v.array(v.pipe(v.number(), v.integer(), v.minValue(0)))),
  rounds: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0))),
  // #742: 延長のルールと足した回数・時間。任意（古い記録・古いサーバーの記録には無い）。
  // `counts` は `members` と同じ順・同じ長さのはずだが、長さは境界で縛らない（1 件の欠陥で snapshot 全体を落とさない・#276 D2）。
  extension: v.optional(
    v.object({
      policy: ExtensionPolicySchema,
      counts: v.array(v.pipe(v.number(), v.integer(), v.minValue(0))),
      totalCount: v.pipe(v.number(), v.integer(), v.minValue(0)),
      totalSeconds: v.pipe(v.number(), v.minValue(0)),
      overtimeSeconds: v.pipe(v.number(), v.minValue(0)),
    }),
  ),
  // #938: エージェント待ちの回数と合計。任意（待たなかった会・古い記録には無い）。
  agentWait: v.optional(
    v.object({
      count: v.pipe(v.number(), v.integer(), v.minValue(0)),
      totalSeconds: v.pipe(v.number(), v.minValue(0)),
    }),
  ),
});

export const RoomSchema = v.object({
  code: nonEmptyString,
  createdAt: v.number(),
  config: SessionConfigSchema,
  session: SessionStateSchema,
  clock: ServerClockSchema,
  phase: v.picklist(ROOM_PHASES),
  participants: v.array(ParticipantSchema),
  sessionRecords: v.array(CompletionRecordSchema),
  handoffNote: v.string(),
  // #402 で状態は集約の `session.break` へ移った。この項目は `session.break.since !== null`
  // から導いて載せる。古い画面の `RoomSchema` が必須で読むので、wire からは消さない。
  onBreak: v.boolean(),
  // ⚠ かつてここに `passphraseProtected`（合言葉が付いているか）があった。**#638 で落とした。**
  // 合言葉の設定の口が玄関へ移り、「付いているか」の印は名簿（`@tasuki/room-core` の `RosterRoom`）が運ぶ。
  // 古いサーバーの snapshot がこの項目を載せていても、非 strict のスキーマが読み捨てる。
  // お題の 4 項目（`problem`・`problemMode`・`aiUnlocked`・`problemGeneration`）は
  // #91 PR 3 で落とした（`wire.ts` 末尾の注記）。**`problem` は必須だった**が、落とす向きなので
  // 旧いサーバーの snapshot（これらを載せている）は今までどおり通る。
  // `startedAt` は #95 S4a で落とした（読み手 0 件・書き手 0 件）。非 strict の
  // `v.object` なので、この項目を載せた古い snapshot も従来どおりパースできる。
});

const SnapshotMsg = v.object({
  type: v.literal("snapshot"),
  room: RoomSchema,
});

const ErrorMsg = v.object({
  type: v.literal("error"),
  code: nonEmptyString,
  message: v.string(),
});

const SignalSwitchMsg = v.object({
  type: v.literal("signal"),
  signal: v.literal("switch"),
  nextDriverName: v.string(),
});

const SignalCelebrationMsg = v.object({
  type: v.literal("signal"),
  signal: v.literal("celebration"),
});

/**
 * 破壊的操作の実行者を在室者全員へ伝えるシグナル（Issue #22・FR-077）。
 *
 * 開始後は主催者以外も退出・中断・リセット・完成を実行できるようになるため、
 * 「誰がやったか」が分からないと画面が突然変わった理由を追えない。
 * サーバーは意味（action と実行者）だけを運び、日本語の文言化は UI 側が行う。
 *
 * `participant-removed` の場合、退出させられた本人にはこのシグナルは届かない
 * （snapshot の配信対象から外れるため）。本人向けには専用の error を送る。
 */
const SignalNoticeMsg = v.object({
  type: v.literal("signal"),
  signal: v.literal("notice"),
  action: v.picklist([
    "participant-removed",
    "session-aborted",
    "session-reset",
    // 完成も確認を課す操作（FR-074b）なので、実行者を全員に伝える対象に含める。
    "session-completed",
    // 休憩の開始・終了（#402）。誰でも押せて全員の画面が変わるので、誰が押したかを伝える。
    // 古い画面はこの notice を契約違反として捨てるが、signal なので画面は古くならない
    // （`stale-frame.ts`）。
    "break-started",
    "break-ended",
  ]),
  /** 実行者の表示名 */
  actorName: nonEmptyString,
  /**
   * 実行者の識別子。表示名と併せて送る。
   * 二重参加の幽霊は本人と同じ表示名を持つため、表示名だけでは
   * 「A さんが A さんを退出させました」となり本 Issue の主要シナリオで判別できない。
   */
  actorParticipantId: participantId,
  /** 対象の表示名（participant-removed のときのみ） */
  targetName: v.optional(v.string()),
  /** 対象の識別子（participant-removed のときのみ） */
  targetParticipantId: v.optional(v.string()),
});

const TimePongMsg = v.object({
  type: v.literal("time.pong"),
  serverTime: v.number(),
});

const RoomCreatedMsg = v.object({
  type: v.literal("room.created"),
  code: nonEmptyString,
  resumeToken: nonEmptyString,
  participantId,
});

const RoomJoinedMsg = v.object({
  type: v.literal("room.joined"),
  resumeToken: nonEmptyString,
  participantId,
});

/** サーバー→クライアント メッセージの合併スキーマ */
export const ServerMsgSchema = v.variant("type", [
  SnapshotMsg,
  ErrorMsg,
  SignalSwitchMsg,
  SignalCelebrationMsg,
  SignalNoticeMsg,
  TimePongMsg,
  RoomCreatedMsg,
  RoomJoinedMsg,
]);

export type ServerMsg = v.InferOutput<typeof ServerMsgSchema>;
