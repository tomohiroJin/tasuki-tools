/**
 * timer のスナップショット DTO（wire の同形性）。
 *
 * **この 1 本が「wire を変えていない」ことの錨である**（#95 S4a）。名簿（room-core）と
 * timer の状態（timer-core）を合成して組んだ `snapshot.room` が、S4a 以前と同じ形
 * （`RoomSchema`）であることを固定する。ここが緑であることと、`apps/timer-web` の
 * テストを 1 行も書き換えずに通せることが、振る舞いを変えていない証拠になる。
 */

import { describe, expect, it } from "bun:test";
import * as v from "valibot";
// RoomSchema は公開契約に載せない（取り込むのがテストだけのため。#220）。
// `error-code-coverage.test.ts` と同じくサブパスから取る。
import { RoomSchema } from "@tasuki/timer-core/schemas";
import type { Room as MembershipRoom } from "@tasuki/room-core";
import { buildTimerSnapshotRoom } from "../src/application/timer-snapshot-dto";
import { initialAggregate, type TimerState } from "@tasuki/timer-core";
import { INITIAL_AGENT_WAIT, INITIAL_BREAK_STATE } from "@tasuki/timer-core/aggregate";
import { TOOL_TIMER } from "../src/application/tool-id.js";
import { TOOL_HUB } from "../src/application/tool-id.js";

const membership: MembershipRoom = {
  code: "mob-a1b2c3d4",
  createdAt: 500,
  participants: [
    {
      id: "p_alice",
      displayName: "アリス",
      connections: new Map([["c1", TOOL_TIMER]]),
      joinedAt: 1000,
    },
    { id: "p_bob", displayName: "ボブ", connections: new Map(), joinedAt: 1100 },
  ],
};

const timer: TimerState = {
  code: "mob-a1b2c3d4",
  createdAt: 500,
  config: { intervalMinutes: 5 },
  session: {
    rotation: [
      { kind: "member", participantId: "p_alice", eligible: true },
      { kind: "proxy", id: "p_proxy1", label: "同席のカルロス", eligible: true },
    ],
    currentIndex: 0,
    isPaused: false,
    driverCounts: [0, 0],
    totalSwitches: 0,
    previousDriverId: null,
    randomRotation: null,
    break: INITIAL_BREAK_STATE,
    extension: initialAggregate({ intervalMinutes: 5 }, []).session.extension,
    agentWait: INITIAL_AGENT_WAIT,
  },
  clock: {
    running: false,
    intervalSeconds: 300,
    anchorServerTime: 0,
    secondsLeftAtAnchor: 300,
    accumulatedElapsedMs: 0,
    runningSince: null,
  },
  phase: "setup",
  sessionRecords: [],
  handoffNote: "",
};

describe("timer の参加者一覧は在席で絞る（#95 S5a）", () => {
  /** 選択画面（ハブ）に居る人。接続はあるが、どのツールも宣言していない。 */
  const atHub = { id: "p_hub", displayName: "ハブの人", connections: new Map([["c9", null]]), joinedAt: 1200 };

  it("Given 選択画面だけに居る人 / When snapshot を組む / Then timer の一覧に出ない", () => {
    // Given（準備）: 名簿には居るが、宣言しているのはハブだけ
    const withHub: MembershipRoom = {
      ...membership,
      participants: [...membership.participants, atHub],
    };

    // When（操作）
    const room = buildTimerSnapshotRoom(withHub, timer);

    // Then: 名簿からは消えていない（在室のまま）。消えるのは timer の一覧からだけ
    expect(room.participants.map((p) => p.participantId)).not.toContain("p_hub");
    expect(withHub.participants).toHaveLength(3);
  });

  it("Given 接続を 1 本も持たない人 / When snapshot を組む / Then 一覧に残る（offline のまま）", () => {
    // Given（準備）: 回線が切れた人は「timer から離れた」のではなく「どこに居るか分からない」。
    //               S4b までと同じく offline として一覧に残す —— 消すと退出したように見える
    // When（操作）
    const room = buildTimerSnapshotRoom(membership, timer);

    // Then
    const bob = room.participants.find((p) => p.participantId === "p_bob");
    expect(bob).toBeDefined();
    expect(bob?.presence).toBe("offline");
  });

  it("Given 輪に席を持つ人が選択画面へ戻った / When snapshot を組む / Then 輪の表示名は残る", () => {
    // Given（準備）: アリスは輪に席を持ったままハブへ移る
    const movedToHub: MembershipRoom = {
      ...membership,
      participants: [
        { ...membership.participants[0]!, connections: new Map([["c1", null]]) },
        ...membership.participants.slice(1),
      ],
    };

    // When（操作）
    const room = buildTimerSnapshotRoom(movedToHub, timer);

    // Then: 一覧からは消えるが、ローテーションの状態は保たれる（R7）。
    // 残ることを見るのは**席の表示名**である（#294 で `config.members` が落ちた）。
    expect(room.participants.map((p) => p.participantId)).not.toContain("p_alice");
    expect(room.session.seats.map((s) => s.displayName)).toContain("アリス");
  });
});

