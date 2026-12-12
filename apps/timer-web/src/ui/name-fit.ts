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
/**
 * 絵文字の幅。カラー絵文字の字面は 1em を超える（実測: Noto Color Emoji で 1.2em 前後）ので、安全側に 1.25em（全角 1em のままだと 🍣 を 9 個並べた名前の 3 行目が切れた。レビュー 13）。
 * 範囲は `\p{Extended_Pictographic}`（© ® ™ なども含む。多く見積もる向きは字が小さくなるだけで切れない）
 */
const EMOJI_EM = 1.25;
const EMOJI = /\p{Extended_Pictographic}/u;

/** 幅の広い英字（M・W・m・w）の幅。いちばん広い字に合わせる（安全側） */
const BROAD_EM = 0.95;
/** 大文字の英字の幅（M・W を除く）。太字の大文字の平均は 0.7 前後なので、安全側に 0.75 */
const UPPER_EM = 0.75;
/** それ以外（小文字・数字・記号・空白）の幅の平均 */
const NARROW_EM = 0.55;

/**
 * 全角の字か（ハングル字母・かな・かなの補助〔変体仮名〕・漢字・全角形）。範囲は \u エスケープで書く（字そのものを書くと、整形で互換漢字の先頭
 * U+F900 が統合漢字の U+8C48 に置き換わり、私用領域 U+E000〜U+F8FF まで全角に数えてしまった）。
 */
const WIDE = /[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE6F\uFF00-\uFF60\uFFE0-\uFFE6\u{1B000}-\u{1B16F}\u{20000}-\u{3FFFD}]/u;

/**
 * 幅 0 の字（異体字セレクタ U+FE00〜FE0F・U+E0100〜E01EF・ゼロ幅接合子 U+200D）。前の字にくっついて 1 つの字を作るので、足さない。
 * （レビュー 13: BMP の外の字〔U+20000 以降の漢字・絵文字〕が `WIDE` に当たらず、半角の幅で数えられて名前の末尾が切れた。
 * 結合の絵文字〔👨‍👩‍👧〕は、コードポイントごとに 1em で数えて実際の幅より多く見積もる。多い向きは字が小さくなるだけで切れない）
 */
const ZERO_WIDTH = /\u200D|[\uFE00-\uFE0F]|[\u{E0100}-\u{E01EF}]/u;

/** 英字の 1 字の幅（em）。大文字・幅の広い字は実際の幅に合わせて広く数える（0.55 だと「WILLIAM WORTHINGTON」が単語の途中で折れて最後の字が切れた） */
function narrowWidth(ch: string): number {
  if (/[MWmw]/u.test(ch)) return BROAD_EM;
  if (/[A-Z]/u.test(ch)) return UPPER_EM;
  return NARROW_EM;
}

function widthOf(text: string): number {
  let em = 0;
  for (const ch of text) {
    if (ZERO_WIDTH.test(ch)) continue;
    em += WIDE.test(ch) ? WIDE_EM : EMOJI.test(ch) ? EMOJI_EM : narrowWidth(ch);
  }
  return em;
}

/** 名前を、折り返せない塊に分ける。 */
function words(name: string): string[] {
  const out: string[] = [];
  let word = "";
  for (const ch of name) {
    if (ZERO_WIDTH.test(ch)) continue;
    if (WIDE.test(ch) || EMOJI.test(ch)) {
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
