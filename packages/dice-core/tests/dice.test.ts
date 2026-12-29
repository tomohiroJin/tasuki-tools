import { describe, expect, it } from "vitest";
import {
  clear,
  INITIAL_DICE_STATE,
  LOG_LIMIT,
  LOG_VIEW_LIMIT,
  physicalCountOf,
  reveal,
  roll,
  rollDurationMs,
  type DiceState,
  type RollSpec,
} from "../src/index.js";

const alice = { id: "p-alice", name: "アリス" };
const bob = { id: "p-bob", name: "ボブ" };

const d6x2: RollSpec = { terms: [{ count: 2, sides: 6, color: "ruby" }], modifier: 3 };
const d20: RollSpec = { terms: [{ count: 1, sides: 20, color: "clear" }], modifier: 0 };
const mixed: RollSpec = {
  terms: [
    { count: 2, sides: 6, color: "ruby" },
    { count: 1, sides: 100, color: "amber" },
  ],
  modifier: -2,
};

/** 決まった列を順に返す乱数源。引いた n を記録する。 */
const seq = (values: number[]) => {
  const asked: number[] = [];
  let i = 0;
  return {
    asked,
    randomInt: (n: number): number => {
      asked.push(n);
      return values[i++ % values.length]!;
    },
  };
};

const mustRoll = (
  s: DiceState,
  input: { by?: typeof alice; spec?: RollSpec; secret?: boolean; now?: number; values?: number[] } = {},
): DiceState =>
  roll(s, {
    by: input.by ?? alice,
    spec: input.spec ?? d20,
    secret: input.secret ?? false,
    now: input.now ?? 0,
    randomInt: seq(input.values ?? [0]).randomInt,
  })._unsafeUnwrap();

