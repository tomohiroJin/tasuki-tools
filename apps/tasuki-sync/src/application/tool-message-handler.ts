/**
 * 道具の接続（お題・ルーレット・進行タイマー・チェックイン・うちわけ）が、届いた生テキストを捌く骨組み（#723）。
 *
 * 5 つのメッセージ層は同じ流れを写して持っていた（道具を足すたびに前のハンドラから写した）。流れはここ 1 つに置く。
 *
 * 1. **境界で検める**（原則 IV）。受ける言葉は、ハブの言葉（`room.join` のため）と道具のコマンドの和。
 *    落ちたら、落ちた段のコード（`boundaryErrorCode`）で拒む
 * 2. `room.join` は `join-tool-room.ts` へ渡し、参加できたら本人へいまの状態を 1 通送る
 * 3. **それ以外のハブの言葉（`isHubCommand`）は `INVALID_COMMAND` で拒む。** 道具の接続はルームを作らず、
 *    生死も照会せず、合言葉も設定しない（どれも玄関の仕事）。ハブのコマンドを足しても、ここを直さずに拒まれる
 * 4. 残り（道具のコマンド）を、道具の処理へ渡す
 *
 * 道具ごとに違うのは {@link ToolMessageHandlerSpec} の 6 つだけで、引数で受ける。エラーの文言は道具の core の
 * 文言表が持つので、拒むときは道具の `fail` を呼ぶ（ここに文言もフレームの形も書かない）。
 *
 * **ハブ・timer・poker はここを通らない。** ハブはハブの言葉を自分で捌き（`hub-handlers.ts`）、timer と poker は
 * 入口の流れが違う（`handlers.ts`・`poker-handlers.ts`）。
 *
 * ## ログを書かない
 *
 * 届いたテキスト・コマンドの中身は利用者の入力である（`docs/adr/0012`）。このファイルはログを書かない。
 */
import * as v from "valibot";
import { HubCommandSchema, isHubCommand, type HubCommand, type ToolId } from "@tasuki/room-core";
import { parseBoundaryMessage } from "@tasuki/protocol";
import { boundaryErrorCode } from "./connection-errors.js";
import type { JoinRoomDeps } from "./join-room.js";
import { joinToolRoom, type JoinReply } from "./join-tool-room.js";
import type { SaveRosterDeps } from "./save-roster.js";

type RoomJoinCommand = Extract<HubCommand, { command: "room.join" }>;

/** この骨組みが自分で決めて返すエラーコード（境界の検めに落ちた・受けないハブの言葉）。 */
export type ToolMessageErrorCode = ReturnType<typeof boundaryErrorCode>;

/** 道具ごとに違うところ。`TCommand` は道具のコマンド（境界のスキーマの出力）。 */
export interface ToolMessageHandlerSpec<TCommand extends { readonly command: string }> {
  /** この接続が宣言している道具（`tool-id.ts` の定数） */
  tool: ToolId;
  /** 道具のコマンドの境界（core の `XxxCommandSchema`）。ハブの言葉との和はここで作る */
  commandSchema: v.GenericSchema<unknown, TCommand>;
  /** 参加の返事（`room.joined` か `error`）を本人へ送る口。道具の `send` */
  reply: (connId: string, msg: JoinReply) => void;
  /** 参加できたとき、名簿を保管して配った後に、本人へいまの状態を 1 通送る（状態が無ければ既定の状態を置く） */
  sendCurrent: (connId: string, roomCode: string) => void;
  /** 拒むときのエラーのフレームを送る。文言は道具の core の文言表から引く（道具の `fail`） */
  fail: (connId: string, code: ToolMessageErrorCode) => void;
  /** 道具のコマンドの処理 */
  handleCommand: (connId: string, cmd: TCommand) => void;
}

/** `room.join` ならそれを返す。ハブの言葉として見分けてから綴りを見る（道具のコマンドの型に依らない）。 */
function roomJoinOf(cmd: { readonly command: string }): RoomJoinCommand | undefined {
  return isHubCommand(cmd) && cmd.command === "room.join" ? cmd : undefined;
}

export function makeToolMessageHandler<TCommand extends { readonly command: string }>(
  deps: JoinRoomDeps & SaveRosterDeps,
  spec: ToolMessageHandlerSpec<TCommand>,
): (connId: string, raw: string) => Promise<void> {
  const { tool, reply, sendCurrent, fail, handleCommand } = spec;
  const schema = v.union([HubCommandSchema, spec.commandSchema]);

  return async function handleMessage(connId: string, raw: string): Promise<void> {
    // 境界のパースは `@tasuki/protocol` に一本化してある（timer / poker / ハブと同じ入口）。
    const parsed = parseBoundaryMessage(schema, raw);
    if (parsed.isErr()) {
      fail(connId, boundaryErrorCode(parsed.error.stage));
      return;
    }

    const cmd = parsed.value;
    const join = roomJoinOf(cmd);
    if (join !== undefined) {
      joinToolRoom(deps, {
        connId,
        cmd: join,
        tool,
        reply: (msg) => reply(connId, msg),
        afterJoin: () => sendCurrent(connId, join.code),
      });
      return;
    }
    // 道具の接続はルームを作らず、生死も照会しない（どちらも玄関の仕事）。
    if (isHubCommand(cmd)) {
      fail(connId, "INVALID_COMMAND");
      return;
    }
    handleCommand(connId, cmd);
  };
}
