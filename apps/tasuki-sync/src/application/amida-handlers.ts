/**
 * あみだくじ（`?tool=amida`）のメッセージ層（#735）。
 *
 * **あみだを動かせるのはここだけである。** コマンドはハブ・他のツールのスキーマに含めず、この接続の境界
 * （`AmidaCommandSchema`）にだけ置く。参加・復帰は `join-tool-room.ts` を通す（`dice-handlers.ts` と同じ骨）。
 * ルームは作らない（`room.create` は拒む）。境界の検め・参加・ハブの言葉の拒否の流れは、道具に共通の骨組み
 * （`tool-message-handler.ts`）が持つ。
 *
 * - 参加者 ID・表示名は**名簿から接続 ID で引く**（wire から受けない）。始めた人・割り振る人の名前は始めた時点の表示名の写し
 * - 割り振る人に選べるのは「そのルームで、あみだの接続を 1 本以上持つ参加者」（`amida-broadcast.ts` の `presentOf`。配る一覧と同じもの）
 * - **乱数の権威はサーバー**。横線（始める時）・下の位置と行き先の対応（全部の縦線が埋まった時）・ランダムに当てはめるの乱数はここで `deps.random` から引く
 * - 開く・入れ替える時刻と、配るときの経過は**同じ単調時計**から取る（`amida-broadcast.ts` も同じ時計を受ける）。
 *   ここで読む時刻は**整数の ms に切り捨てる**（開いた時刻を整数で持つ。配る経過も投影が整数へ切り捨てる）
 * - **用意（行き先・割り振る人・伏せる）はサーバーの状態に持ち、全員で共有する**（#784）。`amida.draft` は用意を丸ごと置き換える
 *   （後に書いた人が勝つ）。`amida.start { rev }` は版が合うときだけ共有の用意から始める。割り振る人は**始めた時点の
 *   「あみだを開いている人」から外した人を引いた集まり**（wire から受けない）
 * - **ゲスト（ルームにいない人・#786）は用意に載せる。** 名前は表示名の規約（`applyDisplayNameRule`）で正規化して保存し、
 *   名簿の全参加者（在室を問わない）・前に並ぶゲストと同じ名前は、参加の重複拒否と同じ関数（`conflictsWithExisting`）で拒む。
 *   規約は roulette のゲスト（`roulette-handlers.ts`）と同じ。始めるときは、割り振る人にゲストが加わり、`start` に現在の時刻を渡す
 * - **回が進んでいる間の `amida.draft` は、何も変えず・失敗も返さず捨てる**（始めた瞬間に、ほかの人の打ちかけが後追いで届くのは普通に起きる）
 * - 連打の歯止めは**始めるコマンドと用意の書き換え**に、別々の枠を掛けるルームと参加者ごとのトークンバケツ（設計 §4.8。容量
 *   {@link AMIDA_START_CAPACITY}・補充 {@link AMIDA_START_REFILL_INTERVAL_MS} に 1 回。鍵は `ルームコード:参加者 ID`）。
 *   選ぶ・外す・入れ替えるは 1 回で 1 本しか動かないので、状態の検めで足りる。dice の振るコマンドの枠と同じ形で、
 *   別のインスタンスを `assembly/amida.ts` が作って渡す。判定 → 始める → **成功したときだけ**消費
 *   （`AMIDA_ALREADY_PICKING` などで拒まれた始めるは枠を減らさない）
 * - **ログを書かない。** 表示名・行き先の名前は利用者の入力で、ログへ出さない
 */
import { conflictsWithExisting, findParticipantByConnId, type Room } from "@tasuki/room-core";
import { err, ok, type Result } from "neverthrow";
import type { RateLimiter } from "@tasuki/rate-limit";
import {
  amidaErrorMessageFor,
  AmidaCommandSchema,
  checkGuestNames,
  claim,
  fill,
  INITIAL_AMIDA_STATE,
  reset,
  setDraft,
  start,
  swap,
  unclaim,
  type AmidaCommand,
  type AmidaDomainErrorCode,
  type AmidaError,
  type AmidaErrorCode,
  type AmidaState,
  type DrawContext,
  type Person,
} from "@tasuki/amida-core";
import { applyDisplayNameRule } from "./display-name-rule.js";
import type { AmidaServerMsg } from "../ports/amida-server-msg.js";
import type { AmidaStore } from "../ports/amida-store.js";
import type { MonotonicClock } from "../ports/monotonic-clock.js";
import type { RandomSource } from "../ports/random-source.js";
import { presentOf, type AmidaBroadcaster } from "./amida-broadcast.js";
import type { JoinRoomDeps } from "./join-room.js";
import type { SaveRosterDeps } from "./save-roster.js";
import { findRoomByToolConnection } from "./room-lookup.js";
import { makeToolMessageHandler } from "./tool-message-handler.js";
import { TOOL_AMIDA } from "./tool-id.js";

