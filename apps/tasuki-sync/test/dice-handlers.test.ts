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
import {
  DICE_ROLL_CAPACITY,
  DICE_ROLL_REFILL_INTERVAL_MS,
  makeDiceHandlers,
} from "../src/application/dice-handlers.js";
import { makeDiceBroadcaster } from "../src/application/dice-broadcast.js";
import { createRateLimitGate } from "../src/application/rate-limit-gate.js";
import { createTokenStore } from "../src/application/token-store.js";
import { InMemoryRoomStore } from "../src/adapters/in-memory-room-store.js";
import { InMemoryRoomStateStore } from "../src/adapters/in-memory-room-state-store.js";
import type { DiceState } from "@tasuki/dice-core";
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
  dices: InMemoryRoomStateStore<DiceState>;
  sent: Sent[];
  advance: (ms: number) => void;
  /** 次の乱数の返り値を差し替える（既定は常に 2 ＝ どの面でも「3」の目） */
  setRandom: (fn: (n: number) => number) => void;
  /** 乱数源が引かれた回数 */
  randomCalls: () => number;
}

function setup(): Harness {
  const store = new InMemoryRoomStore();
  const dices = new InMemoryRoomStateStore<DiceState>();
  const sent: Sent[] = [];
  let now = MONO_START;
  let randomInt: (n: number) => number = () => 2;
  let randomCalls = 0;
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
    random: {
      randomInt: (n) => {
        randomCalls += 1;
        return randomInt(n);
      },
    },
    // 本番（`assembly/dice.ts`）と同じ定数で作る（振るコマンドの歯止め・§4.8）
    rollLimiter: createTokenBucketLimiter({
      capacity: DICE_ROLL_CAPACITY,
      refillPerSec: 1000 / DICE_ROLL_REFILL_INTERVAL_MS,
    }),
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
    randomCalls: () => randomCalls,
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
 * @requirements #900 強さはサーバーが全員へ配る
 */
describe("振りの強さ", () => {
  it.each(["soft", "strong", undefined] as const)("power %s で振ると、全員の写しに同じ強さが載る（無ければふつう）", async (power) => {
    // Given
    const h = setup();
    await joined(h, "a-1", "Alice");
    await joined(h, "b-1", "Bob");

    // When
    await h.handle("a-1", { ...roll2d6(true), ...(power === undefined ? {} : { power }) });

    // Then
    expect(lastView(h, "a-1").rolls[0]!.power).toBe(power ?? "normal");
    expect(lastView(h, "b-1").rolls[0]!.power).toBe(power ?? "normal");
  });

  it("知らない強さは INVALID_COMMAND で拒み、振らない", async () => {
    // Given
    const h = setup();
    await joined(h, "a-1", "Alice");

    // When
    await h.handle("a-1", { ...roll2d6(false), power: "huge" });

    // Then
    expect(errorsTo(h, "a-1")).toEqual(["INVALID_COMMAND"]);
    expect(h.randomCalls()).toBe(0);
  });
});

/**
 * @requirements #919 振りの名前は表示名と同じ規則で整えて全員へ配り、伏せた振りでは本人以外へ送らない
 */
describe("振りの名前", () => {
  const twoJoined = async (): Promise<Harness> => {
    const h = setup();
    await joined(h, "a-1", "Alice");
    await joined(h, "b-1", "Bob");
    return h;
  };
  const nameOf = (h: Harness, connId: string): string | undefined => lastView(h, connId).rolls[0]!.name;

  it("名前を付けて振ると、全員の写しに名前が載る", async () => {
    // Given
    const h = await twoJoined();

    // When
    await h.handle("a-1", { ...roll2d6(false), name: "命中" });

    // Then
    expect(nameOf(h, "a-1")).toBe("命中");
    expect(nameOf(h, "b-1")).toBe("命中");
  });

  it.each([
    ["前後の空白と連続する空白", "  命中  \u3000 判定 ", "命中 判定"],
    ["改行とタブ", "命中\n\t判定", "命中 判定"],
    ["制御文字・ゼロ幅・双方向の制御文字", "命\u0000中\u200b\u202e判定\u2066", "命中判定"],
  ])("%s は表示名と同じ規則で整える", async (_label, raw, expected) => {
    // Given
    const h = await twoJoined();

    // When
    await h.handle("a-1", { ...roll2d6(false), name: raw });

    // Then
    expect(nameOf(h, "b-1")).toBe(expected);
  });

  it.each([
    ["空文字", ""],
    ["空白だけ", " \u3000 "],
    ["見えない文字だけ", "\u200d"],
  ])("%s の名前は無いのと同じで、振りは通り name のキーを配らない", async (_label, name) => {
    // Given
    const h = await twoJoined();

    // When
    await h.handle("a-1", { ...roll2d6(false), name });

    // Then
    expect(errorsTo(h, "a-1")).toEqual([]);
    expect("name" in lastView(h, "a-1").rolls[0]!).toBe(false);
    expect("name" in h.dices.get(ROOM)!.rolls[0]!).toBe(false);
  });

  it.each([
    ["21 字", "あ".repeat(21)],
    ["整えると上限を超える（互換文字の展開）", "\u2026".repeat(7)],
    ["文字でない", 5],
  ])("%s の名前は INVALID_COMMAND で拒み、振らない", async (_label, name) => {
    // Given
    const h = await twoJoined();

    // When
    await h.handle("a-1", { ...roll2d6(false), name });

    // Then
    expect(errorsTo(h, "a-1")).toEqual(["INVALID_COMMAND"]);
    expect(h.randomCalls()).toBe(0);
    expect(viewsTo(h, "b-1")).toEqual([]);
  });

  it("長すぎる名前で拒まれた振りは枠を減らさない（枠の数だけ拒まれた後も、振れる）", async () => {
    // Given: 境界は通り、整えると上限を超える名前（21 字の名前は境界で先に落ちる）
    const h = await twoJoined();
    for (let i = 0; i < DICE_ROLL_CAPACITY; i++) await h.handle("a-1", { ...roll2d6(false), name: "\u2026".repeat(7) });
    expect(errorsTo(h, "a-1")).toEqual(Array(DICE_ROLL_CAPACITY).fill("INVALID_COMMAND"));
    h.sent.length = 0;

    // When
    await h.handle("a-1", roll2d6(false));

    // Then
    expect(errorsTo(h, "a-1")).toEqual([]);
    expect(lastView(h, "a-1").rolls).toHaveLength(1);
  });

  it("上限はコードポイントで数える（サロゲートペア 20 字は通る）", async () => {
    // Given
    const h = await twoJoined();

    // When
    await h.handle("a-1", { ...roll2d6(false), name: "🎲".repeat(20) });

    // Then
    expect(nameOf(h, "b-1")).toBe("🎲".repeat(20));
  });

  it("伏せて振ると、ほかの人へ送るフレームの生テキストに名前が無く、見せた後は届く", async () => {
    // Given
    const h = await twoJoined();

    // When
    await h.handle("a-1", { ...roll2d6(true), name: "呪いの一撃" });
    const before = rawTo(h, "b-1");
    h.advance(D2);
    await h.handle("a-1", { command: "dice.reveal", rollId: "r1" });

    // Then
    expect(nameOf(h, "a-1")).toBe("呪いの一撃");
    expect(before).toContain('"secret":true');
    expect(before).not.toContain("呪いの一撃");
    expect("name" in viewsTo(h, "b-1")[0]!.rolls[0]!).toBe(false);
    expect(nameOf(h, "b-1")).toBe("呪いの一撃");
  });

  it("あとから入った人にも、伏せた振りの名前は届かない", async () => {
    // Given
    const h = await twoJoined();
    await h.handle("a-1", { ...roll2d6(true), name: "呪いの一撃" });
    h.sent.length = 0;

    // When
    await h.handle("c-1", { command: "room.join", code: ROOM, displayName: "Carol" });

    // Then
    expect(rawTo(h, "c-1")).toContain('"secret":true');
    expect(rawTo(h, "c-1")).not.toContain("呪いの一撃");
  });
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

  it("おまかせ（auto）の項は 1 個ずつ違う色で全員へ配られる。伏せた振りでも、他人には色が見え、出目は見えない", async () => {
    // Given
    const h = setup();
    await joined(h, "a-1", "Alice");
    await joined(h, "b-1", "Bob");

    // When
    await h.handle("a-1", { command: "dice.roll", terms: [{ count: 3, sides: 6, color: "auto" }], modifier: 0, secret: true });

    // Then
    const vb = lastView(h, "b-1");
    expect(vb.rolls[0]?.dice.map((d) => d.color)).toEqual(["ruby", "sapphire", "emerald"]);
    expect(vb.rolls[0]?.dice.every((d) => !("value" in d))).toBe(true);
    expect(lastView(h, "a-1").rolls[0]?.dice.map((d) => d.color)).toEqual(["ruby", "sapphire", "emerald"]);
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

/** 1D6 の演出の長さ（最短。転がり終わるとすぐ次を振れる） */
const D1 = rollDurationMs(1);

const roll1d6: DiceCommand = {
  command: "dice.roll",
  terms: [{ count: 1, sides: 6, color: "ruby" }],
  modifier: 0,
  secret: false,
};

/**
 * 転がり終わるたびにすぐ振り続け、枠（`RATE_LIMITED`）で拒まれるまでに**通った**回数を返す。
 * 1D6 は 2050ms で止まり、補充は 4 秒に 1 回（0.5125 回分）なので、1 回ごとに 0.4875 回分ずつ減る。
 * 容量 10 から: k 回目の前の残りは 10 - 0.4875 × (k - 1)。19 回目の前は 1.225 で通り、20 回目の前は 0.7375 < 1 で拒まれる。
 */
async function rollUntilLimited(h: Harness, connId: string): Promise<number> {
  for (let passed = 0; passed < 100; passed++) {
    h.sent.length = 0;
    await h.handle(connId, roll1d6);
    if (errorsTo(h, connId).includes("RATE_LIMITED")) return passed;
    h.advance(D1);
  }
  throw new Error("100 回振っても枠で拒まれなかった");
}

/**
 * @requirements #725 振るコマンドの歯止め（設計 §4.8）
 */
describe("振るコマンドの歯止め（参加者ごとのトークンバケツ）", () => {
  it("転がり終わるたびに振り続けると、19 回通って 20 回目が RATE_LIMITED。状態は変わらず、乱数も引かれない", async () => {
    // Given
    const h = setup();
    await joined(h, "a-1", "Alice");

    // When
    const passed = await rollUntilLimited(h, "a-1");

    // Then
    expect(passed).toBe(19);
    const err = h.sent.find((s) => s.msg.type === "error")?.msg;
    expect(err).toEqual({ type: "error", code: "RATE_LIMITED", message: "しばらく待ってから操作してください" });
    expect(viewsTo(h, "a-1")).toEqual([]);
    expect(h.dices.get(ROOM)?.rolls).toHaveLength(19);
    expect(h.randomCalls()).toBe(19);
  });

  it("拒まれた後、4 秒進めると 1 回通る", async () => {
    // Given
    const h = setup();
    await joined(h, "a-1", "Alice");
    await rollUntilLimited(h, "a-1");
    h.sent.length = 0;

    // When
    h.advance(DICE_ROLL_REFILL_INTERVAL_MS);
    await h.handle("a-1", roll1d6);

    // Then
    expect(errorsTo(h, "a-1")).toEqual([]);
    expect(h.dices.get(ROOM)?.rolls).toHaveLength(20);
  });

  it("別の参加者は影響を受けない", async () => {
    // Given: Alice が枠を使い切る
    const h = setup();
    await joined(h, "a-1", "Alice");
    await joined(h, "b-1", "Bob");
    await rollUntilLimited(h, "a-1");
    h.sent.length = 0;

    // When
    await h.handle("b-1", roll1d6);

    // Then
    expect(errorsTo(h, "b-1")).toEqual([]);
    expect(lastView(h, "b-1").rolls).toHaveLength(20);
  });

  it("別のルームの同じ参加者 ID は影響を受けない（鍵はルームコード + 参加者 ID）", async () => {
    // Given: Alice が枠を使い切り、別のルームに同じ参加者 ID の接続がある
    const h = setup();
    await joined(h, "a-1", "Alice");
    const aliceId = h.store.get(ROOM)?.participants[0]?.id ?? "";
    h.store.put({
      code: "ROOM-B",
      createdAt: 0,
      participants: [
        { id: aliceId, displayName: "Alice", connections: new Map<string, string | null>([["z-1", "dice"]]), joinedAt: 0 },
      ],
    });
    await rollUntilLimited(h, "a-1");
    h.sent.length = 0;

    // When
    await h.handle("z-1", roll1d6);

    // Then
    expect(errorsTo(h, "z-1")).toEqual([]);
    expect(h.dices.get("ROOM-B")?.rolls).toHaveLength(1);
  });

  it("DICE_STILL_ROLLING で拒まれた振りは枠を減らさない（30 回拒まれても、通れる回数は同じ）", async () => {
    // Given: 最初の 1 回の後、転がっている間に 30 回振る
    const h = setup();
    await joined(h, "a-1", "Alice");
    await h.handle("a-1", roll1d6);
    h.sent.length = 0;
    for (let i = 0; i < 30; i++) await h.handle("a-1", roll1d6);
    expect(errorsTo(h, "a-1")).toEqual(Array.from({ length: 30 }, () => "DICE_STILL_ROLLING"));
    h.advance(D1);

    // When: 続けて振り続ける（最初の 1 回は通ったので、残りの通る回数は 18）
    const passed = await rollUntilLimited(h, "a-1");

    // Then
    expect(passed).toBe(18);
  });

  it("dice.reveal には掛けない（枠が空でも自分の振りを公開できる）", async () => {
    // Given: 枠を使い切っている。直前の通った振りを伏せて振り直せないので、公開済みでない伏せた振りを先に用意する
    const h = setup();
    await joined(h, "a-1", "Alice");
    await h.handle("a-1", { ...roll1d6, secret: true });
    const rollId = lastView(h, "a-1").rolls[0]?.id ?? "";
    h.advance(D1);
    await rollUntilLimited(h, "a-1");
    h.sent.length = 0;

    // When
    await h.handle("a-1", { command: "dice.reveal", rollId });

    // Then
    expect(errorsTo(h, "a-1")).toEqual([]);
    expect(lastView(h, "a-1").rolls[0]).toMatchObject({ id: rollId, revealed: true });
  });
});

/**
 * @requirements #909 参加者の誰でも、止まった振りを全員のログから消せる
 */
describe("ログのリセット", () => {
  /** アリスが伏せて振り、止まるまで待つ。ボブも参加している */
  async function withSettledRoll(): Promise<Harness> {
    const h = setup();
    await joined(h, "a-1", "Alice");
    await joined(h, "b-1", "Bob");
    await h.handle("a-1", roll2d6(true));
    h.advance(D2);
    h.sent.length = 0;
    return h;
  }

  it("振っていない人でも消せて、全員へ空の記録が届き、保管も空になる", async () => {
    // Given
    const h = await withSettledRoll();

    // When
    await h.handle("b-1", { command: "dice.clear" });

    // Then
    expect(lastView(h, "a-1").rolls).toEqual([]);
    expect(lastView(h, "b-1").rolls).toEqual([]);
    expect(h.dices.get(ROOM)?.rolls).toEqual([]);
  });

  it("転がっている振りは残して、全員へ届く", async () => {
    // Given
    const h = await withSettledRoll();
    await h.handle("b-1", roll2d6(false));
    h.sent.length = 0;

    // When
    await h.handle("a-1", { command: "dice.clear" });

    // Then
    expect(lastView(h, "a-1").rolls.map((r) => r.by.name)).toEqual(["Bob"]);
    expect(lastView(h, "b-1").rolls.map((r) => r.by.name)).toEqual(["Bob"]);
  });

  it("消すものが無ければ全員へは配らず、送り主にだけ今の状態を返す", async () => {
    // Given
    const h = setup();
    await joined(h, "a-1", "Alice");
    await joined(h, "b-1", "Bob");

    // When
    await h.handle("a-1", { command: "dice.clear" });

    // Then
    expect(viewsTo(h, "a-1")).toHaveLength(1);
    expect(viewsTo(h, "b-1")).toEqual([]);
  });

  it("名簿に居ない接続は NOT_IN_ROOM で、記録は消えない", async () => {
    // Given
    const h = await withSettledRoll();

    // When
    await h.handle("x-1", { command: "dice.clear" });

    // Then
    expect(errorsTo(h, "x-1")).toEqual(["NOT_IN_ROOM"]);
    expect(h.dices.get(ROOM)?.rolls).toHaveLength(1);
  });

  it("振る枠を使い切っていても消せる", async () => {
    // Given: 拒まれた直後（時間を進めると枠が戻る）。通った振りはすべて止まっている
    const h = setup();
    await joined(h, "a-1", "Alice");
    await rollUntilLimited(h, "a-1");
    h.sent.length = 0;

    // When
    await h.handle("a-1", { command: "dice.clear" });

    // Then
    expect(errorsTo(h, "a-1")).toEqual([]);
    expect(lastView(h, "a-1").rolls).toEqual([]);
  });

  it("消しても振る枠は減らない（通れる回数は変わらない）", async () => {
    // Given
    const h = setup();
    await joined(h, "a-1", "Alice");
    for (let i = 0; i < 30; i += 1) await h.handle("a-1", { command: "dice.clear" });

    // When
    const passed = await rollUntilLimited(h, "a-1");

    // Then
    expect(passed).toBe(19);
  });
});
