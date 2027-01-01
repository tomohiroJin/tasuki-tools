/**
 * 持ち帰り箱の入れる受け口（`claim`・#741）の振る舞い。
 *
 * 道具の接続（timer・poker・topic ほか）から届く `takeaway.put` を、**その道具として在席しているルーム**の箱へ入れる。
 * 返事は送った接続にだけ、箱の中身はハブの接続すべてへ。入れた人は箱にもフレームにも載せない。
 * 配る口・保管・歯止めは偽物を差し、**何がどこへ送られたか**を見る。
 */
import { describe, expect, it } from "bun:test";
import { createTokenBucketLimiter } from "@tasuki/rate-limit";
import { MAX_TAKEAWAY_SECTIONS, MAX_TAKEAWAY_TOTAL_LENGTH, takeawayPutCommand } from "@tasuki/room-core";
import type { Participant, TakeawayFrame, TakeawayReceiptFrame } from "@tasuki/room-core";
import { InMemoryRoomStore } from "../src/adapters/in-memory-room-store.js";
import { InMemoryTakeawayStore } from "../src/adapters/in-memory-takeaway-store.js";
import {
  TAKEAWAY_PUT_CAPACITY,
  TAKEAWAY_PUT_REFILL_INTERVAL_MS,
  makeTakeawayHandlers,
} from "../src/application/takeaway-handlers.js";

const ROOM = "ROOM-A";
const OTHER_ROOM = "ROOM-B";

function person(id: string, displayName: string, conns: Record<string, string | null>): Participant {
  return { id, displayName, connections: new Map(Object.entries(conns)), joinedAt: 0 };
}

interface Sent {
  connIds: string[];
  frame: unknown;
}

const put = (slot: string, markdown: string, extra: Record<string, unknown> = {}): string =>
  JSON.stringify({ command: "takeaway.put", slot, markdown, ...extra });

/**
 * アリス（ハブ a-hub・timer a-timer・poker a-poker）・ボブ（ハブ b-hub・topic b-topic）・キャロル（切断中）の部屋と、
 * 別の部屋（ハブ x-hub・poker x-poker）。
 */
function setup(options: { parseJson?: (text: string) => unknown } = {}) {
  const store = new InMemoryRoomStore();
  store.put({
    code: ROOM,
    createdAt: 0,
    participants: [
      person("alice", "アリス", { "a-hub": null, "a-timer": "timer", "a-poker": "poker" }),
      person("bob", "ボブ", { "b-hub": null, "b-topic": "topic" }),
      person("carol", "キャロル", {}),
    ],
  });
  store.put({
    code: OTHER_ROOM,
    createdAt: 0,
    participants: [person("alice", "アリス", { "x-hub": null, "x-poker": "poker" })],
  });
  const takeaways = new InMemoryTakeawayStore();
  const sent: Sent[] = [];
  let wall = 1_700_000_000_000;
  let mono = 5_000;
  const limiter = createTokenBucketLimiter({
    capacity: TAKEAWAY_PUT_CAPACITY,
    refillPerSec: 1000 / TAKEAWAY_PUT_REFILL_INTERVAL_MS,
  });
  const handlers = makeTakeawayHandlers({
    store,
    takeaways,
    clock: { now: () => wall },
    monotonicClock: { now: () => mono },
    limiter,
    send: (connIds, frame) => sent.push({ connIds, frame }),
    ...(options.parseJson === undefined ? {} : { parseJson: options.parseJson }),
  });
  return {
    handlers,
    store,
    takeaways,
    sent,
    setWall: (ms: number) => (wall = ms),
    advance: (ms: number) => (mono += ms),
    receiptsTo: (connId: string): TakeawayReceiptFrame[] =>
      sent
        .filter((s) => s.connIds.length === 1 && s.connIds[0] === connId && (s.frame as { type: string }).type === "takeaway.receipt")
        .map((s) => s.frame as TakeawayReceiptFrame),
    boxFrames: (): { connIds: string[]; frame: TakeawayFrame }[] =>
      sent.filter((s) => (s.frame as { type: string }).type === "takeaway") as { connIds: string[]; frame: TakeawayFrame }[],
  };
}

