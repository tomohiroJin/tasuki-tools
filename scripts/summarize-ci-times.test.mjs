/**
 * CI のジョブの時間の要約（`summarize-ci-times.mjs`・#856）の自己テスト。
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { formatMarkdown, isPreparation, jobsOf, summarizeJobs } from "./summarize-ci-times.mjs";

const SCRIPT = fileURLToPath(new URL("./summarize-ci-times.mjs", import.meta.url));
const at = (sec) => new Date(Date.UTC(2026, 0, 1) + sec * 1000).toISOString();
/** 作られてから wait 秒待ち、手順を順に流したジョブ。 */
function job(name, steps, { created = 0, wait = 5, conclusion = "success" } = {}) {
  let t = created + wait;
  const listed = steps.map(([stepName, sec]) => ({ name: stepName, started_at: at(t), completed_at: at((t += sec)) }));
  return { name, conclusion, created_at: at(created), started_at: at(created + wait), completed_at: at(t), steps: listed };
}

describe("summarizeJobs", () => {
  test("全体・準備の合計・本体の手順・ほかの手順・待った秒を分け、全体の長い順に並べる", () => {
    const short = job("docs", [["Run node scripts/check-links.mjs", 3]]);
    const long = job("e2e-shard (1)", [["Set up job", 2], ["Run pnpm build", 40], ["E2E（分けた 1 つ）", 300]], { wait: 12 });

    const { jobs } = summarizeJobs([short, long]);

    assert.deepEqual(jobs.map((j) => j.name), ["e2e-shard (1)", "docs"]);
    assert.deepEqual(
      { total: jobs[0].total, prepared: jobs[0].prepared, longest: jobs[0].longest, rest: jobs[0].rest, wait: jobs[0].wait },
      { total: 342, prepared: 2, longest: { name: "E2E（分けた 1 つ）", sec: 300 }, rest: 40, wait: 12 },
    );
  });

  test("準備が一番長い手順でも、本体の手順を挙げ、準備は合計に入れる（成果物を上げる手順は準備に数えない）", () => {
    const j = job("e2e-shard (5)", [
      ["Run pnpm --filter @tasuki/e2e exec playwright install-deps chromium", 460],
      ["Run pnpm install --frozen-lockfile", 20],
      ["E2E（分けた 1 つ）", 446],
      ["Run actions/upload-artifact@abc", 7],
    ]);

    const [only] = summarizeJobs([j]).jobs;

    assert.deepEqual(only.longest, { name: "E2E（分けた 1 つ）", sec: 446 });
    assert.deepEqual([only.total, only.prepared, only.rest], [933, 480, 7]);
  });

  test("started_at が欠けたジョブでも、負の秒を出さない", () => {
    const j = { ...job("ci", [["Run pnpm test", 90]]), started_at: null };

    const [only] = summarizeJobs([j]).jobs;

    assert.deepEqual([only.total, only.rest, only.wait], [0, 0, 0]);
  });

  test("60 秒を超えた準備の手順を名指しする。本体の手順と 60 秒ちょうどは挙げない", () => {
    const j = job("e2e-webkit", [
      ["Run pnpm --filter @tasuki/e2e exec playwright install-deps webkit", 368],
      ["Run pnpm install --frozen-lockfile", 60],
      ["Run pnpm e2e:webkit", 400],
    ]);

    const [only] = summarizeJobs([j]).jobs;

    assert.deepEqual(only.slowPreparation, [{ name: "Run pnpm --filter @tasuki/e2e exec playwright install-deps webkit", sec: 368 }]);
  });

  test("自分自身と飛ばしたジョブは数えず、終わっていないジョブは名前だけ残す", () => {
    const running = { ...job("screens", []), completed_at: null };
    const self = { ...job("ci-times", []), completed_at: null };
    const skipped = job("screens-skip", [], { conclusion: "skipped" });

    const result = summarizeJobs([running, self, skipped, job("docs", [])]);

    assert.deepEqual(result.jobs.map((j) => j.name), ["docs"]);
    assert.deepEqual(result.unfinished, ["screens"]);
  });

  test("流し直しで前の回から引き継いだジョブ（この回で作られる前に終わっている）は数えない", () => {
    const carried = { ...job("ci", [["Run pnpm test", 200]]), created_at: at(5000) };
    const rerun = job("e2e-webkit", [["Run pnpm e2e:webkit", 100]], { created: 5000 });

    const result = summarizeJobs([carried, rerun]);

    assert.deepEqual(result.jobs.map((j) => j.name), ["e2e-webkit"]);
    assert.equal(result.carried, 1);
  });

  test("時刻の無い手順は 0 秒にする", () => {
    const j = job("ci", [["Run pnpm test", 10]]);
    j.steps.push({ name: "飛ばした手順", started_at: null, completed_at: null });

    assert.equal(summarizeJobs([j]).jobs[0].longest.sec, 10);
  });
});

