# 実画面で確かめる

## いつ使うか・拠り所

画面・同期の振る舞いを、ユニットテストの外の**実経路**で確かめるときに使います。

- テストが緑・型検査が通るだけで完了と言わない。利用者が通る経路（実画面・実プロトコル）で確かめる（MUST。憲法 原則 V・DoD 5）
- ユニットテストが拾えないもの（レイアウト崩れ・アセットのパス・実配信の問題）は実経路で補う（同）
- 起動のコマンドとポートの正本は [`docs/guides/development.md`](../development.md) の「まとめて起動」「個別起動」。ここはその使い方の手順

残したい確認は、手で測って終わりにせず E2E にします（DoD 2。`e2e/README.md`）。この手順は、E2E を書く前の探りと、
E2E が見ない見た目の確認と、敵対的レビューでの比較（[敵対的レビュー](./adversarial-review.md) 手順 3・4）に使います。

## 1. ポートが空いているかを確かめる

開発用のポートは固定です。玄関 `5175`、各ツール `5173`・`5174`・`5176`〜`5183`、同期サーバー `8787`。
手元の E2E のハーネスは、Caddy と同期サーバーのポートを OS の空きから選ぶので、ここでは見ません（`e2e/harness/paths.ts` の `automaticPorts()`）。

```bash
ss -tlnp | grep -E ':(8787|517[3-9]|518[0-3])\b'
```

- **何も出なければ進む。**
- **自分が前に起動したものが残っていたら止める**（`ss -tlnp` の pid を見て、自分のものだけを止める）
- **別のセッション・別のエージェント・人が使っていたら、止めない。** 同じ機械で同時に 2 組の dev サーバーは起動できない
  （dev の同期サーバーと各ツールはポートを固定で使う。#486）。空くのを待つか、別の機械・コンテナで行う
- **埋まったまま起動しない。** 各ツールの Vite は埋まっていると黙って次のポートへ逃げるが、玄関の転送先は固定のポートなので、
  **玄関から開いた画面が別のセッションのサーバーにつながり、他人のコードを測ることになる**。同期サーバーは `EADDRINUSE` で落ちるが、
  画面は開けてしまう（`docs/guides/development.md`「個別起動」）

## 2. 起動する

全部を起動するか、玄関・同期サーバー・確かめたいツールの 3 つだけを起動します。どちらもバックグラウンドで動かし、ログをファイルへ残します。

```bash
pnpm dev > /tmp/tasuki-dev.log 2>&1 &
```

```bash
pnpm --filter @tasuki/sync dev > /tmp/tasuki-sync.log 2>&1 &
pnpm --filter @tasuki/landing dev > /tmp/tasuki-landing.log 2>&1 &
pnpm --filter @tasuki/roulette-web dev > /tmp/tasuki-roulette.log 2>&1 &
```

- 起動したら、ログにエラーが無いこと・**ログに出た URL のポートが手順 1 の固定のポートと同じ**ことを確かめる
- 同期サーバーが立ったかは `ss -tlnp | grep ':8787\b'` で見る

## 3. 玄関から開く

**入口は必ず <http://localhost:5175/>（玄関）。** 各ツールの dev サーバーを直接開くと、玄関への送り返しと base のリダイレクトが噛み合って
再読み込みが止まりません（`docs/guides/development.md`「玄関から通しで使う」）。

玄関でルームを作り、札からツールへ入ります。2 人目は招待の URL から入ります。操作の書き方（ボタンの名前・入り方）は、
**`e2e/support/` の補助関数と `e2e/specs/` の既存の spec を写します**（例: `e2e/support/roulette.ts` の `openRouletteTool`・`joinRouletteTool`）。
ここに画面の文言を写すと、画面を変えるたびにずれます。

## 4. Playwright で測る

