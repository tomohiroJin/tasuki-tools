/**
 * 持ち帰りの受け取り（`takeaway.receipt`・#741）の振り分け。timer の契約（`ServerMsgSchema`）より先に見分ける。
 */
import { describe, it, expect, vi } from "vitest";
import { dispatchServerMessage } from "../../src/sync/dispatch.js";

describe("持ち帰りの受け取りを振り分ける", () => {
  const receipt = { type: "takeaway.receipt", slot: "session", result: "stored" };

  it("Given 持ち帰りの受け取り / When 振り分ける / Then onTakeawayReceipt に中身が渡り、捨てたとは言わない", () => {
    const onTakeawayReceipt = vi.fn();
    const onInvalidFrame = vi.fn();
    dispatchServerMessage(JSON.stringify(receipt), { onTakeawayReceipt, onInvalidFrame });
    expect(onTakeawayReceipt).toHaveBeenCalledExactlyOnceWith(receipt);
    expect(onInvalidFrame).not.toHaveBeenCalled();
  });

  it("Given 持ち帰りの受け取り / When 振り分ける / Then timer の契約の処理（onRoom・onError）へは渡らない", () => {
    const onRoom = vi.fn();
    const onError = vi.fn();
    dispatchServerMessage(JSON.stringify(receipt), { onRoom, onError, onTakeawayReceipt: vi.fn() });
    expect(onRoom).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
  });

  it("Given 枠の無い受け取り（形が壊れた命令への返事） / When 振り分ける / Then 渡す", () => {
    const onTakeawayReceipt = vi.fn();
    dispatchServerMessage(JSON.stringify({ type: "takeaway.receipt", result: "invalid" }), { onTakeawayReceipt });
    expect(onTakeawayReceipt).toHaveBeenCalledExactlyOnceWith({ type: "takeaway.receipt", result: "invalid" });
  });

  it("Given 結果の無い受け取り / When 振り分ける / Then 渡さず、捨てたことを知らせる", () => {
    const onTakeawayReceipt = vi.fn();
    const onInvalidFrame = vi.fn();
    dispatchServerMessage(JSON.stringify({ type: "takeaway.receipt", slot: "session" }), { onTakeawayReceipt, onInvalidFrame });
    expect(onTakeawayReceipt).not.toHaveBeenCalled();
    expect(onInvalidFrame).toHaveBeenCalled();
  });
});
