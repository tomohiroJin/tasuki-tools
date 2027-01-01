/**
 * メモの接続（`?tool=memo`）を実 WebSocket 越しに確かめる（#956）。
 *
 * 規則と返事は `memo-handlers.test.ts` が `handleMessage()` を直接呼んで見る。ここが見るのは配線 ——
 * 「`WsAdapter` → `memo-handlers` → 配信の宛先 → 実ソケット」がつながり、後から入った人にも一覧が届くか。
 */
import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import * as v from "valibot";
import { MemoAckFrameSchema, MemoFrameSchema } from "@tasuki/memo-core";
import {
  LiveSetupError,
  startLiveSyncServer,
  type LiveHubClient,
  type LiveMemoClient,
  type LiveSyncServer,
  type MemoReceived,
} from "./support/live-sync-server.js";

let server: LiveSyncServer;

beforeEach(() => {
  server = startLiveSyncServer();
});
afterEach(async () => {
  await server.close();
});

async function hubCreate(hub: LiveHubClient, displayName: string): Promise<string> {
  hub.send({ command: "room.create", roomName: "ルーム", displayName });
  const created = await hub.take((m) => m.type === "room.created", "room.created");
  if (created.type !== "room.created") throw new LiveSetupError("room.created ではない");
  await hub.take((m) => m.type === "topic", "作成直後の初期お題");
  return created.code;
}

const isMemo =
  (count: number) =>
  (m: MemoReceived): boolean =>
    m.type === "memo" && m.state.items.length === count;

async function memoJoin(client: LiveMemoClient, code: string, displayName: string): Promise<void> {
  client.send({ command: "room.join", code, displayName });
  const joined = await client.take((m) => m.type === "room.joined" || m.type === "error", "room.joined");
  if (joined.type !== "room.joined") throw new LiveSetupError(`room.join("${displayName}") が失敗した`);
}

describe("メモの接続（実 WebSocket）", () => {
  it("Given 2 人がメモを開く / When 双方が 1 件ずつ足す / Then 同じ並びが両方に届き、返事は送り主だけに届く。後から入った人にも一覧が届く", async () => {
    const hub = await server.connectHub("owner");
    const code = await hubCreate(hub, "あや");
    const aya = await server.connectMemo("aya");
    const ken = await server.connectMemo("ken");
    await memoJoin(aya, code, "いち");
    await memoJoin(ken, code, "けん");
    await aya.take(isMemo(0), "参加直後の空の一覧");
    await ken.take(isMemo(0), "参加直後の空の一覧");

    aya.send({ command: "memo.add", seq: 1, keyword: "認可", body: "確かめる" });
    await aya.take(isMemo(1), "1 件目（aya）");
    await ken.take(isMemo(1), "1 件目（ken）");
    const ack = await aya.take((m) => m.type === "memo.ack", "返事");
    expect(v.parse(MemoAckFrameSchema, ack)).toEqual({ type: "memo.ack", seq: 1, outcome: "added", id: "m-1" });

    ken.send({ command: "memo.add", seq: 1, keyword: "", body: "2 件目" });
    const toAya = await aya.take(isMemo(2), "2 件目（aya）");
    // ken への届き順は「一覧 → 返事」。ken の 1 件目の後に届く最初の返事は ken 自身の分
    const toKen = await ken.take(isMemo(2), "2 件目（ken）");
    const kenAck = await ken.take((m) => m.type === "memo.ack", "返事");
    expect(kenAck).toEqual({ type: "memo.ack", seq: 1, outcome: "added", id: "m-2" });
    const frame = v.parse(MemoFrameSchema, toAya);
    expect(frame).toEqual(v.parse(MemoFrameSchema, toKen));
    expect(frame.state.items.map((i) => [i.keyword, i.body, i.by])).toEqual([
      ["認可", "確かめる", "いち"],
      ["", "2 件目", "けん"],
    ]);

    const late = await server.connectMemo("late");
    await memoJoin(late, code, "おそい");
    await late.take(isMemo(2), "後から入った人の 1 通");
  });
});

