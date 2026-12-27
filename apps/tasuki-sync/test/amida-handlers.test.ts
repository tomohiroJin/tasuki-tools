/**
 * あみだくじ（`?tool=amida`）のメッセージ層（#735）。
 *
 * 依存はフェイクで組む。**配信は本物の `makeAmidaBroadcaster`**（投影も本物の `toView`）を通し、送り先の記録（`sent`）で観測する。
 * 時計は単調時計の偽物（手で進める）。**たどる演出の終わりは偽の時計を進めて見る**。
 * 伏せた行き先の検査は、送った値を **JSON の生テキストにして** 行き先の名前・`"result"` の有無を見る。
 */
import { describe, expect, it } from "bun:test";
import { createTokenBucketLimiter, DEFAULT_CAPACITY, DEFAULT_REFILL_PER_SEC } from "@tasuki/rate-limit";
import { MAX_GUEST_NAME_LENGTH, revealDurationMs, toView, trace, type RoundView } from "@tasuki/amida-core";
import { MAX_DISPLAY_NAME } from "@tasuki/room-core";
import {
  AMIDA_DRAFT_CAPACITY,
  AMIDA_DRAFT_REFILL_INTERVAL_MS,
  AMIDA_START_CAPACITY,
  AMIDA_START_REFILL_INTERVAL_MS,
  makeAmidaHandlers,
} from "../src/application/amida-handlers.js";
import { makeAmidaBroadcaster } from "../src/application/amida-broadcast.js";
import { createRateLimitGate } from "../src/application/rate-limit-gate.js";
import { createTokenStore } from "../src/application/token-store.js";
import { InMemoryRoomStore } from "../src/adapters/in-memory-room-store.js";
import { InMemoryRoomStateStore } from "../src/adapters/in-memory-room-state-store.js";
import type { AmidaState } from "@tasuki/amida-core";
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
  amidas: InMemoryRoomStateStore<AmidaState>;
  sent: Sent[];
  advance: (ms: number) => void;
  /** 乱数を差し替える（既定は常に 0） */
  setRandom: (fn: (n: number) => number) => void;
}

