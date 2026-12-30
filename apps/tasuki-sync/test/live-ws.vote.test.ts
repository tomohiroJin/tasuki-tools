/**
 * 投票の接続（`?tool=vote`）を実 WebSocket 越しに確かめる（#573）。
 *
 * `vote-handlers.test.ts` は `handleMessage()` を直接呼び、送信を記録で観測する。ここが見るのは別の 1 点 ——
 * 「`WsAdapter` → `vote-handlers` → 名簿・配信の宛先 → 実ソケット」の**配線**がつながっているか。
 * 特に **締め切る前の他人の票が本人以外の接続へ届かないこと**と、**匿名で締め切った後に名前が載らないこと**は、
 * 配線を外す（全員へ同じフレームを送る）と単体の試験が緑のまま壊れる。**他人のフレームは生テキストで調べる**。
 *
 * ## 待ち方
 *
 * 固定の時間で待たない。調べるフレームは、**それが届いたことを `take` で待ってから**、そこまでに届いた
 * 全フレームの生テキストを見る（1 本の接続の中ではフレームは送った順に届く）。
 */
import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import type { VoteCommand, VoteView } from "@tasuki/vote-core";
import {
  LiveSetupError,
  joinRoom,
  startLiveSyncServer,
  type LiveHubClient,
  type LiveSyncServer,
  type LiveVoteClient,
  type VoteReceived,
} from "./support/live-sync-server.js";

let server: LiveSyncServer;

beforeEach(() => {
  server = startLiveSyncServer();
});
afterEach(async () => {
  await server.close();
});

/** ハブでルームを作り、コードを返す。作成直後の初期お題フレームを消費する。 */
async function hubCreate(hub: LiveHubClient, roomName: string, displayName: string): Promise<string> {
  hub.send({ command: "room.create", roomName, displayName });
  const created = await hub.take((m) => m.type === "room.created", "room.created");
  if (created.type !== "room.created") throw new LiveSetupError("room.created ではない");
  await hub.take((m) => m.type === "topic", "作成直後の初期お題");
  return created.code;
}

/** 投票の接続でルームへ参加する。参加後の `vote` フレームまで読み進める。参加者 ID を返す */
async function voteJoin(client: LiveVoteClient, code: string, displayName: string): Promise<string> {
  client.send({ command: "room.join", code, displayName });
  const joined = await client.take((m) => m.type === "room.joined" || m.type === "error", "room.joined");
  if (joined.type !== "room.joined") {
    throw new LiveSetupError(`room.join("${displayName}") が ${joined.type === "error" ? joined.code : joined.type} で失敗した`);
  }
  await client.take((m) => m.type === "vote", "参加直後の状態");
  return joined.participantId;
}

type VoteFrame = Extract<VoteReceived, { type: "vote" }>;
const viewOf = (m: VoteReceived): VoteView => (m as VoteFrame).state;
const isVoteWith =
  (pred: (v: VoteView) => boolean) =>
  (m: VoteReceived): boolean =>
    m.type === "vote" && pred(viewOf(m));

/** そのクライアントへ届いた `vote` フレームの**生テキスト** */
const voteRaw = (c: LiveVoteClient): string[] =>
  c.rawFrames.filter((t) => (JSON.parse(t) as { type: string }).type === "vote");

const open = (visibility: "anonymous" | "named"): Extract<VoteCommand, { command: "vote.open" }> => ({
  command: "vote.open",
  question: "昼は？",
  options: ["そば", "うどん", "カレー"],
  multiple: false,
  visibility,
});

const cast = (choice: number): VoteCommand => ({ command: "vote.cast", seq: 1, choices: [choice] });

/** 2 本の投票の接続（いずみ・かえで）を同じルームへ参加させ、いずみが始める。両方が始まった写しを受けるまで待つ */
async function twoOpened(visibility: "anonymous" | "named") {
  const hub = await server.connectHub("hub");
  const code = await hubCreate(hub, "モブ", "あや");
  const a = await server.connectVote("a");
  const ida = await voteJoin(a, code, "いずみ");
  const b = await server.connectVote("b");
  const idb = await voteJoin(b, code, "かえで");
  a.send(open(visibility));
  await a.take(isVoteWith((v) => v.poll?.status === "open"), "a が始まりを受ける");
  const vb = viewOf(await b.take(isVoteWith((v) => v.poll?.status === "open"), "b が始まりを受ける"));
  return { hub, code, a, b, ida, idb, vb };
}