describe("直す・消す・戻すと編集中の知らせ（実 WebSocket）", () => {
  const editorsAre =
    (expected: string) =>
    (m: MemoReceived): boolean =>
      m.type === "memo.editing" && JSON.stringify(m.editors.map((e) => e.name)) === expected;

  it("Given 片方が直している / When その接続が切れる / Then 相手の画面の印が下りる", async () => {
    const hub = await server.connectHub("owner");
    const code = await hubCreate(hub, "あや");
    const aya = await server.connectMemo("aya");
    const ken = await server.connectMemo("ken");
    await memoJoin(aya, code, "いち");
    await memoJoin(ken, code, "けん");
    aya.send({ command: "memo.add", seq: 1, keyword: "a", body: "" });
    await ken.take(isMemo(1), "1 件");

    aya.send({ command: "memo.editing", id: "m-1" });
    await ken.take(editorsAre('["いち"]'), "編集中");
    aya.close();
    await ken.take(editorsAre("[]"), "切断の後");
  });

  it("Given 2 人 / When 直して消して戻す / Then 両方の画面に順に反映され、返事は操作した人へ届く", async () => {
    const hub = await server.connectHub("owner");
    const code = await hubCreate(hub, "あや");
    const aya = await server.connectMemo("aya");
    const ken = await server.connectMemo("ken");
    await memoJoin(aya, code, "いち");
    await memoJoin(ken, code, "けん");
    aya.send({ command: "memo.add", seq: 1, keyword: "a", body: "" });
    await ken.take(isMemo(1), "1 件");
    const ack = async (client: typeof aya, seq: number) =>
      v.parse(MemoAckFrameSchema, await client.take((m) => m.type === "memo.ack" && m.seq === seq, `返事 ${seq}`)).outcome;

    ken.send({ command: "memo.edit", seq: 2, id: "m-1", keyword: "直した", body: "" });
    await aya.take((m) => m.type === "memo" && m.state.items[0]?.keyword === "直した", "直した一覧");
    expect(await ack(ken, 2)).toBe("saved");
    ken.send({ command: "memo.remove", seq: 3, id: "m-1" });
    await aya.take(isMemo(0), "消えた一覧");
    expect(await ack(ken, 3)).toBe("removed");
    ken.send({ command: "memo.restore", seq: 4, id: "m-1" });
    await aya.take(isMemo(1), "戻った一覧");
    expect(await ack(ken, 4)).toBe("restored");
  });
});

describe("動かす・並べ直す（実 WebSocket）", () => {
  it("Given 2 人 / When 片方が子にして並べ直す / Then 親子の形が両方に届き、相手には「だれが・何を」が届く", async () => {
    const hub = await server.connectHub("owner");
    const code = await hubCreate(hub, "あや");
    const aya = await server.connectMemo("aya");
    const ken = await server.connectMemo("ken");
    await memoJoin(aya, code, "いち");
    await memoJoin(ken, code, "けん");
    for (const [seq, keyword] of [["b"], ["c"], ["a"]].entries()) {
      aya.send({ command: "memo.add", seq, keyword: keyword[0]!, body: "" });
    }
    await ken.take(isMemo(3), "3 件");

    aya.send({ command: "memo.move", seq: 10, id: "m-2", parentId: "m-1", afterId: null, topicId: null });
    await ken.take((m) => m.type === "memo" && m.state.items.some((i) => i.parentId === "m-1"), "子にした一覧");
    expect(await ken.take((m) => m.type === "memo.notice", "動かした知らせ")).toEqual({ type: "memo.notice", name: "いち", action: "move" });
    aya.send({ command: "memo.sort", seq: 11, by: "keyword", topicId: null });
    const sorted = await ken.take((m) => m.type === "memo" && m.state.unsortable.length > 0, "並べ直した一覧");
    expect(v.parse(MemoFrameSchema, sorted).state.items.map((i) => i.keyword)).toEqual(["a", "b", "c"]);
    expect(await ken.take((m) => m.type === "memo.notice", "並べ直した知らせ")).toEqual({ type: "memo.notice", name: "いち", action: "keyword", topicId: null });
  });
});

describe("足すコマンドの枠（本番の組み立て）", () => {
  it("Given 止まっていた人 / When 続けて足す / Then 10 件まで通り、その後は 1 秒に 1 件だけ戻る", async () => {
    const hub = await server.connectHub("owner");
    const code = await hubCreate(hub, "あや");
    const aya = await server.connectMemo("aya");
    await memoJoin(aya, code, "いち");

    let seq = 0;
    const tryAdd = async (): Promise<string> => {
      const mine = ++seq;
      aya.send({ command: "memo.add", seq: mine, keyword: `K${mine}`, body: "" });
      const ack = await aya.take((m) => m.type === "memo.ack" && m.seq === mine, `返事 ${mine}`);
      return v.parse(MemoAckFrameSchema, ack).outcome;
    };
    const burst: string[] = [];
    for (let i = 0; i < 11; i += 1) burst.push(await tryAdd());
    expect(burst).toEqual([...Array<string>(10).fill("added"), "RATE_LIMITED"]);

    // 補充は 1 秒に 1 件。1.1 秒待つと 1 件だけ通る（速ければ 2 件目も通り、遅ければ 1 件目が通らない）
    await new Promise((resolve) => setTimeout(resolve, 1_100));
    expect([await tryAdd(), await tryAdd()]).toEqual(["added", "RATE_LIMITED"]);
  });
});