目で見て「大丈夫そう」で終えず、数で確かめます。測るスクリプトは**リポジトリの外の作業用のディレクトリ**に置き、コミットしません。
作業ツリーの中に置く必要がある一時 spec・比較のページは、`<名前>.tmp.spec.ts`・`<名前>.tmp.html` のように、
名前で一時ファイルだと分かるようにします。`git add` は残すファイルを **1 ファイルずつ指定**し、
ディレクトリ単位では足しません。コミット前に `git diff --cached --name-only` と `git diff --cached` で、
一時ファイルが混ざっていないか確かめます。これらの名前は `.gitignore` では無視されません。
置いている間は、未追跡ファイルを含む変更を拒む変異検査（`pnpm check:fast` の変異の段も含む）が起動しません。
**変異検査の前に**一時ファイルを作業ツリーの外へ移し、`git status --porcelain` が空か確かめます。
検査後に戻して使った場合も、終わったら作業ツリーの外へ移します（手順 6）。

Playwright は `e2e` パッケージの依存（`@playwright/test`）を使います。ブラウザが無い・版が合わないときは、
`pnpm --filter @tasuki/e2e exec playwright install chromium` で入れるか、入れられない環境なら「確かめられなかったこと」に書きます（#487）。

```js
// <作業用のディレクトリ>/measure.mjs — node <作業用のディレクトリ>/measure.mjs <リポジトリの絶対パス>
import { createRequire } from "node:module";
import path from "node:path";

const repo = process.argv[2];
const require = createRequire(path.join(repo, "e2e", "package.json"));
const { chromium } = require("@playwright/test");

const browser = await chromium.launch();
for (const width of [320, 1280]) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  await page.goto("http://localhost:5175/");
  // ここでルームを作ってツールへ入る（手順 3）
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  console.log(`${width}px: 横のはみ出し ${overflow}px`);
  await page.screenshot({ path: `/tmp/tasuki-${width}.png`, fullPage: true });
  await page.close();
}
await browser.close();
```

よく測るもの:

| 確かめたいこと | 測り方 |
|---|---|
| 狭い幅で横にはみ出さない | `scrollWidth - clientWidth` が 0 |
| 要素が重ならない・切れない | `locator.boundingBox()` の矩形どうしの交差・親の矩形からのはみ出し |
| 幅の段で並びが変わる | 完了条件の幅に加え、段の境目（`40rem`・`64rem`・`90rem`。`docs/adr/0025` 決定 1）の 1px 手前と切り替わった直後で `boundingBox()` を比べる。`40rem` が 640px なら 639・640px |
| 流体の字と固定の箱で文字が割れない | 字が大きくなっても箱が広がらない、境目の手前の帯を 1px 刻みで測り、折り返し・切れ・はみ出しを見る。#491 で見つかった帯は 628〜639px |
| 文字が読める | 計算済みの色（`getComputedStyle`）からコントラスト比を出す（`e2e/support/a11y.ts` の補助関数が使える） |
| キーボードで使える | `page.keyboard.press("Tab")` の後の `document.activeElement` と、フォーカスの輪が見えるか |
| 動きを減らす設定 | `page.emulateMedia({ reducedMotion: "reduce" })` の後で同じ操作をする |
| 同期が届く | `browser.newContext()` を 2 つ作り、片方の操作がもう片方の画面に出るまでの時間と中身 |
| 同期の中身 | `page.on("websocket")` でフレームを読む（`e2e/support/ws-frames.ts` が例） |

段の幅は実際の CSS とブラウザの設定から確かめます。完了条件の幅だけで終えず、上の境目と手前の帯を加えて測ります（#505）。

撮った画面は自分で開いて見ます。数で測れない見た目（揃い・余白の感じ）は、撮った画面を添えて人に判断を頼みます。

### 要素の置き場を決める前に測る（#834）

新しい要素（知らせ・帯・ボタンの列など）をどこへ置くかは、**決める前に**、実画面で周りの要素（sticky な枠・帯・盤・横の列）の位置と大きさを測り、
その数値（`boundingBox()` の `y`・`height`、sticky の `top`、スクロール位置ごとの値）を**設計の決め（PR 本文・計画）に書く**。測り方は上の表の `boundingBox()` と同じ（sticky の `top` は `getComputedStyle` で読む）。
測らずに決めると、置いては外すことを繰り返す。#828 では、映す表示の知らせの置き場が 3 回続けて外れた（浮かべると盤に重なる・帯の中は横の列を隠す・sticky な枠の中の 1 行は盤に乗る）。
4 回目に、sticky な枠の外・流れの外へ置いて収まった。先に枠・帯・盤を測っていれば、1〜2 回は減った見込みである。

