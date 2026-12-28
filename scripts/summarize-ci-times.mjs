#!/usr/bin/env node
/**
 * CI のジョブの時間（`ci.yml` の `ci-times`・#856）を、job summary 用の Markdown にする。
 * 見せるもの: 一番長いジョブと 10 分を超えたか・長い順の表（全体・一番長い手順・ほかの手順・ランナーを待った秒）・
 * 60 秒を超えた準備の手順。毎回違うジョブが一番長くなるので、本体・準備・待ちに分けて原因が読めるようにする。
 * 全体 = 準備の合計 + 準備を除いて一番長い手順 + ほかの手順（手順の間の空きを含む）。準備が長引いても本体の列は本体のまま。
 *
 * 使い方: `node scripts/summarize-ci-times.mjs <jobs の JSON…>`
 * - 入力は GitHub の API `…/actions/runs/{run}/attempts/{回}/jobs` の応答。1 ページ分の object か、
 *   `gh api --paginate --slurp` が書くページの配列。ファイルは複数渡せる。
 * - 読めない・形の違う入力は、要約を出さず終了コード 1（空の表で緑にしない。憲法 VII）。
 * - **見せるだけ。** 10 分を超えても終了コードは 0。
 *
 * 数えないジョブ: 飛ばした（skipped）もの、まだ終わっていないもの（名前だけ出す。自分自身は出さない）、
 * 流し直しで前の回から引き継いだもの（終わった時刻が、この回で作られた時刻より前）。
 */
import fs from "node:fs";
import { isDirectRun } from "./lib/direct-run.mjs";

export const LIMIT_SEC = 600;
export const PREPARATION_LIMIT_SEC = 60;
export const SELF_JOB = "ci-times";
const TOP = 8;
const NAME_MAX = 70;

/** 準備（道具と依存を揃える・後片付け）の手順の名前。検査の本体はどれにも当たらない。 */
const PREPARATION = /^(Set up job|Complete job|Post )|actions\/(?!upload-artifact)|setup-bun|corepack|pnpm install|install-with-supply-chain|playwright install|install-deps|\bapt\b|cache|checkout/i;
export const isPreparation = (name) => PREPARATION.test(name);

/** 応答（object かページの配列）から jobs を取り出す。 */
export function jobsOf(json) {
  const pages = Array.isArray(json) ? json : [json];
  return pages.flatMap((page) => {
    if (page === null || typeof page !== "object" || !Array.isArray(page.jobs)) {
      throw new Error("GitHub の jobs の応答ではありません（jobs がありません）");
    }
    return page.jobs;
  });
}

/** 2 つの時刻の間の秒。どちらかが無ければ 0（飛ばした手順は時刻を持たないことがある）。 */
function seconds(from, to) {
  const sec = (Date.parse(to) - Date.parse(from)) / 1000;
  return Number.isFinite(sec) ? Math.max(0, Math.round(sec)) : 0;
}

export function summarizeJobs(jobs) {
  const measured = [];
  const unfinished = [];
  let carried = 0;
  for (const job of jobs) {
    if (typeof job?.name !== "string") throw new Error("name の無いジョブがあります");
    if (job.name === SELF_JOB || job.conclusion === "skipped") continue;
    if (!job.completed_at) {
      unfinished.push(job.name);
      continue;
    }
    if (Date.parse(job.completed_at) < Date.parse(job.created_at)) {
      carried++;
      continue;
    }
    const steps = (job.steps ?? []).map((s) => ({ name: String(s.name), sec: seconds(s.started_at, s.completed_at) }));
    const total = seconds(job.started_at, job.completed_at);
    const preparation = steps.filter((s) => isPreparation(s.name));
    const prepared = preparation.reduce((sum, s) => sum + s.sec, 0);
    const longest = steps.reduce((best, s) => (!isPreparation(s.name) && (best === null || s.sec > best.sec) ? s : best), null);
    measured.push({
      name: job.name,
      conclusion: job.conclusion,
      total,
      prepared,
      longest,
      rest: Math.max(0, total - prepared - (longest?.sec ?? 0)),
      wait: seconds(job.created_at, job.started_at),
      slowPreparation: preparation.filter((s) => s.sec > PREPARATION_LIMIT_SEC),
    });
  }
  measured.sort((a, b) => b.total - a.total || (a.name < b.name ? -1 : 1));
  return { jobs: measured, unfinished, carried };
}

function cell(text) {
  const line = String(text).replaceAll("\n", " ");
  const short = line.length > NAME_MAX ? `${line.slice(0, NAME_MAX)}…` : line;
  return short.replaceAll("|", "\\|");
}

const label = (job) => (job.conclusion === "success" ? job.name : `${job.name}（${job.conclusion}）`);

export function formatMarkdown({ jobs, unfinished, carried }) {
  const out = ["## CI のジョブの時間", ""];
  const notes = [];
  if (carried > 0) notes.push(`- 前の回から引き継いだジョブ ${carried} 本は数えていません（流し直し）`);
  if (unfinished.length > 0) notes.push(`- まだ終わっていないので数えていないジョブ: ${unfinished.map(cell).join("・")}`);
  if (jobs.length === 0) {
    out.push("この回で終わったジョブはありません。", ...notes, "");
    return out.join("\n");
  }
  const top = jobs[0];
  out.push(`- 一番長いジョブ: **${label(top)}** ${top.total} 秒`);
  out.push(
    top.total > LIMIT_SEC
      ? `- **10 分（${LIMIT_SEC} 秒）を超えました**（${jobs.filter((j) => j.total > LIMIT_SEC).length} 本）`
      : `- 10 分（${LIMIT_SEC} 秒）以内です`,
  );
  out.push(...notes, "");
  out.push(`### 長い順の上位 ${Math.min(TOP, jobs.length)} 本（秒）`, "");
  out.push("| ジョブ | 全体 | 準備の合計 | 準備を除いて一番長い手順 | その秒 | ほかの手順 | ランナーを待った |", "|---|---:|---:|---|---:|---:|---:|");
  for (const job of jobs.slice(0, TOP)) {
    out.push(`| ${cell(label(job))} | ${job.total} | ${job.prepared} | ${job.longest ? cell(job.longest.name) : "—"} | ${job.longest?.sec ?? 0} | ${job.rest} | ${job.wait} |`);
  }
  out.push("", `### ${PREPARATION_LIMIT_SEC} 秒を超えた準備の手順`, "");
  const slow = jobs.flatMap((job) => job.slowPreparation.map((s) => `- ${cell(job.name)}: ${cell(s.name)} ${s.sec} 秒`));
  out.push(...(slow.length > 0 ? slow : ["ありません。"]), "");
  return out.join("\n");
}

function main() {
  try {
    const files = process.argv.slice(2);
    if (files.length === 0 || files.some((f) => f.startsWith("--"))) throw new Error("使い方: summarize-ci-times.mjs <jobs の JSON…>");
    const jobs = files.flatMap((file) => {
      try {
        return jobsOf(JSON.parse(fs.readFileSync(file, "utf8")));
      } catch (e) {
        throw new Error(`${file}: ${e instanceof Error ? e.message : String(e)}`);
      }
    });
    process.stdout.write(formatMarkdown(summarizeJobs(jobs)));
  } catch (e) {
    console.error(`[summarize-ci-times] ${e instanceof Error ? e.message : String(e)}`);
    process.exitCode = 1;
  }
}

if (isDirectRun(import.meta.url, process.argv[1])) main();
