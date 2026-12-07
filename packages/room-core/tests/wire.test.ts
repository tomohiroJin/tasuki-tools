/**
 * 名簿の wire の契約（#95 S5a）。
 *
 * **通る形と落ちる形を対で置く。** 片方だけだと、スキーマが何も検めていなくても
 * （あるいは何もかも落としていても）緑になる。
 */
import { describe, it, expect } from "vitest";
import * as v from "valibot";
import {
  HubCommandSchema,
  HubServerMsgSchema,
  isHubCommand,
  MAX_CALL_TOOL_LENGTH,
  RoomCallFrameSchema,
  type RosterRoom,
} from "../src/wire.js";
import { MAX_PASSPHRASE } from "../src/passphrase.js";

/**
 * 名簿は `roster` メッセージとしてだけ運ばれる（スキーマ単体は公開していない）。
 * 利用者が実際に通す経路で検証する。
 */
const parseRoster = (room: unknown) => v.safeParse(HubServerMsgSchema, { type: "roster", room });

const roster: RosterRoom = {
  code: "朝会モブ-a1b2",
  participants: [
    { participantId: "p1", displayName: "あや", presence: "online", tools: ["timer"] },
    { participantId: "p2", displayName: "いずみ", presence: "online", tools: [] },
  ],
};

describe("名簿の wire", () => {
  it("Given 名簿の形をした値 / When 検証する / Then 通る", () => {
    expect(parseRoster(roster).success).toBe(true);
  });

  it("Given 項目の欠けた参加者 / When 検証する / Then 落ちる", () => {
    // Given（準備）: displayName が無い
    const broken = {
      code: "R",
      participants: [{ participantId: "p1", presence: "online", tools: [] }],
    };

    // When / Then（操作）: 境界の検証はここで効く（原則 IV）
    expect(parseRoster(broken).success).toBe(false);
  });

  it("Given 未知の項目が増えた名簿 / When 検証する / Then 通る（古い画面を壊さない）", () => {
    // Given（準備）: サーバーが後から足した項目
    const future = { ...roster, hint: "後から足した" };

    // When / Then（操作）: 非 strict なので、項目が増えてもフレームごと捨てない
    expect(parseRoster(future).success).toBe(true);
  });

  it("Given 値域の外の presence / When 検証する / Then 落ちる", () => {
    // Given（準備）: S4b で導出にしたので idle は作れない
    const broken = {
      code: "R",
      participants: [{ participantId: "p1", displayName: "あ", presence: "idle", tools: [] }],
    };

    // When / Then（操作）
    expect(parseRoster(broken).success).toBe(false);
  });
});

describe("ハブのコマンド", () => {
  it("Given 作成と参加 / When 検証する / Then どちらも通る", () => {
    // Given（準備）: 復帰の組と合言葉は任意
    const create = { command: "room.create", roomName: "朝会モブ", displayName: "あや" };
    const join = { command: "room.join", code: "R", displayName: "いずみ", resumeToken: "t" };

    // When / Then（操作）
    expect(v.safeParse(HubCommandSchema, create).success).toBe(true);
    expect(v.safeParse(HubCommandSchema, join).success).toBe(true);
  });

  it("Given 知らないコマンド / When 検証する / Then 落ちる", () => {
    expect(v.safeParse(HubCommandSchema, { command: "timer.start" }).success).toBe(false);
  });

  it("Given ルームコードが空の参加 / When 検証する / Then 落ちる", () => {
    // Given（準備）: 空のコードで名簿を引かせない（存在しないルームの探索に使われる）
    const join = { command: "room.join", code: "", displayName: "あ" };

    // When / Then（操作）
    expect(v.safeParse(HubCommandSchema, join).success).toBe(false);
  });

  it("Given 上限ちょうどと 1 字超えの合言葉の参加 / When 検証する / Then 上限ちょうどは通り、超えると落ちる（#377）", () => {
    // Given（準備）: timer の入口と同じ上限（room-core の 1 つの値）
    const joinWith = (passphrase: string) => ({ command: "room.join", code: "R", displayName: "あ", passphrase });

    // When / Then（操作）
    expect(v.safeParse(HubCommandSchema, joinWith("a".repeat(MAX_PASSPHRASE))).success).toBe(true);
    expect(v.safeParse(HubCommandSchema, joinWith("a".repeat(MAX_PASSPHRASE + 1))).success).toBe(false);
  });
});