describe("takeaway.put を受け付ける", () => {
  it("Given poker として在席する接続 / When claim に渡す / Then 真を返し poker の節を入れ 本人にだけ stored を返し ハブの接続すべてへ箱を配る", () => {
    const h = setup();

    const claimed = h.handlers.claim("a-poker", "poker", put("estimates", "## 見積もり"));

    expect(claimed).toBe(true);
    expect(h.takeaways.get(ROOM)).toEqual([
      { tool: "poker", slot: "estimates", markdown: "## 見積もり", putAt: 1_700_000_000_000 },
    ]);
    expect(h.sent).toEqual([
      { connIds: ["a-poker"], frame: { type: "takeaway.receipt", slot: "estimates", result: "stored" } },
      {
        connIds: ["a-hub", "b-hub"],
        frame: {
          type: "takeaway",
          sections: [{ tool: "poker", slot: "estimates", markdown: "## 見積もり", putAt: 1_700_000_000_000 }],
        },
      },
    ]);
  });

  it("Given 2 つの道具から入れた / When 箱を見る / Then 入れた順に並び 別のルームの箱は変わらない", () => {
    const h = setup();
    h.handlers.claim("a-timer", "timer", put("session", "T"));
    h.handlers.claim("b-topic", "topic", put("topic", "O"));

    expect(h.takeaways.get(ROOM).map((s) => `${s.tool}/${s.slot}`)).toEqual(["timer/session", "topic/topic"]);
    expect(h.takeaways.get(OTHER_ROOM)).toEqual([]);
  });

  it("Given 入れ直した / When 箱を見る / Then 位置を保ち 時刻は入れ直した時刻（サーバーの壁時計）", () => {
    const h = setup();
    h.handlers.claim("a-timer", "timer", put("session", "T"));
    h.handlers.claim("b-topic", "topic", put("topic", "O"));
    h.setWall(1_700_000_099_000);
    h.handlers.claim("a-timer", "timer", put("session", "T2"));

    expect(h.takeaways.get(ROOM).map((s) => [s.tool, s.markdown, s.putAt])).toEqual([
      ["timer", "T2", 1_700_000_099_000],
      ["topic", "O", 1_700_000_000_000],
    ]);
  });

  it("Given 入れた / When フレームを全部見る / Then 入れた人の名前も接続 ID も載らない（誰が入れたかを持たない）", () => {
    const h = setup();
    h.handlers.claim("a-poker", "poker", put("estimates", "x"));

    const text = JSON.stringify(h.sent.map((s) => s.frame));
    expect(text).not.toContain("alice");
    expect(text).not.toContain("アリス");
    expect(text).not.toContain("a-poker");
  });

  it("Given 道具の綴りをコマンドに書いた / When claim する / Then 余剰として invalid（綴りは接続が決める）", () => {
    const h = setup();

    h.handlers.claim("a-poker", "poker", put("estimates", "x", { tool: "timer" }));

    expect(h.receiptsTo("a-poker")).toEqual([{ type: "takeaway.receipt", slot: "estimates", result: "invalid" }]);
    expect(h.takeaways.get(ROOM)).toEqual([]);
  });
});