describe("timer のスナップショット DTO（wire の同形性）", () => {
  it("組み立てた room が RoomSchema を通る", () => {
    const room = buildTimerSnapshotRoom(membership, timer);
    expect(v.safeParse(RoomSchema, room).success).toBe(true);
  });

  it("Given 休憩中の集約 / When snapshot を組む / Then session.break と onBreak が集約から導かれる", () => {
    // Given: 休憩中で、提案は 3 回目の交代で出ている
    const onBreak: TimerState = {
      ...timer,
      session: {
        ...timer.session,
        break: { since: 5000, baseline: { elapsedMs: 0, switches: 0 }, suggestedAt: { elapsedMs: 900_000, switches: 3 } },
      },
    };
    // When
    const room = buildTimerSnapshotRoom(membership, onBreak);
    // Then: 基準は載らず、画面が要る分だけが載る
    expect(room.session.break).toEqual({ since: 5000, suggestedAtSwitches: 3, suggestedAtElapsedMs: 900_000 });
    expect(room.onBreak).toBe(true);
    expect(v.safeParse(RoomSchema, room).success).toBe(true);
  });

  it("Given 休憩していない集約 / When snapshot を組む / Then break は空で onBreak は false", () => {
    // Given
    const idle: TimerState = { ...timer, session: { ...timer.session, break: INITIAL_BREAK_STATE } };
    // When
    const room = buildTimerSnapshotRoom(membership, idle);
    // Then
    expect(room.session.break).toEqual({ since: null, suggestedAtSwitches: null, suggestedAtElapsedMs: null });
    expect(room.onBreak).toBe(false);
  });

  it("Given 足した回数のある集約 / When snapshot を組む / Then session.extension にこの番の回数・秒と合計だけが載る（方針と積み上げは載らない）", () => {
    // Given: この番で 1 回・60 秒、会の合計は 2 回・150 秒（過去の番の分を含む）
    const policy = { kind: "limited", minutes: 1, perTurn: 2 } as const;
    const extended: TimerState = {
      ...timer,
      config: { ...timer.config, extension: policy },
      session: {
        ...timer.session,
        extension: {
          policy,
          usedThisTurn: 1,
          secondsThisTurn: 60,
          tally: [
            { id: "p_alice", count: 1, seconds: 60, overtimeSeconds: 7 },
            { id: "p_gone", count: 1, seconds: 90, overtimeSeconds: 0 },
          ],
        },
      },
    };
    // When
    const room = buildTimerSnapshotRoom(membership, extended);
    // Then
    expect(room.session.extension).toEqual({ usedThisTurn: 1, secondsThisTurn: 60, totalCount: 2, totalSeconds: 150 });
    expect(room.config.extension).toEqual(policy);
    expect(JSON.stringify(room.session)).not.toContain("tally");
    expect(JSON.stringify(room.session)).not.toContain("perTurn");
    expect(v.safeParse(RoomSchema, room).success).toBe(true);
  });

  it("Given 時計に過ぎた時間がある / When snapshot を組む / Then clock にそのまま載る", () => {
    const overdue: TimerState = { ...timer, clock: { ...timer.clock, overtimeSecondsAtAnchor: 12.5 } };

    const room = buildTimerSnapshotRoom(membership, overdue);

    expect(room.clock.overtimeSecondsAtAnchor).toBe(12.5);
    expect(v.safeParse(RoomSchema, room).success).toBe(true);
  });

  it("Given 足したことの無い集約 / When snapshot を組む / Then extension は 0 で載る", () => {
    const room = buildTimerSnapshotRoom(membership, timer);

    expect(room.session.extension).toEqual({ usedThisTurn: 0, secondsThisTurn: 0, totalCount: 0, totalSeconds: 0 });
  });

  it("名簿の参加者が wire の participants に写る", () => {
    // Given: 名簿に 2 人、ローテーションに 1 人と代理 1 席
    // When
    const room = buildTimerSnapshotRoom(membership, timer);
    // Then
    expect(room.participants.map((p) => p.participantId)).toEqual(["p_alice", "p_bob", "p_proxy1"]);
    expect(room.participants[0]).toMatchObject({ displayName: "アリス", presence: "online" });
  });

  it("代理はローテーションから合成され、isPlaceholder が立つ", () => {
    // Given: 代理は名簿に居らず、輪の上の席としてだけ存在する
    // When
    const room = buildTimerSnapshotRoom(membership, timer);
    // Then
    const proxy = room.participants.find((p) => p.participantId === "p_proxy1");
    expect(proxy).toMatchObject({
      displayName: "同席のカルロス",
      isPlaceholder: true,
      presence: "offline",
      driverEligible: true,
    });
  });

  it("rotation は参加者 ID の配列として出る（代理は自分の ID）", () => {
    const room = buildTimerSnapshotRoom(membership, timer);
    expect(room.session.rotation).toEqual(["p_alice", "p_proxy1"]);
  });

  it("席はローテーション順の表示名として解決される", () => {
    const room = buildTimerSnapshotRoom(membership, timer);
    expect(room.session.seats.map((s) => s.displayName)).toEqual(["アリス", "同席のカルロス"]);
  });

  it("wire の config は保管している設定そのもので、表示名を持たない", () => {
    // Given: 名簿と timer の状態（表示名は名簿の側にだけある）
    // When: snapshot を組む
    const room = buildTimerSnapshotRoom(membership, timer);
    // Then: 合成で足す項目はもう無い（名簿由来の値が config へ混ざらない）
    expect(room.config).toEqual(timer.config);
    expect("members" in room.config).toBe(false);
    // ただし**写しである**（保管している実体を wire の投影と共有しない）
    expect(room.config).not.toBe(timer.config);
  });

  it("見送り中のエントリは driverEligible=false として出る", () => {
    // Given: アリスの席が見送り中（eligible=false）
    const skipped: TimerState = {
      ...timer,
      session: {
        ...timer.session,
        rotation: [{ kind: "member", participantId: "p_alice", eligible: false }],
        driverCounts: [0],
      },
    };
    // When
    const room = buildTimerSnapshotRoom(membership, skipped);
    // Then
    const alice = room.participants.find((p) => p.participantId === "p_alice");
    expect(alice?.driverEligible).toBe(false);
  });

  // かつてここには「AI 鍵の持ち主が参加者の印として出る」があった。#91 PR 3 で
  // 印ごと wire から落ちた（お題はルームの共有資産になり、timer は鍵を扱わない）。

  // #95 S4b・裁定 1。**多接続では「接続 1 本」が wire に載せられない。**
  // 読み手は S4a 時点で製品コードに 0 件（テストの造作にだけ現れていた）。
  it("wire の参加者に connId を載せない（多接続では嘘になる）", () => {
    // Given: 名簿と timer の状態（このファイルの前提）
    // When
    const room = buildTimerSnapshotRoom(membership, timer);

    // Then
    for (const p of room.participants) {
      expect(Object.keys(p)).not.toContain("connId");
    }
  });

  // presence は接続の集まりからの導出である（D14）。**接続を 2 本持つ人も online 1 つ**で、
  // wire には本数が出ない（出す必要のある読み手が居ない）。
  it("接続を 2 本持つ人の presence は online で、本数は wire に出ない", () => {
    // Given: アリスが 2 本繋いでいる
    const twoTabs: MembershipRoom = {
      ...membership,
      participants: [
        {
          ...membership.participants[0]!,
          connections: new Map([
            ["c1", TOOL_TIMER],
            ["c2", TOOL_TIMER],
          ]),
        },
        ...membership.participants.slice(1),
      ],
    };

    // When
    const room = buildTimerSnapshotRoom(twoTabs, timer);

    // Then
    expect(room.participants[0]).toMatchObject({ participantId: "p_alice", presence: "online" });
    expect(JSON.stringify(room.participants[0])).not.toContain("c2");
  });
});

