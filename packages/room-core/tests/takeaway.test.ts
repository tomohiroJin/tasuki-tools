/**
 * 持ち帰り箱（#741）の型・遷移・スキーマ。
 *
 * 箱はルームごとの「節の並び」で、節は道具の綴り・枠・中身・入れた時刻を持つ。ここは純粋な層で、時計は読まない
 * （`putAt` は呼ぶ側が渡す）。入れた人は持たない（`docs/adr/0038` 決定 2 と同じ。原則 XI）。
 */
import { describe, it, expect } from "vitest";
import * as v from "valibot";
import {
  MAX_TAKEAWAY_SECTION_LENGTH,
  MAX_TAKEAWAY_SECTIONS,
  MAX_TAKEAWAY_TOTAL_LENGTH,
  TAKEAWAY_PUT_MAX_BYTES,
  TakeawayFrameSchema,
  TakeawayPutCommandSchema,
  TakeawayReceiptFrameSchema,
  putSection,
  removeSection,
  takeawayPutCommand,
  type TakeawayBox,
  type TakeawaySection,
} from "../src/takeaway.js";

const section = (tool: string, slot: string, markdown: string, putAt = 1): TakeawaySection => ({
  tool,
  slot,
  markdown,
  putAt,
});

/** 成功を取り出す（失敗なら落とす）。 */
const put = (box: TakeawayBox, s: TakeawaySection): TakeawayBox => {
  const r = putSection(box, s);
  if (r.isErr()) throw new Error(`putSection が失敗した: ${r.error}`);
  return r.value;
};

describe("節を入れる", () => {
  it("Given 空の箱 / When 節を入れる / Then 末尾に足し putAt を持つ", () => {
    const box = put([], section("poker", "estimates", "## 見積もり", 1700));
    expect(box).toEqual([{ tool: "poker", slot: "estimates", markdown: "## 見積もり", putAt: 1700 }]);
  });

  it("Given 同じ道具と枠の節がある / When 入れ直す / Then 位置を保ったまま中身と時刻を替える", () => {
    let box = put([], section("checkin", "checkin", "A", 1));
    box = put(box, section("poker", "estimates", "B", 2));
    box = put(box, section("agenda", "summary", "C", 3));
    const next = put(box, section("poker", "estimates", "B2", 9));
    expect(next.map((s) => `${s.tool}/${s.slot}`)).toEqual(["checkin/checkin", "poker/estimates", "agenda/summary"]);
    expect(next[1]).toEqual({ tool: "poker", slot: "estimates", markdown: "B2", putAt: 9 });
  });

  it("Given 枠だけが違う節がある / When 入れる / Then 別の節として末尾に足す", () => {
    const box = put([], section("checkin", "checkin", "in", 1));
    const next = put(box, section("checkin", "checkout", "out", 2));
    expect(next.map((s) => s.slot)).toEqual(["checkin", "checkout"]);
  });

  it("Given 道具だけが違う節がある / When 同じ枠で入れる / Then 別の節として末尾に足す", () => {
    const box = put([], section("poker", "log", "p", 1));
    const next = put(box, section("dice", "log", "d", 2));
    expect(next.map((s) => s.tool)).toEqual(["poker", "dice"]);
  });

  it("Given 入れる前の箱 / When 入れる / Then 元の箱を書き換えない", () => {
    const box: TakeawayBox = Object.freeze([section("poker", "estimates", "A", 1)]);
    expect(() => putSection(box, section("poker", "estimates", "B", 2))).not.toThrow();
    expect(box[0]?.markdown).toBe("A");
  });

  describe("節の数の上限", () => {
    const fullBox = (): TakeawayBox => {
      let box: TakeawayBox = [];
      for (let i = 0; i < MAX_TAKEAWAY_SECTIONS; i += 1) box = put(box, section("poker", `s${i}`, "x", i));
      return box;
    };

    it("Given 上限の 1 つ手前 / When 新しい枠を入れる / Then 受け付ける（上限ちょうどまで入る）", () => {
      let box: TakeawayBox = [];
      for (let i = 0; i < MAX_TAKEAWAY_SECTIONS - 1; i += 1) box = put(box, section("poker", `s${i}`, "x", i));
      const r = putSection(box, section("poker", "last", "x", 99));
      expect(r.isOk()).toBe(true);
    });

    it("Given 節が上限の数ある / When 新しい枠を入れる / Then full で箱を変えない", () => {
      const box = fullBox();
      const r = putSection(box, section("poker", "extra", "x", 99));
      expect(r.isErr()).toBe(true);
      expect(r._unsafeUnwrapErr()).toBe("full");
      expect(box).toHaveLength(MAX_TAKEAWAY_SECTIONS);
    });

    it("Given 節が上限の数ある / When 既にある枠を入れ直す / Then 受け付ける", () => {
      const r = putSection(fullBox(), section("poker", "s3", "new", 99));
      expect(r.isOk()).toBe(true);
      expect(r._unsafeUnwrap()).toHaveLength(MAX_TAKEAWAY_SECTIONS);
    });
  });

  describe("全体の字数の上限", () => {
    const body = (n: number): string => "a".repeat(n);
    /** 16000・16000・16000・15000・1000 ＝ 64000（上限ちょうど）。 */
    const atLimit = (): TakeawayBox => {
      let box: TakeawayBox = [];
      box = put(box, section("t1", "a", body(16_000), 1));
      box = put(box, section("t2", "a", body(16_000), 2));
      box = put(box, section("t3", "a", body(16_000), 3));
      box = put(box, section("t4", "a", body(15_000), 4));
      box = put(box, section("t5", "a", body(1_000), 5));
      return box;
    };

    it("Given 合計が上限ちょうど / When 同じ長さで入れ直す / Then 受け付ける（以下なら受ける・古い分は数えない）", () => {
      const r = putSection(atLimit(), section("t4", "a", body(15_000), 9));
      expect(r.isOk()).toBe(true);
    });

    it("Given 合計が上限ちょうど / When 1 字増える入れ直しをする / Then full で箱を変えない", () => {
      const box = atLimit();
      const r = putSection(box, section("t4", "a", body(15_001), 9));
      expect(r.isErr()).toBe(true);
      expect(r._unsafeUnwrapErr()).toBe("full");
      expect(box[3]?.markdown).toHaveLength(15_000);
    });

    it("Given 合計が上限ちょうど / When 新しい枠を 1 字入れる / Then full", () => {
      const r = putSection(atLimit(), section("t6", "a", "x", 9));
      expect(r._unsafeUnwrapErr()).toBe("full");
    });

    it("Given 合計が上限の 1 字手前 / When 新しい枠を 1 字入れる / Then 受け付ける", () => {
      const box = put(atLimit().filter((s) => s.tool !== "t5"), section("t5", "a", body(999), 5));
      expect(putSection(box, section("t6", "a", "x", 9)).isOk()).toBe(true);
    });

    it("Given 縮める入れ直し / When 上限いっぱいの箱へ入れる / Then 受け付ける", () => {
      const r = putSection(atLimit(), section("t1", "a", body(10), 9));
      expect(r.isOk()).toBe(true);
    });
  });
});

