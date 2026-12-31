/**
 * 進行タイマー（`?tool=agenda`）のメッセージ層と、期限の張り直し（#429 Task 2.4）。
 *
 * 依存はフェイクで組む。**配信は本物の `makeAgendaBroadcaster`** を通し、送り先の記録（`sent`）で観測する。
 * 時計は単調時計の偽物（手で進める）、期限の予約も偽物（張られた期限を記録し、手で発火させる）。
 */
import { afterEach, describe, expect, it, mock, spyOn } from "bun:test";
import { createTokenBucketLimiter, DEFAULT_CAPACITY, DEFAULT_REFILL_PER_SEC } from "@tasuki/rate-limit";
import type { AgendaView } from "@tasuki/agenda-core";
import { makeAgendaHandlers } from "../src/application/agenda-handlers.js";
import { makeAgendaBroadcaster } from "../src/application/agenda-broadcast.js";
import { makeTopicBroadcaster } from "../src/application/topic-broadcast.js";
import { INITIAL_TOPIC_STATE, addToList, type TopicState } from "@tasuki/topic-core";
import type { TopicServerMsg } from "../src/ports/topic-server-msg.js";
import type { AgendaDeadlines } from "../src/application/agenda-deadlines.js";
import { createRateLimitGate } from "../src/application/rate-limit-gate.js";
import { createTokenStore } from "../src/application/token-store.js";
import { InMemoryRoomStore } from "../src/adapters/in-memory-room-store.js";
import { InMemoryRoomStateStore } from "../src/adapters/in-memory-room-state-store.js";
import type { AgendaState } from "@tasuki/agenda-core";
import { InMemoryTimerStore } from "../src/adapters/in-memory-timer-store.js";
import { FakeClock } from "../src/adapters/system-clock.js";
import type { MonotonicClock } from "../src/ports/monotonic-clock.js";
import type { AgendaServerMsg } from "../src/ports/agenda-server-msg.js";
import { SpyBroadcaster } from "./support/spy-broadcaster.js";
import { FakeCodeGen } from "./support/fake-code-gen.js";
import { spyHub } from "./support/hub.js";

const ROOM = "ROOM-A";

interface Sent {
  connId: string;
  msg: AgendaServerMsg;
}

interface Armed {
  atMs: number;
  onDue: (roomCode: string) => void;
}

interface Harness {
  handle: (connId: string, msg: unknown) => Promise<void>;
  store: InMemoryRoomStore;
  agendas: InMemoryRoomStateStore<AgendaState>;
  topics: InMemoryRoomStateStore<TopicState>;
  sent: Sent[];
  advance: (ms: number) => void;
  /** いま張られている期限（無ければ undefined） */
  armed: () => Armed | undefined;
  /** 張られた期限へ時計を進め、予約の呼び先を呼ぶ（本番の予約が発火したのと同じ） */
  fireArmed: () => void;
  /** 偽の予約を空にする（ハンドラが張り直すかを見分けるため） */
  dropArmed: () => void;
  /** ハンドラの `onDue` を直接呼ぶ */
  onDue: (roomCode: string) => void;
}

function setup(): Harness {
  const store = new InMemoryRoomStore();
  const agendas = new InMemoryRoomStateStore<AgendaState>();
  const sent: Sent[] = [];
  let now = 5_000;
  const monotonicClock: MonotonicClock = { now: () => now };
  const record = (ids: string[], msg: AgendaServerMsg): void => {
    for (const connId of ids) sent.push({ connId, msg });
  };
  let current: Armed | undefined;
  const deadlines: AgendaDeadlines = {
    arm: (_roomCode, atMs, onDue) => {
      current = { atMs, onDue };
    },
    clear: () => {
      current = undefined;
    },
    clearAll: () => {
      current = undefined;
    },
  };
  const broadcaster = makeAgendaBroadcaster({ store, agendas, clock: monotonicClock, send: record });
  const topics = new InMemoryRoomStateStore<TopicState>();
  // お題の配信も本物を通し、同じ記録で順と宛先を見る
  const topicBroadcaster = makeTopicBroadcaster({
    store,
    topics,
    send: (ids: string[], msg: TopicServerMsg) => record(ids, msg as unknown as AgendaServerMsg),
  });
  const handlers = makeAgendaHandlers({
    topicBroadcaster,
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
    agendas,
    broadcaster,
    send: (connId, msg) => record([connId], msg),
    monotonicClock,
    deadlines,
  });
  store.put({ code: ROOM, createdAt: 0, participants: [] });
  return {
    handle: (connId, msg) => handlers.handleMessage(connId, typeof msg === "string" ? msg : JSON.stringify(msg)),
    store,
    agendas,
    topics,
    sent,
    advance: (ms) => {
      now += ms;
    },
    armed: () => current,
    fireArmed: () => {
      if (current === undefined) throw new Error("張られた期限が無い");
      const { atMs, onDue } = current;
      now = Math.max(now, atMs);
      onDue(ROOM);
    },
    dropArmed: () => {
      current = undefined;
    },
    onDue: (roomCode) => handlers.onDue(roomCode),
  };
}

/** 進行タイマーの接続でルームへ参加し、記録を空にする。 */
async function joined(h: Harness, connId: string, name: string): Promise<void> {
  await h.handle(connId, { command: "room.join", code: ROOM, displayName: name });
  if (!h.sent.some((s) => s.connId === connId && s.msg.type === "room.joined")) {
    throw new Error(`前提の構築に失敗した: ${connId} が参加できていない`);
  }
  h.sent.length = 0;
}

