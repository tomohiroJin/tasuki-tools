/**
 * ルームの「いまどこ」の一行メモ（#941）を実 WebSocket 越しに確かめる。
 *
 * 単体（`room-note-handlers.test.ts`）は規則を見る。ここは「**ハブと timer の受け口 → 前段 claim → メモの処理 → 実ソケット**」の
 * 配線、作成・参加の直後にいまのメモが届くこと、ほかの道具の接続には届かないこと、ルームの破棄で消えることを見る。
 */
import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import {
  createRoom,
  joinRoom,
  startLiveSyncServer,
  type LiveHubClient,
  type LiveSyncServer,
} from "./support/live-sync-server.js";

let server: LiveSyncServer;

beforeEach(() => {
  server = startLiveSyncServer();
});
afterEach(async () => {
  await server.close();
});

type Frame = { type: string; note?: string; mine?: boolean; result?: string; code?: string };

const notesOf = (received: readonly unknown[]): Frame[] => (received as Frame[]).filter((m) => m.type === "room.note");

const setText = (note: string): string => JSON.stringify({ command: "room.note.set", note, id: 1 });

async function hubRoom(): Promise<{ alice: LiveHubClient; code: string }> {
  const alice = await server.connectHub("alice");
  alice.send({ command: "room.create", roomName: "朝会", displayName: "アリス" });
  const created = await alice.take((m) => m.type === "room.created", "room.created");
  if (created.type !== "room.created") throw new Error("room.created ではない");
  return { alice, code: created.code };
}

describe("いまどこのメモ（実 WebSocket）", () => {
  it("Given 玄関と timer に人が居る / When 玄関で書き、timer で直す / Then 互いに届き、後から入る人の最初にも届き、お題の接続には届かない", async () => {
    const { alice, code } = await hubRoom();
    await alice.until((r) => notesOf(r).length === 1, "作成直後の空のメモ");
    expect(notesOf(alice.received)[0]).toEqual({ type: "room.note", note: "" });

    const bob = await server.connect("bob");
    await joinRoom(bob, code, "ボブ");
    await bob.until((r) => notesOf(r).length === 1, "timer の参加直後のメモ");

    const dave = await server.connectTopic("dave");
    dave.send({ command: "room.join", code, displayName: "デイブ" } as never);
    await dave.take((m: { type: string }) => m.type === "room.joined", "デイブの参加");

    alice.sendRaw(setText("テストを書いている"));
    await bob.until((r) => notesOf(r).length === 2, "玄関の書き換えが timer へ");
    expect(notesOf(bob.received)[1]).toEqual({ type: "room.note", note: "テストを書いている" });

    bob.sendRaw(setText("次は文言"));
    await alice.until((r) => notesOf(r).some((m) => m.note === "次は文言"), "timer の書き換えが玄関へ");

    const carol = await server.connectHub("carol");
    carol.send({ command: "room.join", code, displayName: "キャロル" });
    await carol.until((r) => notesOf(r).length === 1, "後から入った人のメモ");
    expect(notesOf(carol.received)[0]).toEqual({ type: "room.note", note: "次は文言" });

    expect(notesOf(dave.received)).toEqual([]);
  });

  it("Given お題の接続 / When room.note.set を送る / Then 前段が無いので拒まれ、メモは変わらない", async () => {
    const { alice, code } = await hubRoom();
    const dave = await server.connectTopic("dave");
    dave.send({ command: "room.join", code, displayName: "デイブ" } as never);
    await dave.take((m: { type: string }) => m.type === "room.joined", "デイブの参加");

    dave.sendRaw(setText("書けないはず"));

    await dave.until((r) => (r as Frame[]).some((m) => m.type === "error"), "拒みの返事");
    expect(notesOf(alice.received).every((m) => m.note === "")).toBe(true);
  });

  it("Given メモがある / When 最後の 1 人が抜けてルームが消える / Then 保管も消える", async () => {
    const solo = await server.connect("solo");
    const created = await createRoom(solo, "ひとり");
    solo.sendRaw(setText("残さない"));
    await solo.until((r) => notesOf(r).some((m) => m.note === "残さない"), "書けた");
    expect(server.notes.get(created.code)).toBe("残さない");

    solo.send({ command: "participant.remove", participantId: created.participantId });
    expect((await solo.take("error")).code).toBe("LEFT_ROOM");

    expect(server.notes.get(created.code)).toBe("");
  });
});

// timer で作ったルームにも、作った本人へ空のメモが届く
describe("timer でルームを作る", () => {
  it("Given timer の接続 / When ルームを作る / Then いまのメモ（空）が届く", async () => {
    const client = await server.connect("eve");
    await createRoom(client, "イブ");
    await client.until((r) => notesOf(r).length === 1, "作成直後のメモ");
  });
});

// 古い timer の画面は `room.note` を知らず「同期できていません」を出すので、直後の snapshot で下りる順にする（#941）
describe("timer の作成・参加の直後の順", () => {
  const typesOf = (received: readonly unknown[]): string[] => (received as Frame[]).map((m) => m.type);

  it("Given timer の接続 / When 作り、別の人が参加する / Then どちらもメモが snapshot より先に届く", async () => {
    const eve = await server.connect("eve");
    const created = await createRoom(eve, "イブ");
    await eve.until((r) => typesOf(r).includes("room.note") && typesOf(r).includes("snapshot"), "作成直後");
    const bob = await server.connect("bob");
    await joinRoom(bob, created.code, "ボブ");
    await bob.until((r) => typesOf(r).includes("room.note") && typesOf(r).includes("snapshot"), "参加直後");

    for (const client of [eve, bob]) {
      const types = typesOf(client.received);
      expect(types.indexOf("room.note")).toBeLessThan(types.indexOf("snapshot"));
    }
  });
});
