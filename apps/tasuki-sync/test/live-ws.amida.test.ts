/**
 * あみだくじの接続（`?tool=amida`）を実 WebSocket 越しに確かめる（#735）。
 *
 * `amida-handlers.test.ts` は `handleMessage()` を直接呼び、送信を記録で観測する。ここが見るのは別の 1 点 ——
 * 「`WsAdapter` → `amida-handlers` → 名簿・配信の宛先 → 実ソケット」の**配線**がつながっているか。
 * 特に **伏せる回の、縦線と行き先の対応（slots・permutation）と結果が、開く前にどの接続へも届かないこと**
 * （途中で入った人の最初の 1 通・再接続・名簿の変化での配り直しを含む）は、**届いたフレームの生テキストで調べる**
 * （パースした値だけで見ない）。行き先の名前は用意の段から全員へ届く（#784）。
 *
 * ## 待つのは 1 か所だけ
 *
 * サーバーの時計はここから差し込めない。演出の途中の入れ替えが拒まれ、終わった後なら届くことは、
 * 縦線 2 本の演出の長さ（`revealDurationMs(2)`）だけ本物の時間で待って見る（ほかの場面は待たない）。
 */
import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import * as v from "valibot";
import { AmidaFrameSchema, revealDurationMs, type RoundView } from "@tasuki/amida-core";
import {
  LiveSetupError,
  joinRoom,
  startLiveSyncServer,
  type AmidaReceived,
  type LiveAmidaClient,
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

/** 伏せる行き先の名前（生テキストに出ないことを見る。ほかの語と取り違えない綴り） */
const SECRET_A = "ひみつのおにわ";
const SECRET_B = "かくれたまど";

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

/** あみだの接続でルームへ参加する。参加後の `amida` フレームまで読み進める。 */
async function amidaJoin(
  client: LiveAmidaClient,
  code: string,
  displayName: string,
  resumeToken?: string,
): Promise<Joined> {
  client.send({ command: "room.join", code, displayName, ...(resumeToken === undefined ? {} : { resumeToken }) });
  const joined = await client.take((m) => m.type === "room.joined" || m.type === "error", "room.joined");
  if (joined.type !== "room.joined") {
    throw new LiveSetupError(`room.join("${displayName}") が ${joined.type === "error" ? joined.code : joined.type} で失敗した`);
  }
  await client.take((m) => m.type === "amida", "参加直後の状態");
  return { participantId: joined.participantId, resumeToken: joined.resumeToken };
}

type AmidaFrame = Extract<AmidaReceived, { type: "amida" }>;
const frameOf = (m: AmidaReceived): AmidaFrame => m as AmidaFrame;
const isAmidaWith =
  (pred: (f: AmidaFrame) => boolean) =>
  (m: AmidaReceived): boolean =>
    m.type === "amida" && pred(frameOf(m));
const roundOf = (m: AmidaReceived): RoundView => {
  const round = frameOf(m).round;
  if (round === null) throw new LiveSetupError("回が無い");
  return round;
};

/** そのクライアントへ届いた `amida` フレームの**生テキスト**。 */
const amidaRaw = (c: LiveAmidaClient): string[] =>
  c.rawFrames.filter((t) => (JSON.parse(t) as { type: string }).type === "amida");

/** 新しいフレームが 150ms 届かなくなるまで待つ（最後の参加で起きる名簿の配信が届き終わるのを待つ）。 */
async function settle(client: LiveAmidaClient): Promise<void> {
  let seen = -1;
  while (seen !== client.received.length) {
    seen = client.received.length;
    await Bun.sleep(150);
  }
}

/** 生テキストに `result`・`slots`・`permutation` のキーが無いこと（行き先の名前の一覧 `destinations` は載る） */
function expectHidden(raws: string[]): void {
  expect(raws.length).toBeGreaterThan(0);
  for (const raw of raws) {
    expect(raw).not.toContain("\"result\"");
    // 横線は選ぶ段から配るが、下の位置と行き先の対応（slots）・列と行き先の対応（permutation）は開くまで無い
    expect(raw).not.toContain("\"slots\"");
    expect(raw).not.toContain("\"permutation\"");
  }
  // 始めた後の最後の 1 通には横線がある（回の無い最初の 1 通には無い）
  expect(raws[raws.length - 1]).toContain("\"ladder\"");
}

const rowsOf = () => [
  { id: "r0", name: SECRET_A, count: 1 },
  { id: "r1", name: SECRET_B, count: 1 },
];

/**
 * 用意を共有してから、届いた版で始める（`amida.draft` → 自分に届いた用意の版を待つ → `amida.start { rev }`）。
 * `everyone` は名簿に居るあみだの参加者の ID。`memberIds` に無い人を「外した人」にする。
 */
async function begin(client: LiveAmidaClient, everyone: string[], memberIds: string[], hidden = true): Promise<void> {
  client.send({
    command: "amida.draft",
    seq: 0,
    rows: rowsOf(),
    excluded: everyone.filter((id) => !memberIds.includes(id)),
    guests: [],
    hidden,
  });
  const f = frameOf(await client.take(isAmidaWith((x) => x.draft?.rows.length === 2 && x.draft.hidden === hidden), "用意の共有"));
  client.send({ command: "amida.start", rev: f.draft?.rev ?? -1, members: memberIds });
}

/** 2 本のあみだの接続を同じルームへ参加させる。 */
async function twoAmida() {
  const hub = await server.connectHub("hub");
  const code = await hubCreate(hub, "モブ", "あや");
  const a = await server.connectAmida("a");
  const ja = await amidaJoin(a, code, "いずみ");
  const b = await server.connectAmida("b");
  const jb = await amidaJoin(b, code, "かえで");
  return { hub, code, a, b, ja, jb };
}

/** 2 人で伏せて始め、両方に選ぶ段の回が届くまで待つ */
async function twoPicking() {
  const ctx = await twoAmida();
  const ids = [ctx.ja.participantId, ctx.jb.participantId];
  await begin(ctx.a, ids, ids);
  await ctx.a.take(isAmidaWith((f) => f.round?.phase === "picking"), "a の選ぶ段");
  await ctx.b.take(isAmidaWith((f) => f.round?.phase === "picking"), "b の選ぶ段");
  return ctx;
}

describe("あみだの配信", () => {
  it("参加すると開いている参加者（present）に載り、ハブの接続には amida フレームが届かない。フレームは契約のスキーマに合う", async () => {
    // Given / When: 2 人があみだの接続で入る
    const { hub, b } = await twoAmida();
    await settle(b);

    // Then
    const last = frameOf(b.received.filter((m) => m.type === "amida").at(-1) as AmidaReceived);
    expect(last.present.map((p) => p.name)).toEqual(["いずみ", "かえで"]);
    for (const raw of amidaRaw(b)) expect(v.is(AmidaFrameSchema, JSON.parse(raw))).toBe(true);
    await Bun.sleep(200);
    expect(hub.received.map((m) => m.type)).not.toContain("amida");
  });

  it("あみだの接続が切れると、残った接続へ present を配り直す（名簿の変化）", async () => {
    // Given
    const { a, b } = await twoAmida();

    // When
    await b.close();

    // Then
    const f = await a.take(isAmidaWith((x) => x.present.length === 1), "切断の後の配り直し");
    expect(frameOf(f).present.map((p) => p.name)).toEqual(["いずみ"]);
  });
});

describe("伏せて始める", () => {
  it("選んでいる間、どの接続のフレームの生テキストにも行き先の名前と result のキーが無い（途中で入った人の最初の 1 通・再接続を含む）", async () => {
    // Given: いずみ・かえでで伏せて始め、かえでが 1 本選ぶ
    const { code, a, b, ja } = await twoPicking();
    b.send({ command: "amida.claim", line: 1 });
    await a.take(isAmidaWith((f) => f.round?.lines[1]?.owner !== null && f.round?.lines[1]?.owner !== undefined), "a に選んだ縦線");

    // When: 3 人目が途中で入り、いずみが繋ぎ直す
    const c = await server.connectAmida("c");
    await amidaJoin(c, code, "ひかり");
    await a.close();
    const a2 = await server.connectAmida("a2");
    await amidaJoin(a2, code, "いずみ", ja.resumeToken);
    await settle(b);
    await settle(c);
    await settle(a2);

    // Then: 最初の 1 通が選ぶ段の回を持ち（空振りにしない）、どのフレームにも伏せた中身が無い
    expect(roundOf(JSON.parse(amidaRaw(c)[0] ?? "null") as AmidaReceived).phase).toBe("picking");
    expect(roundOf(JSON.parse(amidaRaw(a2)[0] ?? "null") as AmidaReceived).phase).toBe("picking");
    expectHidden(amidaRaw(a));
    expectHidden(amidaRaw(b));
    expectHidden(amidaRaw(c));
    expectHidden(amidaRaw(a2));
  });
});

describe("用意の共有（#784）", () => {
  it("片方の書き換えがもう片方に届く。後から入った接続は最初の 1 通で用意を受け、フレームは契約のスキーマに合う", async () => {
    // Given
    const { code, a, b, ja } = await twoAmida();

    // When: いずみが用意を書き換える
    a.send({ command: "amida.draft", seq: 0, rows: rowsOf(), excluded: [], guests: [], hidden: false });

    // Then: かえでの画面に、いずみが変えたと分かる用意が届く
    const f = frameOf(await b.take(isAmidaWith((x) => x.draft?.rows.length === 2), "b に用意"));
    expect(f.draft).toEqual({
      rows: rowsOf(),
      excluded: [],
      guests: [],
      hidden: false,
      rev: 1,
      editedBy: { id: ja.participantId, name: "いずみ" },
    });

    // When: 3 人目が後から入る
    const c = await server.connectAmida("c");
    await amidaJoin(c, code, "ひかり");
    await settle(c);

    // Then
    const first = JSON.parse(amidaRaw(c)[0] ?? "null") as AmidaReceived;
    expect(frameOf(first).draft?.rows.map((r) => r.name)).toEqual([SECRET_A, SECRET_B]);
    for (const raw of amidaRaw(c)) expect(v.is(AmidaFrameSchema, JSON.parse(raw))).toBe(true);
  });

  it("古い版（rev）で始めると AMIDA_DRAFT_CHANGED で拒まれ、回は始まらない", async () => {
    // Given
    const { a, b } = await twoAmida();
    a.send({ command: "amida.draft", seq: 0, rows: rowsOf(), excluded: [], guests: [], hidden: true });
    await b.take(isAmidaWith((x) => x.draft?.rev === 1), "b に版 1");

    // When
    b.send({ command: "amida.start", rev: 0, members: [] });

    // Then
    const err = await b.take((m) => m.type === "error", "古い版の拒み");
    expect(err.type === "error" ? err.code : "").toBe("AMIDA_DRAFT_CHANGED");
  });

  it("伏せない回: 選ぶ段のフレームに slots があり、開いた後の結果の slots と同じ。伏せる回は選ぶ段に slots が無い", async () => {
    // Given: 伏せない回で始める
    const { a, b, ja, jb } = await twoAmida();
    const ids = [ja.participantId, jb.participantId];
    await begin(a, ids, ids, false);
    const picking = roundOf(await b.take(isAmidaWith((f) => f.round?.phase === "picking"), "b の選ぶ段"));

    // Then: 選ぶ段から行き先が縦線の下に並べられる
    expect(picking.destinations).toEqual([SECRET_A, SECRET_B]);
    expect([...(picking.slots ?? [])].sort()).toEqual([0, 1]);

    // When: 全部埋める
    a.send({ command: "amida.claim", line: 0 });
    b.send({ command: "amida.claim", line: 1 });
    const opened = roundOf(await b.take(isAmidaWith((f) => f.round?.phase === "revealed"), "b に開いた回"));

    // Then: τ は引き直されない
    expect(opened.result?.slots).toEqual(picking.slots ?? []);
    expect(opened.slots).toEqual(picking.slots ?? []);
  });
});

describe("名簿の変化と用意（#784）", () => {
  it("外した人が名簿から去ると、次に配るフレームの用意の外した人から落ちる（版は変わらない）", async () => {
    // Given: かえでを外した用意。ハブで作ったルームに timer の接続（退出の操作役）が居る
    const hub = await server.connectHub("hub");
    const code = await hubCreate(hub, "モブ", "あや");
    const owner = await server.connect("owner");
    await joinRoom(owner, code, "かんり");
    const a = await server.connectAmida("a");
    await amidaJoin(a, code, "いずみ");
    const b = await server.connectAmida("b");
    const jb = await amidaJoin(b, code, "かえで");
    a.send({ command: "amida.draft", seq: 0, rows: rowsOf(), excluded: [jb.participantId], guests: [], hidden: true });
    await a.take(isAmidaWith((f) => f.draft?.excluded.length === 1), "かえでを外した用意");

    // When: かえでを退出させる
    owner.send({ command: "participant.remove", participantId: jb.participantId });

    // Then
    const f = frameOf(await a.take(isAmidaWith((x) => !x.present.some((p) => p.id === jb.participantId)), "退出の後の配り直し"));
    expect(f.draft?.excluded).toEqual([]);
    expect(f.draft?.rev).toBe(1);
  });
});

describe("選ぶ・開く", () => {
  it("2 人が同じ縦線を同時に選ぶと、片方だけが通り、もう片方は AMIDA_LINE_TAKEN で拒まれる", async () => {
    // Given
    const { a, b, ja, jb } = await twoPicking();

    // When: 2 人が同じ縦線を続けて送る
    a.send({ command: "amida.claim", line: 0 });
    b.send({ command: "amida.claim", line: 0 });

    // Then: 縦線 0 の持ち主は 1 人で、もう 1 人に拒みが届く
    const f = await a.take(isAmidaWith((x) => x.round?.lines[0]?.owner != null), "縦線 0 が埋まる");
    const owner = roundOf(f).lines[0]?.owner;
    expect([ja.participantId, jb.participantId]).toContain(owner ?? "");
    const loser = owner === ja.participantId ? b : a;
    const err = await loser.take((m) => m.type === "error", "後に届いた方の拒み");
    expect(err.type === "error" ? err.code : "").toBe("AMIDA_LINE_TAKEN");
    await settle(a);
    expect(roundOf(a.received.filter((m) => m.type === "amida").at(-1) as AmidaReceived).lines[1]?.owner).toBeNull();
  });

  it("全部埋まると、全員に同じ permutation・owners と行き先が届く。演出の途中の amida.swap は拒まれ、後なら全員へ届く", async () => {
    // Given
    const { a, b } = await twoPicking();

    // When: 2 本とも埋まる
    a.send({ command: "amida.claim", line: 0 });
    await a.take(isAmidaWith((f) => f.round?.lines[0]?.owner != null), "a の縦線");
    b.send({ command: "amida.claim", line: 1 });

    // Then: 開き、全員に同じ結果が届く
    const ra = roundOf(await a.take(isAmidaWith((f) => f.round?.phase === "revealed"), "a に開いた回"));
    const rb = roundOf(await b.take(isAmidaWith((f) => f.round?.phase === "revealed"), "b に開いた回"));
    expect(rb.result?.permutation).toEqual(ra.result?.permutation ?? []);
    expect(rb.result?.owners).toEqual(ra.result?.owners ?? []);
    expect(rb.destinations).toEqual([SECRET_A, SECRET_B]);
    expect(rb.slots).toBeUndefined();
    expect(Number.isInteger(rb.result?.elapsedMs)).toBe(true);

    // When: 演出の途中で入れ替える
    b.send({ command: "amida.swap", a: 0, b: 1 });

    // Then
    const early = await b.take((m) => m.type === "error", "演出の途中の拒み");
    expect(early.type === "error" ? early.code : "").toBe("AMIDA_STILL_REVEALING");

    // When: 演出の後に入れ替える
    await Bun.sleep(revealDurationMs(2) + 100);
    b.send({ command: "amida.swap", a: 0, b: 1 });

    // Then: 全員へ入れ替えた owners が届き、くじで決まった担当は残る
    const swapped = (x: AmidaFrame) => JSON.stringify(x.round?.result?.owners) === JSON.stringify([...(ra.result?.owners ?? [])].reverse());
    const sa = roundOf(await a.take(isAmidaWith(swapped), "a に入れ替え"));
    const sb = roundOf(await b.take(isAmidaWith(swapped), "b に入れ替え"));
    expect(sa.result?.drawnOwners).toEqual(ra.result?.owners ?? []);
    expect(sb.result?.elapsedMs).toBe(sb.result?.durationMs ?? -1);
  });

  it("退出した人の縦線は残り、amida.fill で残りが埋まって開く", async () => {
    // Given: ハブで作ったルームに、timer の接続（退出の操作役）とあみだの 2 人が居る。いずみが 1 本選ぶ
    const hub = await server.connectHub("hub");
    const code = await hubCreate(hub, "モブ", "あや");
    const owner = await server.connect("owner");
    await joinRoom(owner, code, "かんり");
    const a = await server.connectAmida("a");
    const ja = await amidaJoin(a, code, "いずみ");
    const b = await server.connectAmida("b");
    const jb = await amidaJoin(b, code, "かえで");
    const ids = [ja.participantId, jb.participantId];
    await begin(a, ids, ids);
    await b.take(isAmidaWith((f) => f.round?.phase === "picking"), "b の選ぶ段");
    a.send({ command: "amida.claim", line: 0 });
    await b.take(isAmidaWith((f) => f.round?.lines[0]?.owner === ja.participantId), "いずみの縦線");

    // When: いずみを退出させ、かえでがランダムに当てはめる
    owner.send({ command: "participant.remove", participantId: ja.participantId });
    await b.take(isAmidaWith((f) => !f.present.some((p) => p.id === ja.participantId)), "退出の後の配り直し");
    b.send({ command: "amida.fill" });

    // Then: いずみの縦線は残り、残りはかえでが持って開く（名前は始めた時点のまま）
    const r = roundOf(await b.take(isAmidaWith((f) => f.round?.phase === "revealed"), "開いた回"));
    expect(r.lines.map((l) => l.owner)).toEqual([ja.participantId, jb.participantId]);
    expect(r.members.find((m) => m.id === ja.participantId)?.name).toBe("いずみ");
  });
});

describe("ほかの道具の接続", () => {
  it("ダイスの接続から amida.* を送ると INVALID_COMMAND で拒まれ、あみだの接続には何も増えない", async () => {
    // Given
    const { code, a } = await twoAmida();
    const d = await server.connectDice("d");
    d.send({ command: "room.join", code, displayName: "さくら" });
    await d.take((m) => m.type === "room.joined", "ダイスの参加");
    await settle(a);
    const before = amidaRaw(a).length;

    // When
    d.sendRaw(JSON.stringify({ command: "amida.start", rev: 0, members: [] }));

    // Then
    const err = await d.take((m) => m.type === "error", "ダイスの接続の拒み");
    expect(err.type === "error" ? err.code : "").toBe("INVALID_COMMAND");
    await Bun.sleep(200);
    expect(amidaRaw(a)).toHaveLength(before);
  });
});
