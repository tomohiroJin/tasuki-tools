# 開発環境ごとの注意

手元の Node が古いとき・クラウドのセッション・Codex・9p マウントの上で作業するときの手順と注意です。
道具の版の表と `check-toolchain` は [`development.md`](./development.md) の「前提」にあります。入口は [`development.md`](./development.md)（「どこに何があるか」の表）です。

## 手元のシステムの Node が古いとき

手元（devcontainer など）のシステムの Node が 22 系のままで、`toolchain.json` の `node`（26 系）に届かないときは、
26 系を別の場所に置き、**PATH の先頭に足して**流します。システムの Node は触りません。

```bash
# 例: https://nodejs.org/dist/v<版>/ の tar.xz を SHASUMS256.txt で照合して展開した場所
export PATH="$HOME/.local/node-v<版>-linux-x64/bin:$PATH"
node -v   # toolchain.json の node 以上で、かつ同じ major であることを確かめてから流す（Renovate が下限を上げたら手元も入れ替える）
```

コンテナのシステムの Node を上げるかどうかは claym 側（`.devcontainer/Dockerfile`。同じ Node で動く MCP サーバーや
Codex CLI に影響する）の判断です。Tasuki の検査は 26 系を前提に流します（`check-toolchain` が止めます）。

## クラウドのセッションで道具を揃える

claude.ai/code のクラウドのセッションでは、外への通信がプロキシを通り、**届かない取得先があります**
（プロキシが `CONNECT` に 403 を返す）。何が取れて何が 403 になるかは #509 で実測しました。
表と、どの取り方を選んだかの理由は [`docs/adr/0033`](../adr/0033-cloud-session-toolchain.md) にあります。

| 道具 | 揃え方 | クラウドのセッションで |
|---|---|---|
| Bun | 公式の配布物（GitHub Releases）を `SHASUMS256.txt` と照合し、`~/.bun/bin/bun` に置く（下のコマンド。本番と同じ取り方） | 取れる。`bun.sh/install` は 403 |
| Caddy | 何もしない。E2E のハーネスが GitHub Releases から取り、公式の checksums と照合する | 取れる |
| Chromium・ffmpeg | `pnpm --filter @tasuki/e2e exec playwright install chromium`（Playwright の CDN から取る） | **取れない**。Playwright の CDN が 403 |
| WebKit（`pnpm e2e:webkit`） | `pnpm --filter @tasuki/e2e exec playwright install --with-deps webkit`（Playwright の CDN から取る。OS の依存に sudo が要る） | 未実測（同じ CDN なので取れない見込み）。CI の `e2e-webkit` に任せる（`docs/adr/0031` の追記（#674）） |
| shellcheck | 版を宣言していない（CI はランナーに入っているものを使う） | コンテナに無い。照合できる取得先が無い |

コンテナには、宣言と違う版の Bun（`~/.bun/bin/bun`）と、宣言と違う revision のブラウザ（`PLAYWRIGHT_BROWSERS_PATH` の先）が
入っていることがあります。`check-toolchain` が止めたら、次のとおり揃えます。
最後に出る版は入れた実体のものです。別の bun が PATH の先にあると `check-toolchain` は止まり続けるので、`command -v bun` で確かめます。

```bash
# Bun（Linux x64）。リポジトリの直下で流す（版は toolchain.json から読む）。照合が合わなければ置き換えずに止まる
bash -c 'set -euo pipefail
v="$(node -p "require(\"./toolchain.json\").bun")"
d="$(mktemp -d)"
base="https://github.com/oven-sh/bun/releases/download/bun-v$v"
curl -fsSL -o "$d/bun-linux-x64.zip" "$base/bun-linux-x64.zip"
curl -fsSL -o "$d/SHASUMS256.txt" "$base/SHASUMS256.txt"
(cd "$d" && grep " bun-linux-x64.zip\$" SHASUMS256.txt | sha256sum -c -)
mkdir -p "$HOME/.bun/bin"
unzip -o -j -q "$d/bun-linux-x64.zip" bun-linux-x64/bun -d "$HOME/.bun/bin"
rm -rf "$d"
"$HOME/.bun/bin/bun" --version'
```

**Chromium と ffmpeg が揃わないときは、E2E を流さず CI に任せます。**

- 報告の「確かめられなかったこと」に、止まった道具と届かなかった取得先を書きます。
  例: 「E2E: `check-toolchain e2e` が Chromium 1248 と ffmpeg 1013 が無いと止めた。取得先の `cdn.playwright.dev` が 403。CI の E2E に任せた」
- **別の取得先や別の revision で代えません。** Chrome for Testing の配布物（`storage.googleapis.com`）からは同じ版の Chromium と
  headless shell が取れますが、動画の記録に要る ffmpeg は Playwright の CDN にしかありません。Chromium だけを置くと、
  画面を開く spec が全件「ffmpeg が無い」で落ちます（`check-toolchain e2e` もこれを止めます）。
  別の revision の ffmpeg を置くと、要求と違う版で試すことになります（`docs/adr/0031` 決定 2）
