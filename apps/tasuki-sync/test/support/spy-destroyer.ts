/**
 * spyDestroyer — 後始末の呼び出しを記録するルーム破棄経路（Issue #79）
 *
 * `server.ts` が本番で組み立てるのと同じ `createRoomDestroyer` に、記録だけを行う
 * スケジューラ・お題の生成・presence・トークン解放を差した破棄経路を返す。
 * ストア（名簿と、各ツール・お題の状態・#95 S4a・#91）だけは本物を渡すので、
 * 「後始末が全部呼ばれたか」と「ルームが実際に消えたか」を同じ 1 つの経路で観測できる。
 *
 * 記録は `"scheduler.clear:CODE"` のような文字列にする。**順序も含めて**
 * `toEqual` で固定したいので、呼ばれた種類と対象コードを 1 本の並びで持つ。
 *
 * このヘルパ自身の挙動（記録の書式と並び）は `test/destroy-room.test.ts` が
 * `createRoomDestroyer` の検証として直接固定しているため、専用のテストは置かない
 * （同じ内容を 2 箇所で書くことになるため）。
 */

import { createRoomDestroyer } from "../../src/application/destroy-room.js";
import { InMemoryRoundStore } from "../../src/adapters/poker-in-memory-round-store.js";
import { InMemoryTopicStore } from "../../src/adapters/in-memory-topic-store.js";
import type { TopicStore } from "../../src/ports/topic-store.js";
import { InMemoryRouletteStore } from "../../src/adapters/in-memory-roulette-store.js";
import type { RouletteStore } from "../../src/ports/roulette-store.js";
import { InMemoryAgendaStore } from "../../src/adapters/in-memory-agenda-store.js";
import type { AgendaStore } from "../../src/ports/agenda-store.js";
import { InMemoryCheckinStore } from "../../src/adapters/in-memory-checkin-store.js";
import { InMemoryTrackStore } from "../../src/adapters/in-memory-track-store.js";
import type { TrackStore } from "../../src/ports/track-store.js";
import { InMemoryDiceStore } from "../../src/adapters/in-memory-dice-store.js";
import { InMemoryVoteStore } from "../../src/adapters/in-memory-vote-store.js";
import type { VoteStore } from "../../src/ports/vote-store.js";
import type { DiceStore } from "../../src/ports/dice-store.js";
import { InMemoryAmidaStore } from "../../src/adapters/in-memory-amida-store.js";
import type { AmidaStore } from "../../src/ports/amida-store.js";
import { InMemoryTakeawayStore } from "../../src/adapters/in-memory-takeaway-store.js";
import type { TakeawayStore } from "../../src/ports/takeaway-store.js";
import type { CheckinStore } from "../../src/ports/checkin-store.js";
import type { InMemoryRoomStore } from "../../src/adapters/in-memory-room-store.js";
import type { InMemoryTimerStore } from "../../src/adapters/in-memory-timer-store.js";

export interface SpyDestroyer {
  /** ルームを破棄する（`createRoomDestroyer` の戻り値そのもの）。 */
  destroy: (roomCode: string) => void;
  /** 呼ばれた後始末の並び（`"種類:ルームコード"`）。 */
  calls: string[];
}

/**
 * @param rounds poker のラウンドの保管。**timer だけを見るテストは省略してよい**
 *   （その場合ここが空の実体を用意する）。ラウンドが消えたことまで見たいテストは、
 *   自分が `put` した同じインスタンスを渡すこと —— 渡さなければ最初から空なので、
 *   「消えた」の判定は常に緑になる。
 * @param topics お題の状態の保管（#91）。`rounds` と同じく省略してよい。お題の状態が
 *   消えたことまで見たいテストは、自分が `put` した同じインスタンスを渡すこと ——
 *   渡さなければ最初から空なので、「消えた」の判定は常に緑になる。
 * @param roulettes ルーレットの状態の保管（#94）。`topics` と同じく省略してよい。
 * @param agendas 進行タイマーの状態の保管（#429）。`roulettes` と同じく省略してよい。
 * @param checkins チェックインの状態の保管（#406）。`agendas` と同じく省略してよい。
 * @param tracks うちわけの状態の保管（#476）。`checkins` と同じく省略してよい。
 * @param dices ダイスの状態の保管（#725）。`tracks` と同じく省略してよい。
 * @param takeaways 持ち帰り箱の保管（#741）。`dices` と同じく省略してよい（破棄の後に消えたことを見るなら同じインスタンスを渡す）。
 * @param votes 投票の状態の保管（#573）。`dices` と同じく省略してよい。
 * @param amidas あみだくじの状態の保管（#735）。`dices` と同じく省略してよい（既存の呼び出しを崩さないよう末尾に置く）。
 */
export function spyDestroyer(
  store: InMemoryRoomStore,
  timers: InMemoryTimerStore,
  rounds: InMemoryRoundStore = new InMemoryRoundStore(),
  topics: TopicStore = new InMemoryTopicStore(),
  roulettes: RouletteStore = new InMemoryRouletteStore(),
  agendas: AgendaStore = new InMemoryAgendaStore(),
  checkins: CheckinStore = new InMemoryCheckinStore(),
  tracks: TrackStore = new InMemoryTrackStore(),
  dices: DiceStore = new InMemoryDiceStore(),
  takeaways: TakeawayStore = new InMemoryTakeawayStore(),
  votes: VoteStore = new InMemoryVoteStore(),
  amidas: AmidaStore = new InMemoryAmidaStore(),
): SpyDestroyer {
  const calls: string[] = [];
  const destroy = createRoomDestroyer({
    store,
    timers,
    rounds,
    topics,
    roulettes,
    agendas,
    checkins,
    tracks,
    dices,
    votes,
    amidas,
    agendaDeadlines: { clear: (c) => calls.push(`agendaDeadlines.clear:${c}`) },
    checkinGrace: { clearRoom: (c) => calls.push(`checkinGrace.clearRoom:${c}`) },
    trackAutoStop: { clearRoom: (c) => calls.push(`trackAutoStop.clearRoom:${c}`) },
    roomCalls: { clearRoom: (c) => calls.push(`roomCalls.clearRoom:${c}`) },
    takeaways: {
      clearRoom: (c) => {
        calls.push(`takeaways.clearRoom:${c}`);
        takeaways.remove(c);
      },
    },
    scheduler: { clear: (c) => calls.push(`scheduler.clear:${c}`) },
    topicGenerator: { cancel: (c) => calls.push(`topicGenerator.cancel:${c}`) },
    presence: { clearRoomTimers: (c) => calls.push(`presence.clearRoomTimers:${c}`) },
    releaseRoom: (c) => calls.push(`releaseRoom:${c}`),
  });
  return { destroy, calls };
}
