/**
 * 道具の一覧（`tool-id.ts`）から導いた宣言が、各監査の中で実体と照合されていることを見るテスト（#856 の D8・ADR-0014 決定 1）。
 *
 * 道具の名前を監査ごとに書かなくなったので、足し忘れは「一覧とパッケージの片方だけがある」形でしか現れない。
 * 両方の向きで、監査が赤になりパッケージを名指しすることを、書き換えた複製で確かめる。
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { countOf, createScriptCopyHarness } from "./lib/script-copy-harness.mjs";

const { runScriptCopy } = createScriptCopyHarness(".wiring-toollist-");

const READ = "readToolIds(REPO_ROOT)";
const WEB = "apps/%-web";
const CORE = "packages/%-core";

/** 監査と、その監査が道具の一覧から導くパッケージ・ずれの文言。 */
const AUDITS = [
  { script: "audit-structure.mjs", packages: [WEB, CORE], missing: "宣言にあるが実在しない: ", unexpected: "実在するが宣言に無い:   " },
  { script: "audit-domain-side-effects.mjs", packages: [WEB, CORE], missing: "宣言にあるが実在しない: ", unexpected: "実在するが宣言に無い:   " },
  { script: "audit-log-hygiene.mjs", packages: [WEB, CORE], missing: "宣言にあるが実在しない: ", unexpected: "実在するが宣言に無い:   " },
  { script: "audit-ui-components.mjs", packages: [WEB], missing: "宣言した web アプリが見つかりません: ", unexpected: "宣言されていません: " },
  { script: "audit-web-sync-boundary.mjs", packages: [WEB], missing: "宣言した web アプリが見つかりません: ", unexpected: "宣言されていません: " },
];

describe("道具の一覧と実体の照合の配線", () => {
  for (const { script, packages, missing, unexpected } of AUDITS) {
    test(`${script}: 一覧にだけ足した道具を、実在しないと名指しする`, () => {
      // Given: 一覧に、パッケージの無い道具を足す
      const broken = `[...${READ}, "ghost"]`;
      // When
      const r = runScriptCopy(script, (s) => s.replace(READ, broken));
      // Then: まず「壊れたこと自体」を確かめる
      assert.equal(countOf(r.source, broken), 1, "一覧を壊せていません");
      assert.notEqual(r.status, 0, `落ちていません。stdout:\n${r.stdout}`);
      for (const p of packages) assert.ok(r.stderr.includes(`${missing}${p.replace("%", "ghost")}`), r.stderr);
    });

    test(`${script}: パッケージが在るのに一覧に無い道具を、宣言に無いと名指しする`, () => {
      // Given: 一覧から、パッケージの在る道具を 1 つ落とす（例外を持たない道具にする）
      const broken = `${READ}.filter((id) => id !== "amida")`;
      // When
      const r = runScriptCopy(script, (s) => s.replace(READ, broken));
      // Then: まず「壊れたこと自体」を確かめる
      assert.equal(countOf(r.source, broken), 1, "一覧を壊せていません");
      assert.notEqual(r.status, 0, `落ちていません。stdout:\n${r.stdout}`);
      for (const p of packages) assert.ok(r.stderr.includes(`${unexpected}${p.replace("%", "amida")}`), r.stderr);
    });
  }
});
