/**
 * 投票（`?tool=vote`）のメッセージ層（#573）。
 *
 * 依存はフェイクとスパイで組む。**配信は本物の `makeVoteBroadcaster`** を通し、送り先の記録（`sent`）で観測する。
 * 締め切る前の他人の票の検査は、送った値を **JSON の生テキストにして** 見る（パースした後の値だけで見ない）。
 * ハンドラはロガーを依存に持たない（ログを書けない。問い・選択肢・表示名をログへ出さないため）。
 */
import { describe, expect, it } from "bun:test";
import { createTokenBucketLimiter, DEFAULT_CAPACITY, DEFAULT_REFILL_PER_SEC } from "@tasuki/rate-limit";
import type { VoteView } from "@tasuki/vote-core";
import { makeVoteHandlers } from "../src/application/vote-handlers.js";
import { makeVoteBroadcaster } from "../src/application/vote-broadcast.js";
import { createRateLimitGate } from "../src/application/rate-limit-gate.js";
import { createTokenStore } from "../src/application/token-store.js";
import { InMemoryRoomStore } from "../src/adapters/in-memory-room-store.js";
import { InMemoryRoomStateStore } from "../src/adapters/in-memory-room-state-store.js";
import type { VoteState } from "@tasuki/vote-core";
import { addToList, INITIAL_TOPIC_STATE, moveInList, removeFromList, type TopicState } from "@tasuki/topic-core";
import { makeTopicBroadcaster } from "../src/application/topic-broadcast.js";
import type { TopicServerMsg } from "../src/ports/topic-server-msg.js";
import { InMemoryTimerStore } from "../src/adapters/in-memory-timer-store.js";
import { FakeClock } from "../src/adapters/system-clock.js";
import type { VoteServerMsg } from "../src/ports/vote-server-msg.js";
import { FakeCodeGen } from "./support/fake-code-gen.js";
import { SpyBroadcaster } from "./support/spy-broadcaster.js";
import { spyHub } from "./support/hub.js";

const ROOM = "ROOM-A";

interface Sent {
  connId: string;
  msg: VoteServerMsg | TopicServerMsg;
}

function setup() {
  const store = new InMemoryRoomStore();
  const votes = new InMemoryRoomStateStore<VoteState>();
  const sent: Sent[] = [];
  const record = (connId: string, msg: VoteServerMsg | TopicServerMsg): void => {
    sent.push({ connId, msg });
  };
  const broadcaster = makeVoteBroadcaster({ store, votes, send: record });
  const topics = new InMemoryRoomStateStore<TopicState>();
  const topicBroadcaster = makeTopicBroadcaster({
    store,
    topics,
    send: (connIds, msg) => connIds.forEach((id) => record(id, msg)),
  });
  const handlers = makeVoteHandlers({
    store,
    timers: new InMemoryTimerStore(),
    clock: new FakeClock(1_000_000),
    codeGen: new FakeCodeGen(),
    tokenStore: createTokenStore(),
    rateLimitGate: createRateLimitGate(
      createTokenBucketLimiter({ capacity: DEFAULT_CAPACITY, refillPerSec: DEFAULT_REFILL_PER_SEC }),
    ),
    hub: spyHub(),
    timerBroadcaster: new SpyBroadcaster(),
    monotonicClock: { now: () => 5_000 },
    votes,
    broadcaster,
    topics,
    topicBroadcaster,
    send: record,
  });
  store.put({ code: ROOM, createdAt: 0, participants: [] });
  return {
    handle: (connId: string, msg: unknown) =>
      handlers.handleMessage(connId, typeof msg === "string" ? msg : JSON.stringify(msg)),
    rosterChanged: (code: string) => handlers.rosterChanged(code),
    store,
    votes,
    topics,
    sent,
  };
}
type Harness = ReturnType<typeof setup>;