const errorsTo = (h: Harness, connId: string): string[] =>
  h.sent.flatMap((s) => (s.connId === connId && s.msg.type === "error" ? [s.msg.code] : []));

const viewsTo = (h: Harness, connId: string): AgendaView[] =>
  h.sent.flatMap((s) => (s.connId === connId && s.msg.type === "agenda" ? [s.msg.state as AgendaView] : []));

/** 1 つ目は 60 秒で自動で次へ、2 つ目は 60 秒で待つ */
const SCENARIO = {
  title: "定例",
  steps: [
    { name: "ふりかえり", durationSec: 60, onTimeout: "advance" },
    { name: "まとめ", durationSec: 60, onTimeout: "wait" },
  ],
};

async function loadScenario(h: Harness, connId: string): Promise<void> {
  await h.handle(connId, { command: "agenda.scenario.set", scenario: SCENARIO });
  h.sent.length = 0;
}

/**
 * @requirements #429 メッセージ層
 */
describe("進行タイマーの接続でルームへ入る", () => {
  it("参加すると、本人へ参加の返事と既定の状態が 1 通届き、状態が保管される", async () => {
    // Given
    const h = setup();

    // When
    await h.handle("a-1", { command: "room.join", code: ROOM, displayName: "Alice" });

    // Then
    expect(h.sent.map((s) => s.msg.type as string)).toEqual(["room.joined", "agenda", "topic"]);
    expect(viewsTo(h, "a-1")).toHaveLength(1);
    expect(viewsTo(h, "a-1")[0]!.phase).toBe("idle");
    expect(h.agendas.get(ROOM)).toBeDefined();
  });

  it("参加と入り直しで、agenda の後に今のお題と一覧が本人にだけ届く", async () => {
    // Given: 一覧に 2 件あり、ほかの接続がいる
    const h = setup();
    await joined(h, "a-1", "Alice");
    const listed = addToList(INITIAL_TOPIC_STATE, ["甲", "乙"]).state;
    h.topics.put(ROOM, listed);

    // When: 新しく参加する
    await h.handle("a-2", { command: "room.join", code: ROOM, displayName: "Bob" });

    // Then
    const types = (connId: string) => h.sent.filter((s) => s.connId === connId).map((s) => s.msg.type as string);
    const topicTo = (connId: string) =>
      h.sent.find((s) => s.connId === connId && (s.msg.type as string) === "topic")?.msg as unknown as TopicServerMsg | undefined;
    expect(types("a-2")).toEqual(["room.joined", "agenda", "topic"]);
    expect(topicTo("a-2")).toEqual({ type: "topic", state: listed });
    expect(types("a-1")).not.toContain("topic");

    // When: 入り直す
    const first = h.sent.find((s) => s.connId === "a-2" && s.msg.type === "room.joined")!.msg as { participantId: string; resumeToken: string };
    h.sent.length = 0;
    await h.handle("a-3", { command: "room.join", code: ROOM, displayName: "Bob", participantId: first.participantId, resumeToken: first.resumeToken });

    // Then
    expect(types("a-3")).toEqual(["room.joined", "agenda", "topic"]);
    expect(topicTo("a-3")).toEqual({ type: "topic", state: listed });
  });

  it("agenda.sync と空振りした操作の送り直しには、お題を添えない", async () => {
    const h = setup();
    await joined(h, "a-1", "Alice");
    await h.handle("a-1", { command: "agenda.sync" });
    await h.handle("a-1", { command: "agenda.reset" });
    expect(h.sent.map((s) => s.msg.type as string)).toEqual(["agenda", "agenda"]);
  });

  it("途中参加（時計を 125_000ms 進めた後）に届く runElapsedMs は 125_000", async () => {
    // Given: 開始して 125_000ms 経った
    const h = setup();
    await joined(h, "a-1", "Alice");
    await loadScenario(h, "a-1");
    await h.handle("a-1", { command: "agenda.start" });
    h.advance(125_000);

    // When
    await h.handle("a-2", { command: "room.join", code: ROOM, displayName: "Bob" });

    // Then: 開始直後の 0 ではなく、送る時点の経過
    expect(viewsTo(h, "a-2")[0]!.runElapsedMs).toBe(125_000);
  });

  it("ハブとして在席している接続の agenda.start は NOT_IN_ROOM", async () => {
    // Given
    const h = setup();
    await joined(h, "a-1", "Alice");
    await loadScenario(h, "a-1");
    const room = h.store.get(ROOM)!;
    h.store.put({
      ...room,
      participants: [
        ...room.participants,
        { id: "p-hub", displayName: "Hub", connections: new Map([["hub-1", null]]), joinedAt: 1 },
      ],
    });

    // When
    await h.handle("hub-1", { command: "agenda.start" });

    // Then
    expect(errorsTo(h, "hub-1")).toEqual(["NOT_IN_ROOM"]);
    expect(h.agendas.get(ROOM)!.phase).toBe("idle");
  });

  it("room.create と room.check は拒む", async () => {
    const h = setup();
    await h.handle("a-1", { command: "room.create", displayName: "Alice" });
    await h.handle("a-1", { command: "room.check", code: ROOM });
    expect(errorsTo(h, "a-1")).toEqual(["INVALID_COMMAND", "INVALID_COMMAND"]);
  });

  it("形の不正なコマンドは INVALID_COMMAND、JSON でなければ INVALID_JSON", async () => {
    const h = setup();
    await h.handle("a-1", { command: "agenda.next" });
    await h.handle("a-1", "{");
    expect(errorsTo(h, "a-1")).toEqual(["INVALID_COMMAND", "INVALID_JSON"]);
  });
});