describe("formatMarkdown", () => {
  const render = (jobs) => formatMarkdown(summarizeJobs(jobs));

  test("一番長いジョブと、10 分を超えたかを書く（600 秒は超えていない）", () => {
    assert.match(render([job("ci", [["Run pnpm test", 601]])]), /一番長いジョブ: \*\*ci\*\* 601 秒\n- \*\*10 分（600 秒）を超えました\*\*（1 本）/);
    assert.match(render([job("ci", [["Run pnpm test", 600]])]), /10 分（600 秒）以内です/);
  });

  test("表は長い順の上位 8 本。落ちたジョブは結果を添える", () => {
    const jobs = Array.from({ length: 9 }, (_, i) => job(`j${i}`, [["a|b", i + 1]], { conclusion: i === 8 ? "failure" : "success" }));

    const text = render(jobs);

    assert.match(text, /\| j8（failure） \| 9 \| 0 \| a\\\|b \| 9 \| 0 \| 5 \|/);
    assert.equal(text.split("\n").filter((l) => /^\| j\d/.test(l)).length, 8);
    assert.doesNotMatch(text, /\| j0 /);
  });

  test("60 秒を超えた準備の手順を、ジョブ名と秒つきで並べる", () => {
    assert.match(render([job("ci", [["Set up job", 61]])]), /60 秒を超えた準備の手順\n\n- ci: Set up job 61 秒\n/);
  });

  test("数えなかったジョブ（引き継ぎ・終わっていない）を注記し、名前の記号は表を壊さない", () => {
    const carried = { ...job("ci", []), created_at: at(5000) };
    const running = { ...job("a|b", []), completed_at: null };

    const text = render([carried, running, job("docs", [])]);

    assert.match(text, /- 前の回から引き継いだジョブ 1 本は数えていません/);
    assert.match(text, /- まだ終わっていないので数えていないジョブ: a\\\|b\n/);
  });

  test("準備が遅くなければ「ありません」、数えるジョブが無ければ表を出さない", () => {
    assert.match(render([job("docs", [])]), /60 秒を超えた準備の手順\n\nありません。/);
    const empty = render([]);
    assert.match(empty, /終わったジョブはありません/);
    assert.doesNotMatch(empty, /\|/);
  });
});

test("jobsOf は 1 ページの object と --slurp の配列の両方を読み、形の違う入力は throw する", () => {
  assert.equal(jobsOf({ jobs: [1] }).length, 1);
  assert.deepEqual(jobsOf([{ jobs: [1] }, { jobs: [2] }]), [1, 2]);
  assert.throws(() => jobsOf({ message: "Not Found" }), /jobs がありません/);
});

test("ci.yml の導入の手順は準備と見なす（手順に名前を付けて、準備の名指しから漏れない）", () => {
  const ci = fs.readFileSync(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8");
  const commands = [...ci.matchAll(/^ {6}- run: (pnpm install .*|pnpm --filter @tasuki\/e2e exec playwright install.*|corepack enable)$/gm)];
  assert.ok(commands.length > 0, "前提: 名前の無い導入の手順がある");
  for (const [, command] of commands) assert.ok(isPreparation(`Run ${command}`), command);
});

test("CLI: 読めない入力は要約を出さず終了コード 1、読めれば 0（10 分超でも赤にしない）", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ci-times-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const good = path.join(dir, "good.json");
  const bad = path.join(dir, "bad.json");
  fs.writeFileSync(good, JSON.stringify([{ jobs: [job("ci", [["Run pnpm test", 900]])] }]));
  fs.writeFileSync(bad, '{"message":"Not Found"}');
  const run = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8" });

  const ok = run(good);
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /900 秒/);
  for (const args of [[bad], [path.join(dir, "無い.json")], [good, bad], []]) {
    const failed = run(...args);
    assert.equal(failed.status, 1, args.join(" "));
    assert.equal(failed.stdout, "");
  }
});
