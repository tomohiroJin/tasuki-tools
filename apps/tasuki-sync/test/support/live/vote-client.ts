/** 投票の接続（`/ws?tool=vote`）の実 WebSocket クライアント。 */

import type { WebSocket } from "ws";
import type { HubCommand, HubServerMsg } from "@tasuki/room-core";
import type { VoteCommand } from "@tasuki/vote-core";
import type { VoteServerMsg } from "../../../src/ports/vote-server-msg.js";
import { LiveWsClient } from "./ws-client";

/** vote の接続が受け取るフレーム（room.joined・roster などハブ共通のものも届く）。 */
export type VoteReceived = VoteServerMsg | HubServerMsg;

/**
 * **投票として**（`/ws?tool=vote`）繋いだ実 WebSocket クライアント（#573）。
 *
 * `LiveDiceClient` の仲間である。話す言葉だけが違う（ハブのコマンドと vote のコマンドの和）。
 * **届いたフレームの生テキストも持つ**（`rawFrames`）。締め切る前の他人の票が届かないことは、
 * パースした後の値でなく、wire に載った文字列で見る。
 * 受信・待ち・閉じるは基底 {@link LiveWsClient} が持つ。
 */
export class LiveVoteClient extends LiveWsClient<VoteReceived> {
  /** 届いたフレームの生テキスト（届いた順）。 */
  readonly rawFrames: string[] = [];

  constructor(label: string, ws: WebSocket) {
    super(label, ws);
    ws.on("message", (raw: Buffer) => {
      this.rawFrames.push(raw.toString());
    });
  }

  send(cmd: HubCommand | VoteCommand): void {
    this.ws.send(JSON.stringify(cmd));
  }
}
