/**
 * ダイス（`?tool=dice`）のメッセージ層（#725）。
 *
 * 依存はフェイクで組む。**配信は本物の `makeDiceBroadcaster`** を通し、送り先の記録（`sent`）で観測する。
 * 時計は単調時計の偽物（手で進める）。**転がり終わるまでの待ちは偽の時計を進めて見る**（実 WS では待たない）。
 * 伏せた出目の検査は、送った値を **JSON の生テキストにして** `"value"`・`"total"` の有無を見る。
 */
import { describe, expect, it } from "bun:test";
import { createTokenBucketLimiter, DEFAULT_CAPACITY, DEFAULT_REFILL_PER_SEC } from "@tasuki/rate-limit";
import { rollDurationMs, type DiceCommand, type DiceView } from "@tasuki/dice-core";
import { makeDiceHandlers } from "../src/application/dice-handlers.js";
import { makeDiceBroadcaster } from "../src/application/dice-broadcast.js";
import { createRateLimitGate } from "../src/application/rate-limit-gate.js";
import { createTokenStore } from "../src/application/token-store.js";
import { InMemoryRoomStore } from "../src/adapters/in-memory-room-store.js";
import { InMemoryDiceStore } from "../src/adapters/in-memory-dice-store.js";
import { InMemoryTimerStore } from "../src/adapters/in-memory-timer-store.js";
import { FakeClock } from "../src/adapters/system-clock.js";
import type { MonotonicClock } from "../src/ports/monotonic-clock.js";
import type { DiceServerMsg } from "../src/ports/dice-server-msg.js";
import { SpyBroadcaster } from "./support/spy-broadcaster.js";
import { FakeCodeGen } from "./support/fake-code-gen.js";
import { spyHub } from "./support/hub.js";

const ROOM = "ROOM-A";
const WALL = 1_000_000;
const MONO_START = 5_000;

/** 2D6 の演出の長さ（個数 2） */
const D2 = rollDurationMs(2);

interface Sent {
  connId: string;
  msg: DiceServerMsg;
}

interface Harness {
  handle: (connId: string, msg: unknown) => Promise<void>;
  store: InMemoryRoomStore;
  dices: InMemoryDiceStore;
  sent: Sent[];
  advance: (ms: number) => void;
  /** 次の乱数の返り値を差し替える（既定は常に 2 ＝ どの面でも「3」の目） */
  setRandom: (fn: (n: number) => number) => void;
}

function setup(): Harness {
  const store = new InMemoryRoomStore();
  const dices = new InMemoryDiceStore();
  const sent: Sent[] = [];
  let now = MONO_START;
  let randomInt: (n: number) => number = () => 2;
  const monotonicClock: MonotonicClock = { now: () => now };
  const clock = new FakeClock(WALL);
  const record = (connId: string, msg: DiceServerMsg): void => {
    sent.push({ connId, msg });
  };
  const broadcaster = makeDiceBroadcaster({ store, dices, clock: monotonicClock, send: record });
  const handlers = makeDiceHandlers({
    store,
    timers: new InMemoryTimerStore(),
    clock,
    codeGen: new FakeCodeGen(),
    tokenStore: createTokenStore(),
    rateLimitGate: createRateLimitGate(
      createTokenBucketLimiter({ capacity: DEFAULT_CAPACITY, refillPerSec: DEFAULT_REFILL_PER_SEC }),
    ),
    hub: spyHub(),
    timerBroadcaster: new SpyBroadcaster(),
    dices,
    broadcaster,
    send: record,
    monotonicClock,
    random: { randomInt: (n) => randomInt(n) },
  });
  store.put({ code: ROOM, createdAt: 0, participants: [] });
  return {
    handle: (connId, msg) => handlers.handleMessage(connId, typeof msg === "string" ? msg : JSON.stringify(msg)),
    store,
    dices,
    sent,
    advance: (ms) => {
      now += ms;
    },
    setRandom: (fn) => {
      randomInt = fn;
    },
  };
}

