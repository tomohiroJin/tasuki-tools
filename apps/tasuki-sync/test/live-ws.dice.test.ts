/**
 * ダイスの接続（`?tool=dice`）を実 WebSocket 越しに確かめる（#725）。
 *
 * `dice-handlers.test.ts` は `handleMessage()` を直接呼び、送信を記録で観測する。ここが見るのは別の 1 点 ——
 * 「`WsAdapter` → `dice-handlers` → 名簿・配信の宛先 → 実ソケット」の**配線**がつながっているか。
 * 特に **伏せた出目が本人以外の接続へ届かないこと**は、配線を外す（全員へ同じフレームを送る）と
 * 単体の試験が緑のまま壊れる。**他人のフレームは生テキストで調べる**（パースした値だけで見ない）。
 *
 * ## 待たない
 *
 * 転がり終わる（`durationMs` が経つ）のを本物の時間で待つ試験は遅く、CI で揺れる。サーバーの時計は
 * ここから差し込めないので、**待ちが要る場面（止まった後の公開）は `dice-handlers.test.ts` が偽の時計で見る**。
 * ここでは待たない場面（振る・伏せる・転がっている間の拒み・後から入る・改名・退出）だけを見る。
 */
import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import type { DiceCommand, DiceView } from "@tasuki/dice-core";
import {
  LiveSetupError,
  joinRoom,
  startLiveSyncServer,
  type DiceReceived,
  type LiveDiceClient,
  type LiveHubClient,
  type LiveSyncServer,
} from "./support/live-sync-server.js";

let server: LiveSyncServer;

beforeEach(() => {
  server = startLiveSyncServer();
});
afterEach(async () => {
  await server.close();
});

/** ハブでルームを作り、コードを返す。作成直後の初期お題フレームを消費する。 */
async function hubCreate(hub: LiveHubClient, roomName: string, displayName: string): Promise<string> {
  hub.send({ command: "room.create", roomName, displayName });
  const created = await hub.take((m) => m.type === "room.created", "room.created");
  if (created.type !== "room.created") throw new LiveSetupError("room.created ではない");
  await hub.take((m) => m.type === "topic", "作成直後の初期お題");
  return created.code;
}

interface Joined {
  participantId: string;
  resumeToken: string;
}

/** ダイスの接続でルームへ参加する。参加後の `dice` フレームまで読み進める。 */
async function diceJoin(
  client: LiveDiceClient,
  code: string,
  displayName: string,
  resumeToken?: string,
): Promise<Joined> {
  client.send({ command: "room.join", code, displayName, ...(resumeToken === undefined ? {} : { resumeToken }) });
  const joined = await client.take((m) => m.type === "room.joined" || m.type === "error", "room.joined");
  if (joined.type !== "room.joined") {
    throw new LiveSetupError(`room.join("${displayName}") が ${joined.type === "error" ? joined.code : joined.type} で失敗した`);
  }
  await client.take((m) => m.type === "dice", "参加直後の状態");
  return { participantId: joined.participantId, resumeToken: joined.resumeToken };
}

type DiceFrame = Extract<DiceReceived, { type: "dice" }>;
const viewOf = (m: DiceReceived): DiceView => (m as DiceFrame).state;
const isDiceWith =
  (pred: (v: DiceView) => boolean) =>
  (m: DiceReceived): boolean =>
    m.type === "dice" && pred(viewOf(m));

/** そのクライアントへ届いた `dice` フレームの**生テキスト**。 */
const diceRaw = (c: LiveDiceClient): string[] => c.rawFrames.filter((t) => (JSON.parse(t) as { type: string }).type === "dice");

/** 新しいフレームが 150ms 届かなくなるまで待つ（最後の参加で起きる名簿の配信が届き終わるのを待つ）。 */
async function settle(client: LiveDiceClient): Promise<void> {
  let seen = -1;
  while (seen !== client.received.length) {
    seen = client.received.length;
    await Bun.sleep(150);
  }
}

const roll = (count: number, secret: boolean): DiceCommand => ({
  command: "dice.roll",
  terms: [{ count, sides: 6, color: "ruby" }],
  modifier: 0,
  secret,
});

/** 2 本のダイスの接続を同じルームへ参加させる。 */
async function twoDice() {
  const hub = await server.connectHub("hub");
  const code = await hubCreate(hub, "モブ", "あや");
  const a = await server.connectDice("a");
  const ja = await diceJoin(a, code, "いずみ");
  const b = await server.connectDice("b");
  const jb = await diceJoin(b, code, "かえで");
  return { hub, code, a, b, ja, jb };
}