describe("roll", () => {
  it("項の順・個数の順に randomInt(sides) を引き、+1 して出目にする", () => {
    const r = seq([0, 5, 99]);
    const s = roll(INITIAL_DICE_STATE, { by: alice, spec: mixed, secret: false, now: 10, randomInt: r.randomInt })._unsafeUnwrap();
    expect(r.asked).toEqual([6, 6, 100]);
    const [first] = s.rolls;
    expect(first!.dice).toEqual([
      { sides: 6, color: "ruby", value: 1 },
      { sides: 6, color: "ruby", value: 6 },
      { sides: 100, color: "amber", value: 100 },
    ]);
    expect(first!.total).toBe(1 + 6 + 100 - 2);
    expect(first).toMatchObject({ id: "r1", by: alice, secret: false, revealed: false, startedAt: 10 });
    expect(s.nextSeq).toBe(2);
  });

  it("wire 由来の余計なキーは状態へ持ち込まない", () => {
    const dirty = {
      terms: [{ count: 1, sides: 6, color: "ruby", evil: 1 }],
      modifier: 0,
      extra: "x",
    } as unknown as RollSpec;
    const s = mustRoll(INITIAL_DICE_STATE, { spec: dirty });
    expect(s.rolls[0]!.spec).toEqual({ terms: [{ count: 1, sides: 6, color: "ruby" }], modifier: 0 });
    expect(Object.keys(s.rolls[0]!.spec.terms[0]!).sort()).toEqual(["color", "count", "sides"]);
  });

  it("おまかせの項は 1 個ずつ色が変わり、配られるダイスは具体的な色を持つ（式にはおまかせのまま残る）", () => {
    const auto: RollSpec = { terms: [{ count: 3, sides: 6, color: "auto" }], modifier: 0 };
    const s = mustRoll(INITIAL_DICE_STATE, { spec: auto, values: [0, 1, 2] });
    expect(s.rolls[0]!.dice.map((d) => d.color)).toEqual(["ruby", "sapphire", "emerald"]);
    expect(s.rolls[0]!.spec.terms[0]!.color).toBe("auto");
  });

  it("色を選んだ項はその色のまま・おまかせの項は通し番号で色が決まる（選んだ項のダイスも数える）", () => {
    const spec: RollSpec = {
      terms: [
        { count: 2, sides: 6, color: "amber" },
        { count: 2, sides: 4, color: "auto" },
        { count: 1, sides: 100, color: "auto" },
      ],
      modifier: 0,
    };
    const s = mustRoll(INITIAL_DICE_STATE, { spec });
    expect(s.rolls[0]!.dice.map((d) => d.color)).toEqual(["amber", "amber", "emerald", "amethyst", "amber"]);
  });

  it("入力の状態は変えない", () => {
    const before = JSON.stringify(INITIAL_DICE_STATE);
    mustRoll(INITIAL_DICE_STATE);
    expect(JSON.stringify(INITIAL_DICE_STATE)).toBe(before);
  });

  it("検証に落ちた spec は ドメインのコードで拒む", () => {
    const r = roll(INITIAL_DICE_STATE, { by: alice, spec: { terms: [], modifier: 0 }, secret: false, now: 0, randomInt: () => 0 });
    expect(r._unsafeUnwrapErr()).toEqual({ code: "DICE_EMPTY" });
  });

  it.each([-1, 6, 1.5, Number.NaN, Number.POSITIVE_INFINITY])("範囲外・非整数の乱数 %s は DICE_INVALID_RANDOM", (bad) => {
    const spec: RollSpec = { terms: [{ count: 1, sides: 6, color: "ruby" }], modifier: 0 };
    const r = roll(INITIAL_DICE_STATE, { by: alice, spec, secret: false, now: 0, randomInt: () => bad });
    expect(r._unsafeUnwrapErr()).toEqual({ code: "DICE_INVALID_RANDOM" });
  });

  it("乱数が途中で壊れたら DICE_INVALID_RANDOM を返し、状態は進まない", () => {
    const base = mustRoll(INITIAL_DICE_STATE);
    const snapshot = JSON.stringify(base);
    const broken = seq([0, 9, 0]);
    const r = roll(base, { by: bob, spec: d6x2, secret: false, now: 0, randomInt: broken.randomInt });
    expect(r._unsafeUnwrapErr()).toEqual({ code: "DICE_INVALID_RANDOM" });
    // 2 個目（9 は 6 面の範囲外）まで引いたところで止まる
    expect(broken.asked).toEqual([6, 6]);
    expect(JSON.stringify(base)).toBe(snapshot);
    // 続けて正常に振ると、番号は進んでいない（r1 の次の r2）
    const next = mustRoll(base, { by: bob, spec: d6x2, values: [0, 0] });
    expect(next.rolls.map((x) => x.id)).toEqual(["r1", "r2"]);
    expect(next.nextSeq).toBe(3);
  });

  it("最初の振りが壊れた乱数で失敗しても、次の振りは r1 になる", () => {
    const failed = roll(INITIAL_DICE_STATE, { by: alice, spec: d20, secret: false, now: 0, randomInt: () => 99 });
    expect(failed.isErr()).toBe(true);
    expect(mustRoll(INITIAL_DICE_STATE).rolls[0]!.id).toBe("r1");
  });

  it("名前を変えて振り直しても、前の振りの by.name は振った時点のまま", () => {
    const renamed = { id: alice.id, name: "アリス改" };
    let s = mustRoll(INITIAL_DICE_STATE, { by: alice, now: 0 });
    s = mustRoll(s, { by: renamed, now: 100_000 });
    expect(s.rolls.map((r) => r.by.name)).toEqual(["アリス", "アリス改"]);
  });

  it("2 人が続けて振ると、by.id は届いた順に並ぶ", () => {
    let s = mustRoll(INITIAL_DICE_STATE, { by: bob, now: 0 });
    s = mustRoll(s, { by: alice, now: 1 });
    s = mustRoll(s, { by: bob, now: 100_000 });
    expect(s.rolls.map((r) => r.by.id)).toEqual([bob.id, alice.id, bob.id]);
  });

  it("残す件数は、画面が見せる 200 件に、同時に転がりうる分の余白 20 件を足した数", () => {
    expect(LOG_VIEW_LIMIT).toBe(200);
    expect(LOG_LIMIT).toBe(220);
  });

  it("LOG_LIMIT を超えたら古いものから落とし、id は再利用しない", () => {
    let s = INITIAL_DICE_STATE;
    for (let i = 0; i < LOG_LIMIT + 5; i++) {
      s = mustRoll(s, { by: { id: `p${i}`, name: "x" } });
    }
    expect(s.rolls).toHaveLength(LOG_LIMIT);
    expect(s.rolls[0]!.id).toBe("r6");
    expect(s.rolls.at(-1)!.id).toBe(`r${LOG_LIMIT + 5}`);
    expect(s.nextSeq).toBe(LOG_LIMIT + 6);
    expect(new Set(s.rolls.map((r) => r.id)).size).toBe(LOG_LIMIT);
  });
});