describe("操作の配信", () => {
  it("開始すると全員へ配られる", async () => {
    // Given
    const h = setup();
    await joined(h, "a-1", "Alice");
    await joined(h, "a-2", "Bob");
    await loadScenario(h, "a-1");

    // When
    await h.handle("a-1", { command: "agenda.start" });

    // Then
    expect(viewsTo(h, "a-1")[0]!.phase).toBe("running");
    expect(viewsTo(h, "a-2")[0]!.phase).toBe("running");
  });

  it("ID 違いの agenda.next は全員へ配らず、送り主にだけ現在の状態を 1 通", async () => {
    // Given
    const h = setup();
    await joined(h, "a-1", "Alice");
    await joined(h, "a-2", "Bob");
    await loadScenario(h, "a-1");
    await h.handle("a-1", { command: "agenda.start" });
    h.sent.length = 0;

    // When: 古い画面が s-9 を次へと押した
    await h.handle("a-2", { command: "agenda.next", stepId: "s-9" });

    // Then
    expect(viewsTo(h, "a-2")).toHaveLength(1);
    expect(viewsTo(h, "a-2")[0]!.currentId).toBe("s-1");
    expect(h.sent.filter((s) => s.connId === "a-1")).toEqual([]);
  });

  it("遷移の失敗は送り主にだけエラーを返し、配らない", async () => {
    // Given: シナリオが無いまま開始
    const h = setup();
    await joined(h, "a-1", "Alice");
    await joined(h, "a-2", "Bob");

    // When
    await h.handle("a-1", { command: "agenda.start" });

    // Then
    expect(errorsTo(h, "a-1")).toEqual(["AGENDA_EMPTY"]);
    expect(h.sent.filter((s) => s.connId === "a-2")).toEqual([]);
  });

  it("agenda.sync は送り主にだけ現在の状態を送る", async () => {
    const h = setup();
    await joined(h, "a-1", "Alice");
    await joined(h, "a-2", "Bob");

    await h.handle("a-1", { command: "agenda.sync" });

    expect(viewsTo(h, "a-1")).toHaveLength(1);
    expect(h.sent.filter((s) => s.connId === "a-2")).toEqual([]);
  });
});

describe("自動で次へ進む期限の予約", () => {
  it("advance のステップで開始すると、開始の単調時計 + 持ち時間に期限が張られる", async () => {
    // Given
    const h = setup();
    await joined(h, "a-1", "Alice");
    await loadScenario(h, "a-1");

    // When: 開始は単調時計 5_000
    await h.handle("a-1", { command: "agenda.start" });

    // Then
    expect(h.armed()!.atMs).toBe(65_000);
  });

  it("wait のステップでは期限を張らない（次へ進んだ先が wait なら予約を消す）", async () => {
    // Given
    const h = setup();
    await joined(h, "a-1", "Alice");
    await loadScenario(h, "a-1");
    await h.handle("a-1", { command: "agenda.start" });

    // When: 手で次へ（s-2 は wait）
    await h.handle("a-1", { command: "agenda.next", stepId: "s-1" });

    // Then
    expect(h.armed()).toBeUndefined();
  });

  it("extend で期限が 60_000ms 後ろへ張り直され、元の期限では進まず新しい期限で進む", async () => {
    // Given
    const h = setup();
    await joined(h, "a-1", "Alice");
    await loadScenario(h, "a-1");
    await h.handle("a-1", { command: "agenda.start" });
    const original = h.armed()!.atMs;

    // When
    await h.handle("a-1", { command: "agenda.extend", stepId: "s-1", minutes: 1 });

    // Then: 張り直された期限は 60_000ms 後ろ
    expect(h.armed()!.atMs).toBe(original + 60_000);

    // 元の期限で呼んでも進まない
    h.advance(original - 5_000);
    h.onDue(ROOM);
    expect(h.agendas.get(ROOM)!.currentId).toBe("s-1");

    // 張られた新しい期限で発火すると進む
    h.fireArmed();
    expect(h.agendas.get(ROOM)!.currentId).toBe("s-2");
  });

  it("期限で進むと全員へ配られ、次が wait なら予約は消える", async () => {
    // Given
    const h = setup();
    await joined(h, "a-1", "Alice");
    await joined(h, "a-2", "Bob");
    await loadScenario(h, "a-1");
    await h.handle("a-1", { command: "agenda.start" });
    h.sent.length = 0;

    // When
    h.fireArmed();

    // Then
    expect(viewsTo(h, "a-1")[0]!.currentId).toBe("s-2");
    expect(viewsTo(h, "a-2")[0]!.currentId).toBe("s-2");
    expect(h.armed()).toBeUndefined();
  });

  it("pause で予約が消え、resume で残りの分だけ後ろに張り直される", async () => {
    // Given: 開始（5_000）から 20_000ms 後に一時停止
    const h = setup();
    await joined(h, "a-1", "Alice");
    await loadScenario(h, "a-1");
    await h.handle("a-1", { command: "agenda.start" });
    h.advance(20_000);

    // When
    await h.handle("a-1", { command: "agenda.pause" });

    // Then
    expect(h.armed()).toBeUndefined();

    // When: 10_000ms 止めてから再開（now = 35_000、残り 40_000ms）
    h.advance(10_000);
    await h.handle("a-1", { command: "agenda.resume" });

    // Then
    expect(h.armed()!.atMs).toBe(75_000);
  });

  it("手で次へ進んだあと、元の期限の onDue が来ても二重に進まない（advance → advance → wait）", async () => {
    // Given: s-1（advance）を開始し、元の期限の呼び先を控える
    const h = setup();
    await joined(h, "a-1", "Alice");
    await loadScenario(h, "a-1");
    await h.handle("a-1", { command: "agenda.start" });
    const original = h.armed()!;

    // When: 手で s-2 へ進めてから、元の期限の呼び先を期限の時刻に呼ぶ
    await h.handle("a-1", { command: "agenda.next", stepId: "s-1" });
    h.advance(original.atMs - 5_000);
    original.onDue(ROOM);

    // Then: s-2 のまま（完了へ進まない）
    expect(h.agendas.get(ROOM)!.currentId).toBe("s-2");
    expect(h.agendas.get(ROOM)!.phase).toBe("running");
  });

  it("agenda.reset で期限の予約が消える", async () => {
    // Given
    const h = setup();
    await joined(h, "a-1", "Alice");
    await loadScenario(h, "a-1");
    await h.handle("a-1", { command: "agenda.start" });
    expect(h.armed()).toBeDefined();

    // When
    await h.handle("a-1", { command: "agenda.reset" });

    // Then
    expect(h.armed()).toBeUndefined();
  });

  it("期限前に onDue が来ても状態は変わらず、予約は状態の期限に張り直される", async () => {
    // Given: 開始して予約が張られている
    const h = setup();
    await joined(h, "a-1", "Alice");
    await loadScenario(h, "a-1");
    await h.handle("a-1", { command: "agenda.start" });
    const at = h.armed()!.atMs;
    h.dropArmed(); // 予約が失われた状態にする（張り直しが無ければ空のまま）
    h.sent.length = 0;

    // When: 期限前に呼ぶ
    h.onDue(ROOM);

    // Then: 配られず、予約は状態の期限に張り直されている
    expect(h.sent).toEqual([]);
    expect(h.armed()?.atMs).toBe(at);
  });

  it("onDue はルームが消えていたら予約を消して何もしない", async () => {
    // Given
    const h = setup();
    await joined(h, "a-1", "Alice");
    await loadScenario(h, "a-1");
    await h.handle("a-1", { command: "agenda.start" });
    h.store.remove(ROOM);
    h.agendas.remove(ROOM);
    h.sent.length = 0;

    // When
    h.onDue(ROOM);

    // Then
    expect(h.armed()).toBeUndefined();
    expect(h.sent).toEqual([]);
    expect(h.agendas.get(ROOM)).toBeUndefined();
  });
});