function setup(start = MONO_START): Harness {
  const store = new InMemoryRoomStore();
  const amidas = new InMemoryRoomStateStore<AmidaState>();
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
    draftLimiter: createTokenBucketLimiter({
      capacity: AMIDA_DRAFT_CAPACITY,
      refillPerSec: 1000 / AMIDA_DRAFT_REFILL_INTERVAL_MS,
    }),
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

/** 用意の行（回数 1）。id は行の順 */
const rowsOf = (names: readonly string[]) => names.map((name, i) => ({ id: `r${i}`, name, count: 1 }));

/** 名簿のうち `memberIds` に無い人を「外した人」にして、用意を書き換えるコマンド */
const draftCmd = (h: Harness, memberIds: readonly string[], destinations: readonly string[] = [SECRET_A, SECRET_B], hidden = true) => ({
  command: "amida.draft",
    seq: 0,
  rows: rowsOf(destinations),
  excluded: (h.store.get(ROOM)?.participants ?? []).map((p) => p.id).filter((id) => !memberIds.includes(id)),
  guests: [] as { id: string; name: string }[],
  hidden,
});

/** いまあみだを開いている人のうち、`memberIds` に居る人（始める人の画面に出ている、割り振る人の ID） */
const shownMembers = (h: Harness, memberIds: readonly string[]): string[] =>
  (h.store.get(ROOM)?.participants ?? [])
    .filter((p) => [...p.connections.values()].includes(TOOL_AMIDA) && memberIds.includes(p.id))
    .map((p) => p.id);

/** 用意を置いて、いま共有されている版で始める（`amida.draft` → `amida.start { rev }`） */
async function startVia(
  h: Harness,
  connId: string,
  memberIds: readonly string[],
  destinations: readonly string[] = [SECRET_A, SECRET_B],
  hidden = true,
): Promise<void> {
  await h.handle(connId, draftCmd(h, memberIds, destinations, hidden));
  await h.handle(connId, { command: "amida.start", rev: h.amidas.get(ROOM)?.draft.rev ?? 0, members: shownMembers(h, memberIds) });
}

/** 2 人（Alice・Bob）があみだを開き、2 本の縦線を伏せて始めた状態 */
async function twoPicking(h: Harness): Promise<{ alice: string; bob: string }> {
  const alice = await joined(h, "a-1", "Alice");
  const bob = await joined(h, "b-1", "Bob");
  await startVia(h, "a-1", [alice, bob]);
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
    await h.handle("t-1", { command: "amida.start", rev: 0, members: [] });
    await h.handle("t-1", { command: "amida.draft", seq: 0, rows: [], excluded: [], guests: [], hidden: true });
    await h.handle("d-1", { command: "amida.fill" });

    // Then
    expect(errorsTo(h, "t-1")).toEqual(["NOT_IN_ROOM", "NOT_IN_ROOM"]);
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
    await startVia(h, "b-1", [alice, bob]);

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
    await startVia(h, "b-1", [alice]);

    // Then
    expect(errorsTo(h, "b-1")).toEqual([]);
    expect(lastRound(h, "a-1").startedBy).toEqual({ id: bob, name: "Bob" });
  });

  it("あみだを開いていない人（ハブ・ダイスの接続だけ）は、外されていなくても割り振る人に入らない", async () => {
    // Given: Carol はハブとダイスの接続だけで在席している（用意では外していない）
    const h = setup();
    const alice = await joined(h, "a-1", "Alice");
    addOtherToolPerson(h, "p-carol", "Carol", "h-3", null);
    addConnection(h, "p-carol", "d-3", "dice");

    // When
    await startVia(h, "a-1", [alice, "p-carol"]);

    // Then
    expect(errorsTo(h, "a-1")).toEqual([]);
    expect(lastRound(h, "a-1").members).toEqual([{ id: alice, name: "Alice" }]);
  });

  it("始める人の画面に出ていた割り振る人（members）と、サーバーが導いた顔ぶれが違えば AMIDA_DRAFT_CHANGED（版が同じでも。後から人が開いた場合）", async () => {
    // Given: Alice・Bob が開いていて、Alice の画面は [Alice, Bob] の顔ぶれ。その後 Carol が開く
    const h = setup();
    const alice = await joined(h, "a-1", "Alice");
    const bob = await joined(h, "b-1", "Bob");
    await h.handle("a-1", draftCmd(h, [alice, bob]));
    const rev = h.amidas.get(ROOM)?.draft.rev ?? -1;
    await joined(h, "c-1", "Carol");
    h.sent.length = 0;

    // When: 古い顔ぶれのまま始める
    await h.handle("a-1", { command: "amida.start", rev, members: [alice, bob] });

    // Then: 拒まれ、回は始まらない
    expect(errorsTo(h, "a-1")).toEqual(["AMIDA_DRAFT_CHANGED"]);
    expect(h.amidas.get(ROOM)?.round).toBeNull();
  });

  it("割り振る人は、始めた時点であみだを開いている人から外した人を引いた集まり。後から開いた人は入った状態で入る", async () => {
    // Given: Alice・Bob が開いていて、Bob を外した用意
    const h = setup();
    const alice = await joined(h, "a-1", "Alice");
    const bob = await joined(h, "b-1", "Bob");
    await h.handle("a-1", draftCmd(h, [alice]));
    // Carol が後から開く（外されていない）
    const carol = await joined(h, "c-1", "Carol");

    // When
    await h.handle("a-1", { command: "amida.start", rev: h.amidas.get(ROOM)?.draft.rev ?? -1, members: [alice, carol] });

    // Then
    expect(lastRound(h, "c-1").members.map((m) => m.id)).toEqual([alice, carol]);
    expect(lastRound(h, "c-1").members.map((m) => m.id)).not.toContain(bob);
  });

  it("wire から割り振る人・行き先・伏せる設定は受けない（古い形の amida.start は INVALID_COMMAND）", async () => {
    // Given
    const h = setup();
    const alice = await joined(h, "a-1", "Alice");

    // When
    await h.handle("a-1", { command: "amida.start", destinations: ["a", "b"], memberIds: [alice], hidden: true });
    await h.handle("a-1", { command: "amida.start", rev: 0, memberIds: [alice] });

    // Then
    expect(errorsTo(h, "a-1")).toEqual(["INVALID_COMMAND", "INVALID_COMMAND"]);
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
  it("選んでいる間、どの接続へ送ったフレームの生テキストにも slots・permutation・result のキーが無い（名前の一覧は載る）", async () => {
    // Given
    const h = setup();
    const alice = await joined(h, "a-1", "Alice");
    const bob = await joined(h, "b-1", "Bob");

    // When: 伏せて始め、1 本選ぶ
    await startVia(h, "a-1", [alice, bob]);
    await h.handle("b-1", { command: "amida.claim", line: 1 });

    // Then
    expect(framesTo(h, "a-1").length).toBeGreaterThan(1);
    for (const connId of ["a-1", "b-1"]) {
      const raw = rawTo(h, connId);
      expect(raw).not.toContain("\"result\"");
      expect(raw).not.toContain("\"slots\"");
      expect(raw).not.toContain("\"permutation\"");
      // 横線と、名前の一覧は選ぶ段から配る
      expect(raw).toContain("\"ladder\"");
      expect(lastRound(h, connId).destinations).toEqual([SECRET_A, SECRET_B]);
    }
    // 状態にも τ は無い
    expect(h.amidas.get(ROOM)?.round?.slots).toBeNull();
  });

  it("途中で入った人の最初の 1 通にも、slots・permutation・result のキーが無い。用意（draft）は載らない", async () => {
    // Given
    const h = setup();
    await twoPicking(h);

    // When
    await h.handle("c-1", { command: "room.join", code: ROOM, displayName: "Carol" });

    // Then
    expect(framesTo(h, "c-1")).toHaveLength(1);
    const raw = rawTo(h, "c-1");
    expect(raw).toContain("\"picking\"");
    expect(raw).not.toContain("\"result\"");
    expect(raw).toContain("\"ladder\"");
    expect(raw).not.toContain("\"slots\"");
    expect(raw).not.toContain("\"permutation\"");
    expect(raw).not.toContain("\"draft\"");
  });

  it("拒まれた操作の後も、slots・permutation は送らない", async () => {
    // Given
    const h = setup();
    await twoPicking(h);

    // When: 2 本目を選ぼうとして枠で拒まれる
    await h.handle("a-1", { command: "amida.claim", line: 0 });
    await h.handle("a-1", { command: "amida.claim", line: 1 });

    // Then
    expect(errorsTo(h, "a-1")).toEqual(["AMIDA_QUOTA_REACHED"]);
    expect(rawTo(h, "a-1")).not.toContain("\"slots\"");
    expect(rawTo(h, "a-1")).not.toContain("\"permutation\"");
  });

  it("全部埋まる直前まで、伏せる回の τ はサーバーのメモリにも無い。埋まった時に初めて引く", async () => {
    // Given
    const h = setup();
    await twoPicking(h);

    // When
    await h.handle("a-1", { command: "amida.claim", line: 0 });
    const half = h.amidas.get(ROOM)?.round;
    await h.handle("b-1", { command: "amida.claim", line: 1 });

    // Then
    expect(half?.slots).toBeNull();
    expect(JSON.stringify(half)).not.toContain("permutation");
    expect(lastRound(h, "a-1").result?.slots).toHaveLength(2);
  });

  it("伏せないで始めると、選んでいる間から名前の一覧と slots が全員へ届く（result は無い）。全部埋まっても τ は変わらない", async () => {
    // Given
    const h = setup();
    const alice = await joined(h, "a-1", "Alice");
    const bob = await joined(h, "b-1", "Bob");
    h.setRandom((n) => n - 1);

    // When
    await startVia(h, "a-1", [alice, bob], ["朝会", "ふりかえり"], false);

    // Then
    const early = lastRound(h, "b-1");
    expect(early.destinations).toEqual(["朝会", "ふりかえり"]);
    expect(early.slots).toEqual([...(h.amidas.get(ROOM)?.round?.slots ?? [])]);
    expect([...(early.slots ?? [])].sort()).toEqual([0, 1]);
    expect(rawTo(h, "b-1")).not.toContain("\"result\"");
    expect(lastRound(h, "a-1").slots).toEqual(early.slots);

    // When: 全部埋めて開く（乱数を変えても τ は引き直さない）
    h.setRandom(() => 0);
    await h.handle("a-1", { command: "amida.claim", line: 0 });
    await h.handle("b-1", { command: "amida.claim", line: 1 });

    // Then: 選ぶ段で見えていた対応と結果が一致する
    const after = lastRound(h, "b-1");
    expect(after.phase).toBe("revealed");
    expect(after.result?.slots).toEqual(early.slots);
    const bottoms = trace(early.ladder.rungs, early.ladder.rows, 2);
    expect(after.result?.permutation).toEqual(bottoms.map((b) => early.slots![b]!));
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
    await startVia(h, "a-1", [alice]);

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
    await startVia(h, "a-1", [alice], ["朝会 1", "朝会 2"]);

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
    await startVia(h, "b-1", [alice, bob]);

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
    await startVia(h, connId, memberIds);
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
    await startVia(h, "a-1", [alice]);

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
    await startVia(h, "b-1", [alice, bob]);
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
    await startVia(h, "b-1", [bob]);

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
    await startVia(h, "z-1", [alice]);

    // Then
    expect(errorsTo(h, "z-1")).toEqual([]);
    expect(h.amidas.get("ROOM-B")?.round?.phase).toBe("picking");
  });

  it("選んでいる途中で拒まれた始める（AMIDA_ALREADY_PICKING）は枠を減らさない", async () => {
    // Given: 1 回始めた後、選んでいる途中に 20 回始めようとする
    const h = setup();
    const alice = await joined(h, "a-1", "Alice");
    await startVia(h, "a-1", [alice]);
    h.sent.length = 0;
    for (let i = 0; i < 20; i++) await startVia(h, "a-1", [alice]);
    expect(errorsTo(h, "a-1")).toEqual(Array.from({ length: 20 }, () => "AMIDA_ALREADY_PICKING"));
    await h.handle("a-1", { command: "amida.reset" });

    // When
    const passed = await startUntilLimited(h, "a-1", [alice]);

    // Then: 最初の 1 回の分だけ減っている
    expect(passed).toBe(AMIDA_START_CAPACITY - 1);
  });
});

