/**
 * web の同期フックが共有する部品（#369）。**画面はここを直接読まない**（同期フックだけが読む。
 * 各アプリの `screens-do-not-import-sync-client` のテストが固定する。`docs/adr/0015`）。
 *
 * **`export *` を書かない**（`scripts/audit-public-surface.mjs`）。公開する記号はここに列挙する。
 */
export { retryNoticeLine, TOOL_ROOM_SYNC_TEXT } from './tool-room-sync-copy.js';
export { useJoinRetry, type JoinRetry, type JoinRetryTexts } from './use-join-retry.js';
export { useTakeawayPut, type TakeawayPut, type TakeawayPutOptions, type TakeawayReceiptView } from './use-takeaway-put.js';
export {
  useToolRoomSync,
  type ToolRoomDeparture,
  type ToolRoomFrameHandlers,
  type ToolRoomJoined,
  type ToolRoomSync,
  type ToolRoomSyncOptions,
  type ToolRoomView,
} from './use-tool-room-sync.js';
export { useRoomNoteSync, ROOM_NOTE_RECEIPT_TIMEOUT_MS, type RoomNoteSync, type RoomNoteSyncOptions } from './use-room-note.js';