/** ダイスの接続でルームへ参加し、記録を空にする。 */
async function joined(h: Harness, connId: string, name: string): Promise<void> {
  await h.handle(connId, { command: "room.join", code: ROOM, displayName: name });
  if (!h.sent.some((s) => s.connId === connId && s.msg.type === "room.joined")) {
    throw new Error(`前提の構築に失敗した: ${connId} が参加できていない`);
  }
  h.sent.length = 0;
}

const errorsTo = (h: Harness, connId: string): string[] =>
  h.sent.flatMap((s) => (s.connId === connId && s.msg.type === "error" ? [s.msg.code] : []));

const viewsTo = (h: Harness, connId: string): DiceView[] =>
  h.sent.flatMap((s) => (s.connId === connId && s.msg.type === "dice" ? [s.msg.state] : []));

const lastView = (h: Harness, connId: string): DiceView => {
  const view = viewsTo(h, connId).at(-1);
  if (view === undefined) throw new Error(`前提の構築に失敗した: ${connId} に写しが届いていない`);
  return view;
};

/** その接続へ送った**全フレームの生テキスト**（パースした後の値でなく、wire に載る文字列で見る） */
const rawTo = (h: Harness, connId: string): string =>
  h.sent
    .filter((s) => s.connId === connId)
    .map((s) => JSON.stringify(s.msg))
    .join("\n");

const roll2d6 = (secret: boolean): DiceCommand => ({
  command: "dice.roll",
  terms: [{ count: 2, sides: 6, color: "ruby" }],
  modifier: 0,
  secret,
});

/**
 * @requirements #725 メッセージ層
 */
describe("ダイスの接続でルームへ入る", () => {
  it("参加すると、本人へ参加の返事と空の記録が 1 通届き、状態が保管される", async () => {
    // Given
    const h = setup();

    // When
    await h.handle("a-1", { command: "room.join", code: ROOM, displayName: "Alice" });

    // Then
    expect(h.sent.map((s) => s.msg.type)).toEqual(["room.joined", "dice"]);
    expect(lastView(h, "a-1").rolls).toEqual([]);
    expect(h.dices.get(ROOM)).toBeDefined();
  });

  it("ダイスの接続ではない接続（timer）からの dice コマンドは NOT_IN_ROOM", async () => {
    // Given: Alice は timer の接続として在席している
    const h = setup();
    h.store.put({
      code: ROOM,
      createdAt: 0,
      participants: [
        { id: "p-a", displayName: "Alice", connections: new Map<string, string | null>([["t-1", "timer"]]), joinedAt: 0 },
      ],
    });

    // When
    await h.handle("t-1", roll2d6(false));

    // Then
    expect(errorsTo(h, "t-1")).toEqual(["NOT_IN_ROOM"]);
    expect(h.dices.get(ROOM)).toBeUndefined();
  });

  it("参加していない接続のコマンドは NOT_IN_ROOM", async () => {
    // Given
    const h = setup();

    // When
    await h.handle("x-1", roll2d6(false));

    // Then
    expect(errorsTo(h, "x-1")).toEqual(["NOT_IN_ROOM"]);
  });

  it("ハブの言葉（room.create）は INVALID_COMMAND で拒む", async () => {
    // Given
    const h = setup();

    // When
    await h.handle("x-1", { command: "room.create", roomName: "r", displayName: "A" });

    // Then
    expect(errorsTo(h, "x-1")).toEqual(["INVALID_COMMAND"]);
  });

  it("余計なフィールドのある dice.roll は INVALID_COMMAND", async () => {
    // Given
    const h = setup();
    await joined(h, "a-1", "Alice");

    // When
    await h.handle("a-1", { ...roll2d6(false), by: { id: "偽", name: "偽" } });

    // Then
    expect(errorsTo(h, "a-1")).toEqual(["INVALID_COMMAND"]);
  });
});

/**
 * @requirements #725 振る・配る
 */