/** 用意の行を 1 つだけ変えた書き換え（枠の試験で、毎回中身を変えるため） */
const draftWith = (name: string, hidden = true) => ({
  command: "amida.draft",
    seq: 0,
  rows: [{ id: "r0", name, count: 1 }],
  excluded: [] as string[],
  guests: [] as { id: string; name: string }[],
  hidden,
});

/**
 * @requirements #784 用意の共有（設計 §4.1〜§4.4・§6.1）
 */
describe("用意（下書き）を共有する", () => {
  it("書き換えると保管され、あみだを開いている全員へ draft つきのフレームが届く。送り主は名簿から引く", async () => {
    // Given
    const h = setup();
    const alice = await joined(h, "a-1", "Alice");
    await joined(h, "b-1", "Bob");

    // When
    await h.handle("a-1", { command: "amida.draft", seq: 0, rows: [{ id: "r0", name: "朝会", count: 2 }], excluded: [], guests: [], hidden: false });

    // Then
    for (const connId of ["a-1", "b-1"]) {
      expect(lastFrame(h, connId).round).toBeNull();
      expect(lastFrame(h, connId).draft).toEqual({
        rows: [{ id: "r0", name: "朝会", count: 2 }],
        excluded: [],
        guests: [],
        hidden: false,
        rev: 1,
        editedBy: { id: alice, name: "Alice" },
      });
    }
    expect(h.amidas.get(ROOM)?.draft.rev).toBe(1);
  });

  it("後に書いた人の用意が全体になる（版は 1 ずつ進み、editedBy は最後の人）", async () => {
    // Given
    const h = setup();
    await joined(h, "a-1", "Alice");
    const bob = await joined(h, "b-1", "Bob");

    // When
    await h.handle("a-1", draftWith("A の案"));
    await h.handle("b-1", draftWith("B の案", false));

    // Then
    const draft = lastFrame(h, "a-1").draft;
    expect(draft?.rows.map((r) => r.name)).toEqual(["B の案"]);
    expect(draft?.hidden).toBe(false);
    expect(draft?.rev).toBe(2);
    expect(draft?.editedBy).toEqual({ id: bob, name: "Bob" });
  });

  it("同じ中身の書き換えは何も変えず、配らず、枠も使わない", async () => {
    // Given
    const h = setup();
    await joined(h, "a-1", "Alice");
    await joined(h, "b-1", "Bob");
    await h.handle("a-1", draftWith("朝会"));
    const stored = h.amidas.get(ROOM);
    h.sent.length = 0;

    // When: 枠の容量の倍だけ同じ中身を送る
    for (let i = 0; i < AMIDA_DRAFT_CAPACITY * 2; i++) await h.handle("b-1", { ...draftWith("朝会"), seq: i });

    // Then: 配らず、送った人へ「何も変わらなかった」返事だけ（番号つき）を、書き換えの数だけ返す
    expect(h.sent.every((x) => x.connId === "b-1" && x.msg.type === "amida.ack" && x.msg.outcome === "unchanged")).toBe(true);
    expect(h.sent.map((x) => (x.msg.type === "amida.ack" ? x.msg.seq : -1))).toEqual(Array.from({ length: AMIDA_DRAFT_CAPACITY * 2 }, (_, i) => i));
    expect(h.amidas.get(ROOM)).toBe(stored);
    await h.handle("b-1", draftWith("朝会!"));
    expect(h.amidas.get(ROOM)?.draft.rev).toBe(2);
  });

  it("回が進んでいる間の書き換えは、状態を変えず・失敗も返さず・配らない（遅れて届いた書き換えで、回の画面に誤りの帯を出さない）", async () => {
    // Given
    const h = setup();
    await twoPicking(h);
    const before = h.amidas.get(ROOM);

    // When
    await h.handle("b-1", { ...draftWith("あとから"), seq: 7 });

    // Then: 失敗は返さず・配らない。返事（rejected。番号つき）だけを送り主へ返す
    expect(errorsTo(h, "b-1")).toEqual([]);
    expect(h.sent).toEqual([{ connId: "b-1", msg: { type: "amida.ack", seq: 7, outcome: "rejected" } }]);
    expect(h.amidas.get(ROOM)).toBe(before);
  });

  it("開いた後の書き換えも捨てる。やり直すと、前の回を始めた時の用意がそのまま出る", async () => {
    // Given
    const h = setup();
    await twoRevealed(h);
    const startedWith = h.amidas.get(ROOM)?.draft;

    // When
    await h.handle("a-1", draftWith("あとから"));
    await h.handle("a-1", { command: "amida.reset" });

    // Then
    expect(errorsTo(h, "a-1")).toEqual([]);
    const frame = lastFrame(h, "b-1");
    expect(frame.round).toBeNull();
    expect(frame.draft?.rows.map((r) => r.name)).toEqual([SECRET_A, SECRET_B]);
    expect(frame.draft?.rev).toBe(startedWith?.rev);
  });

  it("回があるフレームには draft のキーが無い。回が無いフレームには載る", async () => {
    // Given
    const h = setup();
    await twoPicking(h);

    // Then: 回があるときのフレーム
    await h.handle("a-1", { command: "amida.claim", line: 0 });
    expect(rawTo(h, "a-1")).not.toContain("\"draft\"");
    expect(rawTo(h, "b-1")).not.toContain("\"draft\"");

    // When: 開いてやり直す
    await h.handle("b-1", { command: "amida.claim", line: 1 });
    h.sent.length = 0;
    await h.handle("a-1", { command: "amida.reset" });

    // Then
    expect(rawTo(h, "a-1")).toContain("\"draft\"");
  });

  it("後から開いた人は、最初の 1 通で共有の用意を受ける", async () => {
    // Given
    const h = setup();
    await joined(h, "a-1", "Alice");
    await h.handle("a-1", draftWith("朝会"));

    // When
    await h.handle("c-1", { command: "room.join", code: ROOM, displayName: "Carol" });

    // Then
    expect(framesTo(h, "c-1")).toHaveLength(1);
    expect(lastFrame(h, "c-1").draft?.rows.map((r) => r.name)).toEqual(["朝会"]);
  });

  it("形や上限の外（同じ id・行の数・回数）は INVALID_COMMAND で、状態を変えない", async () => {
    // Given
    const h = setup();
    await joined(h, "a-1", "Alice");
    const before = h.amidas.get(ROOM);

    // When
    await h.handle("a-1", { command: "amida.draft", seq: 0, rows: [{ id: "x", name: "a", count: 1 }, { id: "x", name: "b", count: 1 }], excluded: [], guests: [], hidden: true });
    await h.handle("a-1", { command: "amida.draft", seq: 0, rows: Array.from({ length: 31 }, (_, i) => ({ id: `r${i}`, name: "a", count: 1 })), excluded: [], guests: [], hidden: true });
    await h.handle("a-1", { command: "amida.draft", seq: 0, rows: [{ id: "x", name: "a", count: 31 }], excluded: [], guests: [], hidden: true });
    await h.handle("a-1", { command: "amida.draft", seq: 0, rows: [{ id: "x", name: "a".repeat(41), count: 1 }], excluded: [], guests: [], hidden: true });

    // Then
    expect(errorsTo(h, "a-1")).toEqual(["INVALID_COMMAND", "INVALID_COMMAND", "INVALID_COMMAND", "INVALID_COMMAND"]);
    expect(h.amidas.get(ROOM)).toBe(before);
  });

  it("外した人のうち、名簿に居ない人はサーバーが落としてから置く", async () => {
    // Given
    const h = setup();
    await joined(h, "a-1", "Alice");
    const bob = await joined(h, "b-1", "Bob");

    // When
    await h.handle("a-1", { command: "amida.draft", seq: 0, rows: [], excluded: ["p-ghost", bob], guests: [], hidden: true });

    // Then
    expect(lastFrame(h, "a-1").draft?.excluded).toEqual([bob]);
  });
});

