/**
 * 投票（Quick Vote・#573）。
 *
 * - `@core` — 2 人が同じルームで、1 人が問いを出す → 両方に問いが出る → 開票の前は相手の選んだ候補が画面にも通信にも無い →
 *   両方が入れる → 「全員が入れました」 → 開票する → 両方に同じ票数が出る。匿名（既定）の結果には名前のキーが無く、記名なら名前が出る。
 *   **本番に投票が入った後の `pnpm e2e:prod` が見る前提**で、配布の前の本番に当てると落ちる（`/vote/` がまだ無い。`deploy/vote`）。
 *   タグは describe のタイトルの先頭に置く（`e2e/tests/spec-tags.test.ts`）。
 *
 * 伏せるのは**サーバーが送らない**ことで守る（`docs/adr/0041`）。画面は受けたものしか描かないので、DOM だけでは
 * 余計な項目で漏れていても気づけない。受けた `vote` フレームの鍵まで見る（`support/ws-frames.ts`）。
 */
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { watchWebSocketFrames, type FrameLog } from '../support/ws-frames';
import { castVote, choiceRadio, doneBadge, joinVoteTool, openPoll, openVoteTool, pollRegion, pollViews, tallyCount, tallyItem, voterRow } from '../support/vote';

const NAME_A = 'e2e-vote-a';
const NAME_B = 'e2e-vote-b';

/** 投票中の写しの鍵（`packages/vote-core/src/projection.ts` の `PollView` から `result` を除いたもの）。余計な鍵が増えたら落ちる */
const OPEN_POLL_KEYS = ['seq', 'question', 'options', 'multiple', 'visibility', 'openedByName', 'status', 'voters', 'votedCount', 'voterCount', 'yourChoices'].sort();

/** 進み具合の字（N 人中 M 人）。読み上げの領域にも同じ字が出るので、見える方の段落で掴む */
function progressOf(page: Page): Locator {
  return page.locator('.vote-progress');
}

/**
 * 開票の前に受けた写しは、他人の票の中身を持たない。
 * 鍵は決まった並びだけ（`result` も、票の並びも無い）・在席の人は id・名前・入れたかだけ・`yourChoices` は受け手自身の票（`own`）か null。
 */
function expectNoOthersChoices(log: FrameLog, own: readonly number[], label: string): void {
  const open = pollViews(log).filter((poll) => poll['status'] === 'open');
  expect(open.length, `${label}: 開票の前に受けた vote フレーム`).toBeGreaterThan(0);
  for (const poll of open) {
    expect(Object.keys(poll).sort(), `${label}: 開票の前の写しの鍵`).toEqual(OPEN_POLL_KEYS);
    for (const voter of poll['voters'] as Array<Record<string, unknown>>) {
      expect(Object.keys(voter).sort(), `${label}: 在席の人は票の中身を持たない`).toEqual(['id', 'name', 'voted']);
    }
    const yours = poll['yourChoices'];
    if (yours !== null) expect(yours, `${label}: yourChoices は自分の票だけ`).toEqual(own);
  }
}

/** 開票の後に受けた写しの、候補ごとの数え（`result.tallies`）。1 つ以上受けていること */
function closedTallies(log: FrameLog, label: string): Array<Array<Record<string, unknown>>> {
  const closed = pollViews(log).filter((poll) => poll['status'] === 'closed');
  expect(closed.length, `${label}: 開票の後に受けた vote フレーム`).toBeGreaterThan(0);
  return closed.map((poll) => (poll['result'] as { tallies: Array<Record<string, unknown>> }).tallies);
}

/**
 * @requirements #573
 */
