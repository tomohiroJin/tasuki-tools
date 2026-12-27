/**
 * あみだくじの配信（`application/amida-broadcast.ts`・#735）の単体テスト。
 *
 * 実 WS の重い試験（`live-ws.amida.test.ts`）に頼らず、**宛先の選び方**・**受け手ごとの投影**・**開いている参加者の数え方**を軽く守る。
 * いまの投影（`toView`）は受け手で変わらないので、受け手ごとに投影していることは、受け手の ID を写す偽の投影で見る。
 */
import { describe, expect, it } from "bun:test";
import type { Room } from "@tasuki/room-core";
import { INITIAL_AMIDA_STATE, setDraft, toView, type AmidaState, type RoundView } from "@tasuki/amida-core";
import { InMemoryRoomStore } from "../src/adapters/in-memory-room-store.js";
import { InMemoryRoomStateStore } from "../src/adapters/in-memory-room-state-store.js";
import { makeAmidaBroadcaster, presentOf } from "../src/application/amida-broadcast.js";
import { TOOL_AMIDA, TOOL_DICE, TOOL_HUB, TOOL_TIMER } from "../src/application/tool-id.js";
import type { AmidaServerMsg } from "../src/ports/amida-server-msg.js";

const ROOM_CODE = "ROOM-A";

const ROOM: Room = {
  code: ROOM_CODE,
  createdAt: 0,
  participants: [
    {
      id: "p-1",
      displayName: "あおい",
      connections: new Map<string, string | null>([
        ["c-hub", TOOL_HUB],
        ["c-amida-1", TOOL_AMIDA],
        ["c-timer", TOOL_TIMER],
        ["c-unknown", null],
      ]),
      joinedAt: 0,
    },
    {
      id: "p-2",
      displayName: "ゆう",
      connections: new Map<string, string | null>([
        ["c-timer-2", TOOL_TIMER],
        ["c-amida-2", TOOL_AMIDA],
        ["c-amida-3", TOOL_AMIDA],
      ]),
      joinedAt: 0,
    },
    {
      // あみだを開いていない（ハブとダイスだけ）
      id: "p-3",
      displayName: "かい",
      connections: new Map<string, string | null>([
        ["c-hub-3", TOOL_HUB],
        ["c-dice-3", TOOL_DICE],
      ]),
      joinedAt: 0,
    },
  ],
};

/** 受け手の ID を `startedBy.id` へ写す偽の投影（受け手ごとに投影しているかを見るため） */
const viewerEcho = (_s: AmidaState, viewerId: string, _nowMs: number): RoundView => ({
  seq: 1,
  phase: "picking",
  hidden: true,
  lineCount: 2,
  quota: 1,
  members: [],
  lines: [],
  startedBy: { id: viewerId, name: viewerId },
  ladder: { rungs: [], rows: 0 },
  destinations: [],
});

function setup(project: (s: AmidaState, viewerId: string, nowMs: number) => RoundView | null = toView) {
  const store = new InMemoryRoomStore();
  store.put(ROOM);
  const amidas = new InMemoryRoomStateStore<AmidaState>();
  amidas.put(ROOM_CODE, INITIAL_AMIDA_STATE);
  const sent: { connId: string; msg: AmidaServerMsg }[] = [];
  const broadcaster = makeAmidaBroadcaster({
    store,
    amidas,
    clock: { now: () => 0 },
    project,
    send: (connId, msg) => sent.push({ connId, msg }),
  });
  return { broadcaster, sent, store, amidas };
}

const frames = (sent: { connId: string; msg: AmidaServerMsg }[]) =>
  sent.flatMap((s) => (s.msg.type === "amida" ? [{ connId: s.connId, frame: s.msg }] : []));

describe("presentOf（あみだを開いている参加者）", () => {
  it("あみだの接続を 1 本以上持つ参加者だけを、名簿の順に、名簿の表示名で返す（ハブ・ダイスだけの人は入らない）", () => {
    expect(presentOf(ROOM)).toEqual([
      { id: "p-1", name: "あおい" },
      { id: "p-2", name: "ゆう" },
    ]);
  });
});

describe("makeAmidaBroadcaster.publish", () => {
  it("あみだの接続だけへ送り、ハブ・timer・ダイス・道具の無い接続へは amida フレームを送らない", () => {
    const { broadcaster, sent } = setup();
    broadcaster.publish(ROOM_CODE);
    expect(sent.map((s) => s.connId).sort()).toEqual(["c-amida-1", "c-amida-2", "c-amida-3"]);
    expect(sent.every((s) => s.msg.type === "amida")).toBe(true);
  });

  it("接続 1 本ずつへ、その接続の参加者に向けた投影を送る（最初の参加者の投影を全員へ送らない）", () => {
    const { broadcaster, sent } = setup(viewerEcho);
    broadcaster.publish(ROOM_CODE);
    const byConn = Object.fromEntries(frames(sent).map(({ connId, frame }) => [connId, frame.round?.startedBy.id]));
    expect(byConn).toEqual({ "c-amida-1": "p-1", "c-amida-2": "p-2", "c-amida-3": "p-2" });
  });

  it("どのフレームにも開いている参加者（present）が載る", () => {
    const { broadcaster, sent } = setup();
    broadcaster.publish(ROOM_CODE);
    for (const { frame } of frames(sent)) {
      expect(frame.present).toEqual([
        { id: "p-1", name: "あおい" },
        { id: "p-2", name: "ゆう" },
      ]);
      expect(frame.round).toBeNull();
    }
  });

  it("状態がまだ無いルームには何も送らない（誰もあみだを開いていない）", () => {
    const { broadcaster, sent, amidas } = setup();
    amidas.remove(ROOM_CODE);
    broadcaster.publish(ROOM_CODE);
    expect(sent).toEqual([]);
  });
});

