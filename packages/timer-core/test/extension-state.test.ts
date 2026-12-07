import { describe, it, expect } from "vitest";
import { initialAggregate, initialAggregateInSeconds } from "../src/aggregate.js";
import { DEFAULT_EXTENSION_POLICY, type ExtensionPolicy } from "../src/extension.js";
import { memberSeats } from "./support/aggregate-builder.js";

const SEATS = memberSeats("A", "B");

describe("集約の時間切れのルール（作り方）", () => {
  it("Given 設定に方針がある / When 集約を作る / Then 方針を集約へ写す", () => {
    // Given
    const extension: ExtensionPolicy = { kind: "limited", minutes: 2, perTurn: 1 };
    // When
    const agg = initialAggregate({ intervalMinutes: 5, extension }, SEATS);
    // Then
    expect(agg.session.extension.policy).toEqual(extension);
  });

  it("Given 方針の無い設定 / When 集約を作る / Then 自由に足すになる", () => {
    const agg = initialAggregate({ intervalMinutes: 5 }, SEATS);

    expect(agg.session.extension.policy).toEqual(DEFAULT_EXTENSION_POLICY);
  });

  it("Given 作った直後 / When 状態を見る / Then 足した回数も積み上げも空", () => {
    const agg = initialAggregate({ intervalMinutes: 5 }, SEATS);

    expect(agg.session.extension).toMatchObject({ usedThisTurn: 0, secondsThisTurn: 0, tally: [] });
  });

  it("Given 秒で作る / When 方針を渡す / Then その方針になり、渡さなければ既定になる", () => {
    const policy: ExtensionPolicy = { kind: "wait", minutes: 1, perTurn: 1 };

    expect(initialAggregateInSeconds(300, SEATS, policy).session.extension.policy).toEqual(policy);
    expect(initialAggregateInSeconds(300, SEATS).session.extension.policy).toEqual(DEFAULT_EXTENSION_POLICY);
  });

  it("Given 作った直後の時計 / When 見る / Then 過ぎた時間の項目は持たない（古い形と同じ）", () => {
    const agg = initialAggregate({ intervalMinutes: 5 }, SEATS);

    expect("overtimeSecondsAtAnchor" in agg.clock).toBe(false);
  });
});