- 環境の持ち主が、クラウドの環境の設定（Network access の Allowed domains）に `cdn.playwright.dev` を足せば、
  上の表の `playwright install chromium` がそのまま使えるはずです（足したあとの動きは、まだ確かめていません）

**shellcheck が無いときも、CI に任せます。** `check:fast` の quality が失敗になるので、
「確かめられなかったこと」に「shellcheck: コンテナに無い。CI に任せた」と書きます。

## Codex で作業するとき

Codex は `AGENTS.md` をそのまま読む（`CLAUDE.md` は読まない）。`.codex/hooks.json` の PreToolUse フックで、本番デプロイに当たるコマンドを
`deny` で拒む歯止めを置いている（`scripts/codex-guard-hook.mjs`。判定の正本は `scripts/lib/agent-guard.mjs`）。決めた ADR は `docs/adr/0032` の追記（#578）。
**プロジェクトを信頼した状態の Codex の実機で止まることを確かめた（2026-11-12。フックの信頼は `--dangerously-bypass-hook-trust` で飛ばした 1 回で、`/hooks` で信頼した経路は未実測）。信頼していない場所ではフックが読まれず効かない（実測）**。Claude Code と違い Codex は `ask` を扱えないので、当たれば拒む（人が承認して進む道は無い）。
**効いていても、本番デプロイは人の承認を待つ操作のまま**（`AGENTS.md`「AI 運用規則」）。

**フックが効くための手元の用意**（リポジトリからは見えない状態なので、検査も見ない）:

- プロジェクトを信頼する（`~/.codex/config.toml` の `[projects."<絶対パス>"]` に `trust_level = "trusted"`）。信頼していないと `.codex/` は読まれない
- `/hooks` でこのフックを信頼する。新しいフック・中身が変わったフックは、信頼するまで黙って飛ばされる（止まらない）。この手順を通した状態での実機の確認は未実測
- `[features] hooks = false`（`--disable hooks`）にしない

範囲は本番デプロイだけ。`gh pr create` の先行 PR の確認ほかは Codex では効かないので、`AGENTS.md` の「作業の始めに」の確認を自分で行う。
Codex 用のスキルや `.codex/config.toml` の規則は置かない（`scripts/audit-agent-entries.mjs` が止める。`docs/adr/0030` 決定 3 の追記（#578））。
`AGENTS.md` は大きくしすぎない。Codex は指示ファイルの合計に上限（`project_doc_max_bytes`。既定 32 KiB）があり、超えた分は読まれない。

## 9p 越しで実行するときは依存の実体を逃がす（任意）

devcontainer を **Windows / WSL のマウント（`/workspaces` など 9p 越しのパス）** で開いている場合、
そのままでは検査が桁違いに遅くなります。テストランナーは大量のファイルを読むため、
9p 越しだと I/O がすべてプロトコル越しの往復になるためです。

**遅さの原因は依存の実体であって、リポジトリのソースではありません。**
読まれるファイルのほとんどは `node_modules` に入った依存の実体で、これは
`pnpm-lock.yaml` から再生成できます。そこで **ソースは 9p 上に置いたまま、
依存の実体だけをコンテナのファイルシステムへ逃がします。**

**逃がすこと自体は任意（opt-in）です。** 下の手順を踏まなければ依存の置き場所は変わらないので、
9p 越しでない環境と CI は手順そのものを気にする必要はありません。

**ただし 1 点だけ、逃がさない環境と CI にも効く設定があります。** 逃がした配置では、
pnpm 11.28 以降が作業パッケージの持ち上げを `ERR_PNPM_INVALID_DEPENDENCY_NAME` で拒み、
install もスクリプト前の依存の確認も止まります。そのため `pnpm-workspace.yaml` に
`hoistWorkspacePackages: false` を置いていて、これはリポジトリ全体に効きます（#439）。
作業パッケージは使う側の依存として直接リンクされるので持ち上げは要りませんが、
**`@tasuki/*` を名前で読むなら、読む側の `package.json` に `workspace:*` で宣言してください。**
宣言しないと、どの環境でも解決できずに落ちます。
この行を消したり `true` にしたりしても CI は緑のままで、逃がした手元だけが壊れるので、
`scripts/audit-supply-chain-config.mjs` が `false` であることを必須として見ています。
環境変数 `pnpm_config_hoist_workspace_packages` はこの設定より優先されるので、置かないでください。

```bash
# 一度だけ: 逃がし先を作り、ワークスペース直下から symlink を張る
# 逃がし先は「チェックアウトごとに別のディレクトリ」にすること（下記 5 を参照）
mkdir -p ~/.pnpm-virtual/tasuki
ln -s ~/.pnpm-virtual/tasuki .pnpm-virtual

# 既存の node_modules を消してから、フラグ付きで入れ直す
rm -rf node_modules
pnpm install --virtual-store-dir=.pnpm-virtual
```

