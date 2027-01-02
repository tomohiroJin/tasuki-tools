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

/** ひな形の名前（`apps/vote-web/src/copy.ts` の `TEMPLATE_TITLES`） */
export type TemplateTitle = 'はい／いいえ' | '同意／反対' | 'いいね／いまいち' | '1〜5' | 'A／B' | 'A／B／C' | '続ける／変える／やめる';

/**
 * 始める形の中身。`question` は書かなくてよい（問い無し）。`template` を渡すと、そのひな形を **1 回押して始める**（`options` は使わない）。
 * `options` を渡すと「自分で書く」に切り替えて候補を書き、「始める」を押す。
 */
export interface PollDraft {
  readonly question?: string;
  readonly options?: readonly string[];
  readonly template?: TemplateTitle;
  readonly visibility?: '匿名' | '記名';
  readonly kind?: '1 つ選ぶ' | 'いくつでも選ぶ' | '持ち票';
}

/** 始める形の `<form>` */
export function openForm(page: Page): Locator {
  return page.locator('form.vote-open');
}

/** 狭い幅でたたんである「選び方と見え方」を開く（開いていれば何もしない） */
export async function openSideOptions(page: Page): Promise<void> {
  const details = openForm(page).locator('details.vote-more');
  if (!(await details.evaluate((el) => (el as HTMLDetailsElement).open))) await details.locator('summary').click();
}

/** ひな形の札 1 枚（名前は題だけ） */
export function templateButton(page: Page, title: TemplateTitle): Locator {
  return openForm(page).getByRole('group', { name: 'ひな形を使う' }).getByRole('button', { name: title, exact: true });
}

/**
 * 始める形に問い・候補・見え方を書いて始める。始める形が出ているときに使う。
 * ひな形はその札を 1 回押すだけで始まる。自分で書くときは「自分で書く」を選び、候補を書いて「始める」を押す。
 */
export async function openPoll(page: Page, draft: PollDraft): Promise<void> {
  const form = openForm(page);
  await expect(form.getByRole('heading', { level: 2, name: '問いを出す' })).toBeVisible();
  if (draft.question !== undefined) await form.getByLabel('問い', { exact: true }).fill(draft.question);
  if (draft.visibility !== undefined || draft.kind !== undefined) await openSideOptions(page);
  if (draft.kind !== undefined) await form.getByRole('radio', { name: draft.kind, exact: true }).check();
  if (draft.visibility !== undefined) await form.getByRole('radio', { name: draft.visibility, exact: true }).check();
  if (draft.template !== undefined) {
    await templateButton(page, draft.template).click();
    return;
  }
  await fillOwnOptions(page, draft.options ?? []);
  await form.getByRole('button', { name: '始める', exact: true }).click();
}

/**
 * 「自分で書く」に切り替えて候補を書く。**「始める」は押さない**（書いた直後の作る画面を測るため。#765 のレビュー）。
 * 最初の欄は 2 つ。足りない分だけ「候補を足す」。
 */
export async function fillOwnOptions(page: Page, options: readonly string[]): Promise<void> {
  const form = openForm(page);
  await form.getByRole('radio', { name: '自分で書く', exact: true }).check();
  // 欄がすでに足してあれば（同じ作る画面で続けて書く）足さない
  for (let i = 1; i < options.length; i += 1) {
    if ((await form.getByRole('textbox', { name: `候補 ${String(i + 1)}`, exact: true }).count()) === 0) await form.getByRole('button', { name: '候補を足す', exact: true }).click();
  }
  for (const [i, option] of options.entries()) {
    await form.getByRole('textbox', { name: `候補 ${String(i + 1)}`, exact: true }).fill(option);
  }
}

/** 投票中・開票後の区画（見出しは問い。問い無しなら「はい／いいえの投票」など。`<section aria-labelledby>` なので region）。 */
export function pollRegion(page: Page, question: string): Locator {
  return page.getByRole('region', { name: question, exact: true });
}

/** 投票中の下の帯の「入れました」の札（在席の人の並びにも同じ字があるので、位置で掴む）。 */
export function doneBadge(page: Page): Locator {
  return page.locator('.vote-done');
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

/**
 * 入れていない人がいる投票を開票する（#974）。「開票する」を押すと確かめが出るので、その中の「開票する」を押す。
 * 開いた直後の指の押下は受け付けない（二度押しの守り・500ms）ので、その分だけ待つ。
 * 全員が入れた投票は確かめが出ないので、この手順を使わず 1 回押す。
 */
export async function closePollAnyway(page: Page): Promise<void> {
  const close = page.getByRole('button', { name: '開票する', exact: true });
  await close.click();
  const confirm = page.getByRole('group', { name: /開票しますか$/ });
  await expect(confirm).toBeVisible();
  await page.waitForTimeout(600);
  await confirm.getByRole('button', { name: '開票する', exact: true }).click();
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