/**
 * @requirements #784 始めるは版つき（設計 §4.4）
 */
describe("始める（共有の用意の版から）", () => {
  it("版が違えば AMIDA_DRAFT_CHANGED で拒み、状態も配信も変えない。始めるの枠も減らさない", async () => {
    // Given
    const h = setup();
    const alice = await joined(h, "a-1", "Alice");
    await h.handle("a-1", draftCmd(h, [alice]));
    const before = h.amidas.get(ROOM);
    h.sent.length = 0;

    // When: 古い版で 20 回始めようとする
    for (let i = 0; i < 20; i++) await h.handle("a-1", { command: "amida.start", rev: 0, members: [] });

    // Then
    expect(errorsTo(h, "a-1")).toEqual(Array.from({ length: 20 }, () => "AMIDA_DRAFT_CHANGED"));
    expect(framesTo(h, "a-1")).toEqual([]);
    expect(h.amidas.get(ROOM)).toBe(before);
    expect(await startUntilLimited(h, "a-1", [alice])).toBe(AMIDA_START_CAPACITY);
  });

  it("始まる回の中身は、その版の用意と一致する（行き先・伏せる・割り振る人）", async () => {
    // Given
    const h = setup();
    const alice = await joined(h, "a-1", "Alice");
    const bob = await joined(h, "b-1", "Bob");
    await h.handle("b-1", { command: "amida.draft", seq: 0, rows: [{ id: "r0", name: "朝会", count: 2 }, { id: "r1", name: "夕会", count: 1 }], excluded: [alice], guests: [], hidden: false });

    // When
    await h.handle("a-1", { command: "amida.start", rev: 1, members: [bob] });

    // Then
    const round = lastRound(h, "b-1");
    expect(round.destinations).toEqual(["朝会 1", "朝会 2", "夕会"]);
    expect(round.hidden).toBe(false);
    expect(round.members).toEqual([{ id: bob, name: "Bob" }]);
    expect(round.startedBy.id).toBe(alice);
  });

  it("どの書き換えにも、送った人へだけ同じ番号の返事が 1 つ返る（applied: 当てた・unchanged: 変わらない）", async () => {
    // Given
    const h = setup();
    await joined(h, "a-1", "Alice");
    await joined(h, "b-1", "Bob");
    const acks = (connId: string) => h.sent.flatMap((x) => (x.connId === connId && x.msg.type === "amida.ack" ? [`${x.msg.seq}:${x.msg.outcome}`] : []));

    // When: 当たる・同じ中身（拒む場合は、回の間と枠切れで別に確かめる）
    await h.handle("a-1", { ...draftWith("朝会"), seq: 10 });
    await h.handle("a-1", { ...draftWith("朝会"), seq: 11 });

    // Then
    expect(acks("a-1")).toEqual(["10:applied", "11:unchanged"]);
    expect(errorsTo(h, "a-1")).toEqual([]);
    expect(acks("b-1")).toEqual([]);
  });

  it("返事は、当てた書き換えの配信（draft つきのフレーム）より後に届く", async () => {
    // Given
    const h = setup();
    await joined(h, "a-1", "Alice");
    h.sent.length = 0;

    // When
    await h.handle("a-1", { ...draftWith("朝会"), seq: 1 });

    // Then
    const types = h.sent.filter((x) => x.connId === "a-1").map((x) => x.msg.type);
    expect(types).toEqual(["amida", "amida.ack"]);
  });

  it("枠に当たった書き換えにも、失敗・いまの状態に続けて、番号つきの返事（rejected）が返る", async () => {
    // Given
    const h = setup();
    await joined(h, "a-1", "Alice");
    for (let i = 0; i < AMIDA_DRAFT_CAPACITY; i++) await h.handle("a-1", draftWith(`案${i}`));
    h.sent.length = 0;

    // When
    await h.handle("a-1", { ...draftWith("溢れた案"), seq: 99 });

    // Then
    expect(h.sent.map((x) => x.msg.type)).toEqual(["error", "amida", "amida.ack"]);
    expect(h.sent.at(-1)?.msg).toEqual({ type: "amida.ack", seq: 99, outcome: "rejected" });
  });

  it("書き換えが 1 つ後に届けば、先の版での始めるは拒まれる（後に書いた人が勝つ）", async () => {
    // Given
    const h = setup();
    await joined(h, "a-1", "Alice");
    await joined(h, "b-1", "Bob");
    await h.handle("a-1", draftWith("A の案"));
    await h.handle("b-1", draftWith("B の案"));

    // When: Alice は自分の版（1）のまま始めようとする
    await h.handle("a-1", { command: "amida.start", rev: 1, members: [] });

    // Then
    expect(errorsTo(h, "a-1")).toEqual(["AMIDA_DRAFT_CHANGED"]);
    expect(h.amidas.get(ROOM)?.round).toBeNull();
  });
});

