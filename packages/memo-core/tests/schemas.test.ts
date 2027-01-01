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
  MemoEditingFrameSchema,
  MemoFrameSchema,
  MemoNoticeFrameSchema,
  MemoReleasedFrameSchema,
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

describe("直す・消す・戻す・編集中の境界", () => {
  const edit = { command: "memo.edit", seq: 1, id: "m-1", keyword: "k", body: "b" };
  const remove = { command: "memo.remove", seq: 1, id: "m-1" };
  const restore = { command: "memo.restore", seq: 1, id: "m-1" };
  const editing = { command: "memo.editing", id: "m-1" };

  it.each([edit, remove, restore, editing, { command: "memo.editing", id: null }])("Given 正しい形（%j） / When 検める / Then 通る", (command) => {
    expect(ok(MemoCommandSchema, command)).toBe(true);
  });

  it.each([edit, remove, restore, editing])("Given 余計な項目（%j に足す） / When 検める / Then 拒む", (command) => {
    expect(ok(MemoCommandSchema, { ...command, by: "なりすまし" })).toBe(false);
  });

  it.each([edit, remove, restore, editing])("Given 長すぎる id（%j） / When 検める / Then 拒む", (command) => {
    expect(ok(MemoCommandSchema, { ...command, id: `m-${"1".repeat(40)}` })).toBe(false);
  });

  it("Given 直すの字が境界の上限を超える / When 検める / Then 拒む", () => {
    expect(ok(MemoCommandSchema, { ...edit, keyword: "a".repeat(MAX_KEYWORD_LENGTH * 2 + 1) })).toBe(false);
    expect(ok(MemoCommandSchema, { ...edit, body: "a".repeat(MAX_BODY_LENGTH * 2 + 1) })).toBe(false);
  });

  it.each(["saved", "removed", "restored", "moved", "sorted", "unsorted", "unchanged"])("Given 返事 %s / When 読む / Then 通る", (outcome) => {
    expect(ok(MemoAckFrameSchema, { type: "memo.ack", seq: 1, outcome })).toBe(true);
  });

  it("Given 編集中のフレーム / When 読む / Then 1 件の id と表示名の組だけを持つ", () => {
    const parsed = v.parse(MemoEditingFrameSchema, { type: "memo.editing", editors: [{ id: "m-1", name: "あや", participantId: "p1" }] });
    expect(parsed).toEqual({ type: "memo.editing", editors: [{ id: "m-1", name: "あや" }] });
  });
});

describe("動かす・並べ直す・戻すの境界", () => {
  const move = { command: "memo.move", seq: 1, id: "m-1", parentId: null, afterId: "m-2", topicId: null };
  const sort = { command: "memo.sort", seq: 1, by: "keyword", topicId: "t-1" };
  const unsort = { command: "memo.unsort", seq: 1, topicId: null };

  it.each([move, { ...move, parentId: "m-3", afterId: null }, sort, { ...sort, by: "time" }, unsort, add({ parentId: "m-1" }), add({ parentId: null })])(
    "Given 正しい形（%j） / When 検める / Then 通る",
    (command) => {
      expect(ok(MemoCommandSchema, command)).toBe(true);
    },
  );

  it.each([move, sort, unsort])("Given 余計な項目（%j に足す） / When 検める / Then 拒む", (command) => {
    expect(ok(MemoCommandSchema, { ...command, by2: "x" })).toBe(false);
    expect(ok(MemoCommandSchema, { ...command, seq: undefined })).toBe(false);
  });

  it("Given 親か後ろの指定が無い・長すぎる id・知らない順 / When 検める / Then 拒む", () => {
    expect(ok(MemoCommandSchema, { ...move, parentId: undefined })).toBe(false);
    expect(ok(MemoCommandSchema, { ...move, afterId: undefined })).toBe(false);
    for (const key of ["id", "parentId", "afterId"]) expect(ok(MemoCommandSchema, { ...move, [key]: `m-${"1".repeat(40)}` })).toBe(false);
    expect(ok(MemoCommandSchema, add({ parentId: `m-${"1".repeat(40)}` }))).toBe(false);
    expect(ok(MemoCommandSchema, { ...sort, by: "name" })).toBe(false);
  });

  it("Given 知らせ / When 読む / Then 名前と操作だけを持つ（参加者 ID は落ちる）", () => {
    for (const action of ["move", "time", "keyword", "unsort"]) {
      expect(ok(MemoNoticeFrameSchema, { type: "memo.notice", name: "あや", action })).toBe(true);
    }
    expect(v.parse(MemoNoticeFrameSchema, { type: "memo.notice", name: "あや", action: "move", participantId: "p1" })).toEqual({
      type: "memo.notice",
      name: "あや",
      action: "move",
    });
    expect(ok(MemoNoticeFrameSchema, { type: "memo.notice", name: "あや", action: "???" })).toBe(false);
  });
});

