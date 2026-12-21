import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { decideScreens, formatScreenOutputs, loadResolvedTargets, loadTargets, loadWorkspaceManifests, resolveTargets } from "./lib/ci-screens.mjs";

const rawTargets = loadTargets();
// 判定に使うのは、依存から共有のパッケージを導いた表
const targets = loadResolvedTargets();
const ALL = rawTargets.apps.map((a) => a.app);

describe("decideScreens（画面に触れる PR か・どのアプリか。#806）", () => {
  test("文書・CI・同期サーバーだけの変更では撮らない", () => {
    for (const files of [
      ["docs/guides/ci.md", "README.md"],
      [".github/workflows/e2e-repeat.yml", "scripts/ci-scope.mjs"],
      ["apps/tasuki-sync/src/server.ts"],
      ["packages/rate-limit/src/index.ts"], // 同期サーバーだけが読む
    ]) {
      assert.deepEqual(decideScreens(files, targets), { screens: false, apps: [] }, files.join(","));
    }
  });

  test("アプリの置き場に触れたら、そのアプリだけを撮る（並びは表の順）", () => {
    assert.deepEqual(decideScreens(["apps/roulette-web/src/App.tsx"], targets), { screens: true, apps: ["roulette"] });
    assert.deepEqual(
      decideScreens(["packages/poker-core/src/a.ts", "apps/timer-web/src/b.css", "apps/timer-web/src/c.tsx"], targets),
      { screens: true, apps: ["timer", "poker"] },
    );
  });

  test("共有の置き場（ui など）に触れたら、全アプリを撮る", () => {
    assert.deepEqual(decideScreens(["packages/ui/src/tokens/space.css"], targets), { screens: true, apps: ALL });
    assert.deepEqual(decideScreens(["packages/web-kit/src/x.ts", "apps/landing/src/y.ts"], targets), { screens: true, apps: ALL });
  });

  test("全アプリが読むパッケージ（room-core・sync-client・protocol・topic-core）も共有として全アプリを撮る（手の一覧に書かなくても）", () => {
    for (const p of ["room-core", "sync-client", "protocol", "topic-core"]) {
      assert.deepEqual(decideScreens([`packages/${p}/src/index.ts`], targets), { screens: true, apps: ALL }, p);
    }
  });

  test("撮影の仕組み（e2e/screenshots/）の変更は、全アプリを撮って確かめる", () => {
    assert.deepEqual(decideScreens(["e2e/screenshots/openers.ts"], targets), { screens: true, apps: ALL });
  });

  test("撮り方・まとめ方の仕組みの変更（設定・補助・まとめのスクリプト・ci.yml）は、全アプリを撮って確かめる", () => {
    for (const f of [
      "e2e/playwright.screenshots.config.ts",
      "e2e/package.json",
      "e2e/support/poker.ts",
      "e2e/harness/paths.ts",
      "e2e/playwright.config.ts",
      "e2e/fixtures/test.ts",
      "deploy/caddy/tasuki.conf",
      "toolchain.json",
      "scripts/summarize-screens.mjs",
      "scripts/lib/ci-screens.mjs",
      ".github/workflows/ci.yml",
    ]) {
      assert.deepEqual(decideScreens([f], targets), { screens: true, apps: ALL }, f);
    }
  });

  test("アプリの配信の設定（E2E の Caddy が読む deploy/<アプリ>/）の変更は、そのアプリを撮る", () => {
    assert.deepEqual(decideScreens(["deploy/poker/caddy/20-poker.conf"], targets), { screens: true, apps: ["poker"] });
  });

  test("E2E の Caddy が読む断片の置き場は、すべて表のどこかに当たる（配信の変更で撮り損ねない）", () => {
    // e2e/harness/paths.ts は読み込むと環境変数を触るので、import せず字で読む（FRAGMENT_SOURCES・SITE_CONF_SOURCE）
    const rels = fs.readFileSync(new URL("../e2e/harness/paths.ts", import.meta.url), "utf8")
      .match(/'deploy\/[^']+\.conf'/g).map((q) => q.slice(1, -1));
    assert.ok(rels.length >= 12 && rels.includes("deploy/caddy/tasuki.conf"), `読めた断片: ${rels.length}`);
    for (const rel of rels) {
      assert.equal(decideScreens([rel], targets).screens, true, rel);
    }
  });

  test("表に無いアプリ（apps/ の新顔）は、全アプリを撮る側へ倒す", () => {
    assert.deepEqual(decideScreens(["apps/new-web/src/App.tsx"], targets), { screens: true, apps: ALL });
  });

  test("試験と文書だけの変更は、アプリの置き場でも撮らない", () => {
    for (const f of [
      "apps/roulette-web/src/App.test.tsx",
      "packages/dice-core/src/roll.spec.ts",
      "apps/vote-web/tests/x.ts",
      "apps/vote-web/README.md",
    ]) {
      assert.deepEqual(decideScreens([f], targets), { screens: false, apps: [] }, f);
    }
  });

  test("試験と一緒でも、画面のファイルが混ざれば撮る", () => {
    assert.deepEqual(decideScreens(["apps/dice-web/src/a.test.ts", "apps/dice-web/src/a.tsx"], targets), { screens: true, apps: ["dice"] });
  });

  test("変更の一覧が空・配列でないときは、全アプリを撮る側へ倒す（fail-open）", () => {
    assert.deepEqual(decideScreens([], targets), { screens: true, apps: ALL });
    assert.deepEqual(decideScreens(undefined, targets), { screens: true, apps: ALL });
  });
});

