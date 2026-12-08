/**
 * 投票（Quick Vote・#573）の共通手順と選択子。`support/track.ts`・`support/checkin.ts` と同じ作り。
 *
 * **入口は玄関の札（8 枚目の Quick Vote）だけである**（`docs/adr/0018`）。ここが通らなくなったら、手順が古いのではなく
 * 入口が壊れている。選択子は画面の文言（`apps/vote-web/src/copy.ts`）と部品（`apps/vote-web/src/components/`）の role・name に合わせる。
 */
import { expect, type Locator, type Page } from '@playwright/test';
import { joinToolByInvite, openToolFromLanding } from './hub';
import { parseFrames, type FrameLog } from './ws-frames';

/** 玄関の札の名前（`apps/landing/src/tools.ts` の `name`） */
const CARD_NAME = 'Quick Vote';

/** 投票の画面が開いていること（公開パスと見出し。画面の見出しは「投票」で、玄関の札の名前は Quick Vote）。 */
async function expectVoteOpen(page: Page): Promise<void> {
  await expect.poll(() => new URL(page.url()).pathname, { message: '投票の公開パス' }).toBe('/vote/');
  await expect(page.getByRole('heading', { level: 1, name: '投票', exact: true })).toBeVisible();
}

/** 玄関でルームを作って投票を開き、**招待パネルが出している参加用 URL** を返す。 */
export async function openVoteTool(page: Page, name: string): Promise<string> {
  return openToolFromLanding(page, name, CARD_NAME, expectVoteOpen);
}

/**
 * 渡された参加用 URL を玄関で開いて名乗り、投票を開く。
 *
 * **呼び出し側は必ず別の `BrowserContext` の page を渡すこと**（同じ文脈だと 1 人目として復帰する）。
 */
export async function joinVoteTool(page: Page, url: string, name: string): Promise<void> {
  await joinToolByInvite(page, url, name, CARD_NAME, expectVoteOpen);
}

/** 始める形の中身。`template` を渡すと候補はひな形のボタンで埋める（`options` は使わない）。 */
export interface PollDraft {
  readonly question: string;
  readonly options?: readonly string[];
  readonly template?: '同意／反対' | 'A／B';
  readonly visibility?: '匿名' | '記名';
}

/** 始める形に問い・候補・見え方を書いて「始める」を押す。始める形が出ているときに使う。 */
export async function openPoll(page: Page, draft: PollDraft): Promise<void> {
  const form = page.locator('form.vote-open');
  await expect(form.getByRole('heading', { level: 2, name: '問いを出す' })).toBeVisible();
  await form.getByLabel('問い', { exact: true }).fill(draft.question);
  if (draft.template !== undefined) {
    await form.getByRole('group', { name: 'ひな形を使う' }).getByRole('button', { name: draft.template, exact: true }).click();
  } else {
    const options = draft.options ?? [];
    // 最初の欄は 2 つ。足りない分だけ「候補を足す」
    for (let i = 2; i < options.length; i += 1) await form.getByRole('button', { name: '候補を足す', exact: true }).click();
    for (const [i, option] of options.entries()) {
      await form.getByRole('textbox', { name: `候補 ${String(i + 1)}`, exact: true }).fill(option);
    }
  }
  if (draft.visibility !== undefined) await form.getByRole('radio', { name: draft.visibility, exact: true }).check();
  await form.getByRole('button', { name: '始める', exact: true }).click();
}

/** 投票中・開票後の区画（見出しは問い。`<section aria-labelledby>` なので region）。 */
export function pollRegion(page: Page, question: string): Locator {
  return page.getByRole('region', { name: question, exact: true });
}

/** 投票中の候補の選び（1 つ選ぶはラジオ）。 */
export function choiceRadio(page: Page, question: string, option: string): Locator {
  return pollRegion(page, question).getByRole('radio', { name: option, exact: true });
}

/** 候補を選んで「入れる」（入れた後なら「入れ直す」）を押す。 */
export async function castVote(page: Page, question: string, option: string): Promise<void> {
  await choiceRadio(page, question, option).check();
  await pollRegion(page, question).getByRole('button', { name: /^(入れる|入れ直す)$/ }).click();
}

/** 在席の人の並び（名前と、入れ終えたかの字）のうち、`name` の行。 */
export function voterRow(page: Page, name: string): Locator {
  return page.getByRole('list', { name: 'いまいる人' }).getByRole('listitem').filter({ hasText: name });
}

/** 開票の結果の、候補 `option` の行。 */
export function tallyItem(page: Page, option: string): Locator {
  return page
    .getByRole('list', { name: '開票の結果' })
    .getByRole('listitem')
    .filter({ has: page.locator('.vote-tally-option', { hasText: new RegExp(`^${escapeRegExp(option)}$`) }) });
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** 開票の結果の、候補 `option` の票数の字（「N 票」）。 */
export function tallyCount(page: Page, option: string): Locator {
  return tallyItem(page, option).locator('.vote-tally-count');
}

/** 受けた `vote` フレームのうち、投票を持つもの（`state.poll`）を `from` 番目以降について受信順に返す。 */
export function pollViews(log: FrameLog, from = 0): Array<Record<string, unknown>> {
  return parseFrames(log.payloads.slice(from)).flatMap((f) => {
    const o = f as { type?: unknown; state?: unknown };
    if (o.type !== 'vote' || typeof o.state !== 'object' || o.state === null) return [];
    const poll = (o.state as { poll?: unknown }).poll;
    return typeof poll === 'object' && poll !== null ? [poll as Record<string, unknown>] : [];
  });
}