/** 投票の接続でルームへ参加し、記録を空にする。 */
async function joined(h: Harness, connId: string, name: string): Promise<void> {
  await h.handle(connId, { command: "room.join", code: ROOM, displayName: name });
  if (!h.sent.some((s) => s.connId === connId && s.msg.type === "room.joined")) {
    throw new Error(`前提の構築に失敗した: ${connId} が参加できていない`);
  }
  h.sent.length = 0;
}

const errorsTo = (h: Harness, connId: string): string[] =>
  h.sent.flatMap((s) => (s.connId === connId && s.msg.type === "error" ? [s.msg.code] : []));

const viewsTo = (h: Harness, connId: string): VoteView[] =>
  h.sent.flatMap((s) => (s.connId === connId && s.msg.type === "vote" ? [s.msg.state] : []));

const lastView = (h: Harness, connId: string): VoteView => {
  const v = viewsTo(h, connId).at(-1);
  if (v === undefined) throw new Error(`${connId} に vote フレームが届いていない`);
  return v;
};

const pollOf = (v: VoteView) => {
  if (v.poll === null) throw new Error("投票が無い");
  return v.poll;
};

/** その接続へ送った**全フレームの生テキスト** */
const rawTo = (h: Harness, connId: string): string[] =>
  h.sent.filter((s) => s.connId === connId).map((s) => JSON.stringify(s.msg));

const idOf = (h: Harness, name: string): string => {
  const p = h.store.get(ROOM)!.participants.find((x) => x.displayName === name);
  if (p === undefined) throw new Error(`${name} が名簿に居ない`);
  return p.id;
};

/** 参加者を名簿から外す（退出）。 */
function leave(h: Harness, displayName: string): void {
  const room = h.store.get(ROOM)!;
  h.store.put({ ...room, participants: room.participants.filter((p) => p.displayName !== displayName) });
}

/** 参加者の表示名を替える（改名）。 */
function rename(h: Harness, from: string, to: string): void {
  const room = h.store.get(ROOM)!;
  h.store.put({
    ...room,
    participants: room.participants.map((p) => (p.displayName === from ? { ...p, displayName: to } : p)),
  });
}

/** 参加者の投票の接続を選択画面（ハブ）の接続に替える（ハブへの移動）。 */
function moveToHub(h: Harness, displayName: string, connId: string): void {
  const room = h.store.get(ROOM)!;
  h.store.put({
    ...room,
    participants: room.participants.map((p) =>
      p.displayName === displayName ? { ...p, connections: new Map([[connId, null]]) } : p,
    ),
  });
}

/** 選択画面（ハブ）だけに居る参加者を名簿に足す。 */
function addHubOnly(h: Harness, id: string, name: string, connId: string): void {
  const room = h.store.get(ROOM)!;
  h.store.put({
    ...room,
    participants: [...room.participants, { id, displayName: name, connections: new Map([[connId, null]]), joinedAt: 0 }],
  });
}

const OPEN = {
  command: "vote.open",
  question: "昼は？",
  options: ["そば", "うどん", "カレー"],
  multiple: false,
  visibility: "anonymous",
} as const;

/** Alice（a）と Bob（b）が投票の接続で入り、Alice が始めた状態。記録は空にする */
async function opened(visibility: "anonymous" | "named" = "anonymous"): Promise<Harness> {
  const h = setup();
  await joined(h, "a", "Alice");
  await joined(h, "b", "Bob");
  await h.handle("a", { ...OPEN, visibility });
  if (h.votes.get(ROOM)?.poll?.status !== "open") throw new Error("前提の構築に失敗した: 始まっていない");
  h.sent.length = 0;
  return h;
}

/**
 * @requirements #573
 */
