/**
 * `@tasuki/web-kit/room` —— ルームの画面向けの部品（#471・#463-C2）。画面から読んでよい（同期の入口 `./sync` とは別）。
 * sync-client は型（`import type`）だけを読む。ミニ表示のフック（`useMiniWindow`）は窓の API を `../device/mini-window.js` から読む（#736）。
 *
 * **`export *` を書かない**（`scripts/audit-public-surface.mjs`）。
 */
export { ClampedName } from './clamped-name.js';
export { isComposingEnter } from './composing-enter.js';
export { ConnectionBanner } from './connection-banner.js';
export { connectionNotice, connectionNoticeLine, type ConnectionNotice } from './connection-notice.js';
export { CUTIN_DURATION_MS, CutIn, type CutInCue, type CutInTone } from './cut-in.js';
export { InlineConfirm } from './inline-confirm.js';
export { LoadingView } from './loading-view.js';
export { ROOM_GATE_TEXT } from './room-gate-copy.js';
export { RoomCallNotice, type RoomCallNoticeProps } from './room-call-notice.js';
export type { RoomCallView } from './room-call-view.js';
export { RoomGoneView } from './room-gone-view.js';
export { RoomJoiningView, type RoomJoiningViewProps } from './room-joining-view.js';
export {
  TAKEAWAY_PUT_NOTE,
  TAKEAWAY_PUT_OPEN_LINK,
  TAKEAWAY_PUT_TEXT,
  TakeawayPutButton,
  type TakeawayPutButtonProps,
} from './takeaway-put-button.js';
export { TAKEAWAY_VIEW, choicePathFor, isTakeawayView, takeawayPathFor } from './takeaway-path.js';
export { isTopicListView, topicListPathFor } from './topic-list-path.js';
export type { TakeawayPort, TakeawayPutStatus } from './takeaway-view.js';
export { SITE_FOOTER_TEXT, SiteFooter, type SiteFooterProps } from './site-footer.js';
export {
  SITE_BACK_PARAM,
  SITE_PAGES,
  parseReturnTo,
  returnTargetOf,
  sitePageOf,
  withReturnTo,
  type SitePage,
  type SitePageId,
} from './site-pages.js';
export { TOOL_DESTINATIONS, toolDestination, type ToolDestination, type ToolDestinationId } from './tool-destinations.js';
export { useInlineConfirm } from './use-inline-confirm.js';
export { useMiniWindow, type MiniWindow, type MiniWindowOptions } from './use-mini-window.js';
export { useMediaQuery } from './use-media-query.js';
export { usePrefersReducedMotion } from './use-prefers-reduced-motion.js';
export { useRoomGate, type RoomGateOptions, type RoomGateStatus } from './use-room-gate.js';
export { useRoomNotePanel, type RoomNoteOptions, type RoomNoteView } from './room-note-panel.js';
export type { RoomNotePort, RoomNoteSave, RoomNoteSaveStatus } from './room-note-view.js';