describe("DICE_STILL_ROLLING", () => {
  const dur = rollDurationMs(physicalCountOf(d6x2));

  it("同じ人は演出が終わるまで振れない（境界は dur の ms 手前で拒み、ちょうどで通す）", () => {
    const s = mustRoll(INITIAL_DICE_STATE, { spec: d6x2, now: 1000 });
    const again = (now: number) => roll(s, { by: alice, spec: d20, secret: false, now, randomInt: () => 0 });
    expect(again(1000 + dur - 1)._unsafeUnwrapErr()).toEqual({ code: "DICE_STILL_ROLLING" });
    expect(again(1000 + dur).isOk()).toBe(true);
  });

  it("別の人は振れる", () => {
    const s = mustRoll(INITIAL_DICE_STATE, { spec: d6x2, now: 1000 });
    expect(roll(s, { by: bob, spec: d20, secret: false, now: 1001, randomInt: () => 0 }).isOk()).toBe(true);
  });

  it("その人のログに残る最新の振りの長さで判定する", () => {
    // 長い振り（D100 を含む）の後に短い振り。最新（短い方）の長さで見る
    let s = mustRoll(INITIAL_DICE_STATE, { spec: mixed, now: 0 });
    const longDur = rollDurationMs(physicalCountOf(mixed));
    s = mustRoll(s, { spec: d20, now: longDur });
    const shortDur = rollDurationMs(1);
    const r = roll(s, { by: alice, spec: d20, secret: false, now: longDur + shortDur - 1, randomInt: () => 0 });
    expect(r._unsafeUnwrapErr()).toEqual({ code: "DICE_STILL_ROLLING" });
    expect(roll(s, { by: alice, spec: d20, secret: false, now: longDur + shortDur, randomInt: () => 0 }).isOk()).toBe(true);
  });

  it("D100 は 2 個と数えた長さで判定する", () => {
    const spec: RollSpec = { terms: [{ count: 1, sides: 100, color: "clear" }], modifier: 0 };
    const s = mustRoll(INITIAL_DICE_STATE, { spec, now: 0 });
    const d = rollDurationMs(2);
    expect(roll(s, { by: alice, spec, secret: false, now: d - 1, randomInt: () => 0 }).isErr()).toBe(true);
    expect(roll(s, { by: alice, spec, secret: false, now: d, randomInt: () => 0 }).isOk()).toBe(true);
  });
});

