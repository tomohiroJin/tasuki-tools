/**
 * お題ツール（`?tool=topic`）のメッセージ層（#91・spec §5.3）。
 *
 * **お題を変えられるのはここだけである**（spec T4。例外は、締め切った投票の順と票数を一覧へ戻す `apply-vote-order.ts` の 1 つ・`docs/adr/0021` の追記）。お題のコマンドはハブ・timer・poker の
 * スキーマに含めず、この接続の境界（`TopicCommandSchema`）にだけ置く。共通の処理
 * （`handlers.ts` の `handleRoomCommand`）にツール別の可否判定を戻さない。
 *
 * ## ルームへの入り方はハブと共有する
 *
 * 参加・復帰は `join-room.ts`（レート制限・合言葉の関門・復帰）を通し、表示名は
 * `display-name-rule.ts` を通す。**ここに写しを書かない**（`hub-handlers.ts` の冒頭と同じ理由 ——
 * 片方だけが直ると、合言葉を知らない人が保護ルームへ入れる）。
 * ルームは作らない（`room.create` は拒む）。ルームを作るのは玄関である。
 * 境界の検め・参加・ハブの言葉の拒否の流れは、道具に共通の骨組み（`tool-message-handler.ts`）が持つ。
 *
 * ## 守りは入室の入口と共有する
 *
 * `ai.unlock` の総当たり対策は、`room.join` と**同じゲートのインスタンス**に積算する
 * （配線が `handlers.rateLimitGate` を渡す）。このゲートを通るのは timer・ハブ・お題の入口で、
 * poker の入口は同じバケツの上に自分のゲートを持つ（`handlers.ts` の `rateLimiter` の注記）。
 * 手順は下の `handleAiUnlock` の docstring に書き下ろしてある。
 *
 * ## お題のタイトル・本文をログへ出さない
 *
 * 利用者の入力である（`docs/adr/0012`・E14）。このファイルはログを書かない。
 */
import {
  addToList,
  clearList,
  clearTopic,
  editInList,
  moveInList,
  raiseFromList,
  removeFromList,
  setManualTopic,
  topicErrorMessageFor,
  TopicCommandSchema,
  unlockAi,
  type TopicCommand,
  type TopicErrorCode,
  type TopicState,
} from "@tasuki/topic-core";
import type { RoomStateStore } from "../ports/room-state-store.js";
import type { TopicServerMsg } from "../ports/topic-server-msg.js";
import type { JoinRoomDeps } from "./join-room.js";
import type { SaveRosterDeps } from "./save-roster.js";
import { constantTimeEqual } from "./secure-compare.js";
import { topicStateOrInitial, type TopicBroadcaster } from "./topic-broadcast.js";
import type { TopicGenerator } from "./topic-generation.js";
import { findRoomByToolConnection } from "./room-lookup.js";
import { makeToolMessageHandler } from "./tool-message-handler.js";
import { TOOL_TOPIC } from "./tool-id.js";

export interface TopicHandlerDeps extends JoinRoomDeps, SaveRosterDeps {
  topics: RoomStateStore<TopicState>;
  generator: Pick<TopicGenerator, "request" | "cancel">;
  broadcaster: TopicBroadcaster;
  send: (connId: string, msg: TopicServerMsg) => void;
  /** AI 解錠合言葉。undefined なら AI 機能は無効（解錠は常に失敗＝存在秘匿）。 */
  aiUnlockKey?: string | undefined;
}

export interface TopicHandlers {
  /** お題の接続から届いた生テキストを捌く。**境界の検証はここで行う**（原則 IV）。 */
  handleMessage(connId: string, raw: string): Promise<void>;
}