describe("seats の skipReason（#276 D3 / D4）", () => {
  /** 名簿と timer を組み、seats を返す。 */
  function seatsOf(args: {
    connections: Map<string, string | null>; // アリスの接続（ツール名は TOOL_TIMER / TOOL_HUB）
    eligible?: boolean; // アリスの席の eligible
  }) {
    const m: MembershipRoom = {
      ...membership,
      participants: [{ ...membership.participants[0]!, connections: args.connections }],
    };
    const t: TimerState = {
      ...timer,
      session: {
        ...timer.session,
        rotation: [
          { kind: "member", participantId: "p_alice", eligible: args.eligible ?? true },
        ],
        driverCounts: [0],
      },
    };
    return buildTimerSnapshotRoom(m, t).session.seats;
  }

  it("timer に在席していれば番が回る", () => {
    expect(seatsOf({ connections: new Map([["c1", TOOL_TIMER]]) })[0]!.skipReason).toBe(null);
  });

  it("接続が 1 本も無ければ disconnected", () => {
    expect(seatsOf({ connections: new Map() })[0]!.skipReason).toBe("disconnected");
  });

  it("接続はあるが timer に居なければ away", () => {
    expect(seatsOf({ connections: new Map([["c1", TOOL_HUB]]) })[0]!.skipReason).toBe("away");
  });

  it("一時離脱は在席より優先される（D3）", () => {
    // timer に在席していても、本人が一時離脱していれば stood-down と言う。
    expect(
      seatsOf({ connections: new Map([["c1", TOOL_TIMER]]), eligible: false })[0]!.skipReason,
    ).toBe("stood-down");
  });

  it("切断していても一時離脱が優先される（D3）", () => {
    expect(seatsOf({ connections: new Map(), eligible: false })[0]!.skipReason).toBe("stood-down");
  });

  it("代理は在席の概念を持たないので番が回る（D4）", () => {
    const seats = buildTimerSnapshotRoom(membership, timer).session.seats;
    const proxy = seats.find((s) => s.isProxy);
    expect(proxy?.skipReason).toBe(null);
  });
});