describe("formatScreenOutputs", () => {
  test("GITHUB_OUTPUT の形（screens と apps）", () => {
    assert.equal(formatScreenOutputs({ screens: true, apps: ["timer", "poker"] }), "screens=true\nscreen_apps=timer,poker\n");
    assert.equal(formatScreenOutputs({ screens: false, apps: [] }), "screens=false\nscreen_apps=\n");
  });
});

describe("表（e2e/screenshots/targets.json）", () => {
  test("apps/ の全ディレクトリが表にある（同期サーバーだけは画面が無いので notScreens）", () => {
    const dirs = fs.readdirSync(new URL("../apps/", import.meta.url), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => `apps/${d.name}/`);
    const known = new Set([...rawTargets.apps.flatMap((a) => a.paths.filter((p) => p.startsWith("apps/"))), ...rawTargets.notScreens]);
    assert.ok(dirs.length >= 10, `apps/ の読み違いの疑い（${dirs.length}）`);
    assert.deepEqual(dirs.filter((d) => !known.has(d)), []);
  });

  test("表の置き場（導いた共有のパッケージを含む）は実在し、アプリの名前は重ならない", () => {
    for (const p of [...targets.apps.flatMap((a) => a.paths), ...targets.shared]) {
      assert.ok(fs.existsSync(new URL(`../${p}`, import.meta.url)), `${p} がありません`);
    }
    assert.equal(new Set(ALL).size, ALL.length);
  });
});

describe("resolveTargets（共有のパッケージを依存から導く。純粋）", () => {
  const app = (name, deps) => ({ name: `@t/${name}-web`, dir: `apps/${name}-web`, deps });
  const pkg = (name, deps = []) => ({ name: `@t/${name}`, dir: `packages/${name}`, deps });
  const table = {
    apps: [
      { app: "a", paths: ["apps/a-web/"] },
      { app: "b", paths: ["apps/b-web/"] },
    ],
    shared: ["e2e/x/"],
    notScreens: ["apps/sync/"],
  };
  const manifests = [
    app("a", ["@t/a-core", "@t/kit"]),
    app("b", ["@t/b-core", "@t/kit"]),
    { name: "@t/sync", dir: "apps/sync", deps: ["@t/only-sync", "@t/a-core"] },
    pkg("a-core", ["@t/deep"]),
    pkg("b-core"),
    pkg("kit", ["@t/base"]),
    pkg("base"),
    pkg("deep"),
    pkg("only-sync"),
  ];

  test("1 つのアプリだけが読むパッケージ（推移的に含む）はそのアプリのもの、2 つ以上が読むものは共有", () => {
    const r = resolveTargets(table, manifests);
    assert.deepEqual(r.apps, [
      { app: "a", paths: ["apps/a-web/", "packages/a-core/", "packages/deep/"] },
      { app: "b", paths: ["apps/b-web/", "packages/b-core/"] },
    ]);
    // base は kit の依存なので、kit を読む 2 アプリの共有
    assert.deepEqual(r.shared, ["e2e/x/", "packages/base/", "packages/kit/"]);
    assert.deepEqual(r.notScreens, ["apps/sync/"]);
  });

  test("どのアプリも読まないパッケージ（同期サーバーだけが読むもの）は、どこにも入らない", () => {
    const r = resolveTargets(table, manifests);
    assert.ok(![...r.shared, ...r.apps.flatMap((a) => a.paths)].includes("packages/only-sync/"));
  });

  test("共有のパッケージを足しても、表を触らずに全アプリを撮る側へ入る", () => {
    const r = resolveTargets(table, [...manifests.map((m) => (m.dir.startsWith("apps/") && m.name !== "@t/sync" ? { ...m, deps: [...m.deps, "@t/newshared"] } : m)), pkg("newshared")]);
    assert.ok(r.shared.includes("packages/newshared/"));
  });

  test("アプリの package.json が見つからなければ例外（呼び出し側が全アプリへ倒す）", () => {
    assert.throws(() => resolveTargets({ ...table, apps: [...table.apps, { app: "c", paths: ["apps/c-web/"] }] }, manifests), /c の package.json/);
  });

  test("実物のワークスペース: 表の全アプリに package.json があり、共有に room-core・sync-client が入る（tasuki-sync だけが読むものは入らない）", () => {
    const r = resolveTargets(rawTargets, loadWorkspaceManifests());
    for (const p of ["packages/room-core/", "packages/sync-client/", "packages/ui/", "packages/web-kit/", "packages/markdown/"]) assert.ok(r.shared.includes(p), p);
    assert.ok(!r.shared.includes("packages/rate-limit/"));
    assert.ok(r.apps.every((a) => a.paths.length >= 1));
  });
});
