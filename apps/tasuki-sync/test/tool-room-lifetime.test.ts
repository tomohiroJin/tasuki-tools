/**
 * 道具ごとの組み立て（`assembly/<道具>.ts`）が返す、ルームの破棄の後始末（`ToolRoomLifetime`）。
 *
 * 破棄の順序は `destroy-room.test.ts` が偽物の道具で見る。**中身（何を止めて何を捨てるか）は道具ごとの
 * 組み立てにある**ので、ここは本番と同じ `assembleXxx` を通し、道具 1 つずつについて
 * 「そのルームの状態だけが消える」「予約・猶予・生成がそのルームの分だけ止まる」を見る。
 *
 * @requirements Issue #79, #91 E6, #94 E10, #406, #429, #476, #573, #725, #735
 */

import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { INITIAL_AGENDA_STATE, replaceScenario, start as startAgenda } from "@tasuki/agenda-core";
import { INITIAL_AMIDA_STATE } from "@tasuki/amida-core";
import { INITIAL_MEMO_STATE } from "@tasuki/memo-core";
import { chooseMethod, INITIAL_CHECKIN_STATE, playCard } from "@tasuki/checkin-core";
import { INITIAL_DICE_STATE } from "@tasuki/dice-core";
import { createRound, type CardGame } from "@tasuki/poker-core";
import { createTokenBucketLimiter } from "@tasuki/rate-limit";
import type { Room } from "@tasuki/room-core";
import { INITIAL_ROULETTE_STATE } from "@tasuki/roulette-core";
import { INITIAL_TOPIC_STATE } from "@tasuki/topic-core";
import { createTrackState, start as startTrack } from "@tasuki/track-core";
import { INITIAL_VOTE_STATE } from "@tasuki/vote-core";
import { InMemoryRoomStore } from "../src/adapters/in-memory-room-store.js";
import { InMemoryTimerStore } from "../src/adapters/in-memory-timer-store.js";
import { NanoidCodeGen } from "../src/adapters/nanoid-code-gen.js";
import { FakeClock } from "../src/adapters/system-clock.js";
import { RAW_TOOL_IDS } from "../src/adapters/ws/raw-tools.js";
import type { WsAdapter } from "../src/adapters/ws-adapter.js";
import { AiLimiter } from "../src/application/ai-limits.js";
import { createTokenStore } from "../src/application/token-store.js";
import { createRateLimitGate } from "../src/application/rate-limit-gate.js";
import { TOOL_IDS, type KnownToolId } from "../src/application/tool-id.js";
import { TopicGenerator } from "../src/application/topic-generation.js";
import { assembleAgenda } from "../src/assembly/agenda.js";
import { assembleAmida } from "../src/assembly/amida.js";
import { assembleMemo } from "../src/assembly/memo.js";
import { assembleCheckin } from "../src/assembly/checkin.js";
import { late, type AssemblyBase, type TimerSide, type ToolPartBase } from "../src/assembly/context.js";
import { assembleDice } from "../src/assembly/dice.js";
import { assemblePoker } from "../src/assembly/poker.js";
import { assembleRoulette } from "../src/assembly/roulette.js";
import { assembleTopic, createAiBudget, createTopicResources } from "../src/assembly/topic.js";
import { assembleTrack } from "../src/assembly/track.js";
import { assembleVote } from "../src/assembly/vote.js";
import type { SyncConfig } from "../src/config.js";
import { spyHub } from "./support/hub.js";
import { testLogger, testRefEncoder } from "./support/test-logger.js";

const ROOM = "ROOM-A";
const OTHER = "ROOM-B";

// ── 予約を数える偽のタイマー ─────────────────────────────────────────────
// 組み立ては大域の `setTimeout` を呼ぶときに引くので、差し替えれば予約の口まで本物を通せる。

const realSetTimeout = globalThis.setTimeout;
const realClearTimeout = globalThis.clearTimeout;
/** 予約中（まだ消されていない）のハンドル。 */
let pending: Set<unknown>;