describe("nextIndex の境界（#276 D6 追補・最終レビュー指摘）", () => {
  /**
   * p_alice（現ドライバー・添字 0）と p_bob（添字 1）の 2 席の輪を組み、
   * `nextIndex` を返す。
   *
   * **判定力を持たせるため、正しい実装と素朴な `(currentIndex + 1) % len` の
   * どちらでも同じ値になる組み合わせは避けている**（この 3 件のいずれも、
   * 素朴な計算では異なる値を返すか、素朴な計算では区別できない「次は現ドライバー」を
   * 区別できていない）。
   */
  function nextIndexOf(args: { aliceEligible?: boolean; bobEligible?: boolean }) {
    const m: MembershipRoom = {
      ...membership,
      participants: [
        membership.participants[0]!, // p_alice: timer に在席
        { ...membership.participants[1]!, connections: new Map([["c2", TOOL_TIMER]]) }, // p_bob: timer に在席
      ],
    };
    const t: TimerState = {
      ...timer,
      session: {
        ...timer.session,
        rotation: [
          { kind: "member", participantId: "p_alice", eligible: args.aliceEligible ?? true },
          { kind: "member", participantId: "p_bob", eligible: args.bobEligible ?? true },
        ],
        currentIndex: 0,
        driverCounts: [0, 0],
      },
    };
    return buildTimerSnapshotRoom(m, t).session.nextIndex;
  }

  it("全席が不適格なら null", () => {
    expect(nextIndexOf({ aliceEligible: false, bobEligible: false })).toBeNull();
  });

  it("適格が現ドライバーの席だけ（席は2つ以上）なら null（今回直した境界）", () => {
    // ボブが一時離脱（stood-down）で、適格なのはアリス（現ドライバー・添字 0）だけになる。
    // 素朴な実装（(currentIndex + 1) % len）はここで 1 を返すため、この境界を検出する。
    expect(nextIndexOf({ bobEligible: false })).toBeNull();
  });

  it("適格な他の席があれば、その添字を返す（通常系）", () => {
    expect(nextIndexOf({})).toBe(1);
  });
});