describe("振る", () => {
  it("振ると全員へ同じ出目が届き、by の名前は名簿の表示名になる", async () => {
    // Given
    const h = setup();
    await joined(h, "a-1", "Alice");
    await joined(h, "b-1", "Bob");

    // When
    await h.handle("a-1", roll2d6(false));

    // Then
    const va = lastView(h, "a-1");
    const vb = lastView(h, "b-1");
    expect(va.rolls).toHaveLength(1);
    expect(vb.rolls[0]?.dice.map((d) => d.value)).toEqual([3, 3]);
    expect(vb.rolls[0]?.total).toBe(6);
    expect(vb.rolls[0]?.by.name).toBe("Alice");
    expect(va.you).not.toBe(vb.you);
    expect(h.dices.get(ROOM)?.rolls).toHaveLength(1);
  });

  it("同じ人が転がっている間にもう一度振ると DICE_STILL_ROLLING。別の人は通り、ログは届いた順", async () => {
    // Given
    const h = setup();
    await joined(h, "a-1", "Alice");
    await joined(h, "b-1", "Bob");
    await h.handle("a-1", roll2d6(false));
    h.sent.length = 0;

    // When: Alice が転がっている間にもう一度・Bob が振る
    h.advance(100);
    await h.handle("a-1", roll2d6(false));
    await h.handle("b-1", roll2d6(false));

    // Then
    expect(errorsTo(h, "a-1")).toEqual(["DICE_STILL_ROLLING"]);
    expect(errorsTo(h, "b-1")).toEqual([]);
    expect(lastView(h, "a-1").rolls.map((r) => r.by.name)).toEqual(["Alice", "Bob"]);
    expect(h.dices.get(ROOM)?.rolls).toHaveLength(2);
  });

  it("乱数源が契約を破ると INTERNAL_ERROR で返し（乱数の語は見せない）、状態は変わらない", async () => {
    // Given
    const h = setup();
    await joined(h, "a-1", "Alice");
    h.setRandom(() => 99);

    // When
    await h.handle("a-1", roll2d6(false));

    // Then
    expect(errorsTo(h, "a-1")).toEqual(["INTERNAL_ERROR"]);
    const frame = h.sent.find((s) => s.msg.type === "error")?.msg;
    expect(JSON.stringify(frame)).not.toContain("DICE_INVALID_RANDOM");
    expect(h.dices.get(ROOM)?.rolls).toEqual([]);
  });

  it("後から入った接続に届く elapsedMs は整数で、durationMs 以下（時計が小数でも）", async () => {
    // Given: Alice が振ってから、小数の時刻で 600ms 後に Bob が入る
    const h = setup();
    await joined(h, "a-1", "Alice");
    await h.handle("a-1", roll2d6(false));
    h.advance(600.7);

    // When
    await h.handle("b-1", { command: "room.join", code: ROOM, displayName: "Bob" });

    // Then
    const r = lastView(h, "b-1").rolls[0];
    expect(Number.isInteger(r?.elapsedMs)).toBe(true);
    expect(r?.elapsedMs).toBe(600);
    expect(r?.elapsedMs).toBeLessThanOrEqual(r?.durationMs ?? -1);
  });
});

/**
 * @requirements #725 伏せた出目
 */
