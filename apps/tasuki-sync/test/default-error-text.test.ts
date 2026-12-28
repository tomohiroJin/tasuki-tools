/**
 * コードの分からないエラーに出す既定の文言を、どのツールでもそろえる（#378）。
 *
 * 同期の失敗の既定の文言は 3 か所に住む。core は `@tasuki/*` に依存しない（`docs/adr/0017`）ので
 * 1 つの定数を共有できない。ほかの道具は web-kit の 1 か所を使う（#856）。
 *
 * - timer: `packages/timer-core/src/error-messages.ts` の `DEFAULT_ERROR_MESSAGE`
 * - poker: `packages/poker-core/src/error-messages.ts` の `DEFAULT_ERROR_MESSAGE`
 * - ほかの道具: `packages/web-kit/src/sync/tool-room-sync-copy.ts` の `TOOL_ROOM_SYNC_TEXT.defaultError`
 *   （web-kit の `tests/tool-room-sync-copy.test.ts` が同じ文を固定）
 *
 * agenda の下書きの検査の既定（`apps/agenda-web/src/copy.ts`）も同じ字だが、同期の失敗の文ではないので別に持つ。
 *
 * かつて timer だけが「。」付きだった。句点なしにそろえたのは、当時のほかの 3 つと、
 * 接続層の文言（`connection-errors.ts`・#362）と E2E がすでに句点なしだったため。
 * 2 つの core を取り込めるのはここだけなので、core の 2 つはここで見る。
 */
import { describe, it, expect } from "bun:test";
import { DEFAULT_ERROR_MESSAGE as TIMER_DEFAULT } from "@tasuki/timer-core/error-messages";
import { DEFAULT_ERROR_MESSAGE as POKER_DEFAULT } from "@tasuki/poker-core";

const EXPECTED = "操作を完了できませんでした";

describe("既定のエラーの文言（#378）", () => {
  it("Given timer と poker の core / When 既定の文言を見る / Then どちらも句点なしの同じ文", () => {
    expect(TIMER_DEFAULT).toBe(EXPECTED);
    expect(POKER_DEFAULT).toBe(EXPECTED);
  });
});