describe("previousDriverIndex（直前に実際に運転した人の席・#374）", () => {
  /** 3 席の輪 [p_alice, p_proxy1, p_carol] で、いまは添字 `currentIndex` の人が運転している。 */
  function previousOf(previousDriverId: string | null, currentIndex = 2) {
    const t: TimerState = {
      ...timer,
      session: {
        ...timer.session,
        rotation: [
          { kind: "member", participantId: "p_alice", eligible: true },
          { kind: "proxy", id: "p_proxy1", label: "同席のカルロス", eligible: true },
          { kind: "member", participantId: "p_carol", eligible: true },
        ],
        currentIndex,
        driverCounts: [1, 0, 0],
        previousDriverId,
      },
    };
    return buildTimerSnapshotRoom(membership, t).session.previousDriverIndex;
  }

  it("集約が持つ識別子を、いまの輪の添字へ写す（輪の 1 つ前の席ではない）", () => {
    // いまは添字 2。輪の 1 つ前は 1（代理）だが、直前に運転したのは アリス（添字 0）
    expect(previousOf("p_alice")).toBe(0);
  });

  it("代理の席も識別子で引ける", () => {
    expect(previousOf("p_proxy1", 0)).toBe(1);
  });

  it("交代がまだ無ければ null", () => {
    expect(previousOf(null)).toBeNull();
  });

  it("直前のドライバーがいまの運転者と同じ席なら null（wire の注記どおり正規化する）", () => {
    // 運転中の人が外れて添字が詰まる等で起きうる。いまの運転者をナビとして送らない
    expect(previousOf("p_carol", 2)).toBeNull();
  });

  it("直前のドライバーが輪から外れていれば null", () => {
    expect(previousOf("p_gone")).toBeNull();
  });

  it("組み立てた room が RoomSchema を通る（項目を足しても wire の検証を壊さない）", () => {
    const t: TimerState = { ...timer, session: { ...timer.session, previousDriverId: "p_alice" } };
    expect(v.safeParse(RoomSchema, buildTimerSnapshotRoom(membership, t)).success).toBe(true);
  });
});

describe("ランダム交代の袋は wire に載せない（#660）", () => {
  it("Given ランダム交代のルーム / When snapshot を組む / Then 設定にモードは載るが、session に袋は無い", () => {
    // Given: 3 席の輪で、引く順の先頭が輪の隣でない集約（輪の順なら次は添字 1、袋からなら添字 2）
    const t: TimerState = {
      ...timer,
      config: { ...timer.config, rotationMode: "random" },
      session: {
        ...timer.session,
        rotation: [...timer.session.rotation, { kind: "proxy", id: "p_proxy2", label: "同席のダナ", eligible: true }],
        driverCounts: [0, 0, 0],
        randomRotation: { order: ["p_proxy2", "p_proxy1", "p_alice"], drove: ["p_alice"] },
      },
    };

    // When
    const room = buildTimerSnapshotRoom(membership, t);

    // Then: 次の人は nextIndex で届く。その先（引く順）は画面へ配らない
    expect(room.config.rotationMode).toBe("random");
    expect(room.session.nextIndex).toBe(2);
    expect(Object.keys(room.session)).not.toContain("randomRotation");
    expect(JSON.stringify(room)).not.toContain("drove");
  });
});
