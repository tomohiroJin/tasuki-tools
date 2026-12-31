import * as v from "valibot";
import { describe, expect, it } from "vitest";
import {
  addMemo,
  INITIAL_MEMO_STATE,
  MAX_BODY_LENGTH,
  MAX_KEYWORD_LENGTH,
  MEMO_ACK_OUTCOMES,
  MEMO_DOMAIN_ERROR_CODES,
  MemoAckFrameSchema,
  MemoCommandSchema,
  MemoFrameSchema,
  toView,
} from "../src/index.js";

const ok = (schema: Parameters<typeof v.safeParse>[0], x: unknown) => v.safeParse(schema, x).success;
const add = (over: Record<string, unknown> = {}) => ({ command: "memo.add", seq: 1, keyword: "k", body: "b", ...over });

describe("memo.add の境界", () => {
  it("Given 正しい形 / When 検める / Then 通る", () => {
    expect(ok(MemoCommandSchema, add())).toBe(true);
  });

  it("Given 余計な項目（名前や時刻） / When 検める / Then 拒む", () => {
    expect(ok(MemoCommandSchema, add({ by: "なりすまし" }))).toBe(false);
    expect(ok(MemoCommandSchema, add({ at: 1 }))).toBe(false);
  });

  it("Given 通し番号が無い・整数でない・負 / When 検める / Then 拒む", () => {
    expect(ok(MemoCommandSchema, add({ seq: undefined }))).toBe(false);
    expect(ok(MemoCommandSchema, add({ seq: 1.5 }))).toBe(false);
    expect(ok(MemoCommandSchema, add({ seq: -1 }))).toBe(false);
  });

  it("Given ドメインの上限を少し超える字 / When 検める / Then 境界は通す（ドメインが理由を返せる）", () => {
    expect(ok(MemoCommandSchema, add({ keyword: "a".repeat(MAX_KEYWORD_LENGTH + 1) }))).toBe(true);
    expect(ok(MemoCommandSchema, add({ body: "a".repeat(MAX_BODY_LENGTH + 1) }))).toBe(true);
  });

  it("Given 上限の 2 倍を超える字 / When 検める / Then 境界で落とす", () => {
    expect(ok(MemoCommandSchema, add({ keyword: "a".repeat(MAX_KEYWORD_LENGTH * 2 + 1) }))).toBe(false);
    expect(ok(MemoCommandSchema, add({ body: "a".repeat(MAX_BODY_LENGTH * 2 + 1) }))).toBe(false);
  });
});

describe("受けるフレーム", () => {
  it("Given 状態の投影 / When 次の番号の有無を見る / Then wire には 1 件の列だけが載り、境界を通る", () => {
    const state = addMemo(INITIAL_MEMO_STATE, { keyword: "k", body: "b", at: 1, by: "あや" })._unsafeUnwrap();
    const view = toView(state);
    expect(Object.keys(view)).toEqual(["items"]);
    expect(ok(MemoFrameSchema, { type: "memo", state: view })).toBe(true);
  });

  it("Given 返事の種類 / When 検める / Then added・断った理由のコードはすべて通り、知らない種類は拒む", () => {
    expect(ok(MemoAckFrameSchema, { type: "memo.ack", seq: 3, outcome: "added", id: "m-1" })).toBe(true);
    for (const outcome of [...MEMO_DOMAIN_ERROR_CODES, "RATE_LIMITED", "NOT_IN_ROOM"]) {
      expect(ok(MemoAckFrameSchema, { type: "memo.ack", seq: 3, outcome })).toBe(true);
    }
    expect(MEMO_ACK_OUTCOMES).toHaveLength(MEMO_DOMAIN_ERROR_CODES.length + 3);
    expect(ok(MemoAckFrameSchema, { type: "memo.ack", seq: 3, outcome: "???" })).toBe(false);
  });

  it("Given 足せた返事と断った返事 / When 読む / Then 足した 1 件の id は足せた返事だけが持つ", () => {
    expect(ok(MemoAckFrameSchema, { type: "memo.ack", seq: 3, outcome: "added" })).toBe(false);
    const rejected = v.parse(MemoAckFrameSchema, { type: "memo.ack", seq: 3, outcome: "MEMO_FULL", id: "m-1" });
    expect(rejected).toEqual({ type: "memo.ack", seq: 3, outcome: "MEMO_FULL" });
  });
});