describe("投票の接続でルームへ入る", () => {
  it("参加すると本人へ room.joined と vote フレームが届き、状態が無ければ既定が置かれる", async () => {
    const h = setup();

    await h.handle("a", { command: "room.join", code: ROOM, displayName: "Alice" });

    expect(h.sent.filter((s) => s.connId === "a").map((s) => s.msg.type)).toEqual(["room.joined", "vote", "topic"]);
    expect(lastView(h, "a")).toEqual({ you: idOf(h, "Alice"), poll: null });
    expect(h.votes.get(ROOM)).toEqual({ poll: null, lastSeq: 0, appliedSeq: null, skipped: [] });
  });

  it("参加していない接続のコマンドは NOT_IN_ROOM で、状態を作らない", async () => {
    const h = setup();

    await h.handle("x", OPEN);

    expect(errorsTo(h, "x")).toEqual(["NOT_IN_ROOM"]);
    expect(h.votes.get(ROOM)).toBeUndefined();
  });
});

describe("vote.open", () => {
  it("始めると全員の投票の接続へ届き、始めた人の名前は名簿の表示名", async () => {
    const h = setup();
    await joined(h, "a", "Alice");
    await joined(h, "b", "Bob");

    await h.handle("b", OPEN);

    for (const connId of ["a", "b"]) {
      const poll = pollOf(lastView(h, connId));
      expect(poll.openedByName).toBe("Bob");
      expect(poll.status).toBe("open");
      expect(poll.seq).toBe(1);
      expect(poll.options).toEqual(["そば", "うどん", "カレー"]);
    }
    expect(h.votes.get(ROOM)?.poll?.openedByName).toBe("Bob");
  });

  it("名前を wire に載せると（余計な項目）INVALID_COMMAND で拒み、始まらない", async () => {
    const h = setup();
    await joined(h, "a", "Alice");

    await h.handle("a", { ...OPEN, openedByName: "なりすまし" });

    expect(errorsTo(h, "a")).toEqual(["INVALID_COMMAND"]);
    expect(h.votes.get(ROOM)?.poll ?? null).toBeNull();
  });

  // 長すぎる問いは wire の schema（maxLength）が先に拒む。ドメインの上限は同じ値の二重の守り
  it("問いが長すぎるなら INVALID_COMMAND を送り主にだけ返し、ほかの人へは何も送らず、始まらない", async () => {
    const h = setup();
    await joined(h, "a", "Alice");
    await joined(h, "b", "Bob");

    await h.handle("a", { ...OPEN, question: "あ".repeat(121) });

    expect(errorsTo(h, "a")).toEqual(["INVALID_COMMAND"]);
    expect(h.sent.filter((s) => s.connId === "b")).toEqual([]);
    expect(h.votes.get(ROOM)?.poll ?? null).toBeNull();
  });

  // #765: 問い無しで始められる（空白だけも空の問いとして持つ）
  it("問いが空白だけでも、問い無しで始まる", async () => {
    const h = setup();
    await joined(h, "a", "Alice");

    await h.handle("a", { ...OPEN, question: "   " });

    expect(errorsTo(h, "a")).toEqual([]);
    expect(h.votes.get(ROOM)?.poll?.question).toBe("");
    expect(h.votes.get(ROOM)?.poll?.status).toBe("open");
  });

  it("投票中にもう一度始めると VOTE_ALREADY_OPEN", async () => {
    const h = await opened();

    await h.handle("b", OPEN);

    expect(errorsTo(h, "b")).toEqual(["VOTE_ALREADY_OPEN"]);
    expect(h.sent.filter((s) => s.connId === "a")).toEqual([]);
  });

  it("同じ文の選択肢は VOTE_INVALID_OPTIONS", async () => {
    const h = setup();
    await joined(h, "a", "Alice");

    await h.handle("a", { ...OPEN, options: ["そば", " そば "] });

    expect(errorsTo(h, "a")).toEqual(["VOTE_INVALID_OPTIONS"]);
  });
});

