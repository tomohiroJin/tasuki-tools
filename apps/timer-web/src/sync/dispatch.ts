/**
 * サーバーメッセージの純粋な振り分け
 * 当時の要件は `docs/plans/tdd-mob-pro-timer/tasks.md` の T055（代表者によるお題の生成と委譲）だったが、
 * いまは `snapshot`・`room.*`・`signal`・`time.pong`・`error`・お題のフレームの振り分けだけを持つ。
 * WebSocket に依存しないため単体テスト可能。client.ts から利用する。
 */

import * as v from "valibot";
import { ServerMsgSchema } from "@tasuki/timer-core";
import type { Room } from "@tasuki/timer-core";
import {
  RoomCallFrameSchema,
  RoomNoteFrameSchema,
  RoomNoteReceiptFrameSchema,
  TakeawayReceiptFrameSchema,
  type RoomCall,
  type RoomNoteFrame,
  type RoomNoteReceiptFrame,
  type TakeawayReceiptFrame,
} from "@tasuki/room-core";
import { TopicFrameSchema, type TopicState } from "@tasuki/topic-core";
import type { NoticeSignal } from "./notice-message.js";

/** 入室で割り当てられた自分の識別子（`room.created`・`room.joined` で届く）。純粋判断のここに置き、同期クライアント（`client.ts`）が読む（層の向き・#592） */
export interface Identity {
  participantId: string;
  resumeToken: string;
}

export interface ServerMessageCallbacks {
  onRoom?: (room: Room) => void;
  onIdentity?: (identity: Identity) => void;
  onError?: (code: string, message: string) => void;
  /** time.pong 受信時。clockOffset 推定に使う */
  onTimePong?: (serverTime: number) => void;
  /** 交代シグナル（演出用） */
  onSwitchSignal?: (nextDriverName: string) => void;
  /** 破壊的操作の実行者を伝えるシグナル（Issue #22・FR-077）。文言化は呼び出し側が行う */
  onNotice?: (notice: NoticeSignal) => void;
  /**
   * 契約に合わないフレームを捨てたことを知らせる（#181）。渡すのは**落ちた項目の
   * 経路だけ**（例: `room.sessionRecords.0.members.0`）で、落ちた値は渡さない。
   *
   * **ここは知らせるだけで、出力先を決めない。** この関数はブラウザに依存しない
   * 純関数として単体テストに載っており、`console` を直に呼ぶことは ADR 0012 D1 が
   * 禁じている。出すかどうかと出し先は `use-timer-sync.ts` が決める。
   */
  onInvalidFrame?: (paths: string[]) => void;
  /**
   * いまのお題の状態（#91・spec T3）。**ツールをまたぐフレームなので timer の契約
   * （`ServerMsgSchema`）には無い**。下の振り分けがそれより先に見分ける。
   */
  onTopic?: (state: TopicState) => void;
  /**
   * 呼びかけの知らせ（#677）。**これもツールをまたぐフレームで、timer の契約には無い。**
   * 下の振り分けがそれより先に見分ける（順を逆にすると未知の type として落とし、「同期できていません」を出す）。
   */
  onRoomCall?: (call: RoomCall) => void;
  /** 「いまどこ」のメモの知らせと、保存の返事（#941）。timer の契約には無い。 */
  onRoomNote?: (frame: RoomNoteFrame) => void;
  onRoomNoteReceipt?: (receipt: RoomNoteReceiptFrame) => void;
  /**
   * 持ち帰りの受け取り（#741）。**これもツールをまたぐフレームで、timer の契約には無い。**
   * 下の振り分けがそれより先に見分ける（順を逆にすると未知の type として落とし、「同期できていません」を出す）。
   */
  onTakeawayReceipt?: (receipt: TakeawayReceiptFrame) => void;
}

/**
 * 受信した生メッセージを解析し、対応するコールバックへ振り分ける。
 *
 * **契約（`ServerMsgSchema`）に通してから振り分ける（#181・憲法 原則 IV）。**
 * ここは以前 `JSON.parse(...) as ServerMsg` という型アサーションだけで、
 * 防いでいたのは `JSON.parse` の例外だけだった。**JSON として読めることと、
 * 契約を満たすことは別である。** 形の違う JSON は素通りし、`msg.room` の
 * キャストを通って壊れた値がそのまま画面の状態になっていた。
 *
 * 落ちたフレームは画面へ渡さず、`onInvalidFrame` で捨てたことだけを知らせる。
 * 逆方向（クライアント → サーバー）が `ws-adapter.ts` で
 * `parseBoundaryMessage(CommandSchema, ...)` を通すのと対になる。
 */
