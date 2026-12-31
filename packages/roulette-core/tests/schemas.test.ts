import * as v from "valibot";
import { describe, expect, it } from "vitest";
import {
  RouletteCommandSchema,
  RouletteErrorFrameSchema,
  RouletteFrameSchema,
  ROULETTE_ERROR_CODES,
} from "../src/index.js";

const LONG_65 = "あ".repeat(65);
const ok = (x: unknown): boolean => v.safeParse(RouletteCommandSchema, x).success;

/**
 * @requirements #94 E15（S3: 余剰フィールド・巨大入力を拒む・docs/adr/0011 決定 2）
 */
describe("ルーレットのコマンド（境界）", () => {
  it("5 つのコマンドが通る", () => {
    // Given
    // When
    expect(ok({ command: "roulette.spin" })).toBe(true);
    expect(ok({ command: "roulette.include", id: "p-a", included: false })).toBe(true);
    expect(ok({ command: "roulette.guest.add", name: "ゲスト" })).toBe(true);
    expect(ok({ command: "roulette.guest.remove", id: "g-1" })).toBe(true);
    expect(ok({ command: "roulette.cycle.reset" })).toBe(true);
  });

  it("余剰の項目は落ちる（strictObject）", () => {
    // Given
    // When
    expect(ok({ command: "roulette.spin", x: 1 })).toBe(false);
    expect(ok({ command: "roulette.cycle.reset", x: 1 })).toBe(false);
    expect(ok({ command: "roulette.include", id: "p-a", included: true, x: 1 })).toBe(false);
    expect(ok({ command: "roulette.guest.add", name: "a", x: 1 })).toBe(false);
    expect(ok({ command: "roulette.guest.remove", id: "g-1", x: 1 })).toBe(false);
  });

  it("id の空文字と 65 字が落ちる。64 字ちょうどは通る", () => {
    // Given
    // When
    expect(ok({ command: "roulette.include", id: "", included: true })).toBe(false);
    expect(ok({ command: "roulette.include", id: "x".repeat(65), included: true })).toBe(false);
    expect(ok({ command: "roulette.include", id: "x".repeat(64), included: true })).toBe(true);
    expect(ok({ command: "roulette.guest.remove", id: "" })).toBe(false);
    expect(ok({ command: "roulette.guest.remove", id: "x".repeat(65) })).toBe(false);
  });

  it("guest.add の name は room.join の表示名と同じく境界で長さを縛らない（上限は表示名の規約が正規化の前後で課す）", () => {
    // Given: 前後に空白を足した名前。正規化すれば 3 字になる（room.join なら通る）
    const padded = `${" ".repeat(40)}Bob${" ".repeat(40)}`;
    // When / Then: 境界に別の狭い上限があると、room.join では通る名前がここだけで INVALID_COMMAND になる
    expect(ok({ command: "roulette.guest.add", name: padded })).toBe(true);
    expect(ok({ command: "roulette.guest.add", name: LONG_65 })).toBe(true);
    expect(ok({ command: "roulette.guest.add", name: 1 })).toBe(false);
  });

  it("型の違う値・知らないコマンドは落ちる", () => {
    // Given
    // When
    expect(ok({ command: "roulette.include", id: "p-a", included: "yes" })).toBe(false);
    expect(ok({ command: "roulette.nope" })).toBe(false);
    expect(ok({ command: "topic.clear" })).toBe(false);
  });
});

