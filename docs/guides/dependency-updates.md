# 依存の更新

依存を更新するとき・脆弱性の勧告に気づいたとき・供給網の検証（待機期間・信頼証跡）で止まったとき・Renovate の PR を扱うときの手順です。
推移依存を `overrides` で塞ぐ手順は [`dependency-overrides.md`](./dependency-overrides.md) に分けてあります。入口は [`development.md`](./development.md)（「どこに何があるか」の表）です。

公開直後の版（7 日未満）は `pnpm install` の段で拒否されます
（`pnpm-workspace.yaml` の `minimumReleaseAge`。判断の根拠は
[`docs/adr/0008`](../adr/0008-dependency-supply-chain.md)）。

## 通常の更新

```bash
pnpm outdated -r   # 全プロジェクトを見る。ルートのみの pnpm outdated は実行時依存を取りこぼす
pnpm update <pkg>  # 宣言済み semver 範囲内で更新
```

## 脆弱性の勧告に気づいたとき

勧告の検知は CI ではなく GitHub が担います（決定は
[`docs/adr/0024`](../adr/0024-vulnerability-detection-outside-ci.md)）。CI は勧告の公開では赤くなりません。

- **気づく経路**: GitHub の Dependabot alerts（リポジトリの **Security** タブと、管理者への通知）。
  **alert の経路（`relationship`）で、修正の届き方が違います**（#444）:
  - **直接の依存**: 直る版が公開から 7 日を過ぎると、Renovate が `security` ラベルつきの PR か、
    通常の更新の PR で版を上げます
  - **推移依存**: Renovate は脆弱性の PR を立てません（公式文書が「transitive dependencies は
    パッケージマネージャーと `lockFileMaintenance` に任せる」と明記）。週 1 回（月曜 4 時前・UTC）の
    lockfile の解き直しの PR（`renovate/lock-file-maintenance`）で届きます
- **直る版があり、Renovate の PR が立った**: 通常の Renovate の PR と同じく、CI が緑であることを
  確かめて人がマージします（自動マージはしません）
