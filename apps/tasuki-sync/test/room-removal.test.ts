/**
 * `planRemoval`（`src/application/room-removal.ts`）の単体テスト（#419・G-6）。
 *
 * 純関数なので、保管も配信も要らない。名簿と timer の状態は `aRoom()` で組んだものを渡す。
 * timer の入口を通した結果は `participant-remove.test.ts` などが見ているので、
 * ここでは「timer が無いときの扱い」と、分けた計算そのものの境界を見る。
 */
import { describe, expect, it } from "bun:test";
import { rotationEntryId } from "@tasuki/timer-core";
import { planRemoval } from "../src/application/room-removal.js";
import { aRoom } from "./support/room-builder.js";

const NOW = 2_000_000;

describe("planRemoval", () => {
  it("名簿 2 人・timer 無し: 名簿だけ外れて timer は undefined のまま", async () => {
    const { store, code, ids } = await aRoom().withParticipants("Bob").build();
    const membership = store.get(code)!;

    const outcome = planRemoval({ membership, timer: undefined }, ids["Bob"]!, NOW)._unsafeUnwrap();

    expect(outcome.kind).toBe("removed");
    if (outcome.kind !== "removed") throw new Error("unreachable");
    expect(outcome.timer).toBeUndefined();
    expect(outcome.membership.participants.map((p) => p.id)).toEqual([ids["Host"]!]);
  });

  it("名簿 1 人: 外すと destroy", async () => {
    const { store, timers, code, ids } = await aRoom().build();

    const withTimer = planRemoval(
      { membership: store.get(code)!, timer: timers.get(code) },
      ids["Host"]!,
      NOW,
    )._unsafeUnwrap();
    const withoutTimer = planRemoval(
      { membership: store.get(code)!, timer: undefined },
      ids["Host"]!,
      NOW,
    )._unsafeUnwrap();

    expect(withTimer).toEqual({ kind: "destroy" });
    expect(withoutTimer).toEqual({ kind: "destroy" });
  });

  it("名簿に居ない ID: PARTICIPANT_NOT_FOUND（timer の有無によらない）", async () => {
    const { store, timers, code } = await aRoom().withParticipants("Bob").build();
    const membership = store.get(code)!;

    expect(planRemoval({ membership, timer: undefined }, "nobody", NOW)._unsafeUnwrapErr()).toBe(
      "PARTICIPANT_NOT_FOUND",
    );
    expect(
      planRemoval({ membership, timer: timers.get(code) }, "nobody", NOW)._unsafeUnwrapErr(),
    ).toBe("PARTICIPANT_NOT_FOUND");
  });

  it("timer あり・席を持つ人を外すと、輪からも外れる", async () => {
    const { store, timers, code, ids } = await aRoom().withParticipants("Bob").build();
    const timer = timers.get(code)!;
    expect(timer.session.rotation.map(rotationEntryId)).toContain(ids["Bob"]!);

    const outcome = planRemoval({ membership: store.get(code)!, timer }, ids["Bob"]!, NOW)._unsafeUnwrap();

    if (outcome.kind !== "removed" || outcome.timer === undefined) throw new Error("removed と timer を期待");
    expect(outcome.timer.session.rotation.map(rotationEntryId)).not.toContain(ids["Bob"]!);
    expect(outcome.membership.participants.map((p) => p.id)).toEqual([ids["Host"]!]);
  });

  it("timer あり・唯一の席の持ち主を外すと、見学の人を繰り上げてから外す", async () => {
    // Host だけが輪に居て、Bob は名簿にだけ居る（見学）状態を作る: Bob の席を外す
    const { store, timers, code, ids } = await aRoom().withParticipants("Bob").build();
    const first = planRemoval({ membership: store.get(code)!, timer: timers.get(code) }, ids["Bob"]!, NOW)._unsafeUnwrap();
    if (first.kind !== "removed" || first.timer === undefined) throw new Error("removed と timer を期待");
    // 輪は Host だけ。名簿も Host だけだと destroy になるので、Bob を名簿へ戻して見学者にする
    const membership = { ...first.membership, participants: [...first.membership.participants, store.get(code)!.participants.find((p) => p.id === ids["Bob"]!)!] };

    const outcome = planRemoval({ membership, timer: first.timer }, ids["Host"]!, NOW)._unsafeUnwrap();

    if (outcome.kind !== "removed" || outcome.timer === undefined) throw new Error("removed と timer を期待");
    expect(outcome.timer.session.rotation.map(rotationEntryId)).toEqual([ids["Bob"]!]);
    expect(outcome.membership.participants.map((p) => p.id)).toEqual([ids["Bob"]!]);
  });
});