describe("ルーレットのフレーム", () => {
  const view = {
    excluded: [],
    guests: [],
    drawn: [],
    spin: {
      seq: 1,
      wheel: [
        { id: "a", name: "A" },
        { id: "b", name: "B" },
      ],
      winnerIndex: 0,
      settle: 0.5,
      spunBy: "A",
      durationMs: 4000,
      elapsedMs: 0,
    },
  };

  it("通る。項目を足しても通る（非 strict）", () => {
    // Given
    // When
    expect(v.safeParse(RouletteFrameSchema, { type: "roulette", state: view }).success).toBe(true);
    expect(
      v.safeParse(RouletteFrameSchema, { type: "roulette", state: { ...view, future: 1 }, extra: true }).success,
    ).toBe(true);
    expect(v.safeParse(RouletteFrameSchema, { type: "roulette", state: { ...view, spin: null } }).success).toBe(true);
  });

  it("形が違えば落ちる", () => {
    expect(v.safeParse(RouletteFrameSchema, { type: "topic", state: view }).success).toBe(false);
    expect(v.safeParse(RouletteFrameSchema, { type: "roulette", state: { ...view, drawn: "x" } }).success).toBe(false);
  });

  it("エラーフレームはコードを列挙で受ける", () => {
    // Given
    // When
    expect(v.safeParse(RouletteErrorFrameSchema, { type: "error", code: "ROULETTE_TOO_FEW", message: "x" }).success).toBe(true);
    expect(v.safeParse(RouletteErrorFrameSchema, { type: "error", code: "NOPE", message: "x" }).success).toBe(false);
  });

  it("エラーコードの契約は、ルーレットの接続でこの層と接続層が返すものだけ（参加の失敗はハブの形・ハブのコードで届く）", () => {
    // Given: 契約に無いコードを足す・使わないコードを残すと、web の文言表と食い違う
    // When / Then
    expect([...ROULETTE_ERROR_CODES].sort()).toEqual(
      [
        "GUEST_NAME_TAKEN",
        "INTERNAL_ERROR",
        "INVALID_COMMAND",
        "INVALID_GROUPING",
        "INVALID_GUEST_NAME",
        "INVALID_JSON",
        "INVALID_PICK_COUNT",
        "MESSAGE_TOO_LARGE",
        "NOT_IN_ROOM",
        "ROULETTE_ROUND_IN_PROGRESS",
        "ROULETTE_SPINNING",
        "ROULETTE_STOP_INVALID",
        "ROULETTE_TOO_FEW",
        "ROULETTE_TOO_FEW_FOR_GROUPS",
        "ROULETTE_TOO_FEW_FOR_PICK",
        "ROULETTE_TOO_MANY",
        "TOO_MANY_GUESTS",
      ].sort(),
    );
  });
});

/**
 * @requirements #401 E2（選ぶ人数のコマンド）・spec §5.3（wire の互換）
 */
describe("選ぶ人数（wire）", () => {
  it("roulette.pick.set は数の count を受ける（範囲はドメインの setPickCount が見る）", () => {
    // Given / When / Then
    expect(ok({ command: "roulette.pick.set", count: 1 })).toBe(true);
    expect(ok({ command: "roulette.pick.set", count: 5 })).toBe(true);
    for (const count of ["2", null, true]) {
      expect(ok({ command: "roulette.pick.set", count })).toBe(false);
    }
    expect(ok({ command: "roulette.pick.set" })).toBe(false);
  });

  it("roulette.pick.set の余剰の項目は落ちる（strictObject）", () => {
    // Given / When / Then
    expect(ok({ command: "roulette.pick.set", count: 2, x: 1 })).toBe(false);
  });

  const spin = {
    seq: 1,
    wheel: [
      { id: "a", name: "A" },
      { id: "b", name: "B" },
      { id: "c", name: "C" },
    ],
    winnerIndex: 0,
    settle: 0.5,
    spunBy: "A",
    durationMs: 5600,
    elapsedMs: 0,
  };
  const parse = (state: object) => v.safeParse(RouletteFrameSchema, { type: "roulette", state });

  it("古いサーバーのフレーム（pickCount・picks が無い）も通る", () => {
    // Given / When
    const r = parse({ excluded: [], guests: [], drawn: [], spin });
    // Then
    expect(r.success).toBe(true);
  });

  it("新しいサーバーのフレーム（pickCount・picks がある）が通り、値をそのまま読む", () => {
    // Given
    const picks = [
      { index: 0, settle: 0.5 },
      { index: 2, settle: 0.3 },
    ];
    // When
    const r = parse({ pickCount: 2, excluded: [], guests: [], drawn: [], spin: { ...spin, picks } });
    // Then
    expect(r.success && r.output.state.pickCount).toBe(2);
    expect(r.success && r.output.state.spin?.picks).toEqual(picks);
  });

  it("picks の形が違えば落ちる", () => {
    // Given / When / Then
    expect(parse({ excluded: [], guests: [], drawn: [], spin: { ...spin, picks: [{ index: "0", settle: 0.5 }] } }).success).toBe(false);
    expect(parse({ pickCount: "2", excluded: [], guests: [], drawn: [], spin: null }).success).toBe(false);
  });
});