describe("vote.cast", () => {
  it("票は送り主の参加者 ID で持ち、本人の写しにだけ自分の票が載る。他人へ送った生テキストに選んだ添字が無い", async () => {
    const h = await opened();

    await h.handle("a", { command: "vote.cast", seq: 1, choices: [2] });

    expect(h.votes.get(ROOM)?.poll?.ballots.get(idOf(h, "Alice"))).toEqual([2]);
    expect(pollOf(lastView(h, "a")).yourChoices).toEqual([2]);
    const bob = pollOf(lastView(h, "b"));
    expect(bob.yourChoices).toBeNull();
    expect(bob.votedCount).toBe(1);
    expect(bob.voters).toEqual([
      { id: idOf(h, "Alice"), name: "Alice", voted: true },
      { id: idOf(h, "Bob"), name: "Bob", voted: false },
    ]);
    for (const raw of rawTo(h, "b")) {
      expect(raw).not.toContain("[2]");
      expect(raw).not.toContain("\"result\"");
    }
  });

  it("同じ票を入れ直すと、全員へは配らず送り主にだけ今の状態を返す", async () => {
    const h = await opened();
    await h.handle("a", { command: "vote.cast", seq: 1, choices: [0] });
    h.sent.length = 0;

    await h.handle("a", { command: "vote.cast", seq: 1, choices: [0] });

    expect(h.sent.map((s) => s.connId)).toEqual(["a"]);
    expect(pollOf(lastView(h, "a")).yourChoices).toEqual([0]);
  });

  it("古い番号の票は状態を変えず、送り主にだけ今の状態を返す", async () => {
    const h = await opened();

    await h.handle("b", { command: "vote.cast", seq: 9, choices: [0] });

    expect(h.sent.map((s) => s.connId)).toEqual(["b"]);
    expect(h.votes.get(ROOM)?.poll?.ballots.size).toBe(0);
  });

  it("投票が無いと VOTE_NO_POLL、単一選択に 2 つ選ぶと VOTE_INVALID_CHOICES", async () => {
    const h = setup();
    await joined(h, "a", "Alice");

    await h.handle("a", { command: "vote.cast", seq: 1, choices: [0] });
    await h.handle("a", OPEN);
    await h.handle("a", { command: "vote.cast", seq: 1, choices: [0, 1] });

    expect(errorsTo(h, "a")).toEqual(["VOTE_NO_POLL", "VOTE_INVALID_CHOICES"]);
  });
});

/**
 * @requirements #423
 */
describe("持ち票", () => {
  /** 30 個の候補は、問いが無くても接続層の 1 通の大きさの上限に収まる（全角 40 字 × 30） */
  const MANY = Array.from({ length: 30 }, (_, i) => `${i}`.padEnd(40, "あ"));

  it("dots を付けて始めると、写しに dots が載り、候補 30 個を受ける", async () => {
    const h = setup();
    await joined(h, "a", "Alice");

    await h.handle("a", { ...OPEN, options: MANY, dots: 3 });

    expect(errorsTo(h, "a")).toEqual([]);
    const poll = pollOf(lastView(h, "a"));
    expect(poll.dots).toBe(3);
    expect(poll.options).toHaveLength(30);
  });

  it("持ち票でない 11 個は VOTE_INVALID_OPTIONS（境界でなくドメインが拒む）", async () => {
    const h = setup();
    await joined(h, "a", "Alice");

    await h.handle("a", { ...OPEN, options: MANY.slice(0, 11) });

    expect(errorsTo(h, "a")).toEqual(["VOTE_INVALID_OPTIONS"]);
    expect(h.votes.get(ROOM)?.poll ?? null).toBeNull();
  });

  it("同じ添字の繰り返しを受け、他人へは送らない。締め切ると個数で数える", async () => {
    const h = setup();
    await joined(h, "a", "Alice");
    await joined(h, "b", "Bob");
    await h.handle("a", { ...OPEN, visibility: "named", dots: 3 });
    h.sent.length = 0;

    await h.handle("a", { command: "vote.cast", seq: 1, choices: [2, 0, 2] });

    expect(pollOf(lastView(h, "a")).yourChoices).toEqual([0, 2, 2]);
    for (const raw of rawTo(h, "b")) expect(raw).not.toContain("[0,2,2]");

    await h.handle("b", { command: "vote.close", seq: 1 });

    expect(pollOf(lastView(h, "b")).result).toEqual({
      ballots: 1,
      tallies: [
        { count: 1, names: ["Alice"], voters: [{ name: "Alice", count: 1 }] },
        { count: 0, names: [], voters: [] },
        { count: 2, names: ["Alice"], voters: [{ name: "Alice", count: 2 }] },
      ],
    });
  });
});