/**
 * 期限を過ぎたのに予約がまだ発火していない間に届いた操作は、**自動で次へ進めた後の状態**に当てる。
 * 予約の発火は遅れうる（イベントループの混雑）。その隙に届いた操作が古い区切りに当たると、所要が持ち時間を超えて確定し、
 * 一時停止なら終わったはずの区切りで止まる。
 */
describe("期限を過ぎた状態に届いた操作", () => {
  it("期限の後（予約の発火前）の agenda.pause は次の区切りで止め、終えた区切りの所要は持ち時間ちょうど", async () => {
    // Given: s-1（advance・60 秒）を 5_000 に開始し、期限 65_000 を 10_000ms 過ぎた。予約はまだ発火していない
    const h = setup();
    await joined(h, "a-1", "Alice");
    await loadScenario(h, "a-1");
    await h.handle("a-1", { command: "agenda.start" });
    h.advance(70_000);

    // When
    await h.handle("a-1", { command: "agenda.pause" });

    // Then: s-2 へ進んだうえで止まり、s-2 の計時は期限からの 10_000ms
    const state = h.agendas.get(ROOM)!;
    expect(state.currentId).toBe("s-2");
    expect(state.phase).toBe("paused");
    expect(state.accumulatedMs).toBe(10_000);
    expect(state.steps[0]!.spentMs).toBe(60_000);
  });

  it("期限の後に古い画面から届いた s-1 の agenda.next は、進めた後の状態では何もしない（進むのは 1 回だけ）", async () => {
    // Given
    const h = setup();
    await joined(h, "a-1", "Alice");
    await loadScenario(h, "a-1");
    await h.handle("a-1", { command: "agenda.start" });
    h.advance(70_000);

    // When
    await h.handle("a-1", { command: "agenda.next", stepId: "s-1" });

    // Then: s-2 は期限ちょうど（65_000）に始まったまま動いている（手の次へで 75_000 に始め直していない）
    const state = h.agendas.get(ROOM)!;
    expect(state.currentId).toBe("s-2");
    expect(state.phase).toBe("running");
    expect(state.stepStartedAt).toBe(65_000);
    expect(state.steps[0]!.spentMs).toBe(60_000);
  });

  it("操作が失敗しても、自動で次へ進めた状態は保管して全員へ配る", async () => {
    // Given
    const h = setup();
    await joined(h, "a-1", "Alice");
    await joined(h, "a-2", "Bob");
    await loadScenario(h, "a-1");
    await h.handle("a-1", { command: "agenda.start" });
    h.advance(70_000);
    h.sent.length = 0;

    // When: 開始済みなので失敗する
    await h.handle("a-1", { command: "agenda.start" });

    // Then
    expect(errorsTo(h, "a-1")).toEqual(["AGENDA_ALREADY_STARTED"]);
    expect(h.agendas.get(ROOM)!.currentId).toBe("s-2");
    expect(viewsTo(h, "a-2").map((v) => v.currentId)).toEqual(["s-2"]);
  });
});

/**
 * @requirements #455
 */
