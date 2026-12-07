/**
 * 持ち帰り箱（#741）を実 WebSocket 越しに確かめる。
 *
 * 単体のテスト（`takeaway-handlers.test.ts`・`hub-takeaway.test.ts`・`ws/tool-channel.test.ts`）は規則と受け口を見る。
 * ここは「**道具の受け口（timer・poker・お題）→ 前段 claim → 持ち帰りの処理 → 送る口 → 実ソケット**」の配線が繋がっていること、
 * 特に次を見る。
 *
 * - 受け取りの返事は**送った接続にだけ**、箱の中身は**ハブの接続すべて**へ届く（道具の接続には届かない）
 * - **timer と poker の受け口にも前段が付いている**（形の違う受け口なので個別に配られる）
 * - **ハブの受け口には前段が付いていない**（ハブから `takeaway.put` は送れず、道具から `takeaway.remove` は送れない）
 */
import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import {
  createRoom,
  joinRoom,
  startLiveSyncServer,
  type LiveClient,
  type LiveHubClient,
  type LivePokerClient,
  type LiveSyncServer,
  type LiveTopicClient,
} from "./support/live-sync-server.js";

let server: LiveSyncServer;

beforeEach(() => {
  server = startLiveSyncServer();
});
afterEach(async () => {
  await server.close();
});

interface Cast {
  code: string;
  /** 玄関（ハブ）に居る人 2 人。 */
  alice: LiveHubClient;
  carol: LiveHubClient;
  /** timer・お題・poker に居る人。 */
  bob: LiveClient;
  dave: LiveTopicClient;
  erin: LivePokerClient;
}

async function cast(): Promise<Cast> {
  const alice = await server.connectHub("alice");
  alice.send({ command: "room.create", roomName: "朝会", displayName: "アリス" });
  const created = await alice.take((m) => m.type === "room.created", "room.created");
  if (created.type !== "room.created") throw new Error("room.created ではない");
  const code = created.code;

  const bob = await server.connect("bob");
  await joinRoom(bob, code, "ボブ");

  const carol = await server.connectHub("carol");
  carol.send({ command: "room.join", code, displayName: "キャロル" });
  await carol.take((m) => m.type === "room.joined", "キャロルの参加");

  const dave = await server.connectTopic("dave");
  dave.send({ command: "room.join", code, displayName: "デイブ" } as never);
  await dave.take((m: { type: string }) => m.type === "room.joined", "デイブの参加");

  const erin = await server.connectPoker("erin");
  erin.send({ type: "join-room", roomId: code, name: "エリン" });
  await erin.take((m) => m.type === "room-state", "エリンの参加");

  return { code, alice, carol, bob, dave, erin };
}

const putText = (slot: string, markdown: string): string => JSON.stringify({ command: "takeaway.put", slot, markdown });

type Frame = { type: string; result?: string; slot?: string; sections?: { tool: string; slot: string; markdown: string }[] };

/** 受信の履歴から、その種類のフレームだけを取り出す。 */
const framesOf = (received: readonly unknown[], type: string): Frame[] =>
  (received as Frame[]).filter((m) => m.type === type);

/** その種類のフレームが `count` 件になるまで待つ。 */
async function untilFrames<R>(
  client: { until: (p: (received: R[]) => boolean, label: string) => Promise<void> },
  type: string,
  count: number,
  label: string,
): Promise<void> {
  await client.until((r) => framesOf(r, type).length >= count, label);
}