export function dispatchServerMessage(
  raw: unknown,
  cb: ServerMessageCallbacks,
): void {
  let json: unknown;
  try {
    json = JSON.parse(raw as string);
  } catch {
    // **ここは「最も壊れている」場面である。** 黙って返すと、利用者への表出（#209）から
    // この場面だけが丸ごと外れる。落ちた項目は挙げようがないので、根で落ちたときと
    // 同じ `<root>` を渡す。
    cb.onInvalidFrame?.(["<root>"]);
    return;
  }

  // **お題のフレームは timer の契約より先に見分ける**（#91・spec §5.5）。順を逆にすると
  // `ServerMsgSchema` が未知の type として落とし、「同期できていません」（#209）を出す。
  // `type` が "topic" なのに形が崩れているものは、ここで拾わず下の検証に落として知らせる。
  const topic = v.safeParse(TopicFrameSchema, json);
  if (topic.success) {
    cb.onTopic?.(topic.output.state);
    return;
  }

  // **呼びかけの知らせも timer の契約より先に見分ける**（#677）。お題と同じ置き方。
  // 形の崩れた知らせは、ここで拾わず下の検証に落として知らせる。
  const roomCall = v.safeParse(RoomCallFrameSchema, json);
  if (roomCall.success) {
    cb.onRoomCall?.(roomCall.output.call);
    return;
  }

  // **持ち帰りの受け取りも timer の契約より先に見分ける**（#741）。呼びかけと同じ置き方。
  const takeawayReceipt = v.safeParse(TakeawayReceiptFrameSchema, json);
  if (takeawayReceipt.success) {
    cb.onTakeawayReceipt?.(takeawayReceipt.output);
    return;
  }

  // **「いまどこ」のメモと保存の返事（#941）も timer の契約より先に見分ける。** 呼びかけと同じ置き方。
  const note = v.safeParse(RoomNoteFrameSchema, json);
  if (note.success) {
    cb.onRoomNote?.(note.output);
    return;
  }
  const noteReceipt = v.safeParse(RoomNoteReceiptFrameSchema, json);
  if (noteReceipt.success) {
    cb.onRoomNoteReceipt?.(noteReceipt.output);
    return;
  }

  const parsed = v.safeParse(ServerMsgSchema, json);
  if (!parsed.success) {
    // **捨てたことを観測できるようにする。**
    //
    // `error` や `signal` を 1 通捨てるのは一過性だが、**`snapshot` を捨てる状況は
    // ほぼ必ず継続する**（契約に合わない値はルームに残り続けるため）。すると画面は
    // 生きて見えたまま古い状態で止まり、再接続もエラー表示も起きない。
    // **何も出さないと、利用者にも開発者にも原因が分からない。**
    //
    // 値は渡さず、**どの項目で落ちたかの経路だけ**を渡す（ADR 0012 のログ衛生）。
    // 利用者への表出は #209 で扱った（`docs/timer/adr/0006` の追記）。
    cb.onInvalidFrame?.(invalidPaths(parsed.issues));
    return;
  }
  const msg = parsed.output;

  switch (msg.type) {
    case "snapshot":
      // **このキャストは検証済みの値に対するものになった（#181）。** 以前は生の
      // `JSON.parse` の結果を素通しさせていたが、いまは `ServerMsgSchema` を
      // 通った値だけがここへ来る。
      //
      // それでも外せない。`tsconfig` の `exactOptionalPropertyTypes: true` の下では、
      // スキーマが推論する任意項目は `T | undefined` になり、`Room` 側の
      // `T`（値が無いなら key ごと無い）へ代入できないため（実測: 外すと
      // `config.navigatorEnabled` で TS2379）。**形の検査はもう済んでいて、
      // 残っているのは任意項目の表し方の違いだけである。**
      cb.onRoom?.(msg.room as Room);
      break;
    case "room.created":
      cb.onIdentity?.({
        participantId: msg.participantId,
        resumeToken: msg.resumeToken,
      });
      break;
    case "room.joined":
      cb.onIdentity?.({
        participantId: msg.participantId,
        resumeToken: msg.resumeToken,
      });
      break;
    case "error":
      cb.onError?.(msg.code, msg.message);
      break;
    case "signal":
      if (msg.signal === "switch") {
        cb.onSwitchSignal?.(msg.nextDriverName);
      } else if (msg.signal === "notice") {
        cb.onNotice?.({
          action: msg.action,
          actorName: msg.actorName,
          actorParticipantId: msg.actorParticipantId,
          targetName: msg.targetName,
          targetParticipantId: msg.targetParticipantId,
        });
      }
      break;
    case "time.pong":
      cb.onTimePong?.(msg.serverTime);
      break;
  }
}

/**
 * 検証に落ちた項目の**経路だけ**を取り出す（例: `room.sessionRecords.0.members.0`）。
 *
 * **値は含めない。** 落ちた値そのものは利用者の入力（表示名など）でありうるので、
 * devtools へ出してよいものではない（ADR 0012）。
 * **経路が漏れないのは、いまの `ServerMsgSchema` に動的キーのスキーマ
 * （`v.record` など）が 1 つも無いからである**（`packages/timer-core/src/schemas.ts`
 * を全走査して確認）。参加者 ID をキーにするような形を足すと、その識別子が
 * そのまま経路に載る。足すときはここを見直すこと。
 *
 * **根（root）で落ちた場合、valibot の `flatten` は `nested` を持たない。**
 * 素の数値・`null`・文字列など「そもそもオブジェクトですらない」フレームがこれで、
 * 何もしないと空配列を返す。**最も形が壊れている場面で診断が無言になる**ので、
 * その場合は `<root>` を返して「形そのものが違う」と伝える。
 */
function invalidPaths(issues: [v.BaseIssue<unknown>, ...v.BaseIssue<unknown>[]]): string[] {
  const nested = Object.keys(v.flatten(issues).nested ?? {});
  return nested.length > 0 ? nested : ["<root>"];
}