describe("シナリオの上限（境界のスキーマ）", () => {
  const stepOf = (durationSec: number) => ({ name: "s", durationSec, onTimeout: "wait" });
  const setScenario = (steps: unknown[]) => ({
    command: "agenda.scenario.set" as const,
    scenario: { title: "長い会", steps },
  });

  it("合計 720 分（120 分 × 6）のシナリオは受けて全員へ配る", async () => {
    // Given
    const h = setup();
    await joined(h, "a-1", "Alice");
    await joined(h, "a-2", "Bob");
    h.sent.length = 0;

    // When
    await h.handle("a-1", setScenario(Array.from({ length: 6 }, () => stepOf(7200))));

    // Then
    expect(errorsTo(h, "a-1")).toEqual([]);
    expect(viewsTo(h, "a-2").at(-1)!.steps).toHaveLength(6);
  });

  it("合計 721 分（120 分 × 6 ＋ 1 分）は送り主にだけ INVALID_COMMAND を返し、配らない", async () => {
    // Given
    const h = setup();
    await joined(h, "a-1", "Alice");
    await joined(h, "a-2", "Bob");
    h.sent.length = 0;

    // When
    await h.handle("a-1", setScenario([...Array.from({ length: 6 }, () => stepOf(7200)), stepOf(60)]));

    // Then
    expect(errorsTo(h, "a-1")).toEqual(["INVALID_COMMAND"]);
    expect(h.sent.filter((s) => s.connId === "a-2")).toEqual([]);
  });

  it("40 ステップ（各 1 分）は受け、41 ステップは INVALID_COMMAND", async () => {
    // Given
    const h = setup();
    await joined(h, "a-1", "Alice");
    await joined(h, "a-2", "Bob");
    h.sent.length = 0;

    // When: 40 ステップ
    await h.handle("a-1", setScenario(Array.from({ length: 40 }, () => stepOf(60))));

    // Then
    expect(errorsTo(h, "a-1")).toEqual([]);
    expect(viewsTo(h, "a-1").at(-1)!.steps).toHaveLength(40);

    // When: 41 ステップ
    h.sent.length = 0;
    await h.handle("a-1", setScenario(Array.from({ length: 41 }, () => stepOf(60))));

    // Then
    expect(errorsTo(h, "a-1")).toEqual(["INVALID_COMMAND"]);
    // 誰にも配られず、ルームの状態は 40 ステップのまま
    expect(h.sent.filter((s) => s.connId === "a-2")).toEqual([]);
    h.sent.length = 0;
    await h.handle("a-2", { command: "agenda.sync" });
    expect(viewsTo(h, "a-2").at(-1)!.steps).toHaveLength(40);
  });
});

describe("ログ", () => {
  // console の見張りは、検査が落ちても必ず外す
  afterEach(() => mock.restore());

  it("ステップの名前を入れて一通り操作しても、console へ何も書かない", async () => {
    // Given
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) => spyOn(console, m));
    const h = setup();
    await joined(h, "a-1", "Alice");

    // When
    await loadScenario(h, "a-1");
    await h.handle("a-1", { command: "agenda.start" });
    await h.handle("a-1", { command: "agenda.pause" });
    await h.handle("a-1", { command: "agenda.resume" });
    await h.handle("a-1", { command: "agenda.extend", stepId: "s-1", minutes: 3 });
    // 張られた期限が来て自動で進む経路（onDue）と、状態の同期も通す
    h.fireArmed();
    await h.handle("a-1", { command: "agenda.sync" });
    await h.handle("a-1", { command: "agenda.skip", stepId: "s-2", skipped: true });
    await h.handle("a-1", { command: "agenda.next", stepId: "s-9" });
    await h.handle("a-1", { command: "agenda.reset" });

    // Then
    expect(spies.flatMap((s) => s.mock.calls)).toEqual([]);
  });
});

/**
 * 「次へ」の直後の取り消し（#771）。手で押した次へも、時間切れの自動の次へも、最後の終了も、
 * 進んでから `UNDO_WINDOW_MS`（10 秒）の間だけ誰でも一手で戻せる。期限の判断はサーバーが単調時計で持つ。
 */