describe("節を外す", () => {
  it("Given 節がある / When 外す / Then その節だけが消え並びは保つ", () => {
    let box: TakeawayBox = [];
    box = put(box, section("checkin", "checkin", "A", 1));
    box = put(box, section("poker", "estimates", "B", 2));
    box = put(box, section("agenda", "summary", "C", 3));
    const next = removeSection(box, "poker", "estimates");
    expect(next.map((s) => s.tool)).toEqual(["checkin", "agenda"]);
  });

  it("Given 道具だけ合う別の枠 / When 外す / Then 別の枠の節は残る", () => {
    let box: TakeawayBox = [];
    box = put(box, section("checkin", "checkin", "A", 1));
    box = put(box, section("checkin", "checkout", "B", 2));
    expect(removeSection(box, "checkin", "checkin").map((s) => s.slot)).toEqual(["checkout"]);
  });

  it("Given 無い枠 / When 外す / Then 同じ箱を返す", () => {
    const box = put([], section("poker", "estimates", "A", 1));
    expect(removeSection(box, "poker", "nope")).toBe(box);
  });
});

describe("送る前の組み立て", () => {
  /** 1 節の字数は内で、JSON の長さだけが上限に近づく中身を作る。 */
  const overheadBytes = (slot: string): number =>
    new TextEncoder().encode(JSON.stringify({ command: "takeaway.put", slot, markdown: "" })).length;

  it("Given 1 節の上限ちょうどの中身 / When 送る命令を作る / Then 命令を返す", () => {
    const cmd = takeawayPutCommand("log", "a".repeat(MAX_TAKEAWAY_SECTION_LENGTH));
    expect(cmd).toEqual({ command: "takeaway.put", slot: "log", markdown: "a".repeat(MAX_TAKEAWAY_SECTION_LENGTH) });
  });

  it("Given 上限を 1 字超える中身 / When 送る命令を作る / Then null", () => {
    expect(takeawayPutCommand("log", "a".repeat(MAX_TAKEAWAY_SECTION_LENGTH + 1))).toBeNull();
  });

  it("Given 字数は内だが JSON のバイト数が上限を超える / When 送る命令を作る / Then null", () => {
    // 制御文字は JSON で 6 バイトに逃がされる。11000 字（字数の上限の内）で約 66000 バイト。
    expect(takeawayPutCommand("log", "\u0000".repeat(11_000))).toBeNull();
  });

  it("Given JSON のバイト数が上限ちょうど / When 送る命令を作る / Then 命令を返し 1 バイト増えると null", () => {
    const fixed = "\u0000".repeat(10_000); // 60000 バイト
    const pad = TAKEAWAY_PUT_MAX_BYTES - overheadBytes("log") - 60_000;
    expect(takeawayPutCommand("log", fixed + "a".repeat(pad))).not.toBeNull();
    expect(takeawayPutCommand("log", fixed + "a".repeat(pad + 1))).toBeNull();
  });

  it("Given 空の中身 / When 送る命令を作る / Then null（空の文は送らない）", () => {
    expect(takeawayPutCommand("log", "")).toBeNull();
  });

  it("Given 枠の綴りが規則に合わない / When 送る命令を作る / Then null", () => {
    expect(takeawayPutCommand("Log", "x")).toBeNull();
  });
});

