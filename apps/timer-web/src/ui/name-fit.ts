/**
 * 映す画面の名前の札で、名前の長さに合わせて字を縮める率（#768 のレビュー）。
 *
 * 札の中の名前は、基準の大きさ（札の幅から 4 字ぶん）で 2 行まで収まるように決めている（札の高さは名前の長さに依らず一定）。
 * 長い名前は、そのまま出すと行が増えて札や数字を押し出す。だから**字を縮めて 2 行に収める**（収まらないほど長ければ、
 * 下限まで縮めて行を増やす。札の中で切る・読み上げには全文）。
 *
 * 長さは幅で測る（全角は 1・それ以外は 0.55）。単語の途中で折らないよう、いちばん長い単語が 1 行に収まる大きさまでも縮める。
 * React にも I/O にも依存しない純粋関数。
 */

/** 全角（東アジアの幅の広い字）の幅（基準の字を 1 とする） */
const WIDE_EM = 1;
/** それ以外（英数字・記号）の幅の平均 */
const NARROW_EM = 0.55;
/** 基準の大きさで 1 行に入る幅（札の幅から 4 字ぶん） */
const LINE_EM = 4;
/** 2 行ぶんのうち実際に使える幅（折り返しで行末が余る分を引く。8 字の全角が基準に近い大きさで 2 行に入る） */
const TWO_LINES_EM = 7.2;
/** 縮める下限（これより小さいと遠くから読めない。それより長い名前は行を増やす） */
export const NAME_FIT_FLOOR = 0.4;

/** 全角の字か（ハングル・かな・漢字・全角形） */
const WIDE = /[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹯＀-｠￠-￦]/u;

function widthOf(text: string): number {
  let em = 0;
  for (const ch of text) em += WIDE.test(ch) ? WIDE_EM : NARROW_EM;
  return em;
}

/**
 * 名前を、折り返せない塊に分ける。全角は 1 字ずつ折り返せる（字の間で折れる）。
 * 英数字は、空白・ハイフンの後ろでだけ折れる（単語の途中では折らない）。
 */
function words(name: string): string[] {
  const out: string[] = [];
  let word = "";
  for (const ch of name) {
    if (WIDE.test(ch)) {
      if (word !== "") out.push(word);
      word = "";
      out.push(ch);
    } else {
      word += ch;
      if (/[\s\-‐–—]/u.test(ch)) {
        out.push(word);
        word = "";
      }
    }
  }
  if (word !== "") out.push(word);
  return out;
}

/**
 * 名前の字の縮め率（`NAME_FIT_FLOOR`〜1）。短い名前は 1（縮めない）。
 * 全体が 2 行（`TWO_LINES_EM`）に収まり、いちばん長い単語が 1 行（`LINE_EM`）に収まる大きさのうち、小さい方を超えない値。
 */
export function nameFit(name: string): number {
  const trimmed = name.trim();
  const total = widthOf(trimmed);
  if (total === 0) return 1;
  const longest = Math.max(...words(trimmed).map((w) => widthOf(w.trim())));
  const fit = Math.min(1, TWO_LINES_EM / total, longest === 0 ? 1 : LINE_EM / longest);
  return Math.max(NAME_FIT_FLOOR, Math.round(fit * 100) / 100);
}