describe("箱のフレームの最大の大きさ（#741 のレビュー）", () => {
  it("Given 上限の定数（節 13・枠の綴り 24 字・全体 64,000 字）から組んだ最悪の箱 / When 配る / Then JSON のフレームは 385KB 台で、書いた最悪の値（約 390KB 以下）を越えない（#741 の 4 回目・V6）", () => {
    const h = setup();
    const worstTool = "roulette"; // 一覧（tool-id.ts の TOOL_IDS）でいちばん長い綴り（8 字）
    h.store.put({
      code: "ROOM-W",
      createdAt: 0,
      participants: [person("w", "ウ", { "w-hub": null, "w-tool": worstTool })],
    });
    // 全体の上限 64,000 字を節 13 に割る（制御文字は JSON で 1 字 6 バイトに逃がされる最悪）
    const each = Math.floor(MAX_TAKEAWAY_TOTAL_LENGTH / MAX_TAKEAWAY_SECTIONS);
    const lengths = Array.from({ length: MAX_TAKEAWAY_SECTIONS }, (_, i) => (i === 0 ? MAX_TAKEAWAY_TOTAL_LENGTH - each * (MAX_TAKEAWAY_SECTIONS - 1) : each));
    expect(lengths.reduce((a, b) => a + b, 0)).toBe(MAX_TAKEAWAY_TOTAL_LENGTH);
    // 枠の綴りの最大の長さを、契約（コマンドを作る関数）に通る最長として測る。24 字でなくなったら、文書の数字（約 390KB 以下）を見直す
    let maxSlotLength = 0;
    for (let n = 1; n <= 100; n += 1) if (takeawayPutCommand("a".repeat(n), "x") !== null) maxSlotLength = n;
    expect(maxSlotLength).toBe(24);
    // 最大の長さで、13 枠が互いに違う
    const slots = Array.from({ length: MAX_TAKEAWAY_SECTIONS }, (_, i) => `s${String(i).padStart(2, "0")}${"a".repeat(maxSlotLength - 3)}`);
    expect(new Set(slots).size).toBe(MAX_TAKEAWAY_SECTIONS);
    expect(slots.every((s) => s.length === maxSlotLength)).toBe(true);
    slots.forEach((slot, i) => {
      h.advance(10_000);
      expect(h.handlers.claim("w-tool", worstTool, put(slot, "\u0001".repeat(lengths[i]!)))).toBe(true);
      expect(h.receiptsTo("w-tool").at(-1)).toMatchObject({ result: "stored" });
    });

    const last = h.boxFrames().at(-1);
    expect(last?.frame.sections).toHaveLength(MAX_TAKEAWAY_SECTIONS);
    const bytes = Buffer.byteLength(JSON.stringify(last?.frame));
    // 下限は、この形が本当に最悪（本文 384,000 ＋ 13 節の枠組み）まで届いていることの確かめ。上限は、文書に書いた「約 390KB 以下」
    expect(bytes).toBeGreaterThan(385_000);
    expect(bytes).toBeLessThanOrEqual(390_000);
  });

  it("Given 制御文字だけの節 6 つで ルーム全体の上限（64,000 字）いっぱい / When 配る / Then JSON のフレームは 384KB 台（節が少ない形。最悪は上の節 13 の形）", () => {
    const h = setup();
    // 制御文字は JSON で `\u0001` の 6 バイトに逃がされる。字数が同じでも、日本語（3 バイト）より大きくなる最悪の形。
    const lengths = [10_666, 10_666, 10_666, 10_666, 10_668, 10_668];
    expect(lengths.reduce((a, b) => a + b, 0)).toBe(64_000);
    lengths.forEach((n, i) => {
      expect(h.handlers.claim("a-poker", "poker", put(`s${i}`, "\u0001".repeat(n)))).toBe(true);
      expect(h.receiptsTo("a-poker").at(-1)).toMatchObject({ result: "stored" });
    });

    // 上限いっぱいなので、もう 1 字足す節は入らない（最悪の値は、この上限があって初めて言える）
    h.advance(10_000);
    h.handlers.claim("a-poker", "poker", put("s6", "\u0001"));
    expect(h.receiptsTo("a-poker").at(-1)).toMatchObject({ slot: "s6", result: "full" });

    const last = h.boxFrames().at(-1);
    expect(last?.frame.sections).toHaveLength(6);
    const bytes = Buffer.byteLength(JSON.stringify(last?.frame));
    // 6 節の形の実測は 384,422（本文 384,000 ＋ 節の枠組み）。節が増えると枠組みが増えるので、最悪は上の節 13 の形（385,202）。
    // 下限は、この形が本当に 1 字 6 バイトまで届いていることの確かめ。
    expect(bytes).toBeGreaterThan(384_000);
    expect(bytes).toBeLessThanOrEqual(385_000);
  });
});

