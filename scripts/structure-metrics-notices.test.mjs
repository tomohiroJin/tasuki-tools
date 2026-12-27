import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { formatNotices } from "./structure-metrics-notices.mjs";
import { deriveChecks } from "./local-check.mjs";
import { describeGrowth, parseDetails, parseMetrics } from "./lib/structure-metrics.mjs";
import { SC040_LIMIT } from "./lib/structure/size.mjs";

const CI = fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.github/workflows/ci.yml"), "utf8");

describe("structure-metrics-notices: 同じ知らせを 2 つの形で書く（#856）", () => {
  const lines = ["⚠ 後退しています", "⚠   SC040 a.ts: 目安以内 → 420 行"];

  test("既定は check:fast が読む JSON の 1 行", () => {
    assert.deepEqual(JSON.parse(formatNotices(lines, false)), lines);
    assert.equal(formatNotices(lines, false).trimEnd().split("\n").length, 1);
  });

  test("--markdown は job summary の見出しと箇条書き", () => {
    assert.equal(formatNotices(lines, true), "### 構造監査の合否の無い指標\n\n- ⚠ 後退しています\n- ⚠   SC040 a.ts: 目安以内 → 420 行\n");
  });
});

describe("本物の構造監査の出力を、知らせの側が読める（#856）", () => {
  const audit = fileURLToPath(new URL("./audit-structure.mjs", import.meta.url));
  const output = execFileSync(process.execPath, [audit, "--details"], { encoding: "utf8" });
  const sum = (id, count) => [...parseDetails(output, id).values()].reduce((n, d) => n + count(d.lines), 0);

  test("内訳を足すと、表の値と同じになる（内訳が欠けない・形が食い違わない）", () => {
    const metrics = parseMetrics(output);
    assert.equal(typeof metrics.SC040, "number");
    assert.equal(sum("SC040", (n) => n - SC040_LIMIT), metrics.SC040);
    assert.equal(typeof metrics.SC041, "number");
    assert.equal(sum("SC041", (n) => n), metrics.SC041);
  });

  test("製品コードの指標は、走査した src の全ファイルを見る（呼ぶ側でも間引かない）", () => {
    const scanned = /走査対象: src \d+ パッケージ \/ (\d+) 件/.exec(output)?.[1];
    assert.ok(Number(scanned) > 0);
    assert.equal(/SC-040 の例外表: .*照合先 (\d+) ファイル/.exec(output)?.[1], scanned);
  });

  test("内訳のファイルを名指しできる", () => {
    const [file, { lines }] = [...parseDetails(output, "SC040")][0];
    assert.ok(describeGrowth("SC040", "", output, () => true, new Set()).includes(`SC040 ${file}: 目安以内か新しいパス → ${lines} 行`));
  });
});

describe("CI の quality が知らせを job summary へ出す（#856）", () => {
  test("PR のときだけ --markdown で流す段があり、手元では省略する", () => {
    const step = CI.split(/\n(?= {6}- )/).filter((s) => s.includes("structure-metrics-notices.mjs"));
    assert.equal(step.length, 1);
    assert.match(step[0], /run: node scripts\/structure-metrics-notices\.mjs --markdown >> "\$GITHUB_STEP_SUMMARY"/);
    assert.match(step[0], /if: steps\.scope\.outputs\.code == 'true' && github\.event_name == 'pull_request'/);
    const check = deriveChecks(CI).filter((c) => c.command.includes("structure-metrics-notices"));
    assert.equal(check.length, 1);
    assert.equal(check[0].job, "quality");
    assert.match(check[0].reason ?? "", /job summary/);
  });
});