/**
 * @requirements #784 用意の書き換えの枠（設計 §7）
 */
describe("用意の書き換えの枠（ルームと参加者ごとのトークンバケツ）", () => {
  it(`時間を進めずに別の中身を送り続けると ${AMIDA_DRAFT_CAPACITY} 回通り、次からは捨て、本人へ書き換えの失敗（AMIDA_DRAFT_RATE_LIMITED）といまの状態を 1 通返す`, async () => {
    // Given
    const h = setup();
    await joined(h, "a-1", "Alice");
    await joined(h, "b-1", "Bob");

    // When
    for (let i = 0; i < AMIDA_DRAFT_CAPACITY; i++) await h.handle("a-1", draftWith(`案${i}`));
    h.sent.length = 0;
    await h.handle("a-1", draftWith("溢れた案"));

    // Then
    expect(errorsTo(h, "a-1")).toEqual(["AMIDA_DRAFT_RATE_LIMITED"]);
    expect(framesTo(h, "a-1")).toHaveLength(1);
    expect(lastFrame(h, "a-1").draft?.rows[0]?.name).toBe(`案${AMIDA_DRAFT_CAPACITY - 1}`);
    expect(framesTo(h, "b-1")).toEqual([]);
    expect(h.amidas.get(ROOM)?.draft.rev).toBe(AMIDA_DRAFT_CAPACITY);
  });

  it("補充の間隔だけ進めると 1 回通る", async () => {
    // Given
    const h = setup();
    await joined(h, "a-1", "Alice");
    for (let i = 0; i < AMIDA_DRAFT_CAPACITY; i++) await h.handle("a-1", draftWith(`案${i}`));
    await h.handle("a-1", draftWith("溢れた案"));
    h.sent.length = 0;

    // When
    h.advance(AMIDA_DRAFT_REFILL_INTERVAL_MS);
    await h.handle("a-1", draftWith("補充後の案"));

    // Then
    expect(lastFrame(h, "a-1").draft?.rows[0]?.name).toBe("補充後の案");
    expect(h.amidas.get(ROOM)?.draft.rev).toBe(AMIDA_DRAFT_CAPACITY + 1);
  });

  it("書き換えの枠と始めるの枠は別（食い合わない）", async () => {
    // Given: 書き換えの枠を使い切る
    const h = setup();
    const alice = await joined(h, "a-1", "Alice");
    for (let i = 0; i < AMIDA_DRAFT_CAPACITY; i++) {
      await h.handle("a-1", { ...draftWith(`案${i}`), rows: [{ id: "r0", name: `案${i}`, count: 2 }] });
    }
    await h.handle("a-1", draftWith("溢れた案"));

    // When: 始める（版は枠で拒まれた書き換えの手前のもの）
    h.sent.length = 0;
    await h.handle("a-1", { command: "amida.start", rev: h.amidas.get(ROOM)?.draft.rev ?? -1, members: [alice] });

    // Then
    expect(errorsTo(h, "a-1")).toEqual([]);
    expect(h.amidas.get(ROOM)?.round?.phase).toBe("picking");
  });

  it("始めるの枠を使い切っても、書き換えは通る", async () => {
    // Given
    const h = setup();
    const alice = await joined(h, "a-1", "Alice");
    await startUntilLimited(h, "a-1", [alice]);
    h.sent.length = 0;

    // When
    await h.handle("a-1", draftWith("新しい案"));

    // Then
    expect(lastFrame(h, "a-1").draft?.rows[0]?.name).toBe("新しい案");
  });

  it("別の参加者・別のルームの同じ参加者 ID は影響を受けない", async () => {
    // Given
    const h = setup();
    const alice = await joined(h, "a-1", "Alice");
    await joined(h, "b-1", "Bob");
    h.store.put({
      code: "ROOM-B",
      createdAt: 0,
      participants: [
        { id: alice, displayName: "Alice", connections: new Map<string, string | null>([["z-1", TOOL_AMIDA]]), joinedAt: 0 },
      ],
    });
    for (let i = 0; i < AMIDA_DRAFT_CAPACITY; i++) await h.handle("a-1", draftWith(`案${i}`));
    await h.handle("a-1", draftWith("溢れた案"));
    h.sent.length = 0;

    // When
    await h.handle("b-1", draftWith("Bob の案"));
    await h.handle("z-1", draftWith("別のルームの案"));

    // Then
    expect(lastFrame(h, "b-1").draft?.rows[0]?.name).toBe("Bob の案");
    expect(h.amidas.get("ROOM-B")?.draft.rows[0]?.name).toBe("別のルームの案");
  });
});