test.describe('@core 投票は開票まで他人の票を伏せ、開票すると全員に同じ結果を出す', () => {
  test('Given 2 人が同じルームで投票を開く / When 1 人が 3 つの候補で問いを出し（匿名）、両方が入れて開票する / Then 開票の前は相手の候補が画面にも通信にも無く、開票の後は両方に同じ票数が出て、結果に名前のキーが無い', async ({
    page,
    openPeer,
  }) => {
    const question = 'ランチはどこにする';
    const options = ['そば', 'カレー', 'パン'] as const;

    // Given: A がルームを作って開く。B は別の文脈で招待 URL から入る。受けたフレームは開く前から集める
    const framesA = watchWebSocketFrames(page);
    const inviteUrl = await openVoteTool(page, NAME_A);
    const peer = await openPeer('vote-b');
    const b = peer.page;
    const framesB = watchWebSocketFrames(b);
    await joinVoteTool(b, inviteUrl, NAME_B);

    // When: A が問いを出す（見え方は既定の匿名のまま）
    await expect(b.getByRole('heading', { level: 2, name: '問いを出す' })).toBeVisible();
    await openPoll(page, { question, options });

    // Then: 両方に問いと候補が出て、2 人中 0 人
    for (const p of [page, b]) {
      await expect(pollRegion(p, question)).toBeVisible();
      for (const option of options) await expect(choiceRadio(p, question, option)).toBeVisible();
      await expect(progressOf(p)).toHaveText('2 人中 0 人が入れました');
      await expect(pollRegion(p, question).getByText('匿名', { exact: true })).toBeVisible();
    }
    await expect(b.getByText(`${NAME_A}さんが始めました`, { exact: true })).toBeVisible();

    // When: A が「そば」に入れる
    await castVote(page, question, 'そば');

    // Then: A には自分の票（選んだ行・「入れました」の札）が出て、押せない「入れ直す」は残らない
    await expect(choiceRadio(page, question, 'そば')).toBeChecked();
    await expect(choiceRadio(page, question, 'そば')).toHaveAccessibleDescription('あなたの票');
    await expect(doneBadge(page)).toHaveText('入れました');
    await expect(pollRegion(page, question).getByRole('button', { name: '入れ直す', exact: true })).toHaveCount(0);
    // Then: B には A が入れたことだけが出る。A の選んだ候補は出ない（B の選びは空のまま・自分の票の字も無い）
    await expect(progressOf(b)).toHaveText('2 人中 1 人が入れました');
    await expect(voterRow(b, NAME_A)).toContainText('入れました');
    await expect(voterRow(b, NAME_B)).toContainText('まだです');
    for (const option of options) await expect(choiceRadio(b, question, option)).not.toBeChecked();
    await expect(b.getByText(/^あなたの票/)).toHaveCount(0);
    await expect(doneBadge(b)).toHaveCount(0);
    // Then: B が受けた写しにも A の票の中身は無い
    expectNoOthersChoices(framesB, [], 'B（まだ入れていない）');

    // When: B が「カレー」に入れる
    await castVote(b, question, 'カレー');

    // Then: 両方に「全員が入れました」。A の画面に B の候補は出ず、A の写しは A の票だけ
    for (const p of [page, b]) {
      await expect(progressOf(p)).toHaveText('2 人中 2 人が入れました');
      await expect(p.getByText('全員が入れました', { exact: true })).toBeVisible();
    }
    await expect(choiceRadio(b, question, 'カレー')).toBeChecked();
    await expect(choiceRadio(b, question, 'カレー')).toHaveAccessibleDescription('あなたの票');
    await expect(choiceRadio(page, question, 'そば')).toBeChecked();
    // A の画面に B の候補（カレー）は選ばれても、「あなたの票」も付かない
    await expect(choiceRadio(page, question, 'カレー')).not.toBeChecked();
    await expect(choiceRadio(page, question, 'カレー')).not.toHaveAccessibleDescription('あなたの票');
    expectNoOthersChoices(framesA, [0], 'A');
    expectNoOthersChoices(framesB, [1], 'B');

    // When: A が開票する
    await page.getByRole('button', { name: '開票する', exact: true }).click();

    // Then: 両方に同じ票数（候補の順）と、入れた人の数が出る。匿名なので名前は出ない
    for (const p of [page, b]) {
      await expect(p.getByRole('list', { name: '開票の結果' })).toBeVisible();
      await expect(tallyCount(p, 'そば')).toHaveText('1 票');
      await expect(tallyCount(p, 'カレー')).toHaveText('1 票');
      await expect(tallyCount(p, 'パン')).toHaveText('0 票');
      await expect(p.getByText('入れた人: 2 人', { exact: true })).toBeVisible();
      await expect(p.locator('.vote-tally-names'), '匿名の結果に名前は出ない').toHaveCount(0);
      await expect(p.getByText(new RegExp(`入れた人: .*(${NAME_A}|${NAME_B})`))).toHaveCount(0);
      await expect(p.getByRole('button', { name: '開票する', exact: true })).toHaveCount(0);
      await expect(p.getByRole('button', { name: '新しく始める', exact: true })).toBeVisible();
      await expect(p.getByRole('button', { name: 'Markdown でコピー', exact: true })).toBeVisible();
    }
    // 最多の印は同数なら両方に付き、0 票には付かない
    await expect(tallyItem(page, 'そば')).toContainText('最多');
    await expect(tallyItem(page, 'カレー')).toContainText('最多');
    await expect(tallyItem(page, 'パン')).not.toContainText('最多');

    // Then: 開票の後の写しは、候補ごとに数だけを持つ（`names` の鍵が無い）。両方が同じ数を受ける
    for (const [log, label] of [[framesA, 'A'], [framesB, 'B']] as const) {
      for (const tallies of closedTallies(log, label)) {
        expect(tallies.map((t) => t['count']), `${label}: 候補ごとの票数`).toEqual([1, 1, 0]);
        for (const tally of tallies) expect(Object.keys(tally), `${label}: 匿名の数えは count だけ`).toEqual(['count']);
      }
    }
  });

  test('Given 2 人が同じルームで投票を開く / When 1 人がひな形 A／B と記名で問いを出し、両方が別の候補に入れて開票する / Then 両方の結果に、候補ごとに入れた人の名前が出る', async ({
    page,
    openPeer,
  }) => {
    const question = 'つぎはどちらにする';

    // Given
    const framesA = watchWebSocketFrames(page);
    const inviteUrl = await openVoteTool(page, NAME_A);
    const peer = await openPeer('vote-named-b');
    const b = peer.page;
    const framesB = watchWebSocketFrames(b);
    await joinVoteTool(b, inviteUrl, NAME_B);

    // When: A がひな形で候補を埋め、記名で始める
    await openPoll(page, { question, template: 'A／B', visibility: '記名' });
    for (const p of [page, b]) {
      await expect(pollRegion(p, question)).toBeVisible();
      await expect(pollRegion(p, question).getByText('記名', { exact: true })).toBeVisible();
    }

    // When: A は A に、B は B に入れて、B が開票する（開票はだれでも押せる）
    await castVote(page, question, 'A');
    await castVote(b, question, 'B');
    await expect(b.getByText('全員が入れました', { exact: true })).toBeVisible();
    await b.getByRole('button', { name: '開票する', exact: true }).click();

    // Then: 両方の結果に、候補ごとの票数と入れた人の名前が出る
    for (const p of [page, b]) {
      await expect(tallyCount(p, 'A')).toHaveText('1 票');
      await expect(tallyCount(p, 'B')).toHaveText('1 票');
      await expect(tallyItem(p, 'A')).toContainText(`入れた人: ${NAME_A}`);
      await expect(tallyItem(p, 'B')).toContainText(`入れた人: ${NAME_B}`);
      await expect(tallyItem(p, 'A')).not.toContainText(NAME_B);
    }

    // Then: 開票の後の写しは、候補ごとに名前を持つ
    for (const [log, label] of [[framesA, 'A'], [framesB, 'B']] as const) {
      for (const tallies of closedTallies(log, label)) {
        expect(tallies, `${label}: 記名の数え`).toEqual([
          { count: 1, names: [NAME_A] },
          { count: 1, names: [NAME_B] },
        ]);
      }
    }
  });
});

