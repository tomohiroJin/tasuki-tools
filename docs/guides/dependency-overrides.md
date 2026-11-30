# 推移依存の脆弱性を overrides で塞ぐ

推移依存の脆弱な版を `pnpm-workspace.yaml` の `overrides` で塞ぐときの、置く前の測り方・書き方・削除の条件です。
依存の更新の全体（勧告に気づいたとき・待機期間・Renovate）は [`dependency-updates.md`](./dependency-updates.md) にあります。入口は [`development.md`](./development.md)（「どこに何があるか」の表）です。

**親パッケージを更新しても脆弱な版が選ばれ続けるとき**だけ、`overrides` で
下限を引き上げます（判断の根拠は
[`docs/adr/0008`](../adr/0008-dependency-supply-chain.md)）。

[緊急の脆弱性修正を待機期間中に取り込む例外手順](./dependency-updates.md#緊急の脆弱性修正を待機期間中に取り込む例外手順)の `minimumReleaseAgeExclude` とは目的が違います。あちらは「新しすぎる版を
例外的に取り込む」ため、こちらは「古すぎる版を選ばせない」ためのものです。

```yaml
# pnpm-workspace.yaml
overrides:
  # <対象パッケージ>@<メジャー> は <アドバイザリ ID>（<深刻度>・<対象範囲>）を踏む。
  # 依存元は <親パッケージ> で、<親を更新しても解消しない理由>。
  "<名前>@<メジャー>": "^<下限>"
```

**上は書式の例であって、実在の設定の写しではありません。いま何が置かれているかは
`pnpm-workspace.yaml` を見てください**（件数をここに書くと必ず腐ります）。置く場合は
各行に対象アドバイザリ・依存元・親の更新で解消しない理由をコメントで付けます。

**過去に置いた 2 件は、どちらも「要らなかった」と後で分かって外しています。**
`"nanoid@3": "^3.3.18"` は [#199](https://github.com/tomohiroJin/tasuki-tools/issues/199)、
`"js-yaml@4": "^4.3.2"` は [#265](https://github.com/tomohiroJin/tasuki-tools/issues/265) で
外しました（どちらも捨てて解き直すと override 無しで修正版が選ばれた）。
**置く前に下の「使う前に確かめること」で測ってください。**
要らなくなった行を残すと、親の要求が下がったときにそれを黙って覆い隠します。

## 使う前に確かめること

**まず親を更新して解消するかを実際に試します。** 解消するならそちらが本筋で、
`overrides` は要りません。

**確認は 2 段です。1 段目だけで「解消しない」と決めてはいけません。**

| 段 | 何が分かるか | 分からないこと |
|---|---|---|
| 1. 既存の lockfile に対して親を更新する（下の「安い確認」） | **版が上がったなら、親の更新で解消する**（肯定は信じてよい） | **版が上がらないことは何の証拠にもならない**。据え置き（下記）と区別が付かない |
| 2. lockfile と `node_modules` を捨てて隔離環境で解き直す（下の「測定」） | **`overrides` が要るかどうか**（これが判定） | — |

**1 段目で「上がらない」を見て `overrides` を置くのは測定になっていません。**
[削除の条件](#削除の条件)が書いている据え置きは、**追加の判定でもまったく同じように
起こります**。実際に [#149](https://github.com/tomohiroJin/tasuki-tools/issues/149) と
[#265](https://github.com/tomohiroJin/tasuki-tools/issues/265) の 2 回、この形で
**要らない `overrides` を置いています**（どちらも要求範囲は最初から修正版を含んでいました）。

**親の更新が効くのは「その親の直下」までです。** #265 では `stylelint` を上げたとき、
直下の `colord` は動いたのに 2 段下の `js-yaml`（`stylelint → cosmiconfig → js-yaml`）は
動きませんでした。**2 段以上下を親の更新で動かそうとしても、lockfile の部分木が
据え置かれます。**

### 安い確認（1 段目）

**この確認は `package.json` を書き換えます。手元の変更を先にコミットしてください。**
手順の最後で書き換わったファイルを HEAD へ戻すためです。

```bash
pnpm update -r <親パッケージ> --lockfile-only
git status --short                              # 何が書き換わったかを先に見る
grep -nE "^  <対象パッケージ>@" pnpm-lock.yaml   # 版が上がったか

# 確認だけなら、書き換わったファイルだけを指定して戻す
git checkout -- pnpm-lock.yaml <書き換わった package.json>
```

**上がっていればここで終わりです**（親の更新を採る）。上がっていなければ 2 段目へ進みます。

### 測定（2 段目・`overrides` が要るかの判定）

**作業ツリーではなく隔離した複製で測ります。** 判定のために lockfile と `node_modules` を
捨てる必要があり、作業ツリーでやると手元の状態を壊すためです
（[削除の条件](#削除の条件)は「行を外す」だけなので作業ツリーで測れます。こちらは
親の更新も含めて測るので複製を使います）。

```bash
# 1. 判定したい状態（親を更新済みの package.json）をコミットしておく
git status --porcelain   # 出力が空であること

# 2. 隔離した複製を作る。pnpm のキャッシュと store も分ける
DIR=$(mktemp -d) && git archive HEAD | tar -x -C "$DIR" && cd "$DIR"
export XDG_CACHE_HOME="$DIR/.xdg-cache" XDG_DATA_HOME="$DIR/.xdg-data"        XDG_STATE_HOME="$DIR/.xdg-state" npm_config_store_dir="$DIR/.pnpm-store"

# 3. overrides を置かない状態で、lockfile と node_modules を捨てる
#    （複製なので node_modules は最初から無いが、確かめてから進む）
bash -c 'set -euo pipefail
rm -rf pnpm-lock.yaml node_modules apps/*/node_modules packages/*/node_modules e2e/node_modules
for p in pnpm-lock.yaml node_modules apps/*/node_modules packages/*/node_modules e2e/node_modules; do
  if [ -e "$p" ]; then echo "捨て残し: $p"; exit 1; fi
done
echo "捨て残しなし"'

# 4. 全体を解決し直し、対象の版と勧告を見る
corepack pnpm install --lockfile-only
grep -nE "^  <対象パッケージ>@<対象メジャー>\." pnpm-lock.yaml
corepack pnpm audit --audit-level high
```

- **修正版が選ばれ audit が 0 件なら、`overrides` は要りません**（親の要求だけで足ります）
- **修正版が選ばれないなら `overrides` が要ります。** 置いたうえで下の「動かし方」を通します

### 既存の lockfile を動かす（`overrides` が要らないと分かった場合も要る手順）

**2 段目で「要らない」と分かっても、既存の lockfile はそのままでは動きません。**
据え置きは追加の判定を狂わせる一方で、**修正版へ動かすときにも邪魔をします**。
捨てて解き直せば動きますが、**全依存木が動くので勧告 1 件の解消には差分が大きすぎます**。

そこで、**`overrides` を一時的に置いて解き直し、確認できたら外します。**

```bash
# 1. overrides に対象を 1 行だけ足す（書式は上記のとおり）
# 2. lockfile だけを解き直す（node_modules は捨てない。動かしたいのは 1 エントリだけ）
corepack pnpm install --lockfile-only
grep -nE "^  <対象パッケージ>@" pnpm-lock.yaml   # 修正版に動いたか
# 3. overrides の行を外し、もう一度解き直す
corepack pnpm install --lockfile-only
grep -nE "^  <対象パッケージ>@" pnpm-lock.yaml   # **修正版のまま**であること（据え置き）
corepack pnpm audit --audit-level high            # 0 件であること
```

**3 の「修正版のまま」を必ず目で確かめてください。** ここで版が戻るなら、それは
`overrides` が現に必要だということです（2 段目の判定と食い違うので、判定をやり直します）。
**外し忘れると、要らない行が残って親の要求が下がったときにそれを黙って覆い隠します。**

**`pnpm update -r <親パッケージ> --lockfile-only` は `package.json` も書き換えます。**
`--latest` もバージョン指定も付けていなくても起きます。実測（2026-08-28）では
`pnpm update -r postcss --lockfile-only` が `apps/timer-web/package.json` の
`"postcss": "^8.5.25"` を `"^8.5.26"` へ書き換えました。`apps/timer-web` は `postcss` を
直接依存として宣言しているため、**推移依存を確かめるつもりでも直接依存の宣言が動きます**。
だから `grep` より先に `git status --short` を見ます。

**`git checkout -- .` で戻さないでください。** 作業ツリー全体を HEAD へ戻す操作で、
確認のための一時変更だけでなく**進行中の未コミットの変更まで消えます**
（[振り返り](../retrospectives/2026-08-11-issue-69-supply-chain.md)の「罠 3」に
記録された事故そのものです。同じ振り返りの「罠 4」は `git checkout main -- .` で
**コミット済み**の差分が巻き戻った別の事故で、ここでの話ではありません）。
ファイルを指定しても HEAD へ戻る点は変わらないので、
**確認を始める前にコミットしておくこと**が前提になります。

**`pnpm update -r <pkg>@<version>` で直そうとしないでください。** 同名パッケージが
直接依存と推移依存の両方にいると区別せず、**直接依存の宣言まで書き換えます**
（`nanoid` で実際に `apps/tasuki-sync` の `^6.0.1` が `^3.3.18` に書き換わりました）。

**lockfile の版番号を手で書き換えるのも不可です。** `pnpm install --lockfile-only` も
供給網ポリシー検査も素通りしますが（`✓ Lockfile passes supply-chain policies` が出ます）、
integrity ハッシュが古いままなので実インストールで `ERR_PNPM_TARBALL_INTEGRITY` になります。

**親を更新しなくても、脆弱な推移依存だけを解き直せば済むことがあります。** 親の要求範囲が
すでに修正版を含んでいるのに、lockfile が古い版を据え置いているだけ、という形です。
この場合は `overrides` も親の更新も要りません。

```bash
pnpm update -r --depth Infinity <対象パッケージ>   # 版は付けない
git diff --stat                                   # pnpm-lock.yaml だけが動いたか見る
```

**版を付けないでください。** 付けた形（`pnpm update -r <pkg>@<version>`）は上の警告のとおり
直接依存の宣言まで書き換えます。付けなければ解決は親の要求範囲の内側に留まるため
`package.json` は動きませんが、動かなかったことは `git diff --stat` で確かめてください。

実測（2026-09-07・[#254](https://github.com/tomohiroJin/tasuki-tools/issues/254)）では
`pnpm update -r --depth Infinity fast-uri` が `fast-uri` を 3.1.5 → 3.1.6 へ上げ、
差分は `pnpm-lock.yaml` の 4 行だけでした（`ajv@8.20.0` の要求範囲がすでに 3.1.6 を
含んでおり、据え置かれていただけ）。**同時に、待機期間が選ぶ版を押し下げます。**
このとき `fast-uri` の最新は 3.1.7（2026-09-02 公開）でしたが、公開から 7 日未満のため
`minimumReleaseAge` に掛かり、選ばれたのは 3.1.6（2026-08-23 公開）でした。
**修正版が公開されたばかりのときは、この手順自体が空振りします**（待つか、
[緊急の脆弱性修正を待機期間中に取り込む例外手順](./dependency-updates.md#緊急の脆弱性修正を待機期間中に取り込む例外手順)の `minimumReleaseAgeExclude` の判断に移る）。

## 書き方

**キーと値のどちらを崩しても、狙っていないメジャーへ影響が漏れます。** どちらも
`nanoid` で実際に再現しました。

- **キーは「名前@メジャー」で書く**（`"nanoid@3"`）。名前だけ（`"nanoid"`）にすると
  **直接依存の宣言まで書き換わります**。実測では `apps/tasuki-sync` の `nanoid` が
  lockfile 上で `^6.0.1` → `^3.3.18` になり、ルームコード生成が 3.x に落ちました。
  `package.json` は `^6.0.1` のまま変わらないため、差分を見ても気づきにくい形です
- **値は `^` で下限を示す。** 上限のない範囲（`>=3.3.18` 等）にすると
  **その範囲に入る別メジャーが選ばれます**。実測では `"nanoid@3": ">=3.3.18"` にした結果、
  `postcss` の依存が `nanoid@6.0.1` に解決され、3.x が依存木から消えました
- **どちらの誤りも `pnpm audit` は緑になります。** 脆弱な版が消えたことは確かなので、
  audit だけでは検出できません。**lockfile の該当箇所を目で確かめてください**
- **対象アドバイザリ・依存元・親を更新しても解消しない理由をコメントに残す**

## 削除の条件

**解除予定日は書きません。** 親パッケージの要求が上がる日は決まっていないためです。
`trustPolicyExclude` と同じく、条件で判断します。

**判定は `pnpm-lock.yaml` と `node_modules` を捨てて解き直して行います。** 「当該行を外して
`pnpm install --lockfile-only` を実行し、版が下がるか見る」という素朴な手順では判定できません。
知りたいのは「今の lockfile に載っている版」ではなく「**この行が無いときに解決器が選ぶ版**」
なのに、pnpm は前回の結果を引き継げる材料が残っている限り引き継ぐからです。

**pnpm は前回の結果を 2 段構えで引き継ぎます。**

1. **`pnpm-lock.yaml` を残すと**、そこに載っている版が要求範囲を満たす限り、その版を
   選び直しません（`Progress: resolved …` は出ますが、載っている版がそのまま残ります）。
   当該パッケージだけでなく**依存木全体が凍結されます**。実測では、`"nanoid@3": "^3.3.18"`
   を外して実行しても `nanoid@3.3.18` のまま据え置かれ、同時に `postcss` も `8.5.25` の
   ままでした（捨てて解き直すと `8.5.26` が選ばれます）。`pnpm dedupe --lockfile-only` も
   同じです。**親の版が動けば親が要求する範囲も動く**ので、木を凍結したままでは
   「この行が無いときに選ばれる版」は分かりません
2. **`pnpm-lock.yaml` だけ消して `node_modules` を残すと**、pnpm は
   `node_modules/.pnpm/lock.yaml`（前回のインストールが何を展開したかの記録）を
   代わりに読みます。**`pnpm-workspace.yaml` を編集していなければ**、消したはずの
   `pnpm-lock.yaml` はそこから**バイト単位で復元され、解決が 1 件も走りません**。
   **編集していれば解決自体は走りますが、その記録を土台にするので木は凍結されたまま
   です。** 実測では、`"nanoid@3": "^3.3.18"` を外して `pnpm-lock.yaml` だけ消すと
   `Progress: resolved …` は出るのに `postcss` は `8.5.25` のままで、生成された
   lockfile は**何も捨てずに実行したときと md5 が一致**しました。
   `node_modules/.pnpm/lock.yaml` まで消すと解決が走り `8.5.26` になります。
   **この段は「解決が走ったかどうか」では見分けられません**

**据え置きが起きるかどうかは `overrides` の書き方で決まり、手順の側からは見分けられません。**
下限が親の要求範囲の**内側**にあるとき（#199 で削除するまでこのリポジトリにあった
`"nanoid@3": "^3.3.18"` がそう。`postcss` の要求は `^3.3.17`）は、行を外しても lockfile の
版がそのまま有効なので据え置かれ、判定は必ず「削除できる」側に倒れます。**外側**へ引き上げているときは据え置きが成立せず
再解決が走ります（検証用に `"is-arrayish@0": "^0.3.4"` を足して実測。依存元 `error-ex` の
要求は `^0.2.1` なので、行を外すと `0.3.4` が無効になり `0.2.1` へ落ちました）。
**同じ手順が、対象によって測ったり測らなかったりします。**

`node_modules` を消す理由は、[ローカル確認時の注意](./dependency-updates.md#ローカル確認時の注意)と同じ
「**残っていると pnpm が前回の結果を引き継ぐ**」です。あちらは供給網検証の短絡、
こちらは解決の引きずりで、現れ方だけが違います。

```bash
# 0. 前提: 判定に使う 2 ファイルに未コミットの変更が無いこと（出力が空であること）
#    手順 7 でこの 2 ファイルを HEAD へ戻すため、先に手元の変更をコミットしておく
git status --porcelain -- pnpm-workspace.yaml pnpm-lock.yaml

# 1. overrides の当該行を 1 行だけ消す（エディタで編集）

# 2. lockfile と node_modules を捨てる。bash -c で包むのは意図的（下の注記を参照）
bash -c 'set -euo pipefail
rm -rf pnpm-lock.yaml node_modules apps/*/node_modules packages/*/node_modules e2e/node_modules'

# 3. 捨て残しの検査。1 つでも残っていると pnpm は前回の結果を引き継ぎ、以降が
#    測定にならない。非 0 で止まったら先へ進まず、手順 2 をやり直す
bash -c 'set -euo pipefail
for p in pnpm-lock.yaml node_modules apps/*/node_modules packages/*/node_modules e2e/node_modules; do
  if [ -e "$p" ]; then echo "捨て残し: $p"; exit 1; fi
done
echo "捨て残しなし"'

# 4. 全体を解決し直す
pnpm install --lockfile-only

# 5. 消し忘れ検知: 外した行が lockfile 冒頭の overrides に残っていたら、手順 1 が
#    効いていない（外し損ねか、別の行を消した）。手順 1 へ戻る
grep -n "^  <外した overrides のキー>:" pnpm-lock.yaml   # 何も出ないこと（例: nanoid@3:）

# 6. 作り直した lockfile で、対象メジャーに選ばれた版を見る。メジャーの直後に `\.`
#    を置くのは、別メジャーの行と冒頭の overrides の転記行を除くため
grep -nE "^  <対象パッケージ>@<対象メジャー>\." pnpm-lock.yaml   # 例: nanoid@3\.

# 7. 作業ツリーを戻し、node_modules を入れ直す
git checkout -- pnpm-workspace.yaml pnpm-lock.yaml
pnpm install --frozen-lockfile
```

- 選ばれた版が**下限以上**なら、その行は削除できます（親の要求だけで足ります）
- 選ばれた版が**下限未満**なら、まだ必要です。これは**親の要求範囲が下限より上の版を
  選べない**とき、つまり `overrides` を置いた理由がまだ生きているときに起きます
- **1 件も出ないときは判定できません。** 対象メジャーが依存木にいないということなので、
  行を戻して何が起きたかを確かめてください

**手順 6 のパターンでメジャーまで指定するのは、同名で別メジャーが同居するからです。**
`nanoid` は直接依存の 6.x（`apps/tasuki-sync`）と推移依存の 3.x が同居しており、
`^  nanoid@[0-9]` は**両方のメジャーの行**を返します（判定中は lockfile 冒頭の
`overrides:` の転記行も混ざります）。**大きいほうのメジャーを読んで
`6.0.1 >= 3.3.18` と判断し、誤って削除する経路**が開きます。`^  nanoid@3\.` なら
対象メジャーの行だけになります。**行数は依存木と判定の途中かどうかで動くので、
ここには書きません**（数えるなら自分の lockfile で数えてください）。

**`pnpm-lock.yaml` が出来ていることは、解き直した証拠になりません。** `node_modules` を
残したまま実行すると、消した lockfile は `node_modules/.pnpm/lock.yaml` から作り直されます
（`pnpm-workspace.yaml` を編集していなければ、実測でコミット済みのものとバイト単位で
同一でした）。ファイルの有無ではなく、手順 3 で確かめてください。

**手順 3 がこの節の検査の本体です。** 手順 2 が効いていない実行（飛ばした・zsh でグロブが
不一致になって不発だった）は、ここで非 0 になって止まります。**それ以外の見分け方は
どれも当てになりません。**

- **「解決が走ったか」では見分けられません。** `pnpm-lock.yaml` だけ消した実行は、解決を
  走らせたうえで凍結された木をそのまま返します（上記 2）
- **`✓ Lockfile passes supply-chain policies` の行の有無でも見分けられません。** 同じ
  lockfile を 2 回目に通すと検証キャッシュに当たり、**この行が出なくなります**（実測。
  [ローカル確認時の注意](./dependency-updates.md#ローカル確認時の注意)と同じキャッシュです）

**手順 2・3 を `bash -c` で包んでいるのは意図的です。** この環境の既定シェル（zsh）は
`apps/*/node_modules` が 1 つも無いとき `no matches found` で止まり、**`rm` を 1 つも
実行しません**（`pnpm-lock.yaml` も残ります）。`--lockfile-only` は `node_modules` を
作らないので、**手順 4 を一度通した直後や新規クローン直後は必ずこの状態です**。実測では
zsh が exit 1 で何も消さず、bash では同じ行が全部消しました。同じ理由で
[検査系](./checks.md#検査系)のコマンドも `bash -c` で包んでいます。

**zsh で書くときの注意は、グロブのほかに 3 つあります。**

- ループ変数に `path` を使わない。zsh の `path` は `PATH` と連動していて、代入すると `PATH` が壊れる
- 未クォートの変数展開は、bash と違って単語に分割されない。複数のパスを 1 つの変数に入れて渡すと、1 つのパスとして扱われる（「変更なし」に見える偽の緑になる）
- `$H:e2e/…` の `:e` は修飾子として読まれる。`${H}:e2e/…` と書く。空文字どうしの比較で判定しない（両辺が非空かを先に見る）

**捨てる範囲で答えが変わることは実測で確認しています**（2026-08-29・
pnpm 11.5.0 / Node v22.23.2。リポジトリの複製と pnpm のキャッシュを隔離した環境で、
捨てる範囲だけを変えて実行）。`postcss` は `overrides` を置いていないパッケージですが、
**lockfile が指す版（`8.5.25`）と解決器が今選ぶ版がずれている**ため、凍結された木が
どこまで凍結されたままかがそのまま出ます。

| 捨てたもの | 前回の結果 | `postcss` に選ばれた版 |
| --- | --- | --- |
| 何も捨てない（素朴な手順） | **引き継ぐ**（木ごと据え置き） | `8.5.25`（lockfile の版そのまま） |
| `pnpm-lock.yaml` だけ | **引き継ぐ**（`node_modules/.pnpm/lock.yaml` から） | `8.5.25` |
| `pnpm-lock.yaml` と `node_modules` | 引き継がない | **`8.5.26`** |

上 2 行は、生成された `pnpm-lock.yaml` の md5 まで一致しました（`"nanoid@3"` を外した
実行で計測）。**この 2 つは結果で区別できません。**

**上の手順が両側へ分岐することは実測で確認しています**（手順 0〜7 を通しで 2 回）。当時
実在した `"nanoid@3": "^3.3.18"` を外して通すと `nanoid@3.3.18` が選ばれ、下限以上なので
「削除できる」側（この判定にもとづき #199 で削除しました）。検証用に足した `"is-arrayish@0": "^0.3.4"` を外して通すと `0.2.1` が
選ばれ、下限未満なので「まだ必要」側です。**手順 3 は、手順 2 を飛ばした実行と zsh で
手順 2 を実行した実行のどちらでも非 0 で止まり、正しく通した実行では通りました。**

**ただしこの節の版番号は測った日の値で、依存木が動けば変わります。**
**転記した数字を信じず、削除する時点で自分で測り直してください。**
併せて `pnpm audit` が緑であることを確認します。

**残したまま放置すると、将来その範囲を黙って固定し続けます。**
