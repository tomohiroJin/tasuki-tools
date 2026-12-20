import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseShotPath, collectShots, renderSummary, renderIndexHtml } from "./summarize-screens.mjs";

describe("parseShotPath", () => {
  test("<アプリ>/<状態>-<幅>.png を読む（状態にハイフンがあってもよい）", () => {
    assert.deepEqual(parseShotPath("roulette/room-320.png"), { app: "roulette", state: "room", width: 320, file: "roulette/room-320.png" });
    assert.deepEqual(parseShotPath("landing/pick-tool-1920.png"), { app: "landing", state: "pick-tool", width: 1920, file: "landing/pick-tool-1920.png" });
  });

  test("形の違うもの（png 以外・階層違い・幅なし）は読まない", () => {
    for (const f of ["roulette/room-320.jpg", "room-320.png", "a/b/room-320.png", "roulette/room.png", "roulette/room-abc.png"]) {
      assert.equal(parseShotPath(f), null, f);
    }
  });
});

describe("collectShots", () => {
  test("ディレクトリの画像を、アプリ・状態・幅の順に並べて返す。無ければ空", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shots-"));
    for (const f of ["poker/room-1280.png", "poker/room-320.png", "agenda/room-320.png", "agenda/notes.txt"]) {
      fs.mkdirSync(path.join(dir, path.dirname(f)), { recursive: true });
      fs.writeFileSync(path.join(dir, f), "x");
    }
    assert.deepEqual(collectShots(dir).map((s) => s.file), ["agenda/room-320.png", "poker/room-320.png", "poker/room-1280.png"]);
    assert.deepEqual(collectShots(path.join(dir, "none")), []);
  });
});

const shots = [
  { app: "poker", state: "room", width: 320, file: "poker/room-320.png" },
  { app: "poker", state: "room", width: 1280, file: "poker/room-1280.png" },
  { app: "timer", state: "room", width: 320, file: "timer/room-320.png" },
];

describe("renderSummary", () => {
  test("枚数・アプリ・幅・成果物の名前と開き方を出す。成果物の URL があればリンクにする", () => {
    const md = renderSummary(shots, { artifactName: "screens-123", artifactUrl: "https://example.test/a/1" });
    assert.match(md, /3 枚/);
    assert.match(md, /poker・timer/);
    assert.match(md, /320・1280/);
    assert.match(md, /\[screens-123\]\(https:\/\/example\.test\/a\/1\)/);
    assert.match(md, /index\.html/);
    assert.match(md, /合否に使わない/);
  });

  test("URL が無ければ名前だけを出す", () => {
    const md = renderSummary(shots, { artifactName: "screens-123", artifactUrl: "" });
    assert.match(md, /`screens-123`/);
    assert.doesNotMatch(md, /\]\(/);
  });

  test("1 枚も無いときは、撮れなかったと書く（赤にはしない）", () => {
    const md = renderSummary([], { artifactName: "screens-123", artifactUrl: "" });
    assert.match(md, /撮れた画像がありません/);
  });
});

describe("renderSummary: 撮るはずのアプリが撮れていないとき", () => {
  test("1 枚も無いアプリを「撮れなかった」として並べる（撮れたアプリは並べない）", () => {
    const md = renderSummary(shots, { artifactName: "screens-1", artifactUrl: "", expectedApps: ["poker", "timer", "vote", "dice"] });
    assert.match(md, /撮れなかった\*\*: vote・dice/);
    assert.doesNotMatch(md, /撮れなかった[^\n]*(poker|timer)/);
  });

  test("全部撮れていれば何も出さない・指定が無ければ見ない", () => {
    assert.doesNotMatch(renderSummary(shots, { artifactName: "s", artifactUrl: "", expectedApps: ["poker", "timer"] }), /撮れなかった/);
    assert.doesNotMatch(renderSummary(shots, { artifactName: "s", artifactUrl: "" }), /撮れなかった/);
  });

  test("1 枚も無いときも、撮るはずだったアプリを並べる", () => {
    const md = renderSummary([], { artifactName: "s", artifactUrl: "", expectedApps: ["poker", "vote"] });
    assert.match(md, /撮れた画像がありません/);
    assert.match(md, /撮れなかった: poker・vote/);
  });
});

describe("renderIndexHtml", () => {
  test("アプリごとに画像を並べ、名前の記号をエスケープする", () => {
    const html = renderIndexHtml([...shots, { app: "a<b", state: "room", width: 320, file: "a<b/room-320.png" }]);
    assert.match(html, /<img src="poker\/room-320\.png"/);
    assert.match(html, /a&lt;b/);
    assert.doesNotMatch(html, /<h2>a<b/);
  });
});
