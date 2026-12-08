/**
 * あみだくじ（`?tool=amida`）のメッセージ層（#735）。
 *
 * 依存はフェイクで組む。**配信は本物の `makeAmidaBroadcaster`**（投影も本物の `toView`）を通し、送り先の記録（`sent`）で観測する。
 * 時計は単調時計の偽物（手で進める）。**たどる演出の終わりは偽の時計を進めて見る**。
 * 伏せた行き先の検査は、送った値を **JSON の生テキストにして** 行き先の名前・`"result"` の有無を見る。
 */
import { describe, expect, it } from "bun:test";
import { createTokenBucketLimiter, DEFAULT_CAPACITY, DEFAULT_REFILL_PER_SEC } from "@tasuki/rate-limit";
import { revealDurationMs, toView, trace, type AmidaCommand, type RoundView } from "@tasuki/amida-core";
import {
  AMIDA_START_CAPACITY,
  AMIDA_START_REFILL_INTERVAL_MS,
  makeAmidaHandlers,
} from "../src/application/amida-handlers.js";
import { makeAmidaBroadcaster } from "../src/application/amida-broadcast.js";
import { createRateLimitGate } from "../src/application/rate-limit-gate.js";
import { createTokenStore } from "../src/application/token-store.js";
import { InMemoryRoomStore } from "../src/adapters/in-memory-room-store.js";
import { InMemoryAmidaStore } from "../src/adapters/in-memory-amida-store.js";
import { InMemoryTimerStore } from "../src/adapters/in-memory-timer-store.js";
import { FakeClock } from "../src/adapters/system-clock.js";
import type { MonotonicClock } from "../src/ports/monotonic-clock.js";
import type { AmidaServerMsg, AmidaStateFrame } from "../src/ports/amida-server-msg.js";
import { TOOL_AMIDA } from "../src/application/tool-id.js";
import { SpyBroadcaster } from "./support/spy-broadcaster.js";
import { FakeCodeGen } from "./support/fake-code-gen.js";
import { spyHub } from "./support/hub.js";

const ROOM = "ROOM-A";
const WALL = 1_000_000;
const MONO_START = 5_000;

/** 伏せる行き先の名前（生テキストに出ないことを見る。ほかの語と取り違えない綴り） */
const SECRET_A = "ひみつのおにわ";
const SECRET_B = "かくれたまど";

interface Sent {
  connId: string;
  msg: AmidaServerMsg;
}

interface Harness {
  handle: (connId: string, msg: unknown) => Promise<void>;
  store: InMemoryRoomStore;
  amidas: InMemoryAmidaStore;
  sent: Sent[];
  advance: (ms: number) => void;
  /** 乱数を差し替える（既定は常に 0） */
  setRandom: (fn: (n: number) => number) => void;
}

function setup(start = MONO_START): Harness {
  const store = new InMemoryRoomStore();
  const amidas = new InMemoryAmidaStore();
  const sent: Sent[] = [];
  let now = start;
  let randomInt: (n: number) => number = () => 0;
  const monotonicClock: MonotonicClock = { now: () => now };
  const clock = new FakeClock(WALL);
  const record = (connId: string, msg: AmidaServerMsg): void => {
    sent.push({ connId, msg });
  };
  const broadcaster = makeAmidaBroadcaster({ store, amidas, clock: monotonicClock, project: toView, send: record });
  const handlers = makeAmidaHandlers({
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
    amidas,
    broadcaster,
    send: record,
    monotonicClock,
    random: { randomInt: (n) => randomInt(n) },
    // 本番（`assembly/amida.ts`）と同じ定数で作る（始めるコマンドの歯止め・設計 §4.8）
    startLimiter: createTokenBucketLimiter({
      capacity: AMIDA_START_CAPACITY,
      refillPerSec: 1000 / AMIDA_START_REFILL_INTERVAL_MS,
    }),
  });
  store.put({ code: ROOM, createdAt: 0, participants: [] });
  return {
    handle: (connId, msg) => handlers.handleMessage(connId, typeof msg === "string" ? msg : JSON.stringify(msg)),
    store,
    amidas,
    sent,
    advance: (ms) => {
      now += ms;
    },
    setRandom: (fn) => {
      randomInt = fn;
    },
  };
}

