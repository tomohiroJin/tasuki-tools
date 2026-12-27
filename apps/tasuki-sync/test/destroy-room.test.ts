/**
 * ルーム破棄の共通経路（Issue #79）。
 *
 * ルームが消える契機は「アイドル回収（TTL）」と「在室者が 0 人になる退出」の 2 つある
 * （#95 S4a で poker の即時破棄を撤去し、この 2 つが全部になった）。
 * ルームを store から消すだけでは足りず、自動交代の予約・お題の生成・
 * 不在検知のタイマー・トークン・各ツールとお題の状態はいずれも roomCode をキーに
 * 別々の Map で生きている。
 * 2 つの契機がそれぞれ後始末を並べると片方だけ更新されて必ずずれるため、
 * 内容と順序を 1 箇所に固定し、両方が同じ関数を通ることをここで固定する。
 *
 * @requirements Issue #79, #95 S4a（R10・D8）, #91 E6
 */

import { createRound } from "@tasuki/poker-core";
import { describe, it, expect } from "bun:test";
import { createRoomDestroyer } from "../src/application/destroy-room.js";
import { InMemoryRoomStore } from "../src/adapters/in-memory-room-store.js";
import { InMemoryTimerStore } from "../src/adapters/in-memory-timer-store.js";
import { InMemoryRoundStore } from "../src/adapters/poker-in-memory-round-store.js";
import { InMemoryRoomStateStore } from "../src/adapters/in-memory-room-state-store.js";
import type { AgendaState } from "@tasuki/agenda-core";
import type { AmidaState } from "@tasuki/amida-core";
import type { CheckinState } from "@tasuki/checkin-core";
import type { DiceState } from "@tasuki/dice-core";
import type { RouletteState } from "@tasuki/roulette-core";
import type { TopicState } from "@tasuki/topic-core";
import type { TrackState } from "@tasuki/track-core";
import type { VoteState } from "@tasuki/vote-core";
import { INITIAL_ROULETTE_STATE } from "@tasuki/roulette-core";
import { INITIAL_AGENDA_STATE } from "@tasuki/agenda-core";
import { INITIAL_CHECKIN_STATE } from "@tasuki/checkin-core";
import { INITIAL_AMIDA_STATE } from "@tasuki/amida-core";
import { InMemoryTakeawayStore } from "../src/adapters/in-memory-takeaway-store.js";
import { INITIAL_DICE_STATE } from "@tasuki/dice-core";
import { INITIAL_VOTE_STATE } from "@tasuki/vote-core";
import { INITIAL_TOPIC_STATE } from "@tasuki/topic-core";
import { createTrackState } from "@tasuki/track-core";
import { createRoomCallGate } from "../src/application/room-call.js";
import { spyDestroyer } from "./support/spy-destroyer.js";

