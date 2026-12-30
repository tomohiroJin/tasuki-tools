import { describe, expect, it } from "vitest";
import { outsideBase } from "@tasuki/test-css/font-base";
import { castVote, closePoll, openPoll, resultMarkdown, toView, type VoteState } from "../src/index.js";
import { empty, opened, seats } from "./support/fixtures.js";

const cast = (s: VoteState, voterId: string, choices: number[]): VoteState =>
  castVote(s, { seq: s.poll!.seq, voterId, choices })._unsafeUnwrap();

const close = (s: VoteState): VoteState => closePoll(s, { seq: s.poll!.seq, seats })._unsafeUnwrap();

const votes = (s: VoteState): VoteState => cast(cast(cast(s, "p-a", [0]), "p-b", [2]), "p-d", [0]);

describe("resultMarkdown", () => {
  it("投票が無ければ null", () => {
    expect(resultMarkdown(toView(empty, "p-a", seats))).toBeNull();
  });

  it("open なら null", () => {
    expect(resultMarkdown(toView(votes(opened()), "p-a", seats))).toBeNull();
  });

  it("匿名・単一: 問い・型・見え方・入れた人の数と、選択肢ごとの票数の表（最多に印）", () => {
    const md = resultMarkdown(toView(close(votes(opened())), "p-a", seats));
    expect(md).toBe(
      [
        "## 投票の結果",
        "",
        "- 問い: どれにする？",
        "- 型: 1 つ選ぶ",
        "- 見え方: 匿名",
        "- 入れた人: 3 人",
        "",
        "| 候補 | 票数 |",
        "| --- | ---: |",
        "| A（最多） | 2 |",
        "| B | 0 |",
        "| C | 1 |",
      ].join("\n"),
    );
  });

  it("問い無しは「- 問い: なし」と書く（行は消さない。持ち帰りで並べたときに形がずれない）", () => {
    const md = resultMarkdown(toView(close(votes(opened(empty, { question: "" }))), "p-a", seats));
    expect(md).toContain("- 問い: なし\n- 型: 1 つ選ぶ");
    expect(md).not.toContain("- 問い: \n");
  });

  it("記名・複数: 名前の列を足す", () => {
    let s = opened(empty, { multiple: true, visibility: "named" });
    s = cast(cast(s, "p-a", [0, 1]), "p-b", [1]);
    const md = resultMarkdown(toView(close(s), "p-c", seats));
    expect(md).toBe(
      [
        "## 投票の結果",
        "",
        "- 問い: どれにする？",
        "- 型: いくつでも選ぶ",
        "- 見え方: 記名",
        "- 入れた人: 2 人",
        "",
        "| 候補 | 票数 | 入れた人 |",
        "| --- | ---: | --- |",
        "| A | 1 | 名-あ |",
        "| B（最多） | 2 | 名-あ、名-い |",
        "| C | 0 |  |",
      ].join("\n"),
    );
  });

  it("同数の最多は全部に印。0 票なら印を付けない", () => {
    const tie = resultMarkdown(toView(close(cast(cast(opened(), "p-a", [0]), "p-b", [1])), "p-a", seats))!;
    expect(tie).toContain("| A（最多） | 1 |");
    expect(tie).toContain("| B（最多） | 1 |");
    const none = resultMarkdown(toView(close(opened()), "p-a", seats))!;
    expect(none).not.toContain("最多");
  });

  it("表のセルの | と改行を無害化し、Markdown の記号を逃がす", () => {
    let s = openPoll(empty, {
      question: "a|b\nc *強* [x](y)",
      options: ["x|y", "1\r\n2"],
      multiple: false,
      visibility: "named",
      openedByName: "名",
    })._unsafeUnwrap();
    const odd = [{ id: "p-z", name: "n|m\nk", present: true }];
    s = castVote(s, { seq: 1, voterId: "p-z", choices: [0] })._unsafeUnwrap();
    s = closePoll(s, { seq: 1, seats: odd })._unsafeUnwrap();
    const md = resultMarkdown(toView(s, "p-z", odd))!;
    expect(md).toContain("- 問い: a\\|b c \\*強\\* \\[x\\](y)");
    expect(md).toContain("| x\\|y（最多） | 1 | n\\|m k |");
    expect(md).toContain("| 1 2 | 0 |  |");
    // 表の行は 1 行ずつ（改行で行が割れない）。行の区切りの | は逃がした | を除いて 3 つ（2 列）か 4 つ（3 列）
    const rows = md.split("\n").filter((l) => l.startsWith("| "));
    for (const row of rows) expect(row.replace(/\\\|/g, "").split("|").length - 1).toBe(4);
  });

  it("決まった文言（見出し・項目名・型・見え方・印）は書体の常用の層（base）に収まる", () => {
    let named = opened(empty, { multiple: true, visibility: "named" });
    named = cast(named, "p-a", [0]);
    const texts = [
      resultMarkdown(toView(close(votes(opened())), "p-a", seats))!,
      resultMarkdown(toView(close(named), "p-a", seats))!,
    ];
    expect(outsideBase(texts)).toEqual([]);
  });

  describe("持ち票", () => {
    const dotsPoll = (visibility: "anonymous" | "named"): VoteState =>
      openPoll(empty, {
        question: "どれから？",
        options: ["A", "B", "C", "D"],
        multiple: false,
        visibility,
        openedByName: "名",
        dots: 3,
      })._unsafeUnwrap();

    const voted = (s: VoteState): VoteState => close(cast(cast(s, "p-a", [1, 1, 2]), "p-b", [1, 2, 3]));

    it("票の多い順（同数は候補の順）に並べ、型に票数を書き、割合は書かない", () => {
      const md = resultMarkdown(toView(voted(dotsPoll("anonymous")), "p-a", seats))!;
      expect(md).toBe(
        [
          "## 投票の結果",
          "",
          "- 問い: どれから？",
          "- 型: 持ち票（1 人 3 票）",
          "- 見え方: 匿名",
          "- 入れた人: 2 人",
          "",
          "| 候補 | 票数 |",
          "| --- | ---: |",
          "| B（最多） | 3 |",
          "| C | 2 |",
          "| D | 1 |",
          "| A | 0 |",
        ].join("\n"),
      );
      expect(md).not.toContain("%");
    });

    it("記名は、名前ごとの票数を書く", () => {
      const md = resultMarkdown(toView(voted(dotsPoll("named")), "p-a", seats))!;
      expect(md).toContain("| B（最多） | 3 | 名-あ（2 票）、名-い（1 票） |");
      expect(md).toContain("| A | 0 |  |");
      expect(outsideBase([md.replaceAll(/名-./g, "")])).toEqual([]);
    });

    it("匿名の写しに voters が紛れても、名前を書かない", () => {
      const view = toView(voted(dotsPoll("anonymous")), "p-a", seats);
      const tampered = {
        ...view,
        poll: {
          ...view.poll!,
          result: {
            ...view.poll!.result!,
            tallies: view.poll!.result!.tallies.map((t) => ({ ...t, voters: [{ name: "漏れ", count: 1 }] })),
          },
        },
      };
      expect(resultMarkdown(tampered)).not.toContain("漏れ");
    });
  });

  it("匿名の結果に名前が紛れても、名前を書かない", () => {
    const view = toView(close(votes(opened())), "p-a", seats);
    const tampered = {
      ...view,
      poll: {
        ...view.poll!,
        result: { ...view.poll!.result!, tallies: view.poll!.result!.tallies.map((t) => ({ ...t, names: ["漏れ"] })) },
      },
    };
    expect(resultMarkdown(tampered)).not.toContain("漏れ");
  });
});