describe("makeAmidaBroadcaster.sendCurrent", () => {
  it("その 1 本へ、その接続の参加者に向けた投影を送り、状態が無ければ既定の状態を置く", () => {
    const { broadcaster, sent, amidas } = setup(viewerEcho);
    amidas.remove(ROOM_CODE);
    broadcaster.sendCurrent("c-amida-2", ROOM_CODE);
    expect(sent.map((s) => s.connId)).toEqual(["c-amida-2"]);
    const only = frames(sent)[0]?.frame;
    expect(only?.round?.startedBy.id).toBe("p-2");
    expect(amidas.get(ROOM_CODE)).toBe(INITIAL_AMIDA_STATE);
  });

  it("ルームが消えていたら状態を置かず、何も送らない", () => {
    const { broadcaster, sent, amidas, store } = setup();
    amidas.remove(ROOM_CODE);
    store.remove(ROOM_CODE);
    broadcaster.sendCurrent("c-amida-1", ROOM_CODE);
    expect(sent).toEqual([]);
    expect(amidas.get(ROOM_CODE)).toBeUndefined();
  });
});

const withExcluded = (excluded: string[]): AmidaState =>
  setDraft(
    INITIAL_AMIDA_STATE,
    { rows: [{ id: "r0", name: "朝会", count: 1 }], excluded, guests: [], hidden: true },
    { id: "p-1", name: "あおい" },
    ["p-1", "p-2", "p-3", "p-gone"],
  )._unsafeUnwrap();

describe("用意（draft）を載せる（#784）", () => {
  it("用意の段（回が無いとき）のフレームに draft が載る。どの受け手にも同じ用意", () => {
    const { broadcaster, sent, amidas } = setup();
    amidas.put(ROOM_CODE, withExcluded(["p-3"]));
    broadcaster.publish(ROOM_CODE);
    expect(frames(sent)).toHaveLength(3);
    for (const { frame } of frames(sent)) {
      expect(frame.draft).toEqual({
        rows: [{ id: "r0", name: "朝会", count: 1 }],
        excluded: ["p-3"],
        guests: [],
        hidden: true,
        rev: 1,
        editedBy: { id: "p-1", name: "あおい" },
      });
    }
  });

  it("回があるフレームには draft のキーが無い", () => {
    const { broadcaster, sent, amidas } = setup(viewerEcho);
    amidas.put(ROOM_CODE, { ...withExcluded([]), round: {} as never });
    broadcaster.publish(ROOM_CODE);
    expect(frames(sent)).toHaveLength(3);
    for (const { frame } of frames(sent)) expect("draft" in frame).toBe(false);
  });

  it("参加・復帰した 1 本の最初の 1 通にも、用意の段なら draft が載る", () => {
    const { broadcaster, sent, amidas } = setup();
    amidas.put(ROOM_CODE, withExcluded([]));
    broadcaster.sendCurrent("c-amida-2", ROOM_CODE);
    expect(frames(sent)[0]?.frame.draft?.rev).toBe(1);
  });
});

describe("makeAmidaBroadcaster.publishAfterRoster（名簿の配信）", () => {
  it("名簿に居ない人を外した人から落としてから配る。版と送り主は変えない", () => {
    const { broadcaster, sent, amidas } = setup();
    amidas.put(ROOM_CODE, withExcluded(["p-3", "p-gone"]));
    expect(amidas.get(ROOM_CODE)?.draft.excluded).toEqual(["p-3", "p-gone"]);
    broadcaster.publishAfterRoster(ROOM_CODE);
    const stored = amidas.get(ROOM_CODE)?.draft;
    expect(stored?.excluded).toEqual(["p-3"]);
    expect(stored?.rev).toBe(1);
    expect(stored?.editedBy).toEqual({ id: "p-1", name: "あおい" });
    expect(frames(sent)).toHaveLength(3);
    for (const { frame } of frames(sent)) expect(frame.draft?.excluded).toEqual(["p-3"]);
  });

  it("名簿に居る人は落とさない（あみだを開いていなくても、名簿に居る間は外した記録を残す）", () => {
    const { broadcaster, amidas } = setup();
    amidas.put(ROOM_CODE, withExcluded(["p-1", "p-2", "p-3"]));
    const before = amidas.get(ROOM_CODE);
    broadcaster.publishAfterRoster(ROOM_CODE);
    expect(amidas.get(ROOM_CODE)).toBe(before);
  });

  it("状態がまだ無いルームには何も置かず・送らない", () => {
    const { broadcaster, sent, amidas } = setup();
    amidas.remove(ROOM_CODE);
    broadcaster.publishAfterRoster(ROOM_CODE);
    expect(sent).toEqual([]);
    expect(amidas.get(ROOM_CODE)).toBeUndefined();
  });
});