/**
 * @requirements #765
 */
test.describe('@core 問い無しでも、ひな形を 1 回押すだけで投票が始まる', () => {
  test('Given 2 人が同じルームで投票を開く / When 1 人が問いを書かずに「はい／いいえ」を 1 回押し、両方が入れて開票する / Then 両方に「はい／いいえの投票」（問いなし）が出て、結果の Markdown は「- 問い: なし」になる', async ({
    page,
    openPeer,
    context,
    browserName,
  }) => {
    const heading = 'はい／いいえの投票';

    // Given
    const inviteUrl = await openVoteTool(page, NAME_A);
    // WebKit では書き込み許可を付けられない。コピー操作のクリック自体で書き込む
    await context.grantPermissions(browserName === 'webkit' ? ['clipboard-read'] : ['clipboard-read', 'clipboard-write'], { origin: new URL(page.url()).origin });
    const peer = await openPeer('vote-questionless-b');
    const b = peer.page;
    await joinVoteTool(b, inviteUrl, NAME_B);
    await expect(b.getByRole('heading', { level: 2, name: '問いを出す' })).toBeVisible();

    // When: 問いの欄は空のまま、ひな形を 1 回押す（「始める」は押さない）
    await openPoll(page, { template: 'はい／いいえ' });

    // Then: 両方に問い無しの投票が出る（見出しはひな形の名前・「問いなし」の札・候補は はい／いいえ）
    for (const p of [page, b]) {
      await expect(pollRegion(p, heading)).toBeVisible();
      await expect(p.getByRole('heading', { level: 2, name: heading })).toBeVisible();
      await expect(pollRegion(p, heading).getByText('問いなし', { exact: true })).toBeVisible();
      await expect(choiceRadio(p, heading, 'はい')).toBeVisible();
      await expect(choiceRadio(p, heading, 'いいえ')).toBeVisible();
      await expect(progressOf(p)).toHaveText('2 人中 0 人が入れました');
    }

    // When: 両方が入れて、開票する
    await castVote(page, heading, 'はい');
    await castVote(b, heading, 'いいえ');
    await page.getByRole('button', { name: '開票する', exact: true }).click();

    // Then: 結果にも見出し・問いなしの札が残り、票数が出る
    for (const p of [page, b]) {
      await expect(tallyCount(p, 'はい')).toHaveText('1 票');
      await expect(tallyCount(p, 'いいえ')).toHaveText('1 票');
      await expect(p.getByRole('heading', { level: 2, name: heading })).toBeVisible();
      await expect(p.getByText('問いなし', { exact: true })).toBeVisible();
    }

    // Then: Markdown は「- 問い: なし」の行を持つ（行を消さない）
    await page.getByRole('button', { name: 'Markdown でコピー', exact: true }).click();
    await expect(page.getByText('コピーしました', { exact: true })).toBeVisible();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toContain('- 問い: なし');
    expect(copied).toContain('## 投票の結果');
  });
});

