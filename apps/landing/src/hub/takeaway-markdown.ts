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
 *
 * 引用（`>`）とリストの項目の中のフェンスは、**最小限だけ**追う（#741 の 4 回目）。
 * - 足す閉じの行は、開きと同じ字下げ・同じ引用の印にする（行頭に足すと、リストを閉じたうえで新しいフェンスを開いてしまう）
 * - 引用の外へ出た行（`>` の無い行）と、リストの項目より浅い空でない行は、フェンスを閉じたとみなす
 *   （正しい Markdown＝次のリスト項目で終わる形には、何も足さない）
 * 作り込まない: 入れ子の引用は 1 つの印として扱う・タブは字下げに数えない・リストの項目の続き（lazy continuation）は追わない。
 */
export function closeOpenFence(markdown: string): string {
  interface OpenFence {
    readonly char: string;
    readonly length: number;
    /** 閉じの行の前に付ける印（引用の印と字下げ）。 */
    readonly prefix: string;
    readonly quoted: boolean;
    /** 開いたときの、リストの項目の中身の字下げ（0 ならリストの外）。 */
    readonly minIndent: number;
  }
  let open: OpenFence | null = null;
  /** いまのリストの項目の中身の字下げ（0 ならリストの外）。 */
  let listIndent = 0;
  for (const line of markdown.split(/\r\n|\r|\n/)) {
    const quote = /^( {0,3}> ?)+/.exec(line);
    const quotePrefix = quote === null ? '' : quote[0];
    const quoted = quote !== null;
    const rest = line.slice(quotePrefix.length);
    const blank = rest.trim() === '';
    const lead = rest.length - rest.trimStart().length;

    if (open !== null) {
      // 引用の外へ出た行・リストの項目より浅い空でない行は、フェンスの終わり
      const ended = (open.quoted && !quoted) || (open.minIndent > 0 && !blank && lead < open.minIndent);
      if (!ended) {
        // 引用の外で開いたフェンスの中の `>` は中身（印として剥がさない）
        const c = /^( *)(`{3,}|~{3,})(.*)$/.exec(open.quoted ? rest : line);
        if (
          c !== null &&
          c[1]!.length - open.minIndent <= 3 &&
          c[2]!.startsWith(open.char) &&
          c[2]!.length >= open.length &&
          c[3]!.trim() === ''
        ) {
          open = null;
        }
        continue;
      }
      open = null;
    }

    // リストの項目の中身の字下げ（印の行で更新し、浅い空でない行で外へ出る）
    const marker = /^( *)([-*+]|\d{1,9}[.)])( +)(?=\S)/.exec(rest);
    if (marker !== null) {
      const spaces = marker[3]!.length > 4 ? 1 : marker[3]!.length;
      listIndent = marker[1]!.length + marker[2]!.length + spaces;
    } else if (!blank && lead < listIndent) {
      listIndent = 0;
    }

    // 印の行は印の後ろから、ほかの行は項目の中身の字下げの後ろから、フェンスの開きを探す
    const m = /^( {0,3})(`{3,}|~{3,})(.*)$/.exec(rest.slice(listIndent));
    if (m === null) continue;
    const fence = m[2]!;
    if (fence.startsWith('`') && m[3]!.includes('`')) continue;
    // 閉じの字下げ: リストの中だけ、開きと同じにする（リストの外は行頭でよい。リストの外の字下げは上の更新で 0 になっている）
    open = {
      char: fence[0]!,
      length: fence.length,
      prefix: quotePrefix + (listIndent > 0 ? ' '.repeat(listIndent + m[1]!.length) : ''),
      quoted,
      minIndent: listIndent,
    };
  }
  return open === null ? markdown : `${markdown}\n${open.prefix}${open.char.repeat(open.length)}`;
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