/**
 * 始めるコマンドの枠（設計 §4.8）。ルームと参加者ごとのトークンバケツで、容量 5・補充は 10 秒に 1 回。
 * 始めるのは会の中で数回の操作なので、続けて 5 回（やり直しを挟む）までは止めず、それを超える連打を抑える。
 * 環境変数は増やさず定数にする（`dice-handlers.ts` の `DICE_ROLL_*` と同じ置き方）。
 */
export const AMIDA_START_CAPACITY = 5;
export const AMIDA_START_REFILL_INTERVAL_MS = 10_000;

/**
 * 用意の書き換えの枠（設計 §7）。ルームと参加者ごとのトークンバケツで、容量 30・補充は 100ms に 1 回（毎秒 10 回）。
 * 書き換えのたびに、あみだを開いている全員へ全体のフレームを配るので、1 人の連打が配信の量になるのを抑える。
 * 画面は名前を 250ms ごとにしか送らないので、ふつうに打つ・押す限り当たらない。始めるの枠とは別のインスタンスを使う。
 */
export const AMIDA_DRAFT_CAPACITY = 30;
export const AMIDA_DRAFT_REFILL_INTERVAL_MS = 100;

/** 始めるコマンドの枠。参加の総当たり用・ダイスの振りの `RateLimiter` とは別のインスタンスを渡す（枠を食い合わない） */
export type AmidaStartLimiter = Pick<RateLimiter, "shouldReject" | "consume">;

/** 用意の書き換えの枠。始めるの枠とも別のインスタンス */
export type AmidaDraftLimiter = Pick<RateLimiter, "shouldReject" | "consume">;

export interface AmidaHandlerDeps extends JoinRoomDeps, SaveRosterDeps {
  startLimiter: AmidaStartLimiter;
  draftLimiter: AmidaDraftLimiter;
  amidas: AmidaStore;
  broadcaster: AmidaBroadcaster;
  send: (connId: string, msg: AmidaServerMsg) => void;
  /** 単調時計。**`JoinRoomDeps.clock`（壁時計）とは別物**。配信側（`AmidaBroadcaster`）と同じものを渡す */
  monotonicClock: MonotonicClock;
  random: Pick<RandomSource, "randomInt">;
}

export interface AmidaHandlers {
  /** あみだの接続から届いた生テキストを捌く。**境界の検証はここで行う**（原則 IV）。 */
  handleMessage(connId: string, raw: string): Promise<void>;
}

