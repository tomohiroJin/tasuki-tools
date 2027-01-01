/**
 * お題（`?tool=topic`）の組み立て（#91。#591 で `create-sync-server.ts` から分けた。中身は変えていない）。
 *
 * **2 段に分かれている。** お題は**ツールではなくルームに属する**ので、保管と配信（{@link createTopicResources}）を
 * timer のハンドラ（`makeHandlers`）が先に要る（参加・作成した本人へお題の状態を 1 通送る・完成記録に
 * タイトルを写す）。メッセージ層（{@link assembleTopic}）はそのハンドラのゲートを受けるので、あとで組む。
 */
import { ClaudeCliTopicProvider } from "../adapters/claude-cli-topic-provider.js";
import { InMemoryRoomStateStore } from "../adapters/in-memory-room-state-store.js";
import type { TopicState } from "@tasuki/topic-core";
import { AiLimiter } from "../application/ai-limits.js";
import { makeTopicBroadcaster, type TopicBroadcaster } from "../application/topic-broadcast.js";
import { TopicGenerator } from "../application/topic-generation.js";
import { makeTopicHandlers, type TopicHandlers } from "../application/topic-handlers.js";
import type { AssemblyBase, TimerSide, ToolPartBase } from "./context.js";

/** AI お題生成の予算。 */
export interface AiBudget {
  /** AI お題生成が有効か（API キーと解錠合言葉が**両方**あるときだけ true）。 */
  readonly aiReady: boolean;
  /**
   * **サーバー全体で 1 つの予算である。** 日次上限と同時実行数を AI を使う箇所ごとに作ると、
   * その分だけ予算が黙って増える。
   */
  readonly aiLimiter: AiLimiter | undefined;
}

/** 設定から AI の予算を決める（API キーと合言葉が両方あるときだけ有効。spec 2026-06-12 参照）。 */
export function createAiBudget(base: Pick<AssemblyBase, "config" | "clock">): AiBudget {
  const { config, clock } = base;
  const aiReady = Boolean(config.anthropicApiKey && config.aiUnlockKey);
  return { aiReady, aiLimiter: aiReady ? new AiLimiter({ clock, dailyLimit: config.aiDailyLimit }) : undefined };
}

/** お題の保管と配信と生成。timer のハンドラが先に要る。 */
export interface TopicResources {
  readonly topics: InMemoryRoomStateStore<TopicState>;
  /**
   * お題の状態の配信（#91）。**ツールごとの broadcaster の外に 1 つ置く**（spec §5.3 の T3）。
   * 宛先の選別（ルームの全接続 —— お題・ハブ・timer・poker）は `topic-broadcast.ts` が持つ。
   */
  readonly broadcaster: TopicBroadcaster;
  readonly generator: TopicGenerator;
  /**
   * お題の状態が配られるたびに呼ばれる口を足す。**一覧を書き換える道（お題の操作・投票の順を戻す・生成）は、
   * どれも保管の後に `broadcaster.publish` を呼ぶ**ので、道ごとに呼び足さなくてよい（#956 のメモが話題の消失を反映する）。
   * 呼ぶのは配った後（受け手は、新しい一覧を知ってから、その反映を受け取る）
   */
  onPublished(listener: (roomCode: string) => void): void;
}

export function createTopicResources(
  base: AssemblyBase,
  ai: AiBudget,
): TopicResources {
  const { config, store, clock, logger, refEncoder, ws } = base;
  const topics = new InMemoryRoomStateStore<TopicState>();
  const sender = makeTopicBroadcaster({
    store,
    topics,
    send: (connIds, msg) => ws.get().to.topic.broadcast(connIds, msg),
  });
  const listeners: ((roomCode: string) => void)[] = [];
  const broadcaster: TopicBroadcaster = {
    ...sender,
    publish: (roomCode) => {
      sender.publish(roomCode);
      for (const listener of listeners) listener(roomCode);
    },
  };
  const generator = new TopicGenerator({
    topics,
    clock,
    publish: (roomCode) => broadcaster.publish(roomCode),
    provider: ai.aiReady
      ? new ClaudeCliTopicProvider({ apiKey: config.anthropicApiKey!, model: config.aiProblemModel })
      : undefined,
    aiLimiter: ai.aiLimiter,
    aiTimeoutMs: config.aiGenerationTimeoutMs,
    logger,
    refEncoder,
  });
  return { topics, broadcaster, generator, onPublished: (listener) => void listeners.push(listener) };
}

/** お題の組み立て結果。 */
export interface TopicPart extends ToolPartBase {
  /** WS アダプタへ渡すメッセージ層。 */
  readonly layer: TopicHandlers;
  readonly states: InMemoryRoomStateStore<TopicState>;
}

/**
 * お題のメッセージ層（#91）。
 *
 * **参加の守り（レート制限・合言葉の関門・復帰）はハブと同じく `join-room.ts` を通す。**
 * **レート制限のゲートは {@link TimerSide.rateLimitGate} を渡す。新しく作らない** ——
 * 別に作ると `connId → クライアント鍵` の対応が空になり、`ai.unlock` の総当たりが
 * **張り直すだけで**枠を回避でき、`room.join` とも別の枠になる（`handlers.ts` の「★取り違えないこと」）。
 */
export function assembleTopic(
  base: AssemblyBase,
  timer: TimerSide,
  resources: TopicResources,
  ai: AiBudget,
): TopicPart {
  const { config, store, timers, clock, codeGen, tokens, monotonicClock, ws } = base;
  const layer = makeTopicHandlers({
    store,
    timerBroadcaster: base.timerBroadcaster,
    monotonicClock,
    timers,
    clock,
    codeGen,
    tokenStore: tokens,
    rateLimitGate: timer.rateLimitGate,
    hub: base.hubBroadcaster,
    topics: resources.topics,
    generator: resources.generator,
    broadcaster: resources.broadcaster,
    send: (connId, msg) => ws.get().to.topic.send(connId, msg),
    // API キー未設定なら合言葉も渡さない＝解錠は常に失敗（存在秘匿）
    aiUnlockKey: ai.aiReady ? config.aiUnlockKey : undefined,
  });
  return {
    layer,
    states: resources.topics,
    destroy: {
      // 進行中の生成を中断する（子プロセスを止め、AI の枠を返す）。
      stop: (roomCode) => resources.generator.cancel(roomCode),
      remove: (roomCode) => resources.topics.remove(roomCode),
    },
    // お題の生成も止める（子プロセスを残さない。#91）。
    close: () => resources.generator.cancelAll(),
  };
}