describe("vote.close", () => {
  it("匿名で締め切ると、全員に結果が出て、生テキストに names が無い。在席はこの道具の人だけ", async () => {
    const h = await opened("anonymous");
    addHubOnly(h, "p-hub", "ハブの人", "c-hub");
    await h.handle("a", { command: "vote.cast", seq: 1, choices: [1] });
    await h.handle("b", { command: "vote.cast", seq: 1, choices: [1] });
    h.sent.length = 0;

    await h.handle("b", { command: "vote.close", seq: 1 });

    for (const connId of ["a", "b"]) {
      const poll = pollOf(lastView(h, connId));
      expect(poll.status).toBe("closed");
      expect(poll.result).toEqual({ ballots: 2, tallies: [{ count: 0 }, { count: 2 }, { count: 0 }] });
      expect(poll.voters.map((v) => v.name)).toEqual(["Alice", "Bob"]);
      expect(poll.voterCount).toBe(2);
    }
    for (const raw of [...rawTo(h, "a"), ...rawTo(h, "b")]) expect(raw).not.toContain("\"names\"");
  });

  it("記名で締め切ると、選択肢ごとに入れた人の名前が締め切った時点の表示名で載る", async () => {
    const h = await opened("named");
    await h.handle("a", { command: "vote.cast", seq: 1, choices: [0] });
    await h.handle("b", { command: "vote.cast", seq: 1, choices: [2] });
    rename(h, "Alice", "Alice2");

    await h.handle("b", { command: "vote.close", seq: 1 });

    const poll = pollOf(lastView(h, "a"));
    expect(poll.result?.tallies).toEqual([
      { count: 1, names: ["Alice2"] },
      { count: 0, names: [] },
      { count: 1, names: ["Bob"] },
    ]);
    expect(poll.voters.map((v) => v.name)).toEqual(["Alice2", "Bob"]);
  });

  // #573 の /code-review: ほぼ同時に 2 人が開票すると、後の人に失敗の文が出ていた
  it("締め切った後にもう一度締め切ると、失敗にせず本人に今の結果だけを返す。票を入れると VOTE_CLOSED", async () => {
    const h = await opened();
    await h.handle("a", { command: "vote.close", seq: 1 });
    h.sent.length = 0;

    await h.handle("b", { command: "vote.close", seq: 1 });
    expect(errorsTo(h, "b")).toEqual([]);
    expect(viewsTo(h, "b").map((v) => v.poll?.status)).toEqual(["closed"]);

    await h.handle("b", { command: "vote.cast", seq: 1, choices: [0] });
    expect(errorsTo(h, "b")).toEqual(["VOTE_CLOSED"]);
    expect(h.sent.filter((s) => s.connId === "a")).toEqual([]);
  });
});

