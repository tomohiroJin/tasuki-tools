/**
 * メモ（`?tool=memo`）のメッセージ層（#956・`docs/adr/0045`）。
 *
 * **メモへ書けるのはここだけである。** コマンドはハブ・他のツールのスキーマに含めず、この接続の境界
 * （`MemoCommandSchema`）にだけ置く。参加・復帰は `join-tool-room.ts` を通し、ルームは作らない。境界の検め・参加・
 * ハブの言葉の拒否の流れは、道具に共通の骨組み（`tool-message-handler.ts`）が持つ。
 *
 * - 書いた人は名簿から接続 ID で引く（wire から受けない）。**足した時点の表示名の写し**を持つ
 * - 時刻はサーバーの**壁時計**（`deps.clock`）。端末の時計は使わない
 * - **足す・直す・消す・戻す・動かす・並べ直す・直前の並びに戻すコマンドには、どの結果でも、送り主にだけ `memo.ack { seq, outcome }` を
 *   1 つ返す**（足せた返事は、足した 1 件の `id` も持つ。断った理由も同じ形。画面は届いた中身から返事を推論しない・
 *   `docs/guides/architecture.md` の #784）。通ったときは、一覧を配ったあとに返す。何も変わらない操作も成功で、一覧は配らない
 * - **動かした・並べ直した・戻したときは、送り主でないメモの接続へ `memo.notice`（名前と操作）を 1 つ送る**（一覧の後）。
 *   画面は並びの差から「だれが」を推し量らない（#784）。参加者 ID は載せない
 * - **消した 1 件の控えは、期限（`memo-core` の `REMOVED_TTL_MS`）を単調時計で測る。** 過ぎた控えは、そのルームの次の操作で捨てる
 * - 編集中の知らせ（`memo.editing`）には返事を返さない。印は「参加者 → 1 件」で、保存・消す・終える・接続が居なくなるで下りる
 * - 連打の歯止めは、ルームと参加者ごとのトークンバケツ（設計 §2 の 12）。容量 {@link MEMO_ADD_CAPACITY}・補充
 *   {@link MEMO_ADD_REFILL_INTERVAL_MS} に 1 件。話しながら次々に足す使い方（2 秒に 1 件が続く）は、補充の半分の速さなので
 *   当たらない。止まっていた後の書きためは 10 件まで続けて送れる。判定 → 操作 → **成功したときだけ消費**
 * - 直す・消す・戻す・動かす・並べ直すと直し始めの知らせは、**足すのとは別の 1 つの枠**（容量 {@link MEMO_CHANGE_CAPACITY}・補充
 *   {@link MEMO_CHANGE_REFILL_INTERVAL_MS} に 1 回）。「終えた」の知らせには掛けない（断ると印が残り続ける。始めが枠の内なら、終わりも高が知れる）
 * - **お題の話題との合成はここで行う**（PR 4・`docs/adr/0045` 決定 6）。いまのお題の一覧に無い `topicId` を、
 *   **足す時だけ**ルーム全体として扱う（書いた字を失わせない）。動かすのは断り、並べ直しは何も変えない
 *   （押した人の見ていないルーム全体を並べ替えない）。一覧から話題が消えた分は、お題が配られるたびに {@link MemoHandlers.topicsChanged} が
 *   ルーム全体へ移し、件数だけの `memo.released` を送る。参加の時は、お題を一覧より先に本人へ送る（お題は変わった時にしか配られない）
 * - **ログを書かない。** キーワード・内容・表示名は利用者の入力で、ログへ出さない（`docs/adr/0012`）
 */