describe("ダイスの配信", () => {
  it("a が振ると 2 本目の接続 b に同じ出目が届き、ハブの接続には dice フレームが届かない", async () => {
    // Given
    const { hub, a, b } = await twoDice();

    // When
    a.send(roll(2, false));

    // Then
    const va = viewOf(await a.take(isDiceWith((v) => v.rolls.length === 1), "a の振り"));
    const vb = viewOf(await b.take(isDiceWith((v) => v.rolls.length === 1), "b の振り"));
    expect(vb.rolls[0]?.dice).toEqual(va.rolls[0]?.dice ?? []);
    expect(vb.rolls[0]?.dice).toHaveLength(2);
    expect(vb.rolls[0]?.total).toBe(va.rolls[0]?.total);
    expect(vb.rolls[0]?.by.name).toBe("いずみ");
    expect(vb.you).not.toBe(va.you);

    await Bun.sleep(200);
    expect(hub.received.map((m) => m.type)).not.toContain("dice");
  });

  it("伏せて振ると、本人には出目があり、他人のフレームの生テキストに value・total が無い。後から入った人にも無く、本人の 2 本目には有る", async () => {
    // Given: a（いずみ）と b（かえで）
    const { code, a, b, ja } = await twoDice();

    // When: a が伏せて振る
    a.send(roll(2, true));

    // Then: 本人には出目がある
    const va = viewOf(await a.take(isDiceWith((v) => v.rolls.length === 1), "a の伏せた振り"));
    expect(va.rolls[0]?.total).toBeNumber();
    expect(va.rolls[0]?.dice.every((d) => typeof d.value === "number")).toBe(true);

    // Then: b へ届いた全フレームの生テキストに value・total が無い
    await b.take(isDiceWith((v) => v.rolls.length === 1), "b の伏せた振り");
    await settle(b);
    expect(diceRaw(b).length).toBeGreaterThan(1);
    for (const raw of diceRaw(b)) {
      expect(raw).not.toContain("\"value\"");
      expect(raw).not.toContain("\"total\"");
    }

    // Then: その後に入った 3 人目にも無い（参加直後の 1 通を含む）
    const c = await server.connectDice("c");
    await diceJoin(c, code, "ひかり");
    await settle(c);
    const withRoll = diceRaw(c).filter((t) => (JSON.parse(t) as { state: DiceView }).state.rolls.length === 1);
    expect(withRoll.length).toBeGreaterThan(0);
    for (const raw of diceRaw(c)) {
      expect(raw).not.toContain("\"value\"");
      expect(raw).not.toContain("\"total\"");
    }

    // Then: 本人の 2 本目の接続には有る
    const a2 = await server.connectDice("a2");
    await diceJoin(a2, code, "いずみ", ja.resumeToken);
    await settle(a2);
    const mine = diceRaw(a2).map((t) => (JSON.parse(t) as { state: DiceView }).state).find((v) => v.rolls.length === 1);
    expect(mine?.rolls[0]?.total).toBeNumber();
    expect(mine?.rolls[0]?.dice.every((d) => typeof d.value === "number")).toBe(true);
  });

  it("転がっている間に伏せた振りを公開しようとすると DICE_STILL_ROLLING で、他人には何も増えない", async () => {
    // Given
    const { a, b } = await twoDice();
    a.send(roll(1, true));
    const rollId = viewOf(await a.take(isDiceWith((v) => v.rolls.length === 1), "a の振り")).rolls[0]?.id ?? "";
    await b.take(isDiceWith((v) => v.rolls.length === 1), "b の振り");
    const before = diceRaw(b).length;

    // When
    a.send({ command: "dice.reveal", rollId });

    // Then
    const err = await a.take((m) => m.type === "error", "公開の拒み");
    expect(err.type === "error" ? err.code : "").toBe("DICE_STILL_ROLLING");
    await Bun.sleep(200);
    expect(diceRaw(b)).toHaveLength(before);
  });
});