export function makeAmidaHandlers(deps: AmidaHandlerDeps): AmidaHandlers {
  const { amidas, broadcaster, send, monotonicClock, random, startLimiter, draftLimiter } = deps;

  /** コマンドの失敗。文言は amida-core の文言表から引く。 */
  function fail(connId: string, code: AmidaErrorCode): void {
    send(connId, { type: "error", code, message: amidaErrorMessageFor(code) });
  }

  function failDomain(connId: string, code: AmidaDomainErrorCode): void {
    // 乱数源の契約違反は利用者の操作では起きない。内部の誤りとして返す（乱数の故障の語は見せない。dice・checkin と同じ）。
    fail(connId, code === "AMIDA_INVALID_RANDOM" ? "INTERNAL_ERROR" : code);
  }

  const INVALID_GUEST_NAME = "AMIDA_INVALID_GUEST_NAME" as const;

  /**
   * 用意のゲストの名前を、表示名の規約で正規化し、名簿・ゲスト同士の同名を検める。
   * 規約に通らなければ `AMIDA_INVALID_GUEST_NAME`、同名なら `AMIDA_GUEST_NAME_TAKEN`（核の `checkGuestNames`）
   */
  function normalizedGuests(
    guests: readonly { readonly id: string; readonly name: string }[],
    room: Room,
    saved: readonly { readonly id: string; readonly name: string }[],
  ): Result<{ id: string; name: string }[], AmidaError> {
    const normalized: { id: string; name: string }[] = [];
    for (const guest of guests) {
      const applied = applyDisplayNameRule(guest.name);
      // 文言は `amida-core` の表にある（`fail` の他の AMIDA_* と同じく、リテラルを `code:` に置かない。timer-core の走査の対象外）
      if (applied.isErr()) return err({ code: INVALID_GUEST_NAME });
      normalized.push({ id: guest.id, name: applied.value });
    }
    // 同名の検めは「今の用意に無いゲスト」だけに当てる（同じ ID・同じ名前が保存済みのものは照らし直さない）。
    // 保存後に同名の人が入室しても、用意の書き換えが拒まれ続けないようにする（#786 のレビュー）。
    // 保存済みのゲストは、新しいゲストの同名を見る名簿の側に加える
    const isSaved = (g: { id: string; name: string }) => saved.some((s) => s.id === g.id && s.name === g.name);
    const kept = normalized.filter(isSaved);
    const added = normalized.filter((g) => !isSaved(g));
    const taken = checkGuestNames(
      added,
      [...room.participants.map((p) => ({ id: p.id, name: p.displayName })), ...kept],
      conflictsWithExisting,
    );
    return taken === null ? ok(normalized) : err(taken);
  }

  /** コマンドを状態へ当てる。`me` は名簿から接続 ID で引いた送り主 */
  function apply(
    base: AmidaState,
    cmd: AmidaCommand,
    me: Person,
    room: Room,
    nowMs: number,
  ) {
    const draw: DrawContext = { random: { randomInt: (n) => random.randomInt(n) }, nowMs };
    switch (cmd.command) {
      case "amida.draft": {
        const guests = normalizedGuests(cmd.guests, room, base.draft.guests);
        if (guests.isErr()) return err(guests.error);
        return setDraft(
          base,
          { rows: cmd.rows, excluded: cmd.excluded, guests: guests.value, hidden: cmd.hidden },
          me,
          room.participants.map((p) => p.id),
        );
      }
      case "amida.start":
        return start(base, { rev: cmd.rev, members: cmd.members }, { by: me, present: presentOf(room), random: draw.random, nowMs });
      case "amida.claim":
        return claim(base, cmd.line, me.id, draw);
      case "amida.unclaim":
        return unclaim(base, cmd.line, me.id);
      case "amida.fill":
        return fill(base, draw);
      case "amida.swap":
        return swap(base, cmd.a, cmd.b, nowMs);
      case "amida.reset":
        return reset(base);
    }
  }

  function handleAmidaCommand(connId: string, cmd: AmidaCommand): void {
    // この接続が**あみだとして**在席しているルームだけ（他のツールの接続は操作できない）。
    const room = findRoomByToolConnection(deps.store, connId, TOOL_AMIDA);
    const participant = room === undefined ? undefined : findParticipantByConnId(room, connId);
    if (room === undefined || participant === undefined) {
      fail(connId, "NOT_IN_ROOM");
      return;
    }
    const me: Person = { id: participant.id, name: participant.displayName };
    const base = amidas.get(room.code) ?? INITIAL_AMIDA_STATE;
    const nowMs = Math.floor(monotonicClock.now());

    // 始めるコマンドだけに枠を掛ける。鍵は IP でなくルーム + 参加者（同じ事務所の人たちが 1 つの枠を食い合わない）。
    // **判定 → 始める → 成功したときだけ消費**の順。
    const limitKey = `${room.code}:${me.id}`;
    if (cmd.command === "amida.start" && startLimiter.shouldReject(limitKey, nowMs)) {
      fail(connId, "RATE_LIMITED");
      return;
    }
    // 用意の書き換えには、どの結果でも、送った人へ同じ通し番号の返事を 1 つ返す（画面は返事待ちを番号で下ろす）
    const ack = (outcome: "applied" | "unchanged" | "rejected"): void => {
      if (cmd.command === "amida.draft") send(connId, { type: "amida.ack", seq: cmd.seq, outcome });
    };
    if (cmd.command === "amida.draft") {
      // 回が進んでいる間の書き換えは、何も変えず・失敗も返さず捨てる（枠も使わない）。返事（rejected）だけ返す。
      // 回が始まると画面の用意の欄（`SetupPanel`）は外れるので、遅れて届いた書き換えへ失敗を返すと、回の画面に誤りの帯が出てしまう
      if (base.round !== null) {
        ack("rejected");
        return;
      }
      // 枠に当たったら捨てる。本人には書き換え専用の失敗（`AMIDA_DRAFT_RATE_LIMITED`。始めるの `RATE_LIMITED` と分ける）を返し、いまの状態も 1 通送り直す（画面がサーバーの値に戻る）
      if (draftLimiter.shouldReject(limitKey, nowMs)) {
        fail(connId, "AMIDA_DRAFT_RATE_LIMITED");
        broadcaster.sendCurrent(connId, room.code);
        ack("rejected");
        return;
      }
    }
    const result = apply(base, cmd, me, room, nowMs);
    if (result.isErr()) {
      failDomain(connId, result.error.code);
      ack("rejected");
      return;
    }
    if (cmd.command === "amida.draft") {
      // 同じ中身の書き換えは何も変わらない（同じ参照）。保管も配信もしない・枠も使わない。返事（unchanged）だけ返す
      if (result.value === base) {
        ack("unchanged");
        return;
      }
      draftLimiter.consume(limitKey, nowMs);
    }
    if (cmd.command === "amida.start") startLimiter.consume(limitKey, nowMs);
    // 保管してから配る。**保管と配信は必ず対にする。**
    amidas.put(room.code, result.value);
    broadcaster.publish(room.code);
    ack("applied");
  }

  return {
    // 境界の検め・`room.join`・ほかのハブの言葉の拒否は、道具に共通の骨組みが持つ（`tool-message-handler.ts`）。
    handleMessage: makeToolMessageHandler(deps, {
      tool: TOOL_AMIDA,
      commandSchema: AmidaCommandSchema,
      reply: send,
      // 参加の後に、いまの状態を本人へ 1 通。状態が無ければここで既定の状態を置く。
      sendCurrent: (connId, roomCode) => broadcaster.sendCurrent(connId, roomCode),
      fail,
      handleCommand: handleAmidaCommand,
    }),
  };
}
