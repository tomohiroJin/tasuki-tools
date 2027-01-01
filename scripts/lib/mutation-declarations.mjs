/**
 * 変異検査（`scripts/mutation-check.mjs`）の宣言の表の入口（#380 で機構から分け、#723 で置き場ごとのファイルへ割った）。
 *
 * 宣言の実体は、置き場（`pkg`）ごとに `scripts/lib/mutation-declarations/<pkg の `/` を `-` に替えた名前>.mjs` にある
 * （例: `apps/agenda-web` → `apps-agenda-web.mjs`）。このファイルは、それを束ねて `MUTATIONS` を export するだけ。
 *
 * 変異を足すときは、**その pkg のファイルの配列の末尾**に宣言を足し、`scripts/mutations/` にパッチを置く。宣言とパッチは 1 対 1
 * （`lib/mutation-preflight.mjs` の `assertMutationPatchesBijective` を、入口 `mutation-check.mjs` が実行の初めに呼ぶ）。
 * **ID は詰めない・使い回さない**（過去の記録が ID で変異を指している）。ID は表全体（全部のファイル）で一意。
 * 新しい pkg の最初の変異を足すときは、同じ形のファイルを足し、下の import と `MUTATIONS` に 1 行ずつ足す。
 *
 * 予約の帯の文言（`RESERVED_*`。通しの連番の頃の過去の記録で、新しい変異は使わない。`docs/adr/0043` 決定 5）は、1 つの pkg だけが使うものはその pkg のファイルの冒頭、複数の pkg が使うものは
 * `mutation-declarations/reservations.mjs` にある。消した番号の記録・宣言しない等価変異の記録（コメント）は、近い宣言と同じファイルにある。
 *
 * このファイルは `--changed` の「変異検査の機構」に数える（読み込みの仕組みのため。差分にあれば全件に倒れる）。割った先
 * （`mutation-declarations/`）は機構に数えず、基準の宣言と比べて足した・変えた宣言だけを選ぶ（#829。`lib/mutation-select.mjs`）。
 * どちらも作業ツリーの汚れの検査からは除外する（宣言を書き足した直後でも流せるように）。
 * どちらも `mutation-check.test.mjs` の「宣言の表の置き場（#380）」が見る。
 */
import { withMutationId } from "./mutation-id.mjs";
import { PKG_MUTATIONS as appsAgendaWeb } from "./mutation-declarations/apps-agenda-web.mjs";
import { PKG_MUTATIONS as appsAmidaWeb } from "./mutation-declarations/apps-amida-web.mjs";
import { PKG_MUTATIONS as appsCheckinWeb } from "./mutation-declarations/apps-checkin-web.mjs";
import { PKG_MUTATIONS as appsDiceWeb } from "./mutation-declarations/apps-dice-web.mjs";
import { PKG_MUTATIONS as appsLanding } from "./mutation-declarations/apps-landing.mjs";
import { PKG_MUTATIONS as appsMemoWeb } from "./mutation-declarations/apps-memo-web.mjs";
import { PKG_MUTATIONS as appsPokerWeb } from "./mutation-declarations/apps-poker-web.mjs";
import { PKG_MUTATIONS as appsRouletteWeb } from "./mutation-declarations/apps-roulette-web.mjs";
import { PKG_MUTATIONS as appsTasukiSync } from "./mutation-declarations/apps-tasuki-sync.mjs";
import { PKG_MUTATIONS as appsTimerWeb } from "./mutation-declarations/apps-timer-web.mjs";
import { PKG_MUTATIONS as appsTopicWeb } from "./mutation-declarations/apps-topic-web.mjs";
import { PKG_MUTATIONS as appsTrackWeb } from "./mutation-declarations/apps-track-web.mjs";
import { PKG_MUTATIONS as appsVoteWeb } from "./mutation-declarations/apps-vote-web.mjs";
import { PKG_MUTATIONS as e2e } from "./mutation-declarations/e2e.mjs";
import { PKG_MUTATIONS as packagesAgendaCore } from "./mutation-declarations/packages-agenda-core.mjs";
import { PKG_MUTATIONS as packagesAmidaCore } from "./mutation-declarations/packages-amida-core.mjs";
import { PKG_MUTATIONS as packagesCheckinCore } from "./mutation-declarations/packages-checkin-core.mjs";
import { PKG_MUTATIONS as packagesDiceCore } from "./mutation-declarations/packages-dice-core.mjs";
import { PKG_MUTATIONS as packagesInviteUi } from "./mutation-declarations/packages-invite-ui.mjs";
import { PKG_MUTATIONS as packagesMarkdown } from "./mutation-declarations/packages-markdown.mjs";
import { PKG_MUTATIONS as packagesMemoCore } from "./mutation-declarations/packages-memo-core.mjs";
import { PKG_MUTATIONS as packagesPokerCore } from "./mutation-declarations/packages-poker-core.mjs";
import { PKG_MUTATIONS as packagesRateLimit } from "./mutation-declarations/packages-rate-limit.mjs";
import { PKG_MUTATIONS as packagesRoomCore } from "./mutation-declarations/packages-room-core.mjs";
import { PKG_MUTATIONS as packagesRouletteCore } from "./mutation-declarations/packages-roulette-core.mjs";
import { PKG_MUTATIONS as packagesSyncClient } from "./mutation-declarations/packages-sync-client.mjs";
import { PKG_MUTATIONS as packagesTimerCore } from "./mutation-declarations/packages-timer-core.mjs";
import { PKG_MUTATIONS as packagesTopicCore } from "./mutation-declarations/packages-topic-core.mjs";
import { PKG_MUTATIONS as packagesTrackCore } from "./mutation-declarations/packages-track-core.mjs";
import { PKG_MUTATIONS as packagesUi } from "./mutation-declarations/packages-ui.mjs";
import { PKG_MUTATIONS as packagesVoteCore } from "./mutation-declarations/packages-vote-core.mjs";
import { PKG_MUTATIONS as packagesWebKit } from "./mutation-declarations/packages-web-kit.mjs";
import { PKG_MUTATIONS as scripts } from "./mutation-declarations/scripts.mjs";