describe("ハブへのサーバーメッセージ", () => {
  it("Given 4 種のメッセージ / When 検証する / Then すべて通る", () => {
    // Given（準備）: 復帰の組を返す 2 種・名簿・エラー
    const msgs = [
      { type: "room.created", code: "R", participantId: "p1", resumeToken: "t" },
      { type: "room.joined", code: "R", participantId: "p1", resumeToken: "t" },
      { type: "roster", room: roster },
      { type: "error", code: "ROOM_NOT_FOUND", message: "見つかりません" },
    ];

    // When / Then（操作）
    for (const msg of msgs) {
      expect(v.safeParse(HubServerMsgSchema, msg).success, JSON.stringify(msg)).toBe(true);
    }
  });

  it("Given 復帰トークンの無い room.joined / When 検証する / Then 落ちる", () => {
    // Given（準備）: トークンが欠けたまま保存すると、次に開いたとき別人として join する
    const msg = { type: "room.joined", code: "R", participantId: "p1" };

    // When / Then（操作）
    expect(v.safeParse(HubServerMsgSchema, msg).success).toBe(false);
  });
});

/**
 * ルームの生死の照会（#274）。**名前を受け取らない。**
 *
 * 通る形と落ちる形を対で置く（このファイルの冒頭の規律）。
 */
describe("生死の照会の wire", () => {
  it("Given コードだけの照会 / When 検証する / Then 通る", () => {
    const parsed = v.safeParse(HubCommandSchema, { command: "room.check", code: "朝会モブ-a1b2" });

    expect(parsed.success).toBe(true);
  });

  it("Given 空のコード / When 検証する / Then 落ちる", () => {
    // 空文字を通すと、サーバーが必ず ROOM_NOT_FOUND を返す問い合わせでバケツを消費できる
    const parsed = v.safeParse(HubCommandSchema, { command: "room.check", code: "" });

    expect(parsed.success).toBe(false);
  });

  it("Given 表示名を混ぜた照会 / When 検証する / Then 落ちる", () => {
    // **照会は名前を受け取らない。** 余剰フィールドを通すと、
    // 「名乗らずに尋ねる」という性質が wire の側から崩れる
    const parsed = v.safeParse(HubCommandSchema, {
      command: "room.check",
      code: "朝会モブ-a1b2",
      displayName: "あや",
    });

    expect(parsed.success).toBe(false);
  });
});

/**
 * 合言葉の設定・解除（#638）。timer のコマンドだった `room.passphrase.set` を、ルーム（ハブ）の言葉へ移した。
 * 在室の接続から届くので `code` を持たない（宛先は接続が決める）。
 */
describe("合言葉の設定の wire", () => {
  it("Given 合言葉つきの設定 / When 検証する / Then 通る", () => {
    const parsed = v.safeParse(HubCommandSchema, { command: "room.passphrase.set", passphrase: "ひらけごま" });

    expect(parsed.success).toBe(true);
  });

  it("Given 空文字（解除） / When 検証する / Then 通る", () => {
    const parsed = v.safeParse(HubCommandSchema, { command: "room.passphrase.set", passphrase: "" });

    expect(parsed.success).toBe(true);
  });

  it("Given 上限ちょうど / 上限超え / When 検証する / Then 前者は通り後者は落ちる", () => {
    const at = v.safeParse(HubCommandSchema, { command: "room.passphrase.set", passphrase: "a".repeat(MAX_PASSPHRASE) });
    const over = v.safeParse(HubCommandSchema, {
      command: "room.passphrase.set",
      passphrase: "a".repeat(MAX_PASSPHRASE + 1),
    });

    expect(at.success).toBe(true);
    expect(over.success).toBe(false);
  });

  it("Given 合言葉の無い設定 / When 検証する / Then 落ちる", () => {
    expect(v.safeParse(HubCommandSchema, { command: "room.passphrase.set" }).success).toBe(false);
  });

  it("Given 余剰フィールド（code）を混ぜた設定 / When 検証する / Then 落ちる", () => {
    // 宛先は接続が決める。コードを受け取ると、別ルームの合言葉を書き換える経路の入口になる
    const parsed = v.safeParse(HubCommandSchema, { command: "room.passphrase.set", passphrase: "x", code: "R" });

    expect(parsed.success).toBe(false);
  });
});