beforeEach(() => {
  pending = new Set();
  let next = 0;
  globalThis.setTimeout = ((): number => {
    next += 1;
    pending.add(next);
    return next;
  }) as unknown as typeof setTimeout;
  globalThis.clearTimeout = ((handle: unknown): void => {
    pending.delete(handle);
  }) as unknown as typeof clearTimeout;
});

afterEach(() => {
  globalThis.setTimeout = realSetTimeout;
  globalThis.clearTimeout = realClearTimeout;
});

// ── 組み立ての材料 ────────────────────────────────────────────────────

function makeBase(): AssemblyBase {
  const ws = late<WsAdapter>("wsAdapter");
  const silent = { send: () => {}, broadcast: () => {} };
  ws.set({ to: Object.fromEntries(RAW_TOOL_IDS.map((id) => [id, silent])) } as unknown as WsAdapter);
  return {
    config: {} as SyncConfig,
    store: new InMemoryRoomStore(),
    timers: new InMemoryTimerStore(),
    tokens: createTokenStore(),
    clock: new FakeClock(1_000_000),
    monotonicClock: { now: () => 0 },
    random: { randomInt: () => 0 } as unknown as AssemblyBase["random"],
    codeGen: new NanoidCodeGen(),
    logger: testLogger,
    refEncoder: testRefEncoder,
    rateLimiter: createTokenBucketLimiter({ capacity: 1, refillPerSec: 1 }),
    timerBroadcaster: {} as AssemblyBase["timerBroadcaster"],
    hubBroadcaster: spyHub(),
    ws,
  };
}

const timerSide = {} as TimerSide;
const topicBroadcaster = { sendCurrent: () => {}, publish: () => {} };

/** 接続の有無と道具を指定して名簿を組む。 */
function roomOf(code: string, tool: string, present: Record<string, boolean>): Room {
  return {
    code,
    createdAt: 0,
    participants: Object.entries(present).map(([id, online]) => ({
      id,
      displayName: id,
      connections: new Map(online ? [[`${code}-${id}`, tool]] : []),
      joinedAt: 0,
    })),
  } as Room;
}

// ── 道具の表 ──────────────────────────────────────────────────────────

interface Subject {
  readonly part: ToolPartBase;
  /** そのルームの状態を置く。 */
  readonly seed: (code: string) => void;
  /**
   * そのルームに、あとから発火するもの（予約・猶予・生成）を 1 つ作る。**無い道具は null と明示する。**
   */
  readonly arm: ((code: string) => void) | null;
}

/** お題。生成の口だけを差し替えて、中断の合図を覗けるようにする。 */
function topicSubject(): Subject & { readonly signals: AbortSignal[] } {
  const base = makeBase();
  const ai = createAiBudget(base);
  const resources = createTopicResources(base, ai);
  const signals: AbortSignal[] = [];
  const generator = new TopicGenerator({
    topics: resources.topics,
    clock: base.clock,
    publish: () => {},
    provider: {
      generate: (_language, _difficulty, _category, signal) => {
        signals.push(signal);
        return new Promise<unknown>(() => {});
      },
    },
    aiLimiter: new AiLimiter({ clock: base.clock, dailyLimit: 10, cooldownMs: 0, maxConcurrent: 2 }),
    logger: testLogger,
    refEncoder: testRefEncoder,
  });
  const part = assembleTopic(base, timerSide, { ...resources, generator }, ai);
  return {
    part,
    signals,
    // AI を解錠した状態にする（未解錠では生成が走らず定型になる）。
    seed: (code) => part.states.put(code, { ...INITIAL_TOPIC_STATE, aiUnlocked: true }),
    arm: (code) => {
      generator.request(code, { mode: "ai", language: "TypeScript", difficulty: "easy", category: "tdd" });
    },
  };
}

/** 道具の一覧から timer を除いた全部（timer は `makeHandlers` が持つ）。行が足りなければ型検査が落ちる。 */
type ToolKey = Exclude<KnownToolId, "timer">;