`.pnpm-virtual` は相対パスなので、symlink を張った人だけ実体がリンク先へ置かれます。

効いたかどうかは、**所要時間ではなく実体の位置で確認してください。**

```bash
readlink .pnpm-virtual                  # 逃がし先が出る
find node_modules -type f | wc -l       # 桁違いに減っていれば実体が移っている
```

### 落とし穴 5 つ

いずれも実測で確かめたものです。

1. **`pnpm install` は `node_modules` があると置き場所の変更を無視して即終了します。**
   フラグを足しても何も起きません。**必ず `rm -rf node_modules` してから**入れ直します。
2. **掃除した後に素の `pnpm install` を打つと既定へ戻ります。**
   しかも古い `.pnpm-virtual` がそのまま取り残されます（実体が二重に残る）。
   `rm -rf node_modules` の後は必ずフラグを付けてください。
   戻してよい場合は `.pnpm-virtual` も一緒に消します。
3. **`.gitignore` の `.pnpm-virtual` に末尾スラッシュを付けてはいけません。**
   付けるとディレクトリ限定になり、ここで張る **symlink には当たりません**。
4. **このコマンドを `package.json` のスクリプトに包んではいけません。**
   `pnpm run` の中で `pnpm install` を呼ぶと `--virtual-store-dir` が無視され、
   **黙って既定の配置になります**（実測。`"install:9p": "pnpm install --virtual-store-dir=.pnpm-virtual"`
   を作って試したところ、逃がし先 0 ファイル・`node_modules` に全量が入った）。
   シェルから直接打つか、`pnpm run` を挟まないシェルスクリプトから呼んでください
   （`.sh` ファイルから呼ぶ形は実測で動くことを確認済み）。
5. **チェックアウトを複数持つなら、逃がし先もチェックアウトごとに分けてください。**
   同じ逃がし先を 2 つのチェックアウトで共有すると、後から `pnpm install` した側の
   内容で上書きされます。依存が同一のうちは動きますが（実測）、
   ブランチ間で依存が食い違うと壊れます。
   作業ツリー（`git worktree`）で逃がせているかは、`node_modules/.modules.yaml` の `virtualStoreDir` が逃がし先を指しているかで確かめます。
   9p かどうかは、置き場そのものに対して `stat -f` で見ます（マウント点は `/workspaces` の 1 階層下にあることがある）。

### 効果

| 実行場所 | `pnpm test` の所要 | 測定日 |
|---|---|---|
| 9p マウント上（逃がさない） | **20 分超**（3 回とも） | 2026-08-27 |
| 9p マウント上（**ソースは 9p のまま・実体だけ逃がす**） | **35 秒** | 2026-08-27 |
| コンテナのファイルシステム上（ソースごと移す） | 34 秒 | 2026-08-27 |

いずれも turbo のキャッシュを無効化（`--force`）した実測です。
**ソースごとコンテナへ移しても、実体だけ逃がした場合とほとんど変わりません。**
ソースを 9p に残せば、コンテナを作り直しても作業内容は失われません。
逃がした実体が消えても入れ直せば戻ります。

古い測定として、2026-08-09 の [#84](https://github.com/tomohiroJin/tasuki-tools/issues/84) では
9p 上で 22 分 38 秒・コンテナのファイルシステム上で 28.3 秒でした。当時の結論は
「リポジトリごとコンテナ側へクローンする」でしたが、上の手順により
**ソースを移さずに同じ速度が得られます。**

## 9p 上では大文字小文字が区別されない

9p マウントは大文字小文字を区別しません（`Foo.txt` と `foo.txt` が同一視されます）。
コンテナのファイルシステムと CI は区別します。**つまり import の綴りが実ファイルと
大小で食い違っていても 9p 上では緑になり、CI で落ちます。**
9p 上の緑は CI の緑を保証しません。

## 9p 上でディレクトリを移さない・消さない

9p 上では、ディレクトリの移動（`git mv <dir>`）の直後に、移動先が一時的に存在しないように見える（statx が ENOENT を返す）ことがあります。
その状態で `rm -rf <親のディレクトリ>` を実行すると、別の場所のファイルまで巻き込んで消えた例があります。

- ディレクトリを移す大きな構造変更は、コンテナ側のファイルシステムにクローンして行い、枝を push して、作業コピーへは `git fetch` と `checkout` で取り込む
- `/workspaces` 配下のリポジトリの中で、`node_modules` 以外に `rm -rf <ディレクトリ>` を使わない。退避が必要なら、トップレベルの `mv` にする
- 壊れても、コミット済みなら `git reset --hard` で戻せる。慌てて追加の削除をしない