- 測るのは、置き場の候補ごとに「何と重なるか・何を隠すか・スクロールしても見えるか」。幅は完了条件の幅と段の境目（上の表）
- 数値の無い「ここなら収まりそう」は、設計の決めにしない

### 測るときの罠

測る側の誤りで「動かない」と判定したことが複数ある。判定を書いたら、判定が空振りしないかを先に疑う。

- **文字列の一致は、当たってはいけないものに当たる。** 本文全体の `innerText` への正規表現は観察には使ってよいが、合否の判定には使わない。
  `aria-label` で特定できる状態表示に当てる。選択子が掴めないときは、推測せず `ariaSnapshot()` で読み上げ名を実測する（CSS の `::after` の生成内容が名前に混ざることがある）
- **`toContain` は、接頭辞が入れ子だと恒真になる**（`/assets/` は `/timer/assets/…` にも含まれる）。`startsWith` を使う。
  応答は status だけで見ない（資材が無くても `index.html` が 200 で返る）。`Content-Type` で見分ける
- **`toHaveCount` と `innerText()` は、見えているかを問わない。** 利用者に見えることを判定に含めるなら `toBeVisible()` を明示する
- **否定は空振りしやすい。** 絞り込んだ先を 0 件で判定する前に、絞り込んだ対象そのものが在ること（`toHaveCount(1)`）を固定する。
  可能なら、否定でなく肯定で言う（「参加画面に戻っていない」でなく「参加画面では描かれない要素が見える」）
- **集めたものを型で絞ってから走査しない。** 否定を証明する検査で絞ると、絞った外の漏洩を見逃す
- **救済・再試行・縮退のある経路は、それが隠す壊れ方を別の手段で見る。** 縮退先と正解が一致すると恒真になるので、作成者でなく他人（2 人目・別の役割）で試す
- **`context.setOffline(true)` では、既存の WebSocket は切れない。** 切断はタブを閉じるか再読込で作る。`sr-only` のラジオは `check()` できない（包んでいるラベルを押す）
- **位置は計算値から組まず、`elementFromPoint` で突く。** 描かれた結果を測る。画面全体の要素を一括で採ると行の中が見えず、`fullPage` の撮影は地の模様が途切れて見える
- **`document.fonts.check()` は、該当する面が無いと true を返す。** `status === 'loaded'` の `FontFace` を探す
- **通知は、出したかでなく、操作した地点から見えるかを測る**（`getBoundingClientRect().top` とスクロール位置）
- **dev サーバーの初回のロードは遅い。** 温めてから測る
- **「1px も変わらない」という予測**（死んだ規則の削除など）は、画素比較で確かめる。変更前の撮影は `git stash` でなく、
  `git restore --source <前のコミット> --worktree -- <パス>` で取る（`git checkout <SHA> -- <パス>` は index も書く。未追跡のファイルの `git diff` は常に空）
- **応答しないサーバーを作るときは、自分で起動した同期サーバーのプロセスに `SIGSTOP`・`SIGCONT` を送る**（接続は生きたまま応答だけ止まる）。他の人のプロセスには送らない

## 5. 報告する

報告の「確かめたこと」に、**起動したもの・開いた経路・幅・測った値**を書きます（`docs/adr/0030` 決定 4）。

```markdown
## 確かめたこと
- 玄関（:5175）からルームを作り roulette へ入った。320px・1280px で横のはみ出し 0px
- 2 つのコンテキストで回し、両方の画面に同じ結果が出た（3 回）

## 確かめられなかったこと
- 実機の iOS Safari（手元に無い）
```