const SUBJECTS: Record<ToolKey, () => Subject> = {
  topic: topicSubject,
  roulette: () => {
    const part = assembleRoulette(makeBase(), timerSide);
    return { part, seed: (code) => part.states.put(code, INITIAL_ROULETTE_STATE), arm: null };
  },
  agenda: () => {
    const base = makeBase();
    // ここは状態と予約の後始末を見るので、お題の配信は空にする
    const part = assembleAgenda(base, timerSide, { sendCurrent: () => {} });
    const planned = replaceScenario(INITIAL_AGENDA_STATE, {
      title: "定例",
      steps: [{ name: "ふりかえり", durationSec: 60, onTimeout: "advance" }],
    })._unsafeUnwrap();
    const running = startAgenda(planned, 0)._unsafeUnwrap();
    const seed = (code: string): void => part.states.put(code, running);
    return {
      part,
      seed,
      // 期限の前に予約が呼ばれた形にする（ハンドラが状態に合わせて張り直す）。
      arm: (code) => {
        base.store.put(roomOf(code, "agenda", {}));
        part.layer.onDue(code);
      },
    };
  },
  checkin: () => {
    const base = makeBase();
    const part = assembleCheckin(base, timerSide);
    const chosen = chooseMethod(INITIAL_CHECKIN_STATE, { seq: 0, method: "weather" });
    const played = playCard(chosen, { participantId: "p-a", seq: chosen.round!.seq, card: "sunny" })._unsafeUnwrap();
    return {
      part,
      seed: (code) => part.states.put(code, played),
      // 2 人とも在席したあと、札を出していない人が切れる（すぐには開かず、猶予を置く）。
      arm: (code) => {
        base.store.put(roomOf(code, "checkin", { "p-a": true, "p-b": true }));
        part.onRosterBroadcast!(code);
        base.store.put(roomOf(code, "checkin", { "p-a": true, "p-b": false }));
        part.onRosterBroadcast!(code);
      },
    };
  },
  track: () => {
    const base = makeBase();
    const part = assembleTrack(base, timerSide);
    const running = startTrack(createTrackState({ mono: 0, wallMs: 0 }), {
      label: "実装",
      kind: "work",
      now: 0,
    })._unsafeUnwrap();
    return {
      part,
      seed: (code) => part.states.put(code, running),
      // 計測中に全員が切断する。
      arm: (code) => {
        base.store.put(roomOf(code, "track", { "p-a": false }));
        part.onRosterBroadcast!(code);
      },
    };
  },
  dice: () => {
    const part = assembleDice(makeBase(), timerSide);
    return { part, seed: (code) => part.states.put(code, INITIAL_DICE_STATE), arm: null };
  },
  vote: () => {
    const base = makeBase();
    const part = assembleVote(base, timerSide, createTopicResources(base, createAiBudget(base)));
    return { part, seed: (code) => part.states.put(code, INITIAL_VOTE_STATE), arm: null };
  },
  amida: () => {
    const part = assembleAmida(makeBase(), timerSide);
    return { part, seed: (code) => part.states.put(code, INITIAL_AMIDA_STATE), arm: null };
  },
  memo: () => {
    const base = makeBase();
    const part = assembleMemo(base, timerSide, createTopicResources(base, createAiBudget(base)));
    return { part, seed: (code) => part.states.put(code, INITIAL_MEMO_STATE), arm: null };
  },
  poker: () => {
    const base = makeBase();
    const part = assemblePoker(base, timerSide, topicBroadcaster);
    // 隠しモードの最中で、2 人ともまだチェンジしていない。
    const game: CardGame = {
      status: "exchanging",
      players: ["p-a", "p-b"],
      hands: new Map(),
      exchanged: new Set(),
      deck: [],
      discards: [],
      away: new Map(),
    };
    return {
      part,
      seed: (code) => part.states.put(code, { ...createRound(), game }),
      // チェンジの前の人が切れていると分かる（開くのを待つ猶予を置く）。
      arm: (code) => {
        base.store.put(roomOf(code, "poker", { "p-a": true, "p-b": false }));
        part.layer.handleParticipantRemoved(code, "p-gone");
      },
    };
  },
};

const TOOL_KEYS = TOOL_IDS.filter((id): id is ToolKey => id !== "timer");