describe("agenda.undo（直前の進みの取り消し）", () => {
  /** s-1（advance・60 秒）を 5_000 に開始した後、全員へ配られた記録を空にする */
  async function started(): Promise<Harness> {
    const h = setup();
    await joined(h, "a-1", "Alice");
    await joined(h, "a-2", "Bob");
    await loadScenario(h, "a-1");
    await h.handle("a-1", { command: "agenda.start" });
    h.sent.length = 0;
    return h;
  }

  it("次へを押すと、進んだ先と残りが全員の画面へ載る", async () => {
    const h = await started();
    h.advance(10_000);
    await h.handle("a-1", { command: "agenda.next", stepId: "s-1" });
    for (const id of ["a-1", "a-2"]) expect(viewsTo(h, id).at(-1)!.undo).toEqual({ toId: "s-2", seq: 1, remainingMs: 10_000 });
  });

  it("別の人が取り消すと、前のステップが続きから進み、全員の画面から取り消しが消える", async () => {
    const h = await started();
    h.advance(10_000);
    await h.handle("a-1", { command: "agenda.next", stepId: "s-1" });
    h.advance(3_000);
    h.sent.length = 0;

    await h.handle("a-2", { command: "agenda.undo", toId: "s-2", seq: 1 });

    for (const id of ["a-1", "a-2"]) {
      const v = viewsTo(h, id).at(-1)!;
      expect(v).toMatchObject({ phase: "running", currentId: "s-1", undo: null });
      // 5_000 に始めた s-1 が、取り消した 18_000 まで続いていた
      expect(v.stepTimerMs).toBe(13_000);
    }
    expect(errorsTo(h, "a-2")).toEqual([]);
  });

  it("取り消すと、戻した区切りの期限が張り直される（自動で次へが続きから効く）", async () => {
    const h = await started();
    h.advance(10_000);
    await h.handle("a-1", { command: "agenda.next", stepId: "s-1" });
    expect(h.armed()).toBeUndefined();

    await h.handle("a-2", { command: "agenda.undo", toId: "s-2", seq: 1 });

    expect(h.armed()?.atMs).toBe(65_000);
  });

  it("進んだ先と違う ID・もう取り消した後の取り消しは、全員へ配らず送り主にだけ現在の状態を返す", async () => {
    const h = await started();
    h.advance(10_000);
    await h.handle("a-1", { command: "agenda.next", stepId: "s-1" });
    h.sent.length = 0;

    await h.handle("a-2", { command: "agenda.undo", toId: "s-9", seq: 1 });
    expect(viewsTo(h, "a-2")).toHaveLength(1);
    expect(viewsTo(h, "a-2")[0]!.currentId).toBe("s-2");
    expect(h.sent.filter((s) => s.connId === "a-1")).toEqual([]);

    await h.handle("a-2", { command: "agenda.undo", toId: "s-2", seq: 1 });
    h.sent.length = 0;
    await h.handle("a-1", { command: "agenda.undo", toId: "s-2", seq: 1 });
    expect(viewsTo(h, "a-1")).toHaveLength(1);
    expect(viewsTo(h, "a-1")[0]!.currentId).toBe("s-1");
    expect(h.sent.filter((s) => s.connId === "a-2")).toEqual([]);
  });

  it("期限（10 秒）を過ぎたら取り消せない（境目の 1ms は agenda-core の単体で守る）", async () => {
    const h = await started();
    h.advance(10_000);
    await h.handle("a-1", { command: "agenda.next", stepId: "s-1" });
    h.advance(10_000);
    h.sent.length = 0;
    await h.handle("a-2", { command: "agenda.undo", toId: "s-2", seq: 1 });
    expect(viewsTo(h, "a-2")[0]!.currentId).toBe("s-2");
    expect(viewsTo(h, "a-2")[0]!.undo).toBeNull();
    expect(h.sent.filter((s) => s.connId === "a-1")).toEqual([]);
  });

  it("最後のステップでの終了も取り消せて、最後のステップが続きから進む", async () => {
    const h = await started();
    h.advance(10_000);
    await h.handle("a-1", { command: "agenda.next", stepId: "s-1" });
    h.advance(20_000);
    await h.handle("a-1", { command: "agenda.next", stepId: "s-2" });
    expect(viewsTo(h, "a-2").at(-1)).toMatchObject({ phase: "finished", undo: { toId: null } });
    h.advance(2_000);
    h.sent.length = 0;

    await h.handle("a-2", { command: "agenda.undo", toId: null, seq: 2 });

    expect(viewsTo(h, "a-1").at(-1)).toMatchObject({ phase: "running", currentId: "s-2", undo: null });
  });

  it("自動で次へ進んだのを取り消すと、進む前の位相で戻り、その区切りの予約は張られない（すぐまた自動で進まない）", async () => {
    const h = await started();
    // s-1 の期限は 65_000。予約の発火前（68_000）に取り消す
    h.advance(63_000);
    // 予約の発火前でも、操作は自動で次へ進めた後の状態（s-2・進んだのは期限の 65_000）に当たる
    await h.handle("a-2", { command: "agenda.undo", toId: "s-2", seq: 1 });
    const v = viewsTo(h, "a-2").at(-1)!;
    expect(v).toMatchObject({ phase: "running", currentId: "s-1", undo: null });
    expect(v.stepTimerMs).toBe(63_000);
    expect(h.armed()).toBeUndefined();
    h.advance(600_000);
    await h.handle("a-1", { command: "agenda.sync" });
    expect(viewsTo(h, "a-1").at(-1)).toMatchObject({ phase: "running", currentId: "s-1" });
  });

  it("取り消した後に一時停止・再開で予約が張り直されても、止めた区切りは自動で進まず、人の次へで進む", async () => {
    const h = await started();
    h.advance(63_000);
    await h.handle("a-2", { command: "agenda.undo", toId: "s-2", seq: 1 });
    h.advance(2_000);
    await h.handle("a-1", { command: "agenda.pause" });
    h.advance(120_000);
    await h.handle("a-1", { command: "agenda.resume" });
    // 再開で予約を張り直しても、期限は過去のまま発火しない（止めた区切り）
    expect(h.armed()).toBeUndefined();
    h.advance(10_000);
    h.sent.length = 0;
    await h.handle("a-1", { command: "agenda.sync" });
    expect(viewsTo(h, "a-1").at(-1)).toMatchObject({ phase: "running", currentId: "s-1", undo: null });
    // 人の「次へ」で進む。所要は実際の経過（開始 5_000 から押した 200_000 までの 195_000）
    await h.handle("a-1", { command: "agenda.next", stepId: "s-1" });
    const v = viewsTo(h, "a-2").at(-1)!;
    expect(v).toMatchObject({ phase: "running", currentId: "s-2" });
    expect(v.steps[0]!.spentMs).toBe(195_000);
  });

  it("取り消した後に同じ先へもう一度進むと、遅れて届いた古い取り消し（通番 1）は当たらず、新しい進み（通番 2）が戻らない", async () => {
    const h = await started();
    h.advance(10_000);
    await h.handle("a-1", { command: "agenda.next", stepId: "s-1" });
    await h.handle("a-2", { command: "agenda.undo", toId: "s-2", seq: 1 });
    h.advance(1_000);
    await h.handle("a-1", { command: "agenda.next", stepId: "s-1" });
    h.sent.length = 0;
    // 古い画面から、前の進みの取り消しが遅れて届く
    await h.handle("a-2", { command: "agenda.undo", toId: "s-2", seq: 1 });
    expect(viewsTo(h, "a-2")).toHaveLength(1);
    expect(viewsTo(h, "a-2")[0]).toMatchObject({ currentId: "s-2", undo: { toId: "s-2", seq: 2 } });
    expect(h.sent.filter((s) => s.connId === "a-1")).toEqual([]);
  });

  it("次へ → 取り消す → 取り消し前の画面（通番 0）の「次へ」は、もう一度進まず、送り主にだけいまの全体を返す（#833）", async () => {
    const h = await started();
    h.advance(10_000);
    await h.handle("a-1", { command: "agenda.next", stepId: "s-1", seq: 0 });
    await h.handle("a-1", { command: "agenda.undo", toId: "s-2", seq: 1 });
    h.sent.length = 0;
    // B（a-2）の画面は進む前（s-1・通番 0）のまま
    await h.handle("a-2", { command: "agenda.next", stepId: "s-1", seq: 0 });
    expect(viewsTo(h, "a-2")).toHaveLength(1);
    expect(viewsTo(h, "a-2")[0]).toMatchObject({ currentId: "s-1", advanceSeq: 1 });
    expect(h.sent.filter((s) => s.connId === "a-1")).toEqual([]);
  });

  it("取り消した後の画面（通番 1）から押した「次へ」は進む（#833）", async () => {
    const h = await started();
    h.advance(10_000);
    await h.handle("a-1", { command: "agenda.next", stepId: "s-1", seq: 0 });
    await h.handle("a-1", { command: "agenda.undo", toId: "s-2", seq: 1 });
    h.sent.length = 0;
    await h.handle("a-2", { command: "agenda.next", stepId: "s-1", seq: 1 });
    for (const id of ["a-1", "a-2"]) expect(viewsTo(h, id).at(-1)).toMatchObject({ currentId: "s-2", advanceSeq: 2 });
  });

  it("通番を載せない「次へ」（古い画面）は、取り消しの後でも今までどおり stepId だけで判断して進む（#833）", async () => {
    const h = await started();
    h.advance(10_000);
    await h.handle("a-1", { command: "agenda.next", stepId: "s-1" });
    await h.handle("a-1", { command: "agenda.undo", toId: "s-2", seq: 1 });
    h.sent.length = 0;
    await h.handle("a-2", { command: "agenda.next", stepId: "s-1" });
    expect(viewsTo(h, "a-2").at(-1)).toMatchObject({ currentId: "s-2" });
    expect(errorsTo(h, "a-2")).toEqual([]);
  });

  it("形の不正な通番（負・文字列）の agenda.next は INVALID_COMMAND", async () => {
    const h = await started();
    await h.handle("a-1", { command: "agenda.next", stepId: "s-1", seq: -1 });
    await h.handle("a-1", { command: "agenda.next", stepId: "s-1", seq: "0" });
    expect(errorsTo(h, "a-1")).toEqual(["INVALID_COMMAND", "INVALID_COMMAND"]);
  });

  it("開始前の取り消しは AGENDA_NOT_STARTED を送り主にだけ返す", async () => {
    const h = setup();
    await joined(h, "a-1", "Alice");
    await joined(h, "a-2", "Bob");
    await h.handle("a-1", { command: "agenda.undo", toId: "s-2", seq: 1 });
    expect(errorsTo(h, "a-1")).toEqual(["AGENDA_NOT_STARTED"]);
    expect(h.sent.filter((s) => s.connId === "a-2")).toEqual([]);
  });

  it("形の不正な取り消し（toId が無い）は INVALID_COMMAND", async () => {
    const h = await started();
    await h.handle("a-1", { command: "agenda.undo" });
    expect(errorsTo(h, "a-1")).toEqual(["INVALID_COMMAND"]);
  });
});