/** あみだの接続でルームへ参加し、記録を空にする。参加者 ID を返す。 */
async function joined(h: Harness, connId: string, name: string): Promise<string> {
  await h.handle(connId, { command: "room.join", code: ROOM, displayName: name });
  const reply = h.sent.find((s) => s.connId === connId && s.msg.type === "room.joined")?.msg;
  if (reply?.type !== "room.joined") throw new Error(`前提の構築に失敗した: ${connId} が参加できていない`);
  h.sent.length = 0;
  return reply.participantId;
}

/** 名簿の人に、あみだ以外の接続を足す（ハブ・ダイスだけで在席している人を作る） */
function addConnection(h: Harness, participantId: string, connId: string, tool: string | null): void {
  const room = h.store.get(ROOM);
  if (room === undefined) throw new Error("前提の構築に失敗した: ルームが無い");
  h.store.put({
    ...room,
    participants: room.participants.map((p) =>
      p.id === participantId ? { ...p, connections: new Map([...p.connections, [connId, tool]]) } : p,
    ),
  });
}

/** 名簿に、あみだ以外の接続だけを持つ人を足す */
function addOtherToolPerson(h: Harness, id: string, name: string, connId: string, tool: string | null): void {
  const room = h.store.get(ROOM);
  if (room === undefined) throw new Error("前提の構築に失敗した: ルームが無い");
  h.store.put({
    ...room,
    participants: [
      ...room.participants,
      { id, displayName: name, connections: new Map<string, string | null>([[connId, tool]]), joinedAt: 0 },
    ],
  });
}

const errorsTo = (h: Harness, connId: string): string[] =>
  h.sent.flatMap((s) => (s.connId === connId && s.msg.type === "error" ? [s.msg.code] : []));

const framesTo = (h: Harness, connId: string): AmidaStateFrame[] =>
  h.sent.flatMap((s) => (s.connId === connId && s.msg.type === "amida" ? [s.msg] : []));

const lastFrame = (h: Harness, connId: string): AmidaStateFrame => {
  const frame = framesTo(h, connId).at(-1);
  if (frame === undefined) throw new Error(`前提の構築に失敗した: ${connId} にフレームが届いていない`);
  return frame;
};

const lastRound = (h: Harness, connId: string): RoundView => {
  const round = lastFrame(h, connId).round;
  if (round === null) throw new Error(`前提の構築に失敗した: ${connId} の回が無い`);
  return round;
};

/** その接続へ送った**全フレームの生テキスト**（パースした後の値でなく、wire に載る文字列で見る） */
const rawTo = (h: Harness, connId: string): string =>
  h.sent
    .filter((s) => s.connId === connId)
    .map((s) => JSON.stringify(s.msg))
    .join("\n");

const startCmd = (memberIds: string[], destinations: string[] = [SECRET_A, SECRET_B], hidden = true): AmidaCommand => ({
  command: "amida.start",
  destinations,
  memberIds,
  hidden,
});

/** 2 人（Alice・Bob）があみだを開き、2 本の縦線を伏せて始めた状態 */
async function twoPicking(h: Harness): Promise<{ alice: string; bob: string }> {
  const alice = await joined(h, "a-1", "Alice");
  const bob = await joined(h, "b-1", "Bob");
  await h.handle("a-1", startCmd([alice, bob]));
  if (errorsTo(h, "a-1").length > 0) throw new Error(`前提の構築に失敗した: 始められない ${errorsTo(h, "a-1").join(",")}`);
  h.sent.length = 0;
  return { alice, bob };
}