/**
 * 全員を同じ道具へ呼ぶ（#677）。コマンドは新設なので strict（`docs/adr/0011` 決定 2）。
 * 道具の綴りが実在するかはサーバーが決める（この文脈は綴りを知らない）ので、ここは形と長さだけを見る。
 */
describe("呼びかけのコマンドの wire", () => {
  it("Given 道具を指した呼びかけ / When 検証する / Then 通る", () => {
    expect(v.safeParse(HubCommandSchema, { command: "room.call", tool: "poker" }).success).toBe(true);
  });

  it("Given 空の道具 / When 検証する / Then 落ちる", () => {
    expect(v.safeParse(HubCommandSchema, { command: "room.call", tool: "" }).success).toBe(false);
  });

  it("Given 上限ちょうどと 1 字超えの道具 / When 検証する / Then 上限ちょうどは通り、超えると落ちる", () => {
    const at = "t".repeat(MAX_CALL_TOOL_LENGTH);
    expect(v.safeParse(HubCommandSchema, { command: "room.call", tool: at }).success).toBe(true);
    expect(v.safeParse(HubCommandSchema, { command: "room.call", tool: `${at}t` }).success).toBe(false);
  });

  it("Given 道具の無い呼びかけ / When 検証する / Then 落ちる", () => {
    expect(v.safeParse(HubCommandSchema, { command: "room.call" }).success).toBe(false);
  });

  it("Given 余剰フィールド（code）を混ぜた呼びかけ / When 検証する / Then 落ちる", () => {
    expect(v.safeParse(HubCommandSchema, { command: "room.call", tool: "poker", code: "R" }).success).toBe(false);
  });
});

/**
 * 呼びかけの知らせ（#677）。**ルームの全接続へ届く**ので、ハブの言葉（`HubServerMsg`）とは別のフレームにして、
 * 各画面が自分の契約より先に見分ける（お題の `topic` フレームと同じ置き方）。
 * サーバーから画面へ送る言葉なので非 strict（このファイルの冒頭の規律）。
 */
describe("呼びかけの知らせの wire", () => {
  const frame = { type: "room.call", call: { tool: "poker", fromParticipantId: "p1", fromName: "あや" } };

  it("Given 呼びかけの知らせ / When 検証する / Then 通り値が残る", () => {
    const parsed = v.safeParse(RoomCallFrameSchema, frame);
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.output.call).toEqual(frame.call);
  });

  it("Given 未知の項目が増えた知らせ（新しいサーバー） / When 検証する / Then 通る", () => {
    expect(v.safeParse(RoomCallFrameSchema, { ...frame, call: { ...frame.call, at: 1 }, extra: true }).success).toBe(true);
  });

  it.each([
    ["道具", { ...frame.call, tool: "" }],
    ["呼んだ人の ID", { ...frame.call, fromParticipantId: "" }],
    ["呼んだ人の名前", { ...frame.call, fromName: "" }],
  ])("Given %s が空の知らせ / When 検証する / Then 落ちる", (_name, call) => {
    expect(v.safeParse(RoomCallFrameSchema, { type: "room.call", call }).success).toBe(false);
  });

  it("Given 別の type / When 検証する / Then 落ちる（お題やハブの言葉と取り違えない）", () => {
    expect(v.safeParse(RoomCallFrameSchema, { ...frame, type: "roster" }).success).toBe(false);
  });

  it("Given 呼んだ人への受け付け / When ハブの言葉として検証する / Then 通り、道具が空なら落ちる", () => {
    expect(v.safeParse(HubServerMsgSchema, { type: "room.called", tool: "poker" }).success).toBe(true);
    expect(v.safeParse(HubServerMsgSchema, { type: "room.called", tool: "" }).success).toBe(false);
  });

  it("Given 呼びかけの知らせ / When ハブの言葉として検証する / Then 落ちる（古い玄関は黙って捨てる）", () => {
    expect(v.safeParse(HubServerMsgSchema, frame).success).toBe(false);
  });
});