describe("reveal", () => {
  const dur = rollDurationMs(physicalCountOf(d20));
  const secretState = (): DiceState => mustRoll(INITIAL_DICE_STATE, { secret: true, now: 0 });

  it("無い振りは ROLL_NOT_FOUND", () => {
    expect(reveal(INITIAL_DICE_STATE, { rollId: "r9", by: alice.id, now: 0 })._unsafeUnwrapErr()).toEqual({ code: "ROLL_NOT_FOUND" });
  });

  it("振った人以外は ROLL_NOT_YOURS", () => {
    expect(reveal(secretState(), { rollId: "r1", by: bob.id, now: dur })._unsafeUnwrapErr()).toEqual({ code: "ROLL_NOT_YOURS" });
  });

  it("転がっている間は DICE_STILL_ROLLING・止まったら公開できる", () => {
    const s = secretState();
    expect(reveal(s, { rollId: "r1", by: alice.id, now: dur - 1 })._unsafeUnwrapErr()).toEqual({ code: "DICE_STILL_ROLLING" });
    const next = reveal(s, { rollId: "r1", by: alice.id, now: dur })._unsafeUnwrap();
    expect(next.rolls[0]).toMatchObject({ revealed: true, secret: true, startedAt: 0 });
    expect(next.rolls).toHaveLength(1);
    expect(next.nextSeq).toBe(s.nextSeq);
    expect(s.rolls[0]!.revealed).toBe(false);
  });

  it("ログに一度も出ない部外者も公開できず、状態は変わらない", () => {
    const s = secretState();
    const r = reveal(s, { rollId: "r1", by: "p-outsider", now: dur });
    expect(r._unsafeUnwrapErr()).toEqual({ code: "ROLL_NOT_YOURS" });
    expect(s.rolls[0]!.revealed).toBe(false);
  });

  it("公開済み・伏せていない振りは同じ参照を返す", () => {
    const open = mustRoll(INITIAL_DICE_STATE, { secret: false });
    expect(reveal(open, { rollId: "r1", by: alice.id, now: 0 })._unsafeUnwrap()).toBe(open);
    const revealed = reveal(secretState(), { rollId: "r1", by: alice.id, now: dur })._unsafeUnwrap();
    expect(reveal(revealed, { rollId: "r1", by: alice.id, now: dur })._unsafeUnwrap()).toBe(revealed);
  });

  it("公開してもほかの振りは変わらない", () => {
    let s = secretState();
    s = mustRoll(s, { by: bob, now: 5 });
    const next = reveal(s, { rollId: "r1", by: alice.id, now: dur })._unsafeUnwrap();
    expect(next.rolls[1]).toBe(s.rolls[1]);
  });
});

/** 止まっている振り（now=0 に振り、D20 の演出が終わった後） */
const D1_MS = rollDurationMs(1);

/**
 * @requirements #909 ログのリセット（止まった振りだけを消す）
 */
describe("clear", () => {
  it("止まった振りだけを消し、転がっている振りは残す。連番は巻き戻さない", () => {
    // Given
    const settled = mustRoll(INITIAL_DICE_STATE, { by: alice, now: 0 });
    const s = mustRoll(settled, { by: bob, now: D1_MS });

    // When
    const cleared = clear(s, D1_MS);

    // Then
    expect(cleared.rolls.map((r) => r.id)).toEqual(["r2"]);
    expect(cleared.nextSeq).toBe(3);
  });

  it("ちょうど演出の長さが経った振りは消し、1ms 手前の振りは残す", () => {
    // Given
    const s = mustRoll(INITIAL_DICE_STATE, { now: 0 });

    // When
    const before = clear(s, D1_MS - 1);
    const at = clear(s, D1_MS);

    // Then
    expect(before.rolls).toHaveLength(1);
    expect(at.rolls).toEqual([]);
  });

  it("伏せたままの振りも、止まっていれば消える", () => {
    // Given
    const s = mustRoll(INITIAL_DICE_STATE, { secret: true });

    // When
    const cleared = clear(s, D1_MS);

    // Then
    expect(cleared.rolls).toEqual([]);
  });

  it("消すものが無ければ（空・転がっている分だけ）同じ参照を返す", () => {
    // Given
    const rolling = mustRoll(INITIAL_DICE_STATE, { now: 0 });

    // When
    const results = [clear(INITIAL_DICE_STATE, 0), clear(rolling, 1)];

    // Then
    expect(results[0]).toBe(INITIAL_DICE_STATE);
    expect(results[1]).toBe(rolling);
  });

  it("消した後に振った振りは、消した振りと違う id になる", () => {
    // Given
    const s = clear(mustRoll(INITIAL_DICE_STATE), D1_MS);

    // When
    const next = mustRoll(s, { now: D1_MS });

    // Then
    expect(next.rolls.map((r) => r.id)).toEqual(["r2"]);
  });
});