/** 2 本とも埋めて開いた状態 */
async function twoRevealed(h: Harness): Promise<{ alice: string; bob: string }> {
  const ids = await twoPicking(h);
  await h.handle("a-1", { command: "amida.claim", line: 0 });
  await h.handle("b-1", { command: "amida.claim", line: 1 });
  if (lastRound(h, "a-1").phase !== "revealed") throw new Error("前提の構築に失敗した: 開いていない");
  h.sent.length = 0;
  return ids;
}

/**
 * @requirements #735 メッセージ層
 */
describe("あみだの接続でルームへ入る", () => {
  it("参加すると、本人へ参加の返事と、回の無い状態と開いている参加者が 1 通届き、状態が保管される", async () => {
    // Given
    const h = setup();

    // When
    await h.handle("a-1", { command: "room.join", code: ROOM, displayName: "Alice" });

    // Then
    expect(h.sent.map((s) => s.msg.type)).toEqual(["room.joined", "amida"]);
    const frame = lastFrame(h, "a-1");
    expect(frame.round).toBeNull();
    expect(frame.present.map((p) => p.name)).toEqual(["Alice"]);
    expect(h.amidas.get(ROOM)).toBeDefined();
  });

  it("あみだの接続ではない接続（timer・ダイス）からの amida コマンドは NOT_IN_ROOM で、状態は作られない", async () => {
    // Given: Alice は timer の接続、Bob はダイスの接続として在席している
    const h = setup();
    addOtherToolPerson(h, "p-a", "Alice", "t-1", "timer");
    addOtherToolPerson(h, "p-b", "Bob", "d-1", "dice");

    // When
    await h.handle("t-1", startCmd(["p-a", "p-b"]));
    await h.handle("d-1", { command: "amida.fill" });

    // Then
    expect(errorsTo(h, "t-1")).toEqual(["NOT_IN_ROOM"]);
    expect(errorsTo(h, "d-1")).toEqual(["NOT_IN_ROOM"]);
    expect(h.amidas.get(ROOM)).toBeUndefined();
  });

  it("参加していない接続のコマンドは NOT_IN_ROOM", async () => {
    // Given
    const h = setup();

    // When
    await h.handle("x-1", { command: "amida.reset" });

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

  it("余計なフィールド（by などの参加者 ID）のある amida.claim は INVALID_COMMAND", async () => {
    // Given
    const h = setup();
    await twoPicking(h);

    // When: 他人の ID を名乗って選ぼうとする
    await h.handle("a-1", { command: "amida.claim", line: 0, by: "someone-else" });

    // Then
    expect(errorsTo(h, "a-1")).toEqual(["INVALID_COMMAND"]);
    expect(lastRoundOrNull(h)).toBeNull();
  });

  it("壊れた JSON は INVALID_JSON", async () => {
    // Given
    const h = setup();

    // When
    await h.handle("x-1", "{ 壊れている");

    // Then
    expect(errorsTo(h, "x-1")).toEqual(["INVALID_JSON"]);
  });
});

/** まだ誰にもフレームを送っていなければ null（拒んだときに配っていないことを見る） */
function lastRoundOrNull(h: Harness): RoundView | null {
  const frame = h.sent.flatMap((s) => (s.msg.type === "amida" ? [s.msg] : [])).at(-1);
  return frame?.round ?? null;
}

/**
 * @requirements #735 始める（設計 §4.2）
 */
describe("始める", () => {
  it("始めた人は送り主（名簿から接続 ID で引く）で、割り振る人の名前は名簿の表示名。全員へ配る", async () => {
    // Given: Bob が、自分を後ろに並べて始める（並びの先頭は Alice）
    const h = setup();
    const alice = await joined(h, "a-1", "Alice");
    const bob = await joined(h, "b-1", "Bob");

    // When
    await h.handle("b-1", startCmd([alice, bob]));

    // Then
    for (const connId of ["a-1", "b-1"]) {
      const round = lastRound(h, connId);
      expect(round.startedBy).toEqual({ id: bob, name: "Bob" });
      expect(round.members).toEqual([
        { id: alice, name: "Alice" },
        { id: bob, name: "Bob" },
      ]);
      expect(round.phase).toBe("picking");
    }
  });

  it("始めた人が自分を割り振る人から外しても、始めた人は送り主のまま", async () => {
    // Given
    const h = setup();
    const alice = await joined(h, "a-1", "Alice");
    const bob = await joined(h, "b-1", "Bob");

    // When: Bob が Alice だけを割り振る人にして始める
    await h.handle("b-1", startCmd([alice]));

    // Then
    expect(errorsTo(h, "b-1")).toEqual([]);
    expect(lastRound(h, "a-1").startedBy).toEqual({ id: bob, name: "Bob" });
  });

  it("あみだを開いていない人（ハブ・ダイスの接続だけ）は割り振る人に選べない（AMIDA_MEMBER_NOT_PRESENT）", async () => {
    // Given: Carol はハブとダイスの接続だけで在席している
    const h = setup();
    const alice = await joined(h, "a-1", "Alice");
    addOtherToolPerson(h, "p-carol", "Carol", "h-3", null);
    addConnection(h, "p-carol", "d-3", "dice");

    // When
    await h.handle("a-1", startCmd([alice, "p-carol"]));

    // Then
    expect(errorsTo(h, "a-1")).toEqual(["AMIDA_MEMBER_NOT_PRESENT"]);
    expect(h.amidas.get(ROOM)?.round).toBeNull();
  });

  it("開いている参加者（present）は、あみだの接続を持つ人だけ。ハブ・ダイスの接続だけの人は載らない", async () => {
    // Given
    const h = setup();
    await joined(h, "a-1", "Alice");
    addOtherToolPerson(h, "p-carol", "Carol", "d-3", "dice");

    // When: Bob が入る（参加の後の 1 通を見る）
    await h.handle("b-1", { command: "room.join", code: ROOM, displayName: "Bob" });

    // Then
    expect(lastFrame(h, "b-1").present.map((p) => p.name)).toEqual(["Alice", "Bob"]);
  });

  it("割り振る人の名前は始めた時点の写し（後で名簿の表示名が変わっても、その回の名前は変わらない）", async () => {
    // Given
    const h = setup();
    const { alice } = await twoPicking(h);
    const room = h.store.get(ROOM);
    if (room === undefined) throw new Error("前提");
    h.store.put({
      ...room,
      participants: room.participants.map((p) => (p.id === alice ? { ...p, displayName: "Alice改" } : p)),
    });

    // When
    await h.handle("a-1", { command: "amida.claim", line: 0 });

    // Then: 回の名前は元のまま、開いている参加者の名前は名簿のいまの名前
    const frame = lastFrame(h, "b-1");
    expect(frame.round?.members.find((m) => m.id === alice)?.name).toBe("Alice");
    expect(frame.present.find((p) => p.id === alice)?.name).toBe("Alice改");
  });
});

/**
 * @requirements #735 伏せた行き先（設計 §4.2・§6.2・Review Focus 1・2）
 */
describe("伏せて始める", () => {
  it("選んでいる間、どの接続へ送ったフレームの生テキストにも行き先の名前と result のキーが無い", async () => {
    // Given
    const h = setup();
    const alice = await joined(h, "a-1", "Alice");
    const bob = await joined(h, "b-1", "Bob");

    // When: 伏せて始め、1 本選ぶ
    await h.handle("a-1", startCmd([alice, bob]));
    await h.handle("b-1", { command: "amida.claim", line: 1 });

    // Then
    expect(framesTo(h, "a-1").length).toBeGreaterThan(1);
    for (const connId of ["a-1", "b-1"]) {
      const raw = rawTo(h, connId);
      expect(raw).not.toContain(SECRET_A);
      expect(raw).not.toContain(SECRET_B);
      expect(raw).not.toContain("\"result\"");
      expect(raw).not.toContain("\"destinations\"");
      // 横線は選ぶ段から配る。下の位置と行き先の対応・列と行き先の対応は開くまで無い（#764）
      expect(raw).toContain("\"ladder\"");
      expect(raw).not.toContain("\"slots\"");
      expect(raw).not.toContain("\"permutation\"");
    }
  });

  it("途中で入った人の最初の 1 通にも、行き先の名前と result のキーが無い", async () => {
    // Given
    const h = setup();
    await twoPicking(h);

    // When
    await h.handle("c-1", { command: "room.join", code: ROOM, displayName: "Carol" });

    // Then
    expect(framesTo(h, "c-1")).toHaveLength(1);
    const raw = rawTo(h, "c-1");
    expect(raw).toContain("\"picking\"");
    expect(raw).not.toContain(SECRET_A);
    expect(raw).not.toContain(SECRET_B);
    expect(raw).not.toContain("\"result\"");
    expect(raw).toContain("\"ladder\"");
    expect(raw).not.toContain("\"slots\"");
    expect(raw).not.toContain("\"permutation\"");
  });

  it("拒まれた操作の後も、行き先の名前は送らない", async () => {
    // Given
    const h = setup();
    await twoPicking(h);

    // When: 2 本目を選ぼうとして枠で拒まれる
    await h.handle("a-1", { command: "amida.claim", line: 0 });
    await h.handle("a-1", { command: "amida.claim", line: 1 });

    // Then
    expect(errorsTo(h, "a-1")).toEqual(["AMIDA_QUOTA_REACHED"]);
    expect(rawTo(h, "a-1")).not.toContain(SECRET_A);
  });

  it("伏せないで始めると、選んでいる間から行き先の名前が届く（それでも result は無い）", async () => {
    // Given
    const h = setup();
    const alice = await joined(h, "a-1", "Alice");
    const bob = await joined(h, "b-1", "Bob");

    // When
    await h.handle("a-1", startCmd([alice, bob], ["朝会", "ふりかえり"], false));

    // Then
    expect(lastRound(h, "b-1").destinations).toEqual(["朝会", "ふりかえり"]);
    expect(rawTo(h, "b-1")).not.toContain("\"result\"");
  });
});

/**
 * @requirements #735 選ぶ・開く（設計 §4.3・§4.4・Review Focus 3・4）
 */
describe("選ぶ・開く", () => {
  it("2 人が同じ縦線を選ぶと、後に届いた方が AMIDA_LINE_TAKEN で拒まれ、縦線は先の人のもの", async () => {
    // Given
    const h = setup();
    const { alice } = await twoPicking(h);

    // When
    await h.handle("a-1", { command: "amida.claim", line: 0 });
    await h.handle("b-1", { command: "amida.claim", line: 0 });

    // Then
    expect(errorsTo(h, "b-1")).toEqual(["AMIDA_LINE_TAKEN"]);
    expect(lastRound(h, "b-1").lines.map((l) => l.owner)).toEqual([alice, null]);
  });

  it("他人の縦線は外せない（AMIDA_NOT_YOUR_LINE）。自分の縦線は外せる", async () => {
    // Given
    const h = setup();
    await twoPicking(h);
    await h.handle("a-1", { command: "amida.claim", line: 0 });

    // When
    await h.handle("b-1", { command: "amida.unclaim", line: 0 });
    await h.handle("a-1", { command: "amida.unclaim", line: 0 });

    // Then
    expect(errorsTo(h, "b-1")).toEqual(["AMIDA_NOT_YOUR_LINE"]);
    expect(errorsTo(h, "a-1")).toEqual([]);
    expect(lastRound(h, "b-1").lines.map((l) => l.owner)).toEqual([null, null]);
  });

  it("全部埋まると、その場で開き、全員へ同じ permutation・owners と行き先が届く", async () => {
    // Given
    const h = setup();
    const { alice, bob } = await twoPicking(h);

    // When
    await h.handle("a-1", { command: "amida.claim", line: 0 });
    await h.handle("b-1", { command: "amida.claim", line: 1 });

    // Then
    const ra = lastRound(h, "a-1");
    const rb = lastRound(h, "b-1");
    expect(ra.phase).toBe("revealed");
    expect(rb.result?.permutation).toEqual(ra.result?.permutation ?? []);
    expect(rb.result?.owners).toEqual(ra.result?.owners ?? []);
    expect([...(ra.result?.owners ?? [])].sort()).toEqual([alice, bob].sort());
    expect(rb.destinations).toEqual([SECRET_A, SECRET_B]);
    expect(rb.result?.elapsedMs).toBe(0);
    // 開いた後の対応は、選ぶ段から配った横線をたどった下の位置を、slots で行き先へ引いたもの（#764）
    const slots = rb.result?.slots ?? [];
    expect([...slots].sort()).toEqual([0, 1]);
    const bottoms = trace(rb.ladder.rungs, rb.ladder.rows, 2);
    expect(rb.result?.permutation).toEqual(bottoms.map((b) => slots[b]!));
  });

  it("割り振る人でない人は選べない（AMIDA_NOT_MEMBER）", async () => {
    // Given: Alice だけを割り振る人にして始める
    const h = setup();
    const alice = await joined(h, "a-1", "Alice");
    await joined(h, "b-1", "Bob");
    await h.handle("a-1", startCmd([alice]));

    // When
    await h.handle("b-1", { command: "amida.claim", line: 0 });

    // Then
    expect(errorsTo(h, "b-1")).toEqual(["AMIDA_NOT_MEMBER"]);
  });

  it("ランダムに当てはめるは、割り振る人でなくても押せて、全部埋めて開く", async () => {
    // Given: Alice だけを割り振る人にして始め、Bob が押す
    const h = setup();
    const alice = await joined(h, "a-1", "Alice");
    await joined(h, "b-1", "Bob");
    await h.handle("a-1", startCmd([alice], ["朝会 1", "朝会 2"]));

    // When
    await h.handle("b-1", { command: "amida.fill" });

    // Then
    const round = lastRound(h, "a-1");
    expect(round.phase).toBe("revealed");
    expect(round.lines.map((l) => l.owner)).toEqual([alice, alice]);
  });

  it("乱数源が契約を破ると INTERNAL_ERROR で返し（乱数の語は見せない）、状態は変わらない", async () => {
    // Given
    const h = setup();
    await twoPicking(h);
    const before = h.amidas.get(ROOM);
    h.setRandom(() => 99);

    // When
    await h.handle("a-1", { command: "amida.fill" });

    // Then
    expect(errorsTo(h, "a-1")).toEqual(["INTERNAL_ERROR"]);
    expect(JSON.stringify(h.sent)).not.toContain("AMIDA_INVALID_RANDOM");
    expect(h.amidas.get(ROOM)).toBe(before);
  });

  it("退出した割り振る人の縦線は残り、ランダムに当てはめるで埋まる（名前は始めた時点のまま）", async () => {
    // Given: Alice が 1 本選んだ後、名簿から消える
    const h = setup();
    const { alice, bob } = await twoPicking(h);
    await h.handle("a-1", { command: "amida.claim", line: 0 });
    const room = h.store.get(ROOM);
    if (room === undefined) throw new Error("前提");
    h.store.put({ ...room, participants: room.participants.filter((p) => p.id !== alice) });
    h.sent.length = 0;

    // When
    await h.handle("b-1", { command: "amida.fill" });

    // Then
    const round = lastRound(h, "b-1");
    expect(round.phase).toBe("revealed");
    expect(round.lines.map((l) => l.owner)).toEqual([alice, bob]);
    expect(round.members.find((m) => m.id === alice)?.name).toBe("Alice");
  });
});

/**
 * @requirements #735 手直し（設計 §4.5・Review Focus 4）
 */
describe("入れ替える（手直し）", () => {
  it("たどる演出の途中は AMIDA_STILL_REVEALING で拒み、だれにも配らない", async () => {
    // Given
    const h = setup();
    await twoRevealed(h);
    h.advance(revealDurationMs(2) - 1);

    // When
    await h.handle("b-1", { command: "amida.swap", a: 0, b: 1 });

    // Then
    expect(errorsTo(h, "b-1")).toEqual(["AMIDA_STILL_REVEALING"]);
    expect(framesTo(h, "a-1")).toEqual([]);
  });

  it("演出の後は、全員へ入れ替えた owners が届き、drawnOwners は残る", async () => {
    // Given
    const h = setup();
    await twoRevealed(h);
    const drawn = h.amidas.get(ROOM)?.round;
    if (drawn?.phase !== "revealed") throw new Error("前提");
    h.advance(revealDurationMs(2));

    // When
    await h.handle("b-1", { command: "amida.swap", a: 0, b: 1 });

    // Then
    for (const connId of ["a-1", "b-1"]) {
      const result = lastRound(h, connId).result;
      expect(result?.owners).toEqual([...drawn.reveal.drawnOwners].reverse());
      expect(result?.drawnOwners).toEqual([...drawn.reveal.drawnOwners]);
      expect(result?.elapsedMs).toBe(result?.durationMs ?? -1);
    }
  });

  it("開いた時刻は整数の ms で持つ（時計が小数でも。配る経過と入れ替えの判定が同じ整数の時刻で測られる）", async () => {
    // Given: 単調時計が小数を返す
    const h = setup(MONO_START + 0.9);
    await twoRevealed(h);

    // Then
    const round = h.amidas.get(ROOM)?.round;
    if (round?.phase !== "revealed") throw new Error("前提");
    expect(round.reveal.revealedAt).toBe(MONO_START);
  });
});

/**
 * @requirements #735 やり直す
 */
describe("やり直す", () => {
  it("開いた後にやり直すと回が消えて全員へ配られ、次に始めると回の番号が進む", async () => {
    // Given
    const h = setup();
    const { alice, bob } = await twoRevealed(h);

    // When
    await h.handle("b-1", { command: "amida.reset" });
    const afterReset = lastFrame(h, "a-1").round;
    await h.handle("b-1", startCmd([alice, bob]));

    // Then
    expect(afterReset).toBeNull();
    expect(lastRound(h, "a-1").seq).toBe(2);
  });

  it("回が無いときのやり直しは AMIDA_NO_ROUND", async () => {
    // Given
    const h = setup();
    await joined(h, "a-1", "Alice");

    // When
    await h.handle("a-1", { command: "amida.reset" });

    // Then
    expect(errorsTo(h, "a-1")).toEqual(["AMIDA_NO_ROUND"]);
  });
});

/** 始めてはやり直すを繰り返し、枠（`RATE_LIMITED`）で拒まれるまでに**通った**始める回数を返す。 */
async function startUntilLimited(h: Harness, connId: string, memberIds: string[]): Promise<number> {
  for (let passed = 0; passed < 100; passed++) {
    h.sent.length = 0;
    await h.handle(connId, startCmd(memberIds));
    if (errorsTo(h, connId).includes("RATE_LIMITED")) return passed;
    await h.handle(connId, { command: "amida.reset" });
  }
  throw new Error("100 回始めても枠で拒まれなかった");
}

/**
 * @requirements #735 始めるコマンドの歯止め（設計 §4.8）
 */
describe("始めるコマンドの歯止め（ルームと参加者ごとのトークンバケツ）", () => {
  it(`時間を進めずに始めてはやり直すを繰り返すと、${AMIDA_START_CAPACITY} 回通って次が RATE_LIMITED。状態は変わらない`, async () => {
    // Given
    const h = setup();
    const alice = await joined(h, "a-1", "Alice");

    // When
    const passed = await startUntilLimited(h, "a-1", [alice]);

    // Then
    expect(passed).toBe(AMIDA_START_CAPACITY);
    const err = h.sent.find((s) => s.msg.type === "error")?.msg;
    expect(err).toEqual({ type: "error", code: "RATE_LIMITED", message: "しばらく待ってから操作してください" });
    expect(framesTo(h, "a-1")).toEqual([]);
    expect(h.amidas.get(ROOM)?.round).toBeNull();
    expect(h.amidas.get(ROOM)?.seq).toBe(AMIDA_START_CAPACITY);
  });

  it("拒まれた後、補充の間隔だけ進めると 1 回通る", async () => {
    // Given
    const h = setup();
    const alice = await joined(h, "a-1", "Alice");
    await startUntilLimited(h, "a-1", [alice]);
    h.sent.length = 0;

    // When
    h.advance(AMIDA_START_REFILL_INTERVAL_MS);
    await h.handle("a-1", startCmd([alice]));

    // Then
    expect(errorsTo(h, "a-1")).toEqual([]);
    expect(lastRound(h, "a-1").seq).toBe(AMIDA_START_CAPACITY + 1);
  });

  it("選ぶ・外す・当てはめる・入れ替える・やり直すには掛けない", async () => {
    // Given: Alice が枠を使い切っている
    const h = setup();
    const alice = await joined(h, "a-1", "Alice");
    await startUntilLimited(h, "a-1", [alice]);
    // 枠の外で始めておく（別の人が始める）
    const bob = await joined(h, "b-1", "Bob");
    await h.handle("b-1", startCmd([alice, bob]));
    h.sent.length = 0;

    // When
    await h.handle("a-1", { command: "amida.claim", line: 0 });
    await h.handle("a-1", { command: "amida.unclaim", line: 0 });
    await h.handle("a-1", { command: "amida.fill" });
    h.advance(revealDurationMs(2));
    await h.handle("a-1", { command: "amida.swap", a: 0, b: 1 });
    await h.handle("a-1", { command: "amida.reset" });

    // Then
    expect(errorsTo(h, "a-1")).toEqual([]);
  });

  it("別の参加者は影響を受けない", async () => {
    // Given
    const h = setup();
    const alice = await joined(h, "a-1", "Alice");
    const bob = await joined(h, "b-1", "Bob");
    await startUntilLimited(h, "a-1", [alice]);
    h.sent.length = 0;

    // When
    await h.handle("b-1", startCmd([bob]));

    // Then
    expect(errorsTo(h, "b-1")).toEqual([]);
  });

  it("別のルームの同じ参加者 ID は影響を受けない（鍵はルームコード + 参加者 ID）", async () => {
    // Given: Alice が枠を使い切り、別のルームに同じ参加者 ID のあみだの接続がある
    const h = setup();
    const alice = await joined(h, "a-1", "Alice");
    h.store.put({
      code: "ROOM-B",
      createdAt: 0,
      participants: [
        { id: alice, displayName: "Alice", connections: new Map<string, string | null>([["z-1", TOOL_AMIDA]]), joinedAt: 0 },
      ],
    });
    await startUntilLimited(h, "a-1", [alice]);
    h.sent.length = 0;

    // When
    await h.handle("z-1", startCmd([alice]));

    // Then
    expect(errorsTo(h, "z-1")).toEqual([]);
    expect(h.amidas.get("ROOM-B")?.round?.phase).toBe("picking");
  });

  it("選んでいる途中で拒まれた始める（AMIDA_ALREADY_PICKING）は枠を減らさない", async () => {
    // Given: 1 回始めた後、選んでいる途中に 20 回始めようとする
    const h = setup();
    const alice = await joined(h, "a-1", "Alice");
    await h.handle("a-1", startCmd([alice]));
    h.sent.length = 0;
    for (let i = 0; i < 20; i++) await h.handle("a-1", startCmd([alice]));
    expect(errorsTo(h, "a-1")).toEqual(Array.from({ length: 20 }, () => "AMIDA_ALREADY_PICKING"));
    await h.handle("a-1", { command: "amida.reset" });

    // When
    const passed = await startUntilLimited(h, "a-1", [alice]);

    // Then: 最初の 1 回の分だけ減っている
    expect(passed).toBe(AMIDA_START_CAPACITY - 1);
  });
});
