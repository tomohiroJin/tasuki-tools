/**
 * ルーム破棄の共通経路（Issue #79）。
 *
 * ルームが消える契機は 2 つある。**#95 S4a でこの 2 つが全部になった**（R10・D8）——
 * poker が持っていた「最後の接続が切れた瞬間に破棄する」経路（旧 FR-014）は撤去し、
 * 名簿が 1 つになったのに合わせて寿命の規則も 1 つに寄せた
 * （撤去の跡は `application/poker-handlers.ts` の `detachFromCurrentRoom` にある）。
 *
 *   1. アイドル回収 — 全員 offline のまま TTL を超えた（`room-reclaimer.ts`）
 *   2. 在室者が 0 人になる退出 — 名簿の最後の 1 人が抜けた（`command-handlers/participant-remove.ts`）
 *
 * どちらの契機でも、`store` からルームを消すだけでは足りない。自動交代の予約（`Scheduler`）・
 * 不在検知のタイマー（`PresenceManager`）・リジュームトークンとパスフレーズ（`token-store`）・
 * timer の状態（`TimerStore`）・各道具の状態と予約は、いずれも roomCode をキーにした**別々の Map** で生きている。
 * 1 つでも取りこぼすと、既に存在しないルームに対してタイマーが発火し続け、Map も解放されない。
 *
 * 契機ごとに後始末を並べ直すと、片方だけが更新されて必ずずれる。そこで後始末の
 * **順序**をこの 1 箇所に固定し、2 つの契機は同じ関数を呼ぶだけにしてある。
 * 道具ごとの**内容**は、道具ごとの組み立て（`assembly/<道具>.ts`）が {@link ToolRoomLifetime} として返す。
 * **寿命はツールごとではなくルームごとに 1 つ**である（この関数は timer 文脈に置かれているが、
 * poker ほかの道具の保管もここが解放する）。
 *
 * 順序は「発火しうるものを先に止め、最後に実体を消す」。先に `store.remove` すると、
 * 停止処理の途中でタイマーが発火したときに参照先を失ったルームを触りうる。
 * そのため**全部の道具の `stop` を済ませてから**実体を消し始める。
 * 実体（名簿と、各道具の状態）の削除はどれも同じ最後の段に置く ——
 * **これらは 1 つのルームの別の面**であり、間に別の処理を挟むと片面だけが消えた状態を
 * 外から観測されうるようになる。
 */

import type { RoomStore } from "../ports/room-store.js";
import type { TimerStore } from "../ports/timer-store.js";

/**
 * 道具 1 つぶんの、ルームの破棄で行う後始末。
 *
 * ⚠ **どちらも必須にしてある。止めるものが無い道具は、空の `stop` を明示して書く。**
 * 省略可能にすると、猶予や予約や生成を持つ道具が `stop` を書き忘れても型検査が通り、
 * 消えたルームのタイマーや子プロセスが残る。同じ理由で、下の {@link RoomDestroyerDeps} も
 * 省略できるのは、持たない構成がある `scheduler` と `presence` だけである ——
 * 省略可能にすると、本番の配線（`create-sync-server.ts`）から落ちても全テストが緑のままになる。
 */
export interface ToolRoomLifetime {
  /** そのルームについて、あとから発火しうるもの（予約・猶予・生成）を止める。 */
  stop(roomCode: string): void;
  /** そのルームの状態を捨てる。 */
  remove(roomCode: string): void;
}

export interface RoomDestroyerDeps {
  /** 名簿の実体。破棄では `remove` しか使わないため必要な分だけを要求する。 */
  store: Pick<RoomStore, "remove">;
  /** timer の状態の実体。**名簿と対で消す**（片方だけ残すと幽霊のルームができる・#95 S4a）。 */
  timers: Pick<TimerStore, "remove">;
  /** 道具の後始末の並び（本番は、道具ごとの組み立てが返したもの全部）。 */
  tools: readonly ToolRoomLifetime[];
  /** 呼びかけの連打の歯止めの時刻（#677）。破棄で捨てる（消えたルームの時刻を残さない・憲法 III）。 */
  roomCalls: { clearRoom(roomCode: string): void };
  /**
   * 持ち帰り箱（#741）。破棄で箱を捨てる（消えたルームの節を残さない・憲法 III）。
   * 入れる・外すの歯止めの鍵（ルーム:参加者）は limiter が満タンに戻ると自分で捨てるので、ここには載せない。
   */
  takeaways: { clearRoom(roomCode: string): void };
  /** 「いまどこ」の一行メモ（#941）。破棄で捨てる（消えたルームのメモを残さない・憲法 III）。 */
  roomNotes: { clearRoom(roomCode: string): void };
  /** サーバー権威タイマー。省略時は予約を持たない構成（テスト用の `makeHandlers` 単体など）。 */
  scheduler?: { clear(roomCode: string): void } | undefined;
  /** 不在検知タイマー。`makeHandlers` は `PresenceManager` を知らないため省略可能にしてある。 */
  presence?: { clearRoomTimers(roomCode: string): void } | undefined;
  /** リジュームトークンとパスフレーズの解放（`makeHandlers` の `releaseRoom`）。 */
  releaseRoom: (roomCode: string) => void;
}

/** ルームを破棄する関数を組み立てる。返す関数は何度呼んでも安全（各解放は不在なら no-op）。 */
export function createRoomDestroyer(deps: RoomDestroyerDeps): (roomCode: string) => void {
  const { store, timers, tools, roomCalls, takeaways, roomNotes, scheduler, presence, releaseRoom } = deps;

  return (roomCode: string): void => {
    scheduler?.clear(roomCode);
    for (const tool of tools) tool.stop(roomCode);
    roomCalls.clearRoom(roomCode);
    takeaways.clearRoom(roomCode);
    roomNotes.clearRoom(roomCode);
    presence?.clearRoomTimers(roomCode);
    releaseRoom(roomCode);
    store.remove(roomCode);
    timers.remove(roomCode);
    for (const tool of tools) tool.remove(roomCode);
  };
}
