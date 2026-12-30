/**
 * 締め切った結果の Markdown（#573・設計 §4.5）。closed の写しから組む純関数。open なら null。
 *
 * - 問い・型・見え方・入れた人の数を箇条で、選択肢ごとの票数（記名なら名前）を表で書く。並びは選択肢の順で、最多に印（同数は全部。0 票は付けない）
 * - 持ち票は票の多い順（同数は選択肢の順）で、記名は名前ごとの票数も書く。割合は書かない
 * - **匿名なら、写しが名前を持っていても書かない**（サーバーは送らないが、ここでも守る）
 * - 人の書いた文（問い・選択肢・名前）は Markdown の本文として安全にする。改行は空白 1 つにし、
 *   強調・リンク・見出し・HTML・表の区切り `|` に読まれる記号を逃がす（checkin-web の `escapeName` と同じ逃がし方）
 * - 文言は書体の常用の層（base）に収める（`tests/markdown.test.ts`）
 */
import { rankedIndexes, type PollView, type TallyView, type VoteView } from "./projection.js";

const MD_HEADING = "投票の結果";
const MULTIPLE_LABEL = { single: "1 つ選ぶ", multiple: "いくつでも選ぶ" } as const;
const dotsLabel = (dots: number): string => `持ち票（1 人 ${dots} 票）`;
const VISIBILITY_LABEL = { anonymous: "匿名", named: "記名" } as const;
const TOP_MARK = "（最多）";
const NAME_SEPARATOR = "、";
/** 問い無しで始めた投票の問いの欄（行は消さない。持ち帰りで並べたときに形がずれない） */
const NO_QUESTION = "なし";

/** 人の書いた文を、表のセルにも箇条にも安全な 1 行にする */
function escapeText(text: string): string {
  return text
    .replace(/\s*[\r\n\u2028\u2029]+\s*/g, " ")
    .trim()
    .replace(/[\\`*_[\]<>#~&!.:@|]/g, "\\$&");
}

/** 記名の欄の名前。持ち票は名前ごとの票数も書く */
function voterNames(tally: TallyView | undefined): string {
  const names =
    tally?.voters?.map((x) => `${escapeText(x.name)}（${x.count} 票）`) ?? (tally?.names ?? []).map(escapeText);
  return names.join(NAME_SEPARATOR);
}

export function resultMarkdown(view: VoteView): string | null {
  const poll: PollView | null = view.poll;
  if (poll === null || poll.status !== "closed" || poll.result === undefined) return null;
  const { ballots, tallies } = poll.result;
  const named = poll.visibility === "named";
  const top = Math.max(...tallies.map((t) => t.count));
  // 持ち票の結果は優先順として使うので、票の多い順に並べる
  const order = poll.dots === undefined ? poll.options.map((_, i) => i) : rankedIndexes(tallies);
  const rows = order.map((i) => {
    const option = poll.options[i] ?? "";
    const count = tallies[i]?.count ?? 0;
    const label = `${escapeText(option)}${count > 0 && count === top ? TOP_MARK : ""}`;
    if (!named) return `| ${label} | ${count} |`;
    return `| ${label} | ${count} | ${voterNames(tallies[i])} |`;
  });
  return [
    `## ${MD_HEADING}`,
    "",
    `- 問い: ${poll.question === "" ? NO_QUESTION : escapeText(poll.question)}`,
    `- 型: ${poll.dots === undefined ? MULTIPLE_LABEL[poll.multiple ? "multiple" : "single"] : dotsLabel(poll.dots)}`,
    `- 見え方: ${VISIBILITY_LABEL[poll.visibility]}`,
    `- 入れた人: ${ballots} 人`,
    "",
    named ? "| 候補 | 票数 | 入れた人 |" : "| 候補 | 票数 |",
    named ? "| --- | ---: | --- |" : "| --- | ---: |",
    ...rows,
  ].join("\n");
}