export function makeTopicHandlers(deps: TopicHandlerDeps): TopicHandlers {
  const { topics, generator, broadcaster, send, rateLimitGate, aiUnlockKey } = deps;

  /** お題のコマンドの失敗。**文言は topic-core の文言表から引く**（ここに書かない）。 */
  function fail(connId: string, code: TopicErrorCode): void {
    send(connId, { type: "error", code, message: topicErrorMessageFor(code) });
  }

  /**
   * この接続が在席しているルームのコード。**名簿を引いて決める**（`presence.ts` と同じ引き方）。
   *
   * 接続がどのルームに居るかを別の表に持たない —— 表を 2 つ持つと、退出や破棄で片方だけが
   * 更新され、居ないルームのお題を変えられる。
   */
  function roomCodeOf(connId: string): string | undefined {
    // **お題の接続として在席しているルームだけを数える**（spec T4 の 2 段目）。1 段目は ws-adapter が
    // `?tool=topic` の接続だけをこのハンドラへ振り分けることで、ここはその振り分けが壊れたときの備え ——
    // 接続 ID だけで引くと、timer やハブの接続として在席している接続がお題を変えられてしまう。
    return findRoomByToolConnection(deps.store, connId, TOOL_TOPIC)?.code;
  }

  /** いまの状態を読む。無ければ既定の状態を置いてから返す（`topic-broadcast.ts` と同じ 1 つの関数）。 */
  function currentState(roomCode: string): TopicState {
    return topicStateOrInitial(topics, roomCode);
  }

  /** 保管してから配る（宛先は呼び出し時点の名簿から決まる。`topic-broadcast.ts`）。 */
  function commit(roomCode: string, state: TopicState): void {
    topics.put(roomCode, state);
    broadcaster.publish(roomCode);
  }

  /** 進行中の生成を止めてから、次の状態を保管して配る（いまのお題を置き換える操作は、すべてここを通す）。 */
  function replaceTopic(roomCode: string, next: (s: TopicState) => TopicState): void {
    // 先に止める（E11）。止めずに掲げると、あとから届いた生成の結果が
    // 利用者の掲げたお題を上書きしうる（生成側は自分の生成かどうかだけを見る）。
    generator.cancel(roomCode);
    commit(roomCode, next(currentState(roomCode)));
  }

  /** 一覧の操作。変わらなければ配らず、送り主にいまの状態を返す（消えた話題への操作など・#448）。 */
  function commitList(connId: string, roomCode: string, next: (s: TopicState) => TopicState): void {
    const current = currentState(roomCode);
    const state = next(current);
    if (state === current) broadcaster.sendCurrent(connId, roomCode);
    else commit(roomCode, state);
  }

  /**
   * AI を合言葉で解錠する（在室者なら誰でも）。合言葉はサーバーの env（`AI_UNLOCK_KEY`）にだけあり、
   * お題の状態には解錠済みかどうかだけを載せる。手順:
   *
   * - **照合より前にレート判定する**（`room.join` と同じゲート・同じバケツ）。判定を後ろへ回すと、
   *   枠を使い切った後も照合の結果が返り、総当たりが止まらない
   * - **照合は定数時間で行う**（`secure-compare.ts` の `constantTimeEqual`）。`===` で比べると、
   *   一致した先頭の長さが応答時間に漏れ、1 文字ずつ当てられる
   * - 前後の空白は落としてから比べ、空の入力は照合せず不一致とする
   * - **失敗だけを積算する**（成功を積算すると、正しい合言葉を知る人の操作で枠が減る）。
   *   判定と積算を 1 つの分岐にまとめておくのは、この「失敗のときだけ」を崩さないため
   * - 時刻は単調時計（`MonotonicClock`・設計正本 D8）。ルームの会計の壁時計を渡してはいけない
   * - **存在を秘匿する**: 合言葉が未設定（AI 無効）でも、不一致と同じ `AI_UNLOCK_FAILED` を返す。
   *   区別できると、サーバーが AI を持っているかどうかを外から探れる
   */
  function handleAiUnlock(connId: string, roomCode: string, key: string): void {
    const rateNow = deps.monotonicClock.now();
    if (rateLimitGate.shouldReject(connId, rateNow)) {
      fail(connId, "RATE_LIMITED");
      return;
    }

    const provided = key.trim();
    const matched =
      aiUnlockKey !== undefined && provided !== "" && constantTimeEqual(provided, aiUnlockKey);
    if (!matched) {
      rateLimitGate.consume(connId, rateNow);
      fail(connId, "AI_UNLOCK_FAILED");
      return;
    }

    commit(roomCode, unlockAi(currentState(roomCode)));
  }

  function handleTopicCommand(connId: string, cmd: TopicCommand): void {
    const roomCode = roomCodeOf(connId);
    if (roomCode === undefined) {
      fail(connId, "NOT_IN_ROOM");
      return;
    }

    switch (cmd.command) {
      case "topic.set":
        replaceTopic(roomCode, (s) => setManualTopic(s, { title: cmd.title, body: cmd.body }));
        return;
      case "topic.clear":
        replaceTopic(roomCode, clearTopic);
        return;
      case "topic.list.add": {
        const current = currentState(roomCode);
        const { state, rejected } = addToList(current, cmd.titles, cmd.atIndex, cmd.votes);
        if (state !== current) commit(roomCode, state);
        // 全部入っても返す（画面が欄を空にする合図）。配信の後に送る。
        send(connId, { type: "topic.list.receipt", op: "add", rejected });
        return;
      }
      case "topic.list.edit": {
        const current = currentState(roomCode);
        // 消えた話題は、直せたとも拒んだとも言わない（いまの状態を見せれば、画面が消えたと分かる）
        if (!current.list.items.some((i) => i.id === cmd.id)) {
          broadcaster.sendCurrent(connId, roomCode);
          return;
        }
        const edited = editInList(current, cmd.id, cmd.title, cmd.from);
        if (edited.isOk()) commitList(connId, roomCode, () => edited.value);
        // 配信の後に返す（画面は受け取りで欄を閉じる）。理由の文は画面が引く
        const reason = edited.isOk() ? null : edited.error;
        send(connId, { type: "topic.list.receipt", op: "edit", id: cmd.id, reason });
        return;
      }
      case "topic.list.remove":
        commitList(connId, roomCode, (s) => removeFromList(s, cmd.id));
        return;
      case "topic.list.move":
        commitList(connId, roomCode, (s) => moveInList(s, cmd.id, cmd.toIndex));
        return;
      case "topic.list.clear":
        commitList(connId, roomCode, (s) => clearList(s, cmd.ids));
        return;
      case "topic.list.raise": {
        const current = currentState(roomCode);
        // お題が替わらないとき（消えた話題・もう場に出ている話題）は、進行中の生成を止めない
        if (raiseFromList(current, cmd.id).topic === current.topic) commitList(connId, roomCode, (s) => raiseFromList(s, cmd.id));
        else replaceTopic(roomCode, (s) => raiseFromList(s, cmd.id));
        return;
      }
      case "topic.generate": {
        // 状態が無いルームでは生成器が何もしないので、先に既定の状態を置く。
        currentState(roomCode);
        // 中断と配信は生成器が持つ（クールダウンの判定を中断より先に行う順序ごと・E22）。
        const result = generator.request(roomCode, {
          mode: cmd.mode,
          language: cmd.language,
          difficulty: cmd.difficulty,
          category: cmd.category,
        });
        if (result === "cooldown") fail(connId, "GENERATION_COOLDOWN");
        return;
      }
      case "ai.unlock":
        handleAiUnlock(connId, roomCode, cmd.key);
        return;
    }
  }

  return {
    // 境界の検め・`room.join`・ほかのハブの言葉の拒否は、道具に共通の骨組みが持つ（`tool-message-handler.ts`）。
    handleMessage: makeToolMessageHandler(deps, {
      tool: TOOL_TOPIC,
      commandSchema: TopicCommandSchema,
      reply: send,
      // 参加の流れは hub・roulette と共有する（`join-tool-room.ts`）。timer の状態は保管しない ——
      // お題の接続は `TOOL_TIMER` ではないので、`joinRoom` は timer の状態を作りも変えもしない。
      // 参加の後に、いまのお題を本人へ 1 通（E4）。**お題の状態が無ければここで既定の状態を置く** ——
      // `TopicGenerator#request` は状態の無いルームでは何もしないので、置かないと作れない。
      sendCurrent: (connId, roomCode) => broadcaster.sendCurrent(connId, roomCode),
      fail,
      handleCommand: handleTopicCommand,
    }),
  };
}
