/**
 * チェックインの、切断による自動公開の猶予（#406・`docs/adr/0028`）。
 *
 * 予約の表と、回ごとの在席の記録を持つ。開く遷移はすべて `finish` を通す
 * （呼ぶのは `checkin-handlers.ts` のコマンドの後と、名簿の変化の後）。
 * **ログを書かない**（表示名・札は利用者の入力）。
 */
import { isPresentIn, type Room } from "@tasuki/room-core";
import { applyAutoReveal, playersOf, prune, recordRevealedNames, type CheckinState } from "@tasuki/checkin-core";
import type { RoomStore } from "../ports/room-store.js";
import type { RoomStateStore } from "../ports/room-state-store.js";
import type { TimerPort } from "../ports/timer-port.js";
import { seatsOf, type CheckinBroadcaster } from "./checkin-broadcast.js";
import { TOOL_CHECKIN } from "./tool-id.js";

/**
 * 切断による自動公開の猶予（ADR 0028）。まだの人が切断しただけで開けるようになったときは、この時間だけ待って
 * 測り直す。再読み込み・瞬断で匿名の回が開くと、戻った人には山 1 枚で残った人の札が分かるため。
 */
export const CHECKIN_DISCONNECT_REVEAL_GRACE_MS = 10 * 1000;

/** 名簿に居る人の ID */
export const idsOf = (room: Room): Set<string> => new Set(room.participants.map((p) => p.id));

export interface CheckinRevealGraceDeps<H = unknown> {
  store: Pick<RoomStore, "get">;
  checkins: RoomStateStore<CheckinState>;
  broadcaster: Pick<CheckinBroadcaster, "publish">;
  /** 猶予のタイマー。既定は setTimeout。試験は偽物を渡して時間を手で進める */
  timer?: TimerPort<H> | undefined;
  /** 猶予の長さ。既定は {@link CHECKIN_DISCONNECT_REVEAL_GRACE_MS}。実 WS の試験が設定で縮める */
  graceMs?: number | undefined;
}

const DEFAULT_GRACE_TIMER: TimerPort<ReturnType<typeof setTimeout>> = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (h) => clearTimeout(h),
};

/** 回の中で一度でもチェックインに在席した人（回の番号ごと）。切断と退出を見分けるのに使う */
interface SeenInRound {
  seq: number;
  ids: Set<string>;
}

export interface CheckinRevealGrace {
  /** 開けるなら開く（切断だけが理由なら猶予を置く）。保管と配信は呼び出し側が行う */
  finish(room: Room, state: CheckinState, restartGrace: boolean): CheckinState;
  /** ルームの破棄で、そのルームの猶予のタイマーと記録を解放する */
  clearRoom(roomCode: string): void;
  /** シャットダウンで全ルームの猶予のタイマーを解放する */
  clearAll(): void;
}

export function makeCheckinRevealGrace<H = unknown>(deps: CheckinRevealGraceDeps<H>): CheckinRevealGrace {
  // 既定のタイマーとテストの偽物はハンドルの型が違うので、型ごと分けて 1 つの組み立てへ渡す（`as` で揃えない）
  const { timer, ...rest } = deps;
  return timer === undefined ? buildCheckinRevealGrace(rest, DEFAULT_GRACE_TIMER) : buildCheckinRevealGrace(rest, timer);
}

function buildCheckinRevealGrace<H>(deps: Omit<CheckinRevealGraceDeps, "timer">, graceTimer: TimerPort<H>): CheckinRevealGrace {
  const { checkins, broadcaster } = deps;

  const graceMs = deps.graceMs ?? CHECKIN_DISCONNECT_REVEAL_GRACE_MS;
  /** 猶予のタイマー。ルームごとに 1 本 */
  const graceHandles = new Map<string, { handle: H }>(); // 箱に入れる（`H` が `undefined` を含んでも「有る」を見分ける）
  const seenInRound = new Map<string, SeenInRound>();

  function clearGrace(roomCode: string): void {
    const held = graceHandles.get(roomCode);
    if (held === undefined) return;
    graceTimer.clear(held.handle);
    graceHandles.delete(roomCode);
  }

  /** 猶予を張る。`restart` なら張り直す（名簿がまた変わった＝別の人が切れたかもしれない） */
  function armGrace(roomCode: string, restart: boolean): void {
    if (graceHandles.has(roomCode) && !restart) return;
    clearGrace(roomCode);
    graceHandles.set(
      roomCode,
      {
        handle: graceTimer.set(() => {
          graceHandles.delete(roomCode);
          graceExpired(roomCode);
        }, graceMs),
      },
    );
  }

  /** 猶予が切れた: その時点の在席で測り直す（戻っていなければ、残った人で開く） */
  function graceExpired(roomCode: string): void {
    const room = deps.store.get(roomCode);
    const state = checkins.get(roomCode);
    if (room === undefined || state === undefined) return;
    const seats = seatsOf(room);
    const pruned = prune(state, idsOf(room));
    const next = recordRevealedNames(applyAutoReveal(pruned, playersOf(pruned, seats)), seats);
    if (next === state) return;
    checkins.put(roomCode, next);
    broadcaster.publish(roomCode);
  }

  /**
   * この回でチェックインに在席したことがあり、名簿に居るのに、いま在席していない人（切断・ハブへの移動）。
   * 回が替わったら数え直す（前の回で去った人で、次の回を毎回待たせない）。名簿から外れた人（退出）は入らない。
   */
  function absentPlayers(room: Room, state: CheckinState, present: readonly string[]): string[] {
    const seq = state.round?.seq ?? 0;
    const prev = seenInRound.get(room.code);
    const ids = prev !== undefined && prev.seq === seq ? prev.ids : new Set<string>();
    const roster = idsOf(room);
    for (const id of ids) if (!roster.has(id)) ids.delete(id);
    for (const p of room.participants) if (isPresentIn(p, TOOL_CHECKIN)) ids.add(p.id);
    seenInRound.set(room.code, { seq, ids });
    const presentSet = new Set(present);
    return [...ids].filter((id) => !presentSet.has(id));
  }

  /**
   * 全員が出していれば開き、開いた回には札を持つ人の名前を写す（後で名簿から外れても山の names が変わらない）。
   * 開く遷移はすべてここを通す（コマンドの後と名簿の変化の後）。
   *
   * **切断しただけの人が居なければ開けない場合は、すぐには開かず猶予を置く**（ADR 0028）。在席の札を出す人では
   * 開けるが、切断・ハブへ移っただけの人を数えると開けないとき。猶予の間に戻れば開かない。退出は待たない。
   * `restartGrace` は名簿の変化のとき true（新しく切れた人の分も待つ）。
   */
  function finish(room: Room, state: CheckinState, restartGrace: boolean): CheckinState {
    const seats = seatsOf(room);
    const present = playersOf(state, seats);
    const absent = absentPlayers(room, state, present);
    const opened = applyAutoReveal(state, present);
    const opensOnlyByAbsence =
      opened !== state && absent.length > 0 && applyAutoReveal(state, [...present, ...absent]) === state;
    if (opensOnlyByAbsence) {
      armGrace(room.code, restartGrace);
      return state;
    }
    clearGrace(room.code);
    return recordRevealedNames(opened, seats);
  }

  return {
    finish,

    clearRoom(roomCode: string): void {
      clearGrace(roomCode);
      seenInRound.delete(roomCode);
    },

    clearAll(): void {
      for (const roomCode of [...graceHandles.keys()]) clearGrace(roomCode);
      seenInRound.clear();
    },
  };
}