撮った画面はコミットしません。PR に添えるときは PR のコメントか本文に貼ります（主な状態は CI が撮ります。下の「PR ごとに見せる」）。

## 6. 後片付け

起動したものは使い終わったら止めます（`AGENTS.md`「環境について」）。

```bash
ss -tlnp | grep -E ':(8787|517[3-9]|518[0-3])\b'
```

自分が起動したものが残っていたら、その pid を止めてから、もう一度確かめます。別の人のものは止めません。

作業ツリーに置いた一時 spec・比較のページも、リポジトリの外の作業用のディレクトリへ移します。
`git status --short` と `git diff --cached --name-only` で、作業ツリーにもステージにも一時ファイルが残っていないか確かめます。
消す前に、`git ls-files <ディレクトリ>` で追跡下のファイルが混ざっていないかを見る。消してよいのは、自分が作ったファイルだけ。サブエージェントは `rm` を使わず上書きし、消す必要があればまとめ役が消す（`docs/guides/procedures/orchestration.md`）（`rm -rf <ディレクトリ>` で追跡下のファイルまで消した例がある）。
誤ってステージした一時ファイルは、`git restore --staged -- <一時ファイル>` でそのファイルだけ外してから移します。

## PR ごとに見せる（#806）

動くものを利用者に見せるのは、作り終えた後では遅い（見た目のずれが大きくなってから見つかり、作り直しになった。#763〜#769）。
画面に触れる PR は、**手元で起動しなくても見られる形**にします。

**CI の撮影（`ci.yml` の `screens` ジョブ）**

- 画面に触れる PR で、触ったアプリの主な状態を DoD の 5 つの幅（320・390・768・1280・1920。`definition-of-done.md`）で撮ります。PR の Checks の `screens` を開き、実行の Summary の頁の「画面の撮影」に成果物（`screens-<run id>`）の名前と開き方が出ます（撮れなかったアプリがあれば、そこに並びます）。
  ダウンロードして解凍し、`index.html` を開くと、アプリ・状態ごとに幅の順で並びます（画像は `<アプリ>/<状態>-<幅>.png`）
- **見せるだけで、合否に使いません**（ADR 0035 決定 4）。画素は比べず、必須チェックにも入れず、落ちても PR は赤くなりません
- **PR にコメントは書きません**（`GITHUB_TOKEN` の権限は read を既定にする。ADR 0012 D8）。PR の Checks から届くので、本文にリンクは書きません
- 画面に触れない PR（文書・同期サーバー・試験だけ。`ci.yml` は撮影の仕組みなので撮る）では、撮影は飛びます。どの変更がどのアプリに当たるかの表は `e2e/screenshots/targets.json`、状態への着き方は `e2e/screenshots/openers.ts`。
  **アプリを足すときは、この 2 つに 1 行ずつ足します**（足し忘れは `scripts/ci-screens.test.mjs`・`e2e/tests/screenshot-targets.test.ts` が落とします）
- 手元で同じ撮影を流すには、`TASUKI_SHOT_APPS=roulette,agenda pnpm --filter @tasuki/e2e e2e:screens`（既定は全アプリ。画像は e2e の test-results の下の screens に出ます。`TASUKI_SHOT_DIR` で変えられます）。通常の `pnpm e2e` には混ざりません

**CI の撮影で足りる場面・手元で確かめる場面**

| 場面 | どちらで |
|---|---|
| 見た目の変化を利用者に見せて、早く感想をもらう | CI の撮影（PR を立てたら見せられる） |
| 主な状態（ルームに入った直後・玄関）の並びと余白の確認 | CI の撮影 |
| 操作の途中・開票や結果の演出・動き・文字 200%・段の境目の 1px 手前 | **手元で live-check**（上の手順 1〜5）。撮影は主な状態の静止画だけ |
| 数で測る（はみ出し・重なり・コントラスト・同期） | 手元で測り、残すものは E2E にする（撮影は測らない） |
| 撮影に無い状態を見せたい | `openers.ts` に状態を足すか、手元で撮った画像を PR の本文に貼る |