import { connectionsIn, findParticipantByConnId, type Room } from "@tasuki/room-core";
import type { RateLimiter } from "@tasuki/rate-limit";
import {
  addMemo,
  editMemo,
  INITIAL_MEMO_STATE,
  memoErrorMessageFor,
  moveMemo,
  pruneRemoved,
  releaseTopics,
  removeMemo,
  restoreMemo,
  sortMemos,
  unsortMemos,
  visibleItems,
  sameShape,
  MemoCommandSchema,
  type MemoCommand,
  type MemoErrorCode,
  type MemoError,
  type MemoNotice,
  type MemoRejectedOutcome,
  type MemoState,
} from "@tasuki/memo-core";
import { ok, type Result } from "neverthrow";
import type { TopicState } from "@tasuki/topic-core";
import type { TopicBroadcaster } from "./topic-broadcast.js";
import type { MemoServerMsg } from "../ports/memo-server-msg.js";
import type { RoomStateStore } from "../ports/room-state-store.js";
import type { JoinRoomDeps } from "./join-room.js";
import type { SaveRosterDeps } from "./save-roster.js";
import type { MemoBroadcaster } from "./memo-broadcast.js";
import { clearEditingOf, NO_EDITORS, pruneEditors, startEditing, stopEditing, type MemoEditors } from "./memo-editing.js";
import type { ToolBroadcaster } from "./tool-broadcast.js";
import { findRoomByToolConnection } from "./room-lookup.js";
import { makeToolMessageHandler } from "./tool-message-handler.js";
import { TOOL_MEMO } from "./tool-id.js";

export const MEMO_ADD_CAPACITY = 10;
export const MEMO_ADD_REFILL_INTERVAL_MS = 1_000;
export const MEMO_CHANGE_CAPACITY = 20;
export const MEMO_CHANGE_REFILL_INTERVAL_MS = 1_000;

export interface MemoHandlerDeps extends JoinRoomDeps, SaveRosterDeps {
  memos: RoomStateStore<MemoState>;
  broadcaster: MemoBroadcaster;
  send: (connId: string, msg: MemoServerMsg) => void;
  /** 足すコマンドの枠。参加の総当たり用の `RateLimiter` とは別のインスタンスを渡す（枠を食い合わない） */
  addLimiter: Pick<RateLimiter, "shouldReject" | "consume">;
  /** 直す・消す・戻す・直し始めの知らせの枠。足す枠とは別のインスタンス */
  changeLimiter: Pick<RateLimiter, "shouldReject" | "consume">;
  editors: RoomStateStore<MemoEditors>;
  editingBroadcaster: ToolBroadcaster;
  /** お題の一覧（読むだけ。書くのはお題の道具と投票） */
  topics: Pick<RoomStateStore<TopicState>, "get">;
  /** 参加した接続へお題（一覧を含む）を 1 通送る口 */
  topicBroadcaster: Pick<TopicBroadcaster, "sendCurrent">;
}

export interface MemoHandlers {
  /** メモの接続から届いた生テキストを捌く。**境界の検証はここで行う**（原則 IV）。 */
  handleMessage(connId: string, raw: string): Promise<void>;
  /** 名簿が配られた後に呼ぶ。居なくなった接続の印を下ろし、印があれば配り直す（表示名の変化も載る） */
  rosterChanged(roomCode: string): void;
  /** お題の状態が配られた後に呼ぶ。消えた話題の 1 件をルーム全体へ移し、変わった時だけ保管して配る */
  topicsChanged(roomCode: string): void;
}

/** 足す以外の返事の種類 */
const DONE_OUTCOME = {
  "memo.edit": "saved",
  "memo.remove": "removed",
  "memo.restore": "restored",
  "memo.move": "moved",
  "memo.sort": "sorted",
  "memo.unsort": "unsorted",
} as const;

type ItemCommand = Exclude<MemoCommand, { command: "memo.editing" }>;

/** ほかの人へ知らせる操作（それ以外は null） */
function noticeOf(cmd: ItemCommand): MemoNotice["action"] | null {
  if (cmd.command === "memo.move") return "move";
  if (cmd.command === "memo.sort") return cmd.by;
  return cmd.command === "memo.unsort" ? "unsort" : null;
}