/**
 * @requirements #765
 */
test.describe('@core 入れた人が抜けてから開票しても、見える人数・読み上げ・割合の母数が同じ数になる', () => {
  test('Given 3 人が入れ、1 人が抜ける / When 残った 1 人が開票する / Then 見える人数の札・読み上げの文・割合の注記が、すべて 3 人', async ({ page, openPeer }) => {
    const question = '集合の場所';
    const options = ['入口', '受付'] as const;

    // Given: 3 人が入って 3 人とも入れる
    const inviteUrl = await openVoteTool(page, NAME_A);
    const peerB = await openPeer('vote-leaver-b');
    const peerC = await openPeer('vote-leaver-c');
    await joinVoteTool(peerB.page, inviteUrl, NAME_B);
    await joinVoteTool(peerC.page, inviteUrl, 'e2e-vote-c');
    await openPoll(page, { question, options });
    await castVote(page, question, '入口');
    await castVote(peerB.page, question, '入口');
    await castVote(peerC.page, question, '受付');
    await expect(progressOf(page)).toHaveText('3 人中 3 人が入れました');

    // When: C が抜け（在席が 2 人になる）、A が開票する
    await peerC.page.close();
    await expect(progressOf(page)).toHaveText('2 人中 2 人が入れました');
    await page.getByRole('button', { name: '開票する', exact: true }).click();

    // Then: 割合の母数は 3 票（入口 2 票 = 67%）。見える人数も読み上げの文も同じ 3 人で、「入れないまま」は出ない
    await expect(tallyCount(page, '入口')).toHaveText('2 票');
    await expect(page.locator('.vote-foot-note')).toHaveText('割合は、入れた 3 人に対して');
    await expect(page.locator('.vote-people')).toHaveText(/3\s*\/ 3 人/);
    await expect(page.getByText('入れた人: 3 人', { exact: true })).toBeAttached();
    await expect(page.getByText(/入れないまま開票/)).toHaveCount(0);
  });
});