/**
 * @requirements #786 ルームにいない人（ゲスト）を名前だけで割り振る人に足す
 */
describe("ゲスト（ルームにいない人）", () => {
  const guestCmd = (h: Harness, memberIds: readonly string[], guests: readonly { id: string; name: string }[], hidden = true) => ({
    ...draftCmd(h, memberIds, [SECRET_A, SECRET_B, "ひるね"], hidden),
    guests,
  });
  const acksTo = (h: Harness, connId: string): string[] =>
    h.sent.flatMap((x) => (x.connId === connId && x.msg.type === "amida.ack" ? [`${x.msg.seq}:${x.msg.outcome}`] : []));

  it("ゲストを足した用意は全員の画面に同じように届く（用意のフレームに載り、版が進み、送った人へ applied）", async () => {
    // Given
    const h = setup();
    const alice = await joined(h, "a-1", "Alice");
    await joined(h, "b-1", "Bob");

    // When
    await h.handle("a-1", { ...guestCmd(h, [alice], [{ id: "g-aaa", name: "ゲストA" }]), seq: 7 });

    // Then
    for (const connId of ["a-1", "b-1"]) expect(lastFrame(h, connId).draft?.guests).toEqual([{ id: "g-aaa", name: "ゲストA" }]);
    expect(h.amidas.get(ROOM)?.draft.rev).toBe(1);
    expect(acksTo(h, "a-1")).toEqual(["7:applied"]);
  });

  it("ゲストの名前は表示名の規約で正規化して保存する（前後・中の空白・全角）。保存された名前が全員に届く", async () => {
    // Given
    const h = setup();
    const alice = await joined(h, "a-1", "Alice");

    // When
    await h.handle("a-1", guestCmd(h, [alice], [{ id: "g-aaa", name: "  ゲスト　\t太郎  " }]));

    // Then
    expect(lastFrame(h, "a-1").draft?.guests).toEqual([{ id: "g-aaa", name: "ゲスト 太郎" }]);
  });

  it("規約に通らない名前（空白だけ・字面の無い字・正規化の後で長すぎる）は AMIDA_INVALID_GUEST_NAME で、状態は変えず rejected を返す", async () => {
    // Given
    const h = setup();
    const alice = await joined(h, "a-1", "Alice");
    await h.handle("a-1", guestCmd(h, [alice], [{ id: "g-aaa", name: "ゲストA" }]));
    const before = h.amidas.get(ROOM);
    h.sent.length = 0;

    // When: 空白だけ・ゼロ幅だけ・「ﷺ」（NFKC で 18 字に展開される）が 3 つ
    const bad = ["   ", "\u200d", "ﷺﷺﷺ"];
    for (const [i, name] of bad.entries()) await h.handle("a-1", { ...guestCmd(h, [alice], [{ id: "g-aaa", name }]), seq: 20 + i });

    // Then
    expect(errorsTo(h, "a-1")).toEqual(bad.map(() => "AMIDA_INVALID_GUEST_NAME"));
    expect(acksTo(h, "a-1")).toEqual(["20:rejected", "21:rejected", "22:rejected"]);
    expect(h.amidas.get(ROOM)).toBe(before);
  });

  it("名簿の参加者（いまあみだを開いていない人も）と同じ名前、前に並ぶゲストと同じ名前は AMIDA_GUEST_NAME_TAKEN。大文字小文字は参加の重複拒否と同じ扱い", async () => {
    // Given: Carol は名簿に居るが、あみだは開いていない（ほかの道具の接続だけ）
    const h = setup();
    const alice = await joined(h, "a-1", "Alice");
    addOtherToolPerson(h, "p-carol", "Carol", "t-9", "timer");
    h.sent.length = 0;

    // When
    await h.handle("a-1", { ...guestCmd(h, [alice], [{ id: "g-1", name: "carol" }]), seq: 1 });
    await h.handle("a-1", { ...guestCmd(h, [alice], [{ id: "g-1", name: "ALICE" }]), seq: 2 });
    await h.handle("a-1", { ...guestCmd(h, [alice], [{ id: "g-1", name: "ゲスト" }, { id: "g-2", name: "ゲスト" }]), seq: 3 });

    // Then
    expect(errorsTo(h, "a-1")).toEqual(["AMIDA_GUEST_NAME_TAKEN", "AMIDA_GUEST_NAME_TAKEN", "AMIDA_GUEST_NAME_TAKEN"]);
    expect(acksTo(h, "a-1")).toEqual(["1:rejected", "2:rejected", "3:rejected"]);
    expect(h.amidas.get(ROOM)?.draft.guests).toEqual([]);
  });

  it("同名は、正規化した後の名前で見る。全角の ａｌｉｃｅ は名簿の Alice と同名、全角と半角の Zed を別 ID で送っても同名（ハンドラが核へ規約を渡している）", async () => {
    // Given
    const h = setup();
    const alice = await joined(h, "a-1", "Alice");
    h.sent.length = 0;

    // When
    await h.handle("a-1", { ...guestCmd(h, [alice], [{ id: "g-1", name: "ａｌｉｃｅ" }]), seq: 1 });
    await h.handle("a-1", { ...guestCmd(h, [alice], [{ id: "g-1", name: "Ｚｅｄ" }, { id: "g-2", name: "Zed" }]), seq: 2 });

    // Then
    expect(errorsTo(h, "a-1")).toEqual(["AMIDA_GUEST_NAME_TAKEN", "AMIDA_GUEST_NAME_TAKEN"]);
    expect(h.amidas.get(ROOM)?.draft.guests).toEqual([]);
  });

  it("境界の形（g- の無い ID・上限を超える人数・重複 ID・長すぎる名前）は INVALID_COMMAND で、状態は変わらない", async () => {
    // Given
    const h = setup();
    const alice = await joined(h, "a-1", "Alice");
    const before = h.amidas.get(ROOM);
    h.sent.length = 0;

    // When
    await h.handle("a-1", guestCmd(h, [alice], [{ id: "p-alice", name: "ゲスト" }]));
    await h.handle("a-1", guestCmd(h, [alice], Array.from({ length: 31 }, (_, i) => ({ id: `g-${i}`, name: `ゲスト${i}` }))));
    await h.handle("a-1", guestCmd(h, [alice], [{ id: "g-1", name: "あ" }, { id: "g-1", name: "い" }]));
    await h.handle("a-1", guestCmd(h, [alice], [{ id: "g-1", name: "あ".repeat(41) }]));
    await h.handle("a-1", { ...guestCmd(h, [alice], []), guests: undefined });

    // Then
    expect(errorsTo(h, "a-1")).toEqual(["INVALID_COMMAND", "INVALID_COMMAND", "INVALID_COMMAND", "INVALID_COMMAND", "INVALID_COMMAND"]);
    expect(h.amidas.get(ROOM)).toBe(before);
  });

  it("ゲストの名前の上限は、参加者の表示名の上限（room-core）と同じ値", () => {
    expect(MAX_GUEST_NAME_LENGTH).toBe(MAX_DISPLAY_NAME);
  });

  it("始めると、割り振る人にゲストが加わり、全員の画面の members に同じ形で載る。members（顔ぶれ）の照合はルームにいる人だけ", async () => {
    // Given
    const h = setup();
    const alice = await joined(h, "a-1", "Alice");
    const bob = await joined(h, "b-1", "Bob");
    await h.handle("a-1", guestCmd(h, [alice, bob], [{ id: "g-aaa", name: "ゲストA" }]));

    // When
    await h.handle("a-1", { command: "amida.start", rev: h.amidas.get(ROOM)?.draft.rev ?? 0, members: [alice, bob] });

    // Then
    expect(errorsTo(h, "a-1")).toEqual([]);
    for (const connId of ["a-1", "b-1"]) {
      const round = lastRound(h, connId);
      expect(round.members).toEqual([
        { id: alice, name: "Alice" },
        { id: bob, name: "Bob" },
        { id: "g-aaa", name: "ゲストA" },
      ]);
      expect(round.lineCount).toBe(3);
    }
  });

  it("ゲストは自分で選べない。ルームにいる人が選び終えると、残りの縦線にゲストが入って開き、結果の担当にゲストの名前が載る", async () => {
    // Given: 3 本・3 人（Alice・Bob・ゲスト）
    const h = setup();
    const alice = await joined(h, "a-1", "Alice");
    const bob = await joined(h, "b-1", "Bob");
    await h.handle("a-1", guestCmd(h, [alice, bob], [{ id: "g-aaa", name: "ゲストA" }]));
    await h.handle("a-1", { command: "amida.start", rev: 1, members: [alice, bob] });
    h.sent.length = 0;

    // When
    await h.handle("a-1", { command: "amida.claim", line: 0 });
    expect(lastRound(h, "a-1").phase).toBe("picking");
    await h.handle("b-1", { command: "amida.claim", line: 2 });

    // Then
    const round = lastRound(h, "a-1");
    expect(round.phase).toBe("revealed");
    expect(round.lines.map((l) => l.owner)).toEqual([alice, "g-aaa", bob]);
    expect(round.result?.owners.slice().sort()).toEqual([alice, bob, "g-aaa"].sort());
    expect(errorsTo(h, "a-1")).toEqual([]);
  });

  it("ゲストの縦線の当てはめは、サーバーの乱数源（deps.random）から引く", async () => {
    // Given: 4 本・4 人（Alice・ゲスト 3）。乱数は最大側（n - 1）を返す
    const h = setup();
    const alice = await joined(h, "a-1", "Alice");
    h.setRandom((n) => n - 1);
    const guests = [{ id: "g-1", name: "一" }, { id: "g-2", name: "二" }, { id: "g-3", name: "三" }];
    await h.handle("a-1", { ...guestCmd(h, [alice], guests), rows: rowsOf(["a", "b", "c", "d"]) });
    await h.handle("a-1", { command: "amida.start", rev: 1, members: [alice] });

    // When
    await h.handle("a-1", { command: "amida.claim", line: 0 });

    // Then: 乱数が最大側なら、最後の候補を最後の空きへ（g-3 → 縦線 3、g-2 → 縦線 2、g-1 → 縦線 1）。1 人 1 本ずつ
    const round = lastRound(h, "a-1");
    expect(round.phase).toBe("revealed");
    expect(round.lines.map((l) => l.owner)).toEqual([alice, "g-1", "g-2", "g-3"]);
  });

  it("ルームにいる割り振る人が 0 人（全員を外した）でも、ゲストが居れば始められ、始めた時点で全部をゲストへ当てはめて開く", async () => {
    // Given
    const h = setup();
    await joined(h, "a-1", "Alice");
    await joined(h, "b-1", "Bob");
    await h.handle("a-1", guestCmd(h, [], [{ id: "g-1", name: "一" }, { id: "g-2", name: "二" }, { id: "g-3", name: "三" }]));

    // When
    await h.handle("a-1", { command: "amida.start", rev: 1, members: [] });

    // Then
    expect(errorsTo(h, "a-1")).toEqual([]);
    const round = lastRound(h, "b-1");
    expect(round.phase).toBe("revealed");
    expect(round.lines.map((l) => l.owner).sort()).toEqual(["g-1", "g-2", "g-3"]);
  });

  it("ゲストも参加者も居なければ AMIDA_NO_MEMBERS。ゲストを足した後に始める版が古ければ AMIDA_DRAFT_CHANGED", async () => {
    // Given
    const h = setup();
    const alice = await joined(h, "a-1", "Alice");
    await h.handle("a-1", draftCmd(h, [])); // 全員を外す。ゲストも居ない
    h.sent.length = 0;

    // When / Then
    await h.handle("a-1", { command: "amida.start", rev: 1, members: [] });
    expect(errorsTo(h, "a-1")).toEqual(["AMIDA_NO_MEMBERS"]);
    await h.handle("a-1", guestCmd(h, [alice], [{ id: "g-1", name: "一" }]));
    await h.handle("a-1", { command: "amida.start", rev: 1, members: [alice] });
    expect(errorsTo(h, "a-1")).toEqual(["AMIDA_NO_MEMBERS", "AMIDA_DRAFT_CHANGED"]);
  });

  it("ゲストを足した後に同名の人が入っても、保存済みのゲストは照らし直さない（行き先だけを直す書き換えが通る）。新しいゲストの同名は拒む", async () => {
    // Given: Alice がゲスト Bob を足し、その後に同名の Bob がルームへ入る
    const h = setup();
    const alice = await joined(h, "a-1", "Alice");
    await h.handle("a-1", guestCmd(h, [alice], [{ id: "g-aaa", name: "Bob" }]));
    await joined(h, "b-1", "Bob");
    h.sent.length = 0;

    // When: ゲストはそのままで、行き先の名前だけを変える
    await h.handle("a-1", { ...guestCmd(h, [alice], [{ id: "g-aaa", name: "Bob" }]), rows: rowsOf(["変えた"]), seq: 9 });

    // Then
    expect(errorsTo(h, "a-1")).toEqual([]);
    expect(h.amidas.get(ROOM)?.draft.rows.map((r) => r.name)).toEqual(["変えた"]);
    expect(h.amidas.get(ROOM)?.draft.guests).toEqual([{ id: "g-aaa", name: "Bob" }]);

    // 新しく足すゲストが名簿の人と同名なら、いままでどおり拒む
    await h.handle("a-1", guestCmd(h, [alice], [{ id: "g-aaa", name: "Bob" }, { id: "g-bbb", name: "bob" }]));
    expect(errorsTo(h, "a-1")).toEqual(["AMIDA_GUEST_NAME_TAKEN"]);
  });

  it("保存済みのゲストと同じ ID でも、名前を名簿の人の名前に変えれば新しいゲストとして検める（ID だけで見分けない）", async () => {
    // Given: 名簿に Alice。保存済みのゲスト g-aaa は名簿の誰とも重ならない名前
    const h = setup();
    const alice = await joined(h, "a-1", "Alice");
    await h.handle("a-1", guestCmd(h, [alice], [{ id: "g-aaa", name: "X" }]));
    h.sent.length = 0;

    // When: 同じ ID のまま、名前を名簿の人（Alice）の名前へ変える
    await h.handle("a-1", guestCmd(h, [alice], [{ id: "g-aaa", name: "Alice" }]));

    // Then
    expect(errorsTo(h, "a-1")).toEqual(["AMIDA_GUEST_NAME_TAKEN"]);
    expect(h.amidas.get(ROOM)?.draft.guests).toEqual([{ id: "g-aaa", name: "X" }]);
  });

  it("保存済みのゲストと同名（正規化で一致する形）の新しいゲストを別の ID で足すと拒む（保存済みも照合相手に入る）", async () => {
    // Given: 保存済みのゲスト g-aaa「ゲストZ」。名簿の誰ともその名前は重ならない
    const h = setup();
    const alice = await joined(h, "a-1", "Alice");
    await h.handle("a-1", guestCmd(h, [alice], [{ id: "g-aaa", name: "Zed" }]));
    h.sent.length = 0;

    // When: 保存済みはそのまま、別の ID で大文字小文字だけ違う同名を足す
    await h.handle("a-1", guestCmd(h, [alice], [{ id: "g-aaa", name: "Zed" }, { id: "g-bbb", name: "ZED" }]));

    // Then
    expect(errorsTo(h, "a-1")).toEqual(["AMIDA_GUEST_NAME_TAKEN"]);
    expect(h.amidas.get(ROOM)?.draft.guests).toEqual([{ id: "g-aaa", name: "Zed" }]);
  });

  it("保存済みのゲストと字面がまったく同じ名前の新しいゲストを別の ID で足すと拒む（名前だけで保存済みと見なさない）", async () => {
    // Given: 保存済みのゲスト g-aaa「Zed」。名簿の誰ともその名前は重ならない
    const h = setup();
    const alice = await joined(h, "a-1", "Alice");
    await h.handle("a-1", guestCmd(h, [alice], [{ id: "g-aaa", name: "Zed" }]));
    h.sent.length = 0;

    // When: 保存済みはそのまま、別の ID で字面が同じ名前を足す
    await h.handle("a-1", guestCmd(h, [alice], [{ id: "g-aaa", name: "Zed" }, { id: "g-bbb", name: "Zed" }]));

    // Then
    expect(errorsTo(h, "a-1")).toEqual(["AMIDA_GUEST_NAME_TAKEN"]);
    expect(h.amidas.get(ROOM)?.draft.guests).toEqual([{ id: "g-aaa", name: "Zed" }]);
  });

  it("ゲストだけで始めた回は、始めた時刻（同期サーバーの単調時計）で開く（開いた時刻が 0 にならない）", async () => {
    // Given: 時計を進めた後の時刻で始める。ゲストが 2 人で、ルームにいる人は割り振らない
    const h = setup();
    await joined(h, "a-1", "Alice");
    await h.handle("a-1", guestCmd(h, [], [{ id: "g-1", name: "一" }, { id: "g-2", name: "二" }], false));
    h.advance(3_000);

    // When
    await h.handle("a-1", { command: "amida.start", rev: 1, members: [] });

    // Then
    expect(errorsTo(h, "a-1")).toEqual([]);
    const round = h.amidas.get(ROOM)?.round;
    if (round?.phase !== "revealed") throw new Error("前提: ゲストだけの回はその場で開く");
    expect(round.reveal.revealedAt).toBe(MONO_START + 3_000);
  });
});
