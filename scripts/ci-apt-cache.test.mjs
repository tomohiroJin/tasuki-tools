/**
 * apt の取り寄せを残す段（#856・`scripts/ci-apt-cache.mjs`）の自己テスト。
 *
 * 1. スクリプトが出す設定・鍵の出力・掃除の呼び方
 * 2. ワークフローの 4 か所の段: 置き場を向ける → キャッシュ → install → 掃除 の順で、どれも落ちても赤くしない
 * 3. 手元の check:full は流さず、GitHub Actions の外では何も書かない
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { splitJobs, splitSteps, stripComments } from "./lib/workflow.mjs";
import { deriveChecks } from "./local-check.mjs";
import { aptConfig, imageOutputs, setup, prune, CACHE_SUBDIR, CONF_PATH } from "./ci-apt-cache.mjs";

const SCRIPT = fileURLToPath(new URL("./ci-apt-cache.mjs", import.meta.url));
const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const CI = read(".github/workflows/ci.yml");
const REPEAT = read(".github/workflows/e2e-repeat.yml");

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "ci-apt-cache-"));

describe("ci-apt-cache.mjs", () => {
  test("設定は置き場を向け、取った物を残す", () => {
    assert.equal(aptConfig("/h/c"), 'Dir::Cache::archives "/h/c/";\nAPT::Keep-Downloaded-Packages "true";\n');
  });

  test("鍵の出力はイメージの名前と版。無いときは unknown", () => {
    assert.equal(imageOutputs({ ImageOS: "ubuntu26", ImageVersion: "1.2" }), "os=ubuntu26\nimage=ubuntu26-1.2\n");
    assert.equal(imageOutputs({}), "os=unknown\nimage=unknown-unknown\n");
  });

  test("setup は partial を作り、設定を sudo で置く", () => {
    const root = tmp();
    const env = { GITHUB_OUTPUT: path.join(root, "out"), RUNNER_TEMP: root, ImageOS: "u", ImageVersion: "1" };
    const dir = path.join(root, "archives");
    const calls = [];
    setup({ env, dir, run: (file, args) => calls.push([file, args, fs.readFileSync(args[3], "utf8")]) });
    assert.ok(fs.statSync(path.join(dir, "partial")).isDirectory());
    assert.equal(fs.readFileSync(env.GITHUB_OUTPUT, "utf8"), "os=u\nimage=u-1\n");
    assert.deepEqual(calls, [["sudo", ["install", "-m", "0644", path.join(root, "99tasuki-ci-cache"), CONF_PATH], aptConfig(dir)]]);
  });

  test("置き場を作れないときは設定を置かない（apt がこれまでどおり動く）。鍵の出力は出ている", () => {
    const root = tmp();
    const env = { GITHUB_OUTPUT: path.join(root, "out"), RUNNER_TEMP: root };
    fs.writeFileSync(path.join(root, "file"), "");
    const calls = [];
    assert.throws(() => setup({ env, dir: path.join(root, "file", "archives"), run: () => calls.push(1) }));
    assert.deepEqual(calls, []);
    assert.match(fs.readFileSync(env.GITHUB_OUTPUT, "utf8"), /^image=unknown-unknown$/m);
  });

  test("prune は、取り寄せられない版だけを消し（autoclean）、前後の数を出す", () => {
    const dir = tmp();
    fs.writeFileSync(path.join(dir, "a_1_all.deb"), "x".repeat(2_000_000));
    fs.writeFileSync(path.join(dir, "lock"), "");
    const calls = [];
    const logs = [];
    prune({ dir, run: (file, args) => calls.push([file, args]), log: (line) => logs.push(line) });
    assert.deepEqual(calls, [["sudo", ["apt-get", "-o", `Dir::Cache::archives=${dir}/`, "autoclean"]]]);
    assert.deepEqual(logs, ["[ci-apt-cache] 掃除の前: 1 個・2.0 MB", "[ci-apt-cache] 掃除の後: 1 個・2.0 MB"]);
  });

  test("GitHub Actions の外では、何も書かずに落ちる", () => {
    const home = tmp();
    for (const command of ["setup", "prune"]) {
      const result = spawnSync(process.execPath, [SCRIPT, command], { encoding: "utf8", env: { PATH: "", HOME: home } });
      assert.equal(result.status, 1, result.stderr);
      assert.match(result.stderr, /GitHub Actions の外では流しません/);
    }
    assert.deepEqual(fs.readdirSync(home), []);
  });
});

const PLACES = [
  { workflow: CI, job: "e2e-shard", browser: "chromium" },
  { workflow: CI, job: "e2e-webkit", browser: "webkit" },
  { workflow: CI, job: "screens", browser: "chromium" },
  { workflow: REPEAT, job: "e2e-repeat", browser: "chromium" },
];

const stepsOf = (workflow, job) =>
  splitSteps(splitJobs(workflow).find((j) => j.name === job).lines).map((s) => stripComments(s.text, { dropBlank: true }));

describe("ワークフローの段（#856）", () => {
  test("install-deps を流すジョブは、上の 4 つだけ（足したらここへ足し、キャッシュの段も足す）", () => {
    const found = [CI, REPEAT].flatMap((w) =>
      splitJobs(w).filter((j) => /playwright install(-deps| --with-deps)/.test(stripComments(j.lines.map((l) => l.text).join("\n")))).map((j) => j.name),
    );
    assert.deepEqual(found, PLACES.map((p) => p.job));
  });

  for (const { workflow, job, browser } of PLACES) {
    test(`${job}: 向ける → キャッシュ → install → 掃除の順`, () => {
      const steps = stepsOf(workflow, job);
      const at = (re) => {
        const found = steps.flatMap((s, i) => (re.test(s) ? [i] : []));
        assert.equal(found.length, 1, `${job}: ${re} の段が 1 つでない`);
        return found[0];
      };
      const order = [
        at(/run: node scripts\/ci-apt-cache\.mjs setup$/m),
        at(/name: Cache apt packages$/m),
        at(new RegExp(`playwright install --with-deps ${browser}$`, "m")),
        at(new RegExp(`playwright install-deps ${browser}$`, "m")),
        at(/run: node scripts\/ci-apt-cache\.mjs prune$/m),
      ];
      assert.deepEqual(order, order.map((_, i) => order[0] + i));
      assert.match(steps[order[0]], /^\s*- id: apt-cache$/m);
    });

    test(`${job}: 鍵はブラウザ・イメージ・Playwright の版から導き、版を直書きしない。残すのは .deb だけ`, () => {
      const cache = stepsOf(workflow, job).find((s) => /name: Cache apt packages$/m.test(s));
      // screens は install が落ちても成功扱いなので、保存しない（欠けた物が e2e-shard と同じ鍵に残る）
      assert.match(cache, job === "screens" ? /uses: actions\/cache\/restore@[0-9a-f]{40}/ : /uses: actions\/cache@[0-9a-f]{40}/);
      assert.ok(cache.includes(`path: ~/${CACHE_SUBDIR}/*.deb\n`), cache);
      assert.ok(cache.includes(`key: apt-${browser}-\${{ steps.apt-cache.outputs.image }}-pw\${{ steps.playwright-version.outputs.version }}\n`), cache);
      // 前のイメージの物を引き継ぐ。別の Ubuntu の物は引き継がない
      assert.match(cache, new RegExp(`restore-keys: apt-${browser}-\\$\\{\\{ steps\\.apt-cache\\.outputs\\.os \\}\\}-$`, "m"));
    });

    test(`${job}: apt のキャッシュの 3 段は落ちても赤くしない`, () => {
      const steps = stepsOf(workflow, job).filter((s) => /ci-apt-cache|name: Cache apt packages/.test(s));
      assert.equal(steps.length, 3);
      for (const s of steps) assert.match(s, /^ {8}continue-on-error: true$/m, s);
    });
  }

  test("screens 以外で continue-on-error を持つのは、apt のキャッシュの 3 段だけ（本来の段の失敗を隠さない）", () => {
    for (const { workflow, job } of PLACES.filter((p) => p.job !== "screens")) {
      const steps = stepsOf(workflow, job);
      // build より後の summary・upload は、もともと continue-on-error を持つので見ない
      const prep = steps.slice(0, steps.findIndex((s) => /run: pnpm build$/m.test(s)) + 1);
      assert.ok(prep.length >= 10, job);
      const others = prep.filter((s) => /continue-on-error/.test(s) && !/ci-apt-cache|name: Cache apt packages/.test(s));
      assert.deepEqual(others, [], job);
    }
  });

  test("手元の check:full は apt の段を流さない", () => {
    const apt = deriveChecks(CI).filter((c) => c.command.includes("ci-apt-cache"));
    assert.equal(apt.length, 6);
    // screens の段は、ジョブごと省く理由が後から上書きする
    for (const check of apt) assert.match(check.reason ?? "", check.job === "screens" ? /PR ごとの撮影/ : /手元の apt の設定は変えない/);
  });
});