describe("お題の話題ごとの区切り（実 WebSocket）", () => {
  it("Given 話題に足したメモ / When お題の道具で話題を消す・全部消す / Then お題の後に、ルーム全体へ移った一覧と件数が届き、ログに字が出ない", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((level) => spyOn(console, level));
    try {
      const hub = await server.connectHub("owner");
      const code = await hubCreate(hub, "あや");
      const topic = await server.connectTopic("topic");
      topic.send({ command: "room.join", code, displayName: "けん" });
      await topic.take((m) => m.type === "room.joined", "お題に入る");
      topic.send({ command: "topic.list.add", titles: ["認証", "配布"] });
      await topic.take((m) => m.type === "topic" && m.state.list.items.length === 2, "2 つの話題");

      // 話題を足した後にメモを開いても、お題が届く
      const memo = await server.connectMemo("memo");
      const seen: string[] = [];
      memo.send({ command: "room.join", code, displayName: "いち" });
      await memo.take((m) => m.type === "topic" && m.state.list.items.length === 2, "参加の時のお題");
      await memo.take(isMemo(0), "参加の時の一覧");
      memo.send({ command: "memo.add", seq: 1, keyword: "ひみつの一", body: "x", topicId: "t-1" });
      memo.send({ command: "memo.add", seq: 2, keyword: "ひみつの二", body: "y", topicId: "t-2" });
      await memo.take(isMemo(2), "2 件");

      const topicsOf = (m: MemoReceived): string => (m.type === "memo" ? JSON.stringify(m.state.items.map((i) => i.topicId)) : "");
      const step = async (titles: number, expected: string): Promise<void> => {
        const next = await memo.take((m) => m.type === "topic" || m.type === "memo", "お題か一覧");
        seen.push(next.type);
        expect(next.type === "topic" && next.state.list.items.length).toBe(titles);
        await memo.take((m) => topicsOf(m) === expected, "移った一覧");
        expect(await memo.take((m) => m.type === "memo.released", "移った件数")).toEqual({ type: "memo.released", count: 1 });
      };
      topic.send({ command: "topic.list.remove", id: "t-1" });
      await step(1, '["t-2",null]');
      topic.send({ command: "topic.list.clear", ids: ["t-2"] });
      await step(0, "[null,null]");

      // 消えた話題を指した並べ直し・移動は、ルーム全体に触らない
      memo.send({ command: "memo.sort", seq: 3, by: "keyword", topicId: "t-1" });
      expect(await memo.take((m) => m.type === "memo.ack" && m.seq === 3, "並べ直しの返事")).toMatchObject({ outcome: "unchanged" });
      memo.send({ command: "memo.move", seq: 4, id: "m-2", parentId: null, afterId: null, topicId: "t-2" });
      expect(await memo.take((m) => m.type === "memo.ack" && m.seq === 4, "移動の返事")).toMatchObject({ outcome: "MEMO_GONE" });

      const logged = JSON.stringify(spies.flatMap((spy) => spy.mock.calls));
      expect(logged).not.toContain("ひみつ");
    } finally {
      for (const spy of spies) spy.mockRestore();
    }
  });
});

describe("持ち帰り（実 WebSocket・#956）", () => {
  type Frame = { type: string; result?: string; slot?: string; sections?: { tool: string; slot: string; markdown: string }[] };
  const typeIs =
    (type: string) =>
    (m: unknown): boolean =>
      (m as Frame).type === type;

  it("Given メモの接続 / When takeaway.put を送る / Then 受け取りは本人にだけ返り、玄関の箱にメモの節が入る。ログに中身が出ない", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((level) => spyOn(console, level));
    try {
      const hub = await server.connectHub("owner");
      const code = await hubCreate(hub, "あや");
      const aya = await server.connectMemo("aya");
      const ken = await server.connectMemo("ken");
      await memoJoin(aya, code, "いち");
      await memoJoin(ken, code, "けん");
      await ken.take(isMemo(0), "参加直後の空の一覧");

      const markdown = "## メモ\n\n- ひみつ … ないしょ";
      aya.sendRaw(JSON.stringify({ command: "takeaway.put", slot: "memo", markdown }));
      expect((await aya.take(typeIs("takeaway.receipt"), "受け取り")) as unknown).toEqual({
        type: "takeaway.receipt",
        slot: "memo",
        result: "stored",
      });
      const box = (await hub.take((m) => (m as Frame).type === "takeaway" && (m as Frame).sections?.length === 1, "1 節の箱")) as Frame;
      expect(box.sections?.map(({ tool, slot, markdown: body }) => [tool, slot, body])).toEqual([["memo", "memo", markdown]]);
      expect((ken.received as unknown[]).filter((m) => typeIs("takeaway")(m) || typeIs("takeaway.receipt")(m))).toEqual([]);
      expect(JSON.stringify(spies.flatMap((spy) => spy.mock.calls))).not.toContain("ひみつ");
    } finally {
      for (const spy of spies) spy.mockRestore();
    }
  });
});
