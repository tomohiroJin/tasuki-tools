/**
 * お題の状態を配る（#91・spec T3）。
 *
 * 配信先は**ルームの全接続**（お題・ハブ・timer・poker）。
 *
 * 宛先は**呼び出し時点の名簿**から決まる（`create-sync-server.ts` の `recipientsOf` と同じ規則）。
 * 保管より先に配ると 1 つ前の名簿に送ることになるので、**保管のあとに呼ぶ**。
 */
import { connectionsIn, type ToolId } from "@tasuki/room-core";
import { INITIAL_TOPIC_STATE, type TopicState } from "@tasuki/topic-core";
import type { RoomStore } from "../ports/room-store.js";
import type { RoomStateStore } from "../ports/room-state-store.js";
import type { TopicServerMsg } from "../ports/topic-server-msg.js";
import { TOOL_HUB, TOOL_IDS } from "./tool-id.js";

/**
 * お題の状態を受け取る接続のツール。**ルームの全接続である**（spec T3・E2）。
 *
 * ハブ＋`tool-id.ts` の一覧の全道具。道具を足すと自動で入る（かつては道具ごとに手で足していた。
 * timer・poker は契約に合わないフレームを捨てたことを利用者へ通知する（#209・#212）ので、両者が `topic`
 * フレームを先に見分けるようになってから足した経緯がある）。**新しい道具の web も `TopicFrameSchema` を
 * 先に見分けること**（`tool-id.ts` の docstring）。並びは契約ではない。
 */
export const TOPIC_RECIPIENT_TOOLS: readonly (ToolId | null)[] = [TOOL_HUB, ...TOOL_IDS];

export interface TopicBroadcasterDeps {
  store: Pick<RoomStore, "get">;
  topics: RoomStateStore<TopicState>;
  send: (connIds: string[], msg: TopicServerMsg) => void;
}

export interface TopicBroadcaster {
  /** そのルームの配信先すべてへ、いまのお題の状態を 1 通ずつ送る */
  publish(roomCode: string): void;
  /** 参加・復帰した 1 本の接続へ、いまのお題の状態を送る（無ければ既定の状態を置いてから送る） */
  sendCurrent(connId: string, roomCode: string): void;
}

/**
 * いまのお題の状態を読む。**無ければ既定の状態を置いてから返す**（#366。以前は `topic-handlers.ts` に写しがあった）。
 *
 * 参加時に置かれているはずだが、置かれる前にコマンドが届いても動くようにする。`TopicGenerator#request` は
 * 状態の無いルームでは何もしないので、生成の前にもここを通す。
 */
export function topicStateOrInitial(topics: RoomStateStore<TopicState>, roomCode: string): TopicState {
  const current = topics.get(roomCode);
  if (current !== undefined) return current;
  topics.put(roomCode, INITIAL_TOPIC_STATE);
  return INITIAL_TOPIC_STATE;
}

export function makeTopicBroadcaster(deps: TopicBroadcasterDeps): TopicBroadcaster {
  /**
   * 配信先。`connectionsIn` は 1 つのツールしか受けないので、ツールごとに引いて並べる。
   * 1 本の接続が宣言するツールは 1 つだけ（`Participant.connections` は connId → tool の Map）
   * なので、**ツールをまたいで同じ connId が重複することはない**。
   */
  const recipientsOf = (roomCode: string): string[] => {
    const room = deps.store.get(roomCode);
    if (room === undefined) return [];
    return TOPIC_RECIPIENT_TOOLS.flatMap((tool) => connectionsIn(room, tool));
  };

  const stateOf = (roomCode: string): TopicState => topicStateOrInitial(deps.topics, roomCode);

  return {
    publish(roomCode) {
      const state = deps.topics.get(roomCode);
      if (state === undefined) return; // ルームが消えた・まだ誰もお題に触れていない
      deps.send(recipientsOf(roomCode), { type: "topic", state });
    },
    sendCurrent(connId, roomCode) {
      // ルームが消えていたら状態を置かない（置くと、破棄の後始末が済んだルームに
      // お題の状態だけが残る）。
      if (deps.store.get(roomCode) === undefined) return;
      deps.send([connId], { type: "topic", state: stateOf(roomCode) });
    },
  };
}