- **推移依存で、週 1 回の解き直しを待てない、または解き直しでも版が上がらない**:
  [推移依存の脆弱性を overrides で塞ぐ](./dependency-overrides.md#推移依存の脆弱性を-overrides-で塞ぐ)の手順で直し、
  手元の `pnpm audit` で勧告が消えたことを確かめます。親の要求範囲が修正版を含むなら、
  その節の中の「既存の lockfile を動かす」で
  overrides を一時的に置いて解き直し、外せば済みます
- **直接の依存で、Renovate の PR が立たない・版を上げきれない**（修正版が major で Dependency Dashboard の
  承認待ち・Bun のように承認制の規則に掛かる など）: Dependency Dashboard で該当の更新を承認するか、
  手で版を上げる PR を作ります。major なら影響範囲を確かめてから取り込みます
- **直る版が公開から 7 日未満で、待てない**: 下の例外手順を使います。Renovate の設定で待機期間を外しません
- **直る版がまだ公開されていない**: アラートを開いたまま待ちます。**「直る版が無い」だけを理由に
  却下（Dismiss）しないでください**（却下すると、直る版が出ても知らせが来ません）
- **直る版が出ても取り込まないと判断した**（開発時だけの依存で配布されない・脆弱な関数を使っていない など）:
  アラートを却下し、**経路・配布されるか・判断の理由をコメントに書きます**
- **直ったと言う前に**: lockfile は同じパッケージの複数の版を持てる。修正版が入っただけでは直ったと言わない。
  旧版が lockfile に 0 件（`pnpm why <パッケージ>@<旧版>` が空）で、`pnpm audit` から勧告が消え、alert の state が fixed になってから言う

Dependabot security updates（Dependabot が修正の PR を立てる機能）は使いません。修正の提案は
Renovate に一本化しています。

## 緊急の脆弱性修正を待機期間中に取り込む例外手順

7 日未満の版をどうしても取り込む必要がある場合のみ、対象パッケージだけを
`minimumReleaseAgeExclude` で除外します。

**期限のある例外は、専用の ISSUE を立て、タイトルに解除日を書きます。** 先に閉じる ISSUE へ預けない（解除が忘れられる）。
設定の側にも `# 解除予定: <日付>` を書きます（下の例）。この日付を読んで落とす検査は、今は無い。

```yaml
# pnpm-workspace.yaml
minimumReleaseAgeExclude:
  # 【期限つき】GHSA-xxxx-xxxx-xxxx の修正取り込みのため一時除外。
  # 解除予定: 2026-08-17（当該版が公開から 7 日を超える日）
  - "dompurify"
```

- 除外は**特定パッケージのみ**に絞る。`pnpm install --trust-lockfile` で
  検証を全体的に切ることはしない
- **理由・対象アドバイザリ・解除予定日をコメントに残す**
- **解除を完了条件に含める**（消し忘れると恒久設定になる）

## 信頼証跡の降格拒否

`trustPolicy: no-downgrade` により、**過去により強い信頼証跡（provenance / trusted
publisher / staged publish）を持っていたパッケージが、証跡の弱い版・無い版を出したとき**、
`pnpm install` が拒否します（判断の根拠は
[`docs/adr/0010`](../adr/0010-trust-policy.md)）。

待機期間との違いは**公開日に関係なく効く**ことです。待機期間は「7 日以内に発覚した改ざんを
避ける」防御で、それを過ぎた改ざんは通します。

**判定は公開日だけで行われ、semver の系列を見ません。** 新しい系列が証跡を持ち始めた後に
公開された旧系列の保守版は、必ず降格と判定されます。

### 違反が出たときの判断手順

`ERR_PNPM_TRUST_DOWNGRADE` が出たら、**除外へ足す前に**偽陽性か本物かを判断します。

```bash
# 1. 当該版の証跡を見る
curl -s https://registry.npmjs.org/<pkg>/<version> \
  | jq '{npmUser: ._npmUser, provenance: (.dist.attestations.provenance != null)}'

# 2. その版より前に公開された版の証跡を見る（公開日の昇順）
curl -s https://registry.npmjs.org/<pkg> | jq -r --arg v "<version>" '
  .time as $t | .versions | to_entries
  | map(select($t[.key] != null and $t[.key] < $t[$v]))
  | sort_by($t[.key])[]
  | "\($t[.key])\t\(.key)\t\(
      if .value._npmUser.approver then "stagedPublish"
      elif (.value._npmUser.trustedPublisher and .value.dist.attestations.provenance) then "trustedPublisher"
      elif .value.dist.attestations.provenance then "provenance"
      else "-" end)"'
```

- **偽陽性**: 当該版が旧系列の保守版で、より新しい系列が先に証跡つきで公開されていた
- **本物を疑う**: 当該版が最新系列の新しい版なのに証跡が消えた → 乗っ取りの可能性

**待機期間の違反で使える「待つ」「全面再解決」はここでは効きません。** 公開日は動かないため、
時間が経っても `pnpm clean --lockfile` を実行しても判定は変わりません。取れる手は
**「除外する」か「依存の版を変える」の 2 つだけ**です。

### 偽陽性と判断したときの除外

```yaml
# pnpm-workspace.yaml
trustPolicyExclude:
  # semver@6.3.1（2023-07-10T22:38:41Z 公開）は 6.x 系の保守版で証跡を持たない。
  # その公開日より前に 7.5.1〜7.5.4 が provenance 付きで出ているため降格と判定される、
  # 設計上の偽陽性。依存元は @babel/core（eslint-plugin-react-hooks 経由の開発時依存）。
  - "semver@6.3.1"
```

- **必ず「名前@版」で書く。** 名前だけにすると、以後そのパッケージの全版が無検査になります
- **偽陽性と判断した根拠をコメントに残す**（どの版が先に証跡を持っていたか）
- **解除予定日は書きません。** 公開日は動かないので時間では解消しません。ただし
  **その版が依存木から消えたら行を削除してください**（残すと、将来その版が再び現れたときに
  黙って免除を与えます）
- **`trustPolicyIgnoreAfter` は使いません。** `minimumReleaseAge`（7 日）以下の値にすると、
  install しうる版がほぼすべて検査対象から外れ、検証コストだけが残ります（ADR 0010）

### Renovate の PR が赤くなったとき

Renovate 側に `trustPolicy` に対応する設定はありません。bot は降格を予見できないため、
提案した更新が降格判定に当たれば PR が赤くなります。**これは不具合ではなく信号です。**
上の判断手順を通し、偽陽性なら除外を足して取り込み、そうでなければ更新を見送ってください。
**Renovate の設定でこの赤を消そうとしないでください。**

## ローカル確認時の注意

`node_modules` が最新のとき、pnpm は「Already up to date」で短絡し**供給網検証を
走らせません**。ローカルで違反件数を確認するときは、必ず先に `node_modules` を
消してから `pnpm install --frozen-lockfile` を実行してください。

```bash
bash -c 'set -euo pipefail
rm -rf node_modules apps/*/node_modules packages/*/node_modules e2e/node_modules'
pnpm install --frozen-lockfile
```

**ここも `bash -c` で包みます。** 理由は[削除の条件](./dependency-overrides.md#削除の条件)と同じで、既定シェル
（zsh）では `apps/*/node_modules` が 1 つも無いときに `rm` が 1 つも実行されません。
消したつもりで `node_modules` が残ると、`pnpm install --frozen-lockfile` は
「Already up to date」で短絡し、**確認したかった検証を走らせないまま緑になります**。

**lockfile もポリシー（`pnpm-workspace.yaml` の設定）も変えずに再検証したいときは、
検証キャッシュも消してください。**

```bash
rm -f ~/.cache/pnpm/lockfile-verified.jsonl
```

pnpm は「lockfile のハッシュ＋ポリシー」を鍵に検証結果をキャッシュします。`node_modules` を
消してもこのキャッシュは残るため、鍵が変わっていないと**検証を飛ばして緑になります**。
検証が実際に走ったかどうかは `Verifying lockfile against supply-chain policies` の行が
出ているかで判断してください。

**ただしこの行は `minimumReleaseAge` だけでも出ます。`trustPolicy` が効いていることは、
除外行を一時的に外すと `ERR_PNPM_TRUST_DOWNGRADE` で落ちることで確かめてください。**

CI は毎回フレッシュな checkout なのでこの短絡は起きません。**この罠にかかるのは
ローカルでの確認作業だけです。**

### 短絡は 2 段ある（2026-09-03・#154 で実測して書き足し）

上の 2 つ（`node_modules` と検証キャッシュ）は**別々の短絡**で、順番があります。
`pnpm install --frozen-lockfile` で実測した結果は次のとおりです。

| 実行 | 所要 | `✓ Lockfile passes supply-chain policies` |
|---|---|---|
| そのまま | 0.5s | 出ない |
| 検証キャッシュ**だけ**を消してから | 0.5s | **出ない**（キャッシュが再生成もされない） |
| `--config.optimistic-repeat-install=false` を付ける | 14.5s | 出る（445 entries） |
| 同じものをもう一度 | 1.5s | 出ない（ここで初めてキャッシュに当たる） |

**「検証キャッシュを消せば再検証される」は誤りです。** 1 段目（`optimisticRepeatInstall`。
既定で有効）は `Already up to date` を出して**検証器を作るより手前で return** するため、
キャッシュを読みも書きもしません。`node_modules` を消す手順が効くのは、
この 1 段目を成立させないからです。

**`node_modules` を消さずに済ませたいときは、1 段目を直接切ってください。**

```bash
# 1 段目だけを切る（2 段目のキャッシュに当たると、それでも行は出ません）
pnpm install --frozen-lockfile --config.optimistic-repeat-install=false

# 2 段とも切る（lockfile もポリシーも変えずに再検証したいとき）
rm -f ~/.cache/pnpm/lockfile-verified.jsonl
pnpm install --frozen-lockfile --config.optimistic-repeat-install=false
```

**この確認は CI では自動で行われます。** `quality` ジョブの install は
`node scripts/install-with-supply-chain-check.mjs` 経由で走り、検証の行が出なければ
落ちます（#154）。`node_modules` を CI キャッシュへ載せる・`--trust-lockfile` が
紛れ込む、といった変更で**CI が緑のまま検証をやめる**経路をここで塞いでいます。

## CI での扱い

CI の `pnpm install --frozen-lockfile` は `--trust-lockfile` を付けません。
lockfile の検証を常に効かせるためです（決定は ADR 0008）。

**`--trust-lockfile` は lockfile 検証を丸ごと飛ばします。** 待機期間
（`minimumReleaseAge`）だけでなく、**降格判定（`trustPolicy`）も同時に無効になります**
（pnpm 11.5.0 は両方を同じ検証段で回すため）。片方だけ残す手段はありません。

**待機期間の違反**が出たときに取れる手は次の 3 つに限られます。「違反したエントリだけを
古い版へ解決し直す」手段は存在しません（検証が解決より先に走るため）。降格判定
（`ERR_PNPM_TRUST_DOWNGRADE`）の場合は上の「信頼証跡の降格拒否」を参照してください。

1. **待つ**: 当該版が公開から 7 日を超えるのを待つ（最も安全）
2. **期限つき除外**: 上記の例外手順を使う
3. **全面再解決**: `pnpm clean --lockfile && pnpm install`（lockfile 全体の diff になるため単独 PR にする）

## Renovate が立てた PR の扱い

`renovate.json` により、Renovate が更新を提案します（minor/patch は PR を自動作成、
major は Dependency Dashboard の Issue に提示。決定は ADR 0008）。脆弱性を直す更新は
`security` ラベルつきの別の PR になります（決定は ADR 0024）。
**lockfile 全体の解き直し（`lockFileMaintenance`）の PR も週 1 回立ちます**（月曜 4 時前・UTC・#444）。
推移依存の修正版はこの PR で届きます。この PR だけは Renovate の待機期間を外してあり
（外さないと Renovate が無期限に保留します）、代わりに pnpm の `minimumReleaseAge` が効くので、
公開から 7 日未満の版は選ばれません。差分が lockfile 全体に及ぶので、マージ前に次を確かめてください。
  - CI が緑であること（CI の install が待機期間と降格拒否を lockfile に再適用します）
  - `package.json` と `pnpm-workspace.yaml` が動いていないこと
  - `pnpm-workspace.yaml` の `trustPolicyExclude` に書いた版が、まだ依存木にあること
    （`node scripts/audit-supply-chain-config.mjs` が「死んだ除外行」として落とします）
  - 推移依存のメジャーが入れ替わっていないこと（`git diff pnpm-lock.yaml` で、同じ名前の
    パッケージの先頭の数字が変わった行を見ます）

- **Renovate の PR が main と衝突しても、手で解いてマージしません。** Renovate が作り直すのを待ちます（衝突した PR は Renovate が既定の設定〈`rebaseWhen`〉で作り直します。lockfile の解き直しは上の週 1 回の PR）。
  `pnpm-lock.yaml` の衝突を手で解くと、Renovate が選んだ解と main に入った版が混ざり、どちらでもない lockfile になります。枝は Renovate のものなので、push は他人の枝の書き換えに当たり、次の実行で上書きされます。
  急ぐときは PR 本文の rebase/retry のチェックボックスを使います（PR への書き込みなので、印を付けてよいかは先に人へ聞きます）。作り直された PR は、上のマージ前の確かめを流してから取り込みます
- **`audit-third-party-licenses` が赤くなったら**、依存の顔ぶれかライセンス文が変わっています（版上げだけでは赤くなりません）。
  「一致しません」なら、その PR の内容を取り込んだ自分の枝で `node scripts/audit-third-party-licenses.mjs --write` を流し、差分を読んでコミットします。
  「許可していないライセンス」なら、本体の MIT と一緒に配れるかを確かめるまで取り込みません（#740）
- **自動マージはしません。** 取り込みは人が判断します。CI が緑であることを
  確認してからマージしてください
- Renovate 側の待機期間は pnpm 側（7 日）以上に設定してあります。下回らせると
  bot の PR が pnpm の検証で常に赤くなります。**脆弱性の PR（`vulnerabilityAlerts`）は
  Renovate の既定で待機期間が `null` になるため、`renovate.json` に別に書いてあります。**
  どちらも `scripts/audit-supply-chain-config.mjs` が機械で見ています
- **降格判定（`ERR_PNPM_TRUST_DOWNGRADE`）で赤くなった場合の扱いは別です。**
  Renovate 側に `trustPolicy` に対応する設定は無く、bot は降格を予見できません。
  上の「信頼証跡の降格拒否」の「Renovate の PR が赤くなったとき」を参照してください
- **`groupName` を日本語にするときは `groupSlug` を英数字で添えてください。** Renovate はブランチ名を
  `groupName` から作り、日本語は空に潰れてブランチ名が `renovate` だけになります。git は `renovate` と
  `renovate/…` を同時に持てないため、他の更新や脆弱性の PR のブランチが作れなくなります
  （2026-10-03 の実行ログで確認。「非破壊的な更新」は `non-breaking` を添えてある）
- **Bun（CI の `bun-version` と `@types/bun`）は「非破壊的な更新」にまとめず、Dependency Dashboard での承認制にしてあります**（#442）。
  本番（VPS）と手元と CI を同じ版に揃えて固定しているため、CI だけが上がると「本番と同じ版で試す」が崩れ、
  まとまりに入っている他の更新（脆弱性の修正を含む）も Bun の試験の赤に巻き込まれます。
  型定義（`@types/bun`）も同じまとまり（`renovate/bun`）に入れ、実行環境より先へ進まないようにしてあります。
  承認したら、本番・手元・CI（`.github/workflows/ci.yml` の `bun-version` すべて）を同時に上げてください。
  手順は [`deploy/README.md` の「Bun を上げる」](../../deploy/README.md#bun-を上げる) にあります。
  規則は `packageRules` の「非破壊的な更新」の規則**より後ろ**に置いてあります（後の規則が前の規則を上書きするので、前へ動かすと
  「非破壊的な更新」の `groupName` に負けます。下の Node の規則も同じ理由で後ろに置いています）
- **Node（`toolchain.json` の `node`）も Renovate が PR を出します**（#441。`customManagers`・`node-version`）。
  Renovate が `toolchain.json` の `node` と `package.json` の `engines.node` を **1 つの PR で**上げます
  （片方だけだと `audit-toolchain` が赤くなるため）。「Node」の独立した群にしてあり、ほかの「非破壊的な更新」を巻き込みません。
  **patch・minor も含めて Dependency Dashboard での承認制**です（上げると `check-toolchain` が手元の古い Node を止めるので、Bun と同じく手元を入れ替える準備ができてから承認する）。npm の manager が `engines` を拾って別の PR を出さないよう、無効にする規則を置いてあります
- **Renovate の有効化にはリポジトリ管理者による GitHub App の許可が別途必要です。**
  `renovate.json` をコミットするだけでは動きません。脆弱性の PR は、加えて GitHub の
  Dependabot alerts が有効であることを要します（Renovate はそこから勧告を読みます）
- **Renovate の設定は手元で検査できます。** `npx --package renovate@<公開から 7 日以上たった版> -- renovate-config-validator --strict`
  （待機期間より新しい版を手元で動かさない）
- **`audit-supply-chain-config` を手元で確かめるときは、環境変数を外します**（`env -u pnpm_config_hoist_workspace_packages node scripts/audit-supply-chain-config.mjs`）。
  設定ファイルの値でなく、環境変数が効いた結果を見てしまうためです
