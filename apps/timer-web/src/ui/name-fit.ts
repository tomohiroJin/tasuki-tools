/**
 * 映す画面の名前の札へ渡す、名前の幅（#768 のレビュー・レビュー 4 で作り替え）。
 *
 * 名前の字の大きさは、札の幅・高さから CSS が決める（`display.css` の `.timer-display-person-name`）。
 * CSS は字の数を知らないので、ここで名前を字の幅（全角を 1 とする em）で測り、
 * 「全体の幅」と「いちばん長い単語の幅」を渡す。CSS は、全体が札の幅の何行に収まるか・いちばん長い単語が 1 行に入るかから、
 * 入る限り大きい字を選ぶ（字の数だけで縮め率を決めていたのは、札が広くても縮めすぎた。2560×360 で札の幅 836px のうち 313px しか使わなかった）。
 *
 * 全角は 1 字ずつ折り返せる（字の間で折れる）。英数字は、空白・ハイフンの後ろでだけ折れる（単語の途中では折らない）。
 * React にも I/O にも依存しない純粋関数。
 */

/** 全角（東アジアの幅の広い字）の幅（基準の字を 1 とする） */
const WIDE_EM = 1;
/** それ以外（英数字・記号）の幅の平均 */
const NARROW_EM = 0.55;

/** 全角の字か（ハングル・かな・漢字・全角形） */
const WIDE = /[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹯＀-｠￠-￦]/u;

function widthOf(text: string): number {
  let em = 0;
  for (const ch of text) em += WIDE.test(ch) ? WIDE_EM : NARROW_EM;
  return em;
}

/** 名前を、折り返せない塊に分ける。 */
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

export interface NameExtent {
  /** 名前全体の幅（em）。空なら 1 */
  readonly total: number;
  /** いちばん長い折り返せない塊の幅（em）。空なら 1 */
  readonly longest: number;
}

/** 名前の幅。CSS が 0 で割らないよう、どちらも 1 以上にしない代わりに空のときだけ 1 を返す。 */
export function nameExtent(name: string): NameExtent {
  const trimmed = name.trim();
  const total = widthOf(trimmed);
  if (total === 0) return { total: 1, longest: 1 };
  const longest = Math.max(...words(trimmed).map((w) => widthOf(w.trim())));
  return { total, longest: longest === 0 ? 1 : longest };
}
