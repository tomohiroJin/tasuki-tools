/**
 * 受け口（`ws/tool-channel.ts`）の前段 `claim`（#741）。
 *
 * 持ち帰りの `takeaway.put` は、全道具の受け口で**大きさの上限の後・解析の前**に見分ける。真なら渡す先へ渡さない
 * （道具のスキーマに足さない）。偽なら今までどおり解析して渡す。接続層はコマンドを解析せず、呼ぶだけ。
 */
import { describe, expect, it } from "bun:test";
import { ok, err } from "neverthrow";
import type { Socket } from "../../src/adapters/ws/connection-data.js";
import { createPokerChannel, createTextChannel, type PokerMessageHandlers } from "../../src/adapters/ws/tool-channel.js";
import { createLogger } from "../../src/application/log/logger.js";

const logger = createLogger(() => {});

function fakeSocket(protocol: string): { ws: Socket; sent: string[] } {
  const sent: string[] = [];
  const ws = {
    data: { connId: "conn-1", protocol, origin: "", clientKey: null, rateKey: "", participantId: null, roomId: null },
    readyState: 1,
    send: (data: string) => sent.push(data),
  } as unknown as Socket;
  return { ws, sent };
}

function textChannel(claim?: (connId: string, text: string) => boolean) {
  const delivered: string[] = [];
  const parsed: string[] = [];
  const channel = createTextChannel<string, { type: "error"; code: string }>({
    maxMessageBytes: 100,
    logger,
    protocol: "topic",
    parse: (text) => {
      parsed.push(text);
      return text === "bad" ? err({ type: "error", code: "INVALID_JSON" }) : ok(text);
    },
    deliver: async (_connId, payload) => {
      delivered.push(payload);
    },
    tooLargeFrame: { type: "error", code: "MESSAGE_TOO_LARGE" },
    internalErrorFrame: { type: "error", code: "INTERNAL_ERROR" },
    ...(claim === undefined ? {} : { claim }),
  });
  return { channel, delivered, parsed };
}

describe("createTextChannel の claim", () => {
  it("Given claim が真を返す / When 1 通受ける / Then 解析せず 渡す先を呼ばない", () => {
    const { channel, delivered, parsed } = textChannel(() => true);
    const { ws, sent } = fakeSocket("topic");

    channel.receive(ws, "hello", 5);

    expect(parsed).toEqual([]);
    expect(delivered).toEqual([]);
    expect(sent).toEqual([]);
  });

  it("Given claim が偽を返す / When 1 通受ける / Then 今までどおり解析して渡す", async () => {
    const { channel, delivered, parsed } = textChannel(() => false);
    const { ws } = fakeSocket("topic");

    channel.receive(ws, "hello", 5);
    await Promise.resolve();

    expect(parsed).toEqual(["hello"]);
    expect(delivered).toEqual(["hello"]);
  });

  it("Given claim が偽を返す / When 解析に落ちる本文を受ける / Then 今までどおり解析のエラーを返す", () => {
    const { channel } = textChannel(() => false);
    const { ws, sent } = fakeSocket("topic");

    channel.receive(ws, "bad", 3);

    expect(sent).toEqual([JSON.stringify({ type: "error", code: "INVALID_JSON" })]);
  });

  it("Given claim を持たない受け口 / When 1 通受ける / Then 今までどおり渡す", async () => {
    const { channel, delivered } = textChannel();
    const { ws } = fakeSocket("topic");

    channel.receive(ws, "hello", 5);
    await Promise.resolve();

    expect(delivered).toEqual(["hello"]);
  });

  it("Given 大きさの上限を超える / When 受ける / Then claim を呼ばずに超過を返す", () => {
    let claims = 0;
    const { channel } = textChannel(() => {
      claims += 1;
      return true;
    });
    const { ws, sent } = fakeSocket("topic");

    channel.receive(ws, "x".repeat(101), 101);

    expect(claims).toBe(0);
    expect(sent).toEqual([JSON.stringify({ type: "error", code: "MESSAGE_TOO_LARGE" })]);
  });

  it("Given claim に本文と接続 ID を渡す / When 受ける / Then 接続 ID と本文がそのまま届く", () => {
    const seen: [string, string][] = [];
    const { channel } = textChannel((connId, text) => {
      seen.push([connId, text]);
      return true;
    });
    const { ws } = fakeSocket("topic");

    channel.receive(ws, "payload", 7);

    expect(seen).toEqual([["conn-1", "payload"]]);
  });

  it("Given claim が例外を投げる / When 受ける / Then 内部エラーを返し 渡す先は呼ばない（例外を隔離する）", () => {
    const { channel, delivered } = textChannel(() => {
      throw new Error("boom");
    });
    const { ws, sent } = fakeSocket("topic");

    expect(() => channel.receive(ws, "hello", 5)).not.toThrow();

    expect(delivered).toEqual([]);
    expect(sent).toEqual([JSON.stringify({ type: "error", code: "INTERNAL_ERROR" })]);
  });
});

describe("createPokerChannel の claim", () => {
  function pokerChannel(claim?: (connId: string, text: string) => boolean) {
    const calls: string[] = [];
    const handlers: PokerMessageHandlers = {
      dispatch: () => {
        calls.push("dispatch");
      },
      detachFromCurrentRoom: () => {},
      sendError: (_ws, code) => {
        calls.push(`sendError:${code}`);
      },
    };
    return { channel: createPokerChannel(handlers, 100, logger, claim), calls };
  }

  it("Given claim が真を返す / When 1 通受ける / Then 解析も渡す先も呼ばない", () => {
    const { channel, calls } = pokerChannel(() => true);
    const { ws } = fakeSocket("poker");

    channel.receive(ws, "not json", 8);

    expect(calls).toEqual([]);
  });

  it("Given claim が偽を返す / When 解析に落ちる本文を受ける / Then 今までどおり poker の解析のエラーを返す", () => {
    const { channel, calls } = pokerChannel(() => false);
    const { ws } = fakeSocket("poker");

    channel.receive(ws, "not json", 8);

    expect(calls).toHaveLength(1);
    expect(calls[0]).toStartWith("sendError:");
  });

  it("Given 大きさの上限を超える / When 受ける / Then claim を呼ばずに message-too-large を返す", () => {
    let claims = 0;
    const { channel, calls } = pokerChannel(() => {
      claims += 1;
      return true;
    });
    const { ws } = fakeSocket("poker");

    channel.receive(ws, "x".repeat(101), 101);

    expect(claims).toBe(0);
    expect(calls).toEqual(["sendError:message-too-large"]);
  });
});