/**
 * 済んだステップへ戻る（#771 の 2 切れ目）。期限は無く、誰でも戻せる。戻した後は一時停止。
 */
describe("agenda.back（済んだステップへ戻る）", () => {
  /** s-1 を 5_000 に始め、10 秒後に次へで s-2 へ進んだ後（通番 1）、記録を空にする */
  async function atSecond(): Promise<Harness> {
    const h = setup();
    await joined(h, "a-1", "Alice");
    await joined(h, "a-2", "Bob");
    await loadScenario(h, "a-1");
    await h.handle("a-1", { command: "agenda.start" });
    h.advance(10_000);
    await h.handle("a-1", { command: "agenda.next", stepId: "s-1" });
    h.sent.length = 0;
    return h;
  }

  it("別の人が済んだステップの行から戻すと、全員の画面でそのステップが一時停止になり、後ろは未着手に戻る", async () => {
    const h = await atSecond();
    // 取り消しの窓（10 秒）を過ぎてから戻す
    h.advance(30_000);

    await h.handle("a-2", { command: "agenda.back", toId: "s-1", seq: 1 });

    for (const id of ["a-1", "a-2"]) {
      const v = viewsTo(h, id).at(-1)!;
      expect(v).toMatchObject({ phase: "paused", currentId: "s-1", undo: null, stepTimerMs: 10_000 });
      expect(v.steps.map((x) => x.spentMs)).toEqual([null, null]);
    }
    expect(errorsTo(h, "a-2")).toEqual([]);
  });

  it("戻すと期限の予約は消える（一時停止中は自動で次へが働かない）", async () => {
    const h = await atSecond();
    h.advance(30_000);
    await h.handle("a-2", { command: "agenda.back", toId: "s-1", seq: 1 });
    expect(h.armed()).toBeUndefined();
  });

  it("再開すると、確定していた所要の続きから期限が張られる", async () => {
    const h = await atSecond();
    h.advance(30_000);
    await h.handle("a-2", { command: "agenda.back", toId: "s-1", seq: 1 });
    h.advance(5_000);
    await h.handle("a-1", { command: "agenda.resume" });
    // 開始 5_000・戻した 45_000・再開 50_000。再開 + 残り（60_000 − 確定した所要 10_000）
    expect(h.armed()?.atMs).toBe(100_000);
  });

  it("通番が古い押下は、全員へ配らず送り主にだけ現在の状態を返す（二重に戻らない）", async () => {
    const h = await atSecond();
    await h.handle("a-2", { command: "agenda.back", toId: "s-1", seq: 1 });
    h.sent.length = 0;

    await h.handle("a-1", { command: "agenda.back", toId: "s-1", seq: 1 });

    expect(viewsTo(h, "a-1")).toHaveLength(1);
    expect(viewsTo(h, "a-1")[0]).toMatchObject({ phase: "paused", currentId: "s-1" });
    expect(h.sent.filter((s) => s.connId === "a-2")).toEqual([]);
  });

  it("通番がいまと違う押下（戻り先は済んだステップのまま）は、戻さず送り主にだけ現在の状態を返す", async () => {
    const h = await atSecond();
    await h.handle("a-2", { command: "agenda.back", toId: "s-1", seq: 0 });
    expect(viewsTo(h, "a-2")).toHaveLength(1);
    expect(viewsTo(h, "a-2")[0]).toMatchObject({ phase: "running", currentId: "s-2" });
    expect(h.sent.filter((s) => s.connId === "a-1")).toEqual([]);
  });

  it("戻した後は、直前の進みの取り消しが当たらない", async () => {
    const h = await atSecond();
    await h.handle("a-2", { command: "agenda.back", toId: "s-1", seq: 1 });
    h.sent.length = 0;
    await h.handle("a-1", { command: "agenda.undo", toId: "s-2", seq: 1 });
    expect(viewsTo(h, "a-1")[0]).toMatchObject({ currentId: "s-1", undo: null });
    expect(h.sent.filter((s) => s.connId === "a-2")).toEqual([]);
  });

  it("開始前は AGENDA_NOT_STARTED を送り主にだけ返す", async () => {
    const h = setup();
    await joined(h, "a-1", "Alice");
    await joined(h, "a-2", "Bob");
    await h.handle("a-1", { command: "agenda.back", toId: "s-1", seq: 0 });
    expect(errorsTo(h, "a-1")).toEqual(["AGENDA_NOT_STARTED"]);
    expect(h.sent.filter((s) => s.connId === "a-2")).toEqual([]);
  });

  it("形の不正な戻り（toId が null・通番が無い）は INVALID_COMMAND", async () => {
    const h = await atSecond();
    await h.handle("a-1", { command: "agenda.back", toId: null, seq: 1 });
    await h.handle("a-1", { command: "agenda.back", toId: "s-1" });
    expect(errorsTo(h, "a-1")).toEqual(["INVALID_COMMAND", "INVALID_COMMAND"]);
  });
});

