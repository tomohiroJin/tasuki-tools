/**
 * 持ち帰りの全文の組み立て（#741・設計 §5）。副作用の無い純粋な関数（`docs/adr/0015` MUST 1）。
 *
 * - 全文は**玄関だけ**が組み立てる（サーバーは節を並べて持つだけ）。ルームのコード・参加者の名前は足さない
 * - 節の中身は**逃がさない・書き換えない**（ただし、節の終わりで開いたままのコードフェンスだけは閉じる。後ろの節を飲み込ませない）。
 *   貼る先で Markdown として読まれる文字列で、玄関の画面では描かない
 *   （`<textarea readOnly>` と React の文字にだけ出す。`docs/adr/0011` の脅威 S4）
 */

/** 題の既定。 */
const DEFAULT_TITLE = '会のまとめ';
/** 題・節の見出しの最大の字数。 */
const MAX_LABEL_LENGTH = 60;

/** 玄関が読む節の形（room-core の `TakeawaySection` を構造のまま代入できる）。 */
export interface TakeawaySectionView {
  readonly tool: string;
  readonly slot: string;
  readonly markdown: string;
  readonly putAt: number;
}

export interface TakeawayHeadingInput {
  /** 押した端末の日付（`YYYY-MM-DD`）。 */
  readonly dateText: string;
  /** 入力欄の題（空なら「会のまとめ」）。 */
  readonly title: string;
}

/** 字（サロゲートペアを 1 字に数える）で切る。 */
function clip(text: string, max: number): string {
  const chars = [...text];
  return chars.length <= max ? text : chars.slice(0, max).join('');
}

/** 改行（CR・LF・U+2028・U+2029）の連なりを空白 1 つにし、前後の空白を落とす。 */
function oneLine(text: string): string {
  return text.replace(/[\r\n\u2028\u2029]+/g, ' ').trim();
}

/** 題の 1 行。 */
export function takeawayHeading(dateText: string, title: string): string {
  const t = clip(oneLine(title), MAX_LABEL_LENGTH).trim();
  return `# ${dateText} ${t === '' ? DEFAULT_TITLE : t}（Tasuki）`;
}

/** ダウンロードの名前。引数は日時だけ（ルームのコードは入れない）。`'2026-12-07 15:30'` → `tasuki-takeaway-2026-12-07-1530.md` */
export function takeawayFileName(dateTimeText: string): string {
  const [date = '', time = ''] = dateTimeText.split(' ');
  return `tasuki-takeaway-${date}-${time.replace(':', '')}.md`;
}

/** 最初の空でない行。無ければ ''。 */
function firstLine(markdown: string): string {
  return markdown.split(/\r\n|\r|\n/).find((line) => line.trim() !== '') ?? '';
}

/**
 * 同じ道具が枠ごとに同じ見出しの節を入れるときの、枠ごとの言い換え（`道具/枠` → [前, 後]）。
 * checkin はチェックインとチェックアウトの記録が同じ見出しなので、一覧では「チェックインの記録」「チェックアウトの記録」に分ける。
 * 節の中身（全文）は書き換えない。
 */
const SLOT_LABEL_REWRITE: Readonly<Record<string, readonly [from: string, to: string]>> = {
  'checkin/checkin': ['チェックイン・チェックアウト', 'チェックイン'],
  'checkin/checkout': ['チェックイン・チェックアウト', 'チェックアウト'],
};

/**
 * 節の見出し（一覧に出す。道具の名前の隣に並ぶので、道具の名前と同じ字にしない）。
 * 最初の空でない行が `## ` で始まればその後ろ、始まらなければその行そのもの（timer の「セッションまとめ」）。
 * 空の行しか無ければ、道具の名前（知らなければ綴り）。
 */
export function sectionLabel(section: TakeawaySectionView, toolName: (id: string) => string | undefined): string {
  const name = toolName(section.tool) ?? section.tool;
  const first = firstLine(section.markdown).trim();
  const own = first.startsWith('## ') ? first.slice(3).trim() : first;
  const rewrite = SLOT_LABEL_REWRITE[`${section.tool}/${section.slot}`];
  const label = rewrite === undefined ? own : own.replace(rewrite[0], rewrite[1]);
  return clip(label === '' ? name : label, MAX_LABEL_LENGTH);
}

/** 末尾の空白と改行を落とす。 */
function trimEnd(markdown: string): string {
  return markdown.replace(/\s+$/, '');
}

/**
 * 節の終わりで開いたままのコードフェンスを、同じ記号・同じ長さの閉じの 1 行で閉じる。
 * 閉じていないと、貼った先で後ろの節の `## …` が全部フェンスの中（コード）になる（topic の本文が ```` ```js ```` で終わる形など）。
 *
 * CommonMark に沿う: 開きは行頭の字下げ 3 つまでの、バッククォート 3 つ以上かチルダ 3 つ以上
 * （バッククォートの開きは、後ろの字にバッククォートを含まない）。閉じは同じ記号で、開き以上の長さで、後ろに空白しか無い行。
 * フェンスの中にある別の記号・短い並びは中身であって、開きでも閉じでもない（入れ子のように見えても入れ子にならない）。
 * 引用・リストの中のフェンスまでは追わない（作り込まない）。
 */
export function closeOpenFence(markdown: string): string {
  let open: { readonly char: string; readonly length: number } | null = null;
  for (const line of markdown.split(/\r\n|\r|\n/)) {
    const m = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (open === null) {
      if (m === null) continue;
      const fence = m[1]!;
      if (fence.startsWith('`') && m[2]!.includes('`')) continue;
      open = { char: fence[0]!, length: fence.length };
    } else if (m !== null && m[1]!.startsWith(open.char) && m[1]!.length >= open.length && m[2]!.trim() === '') {
      open = null;
    }
  }
  return open === null ? markdown : `${markdown}\n${open.char.repeat(open.length)}`;
}

/**
 * 全文。節が無ければ `''`（画面はコピーと保存を押せなくする）。
 * 並びは受け取った箱のまま。最初の空でない行が `## ` で始まらない節（timer の「セッションまとめ」）は、前に `## <道具の名前>` を足す。
 */
export function composeTakeaway(
  sections: readonly TakeawaySectionView[],
  heading: TakeawayHeadingInput,
  toolName: (id: string) => string | undefined,
): string {
  if (sections.length === 0) return '';
  const blocks = sections.map((s) => {
    // 節ごとに、開いたままのフェンスを閉じる（後ろの節がコードの中に飲まれない）
    const body = closeOpenFence(trimEnd(s.markdown.replace(/^(\s*\n)+/, '')));
    return firstLine(s.markdown).startsWith('## ') ? body : `## ${toolName(s.tool) ?? s.tool}\n\n${body}`;
  });
  return `${takeawayHeading(heading.dateText, heading.title)}\n\n${blocks.join('\n\n')}\n`;
}

/** 節の印。同じ道具・同じ枠でも `putAt` が変われば別の印（入れ直した節は「まだ」に戻る）。 */
function markOf(section: TakeawaySectionView): string {
  return `${section.tool}/${section.slot}@${section.putAt}`;
}

/** いまの箱の節の印（コピー・保存のあとに「持ち帰った」として覚える）。 */
export function takenMarks(sections: readonly TakeawaySectionView[]): Set<string> {
  return new Set(sections.map(markOf));
}

/** その端末でまだ持ち帰っていない節の数。 */
export function pendingCount(sections: readonly TakeawaySectionView[], taken: ReadonlySet<string>): number {
  return sections.filter((s) => !taken.has(markOf(s))).length;
}