/**
 * 変異定義。
 *
 * pkg: 対象ディレクトリ（WORKSPACE_ROOT からの相対パス）。--full 実行時と、
 *      対応表のテストのみの実行時にランナーを呼ぶ cwd の両方に使う。パッケージとは限らない
 *      （`scripts/` のように package.json を持たないディレクトリも取れる。#174）。
 * tests: 検出を期待するテストファイル（pkg からの相対パス）。
 * note: plan.md の対応表からの読み替えがあれば、その内容と理由をここに記録する。
 *       **plan.md より後に足した変異もここに理由を書く。** 対応表は
 *       `docs/plans/codebase-refactoring/plan.md` の作業記録であり、以後に
 *       書き換えた実装（ADR-0006 決定 4 が変異を要求する）はそこに追記されない。
 *
 * id: 数字（既存・凍結）か、書かずにパッチのファイル名から導く（新しい変異。`mutation-id.mjs`・ADR 0043）。
 *
 * 並びはファイル名の辞書順（足す場所が名前で決まり、並行の作業が同じ行を触らない）。1 つの pkg の中は、そのファイルに書いた順。
 */
export const MUTATIONS = [
  ...appsAgendaWeb,
  ...appsAmidaWeb,
  ...appsCheckinWeb,
  ...appsDiceWeb,
  ...appsLanding,
  ...appsMemoWeb,
  ...appsPokerWeb,
  ...appsRouletteWeb,
  ...appsTasukiSync,
  ...appsTimerWeb,
  ...appsTopicWeb,
  ...appsTrackWeb,
  ...appsVoteWeb,
  ...e2e,
  ...packagesAgendaCore,
  ...packagesAmidaCore,
  ...packagesCheckinCore,
  ...packagesDiceCore,
  ...packagesInviteUi,
  ...packagesMarkdown,
  ...packagesMemoCore,
  ...packagesPokerCore,
  ...packagesRateLimit,
  ...packagesRoomCore,
  ...packagesRouletteCore,
  ...packagesSyncClient,
  ...packagesTimerCore,
  ...packagesTopicCore,
  ...packagesTrackCore,
  ...packagesUi,
  ...packagesVoteCore,
  ...packagesWebKit,
  ...scripts,
].map(withMutationId);