describe("claim の見分け", () => {
  it("Given 本文に takeaway.put の字が無い / When claim する / Then 偽を返し 解析しない", () => {
    let parsed = 0;
    const h = setup({
      parseJson: (t) => {
        parsed += 1;
        return JSON.parse(t);
      },
    });

    expect(h.handlers.claim("a-poker", "poker", JSON.stringify({ command: "poker.vote", value: 3 }))).toBe(false);
    expect(parsed).toBe(0);
    expect(h.sent).toEqual([]);
  });

  it("Given 読めない JSON（字は含む） / When claim する / Then 偽を返す（既存の受け口が INVALID_JSON を返す）", () => {
    const h = setup();

    expect(h.handlers.claim("a-poker", "poker", '{"command":"takeaway.put", ')).toBe(false);
    expect(h.sent).toEqual([]);
  });

  it("Given 別のコマンドの本文に takeaway.put の字がある / When claim する / Then 偽を返す", () => {
    const h = setup();

    expect(h.handlers.claim("a-topic", "topic", JSON.stringify({ command: "topic.set", title: "takeaway.put" }))).toBe(false);
    expect(h.sent).toEqual([]);
  });

  it("Given 配列や null の JSON / When claim する / Then 偽を返す", () => {
    const h = setup();

    expect(h.handlers.claim("a-poker", "poker", '["takeaway.put"]')).toBe(false);
    expect(h.handlers.claim("a-poker", "poker", "null")).toBe(false);
  });
});

describe("takeaway.put を拒む", () => {
  it("Given 余剰の項目つき / When claim する / Then 真を返し invalid を本人にだけ返し 箱を変えない", () => {
    const h = setup();

    expect(h.handlers.claim("a-poker", "poker", put("estimates", "x", { extra: 1 }))).toBe(true);

    expect(h.sent).toEqual([{ connIds: ["a-poker"], frame: { type: "takeaway.receipt", slot: "estimates", result: "invalid" } }]);
    expect(h.takeaways.get(ROOM)).toEqual([]);
  });

  it("Given 枠の綴りが壊れている / When claim する / Then invalid で 壊れた綴りを返さない", () => {
    const h = setup();

    h.handlers.claim("a-poker", "poker", put("Bad Slot", "x"));

    expect(h.sent).toEqual([{ connIds: ["a-poker"], frame: { type: "takeaway.receipt", result: "invalid" } }]);
  });

  it("Given 空の中身 / When claim する / Then invalid", () => {
    const h = setup();

    h.handlers.claim("a-poker", "poker", put("estimates", ""));

    expect(h.receiptsTo("a-poker")).toEqual([{ type: "takeaway.receipt", slot: "estimates", result: "invalid" }]);
  });

  it("Given 上限を超える中身 / When claim する / Then too-large を返し 箱を変えない", () => {
    const h = setup();

    h.handlers.claim("a-poker", "poker", put("estimates", "a".repeat(16_001)));

    expect(h.receiptsTo("a-poker")).toEqual([{ type: "takeaway.receipt", slot: "estimates", result: "too-large" }]);
    expect(h.takeaways.get(ROOM)).toEqual([]);
  });

  it("Given ルームに居ない接続 / When claim する / Then not-in-room", () => {
    const h = setup();

    expect(h.handlers.claim("ghost", "poker", put("estimates", "x"))).toBe(true);

    expect(h.sent).toEqual([{ connIds: ["ghost"], frame: { type: "takeaway.receipt", slot: "estimates", result: "not-in-room" } }]);
  });

  it("Given timer として在席する接続 / When topic の受け口から送る / Then not-in-room（道具として在席するルームで引く）", () => {
    const h = setup();

    h.handlers.claim("a-timer", "topic", put("topic", "x"));

    expect(h.receiptsTo("a-timer")).toEqual([{ type: "takeaway.receipt", slot: "topic", result: "not-in-room" }]);
    expect(h.takeaways.get(ROOM)).toEqual([]);
  });

  it("Given 箱がいっぱい / When 新しい枠を入れる / Then full を返し 保管しない", () => {
    const h = setup();
    for (let i = 0; i < MAX_TAKEAWAY_SECTIONS; i += 1) {
      h.advance(10_000);
      h.handlers.claim("a-poker", "poker", put(`s${i}`, "x"));
    }
    h.advance(10_000);

    h.handlers.claim("a-poker", "poker", put("extra", "x"));

    expect(h.receiptsTo("a-poker").at(-1)).toEqual({ type: "takeaway.receipt", slot: "extra", result: "full" });
    expect(h.takeaways.get(ROOM)).toHaveLength(MAX_TAKEAWAY_SECTIONS);
  });
});