/**
 * @requirements #401 順番に回す T1・T8・T5（wire）
 */
describe("順番に回す（wire）", () => {
  it("roulette.mode.set は once と order だけを受け、余剰の項目は落ちる", () => {
    // Given / When / Then
    expect(ok({ command: "roulette.mode.set", mode: "once" })).toBe(true);
    expect(ok({ command: "roulette.mode.set", mode: "order" })).toBe(true);
    expect(ok({ command: "roulette.mode.set", mode: "knockout" })).toBe(false);
    expect(ok({ command: "roulette.mode.set" })).toBe(false);
    expect(ok({ command: "roulette.mode.set", mode: "order", x: 1 })).toBe(false);
  });

  it("roulette.order.reset は項目を持たない", () => {
    // Given / When / Then
    expect(ok({ command: "roulette.order.reset" })).toBe(true);
    expect(ok({ command: "roulette.order.reset", x: 1 })).toBe(false);
  });

  const parse = (state: object) => v.safeParse(RouletteFrameSchema, { type: "roulette", state });
  const base = { excluded: [], guests: [], drawn: [], spin: null };

  it("mode・order・turn のあるフレームが通り、値をそのまま読む", () => {
    // Given
    const order = { done: [{ id: "a", name: "A" }], finished: false };
    const spin = { seq: 1, wheel: [{ id: "a", name: "A" }, { id: "b", name: "B" }], winnerIndex: 0, settle: 0.5, turn: 1, spunBy: "A", durationMs: 4000, elapsedMs: 0 };
    // When
    const r = parse({ ...base, mode: "order", order, spin });
    // Then
    expect(r.success && r.output.state.mode).toBe("order");
    expect(r.success && r.output.state.order).toEqual(order);
    expect(r.success && r.output.state.spin?.turn).toBe(1);
  });

  it("order は null も通り、形が違えば落ちる", () => {
    // Given / When / Then
    expect(parse({ ...base, mode: "once", order: null }).success).toBe(true);
    expect(parse({ ...base, order: { done: ["a"], finished: false } }).success).toBe(false);
    expect(parse({ ...base, mode: "x" }).success).toBe(false);
  });
});

/**
 * @requirements #401 押して止める §5（wire）
 */
describe("押して止める（wire）", () => {
  it("roulette.stop は seq・index・settle の数を受け、余剰の項目は落ちる。決め方に press が増えた", () => {
    // Given / When / Then
    expect(ok({ command: "roulette.stop", seq: 1, index: 2, settle: 0.5 })).toBe(true);
    expect(ok({ command: "roulette.stop", seq: 1, index: "2", settle: 0.5 })).toBe(false);
    expect(ok({ command: "roulette.stop", seq: 1, index: 2 })).toBe(false);
    expect(ok({ command: "roulette.stop", seq: 1, index: 2, settle: 0.5, x: 1 })).toBe(false);
    expect(ok({ command: "roulette.mode.set", mode: "press" })).toBe(true);
  });

  it("press のある回転のフレームが通る（止まりは null も、押した人の無い自動の停止も）", () => {
    // Given
    const spin = { seq: 1, wheel: [{ id: "a", name: "A" }], winnerIndex: 0, settle: 0.2, picks: [], spunBy: "A", durationMs: 30000, elapsedMs: 0 };
    const parse = (press: object) => v.safeParse(RouletteFrameSchema, { type: "roulette", state: { mode: "press", excluded: [], guests: [], drawn: [], spin: { ...spin, press } } });
    // When / Then
    expect(parse({ p0: 0.5, rate: 20, stop: null }).success).toBe(true);
    expect(parse({ p0: 0.5, rate: 20, stop: { index: 0, settle: 0.1, by: null, atMs: 30000 } }).success).toBe(true);
    expect(parse({ p0: "0.5", rate: 20, stop: null }).success).toBe(false);
  });
});

