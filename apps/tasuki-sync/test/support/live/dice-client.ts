/** ダイスの接続（`/ws?tool=dice`）の実 WebSocket クライアント。 */

import type { WebSocket } from "ws";
import type { HubCommand, HubServerMsg } from "@tasuki/room-core";
import type { DiceCommand } from "@tasuki/dice-core";
import type { DiceServerMsg } from "../../../src/ports/dice-server-msg.js";
import { LiveWsClient } from "./ws-client";

/** dice の接続が受け取るフレーム（room.joined・roster などハブ共通のものも届く）。 */
export type DiceReceived = DiceServerMsg | HubServerMsg;

/**
 * **ダイスとして**（`/ws?tool=dice`）繋いだ実 WebSocket クライアント（#725）。
 *
 * `LiveCheckinClient` の仲間である。話す言葉だけが違う（ハブのコマンドと dice のコマンドの和）。
 * **届いたフレームの生テキストも持つ**（`rawFrames`）。伏せた出目が届かないことは、
 * パースした後の値でなく、wire に載った文字列で見る。
 * 受信・待ち・閉じるは基底 {@link LiveWsClient} が持つ。
 */
export class LiveDiceClient extends LiveWsClient<DiceReceived> {
  /** 届いたフレームの生テキスト（届いた順）。 */
  readonly rawFrames: string[] = [];

  constructor(label: string, ws: WebSocket) {
    super(label, ws);
    ws.on("message", (raw: Buffer) => {
      this.rawFrames.push(raw.toString());
    });
  }

  send(cmd: HubCommand | DiceCommand): void {
    this.ws.send(JSON.stringify(cmd));
  }
}