describe("名簿の変化（rosterChanged）", () => {
  it("投票中にルームを去った人の票を落として配る", async () => {
    const h = await opened();
    await h.handle("b", { command: "vote.cast", seq: 1, choices: [0] });
    h.sent.length = 0;

    leave(h, "Bob");
    h.rosterChanged(ROOM);

    expect(h.votes.get(ROOM)?.poll?.ballots.size).toBe(0);
    const poll = pollOf(lastView(h, "a"));
    expect(poll.votedCount).toBe(0);
    expect(poll.voters.map((v) => v.name)).toEqual(["Alice"]);
  });

  it("締め切った後に去った人の票は落とさない（結果は凍る）", async () => {
    const h = await opened();
    await h.handle("b", { command: "vote.cast", seq: 1, choices: [0] });
    await h.handle("a", { command: "vote.close", seq: 1 });
    const before = h.votes.get(ROOM);

    leave(h, "Bob");
    h.rosterChanged(ROOM);

    expect(h.votes.get(ROOM)).toBe(before);
    expect(pollOf(lastView(h, "a")).result?.ballots).toBe(1);
  });

  it("状態が変わらなくても在席の一覧は名簿から導くので配る（ハブへ移った人は在席から外れる）。状態が無ければ何もしない", async () => {
    const h = await opened();
    const before = h.votes.get(ROOM);

    moveToHub(h, "Bob", "c-hub-b");
    h.rosterChanged(ROOM);
    h.rosterChanged("NOPE");

    expect(h.votes.get(ROOM)).toBe(before);
    expect(pollOf(lastView(h, "a")).voters.map((v) => v.name)).toEqual(["Alice"]);
    expect(h.sent.map((s) => s.connId)).toEqual(["a"]);
  });

  it("コマンドの前にも去った人の票を落とす（名簿の配信より先にコマンドが来ても数えない）", async () => {
    const h = await opened();
    await h.handle("b", { command: "vote.cast", seq: 1, choices: [0] });
    leave(h, "Bob");

    await h.handle("a", { command: "vote.close", seq: 1 });

    expect(pollOf(lastView(h, "a")).result?.ballots).toBe(0);
  });
});

const topicStates = (h: Harness, connId: string): TopicState[] =>
  h.sent.flatMap((s) => (s.connId === connId && s.msg.type === "topic" ? [s.msg.state] : []));

const typesTo = (h: Harness, connId: string): string[] => h.sent.filter((s) => s.connId === connId).map((s) => s.msg.type);

const listRows = (h: Harness) => h.topics.get(ROOM)!.list.items.map((i) => [i.id, i.votes]);

/** 一覧に A・B・C（t-1〜t-3）を置く */
const listed = (): TopicState => addToList(INITIAL_TOPIC_STATE, ["A", "B", "C"]).state;

const DOTS = {
  command: "vote.open",
  question: "",
  options: ["A", "B", "C"],
  multiple: false,
  visibility: "anonymous",
  dots: 3,
  optionKeys: ["t-1", "t-2", "t-3"],
} as const;

/** 一覧のある場で持ち票の投票を始め、B に 2 票・C に 1 票入れて締め切る。記録は空にする */
async function closedFromList(open: object = DOTS): Promise<Harness> {
  const h = setup();
  h.topics.put(ROOM, listed());
  await joined(h, "a", "Alice");
  await joined(h, "b", "Bob");
  await h.handle("a", open);
  await h.handle("a", { command: "vote.cast", seq: 1, choices: [1, 1, 2] });
  await h.handle("a", { command: "vote.close", seq: 1 });
  if (h.votes.get(ROOM)?.poll?.status !== "closed") throw new Error("前提の構築に失敗した: 締め切れていない");
  h.sent.length = 0;
  return h;
}

const APPLY = { command: "vote.applyOrder", seq: 1 } as const;

/**
 * @requirements #423
 */
describe("投票へ参加した接続に、今のお題と一覧を送る", () => {
  it("投票の状態が先、お題が後。本人にだけ送る（入り直しも）", async () => {
    const h = setup();
    const state = listed();
    h.topics.put(ROOM, state);
    await joined(h, "a", "Alice");

    await h.handle("b", { command: "room.join", code: ROOM, displayName: "Bob" });

    expect(typesTo(h, "b")).toEqual(["room.joined", "vote", "topic"]);
    expect(topicStates(h, "b")).toEqual([state]);
    expect(topicStates(h, "a")).toEqual([]);
  });

  it("操作の空振りへの送り直しには、お題を添えない", async () => {
    const h = await opened();

    await h.handle("a", { command: "vote.close", seq: 99 });

    expect(typesTo(h, "a")).toEqual(["vote"]);
  });
});