describe("持ち帰り箱（実 WebSocket）", () => {
  it("Given 玄関・timer・poker・お題の接続 / When timer と poker とお題から入れる / Then 3 つの受け取りが本人にだけ届き 玄関に 3 節の箱が届く", async () => {
    const { alice, carol, bob, dave, erin } = await cast();

    bob.sendRaw(putText("session", "セッションまとめ"));
    erin.send({ command: "takeaway.put", slot: "estimates", markdown: "## 見積もり" });
    dave.sendRaw(putText("topic", "## お題"));

    await untilFrames(bob, "takeaway.receipt", 1, "timer の受け取り");
    await untilFrames(erin, "takeaway.receipt", 1, "poker の受け取り");
    await untilFrames(dave, "takeaway.receipt", 1, "お題の受け取り");
    expect(framesOf(bob.received, "takeaway.receipt")).toEqual([{ type: "takeaway.receipt", slot: "session", result: "stored" }]);
    expect(framesOf(erin.received, "takeaway.receipt")).toEqual([{ type: "takeaway.receipt", slot: "estimates", result: "stored" }]);
    expect(framesOf(dave.received, "takeaway.receipt")).toEqual([{ type: "takeaway.receipt", slot: "topic", result: "stored" }]);

    // 玄関（ハブ）の 2 接続に、3 節の箱が届く。入れた順に並ぶ。
    for (const hub of [alice, carol]) {
      await hub.until((r) => framesOf(r, "takeaway").some((f) => f.sections?.length === 3), "3 節の箱");
      const last = framesOf(hub.received, "takeaway").at(-1);
      expect(last?.sections?.map((s) => `${s.tool}/${s.slot}`)).toEqual(["timer/session", "poker/estimates", "topic/topic"]);
    }

    // 道具の接続には箱も、ほかの人の受け取りも届かない。
    expect(framesOf(bob.received, "takeaway")).toEqual([]);
    expect(framesOf(dave.received, "takeaway")).toEqual([]);
    expect(framesOf(erin.received, "takeaway")).toEqual([]);
    expect(framesOf(bob.received, "takeaway.receipt")).toHaveLength(1);
  });

  it("Given 3 節の箱 / When 玄関から 1 節を外す / Then ハブの全接続に 2 節の箱が届く", async () => {
    const { alice, carol, bob, dave, erin } = await cast();
    bob.sendRaw(putText("session", "S"));
    erin.send({ command: "takeaway.put", slot: "estimates", markdown: "E" });
    dave.sendRaw(putText("topic", "T"));
    await alice.until((r) => framesOf(r, "takeaway").some((f) => f.sections?.length === 3), "3 節の箱");

    alice.send({ command: "takeaway.remove", tool: "poker", slot: "estimates" });

    for (const hub of [alice, carol]) {
      // 入れる途中にも 2 節の箱が届いているので、外した後の並び（timer・topic）そのものを待つ。
      await hub.until(
        (r) => framesOf(r, "takeaway").some((f) => f.sections?.map((s) => s.tool).join() === "timer,topic"),
        "外した後の箱",
      );
      const last = framesOf(hub.received, "takeaway").at(-1);
      expect(last?.sections?.map((s) => s.tool)).toEqual(["timer", "topic"]);
    }
  });

  it("Given 箱に節がある / When 後から玄関が参加する / Then 参加の後にいまの箱が届く", async () => {
    const { code, bob } = await cast();
    bob.sendRaw(putText("session", "S"));
    await untilFrames(bob, "takeaway.receipt", 1, "受け取り");

    const late = await server.connectHub("late");
    late.send({ command: "room.join", code, displayName: "レイト" });

    await late.until((r) => framesOf(r, "takeaway").some((f) => f.sections?.length === 1), "参加の後の箱");
  });

  it("Given 玄関の接続 / When takeaway.put を送る / Then INVALID_COMMAND で 箱は変わらない（ハブの受け口に前段は無い）", async () => {
    const { alice, carol } = await cast();

    alice.sendRaw(putText("estimates", "x"));

    const refused = await alice.take((m) => m.type === "error", "拒みの応答");
    expect(refused).toMatchObject({ type: "error", code: "INVALID_COMMAND" });
    await carol.expectSilence();
    expect(framesOf(carol.received, "takeaway").filter((f) => (f.sections?.length ?? 0) > 0)).toEqual([]);
  });

  it("Given 道具の接続（お題・timer・poker） / When takeaway.remove を送る / Then 拒まれ 箱は変わらない", async () => {
    const { alice, bob, dave, erin } = await cast();
    bob.sendRaw(putText("session", "S"));
    await untilFrames(bob, "takeaway.receipt", 1, "受け取り");
    await alice.until((r) => framesOf(r, "takeaway").some((f) => f.sections?.length === 1), "1 節の箱");
    const remove = JSON.stringify({ command: "takeaway.remove", tool: "timer", slot: "session" });

    dave.sendRaw(remove);
    expect(await dave.take((m: { type: string }) => m.type === "error", "お題の拒み")).toMatchObject({ code: "INVALID_COMMAND" });
    bob.sendRaw(remove);
    expect((await bob.take("error")).code).toBe("INVALID_COMMAND");
    erin.send({ command: "takeaway.remove", tool: "timer", slot: "session" });
    await erin.take((m) => m.type === "error", "poker の拒み");

    await alice.expectSilence();
    const last = framesOf(alice.received, "takeaway").at(-1);
    expect(last?.sections).toHaveLength(1);
  });

  it("Given 箱に節があるルーム / When 最後の 1 人が抜けてルームが破棄される / Then 本番の配線のまま箱が空になり 別のルームの箱は残る（#741 のレビュー）", async () => {
    const solo = await server.connect("solo");
    const created = await createRoom(solo, "ひとり");
    solo.sendRaw(putText("session", "個人に紐づく値"));
    await untilFrames(solo, "takeaway.receipt", 1, "受け取り");
    expect(server.takeaways.get(created.code)).toHaveLength(1);
    // 別のルームの箱（破棄に巻き込まれないこと）
    const other = await cast();
    other.bob.sendRaw(putText("session", "別の部屋"));
    await untilFrames(other.bob, "takeaway.receipt", 1, "別の部屋の受け取り");

    solo.send({ command: "participant.remove", participantId: created.participantId });
    const left = await solo.take("error");
    expect(left.code).toBe("LEFT_ROOM");

    expect(server.takeaways.get(created.code)).toEqual([]);
    expect(server.takeaways.get(other.code)).toHaveLength(1);
  });

  it("Given 形が合わない命令 / When 道具の接続から送る / Then invalid の受け取りが本人にだけ返る", async () => {
    const { alice, bob } = await cast();

    bob.sendRaw(JSON.stringify({ command: "takeaway.put", slot: "Bad Slot", markdown: "x" }));

    await untilFrames(bob, "takeaway.receipt", 1, "受け取り");
    expect(framesOf(bob.received, "takeaway.receipt")).toEqual([{ type: "takeaway.receipt", result: "invalid" }]);
    await alice.expectSilence();
  });
});