describe("伏せて振る", () => {
  it("本人には出目があり、他人へ送ったフレームの生テキストに value・total が無い", async () => {
    // Given
    const h = setup();
    await joined(h, "a-1", "Alice");
    await joined(h, "b-1", "Bob");

    // When
    await h.handle("a-1", roll2d6(true));

    // Then
    expect(lastView(h, "a-1").rolls[0]?.total).toBe(6);
    const raw = rawTo(h, "b-1");
    expect(raw).toContain("\"dice\"");
    expect(raw).not.toContain("\"value\"");
    expect(raw).not.toContain("\"total\"");
  });

  it("あとから入った人にも、伏せた出目は届かない", async () => {
    // Given
    const h = setup();
    await joined(h, "a-1", "Alice");
    await h.handle("a-1", roll2d6(true));

    // When
    await h.handle("c-1", { command: "room.join", code: ROOM, displayName: "Carol" });

    // Then
    const raw = rawTo(h, "c-1");
    expect(lastView(h, "c-1").rolls).toHaveLength(1);
    expect(raw).not.toContain("\"value\"");
    expect(raw).not.toContain("\"total\"");
  });

  it("他人の振りを dice.reveal すると ROLL_NOT_YOURS", async () => {
    // Given
    const h = setup();
    await joined(h, "a-1", "Alice");
    await joined(h, "b-1", "Bob");
    await h.handle("a-1", roll2d6(true));
    const rollId = lastView(h, "a-1").rolls[0]?.id ?? "";
    h.sent.length = 0;
    h.advance(D2);

    // When
    await h.handle("b-1", { command: "dice.reveal", rollId });

    // Then
    expect(errorsTo(h, "b-1")).toEqual(["ROLL_NOT_YOURS"]);
    expect(viewsTo(h, "a-1")).toEqual([]);
  });

  it("転がっている間の公開は DICE_STILL_ROLLING。止まった後の公開は全員へ出目が届き、行は増えない", async () => {
    // Given
    const h = setup();
    await joined(h, "a-1", "Alice");
    await joined(h, "b-1", "Bob");
    await h.handle("a-1", roll2d6(true));
    const rollId = lastView(h, "a-1").rolls[0]?.id ?? "";
    h.sent.length = 0;

    // When: 転がっている間
    h.advance(D2 - 1);
    await h.handle("a-1", { command: "dice.reveal", rollId });

    // Then
    expect(errorsTo(h, "a-1")).toEqual(["DICE_STILL_ROLLING"]);
    expect(viewsTo(h, "b-1")).toEqual([]);

    // When: 止まった後
    h.advance(1);
    await h.handle("a-1", { command: "dice.reveal", rollId });

    // Then
    const vb = lastView(h, "b-1");
    expect(vb.rolls).toHaveLength(1);
    expect(vb.rolls[0]).toMatchObject({ revealed: true, total: 6 });
    expect(vb.rolls[0]?.dice.map((d) => d.value)).toEqual([3, 3]);
  });

  it("公開済みの振りをもう一度公開しても全員へは配らず、送り主にだけ今の状態を返す", async () => {
    // Given
    const h = setup();
    await joined(h, "a-1", "Alice");
    await joined(h, "b-1", "Bob");
    await h.handle("a-1", roll2d6(true));
    const rollId = lastView(h, "a-1").rolls[0]?.id ?? "";
    h.advance(D2);
    await h.handle("a-1", { command: "dice.reveal", rollId });
    h.sent.length = 0;

    // When
    await h.handle("a-1", { command: "dice.reveal", rollId });

    // Then
    expect(viewsTo(h, "a-1")).toHaveLength(1);
    expect(viewsTo(h, "b-1")).toEqual([]);
  });

  it("振った人が改名しても前の振りの名前は変わらず、退出した後も伏せた振りは他人に伏せたまま", async () => {
    // Given: Alice が伏せて振る
    const h = setup();
    await joined(h, "a-1", "Alice");
    await joined(h, "b-1", "Bob");
    await h.handle("a-1", roll2d6(true));
    const room = h.store.get(ROOM);
    if (room === undefined) throw new Error("前提の構築に失敗した: ルームが無い");

    // When: Alice が改名し（名簿の表示名が変わる）、Bob が振る
    h.store.put({
      ...room,
      participants: room.participants.map((p) => (p.displayName === "Alice" ? { ...p, displayName: "Alicia" } : p)),
    });
    h.sent.length = 0;
    await h.handle("b-1", roll2d6(false));

    // Then: 前の振りの名前は振った時点のまま
    expect(lastView(h, "b-1").rolls.map((r) => r.by.name)).toEqual(["Alice", "Bob"]);

    // When: Alice が名簿から退出し、Bob が入り直す（あらためて今の状態を受ける）
    const afterRename = h.store.get(ROOM);
    if (afterRename === undefined) throw new Error("前提の構築に失敗した: ルームが無い");
    h.store.put({ ...afterRename, participants: afterRename.participants.filter((p) => p.displayName !== "Alicia") });
    h.sent.length = 0;
    await h.handle("b-2", { command: "room.join", code: ROOM, displayName: "Carol" });

    // Then: 伏せたまま
    const raw = JSON.stringify(lastView(h, "b-2").rolls[0]);
    expect(raw).not.toContain("\"value\"");
    expect(raw).not.toContain("\"total\"");
  });
});