describe("受けるフレーム", () => {
  it("Given 状態の投影 / When 次の番号の有無を見る / Then wire には 1 件の列だけが載り、境界を通る", () => {
    const state = addMemo(INITIAL_MEMO_STATE, { keyword: "k", body: "b", at: 1, by: "あや" })._unsafeUnwrap();
    const view = toView(state);
    expect(Object.keys(view)).toEqual(["items", "unsortable"]);
    expect(ok(MemoFrameSchema, { type: "memo", state: view })).toBe(true);
  });

  it("Given 返事の種類 / When 検める / Then added・断った理由のコードはすべて通り、知らない種類は拒む", () => {
    expect(ok(MemoAckFrameSchema, { type: "memo.ack", seq: 3, outcome: "added", id: "m-1" })).toBe(true);
    for (const outcome of [...MEMO_DOMAIN_ERROR_CODES, "RATE_LIMITED", "NOT_IN_ROOM"]) {
      expect(ok(MemoAckFrameSchema, { type: "memo.ack", seq: 3, outcome })).toBe(true);
    }
    expect(MEMO_ACK_OUTCOMES).toHaveLength(MEMO_DOMAIN_ERROR_CODES.length + 10);
    expect(ok(MemoAckFrameSchema, { type: "memo.ack", seq: 3, outcome: "???" })).toBe(false);
  });

  it("Given 足せた返事と断った返事 / When 読む / Then 足した 1 件の id は足せた返事だけが持つ", () => {
    expect(ok(MemoAckFrameSchema, { type: "memo.ack", seq: 3, outcome: "added" })).toBe(false);
    const rejected = v.parse(MemoAckFrameSchema, { type: "memo.ack", seq: 3, outcome: "MEMO_FULL", id: "m-1" });
    expect(rejected).toEqual({ type: "memo.ack", seq: 3, outcome: "MEMO_FULL" });
  });
});

describe("話題の区切りの境界", () => {
  const move = { command: "memo.move", seq: 1, id: "m-1", parentId: null, afterId: null, topicId: "t-1" };
  const sort = { command: "memo.sort", seq: 1, by: "time", topicId: null };
  const unsort = { command: "memo.unsort", seq: 1, topicId: "t-1" };

  it("Given 足すの区切り / When 検める / Then 省いても null でも字でも通る", () => {
    for (const over of [{}, { topicId: null }, { topicId: "t-1" }]) expect(ok(MemoCommandSchema, add(over))).toBe(true);
  });

  it.each([move, sort, unsort])("Given 区切りの指定が無い・長すぎる（%j） / When 検める / Then 拒む", (command) => {
    expect(ok(MemoCommandSchema, command)).toBe(true);
    expect(ok(MemoCommandSchema, { ...command, topicId: undefined })).toBe(false);
    expect(ok(MemoCommandSchema, { ...command, topicId: `t-${"1".repeat(40)}` })).toBe(false);
    expect(ok(MemoCommandSchema, add({ topicId: `t-${"1".repeat(40)}` }))).toBe(false);
  });

  it("Given 移った件数の知らせ / When 読む / Then 件数だけを持ち、0 は知らせではない", () => {
    expect(v.parse(MemoReleasedFrameSchema, { type: "memo.released", count: 2, name: "あや" })).toEqual({
      type: "memo.released",
      count: 2,
    });
    expect(ok(MemoReleasedFrameSchema, { type: "memo.released", count: 0 })).toBe(false);
  });
});