/**
 * 持ち帰り箱の節を外すコマンド（#741）。ハブの言葉なので、道具の接続は `isHubCommand` で既定で拒む。
 * 宛先は接続が決めるので `code` を持たない（持つと別ルームの箱を書き換える経路になる）。
 */
describe("持ち帰りの節を外すコマンドの wire", () => {
  const ok = { command: "takeaway.remove", tool: "poker", slot: "estimates" };

  it("Given 道具と枠を指した命令 / When 検証する / Then 通る", () => {
    expect(v.safeParse(HubCommandSchema, ok).success).toBe(true);
  });

  it("Given 余剰フィールド（code）を混ぜた命令 / When 検証する / Then 落ちる", () => {
    expect(v.safeParse(HubCommandSchema, { ...ok, code: "R" }).success).toBe(false);
  });

  it("Given 道具か枠の無い命令 / When 検証する / Then 落ちる", () => {
    expect(v.safeParse(HubCommandSchema, { command: "takeaway.remove", slot: "estimates" }).success).toBe(false);
    expect(v.safeParse(HubCommandSchema, { command: "takeaway.remove", tool: "poker" }).success).toBe(false);
  });

  it("Given 空か長すぎる道具 / When 検証する / Then 落ちる", () => {
    expect(v.safeParse(HubCommandSchema, { ...ok, tool: "" }).success).toBe(false);
    expect(v.safeParse(HubCommandSchema, { ...ok, tool: "t".repeat(MAX_CALL_TOOL_LENGTH + 1) }).success).toBe(false);
  });

  it("Given 枠の綴りの規則に合わない枠 / When 検証する / Then 落ちる", () => {
    expect(v.safeParse(HubCommandSchema, { ...ok, slot: "Estimates" }).success).toBe(false);
  });
});

describe("名簿の合言葉の印", () => {
  it("Given passphraseProtected を持つ名簿 / When 検証する / Then 通り値が残る", () => {
    const parsed = parseRoster({ ...roster, passphraseProtected: true });

    expect(parsed.success).toBe(true);
    if (parsed.success && parsed.output.type === "roster") {
      expect(parsed.output.room.passphraseProtected).toBe(true);
    }
  });

  it("Given 印の無い名簿（古いサーバー） / When 検証する / Then 通る", () => {
    expect(parseRoster(roster).success).toBe(true);
  });

  it("Given 真偽値でない印 / When 検証する / Then 落ちる", () => {
    expect(parseRoster({ ...roster, passphraseProtected: "yes" }).success).toBe(false);
  });
});

/**
 * 道具の接続（timer 以外）が受ける言葉は、ハブの言葉との和である。ハブの言葉のうち道具の接続が受けてよいのは
 * `room.join` だけで、残りは「ハブだけの言葉」として既定で拒む。新しいハブのコマンドを足したら、ここに載る
 * （`HUB_COMMAND_NAMES` が `HubCommand` の全件を要求するので、足し忘れは型検査で落ちる）。
 */
describe("isHubCommand", () => {
  it.each([
    ["room.create", { command: "room.create", roomName: "r", displayName: "d" }],
    ["room.join", { command: "room.join", code: "R", displayName: "d" }],
    ["room.check", { command: "room.check", code: "R" }],
    ["room.passphrase.set", { command: "room.passphrase.set", passphrase: "p" }],
    ["room.call", { command: "room.call", tool: "poker" }],
    ["takeaway.remove", { command: "takeaway.remove", tool: "poker", slot: "estimates" }],
  ])("Given ハブの言葉 %s / When 見分ける / Then true", (_name, cmd) => {
    expect(isHubCommand(cmd as { command: string })).toBe(true);
  });

  it("Given 道具の言葉 / When 見分ける / Then false", () => {
    expect(isHubCommand({ command: "takeaway.put" })).toBe(false);
    expect(isHubCommand({ command: "topic.set" })).toBe(false);
    expect(isHubCommand({ command: "checkin.method.choose" })).toBe(false);
  });
});