describe("投票の配信", () => {
  it("始めると 2 本目の接続にも届き、始めた人の名前は名簿の表示名", async () => {
    // Given / When
    const { vb, idb } = await twoOpened("anonymous");

    // Then
    expect(vb.you).toBe(idb);
    expect(vb.poll?.openedByName).toBe("いずみ");
    expect(vb.poll?.voters.map((v) => v.name)).toEqual(["いずみ", "かえで"]);
  });

  it("締め切る前、a が候補 2 に入れても、b へ届いたフレームの生テキストに a の選んだ添字が無い（yourChoices は null・result のキーが無い）", async () => {
    // Given
    const { a, b } = await twoOpened("anonymous");

    // When: a が候補 2 に入れる
    a.send(cast(2));

    // Then: 本人には自分の票がある
    const va = viewOf(await a.take(isVoteWith((v) => v.poll?.yourChoices !== null), "a の票"));
    expect(va.poll?.yourChoices).toEqual([2]);

    // Then: b には「1 人が入れた」までが届き、中身は無い。そこまでに届いた全フレームを生テキストで調べる
    await b.take(isVoteWith((v) => v.poll?.votedCount === 1), "b が a の入れ終えを受ける");
    const raws = voteRaw(b);
    expect(raws.length).toBeGreaterThan(1);
    for (const raw of raws) {
      const state = (JSON.parse(raw) as { state: VoteView }).state;
      expect(state.poll === null || state.poll.yourChoices === null).toBe(true);
      expect(raw).not.toContain("\"result\"");
      expect(raw).not.toContain("[2]");
    }
  });

  it("匿名で締め切ると、両方に同じ結果が届き、締め切った後のフレームの生テキストに names が無い。後から入った人にも無い", async () => {
    // Given
    const { code, a, b } = await twoOpened("anonymous");
    a.send(cast(2));
    await b.take(isVoteWith((v) => v.poll?.votedCount === 1), "b が a の入れ終えを受ける");
    b.send(cast(2));
    await a.take(isVoteWith((v) => v.poll?.votedCount === 2), "a が b の入れ終えを受ける");

    // When
    b.send({ command: "vote.close", seq: 1 });

    // Then
    const va = viewOf(await a.take(isVoteWith((v) => v.poll?.status === "closed"), "a の結果"));
    const vb = viewOf(await b.take(isVoteWith((v) => v.poll?.status === "closed"), "b の結果"));
    expect(va.poll?.result).toEqual({ ballots: 2, tallies: [{ count: 0 }, { count: 0 }, { count: 2 }] });
    expect(vb.poll?.result).toEqual(va.poll?.result);
    for (const raw of [...voteRaw(a), ...voteRaw(b)]) expect(raw).not.toContain("\"names\"");

    // Then: 後から入った人にも結果が見え、names が無い
    const c = await server.connectVote("c");
    c.send({ command: "room.join", code, displayName: "ひかり" });
    const vc = viewOf(await c.take(isVoteWith((v) => v.poll?.status === "closed"), "c の結果"));
    expect(vc.poll?.result?.ballots).toBe(2);
    for (const raw of voteRaw(c)) expect(raw).not.toContain("\"names\"");
  });

  it("記名で締め切ると、名前が載る（上の「names が無い」が恒真でないことの対照）", async () => {
    // Given
    const { a, b } = await twoOpened("named");
    a.send(cast(0));
    await b.take(isVoteWith((v) => v.poll?.votedCount === 1), "b が a の入れ終えを受ける");

    // When
    b.send({ command: "vote.close", seq: 1 });

    // Then
    const vb = viewOf(await b.take(isVoteWith((v) => v.poll?.status === "closed"), "b の結果"));
    expect(vb.poll?.result?.tallies[0]).toEqual({ count: 1, names: ["いずみ"] });
  });
});

describe("名簿の変化", () => {
  it("投票中にルームを去った人の票は落ち、残った人へ配り直される", async () => {
    // Given: timer の接続（退出の操作役）と、投票の 2 人。かえでが入れる
    const { code, a, b, idb } = await twoOpened("anonymous");
    const owner = await server.connect("owner");
    await joinRoom(owner, code, "かんり");
    b.send(cast(0));
    await a.take(isVoteWith((v) => v.poll?.votedCount === 1), "a がかえでの入れ終えを受ける");

    // When: かえでを退出させる
    owner.send({ command: "participant.remove", participantId: idb });

    // Then
    const va = viewOf(
      await a.take(isVoteWith((v) => v.poll?.voters.every((x) => x.id !== idb) === true), "退出の後の写し"),
    );
    expect(va.poll?.votedCount).toBe(0);
    expect(va.poll?.voters.map((x) => x.name)).toEqual(["いずみ"]);

    // Then: 締め切ると、落ちた票は数えない
    a.send({ command: "vote.close", seq: 1 });
    const closed = viewOf(await a.take(isVoteWith((v) => v.poll?.status === "closed"), "a の結果"));
    expect(closed.poll?.result?.ballots).toBe(0);
  });
});

describe("投票の順をお題の一覧へ戻す（本番の配線）", () => {
  it("参加すると一覧が届き、戻すと投票とハブの両方に新しい順が届く", async () => {
    // Given: お題の道具で 2 件足してから、投票の道具に入る
    const hub = await server.connectHub("hub");
    const code = await hubCreate(hub, "モブ", "あや");
    const t = await server.connectTopic("t");
    t.send({ command: "room.join", code, displayName: "そら" });
    await t.take((m) => m.type === "topic", "参加直後のお題");
    t.send({ command: "topic.list.add", titles: ["甲", "乙"] });
    await t.take((m) => m.type === "topic.list.receipt", "受け取り");
    const a = await server.connectVote("a");
    await voteJoin(a, code, "いずみ");
    const listOf = (m: unknown) => (m as { state: { list: { items: { title: string; votes: number | null }[] } } }).state.list.items;
    expect(listOf(await a.take((m) => (m.type as string) === "topic", "参加直後の一覧")).map((i) => i.title)).toEqual(["甲", "乙"]);

    // When: 一覧を候補にして持ち票で決め、順を戻す
    a.send({ ...open("anonymous"), options: ["甲", "乙"], dots: 2, optionKeys: ["t-1", "t-2"] });
    a.send({ command: "vote.cast", seq: 1, choices: [1, 1] });
    a.send({ command: "vote.close", seq: 1 });
    a.send({ command: "vote.applyOrder", seq: 1 });

    // Then: 一覧が先に届き、そのあと戻した印の付いた投票が届く
    const isReordered = (m: unknown) => (m as { type: string }).type === "topic" && listOf(m)[0]?.title === "乙";
    const expected = [
      { title: "乙", votes: 2 },
      { title: "甲", votes: 0 },
    ];
    for (const client of [a, hub]) {
      const frame = await client.take(isReordered, "新しい順の一覧");
      expect(listOf(frame).map(({ title, votes }) => ({ title, votes }))).toEqual(expected);
    }
    await a.take(isVoteWith((v) => v.poll?.applied === true), "戻した印");
  });
});
