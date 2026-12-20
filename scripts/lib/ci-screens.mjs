/**
 * 「画面に触れる PR か・どのアプリを撮るか」の判定（#806）。
 *
 * 表は `e2e/screenshots/targets.json`（撮る側の spec も同じ表を読む。共有のパッケージは各アプリの依存から導く）。**撮るのは見せるためで、合否に使わない**（ADR 0035 決定 4）ので、
 * 迷ったら全アプリを撮る側へ倒す（fail-open。撮りすぎても時間が掛かるだけで、撮り損ねは「見せ損ね」になる）。
 */
import fs from "node:fs";

/** 表を読む（アプリの表と、パッケージでない置き場。共有のパッケージは `resolveTargets` が導く）。 */
export function loadTargets(url = new URL("../../e2e/screenshots/targets.json", import.meta.url)) {
  return JSON.parse(fs.readFileSync(url, "utf8"));
}

/**
 * ワークスペース（`apps/*`・`packages/*`）の package.json を読み、{ name, dir, deps } の一覧にする。
 * deps は `workspace:` の依存のうち、実行・ビルドに要るもの（dependencies・peerDependencies・optionalDependencies）。
 * 試験の補助だけの devDependencies は含めない（試験の道具を直しただけで全アプリを撮らない）。
 */
export function loadWorkspaceManifests(root = new URL("../../", import.meta.url)) {
  const manifests = [];
  for (const group of ["apps", "packages"]) {
    const groupUrl = new URL(`${group}/`, root);
    if (!fs.existsSync(groupUrl)) continue;
    for (const entry of fs.readdirSync(groupUrl, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const file = new URL(`${group}/${entry.name}/package.json`, root);
      if (!fs.existsSync(file)) continue;
      const pkg = JSON.parse(fs.readFileSync(file, "utf8"));
      const deps = ["dependencies", "peerDependencies", "optionalDependencies"].flatMap((k) =>
        Object.entries(pkg[k] ?? {}).filter(([, v]) => String(v).startsWith("workspace:")).map(([n]) => n),
      );
      manifests.push({ name: pkg.name, dir: `${group}/${entry.name}`, deps });
    }
  }
  return manifests;
}

/**
 * 表（アプリ・パッケージでない置き場）と、ワークスペースの依存の一覧から、判定に使う表を作る（純粋）。
 *
 * 各アプリ（`paths` の `apps/…` の package.json）が、依存をたどって（推移的に）読むパッケージを数え、
 * **2 つ以上のアプリが読むパッケージは共有（変わると全アプリを撮る）・1 つだけが読むパッケージはそのアプリのもの**にする。
 * 共有のパッケージを手の一覧に足し忘れる形（room-core・sync-client・protocol など）を、依存の宣言から導いて止める。
 * アプリに対応する package.json が無ければ例外（呼び出し側が全アプリへ倒す）。
 */
export function resolveTargets(targets, manifests) {
  const byName = new Map(manifests.map((m) => [m.name, m]));
  const packageNames = new Set(manifests.filter((m) => m.dir.startsWith("packages/")).map((m) => m.name));
  const closures = targets.apps.map((a) => {
    const roots = manifests.filter((m) => m.dir.startsWith("apps/") && a.paths.includes(`${m.dir}/`));
    if (roots.length === 0) throw new Error(`${a.app} の package.json が見つかりません`);
    const seen = new Set();
    const visit = (name) => {
      if (seen.has(name)) return;
      seen.add(name);
      for (const dep of byName.get(name)?.deps ?? []) visit(dep);
    };
    for (const r of roots) visit(r.name);
    return [...seen].filter((n) => packageNames.has(n));
  });
  const users = new Map();
  closures.forEach((names, i) => names.forEach((n) => users.set(n, [...(users.get(n) ?? []), i])));
  const dirOf = (name) => `${byName.get(name).dir}/`;
  const sorted = (xs) => [...xs].sort();
  const sharedPackages = sorted([...users].filter(([, idx]) => idx.length >= 2).map(([n]) => dirOf(n)));
  return {
    apps: targets.apps.map((a, i) => ({
      app: a.app,
      paths: [...a.paths, ...sorted(closures[i].filter((n) => users.get(n).length === 1).map(dirOf))],
    })),
    shared: [...new Set([...targets.shared, ...sharedPackages])],
    notScreens: targets.notScreens,
  };
}

/** 判定に使う表（読んで、導いたもの）。 */
export function loadResolvedTargets() {
  return resolveTargets(loadTargets(), loadWorkspaceManifests());
}

/** 画面を変えない変更（試験・文書）。置き場がアプリでも、これだけなら撮らない。 */
function isNotScreenFile(file) {
  return /\.(md|test\.[cm]?[jt]sx?|spec\.[cm]?[jt]sx?)$/.test(file) || /(^|\/)(tests|__tests__)\//.test(file);
}

/**
 * 変更ファイルの一覧から、撮るかどうかと撮るアプリを決める。
 * `apps` は表の並びで返す。共有の置き場・表に無い `apps/` 配下・一覧が読めないときは全アプリ。
 */
export function decideScreens(changedFiles, targets) {
  const all = targets.apps.map((a) => a.app);
  if (!Array.isArray(changedFiles) || changedFiles.length === 0) return { screens: true, apps: all };
  const hit = new Set();
  for (const file of changedFiles) {
    if (isNotScreenFile(file)) continue;
    if (targets.notScreens.some((p) => file.startsWith(p))) continue;
    if (targets.shared.some((p) => file.startsWith(p))) return { screens: true, apps: all };
    const owner = targets.apps.find((a) => a.paths.some((p) => file.startsWith(p)));
    if (owner) hit.add(owner.app);
    // 表に無いアプリ（apps/ の新顔）は、どれを撮ればよいか分からないので全アプリ
    else if (file.startsWith("apps/")) return { screens: true, apps: all };
  }
  return { screens: hit.size > 0, apps: all.filter((a) => hit.has(a)) };
}

/** `$GITHUB_OUTPUT` へ書く行。 */
export function formatScreenOutputs(result) {
  return `screens=${result.screens}\nscreen_apps=${result.apps.join(",")}\n`;
}
