/**
 * ルームが消えるまでの時間（#738）。「データの行方」「使い方」のページに出す数字の正本。
 *
 * 同期サーバーの既定と食い違わないよう、`tests/site/room-lifetime-facts.test.ts` が
 * `apps/tasuki-sync/src/config.ts`・`create-sync-server.ts`・`deploy/timer/env.example` を字で読んで突き合わせる
 * （landing は tasuki-sync を import できない。層の向き）。
 */

/** 全員の接続が切れてから、ルームが消えるまでの分（`ROOM_IDLE_TTL_MS` の既定）。 */
export const ROOM_IDLE_MINUTES = 30;

/** 消えるかどうかを見回る間隔の分（`RECLAIM_SWEEP_MS`）。長くても `ROOM_IDLE_MINUTES` にこの分が足される。 */
export const RECLAIM_SWEEP_MINUTES = 1;