describe("転がっている間の連続と、途中から入った接続", () => {
  it("同じ人が転がっている間にもう一度振ると DICE_STILL_ROLLING。別の人は通り、ログの順は届いた順", async () => {
    // Given
    const { a, b } = await twoDice();
    a.send(roll(1, false));
    await a.take(isDiceWith((v) => v.rolls.length === 1), "a の 1 回目");

    // When: a がもう一度、続けて b が振る
    a.send(roll(1, false));
    b.send(roll(1, false));

    // Then
    const err = await a.take((m) => m.type === "error", "a の 2 回目の拒み");
    expect(err.type === "error" ? err.code : "").toBe("DICE_STILL_ROLLING");
    const v = viewOf(await b.take(isDiceWith((x) => x.rolls.length === 2), "b の振りが加わる"));
    expect(v.rolls.map((r) => r.by.name)).toEqual(["いずみ", "かえで"]);
  });

  it("途中で入った接続に届く elapsedMs は整数で、durationMs 以下", async () => {
    // Given
    const { code, a } = await twoDice();
    a.send(roll(2, false));
    await a.take(isDiceWith((v) => v.rolls.length === 1), "a の振り");
    await Bun.sleep(300);

    // When
    const c = await server.connectDice("c");
    c.send({ command: "room.join", code, displayName: "ひかり" });
    const frame = viewOf(await c.take(isDiceWith((v) => v.rolls.length === 1), "途中参加の状態"));

    // Then
    const r = frame.rolls[0];
    expect(Number.isInteger(r?.elapsedMs)).toBe(true);
    expect(r?.elapsedMs).toBeGreaterThan(0);
    expect(r?.elapsedMs).toBeLessThanOrEqual(r?.durationMs ?? -1);
  });
});

describe("改名と退出", () => {
  it("振った人が改名しても前の振りの名前はそのまま。退出した後も、伏せた振りは他人のフレームで伏せたまま", async () => {
    // Given: ハブで作ったルームに、timer の接続（改名・退出の操作役）とダイスの 2 人が居る。いずみが伏せて振る。
    // 名簿の変化はハブの接続へ届く roster で待つ（固定の待ちを置かない）
    const hub = await server.connectHub("hub");
    const created = { code: await hubCreate(hub, "モブ", "あや") };
    const owner = await server.connect("owner");
    await joinRoom(owner, created.code, "かんり");
    const a = await server.connectDice("a");
    const ja = await diceJoin(a, created.code, "いずみ");
    const b = await server.connectDice("b");
    await diceJoin(b, created.code, "かえで");
    a.send(roll(2, true));
    await b.take(isDiceWith((v) => v.rolls.length === 1), "b が伏せた振りを受ける");

    // When: いずみを改名する（名簿の表示名が変わる）→ かえでが振る
    owner.send({ command: "participant.rename", participantId: ja.participantId, displayName: "いずみ改" });
    // 改名が名簿に届いたことを待つ（届いていなければ、下の「名前はそのまま」が恒真になる）
    await hub.take(
      (m) =>
        m.type === "roster" &&
        m.room.participants.some((p) => p.participantId === ja.participantId && p.displayName === "いずみ改"),
      "改名の名簿",
    );
    b.send(roll(1, false));
    const afterRename = viewOf(await b.take(isDiceWith((v) => v.rolls.length === 2), "改名の後の振り"));

    // Then: 前の振りの名前は振った時点のまま
    expect(afterRename.rolls[0]?.by.name).toBe("いずみ");

    // When: いずみを退出させ、かえでがもう一度（転がり終わるのを待たずに別の人として）新しい接続で入る
    owner.send({ command: "participant.remove", participantId: ja.participantId });
    // 退出が名簿に届いたことを待つ（名簿に居ない人の振りを見る場面になっていること）
    await hub.take(
      (m) => m.type === "roster" && !m.room.participants.some((p) => p.participantId === ja.participantId),
      "退出の名簿",
    );
    const c = await server.connectDice("c");
    await diceJoin(c, created.code, "ひかり");
    await settle(c);

    // Then: いずみの振りを含むフレームが 1 つ以上あり（空振りにしない）、そのすべてで伏せたまま
    const withHidden = diceRaw(c)
      .map((raw) => (JSON.parse(raw) as { state: DiceView }).state)
      .flatMap((state) => state.rolls.filter((r) => r.by.name === "いずみ"));
    expect(withHidden.length).toBeGreaterThan(0);
    for (const hidden of withHidden) {
      expect(JSON.stringify(hidden)).not.toContain("\"value\"");
      expect(JSON.stringify(hidden)).not.toContain("\"total\"");
    }
  });
});
