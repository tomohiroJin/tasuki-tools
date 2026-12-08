import { describe, expect, it } from "vitest";
import { castVote, closePoll, toView, type SeatInput, type VoteState } from "../src/index.js";
import { empty, opened, seats } from "./support/fixtures.js";

const cast = (s: VoteState, voterId: string, choices: number[]): VoteState =>
  castVote(s, { seq: s.poll!.seq, voterId, choices })._unsafeUnwrap();

const close = (s: VoteState, at: readonly SeatInput[] = seats): VoteState =>
  closePoll(s, { seq: s.poll!.seq, seats: at })._unsafeUnwrap();

describe("toView（投票が無い）", () => {
  it("poll は null", () => {
    expect(toView(empty, "p-a", seats)).toEqual({ you: "p-a", poll: null });
  });
});

describe("toView（open）", () => {
  const s = cast(cast(cast(opened(empty, { multiple: true }), "p-a", [0, 2]), "p-b", [1]), "p-d", [2]);

  it("在席の人と入れ終えたか・何人中何人・自分の票を出す", () => {
    const v = toView(s, "p-a", seats);
    expect(v.you).toBe("p-a");
    expect(v.poll).toEqual({
      seq: 1,
      question: "どれにする？",
      options: ["A", "B", "C"],
      multiple: true,
      visibility: "anonymous",
      openedByName: "名-あ",
      status: "open",
      voters: [
        { id: "p-a", name: "名-あ", voted: true },
        { id: "p-b", name: "名-い", voted: true },
        { id: "p-c", name: "名-う", voted: false },
      ],
      votedCount: 2,
      voterCount: 3,
      yourChoices: [0, 2],
    });
  });

  it("result のキーを作らない", () => {
    expect("result" in toView(s, "p-a", seats).poll!).toBe(false);
  });

  it("入れていなければ yourChoices は null", () => {
    expect(toView(s, "p-c", seats).poll!.yourChoices).toBeNull();
  });

  it("他人の票の中身はどこにも載らない〈m4480〉", () => {
    const v = toView(s, "p-c", seats);
    expect(JSON.stringify(v)).not.toMatch(/\[0,2\]|\[1\]|\[2\]/);
  });

  it("voters は seats の写しで、名前の変化はそのまま映る", () => {
    const renamed = seats.map((x) => (x.id === "p-b" ? { ...x, name: "新" } : x));
    expect(toView(s, "p-a", renamed).poll!.voters[1]).toEqual({ id: "p-b", name: "新", voted: true });
  });
});

describe("toView（closed）", () => {
  const votes = (s: VoteState): VoteState => cast(cast(cast(s, "p-a", [0]), "p-b", [2]), "p-d", [0]);

  it("匿名: 選択肢の順の票数と入れた人の数。names のキーを作らない〈m4481〉", () => {
    const s = close(votes(opened()));
    const v = toView(s, "p-b", seats).poll!;
    expect(v.status).toBe("closed");
    expect(v.result).toEqual({ ballots: 3, tallies: [{ count: 2 }, { count: 0 }, { count: 1 }] });
    for (const t of v.result!.tallies) expect("names" in t).toBe(false);
    expect(v.yourChoices).toEqual([2]);
  });

  it("記名: 選択肢ごとに締め切った時点の名前を写す（seats の並び）", () => {
    const s = close(votes(opened(empty, { visibility: "named" })));
    const v = toView(s, "p-c", seats).poll!;
    expect(v.result).toEqual({
      ballots: 3,
      tallies: [{ count: 2, names: ["名-あ", "名-え"] }, { count: 0, names: [] }, { count: 1, names: ["名-い"] }],
    });
    expect(v.yourChoices).toBeNull();
  });

  it("voters と数は締め切った時点の写し（後の seats に依らない）", () => {
    const s = close(votes(opened()));
    const v = toView(s, "p-a", []).poll!;
    expect(v.voters).toEqual([
      { id: "p-a", name: "名-あ", voted: true },
      { id: "p-b", name: "名-い", voted: true },
      { id: "p-c", name: "名-う", voted: false },
    ]);
    expect(v.votedCount).toBe(2);
    expect(v.voterCount).toBe(3);
  });

  it("記名で、締め切った時点の名簿に居ない人の票は数えるが名前は出さない", () => {
    const s = close(cast(opened(empty, { visibility: "named" }), "p-ghost", [1]));
    expect(toView(s, "p-a", seats).poll!.result).toEqual({
      ballots: 1,
      tallies: [{ count: 0, names: [] }, { count: 1, names: [] }, { count: 0, names: [] }],
    });
  });

  it("0 票で締め切ると全部 0", () => {
    const s = close(opened());
    expect(toView(s, "p-a", seats).poll!.result).toEqual({
      ballots: 0,
      tallies: [{ count: 0 }, { count: 0 }, { count: 0 }],
    });
  });
});
