/**
 * 時間切れのルールの性質（#742）。任意の操作の列で、ルールの約束が成り立つ。
 * 時間は単調に進める（途中で時計を戻さない）。
 */
import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import type { Aggregate } from "../src/aggregate.js";
import { decide } from "../src/decide.js";
import { evolve } from "../src/evolve.js";
import { overtimeSeconds, type ExtensionKind, type ExtensionPolicy } from "../src/extension.js";
import { anAggregate, NOW } from "./support/aggregate-builder.js";

type Step =
  | { op: "extend" }
  | { op: "switch" }
  | { op: "pause" }
  | { op: "resume" }
  | { op: "restart" }
  | { op: "remove" }
  | { op: "breakStart" }
  | { op: "breakEnd" };

const stepArb: fc.Arbitrary<{ step: Step; advanceMs: number }> = fc.record({
  step: fc.constantFrom<Step>(
    { op: "extend" },
    { op: "extend" },
    { op: "switch" },
    { op: "pause" },
    { op: "resume" },
    { op: "restart" },
    { op: "remove" },
    { op: "breakStart" },
    { op: "breakEnd" },
  ),
  advanceMs: fc.integer({ min: 0, max: 400_000 }),
});

const policyArb = (kind: ExtensionKind): fc.Arbitrary<ExtensionPolicy> =>
  fc.record({ kind: fc.constant(kind), minutes: fc.constantFrom(1, 2, 3), perTurn: fc.constantFrom(1, 2, 3) });

/** 操作列を流す。拒まれた命令は無視する。各段の（イベント列・段の前後の集約）を渡す */
function simulate(
  policy: ExtensionPolicy,
  steps: readonly { step: Step; advanceMs: number }[],
  onStep: (info: { events: string[]; before: Aggregate; after: Aggregate; step: Step; now: number }) => void,
): void {
  let agg = anAggregate().withExtension(policy).withRotation("A", "B", "C", "D").running().build();
  let now = NOW;
  for (const { step, advanceMs } of steps) {
    now += advanceMs;
    const driver = agg.session.rotation[agg.session.currentIndex];
    const driverId = driver === undefined ? "" : driver.kind === "member" ? driver.participantId : driver.id;
    const cmd =
      step.op === "extend"
        ? ({ command: "session.extend", driverId } as const)
        : step.op === "switch"
          ? ({ command: "session.act", action: "SWITCH" } as const)
          : step.op === "pause"
            ? ({ command: "session.act", action: "PAUSE" } as const)
            : step.op === "resume"
              ? ({ command: "session.act", action: "RESUME" } as const)
              : step.op === "restart"
                ? ({ command: "session.act", action: "RESTART" } as const)
                : step.op === "remove"
                  ? ({ command: "member.remove", index: agg.session.currentIndex } as const)
                  : step.op === "breakStart"
                    ? ({ command: "break.start" } as const)
                    : ({ command: "break.end" } as const);
    const result = decide(cmd, agg, now);
    if (result.isErr()) continue;
    const before = agg;
    for (const e of result.value) agg = evolve(agg, e, now);
    onStep({ events: result.value.map((e) => e.type), before, after: agg, step, now });
  }
}

const runs = { numRuns: 200 };

describe("時間切れのルールの性質", () => {
  it("Given 回数を決めて足す / When 任意の操作の列 / Then この番の回数は perTurn を超えない", () => {
    fc.assert(
      fc.property(policyArb("limited"), fc.array(stepArb, { maxLength: 40 }), (policy, steps) => {
        let worst = 0;
        simulate(policy, steps, ({ after }) => {
          worst = Math.max(worst, after.session.extension.usedThisTurn);
        });
        expect(worst).toBeLessThanOrEqual(policy.perTurn);
      }),
      runs,
    );
  });

  it("Given どのルール / When 任意の操作の列 / Then 過ぎた時間は負にならない（小数でも）", () => {
    fc.assert(
      fc.property(
        fc.constantFrom<ExtensionKind>("forbid", "limited", "wait", "free").chain(policyArb),
        fc.array(stepArb, { maxLength: 40 }),
        (policy, steps) => {
          let lowest = 0;
          simulate(policy, steps, ({ after, now }) => {
            lowest = Math.min(lowest, overtimeSeconds(after.clock, now), overtimeSeconds(after.clock, now + 1234.5));
          });
          expect(lowest).toBeGreaterThanOrEqual(0);
        },
      ),
      runs,
    );
  });

  it("Given 時間を足す操作 / When 通った / Then 交代回数・稼働の累計・運転者は変わらない", () => {
    fc.assert(
      fc.property(
        fc.constantFrom<ExtensionKind>("limited", "free").chain(policyArb),
        fc.array(stepArb, { maxLength: 40 }),
        (policy, steps) => {
          let violated = false;
          simulate(policy, steps, ({ events, before, after, now }) => {
            if (!events.includes("DriverTimeExtended")) return;
            const same =
              after.session.totalSwitches === before.session.totalSwitches &&
              after.session.currentIndex === before.session.currentIndex &&
              after.clock.accumulatedElapsedMs === before.clock.accumulatedElapsedMs &&
              after.clock.runningSince === before.clock.runningSince;
            // 足したあと、残りは前より延びている
            const longer =
              after.clock.secondsLeftAtAnchor >=
              (before.clock.running ? Math.max(0, before.clock.secondsLeftAtAnchor - (now - before.clock.anchorServerTime) / 1000) : before.clock.secondsLeftAtAnchor);
            if (!same || !longer) violated = true;
          });
          expect(violated).toBe(false);
        },
      ),
      runs,
    );
  });

  it("Given 足さない / When 任意の操作の列 / Then 時間を足すイベントも時間リセットのイベントも出ない", () => {
    fc.assert(
      fc.property(policyArb("forbid"), fc.array(stepArb, { maxLength: 40 }), (policy, steps) => {
        const seen = new Set<string>();
        simulate(policy, steps, ({ events }) => events.forEach((e) => seen.add(e)));
        expect(seen.has("DriverTimeExtended")).toBe(false);
        expect(seen.has("DriverTimerReset")).toBe(false);
      }),
      runs,
    );
  });
});
