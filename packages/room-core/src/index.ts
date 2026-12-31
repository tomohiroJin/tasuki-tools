/**
 * メンバーシップ文脈の公開契約（#95・`docs/adr/0017`）。
 *
 * ルーム・参加者・表示名を扱う。ツールのドメイン（timer-core / poker-core）は
 * この文脈に依存しない。ここへ依存してよいのはアプリ層だけである。
 *
 * S1 の時点では表示名の規約だけが住んでいた。ルームと参加者は #95 S4a（#245）で移した。
 */

// ./display-name
export {
  MAX_DISPLAY_NAME,
  MAX_NFKC_EXPANSION,
  normalizeDisplayName,
  nameSkeleton,
  rendersAsNothing,
  conflictsWithExisting,
} from "./display-name.js";

// ./participant-label —— 呼び分けの規則（#419・landing / timer-web / poker-web が共有する）
export {
  shortParticipantId,
  isAmbiguousName,
  participantLabel,
} from "./participant-label.js";
export type { LabelParticipant } from "./participant-label.js";

// ./passphrase —— 合言葉の長さの上限（#377）
export { MAX_PASSPHRASE, isPassphraseWithinLimit } from "./passphrase.js";

// ./room
export {
  findParticipant,
  findParticipantByConnId,
  addParticipant,
  removeParticipant,
  attachConnection,
  removeConnection,
  isPresentIn,
  presenceOf,
  connectionsIn,
  hasNoParticipants,
} from "./room.js";
// Participant / Room: 上の関数の引数・戻り値型。ParticipantId ほかは署名から到達する
export type { Participant, Room, ParticipantId, ConnId, RoomCode, ToolId } from "./room.js";

// ./departure —— 退出したことを玄関へ運ぶ言葉（#95 S5c・URL の上を通る）
export { DEPARTURE_PARAM, parseDepartureReason, departureNoticeFor } from "./departure.js";
export type { DepartureReason } from "./departure.js";

// ./room-route —— ルームの URL の解析と玄関への道（#470・agenda / checkin / roulette / topic が共有する）
export { parseRoomRoute, roomHubPath, RETURN_PARAM } from "./room-route.js";
export type { RoomRoute } from "./room-route.js";

// ./wire —— 選択画面（ハブ）との間の言葉（#95 S5a）
// 名簿そのもののスキーマは公開しない（`roster` メッセージとしてだけ運ばれる）。
export { HubCommandSchema, HubServerMsgSchema, isHubCommand } from "./wire.js";
export type { RosterParticipant, RosterRoom, HubCommand, HubServerMsg } from "./wire.js";
// 呼びかけ（#677）: ルームの全接続へ届く知らせ。各画面が自分の契約より先に見分ける。
export { MAX_CALL_TOOL_LENGTH, RoomCallFrameSchema } from "./wire.js";
export type { RoomCall, RoomCallFrame } from "./wire.js";

// ./room-note —— ルームの「いまどこ」の一行メモ（#941）。命令はハブと timer の接続だけが送る。
export {
  MAX_ROOM_NOTE_LENGTH,
  checkRoomNote,
  roomNoteSetCommand,
  RoomNoteSaveIdSchema,
  MAX_ROOM_NOTE_SAVE_ID,
  RoomNoteSetCommandSchema,
  RoomNoteFrameSchema,
  RoomNoteReceiptFrameSchema,
} from "./room-note.js";
export type {
  RoomNoteRejectReason,
  RoomNoteSetCommand,
  RoomNoteFrame,
  RoomNoteReceiptFrame,
} from "./room-note.js";

// ./takeaway —— 持ち帰り箱（#741）: 会で使った道具の結果をルームの揮発の箱へ入れ、玄関で 1 本にまとめる。
export {
  MAX_TAKEAWAY_SECTIONS,
  MAX_TAKEAWAY_TOTAL_LENGTH,
  putSection,
  removeSection,
  takeawayPutCommand,
  TakeawayPutCommandSchema,
  TakeawaySlotSchema,
  TakeawayFrameSchema,
  TakeawayReceiptFrameSchema,
} from "./takeaway.js";
export type {
  TakeawayBox,
  TakeawaySection,
  TakeawayPutCommand,
  TakeawayFrame,
  TakeawayReceiptFrame,
} from "./takeaway.js";