/**
 * @requirements #420 spec S7（配る窓・wire）
 */
describe("変わった止まり方（wire）", () => {
  const spin = { seq: 1, wheel: [{ id: "a", name: "A" }], winnerIndex: 0, settle: 0.5, spunBy: "A", durationMs: 6500, elapsedMs: 0 };
  const parse = (extra: object) => v.safeParse(RouletteFrameSchema, { type: "roulette", state: { excluded: [], guests: [], drawn: [], spin: { ...spin, ...extra } } });

  it("止まり方の名前を読む。知らない名前でもフレームを捨てない（画面が普通に止まる）", () => {
    // Given / When
    const known = parse({ stopStyle: "double" });
    const unknown = parse({ stopStyle: "spiral" });
    // Then
    expect(known.success && known.output.state.spin?.stopStyle).toBe("double");
    expect(unknown.success).toBe(true);
  });

  it("名前が文字列でなければ落ちる", () => {
    // Given / When / Then
    expect(parse({ stopStyle: 3 }).success).toBe(false);
  });
});

/**
 * @requirements #640 決めること 5（新旧の wire の混在）
 */
describe("変わった動き（wire）", () => {
  const spin = { seq: 1, wheel: [{ id: "a", name: "A" }], winnerIndex: 0, settle: 0.5, spunBy: "A", durationMs: 4000, elapsedMs: 0 };
  const parse = (extra: object) => v.safeParse(RouletteFrameSchema, { type: "roulette", state: { excluded: [], guests: [], drawn: [], spin: { ...spin, ...extra } } });

  it("動きの項目が無い（古いサーバーの）フレームを受ける。出力にも項目は現れない", () => {
    // Given / When
    const old = parse({});
    // Then
    expect(old.success).toBe(true);
    expect(old.success && old.output.state.spin).not.toHaveProperty("launchMotion");
    expect(old.success && old.output.state.spin).not.toHaveProperty("spinMotion");
  });

  it("動きの名前を読む。知らない名前でもフレームを捨てない（画面がいつもの動きで描く）", () => {
    // Given / When
    const known = parse({ launchMotion: "windup", spinMotion: "fast" });
    const unknown = parse({ launchMotion: "spiral", spinMotion: "teleport" });
    // Then
    expect(known.success && known.output.state.spin?.launchMotion).toBe("windup");
    expect(known.success && known.output.state.spin?.spinMotion).toBe("fast");
    expect(unknown.success).toBe(true);
  });

  it("名前が文字列でなければ落ちる", () => {
    // Given / When / Then
    expect(parse({ launchMotion: 3 }).success).toBe(false);
    expect(parse({ spinMotion: null }).success).toBe(false);
  });
});

/**
 * @requirements #458（名前をまとめて足す。束の大きさは境界で縛る）
 */
describe("ルーレットのコマンド（guest.addMany の境界）", () => {
  const names = (n: number): string[] => Array.from({ length: n }, (_, i) => `客${i}`);

  it("1 件と 24 件は通る", () => {
    // Given
    // When
    expect(ok({ command: "roulette.guest.addMany", names: names(1) })).toBe(true);
    expect(ok({ command: "roulette.guest.addMany", names: names(24) })).toBe(true);
  });

  it("0 件と 25 件は落ちる", () => {
    // Given
    // When
    expect(ok({ command: "roulette.guest.addMany", names: [] })).toBe(false);
    expect(ok({ command: "roulette.guest.addMany", names: names(25) })).toBe(false);
  });

  it("余計な項目と、文字列でない names は落ちる", () => {
    // Given
    // When
    expect(ok({ command: "roulette.guest.addMany", names: ["a"], x: 1 })).toBe(false);
    expect(ok({ command: "roulette.guest.addMany", names: [1] })).toBe(false);
    expect(ok({ command: "roulette.guest.addMany", names: "a" })).toBe(false);
    expect(ok({ command: "roulette.guest.addMany" })).toBe(false);
  });
});
