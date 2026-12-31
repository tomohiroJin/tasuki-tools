/** メモの接続（`/ws?tool=memo`）の実 WebSocket クライアント。 */

import type { WebSocket } from "ws";
import type { HubCommand, HubServerMsg } from "@tasuki/room-core";
import type { MemoCommand } from "@tasuki/memo-core";
import type { MemoServerMsg } from "../../../src/ports/memo-server-msg.js";
import { LiveWsClient } from "./ws-client";

/** memo の接続が受け取るフレーム（room.joined・roster などハブ共通のものも届く）。 */
export type MemoReceived = MemoServerMsg | HubServerMsg;

/** **メモとして**（`/ws?tool=memo`）繋いだ実 WebSocket クライアント（#956）。受信・待ち・閉じるは基底が持つ。 */
export class LiveMemoClient extends LiveWsClient<MemoReceived> {
  constructor(label: string, ws: WebSocket) {
    super(label, ws);
  }

  send(cmd: HubCommand | MemoCommand): void {
    this.ws.send(JSON.stringify(cmd));
  }
}