describe("道具の組み立てが返す後始末", () => {
  it("表は、道具の一覧から timer を除いた全部を持つ", () => {
    expect(Object.keys(SUBJECTS).sort()).toEqual([...TOOL_KEYS].sort());
  });

  describe.each(TOOL_KEYS)("%s", (tool) => {
    it("remove は、そのルームの状態だけを消す", () => {
      // Given: 2 つのルームに状態がある
      const { part, seed } = SUBJECTS[tool]();
      seed(ROOM);
      seed(OTHER);
      const kept = part.states.get(OTHER);
      expect(part.states.get(ROOM)).toBeDefined();
      expect(kept).toBeDefined();

      // When: 止めてから（状態はまだ残る）、捨てる
      part.destroy.stop(ROOM);
      expect(part.states.get(ROOM)).toBeDefined();
      part.destroy.remove(ROOM);

      // Then
      expect(part.states.get(ROOM)).toBeUndefined();
      expect(part.states.get(OTHER)).toBe(kept);
    });
  });

  it.each(["agenda", "checkin", "track", "topic", "poker"] satisfies ToolKey[])(
    "%s の stop は、そのルームの予約だけを止める",
    (tool) => {
      // Given: 2 つのルームに予約がある
      const { seed, arm, part } = SUBJECTS[tool]();
      seed(ROOM);
      seed(OTHER);
      arm!(ROOM);
      const first = [...pending];
      arm!(OTHER);
      const second = [...pending].filter((handle) => !first.includes(handle));
      expect(first).toHaveLength(1);
      expect(second).toHaveLength(1);

      // When
      part.destroy.stop(ROOM);

      // Then
      expect([...pending]).toEqual(second);
    },
  );

  it("予約を持つ道具の表は、上の 5 つで全部である", () => {
    const armed = TOOL_KEYS.filter((tool) => SUBJECTS[tool]().arm !== null);
    expect(armed.sort()).toEqual(["agenda", "checkin", "poker", "topic", "track"]);
  });

  it("お題の stop は、そのルームの進行中の生成を中断する（#91・E6）", () => {
    // Given: 2 つのルームで生成が走っている
    const { part, seed, arm, signals } = topicSubject();
    seed(ROOM);
    seed(OTHER);
    arm!(ROOM);
    arm!(OTHER);

    // When
    part.destroy.stop(ROOM);

    // Then
    expect(signals.map((signal) => signal.aborted)).toEqual([true, false]);
  });
});

describe("メモの編集中の印の後始末（#956）", () => {
  it("Given 直している人のいるルーム / When 捨てる / Then 印も残らない", async () => {
    const ws = late<WsAdapter>("wsAdapter");
    const base = { ...makeBase(), ws };
    const sent: { connId: string; msg: { type: string; editors?: unknown } }[] = [];
    const memo = {
      send: (connId: string, msg: { type: string }) => sent.push({ connId, msg }),
      broadcast: () => {},
    };
    ws.set({
      to: Object.fromEntries(RAW_TOOL_IDS.map((id) => [id, id === "memo" ? memo : { send: () => {}, broadcast: () => {} }])),
    } as unknown as WsAdapter);
    base.store.put({ code: ROOM, createdAt: 0, participants: [] });
    const part = assembleMemo(base, { rateLimitGate: createRateLimitGate(createTokenBucketLimiter({ capacity: 10, refillPerSec: 1 })) } as TimerSide, createTopicResources(base, createAiBudget(base)));
    const handle = (connId: string, msg: unknown) => part.layer.handleMessage(connId, JSON.stringify(msg));
    await handle("c1", { command: "room.join", code: ROOM, displayName: "あや" });
    await handle("c1", { command: "memo.add", seq: 1, keyword: "a", body: "" });
    await handle("c1", { command: "memo.editing", id: "m-1" });

    part.destroy.remove(ROOM);
    await handle("c2", { command: "room.join", code: ROOM, displayName: "けん" });

    expect(sent.filter((s) => s.connId === "c2" && s.msg.type === "memo.editing").at(-1)?.msg.editors).toEqual([]);
  });
});