describe("takeaway.put のレート制限", () => {
  it("Given 容量を使い切った参加者 / When もう一度入れる / Then too-soon を返し 箱を変えない", () => {
    const h = setup();
    for (let i = 0; i < TAKEAWAY_PUT_CAPACITY; i += 1) h.handlers.claim("a-poker", "poker", put("estimates", `v${i}`));
    const before = h.takeaways.get(ROOM);

    h.handlers.claim("a-poker", "poker", put("estimates", "over"));

    expect(h.receiptsTo("a-poker").at(-1)).toEqual({ type: "takeaway.receipt", slot: "estimates", result: "too-soon" });
    expect(h.takeaways.get(ROOM)).toEqual(before);
    expect(h.boxFrames()).toHaveLength(TAKEAWAY_PUT_CAPACITY);
  });

  it("Given 容量を使い切った参加者 / When 別の参加者が入れる / Then 受け付ける", () => {
    const h = setup();
    for (let i = 0; i < TAKEAWAY_PUT_CAPACITY; i += 1) h.handlers.claim("a-poker", "poker", put("estimates", `v${i}`));

    h.handlers.claim("b-topic", "topic", put("topic", "お題"));

    expect(h.receiptsTo("b-topic")).toEqual([{ type: "takeaway.receipt", slot: "topic", result: "stored" }]);
  });

  it("Given 同じ参加者 id の別のルームの接続 / When 片方の容量を使い切る / Then もう片方は受け付ける（鍵にルームを含む）", () => {
    const h = setup();
    for (let i = 0; i < TAKEAWAY_PUT_CAPACITY; i += 1) h.handlers.claim("a-poker", "poker", put("estimates", `v${i}`));

    h.handlers.claim("x-poker", "poker", put("estimates", "別の部屋"));

    expect(h.receiptsTo("x-poker")).toEqual([{ type: "takeaway.receipt", slot: "estimates", result: "stored" }]);
  });

  it("Given 補充の間隔が過ぎた / When もう一度入れる / Then 受け付ける", () => {
    const h = setup();
    for (let i = 0; i < TAKEAWAY_PUT_CAPACITY; i += 1) h.handlers.claim("a-poker", "poker", put("estimates", `v${i}`));
    h.advance(TAKEAWAY_PUT_REFILL_INTERVAL_MS);

    h.handlers.claim("a-poker", "poker", put("estimates", "again"));

    expect(h.receiptsTo("a-poker").at(-1)).toEqual({ type: "takeaway.receipt", slot: "estimates", result: "stored" });
  });

  it("Given 入れられなかった（full・invalid） / When 続けて入れる / Then 枠を減らさない（増幅しない拒みは数えない）", () => {
    const h = setup();
    for (let i = 0; i < TAKEAWAY_PUT_CAPACITY + 5; i += 1) h.handlers.claim("a-poker", "poker", put("Bad Slot", "x"));

    h.handlers.claim("a-poker", "poker", put("estimates", "ok"));

    expect(h.receiptsTo("a-poker").at(-1)).toEqual({ type: "takeaway.receipt", slot: "estimates", result: "stored" });
  });
});

describe("ログ", () => {
  it("Given 入れる・拒む / When 処理する / Then ロガーへ書かない（依存にロガーを持たない）", () => {
    // 持ち帰りの処理は `Logger` を受け取らない。箱の中身・枠・入れた人をログへ書く経路が型の上で無い（TK-18）。
    const h = setup();
    h.handlers.claim("a-poker", "poker", put("estimates", "個人に紐づく値"));
    h.handlers.claim("ghost", "poker", put("estimates", "x"));
    expect(Object.keys(h.handlers).sort()).toEqual(["claim", "clearRoom", "handleRemove", "sendCurrent"]);
  });
});