export function makeMemoHandlers(deps: MemoHandlerDeps): MemoHandlers {
  const { memos, broadcaster, editors, editingBroadcaster, send, addLimiter, changeLimiter, clock, monotonicClock } = deps;
  const { topics, topicBroadcaster } = deps;

  /** いまのお題の一覧にある話題の `id` */
  const liveTopics = (roomCode: string): ReadonlySet<string> =>
    new Set(topics.get(roomCode)?.list.items.map((item) => item.id));

  /** 一覧に無い区切りは、ルーム全体にする */
  const placeOf = (roomCode: string, topicId: string | null | undefined): string | null =>
    topicId != null && liveTopics(roomCode).has(topicId) ? topicId : null;

  /** 指した区切りが、もう無い */
  const vanished = (roomCode: string, topicId: string | null): boolean =>
    topicId !== null && !liveTopics(roomCode).has(topicId);

  /** コマンドの外の失敗（境界・参加）。文言は memo-core の文言表から引く。 */
  function fail(connId: string, code: MemoErrorCode): void {
    send(connId, { type: "error", code, message: memoErrorMessageFor(code) });
  }

  const editorsOf = (roomCode: string): MemoEditors => editors.get(roomCode) ?? NO_EDITORS;

  /** 変わった時だけ、保管して配る */
  function putEditors(roomCode: string, next: MemoEditors): void {
    if (next === editorsOf(roomCode)) return;
    editors.put(roomCode, next);
    editingBroadcaster.publish(roomCode);
  }

  /** いまの状態。**期限の過ぎた控えは、ここで捨ててから**返す */
  function currentState(roomCode: string, now: number): MemoState {
    const stored = memos.get(roomCode) ?? INITIAL_MEMO_STATE;
    const state = pruneRemoved(stored, now);
    if (state !== stored) memos.put(roomCode, state);
    return state;
  }

  function apply(
    roomCode: string,
    state: MemoState,
    cmd: ItemCommand,
    by: string,
    now: number,
  ): Result<MemoState, MemoError> {
    switch (cmd.command) {
      case "memo.add":
        return addMemo(state, {
          keyword: cmd.keyword,
          body: cmd.body,
          at: clock.now(),
          by,
          parentId: cmd.parentId ?? null,
          topicId: placeOf(roomCode, cmd.topicId),
        });
      case "memo.edit":
        return editMemo(state, { id: cmd.id, keyword: cmd.keyword, body: cmd.body });
      case "memo.remove":
        return removeMemo(state, { id: cmd.id, now });
      case "memo.restore":
        return restoreMemo(state, { id: cmd.id, now });
      case "memo.move":
        return moveMemo(state, {
          id: cmd.id,
          parentId: cmd.parentId,
          afterId: cmd.afterId,
          topicId: cmd.topicId,
        });
      case "memo.sort":
        return ok(vanished(roomCode, cmd.topicId) ? state : sortMemos(state, { by: cmd.by, topicId: cmd.topicId }));
      // 消えた区切りの控えは無い。ルーム全体の控えへ読み替えない（押した人の見ていない区切りが戻る）
      case "memo.unsort":
        return ok(unsortMemos(state, { topicId: cmd.topicId }));
    }
  }

  /** 送り主でないメモの接続へ、だれが・何をしたかを送る */
  function announce(room: Room, from: string, name: string, action: MemoNotice["action"], topicId?: string | null): void {
    for (const connId of connectionsIn(room, TOOL_MEMO)) {
      if (connId !== from) send(connId, { type: "memo.notice", name, action, ...(topicId !== undefined && { topicId }) });
    }
  }

  function handleEditing(
    roomCode: string,
    participantId: string,
    connId: string,
    itemId: string | null,
    limitKey: string,
    now: number,
  ): void {
    const state = currentState(roomCode, now);
    const current = editorsOf(roomCode);
    const stopped = (): MemoEditors => stopEditing(current, participantId, connId);
    if (itemId === null || !visibleItems(state).some((item) => item.id === itemId)) {
      putEditors(roomCode, stopped());
      return;
    }
    const next = startEditing(current, participantId, connId, itemId);
    if (next === current) return;
    // 枠が尽きたら、前の 1 件の印を残さない（もう直していないものを指し続けない）
    if (changeLimiter.shouldReject(limitKey, now)) {
      putEditors(roomCode, stopped());
      return;
    }
    changeLimiter.consume(limitKey, now);
    putEditors(roomCode, next);
  }

  function handleMemoCommand(connId: string, cmd: MemoCommand): void {
    // この接続が**メモとして**在席しているルームだけ（他のツールの接続は操作できない）。
    const room = findRoomByToolConnection(deps.store, connId, TOOL_MEMO);
    const me = room === undefined ? undefined : findParticipantByConnId(room, connId);
    const reject = (outcome: MemoRejectedOutcome): void => {
      if (cmd.command !== "memo.editing") send(connId, { type: "memo.ack", seq: cmd.seq, outcome });
    };
    if (room === undefined || me === undefined) {
      if (cmd.command === "memo.editing") fail(connId, "NOT_IN_ROOM");
      else reject("NOT_IN_ROOM");
      return;
    }

    // 鍵は IP でなくルーム + 参加者（同じ事務所の人たちが 1 つの枠を食い合わない）
    const limitKey = `${room.code}:${me.id}`;
    const now = monotonicClock.now();
    if (cmd.command === "memo.editing") {
      handleEditing(room.code, me.id, connId, cmd.id, limitKey, now);
      return;
    }
    const limiter = cmd.command === "memo.add" ? addLimiter : changeLimiter;
    if (limiter.shouldReject(limitKey, now)) {
      reject("RATE_LIMITED");
      return;
    }
    // 消えた話題への移動は、相手が無くなった時と同じ返事で断る
    if (cmd.command === "memo.move" && vanished(room.code, cmd.topicId)) {
      reject("MEMO_GONE");
      return;
    }
    const state = currentState(room.code, now);
    const result = apply(room.code, state, cmd, me.displayName, now);
    if (result.isErr()) {
      reject(result.error.code);
      return;
    }
    limiter.consume(limitKey, now);
    // 並べ直す・戻すで並びが変わらなかった（戻すは、控えを捨てるので状態は替わりうる）
    const unchanged = (cmd.command === "memo.sort" || cmd.command === "memo.unsort") && sameShape(state, result.value);
    if (result.value !== state) {
      // 保管してから配る。**保管と配信は必ず対にする。**
      memos.put(room.code, result.value);
      broadcaster.publish(room.code);
      const action = noticeOf(cmd);
      if (action !== null && !unchanged) announce(room, connId, me.displayName, action, cmd.command === "memo.sort" || cmd.command === "memo.unsort" ? cmd.topicId : undefined);
    }
    if (cmd.command === "memo.edit") putEditors(room.code, stopEditing(editorsOf(room.code), me.id, connId, cmd.id));
    if (cmd.command === "memo.remove") putEditors(room.code, clearEditingOf(editorsOf(room.code), cmd.id));
    send(
      connId,
      cmd.command === "memo.add"
        ? // 足した 1 件には、足す前の次の番号が付く（子は末尾に入るとは限らない）
          { type: "memo.ack", seq: cmd.seq, outcome: "added", id: `m-${state.nextId}` }
        : {
            type: "memo.ack",
            seq: cmd.seq,
            // 並べ直す・戻すは、変わらなかったことを返事で伝える（画面に並びの差から推し量らせない）
            outcome: unchanged ? "unchanged" : DONE_OUTCOME[cmd.command],
          },
    );
  }

  return {
    handleMessage: makeToolMessageHandler(deps, {
      tool: TOOL_MEMO,
      commandSchema: MemoCommandSchema,
      reply: send,
      // 参加の後に、いまの一覧と編集中の印を本人へ送る。状態が無ければここで空の状態を置く。
      sendCurrent: (connId, roomCode) => {
        // お題を先に送る（区切りが分かってから一覧を受け取る）
        topicBroadcaster.sendCurrent(connId, roomCode);
        broadcaster.sendCurrent(connId, roomCode);
        editingBroadcaster.sendCurrent(connId, roomCode);
      },
      fail,
      handleCommand: handleMemoCommand,
    }),
    topicsChanged(roomCode) {
      const room = deps.store.get(roomCode);
      const stored = memos.get(roomCode);
      if (room === undefined || stored === undefined) return;
      const live = liveTopics(roomCode);
      const next = releaseTopics(stored, live);
      if (next === stored) return;
      memos.put(roomCode, next);
      broadcaster.publish(roomCode);
      const count = visibleItems(stored).filter((item) => item.topicId !== null && !live.has(item.topicId)).length;
      if (count === 0) return;
      for (const connId of connectionsIn(room, TOOL_MEMO)) send(connId, { type: "memo.released", count });
    },
    rosterChanged(roomCode) {
      const current = editorsOf(roomCode);
      const room = deps.store.get(roomCode);
      if (room === undefined || current.size === 0) return;
      const next = pruneEditors(current, room);
      if (next !== current) editors.put(roomCode, next);
      editingBroadcaster.publish(roomCode);
    },
  };
}