describe("createRoomDestroyer", () => {
  it("タイマー・お題の生成・presence・トークンを解放してからルームを消す", () => {
    // Given
    const store = new InMemoryRoomStore();
    const timers = new InMemoryTimerStore();
    const { destroy, calls } = spyDestroyer(store, timers);

    // When
    destroy("AAA");

    // Then: 発火しうるものを先に止め、最後に実体を消す
    // （先に消すと停止処理中に発火したタイマーが参照先の無いルームを触りうる）
    expect(calls).toEqual([
      "scheduler.clear:AAA",
      "agendaDeadlines.clear:AAA",
      "checkinGrace.clearRoom:AAA",
      "trackAutoStop.clearRoom:AAA",
      "roomCalls.clearRoom:AAA",
      "takeaways.clearRoom:AAA",
      "topicGenerator.cancel:AAA",
      "presence.clearRoomTimers:AAA",
      "releaseRoom:AAA",
    ]);
  });

  it("名簿・各ツールの状態・お題の状態を揃ってストアから取り除く", () => {
    // Given: 1 つのルームコードに名簿と各ツール・お題の保管がぶら下がっている状態（#95 S4a・#91）
    const store = new InMemoryRoomStore();
    const timers = new InMemoryTimerStore();
    const rounds = new InMemoryRoundStore();
    const topics = new InMemoryRoomStateStore<TopicState>();
    store.put({ code: "BBB", createdAt: 0, participants: [] });
    timers.put({ code: "BBB" } as never);
    rounds.put("BBB", createRound());
    topics.put("BBB", INITIAL_TOPIC_STATE);
    const { destroy } = spyDestroyer(store, timers, rounds, topics);

    // When
    destroy("BBB");

    // Then: どの面も揃って消える（1 面でも残ると「幽霊のルーム」になる）
    expect(store.get("BBB")).toBeUndefined();
    expect(timers.get("BBB")).toBeUndefined();
    expect(rounds.get("BBB")).toBeUndefined();
    expect(topics.get("BBB")).toBeUndefined();
  });

  it("Given 箱のあるルーム / When 破棄する / Then 箱を捨て ほかのルームの箱は残る（#741）", () => {
    const store = new InMemoryRoomStore();
    const timers = new InMemoryTimerStore();
    const takeaways = new InMemoryTakeawayStore();
    store.put({ code: "TTT", createdAt: 0, participants: [] });
    const box = [{ tool: "poker", slot: "estimates", markdown: "## x", putAt: 1 }];
    takeaways.put("TTT", box);
    takeaways.put("UUU", box);
    const { destroy } = spyDestroyer(store, timers, undefined, undefined, undefined, undefined, undefined, undefined, undefined, takeaways);

    destroy("TTT");

    expect(takeaways.get("TTT")).toEqual([]);
    expect(takeaways.get("UUU")).toEqual(box);
  });

  it("破棄の後にルーレットの状態が無い", () => {
    // Given: 名簿とルーレットの状態が同じルームコードにぶら下がっている
    const store = new InMemoryRoomStore();
    const timers = new InMemoryTimerStore();
    const roulettes = new InMemoryRoomStateStore<RouletteState>();
    store.put({ code: "DDD", createdAt: 0, participants: [] });
    roulettes.put("DDD", INITIAL_ROULETTE_STATE);
    roulettes.put("EEE", INITIAL_ROULETTE_STATE);
    const { destroy } = spyDestroyer(store, timers, undefined, undefined, roulettes);

    // When
    destroy("DDD");

    // Then: 破棄したルームの状態だけが消え、ほかのルームは残る
    expect(roulettes.get("DDD")).toBeUndefined();
    expect(roulettes.get("EEE")).toEqual(INITIAL_ROULETTE_STATE);
  });

  it("破棄の後に agenda の状態が無く、agenda の予約が消えている", () => {
    // Given: 名簿・agenda の状態・agenda の期限の予約が同じルームコードにぶら下がっている
    const store = new InMemoryRoomStore();
    const timers = new InMemoryTimerStore();
    const agendas = new InMemoryRoomStateStore<AgendaState>();
    store.put({ code: "FFF", createdAt: 0, participants: [] });
    agendas.put("FFF", INITIAL_AGENDA_STATE);
    agendas.put("GGG", INITIAL_AGENDA_STATE);
    const { destroy, calls } = spyDestroyer(store, timers, undefined, undefined, undefined, agendas);

    // When
    destroy("FFF");

    // Then: 予約は止まり（発火しうるものを先に）、破棄したルームの状態だけが消える
    expect(calls).toContain("agendaDeadlines.clear:FFF");
    expect(agendas.get("FFF")).toBeUndefined();
    expect(agendas.get("GGG")).toEqual(INITIAL_AGENDA_STATE);
  });

  it("破棄の後に checkin の状態が無い", () => {
    // Given: 名簿と checkin の状態が同じルームコードにぶら下がっている
    const store = new InMemoryRoomStore();
    const timers = new InMemoryTimerStore();
    const checkins = new InMemoryRoomStateStore<CheckinState>();
    store.put({ code: "HHH", createdAt: 0, participants: [] });
    checkins.put("HHH", INITIAL_CHECKIN_STATE);
    checkins.put("III", INITIAL_CHECKIN_STATE);
    const { destroy } = spyDestroyer(store, timers, undefined, undefined, undefined, undefined, checkins);

    // When
    destroy("HHH");

    // Then: 破棄したルームの状態だけが消える
    expect(checkins.get("HHH")).toBeUndefined();
    expect(checkins.get("III")).toEqual(INITIAL_CHECKIN_STATE);
  });

  it("破棄の後にうちわけの状態が無く、全員切断の猶予も止まる", () => {
    // Given: 名簿とうちわけの状態が同じルームコードにぶら下がっている
    const store = new InMemoryRoomStore();
    const timers = new InMemoryTimerStore();
    const tracks = new InMemoryRoomStateStore<TrackState>();
    const kept = createTrackState({ mono: 0, wallMs: 0 });
    store.put({ code: "JJJ", createdAt: 0, participants: [] });
    tracks.put("JJJ", createTrackState({ mono: 0, wallMs: 0 }));
    tracks.put("KKK", kept);
    const { destroy, calls } = spyDestroyer(store, timers, undefined, undefined, undefined, undefined, undefined, tracks);

    // When
    destroy("JJJ");

    // Then: 猶予は止まり（発火しうるものを先に）、破棄したルームの状態だけが消える
    expect(calls).toContain("trackAutoStop.clearRoom:JJJ");
    expect(tracks.get("JJJ")).toBeUndefined();
    expect(tracks.get("KKK")).toBe(kept);
  });

  it("破棄の後にダイスの状態が無く、ほかのルームの状態は残る（#725）", () => {
    // Given: 名簿とダイスの状態が同じルームコードにぶら下がっている
    const store = new InMemoryRoomStore();
    const timers = new InMemoryTimerStore();
    const dices = new InMemoryRoomStateStore<DiceState>();
    store.put({ code: "NNN", createdAt: 0, participants: [] });
    dices.put("NNN", INITIAL_DICE_STATE);
    dices.put("OOO", INITIAL_DICE_STATE);
    const { destroy } = spyDestroyer(store, timers, undefined, undefined, undefined, undefined, undefined, undefined, dices);

    // When
    destroy("NNN");

    // Then: 破棄したルームの状態だけが消える
    expect(dices.get("NNN")).toBeUndefined();
    expect(dices.get("OOO")).toBe(INITIAL_DICE_STATE);
  });

  it("破棄の後に投票の状態が無く、ほかのルームの状態は残る（#573）", () => {
    // Given: 名簿と投票の状態が同じルームコードにぶら下がっている
    const store = new InMemoryRoomStore();
    const timers = new InMemoryTimerStore();
    const votes = new InMemoryRoomStateStore<VoteState>();
    const kept = { ...INITIAL_VOTE_STATE, lastSeq: 3 };
    store.put({ code: "PPP", createdAt: 0, participants: [] });
    votes.put("PPP", INITIAL_VOTE_STATE);
    votes.put("QQQ", kept);
    const { destroy } = spyDestroyer(
      store,
      timers,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      votes,
    );

    // When
    destroy("PPP");

    // Then: 破棄したルームの状態だけが消える
    expect(votes.get("PPP")).toBeUndefined();
    expect(votes.get("QQQ")).toBe(kept);
  });

  it("破棄の後にあみだくじの状態が無く、ほかのルームの状態は残る（#735）", () => {
    // Given: 名簿とあみだくじの状態が同じルームコードにぶら下がっている
    const store = new InMemoryRoomStore();
    const timers = new InMemoryTimerStore();
    const amidas = new InMemoryRoomStateStore<AmidaState>();
    store.put({ code: "RRR", createdAt: 0, participants: [] });
    amidas.put("RRR", INITIAL_AMIDA_STATE);
    amidas.put("SSS", INITIAL_AMIDA_STATE);
    const { destroy } = spyDestroyer(
      store,
      timers,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      amidas,
    );

    // When
    destroy("RRR");

    // Then: 破棄したルームの状態だけが消える
    expect(amidas.get("RRR")).toBeUndefined();
    expect(amidas.get("SSS")).toBe(INITIAL_AMIDA_STATE);
  });

  it("呼びかけの歯止めの時刻が、破棄したルームの分だけ消える（#677）", () => {
    // Given: 2 つのルームで呼びかけを受け付けた直後（5 秒の歯止めが掛かっている）
    const gate = createRoomCallGate({ now: () => 1_000 });
    gate.tryAccept("LLL");
    gate.tryAccept("MMM");
    expect(gate.tryAccept("LLL")).toBe(false);
    const destroy = createRoomDestroyer({
      store: new InMemoryRoomStore(),
      timers: new InMemoryTimerStore(),
      rounds: new InMemoryRoundStore(),
      topics: new InMemoryRoomStateStore<TopicState>(),
      roulettes: new InMemoryRoomStateStore<RouletteState>(),
      agendas: new InMemoryRoomStateStore<AgendaState>(),
      checkins: new InMemoryRoomStateStore<CheckinState>(),
      agendaDeadlines: { clear: () => {} },
      checkinGrace: { clearRoom: () => {} },
      tracks: new InMemoryRoomStateStore<TrackState>(),
      dices: new InMemoryRoomStateStore<DiceState>(),
      votes: new InMemoryRoomStateStore<VoteState>(),
      amidas: new InMemoryRoomStateStore<AmidaState>(),
      trackAutoStop: { clearRoom: () => {} },
      roomCalls: gate,
      takeaways: { clearRoom: () => {} },
      topicGenerator: { cancel: () => {} },
      releaseRoom: () => {},
    });

    // When
    destroy("LLL");

    // Then: 破棄したルームの時刻は消え、ほかのルームの歯止めは残る
    expect(gate.tryAccept("LLL")).toBe(true);
    expect(gate.tryAccept("MMM")).toBe(false);
  });

  it("スケジューラ・presence を持たない構成でも解放とストア削除は行う", () => {
    // Given: makeHandlers 単体（scheduler を省略できる）で組んだ場合
    const store = new InMemoryRoomStore();
    const timers = new InMemoryTimerStore();
    const rounds = new InMemoryRoundStore();
    store.put({ code: "CCC", createdAt: 0, participants: [] });
    timers.put({ code: "CCC" } as never);
    rounds.put("CCC", createRound());
    const topics = new InMemoryRoomStateStore<TopicState>();
    topics.put("CCC", INITIAL_TOPIC_STATE);
    const released: string[] = [];
    // scheduler / presence は省略できるが、**保管とお題の生成は省略できない**
    // （optional にすると本番の配線から落ちても緑のままになる。理由は destroy-room.ts）。
    const destroy = createRoomDestroyer({
      store,
      timers,
      rounds,
      topics,
      roulettes: new InMemoryRoomStateStore<RouletteState>(),
      agendas: new InMemoryRoomStateStore<AgendaState>(),
      checkins: new InMemoryRoomStateStore<CheckinState>(),
      agendaDeadlines: { clear: () => {} },
      checkinGrace: { clearRoom: () => {} },
      tracks: new InMemoryRoomStateStore<TrackState>(),
      dices: new InMemoryRoomStateStore<DiceState>(),
      votes: new InMemoryRoomStateStore<VoteState>(),
      amidas: new InMemoryRoomStateStore<AmidaState>(),
      trackAutoStop: { clearRoom: () => {} },
      roomCalls: { clearRoom: () => {} },
      takeaways: { clearRoom: () => {} },
      topicGenerator: { cancel: () => {} },
      releaseRoom: (c) => released.push(c),
    });

    // When
    destroy("CCC");

    // Then
    expect(released).toEqual(["CCC"]);
    expect(store.get("CCC")).toBeUndefined();
    expect(timers.get("CCC")).toBeUndefined();
    expect(rounds.get("CCC")).toBeUndefined();
    expect(topics.get("CCC")).toBeUndefined();
  });
});