describe("vote.applyOrder（順をお題の一覧へ戻す）", () => {
  it("一覧が票の多い順になって全員へ配られ、投票の写しに applied が載る。お題が先、投票が後", async () => {
    const h = await closedFromList();

    await h.handle("b", APPLY);

    expect(listRows(h)).toEqual([
      ["t-2", 2],
      ["t-3", 1],
      ["t-1", 0],
    ]);
    for (const connId of ["a", "b"]) {
      expect(typesTo(h, connId)).toEqual(["topic", "vote"]);
      expect(pollOf(lastView(h, connId))).toMatchObject({ canApply: true, applied: true });
    }
  });

  it("消して足し直した話題も、手で書いた候補と同じ題の話題も、題で結ぶ。全部結べたので skipped は空", async () => {
    const h = await closedFromList({ ...DOTS, options: ["A", "B", "C"], optionKeys: ["t-1", null, "t-3"] });
    h.topics.put(ROOM, addToList(removeFromList(h.topics.get(ROOM)!, "t-3"), ["C"]).state);

    await h.handle("a", APPLY);

    expect(listRows(h)).toEqual([
      ["t-2", 2],
      ["t-4", 1],
      ["t-1", 0],
    ]);
    expect(pollOf(lastView(h, "a")).skipped).toEqual([]);
  });

  it("一覧に無い候補は入れず、その番号を票の多い順で写しに載せる", async () => {
    const h = await closedFromList({ ...DOTS, options: ["A", "手書き", "消す"], optionKeys: ["t-1", null, "t-3"] });
    h.topics.put(ROOM, removeFromList(h.topics.get(ROOM)!, "t-3"));

    await h.handle("a", APPLY);

    expect(listRows(h).map(([id]) => id)).toEqual(["t-1", "t-2"]);
    expect(pollOf(lastView(h, "b")).skipped).toEqual([1, 2]);
  });

  it("もう一度戻して結べない候補が変わったら、一覧が同じでも全員へ配る", async () => {
    const h = await closedFromList({ ...DOTS, options: ["A", "B", "手書き"], optionKeys: ["t-1", "t-2", null] });
    await h.handle("a", APPLY);
    // 「手書き」を一覧の末尾に足す（票 0 なので、順は変わらず票数だけが付く）
    h.topics.put(ROOM, addToList(h.topics.get(ROOM)!, ["手書き"]).state);
    h.sent.length = 0;

    await h.handle("a", APPLY);

    for (const connId of ["a", "b"]) expect(pollOf(lastView(h, connId)).skipped).toEqual([]);
  });

  it("鍵そのものは、どの接続の vote フレームにも載らない", async () => {
    const h = await closedFromList();
    await h.handle("a", APPLY);

    for (const s of h.sent.filter((x) => x.msg.type === "vote")) expect(JSON.stringify(s.msg)).not.toContain("t-2");
  });

  it("2 回目は一覧が同じなら配らず、送り主へは必ず vote を返す", async () => {
    const h = await closedFromList();
    await h.handle("a", APPLY);
    h.sent.length = 0;

    await h.handle("b", APPLY);

    expect(typesTo(h, "b")).toEqual(["vote"]);
    expect(typesTo(h, "a")).toEqual([]);
    expect(pollOf(lastView(h, "b")).applied).toBe(true);
  });

  it("一覧を手で並べ替えた後にもう一度戻すと、また配られる", async () => {
    const h = await closedFromList();
    await h.handle("a", APPLY);
    h.topics.put(ROOM, moveInList(h.topics.get(ROOM)!, "t-1", 0));
    h.sent.length = 0;

    await h.handle("a", APPLY);

    expect(listRows(h).map(([id]) => id)).toEqual(["t-2", "t-3", "t-1"]);
    expect(topicStates(h, "b")).toHaveLength(1);
  });

  it("鍵のある話題がすべて消えていても、失敗にせず戻した扱いにし、全部の候補を skipped に載せる。一覧は配らない", async () => {
    const h = await closedFromList();
    let state = h.topics.get(ROOM)!;
    for (const id of ["t-1", "t-2", "t-3"]) state = removeFromList(state, id);
    h.topics.put(ROOM, state);

    await h.handle("a", APPLY);

    expect(errorsTo(h, "a")).toEqual([]);
    expect(h.topics.get(ROOM)).toBe(state);
    expect(topicStates(h, "a")).toEqual([]);
    expect(pollOf(lastView(h, "b"))).toMatchObject({ applied: true, skipped: [1, 2, 0] });
  });

  it("お題の状態がまだ無いルームでも失敗しない", async () => {
    const h = await closedFromList();
    h.topics.remove(ROOM);

    await h.handle("a", APPLY);

    expect(errorsTo(h, "a")).toEqual([]);
    expect(pollOf(lastView(h, "a")).applied).toBe(true);
  });

  it("古い番号は、一覧を変えず送り主へ今の vote を返す", async () => {
    const h = await closedFromList();
    const before = h.topics.get(ROOM);

    await h.handle("a", { command: "vote.applyOrder", seq: 99 });

    expect(h.topics.get(ROOM)).toBe(before);
    expect(typesTo(h, "a")).toEqual(["vote"]);
    expect(typesTo(h, "b")).toEqual([]);
    expect(pollOf(lastView(h, "a")).applied).toBe(false);
  });

  it("次の投票が始まった後の古い画面の操作は、一覧を変えない", async () => {
    const h = await closedFromList();
    await h.handle("b", DOTS);
    const before = h.topics.get(ROOM);
    h.sent.length = 0;

    await h.handle("a", APPLY);

    expect(h.topics.get(ROOM)).toBe(before);
    expect(errorsTo(h, "a")).toEqual([]);
    expect(pollOf(lastView(h, "a"))).toMatchObject({ seq: 2, status: "open" });
  });

  it.each([
    ["持ち票でない投票", { ...DOTS, dots: undefined }],
    ["鍵の無い投票", { ...DOTS, optionKeys: undefined }],
  ])("%s は VOTE_CANNOT_APPLY で、一覧を変えない", async (_n, open) => {
    const h = setup();
    h.topics.put(ROOM, listed());
    await joined(h, "a", "Alice");
    await h.handle("a", open);
    await h.handle("a", { command: "vote.close", seq: 1 });
    const before = h.topics.get(ROOM);
    h.sent.length = 0;

    await h.handle("a", APPLY);

    expect(errorsTo(h, "a")).toEqual(["VOTE_CANNOT_APPLY"]);
    expect(h.topics.get(ROOM)).toBe(before);
  });

  it("投票中は VOTE_CANNOT_APPLY、投票が無ければ VOTE_NO_POLL", async () => {
    const h = setup();
    h.topics.put(ROOM, listed());
    await joined(h, "a", "Alice");

    await h.handle("a", APPLY);
    await h.handle("a", DOTS);
    await h.handle("a", APPLY);

    expect(errorsTo(h, "a")).toEqual(["VOTE_NO_POLL", "VOTE_CANNOT_APPLY"]);
    expect(listRows(h).map(([id]) => id)).toEqual(["t-1", "t-2", "t-3"]);
  });

  it.each([
    ["今の番号", 1, ["VOTE_CANNOT_APPLY"]],
    ["違う番号", 99, []],
  ])("投票中に順を戻すコマンド（%s）が届いても、締め切らず状態を変えない", async (_n, seq, codes) => {
    const h = await opened();
    const before = h.votes.get(ROOM);

    await h.handle("a", { command: "vote.applyOrder", seq });

    expect(h.votes.get(ROOM)).toBe(before);
    expect(h.votes.get(ROOM)?.poll?.status).toBe("open");
    expect(errorsTo(h, "a")).toEqual(codes);
  });

  it("鍵が候補と合わなければ始まらない", async () => {
    const h = setup();
    await joined(h, "a", "Alice");

    await h.handle("a", { ...DOTS, optionKeys: ["t-1"] });

    expect(errorsTo(h, "a")).toEqual(["VOTE_INVALID_OPTION_KEYS"]);
    expect(h.votes.get(ROOM)?.poll).toBeNull();
  });
});