describe("takeaway.put の契約", () => {
  const ok = { command: "takeaway.put", slot: "estimates", markdown: "## 見積もり" };

  it("Given 正しい命令 / When 検証する / Then 通る", () => {
    expect(v.safeParse(TakeawayPutCommandSchema, ok).success).toBe(true);
  });

  it("Given 余剰の項目つき / When 検証する / Then 拒む（strict）", () => {
    expect(v.safeParse(TakeawayPutCommandSchema, { ...ok, tool: "poker" }).success).toBe(false);
  });

  it("Given 空の中身 / When 検証する / Then 拒む", () => {
    expect(v.safeParse(TakeawayPutCommandSchema, { ...ok, markdown: "" }).success).toBe(false);
  });

  it("Given 空白だけの中身 / When 検証する / Then 受ける（形だけを見る）", () => {
    expect(v.safeParse(TakeawayPutCommandSchema, { ...ok, markdown: " " }).success).toBe(true);
  });

  it("Given 1 節の上限ちょうどと 1 字超え / When 検証する / Then 超えると拒む", () => {
    const at = "a".repeat(MAX_TAKEAWAY_SECTION_LENGTH);
    expect(v.safeParse(TakeawayPutCommandSchema, { ...ok, markdown: at }).success).toBe(true);
    expect(v.safeParse(TakeawayPutCommandSchema, { ...ok, markdown: `${at}a` }).success).toBe(false);
  });

  it.each(["Estimates", "1abc", "a b", "a_b", "", "a".repeat(25), "あ"])("Given 規則に合わない枠 %j / When 検証する / Then 拒む", (slot) => {
    expect(v.safeParse(TakeawayPutCommandSchema, { ...ok, slot }).success).toBe(false);
  });

  it.each(["a", "a-1", "a".repeat(24), "checkout"])("Given 規則に合う枠 %j / When 検証する / Then 通る", (slot) => {
    expect(v.safeParse(TakeawayPutCommandSchema, { ...ok, slot }).success).toBe(true);
  });
});

describe("箱のフレームと受け取りの返事", () => {
  it("Given 箱のフレーム / When 検証する / Then 通り 未知の項目を残しても受ける（非 strict）", () => {
    const frame = {
      type: "takeaway",
      sections: [{ tool: "poker", slot: "estimates", markdown: "## x", putAt: 5, extra: 1 }],
      future: true,
    };
    expect(v.safeParse(TakeawayFrameSchema, frame).success).toBe(true);
  });

  it("Given 節の形が壊れた箱 / When 検証する / Then 拒む", () => {
    expect(v.safeParse(TakeawayFrameSchema, { type: "takeaway", sections: [{ tool: "poker" }] }).success).toBe(false);
    expect(v.safeParse(TakeawayFrameSchema, { type: "takeaway" }).success).toBe(false);
  });

  it("Given 空の並び / When 検証する / Then 通る", () => {
    expect(v.safeParse(TakeawayFrameSchema, { type: "takeaway", sections: [] }).success).toBe(true);
  });

  it("Given 知らない result の受け取り / When 検証する / Then 通る（後から値を足しても古い画面が捨てない）", () => {
    expect(v.safeParse(TakeawayReceiptFrameSchema, { type: "takeaway.receipt", slot: "log", result: "future-value" }).success).toBe(true);
  });

  it("Given slot の無い受け取り / When 検証する / Then 通る", () => {
    expect(v.safeParse(TakeawayReceiptFrameSchema, { type: "takeaway.receipt", result: "invalid" }).success).toBe(true);
  });

  it("Given result の無い受け取り / When 検証する / Then 拒む", () => {
    expect(v.safeParse(TakeawayReceiptFrameSchema, { type: "takeaway.receipt", slot: "log" }).success).toBe(false);
  });
});

describe("上限の定数", () => {
  it("Given 設計の値 / When 読む / Then 1 節 16000・合計 64000・12 節・バイト 61440", () => {
    expect(MAX_TAKEAWAY_SECTION_LENGTH).toBe(16_000);
    expect(MAX_TAKEAWAY_TOTAL_LENGTH).toBe(64_000);
    expect(MAX_TAKEAWAY_SECTIONS).toBe(12);
    expect(TAKEAWAY_PUT_MAX_BYTES).toBe(61_440);
  });
});
