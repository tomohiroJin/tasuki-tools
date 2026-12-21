import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  INITIAL_AMIDA_STATE,
  claim,
  fill,
  reset,
  setDraft,
  start,
  swap,
  toView,
  unclaim,
  type AmidaState,
} from "../src/index.js";
import { seeded } from "./support.js";

// 名前と ID は「宛先」を含まない形にする（行き先の名前の検査に混ざらないように）
const people = ["p-a", "p-b", "p-c", "p-d"].map((id) => ({ id, name: `name-${id}` }));
const viewers = [...people.map((p) => p.id), "p-outsider"];

/** 行き先の名前。どれも「宛先」で始め、互いに違う */
const destinationsArb = fc
  .uniqueArray(fc.string({ minLength: 0, maxLength: 6 }), { minLength: 1, maxLength: 6 })
  .map((xs) => xs.map((x, i) => `宛先${i}${x}`.trim()));

const opArb = fc.oneof(
  fc.record({ kind: fc.constant("claim" as const), line: fc.integer({ min: -1, max: 7 }), who: fc.integer({ min: 0, max: 4 }) }),
  fc.record({ kind: fc.constant("unclaim" as const), line: fc.integer({ min: 0, max: 7 }), who: fc.integer({ min: 0, max: 4 }) }),
  fc.record({ kind: fc.constant("fill" as const) }),
  fc.record({ kind: fc.constant("swap" as const), a: fc.integer({ min: 0, max: 7 }), b: fc.integer({ min: 0, max: 7 }) }),
  fc.record({ kind: fc.constant("reset" as const) }),
  fc.record({ kind: fc.constant("start" as const), hidden: fc.boolean() }),
  fc.record({ kind: fc.constant("wait" as const), ms: fc.integer({ min: 0, max: 10_000 }) }),
);

const reach = { hiddenPicking: 0, revealed: 0 };

describe("性質: 投影", () => {
  it("選ぶ段の投影は result・permutation を持たない。伏せる回は slots も持たない（名前の一覧はどちらでも載る）", () => {
    fc.assert(
      fc.property(
        destinationsArb,
        fc.subarray(people, { minLength: 1 }),
        fc.boolean(),
        fc.array(opArb, { maxLength: 30 }),
        fc.integer(),
        (destinations, members, hidden, ops, seed) => {
          const random = seeded(seed);
          let now = 0;
          const begin = (s: AmidaState, h: boolean): AmidaState => {
            const drafted = setDraft(
              s,
              {
                rows: destinations.map((name, i) => ({ id: `r${i}`, name, count: 1 })),
                excluded: people.map((p) => p.id).filter((id) => !members.some((m) => m.id === id)),
                hidden: h,
              },
              people[0]!,
              people.map((p) => p.id),
            );
            const base = drafted.isOk() ? drafted.value : s;
            const r = start(base, { rev: base.draft.rev }, { by: people[0]!, present: people, random, nowMs: 0 });
            return r.isOk() ? r.value : base;
          };
          let s = begin(INITIAL_AMIDA_STATE, hidden);
          const check = (): void => {
            const round = s.round;
            for (const viewer of viewers) {
              const v = toView(s, viewer, now);
              if (round === null) {
                expect(v).toBeNull();
                continue;
              }
              const text = JSON.stringify(v);
              if (round.phase === "picking") {
                expect("result" in v!).toBe(false);
                expect(text).toContain("\"ladder\"");
                expect(text).not.toContain("permutation");
                // 名前の一覧は、どちらの設定でも選ぶ段から載る（秘密でない）
                expect(v!.destinations).toEqual(round.destinations);
                if (round.hidden) {
                  reach.hiddenPicking++;
                  // 伏せる回は、縦線と行き先の対応（τ）がどのキーにも無く、状態にも作られていない
                  expect(text).not.toContain("slots");
                  expect("slots" in v!).toBe(false);
                  expect(round.slots).toBeNull();
                } else {
                  expect(v!.slots).toEqual(round.slots);
                  expect(round.slots).not.toBeNull();
                }
              } else {
                reach.revealed++;
                expect(v!.destinations).toEqual(round.destinations);
                expect(v!.result!.elapsedMs).toBeGreaterThanOrEqual(0);
                expect(v!.result!.elapsedMs).toBeLessThanOrEqual(v!.result!.durationMs);
                expect(Number.isInteger(v!.result!.elapsedMs)).toBe(true);
              }
            }
          };
          check();
          for (const op of ops) {
            const ctx = { random, nowMs: now };
            const who = (i: number) => viewers[i]!;
            let r;
            switch (op.kind) {
              case "claim":
                r = claim(s, op.line, who(op.who), ctx);
                break;
              case "unclaim":
                r = unclaim(s, op.line, who(op.who));
                break;
              case "fill":
                r = fill(s, ctx);
                break;
              case "swap":
                r = swap(s, op.a, op.b, now);
                break;
              case "reset":
                r = reset(s);
                break;
              case "start":
                s = begin(s, op.hidden);
                check();
                continue;
              case "wait":
                now += op.ms;
                check();
                continue;
            }
            if (r.isOk()) s = r.value;
            check();
          }
        },
      ),
      { numRuns: 400 },
    );
    expect(reach.hiddenPicking).toBeGreaterThanOrEqual(1000);
    expect(reach.revealed).toBeGreaterThanOrEqual(1000);
  }, 60_000);
});
