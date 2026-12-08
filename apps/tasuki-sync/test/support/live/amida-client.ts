/** あみだくじの接続（`/ws?tool=amida`）の実 WebSocket クライアント。 */

import type { WebSocket } from "ws";
import type { HubCommand, HubServerMsg } from "@tasuki/room-core";
import type { AmidaCommand } from "@tasuki/amida-core";
import type { AmidaServerMsg } from "../../../src/ports/amida-server-msg.js";
import { LiveWsClient } from "./ws-client";

/** amida の接続が受け取るフレーム（room.joined・roster などハブ共通のものも届く）。 */
export type AmidaReceived = AmidaServerMsg | HubServerMsg;

/**
 * **あみだくじとして**（`/ws?tool=amida`）繋いだ実 WebSocket クライアント（#735）。
 *
 * `LiveDiceClient` の写しである。話す言葉だけが違う（ハブのコマンドと amida のコマンドの和）。
 * **届いたフレームの生テキストも持つ**（`rawFrames`）。伏せた行き先が届かないことは、
 * パースした後の値でなく、wire に載った文字列で見る。
 * 受信・待ち・閉じるは基底 {@link LiveWsClient} が持つ。
 */
export class LiveAmidaClient extends LiveWsClient<AmidaReceived> {
  /** 届いたフレームの生テキスト（届いた順）。 */
  readonly rawFrames: string[] = [];

  constructor(label: string, ws: WebSocket) {
    super(label, ws);
    ws.on("message", (raw: Buffer) => {
      this.rawFrames.push(raw.toString());
    });
  }

  send(cmd: HubCommand | AmidaCommand): void {
    this.ws.send(JSON.stringify(cmd));
  }
}