// `removeFromRoom`（remove-from-room.ts）の二段目の守り。poker の dispatch も同じ検査をするが、
// dispatch を通らずに直接呼んでも、接続している人と自分自身は外せない（G-5）。
// 3 つの門（自分自身・接続中の対象・実行者が名簿に居ない）が**それぞれ単独で**効くことを見るため、
// 名簿を直接組んで、見たい門以外は通る状況にする（他が通ると、その門を外したときに外せてしまう）。
describe("removeFromRoom の二段目の守り", () => {
  /** 指定した人の接続を 0 本にした名簿を保管し直す（その人は幽霊になる）。 */
  async function roomWithGhosts(...ghostNames: string[]) {
    const built = await aRoom().withParticipants("Bob").build();
    const room = built.store.get(built.code)!;
    built.store.put({
      ...room,
      participants: room.participants.map((p) =>
        ghostNames.includes(p.displayName) ? { ...p, connections: new Map() } : p,
      ),
    });
    return built;
  }

  it("自分自身: 実行者に接続が無くても（接続の門が通っても）not-removable で名簿は変わらない", async () => {
    const { handlers, store, code, ids } = await roomWithGhosts("Host");

    expect(handlers.removeFromRoom(code, ids["Host"]!, ids["Host"]!)._unsafeUnwrapErr()).toBe("not-removable");
    expect(store.get(code)!.participants).toHaveLength(2);
  });

  it("接続中の対象: 実行者は名簿に居て自分でもなくても、接続している人は not-removable", async () => {
    const { handlers, store, code, ids } = await aRoom().withParticipants("Bob").build();
    expect(store.get(code)!.participants.find((p) => p.id === ids["Bob"]!)!.connections.size).toBeGreaterThan(0);

    expect(handlers.removeFromRoom(code, ids["Host"]!, ids["Bob"]!)._unsafeUnwrapErr()).toBe("not-removable");
    expect(store.get(code)!.participants).toHaveLength(2);
  });

  it("実行者が名簿に居ない: 対象が幽霊でも not-removable で名簿は変わらない", async () => {
    const { handlers, store, code, ids } = await roomWithGhosts("Bob");

    const result = handlers.removeFromRoom(code, "stranger", ids["Bob"]!);
    // 守りを外すと actor が undefined のまま進んで TypeError で落ちるので、結果を先に見て止める
    expect(result.isErr()).toBe(true);
    expect(result._unsafeUnwrapErr()).toBe("not-removable");
    expect(store.get(code)!.participants).toHaveLength(2);
  });

  it("実行者が名簿に居ない（timer の状態が無いルーム）: 同じく not-removable", async () => {
    const { handlers, store, timers, code, ids } = await roomWithGhosts("Bob");
    timers.remove(code);

    const result = handlers.removeFromRoom(code, "stranger", ids["Bob"]!);
    expect(result.isErr()).toBe(true);
    expect(result._unsafeUnwrapErr()).toBe("not-removable");
    expect(store.get(code)!.participants).toHaveLength(2);
  });

  it("対照: 実行者が名簿に居て、対象が自分以外の幽霊なら外せる", async () => {
    const { handlers, store, code, ids } = await roomWithGhosts("Bob");

    expect(handlers.removeFromRoom(code, ids["Host"]!, ids["Bob"]!).isOk()).toBe(true);
    expect(store.get(code)!.participants.map((p) => p.id)).toEqual([ids["Host"]!]);
  });
});

/**
 * 「輪（rotation）を空にしない」不変条件（#596・`room-removal.ts` の BelowMinMembers のガード）。
 *
 * 契約: 名簿に人が残るなら、退出の結果の輪は空にならない（担当の居ない輪を作らない）。ソロの部屋の退出だけは
 * 名簿が空になるのでルームごと破棄する。`timer-core` の席の配列は非空の型ではない（型で持つには全入口の
 * 書き換えが要る）ので、**有限の形を全部数える**ことで守る: 名簿 1〜4 人 × 輪に載せる人の部分集合（空でないもの）
 * × 外す対象（名簿の全員）の全組。例のテスト（#79・#376）が個別に見る性質を、組み合わせで取りこぼさない。
 */
describe("planRemoval: 輪を空にしない（全組の数え上げ）", () => {
  /** 0..n-1 の空でない部分集合（小さい順の添字の配列） */
  function nonEmptySubsets(n: number): number[][] {
    const subsets: number[][] = [];
    for (let mask = 1; mask < 1 << n; mask++) {
      subsets.push([...Array(n).keys()].filter((i) => (mask & (1 << i)) !== 0));
    }
    return subsets;
  }

  it("WHEN 名簿に人が残る退出 THE planRemoval SHALL 輪が空の removed を返さない（返すなら拒否か破棄）", async () => {
    let removedCases = 0;
    for (const size of [1, 2, 3, 4]) {
      const names = ["Host", ...["B", "C", "D"].slice(0, size - 1)];
      const { store, timers, code, ids } = await aRoom()
        .withParticipants(...names.slice(1))
        .build();
      const membership = store.get(code)!;
      const timer = timers.get(code)!;
      const seats = timer.session.rotation;
      expect(seats.length, "前提: 全員が輪に居る").toBe(size);

      for (const subset of nonEmptySubsets(size)) {
        const shaped = {
          ...timer,
          session: { ...timer.session, rotation: subset.map((i) => seats[i]!), currentIndex: 0 },
        };
        for (const name of names) {
          const result = planRemoval({ membership, timer: shaped }, ids[name]!, NOW);
          const label = `名簿 ${size} 人・輪 [${subset.join(",")}]・対象 ${name}`;
          if (result.isErr()) continue; // 拒否は不変条件を守っている
          const outcome = result.value;
          if (outcome.kind === "destroy") {
            expect(size, `${label}: 破棄は名簿が空になるときだけ`).toBe(1);
            continue;
          }
          removedCases += 1;
          expect(outcome.membership.participants.length, `${label}: 名簿に人が残る`).toBeGreaterThan(0);
          // timer を渡したので、removed の timer は必ずある（無ければ検査が空振りするので、ここで前提として確かめる）
          expect(outcome.timer, `${label}: removed に timer がある`).toBeDefined();
          expect(outcome.timer!.session.rotation.length, `${label}: 輪が空になっていない`).toBeGreaterThan(0);
        }
      }
    }
    // 前提の確認: 数え上げが空振りしていない（removed の組が実在した）
    expect(removedCases).toBeGreaterThan(0);
  });
});