/**
 * @requirements #942 「あとで話す」置き場
 */
describe("置き場（あとで話す）", () => {
  const parkingOf = (h: Harness, connId: string) => viewsTo(h, connId).at(-1)!.parking.map((i) => i.text);

  it("置くと全員に配り、消すと全員から消える。最初からやり直しても残る", async () => {
    const h = setup();
    await joined(h, "a-1", "Alice");
    await joined(h, "a-2", "Bob");
    await loadScenario(h, "a-1");
    await h.handle("a-1", { command: "agenda.start" });
    await h.handle("a-2", { command: "agenda.parking.add", text: "採用の話" });
    expect(parkingOf(h, "a-1")).toEqual(["採用の話"]);
    expect(parkingOf(h, "a-2")).toEqual(["採用の話"]);

    await h.handle("a-1", { command: "agenda.reset" });
    expect(parkingOf(h, "a-2")).toEqual(["採用の話"]);

    await h.handle("a-1", { command: "agenda.parking.remove", id: h.agendas.get(ROOM)!.parking.items[0]!.id });
    expect(parkingOf(h, "a-2")).toEqual([]);
  });

  it("断りは理由のコードを送り主にだけ返し、状態を変えない", async () => {
    const h = setup();
    await joined(h, "a-1", "Alice");
    await joined(h, "a-2", "Bob");
    await h.handle("a-1", { command: "agenda.parking.add", text: "  " });
    await h.handle("a-1", { command: "agenda.parking.add", text: "x".repeat(81) });
    expect(errorsTo(h, "a-1")).toEqual(["PARKING_BLANK", "PARKING_TOO_LONG"]);
    expect(h.sent.filter((s) => s.connId === "a-2")).toEqual([]);
    expect(h.agendas.get(ROOM)!.parking.items).toEqual([]);
  });

  it("中身をログに出さない", async () => {
    const spies = [spyOn(console, "log"), spyOn(console, "warn"), spyOn(console, "error"), spyOn(console, "info")];
    spies.forEach((s) => s.mockImplementation(() => undefined));
    try {
      const h = setup();
      await joined(h, "a-1", "Alice");
      await h.handle("a-1", { command: "agenda.parking.add", text: "秘密の話題" });
      await h.handle("a-1", { command: "agenda.parking.add", text: "秘密の話題\n" + "x" });
      expect(spies.flatMap((s) => s.mock.calls).join(" ")).not.toContain("秘密の話題");
    } finally {
      spies.forEach((s) => s.mockRestore());
    }
  });
});
