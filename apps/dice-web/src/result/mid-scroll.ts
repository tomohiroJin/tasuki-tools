/**
 * 広い幅のログのタブで、送る場所を中ほどの 1 つにする判断（#769 レビュー 5 回目）。純粋で、DOM を読まない（呼ぶ側が測った値を渡す）。
 *
 * 中ほど（`.dice-rail-panel`）は、一覧（下限 1 行）＋間＋書き出しが入る高さがあれば、一覧が自分の中で送る（文字 100% の形）。
 * 入らない高さ（文字 200% の低い画面）では、一覧は自分で送らず、下限も持たず、中ほどが全体を送る。送る場所が入れ子で 2 つあると、
 * 一覧の箱が小さくなって 1 行が見えず、フォーカスの輪も切れるため。
 *
 * 判断は中ほどの高さと、書き出しの**ボタン**の高さで決める（中ほどは `contain: size` で、中身の高さの影響を受けない。書き出しの知らせは数えない。
 * 知らせが出る・消えることで送る形が変わると、押した直後に読んでいた位置と押したボタンを失うため）。だから、どちらの形でも同じ答えになり、行き来しない。
 */

/** 端数（px）。0.5px 以内の差は「入る」側（文字 100% の配置を動かさない） */
const EPSILON_PX = 0.5;

export interface MidScrollInput {
  /** 中ほどの見える高さ（`clientHeight`） */
  readonly panelHeight: number;
  /** 一覧の下限（7.5rem を px にしたもの） */
  readonly listFloor: number;
  /** 一覧と書き出しの間（px） */
  readonly gap: number;
  /** 書き出しのボタンの高さ（知らせ・手で選ぶ欄は含まない。px） */
  readonly exportHeight: number;
  /**
   * 持ち帰りの帯（#766）の高さ（px。帯が無いときは 0）。帯は破線の縁で 1 行を丸ごと取り、脇の幅で約 190〜214px になる。
   * 一覧の窓が帯より低いと、帯が窓を埋めて行が 1 行も見えない（帯が末尾にあれば、末尾まで送っても最後の行が見えない）ので、
   * そのときは中ほどが全体を送り、帯は一覧の先頭に置く（`RollLog`）。一覧の窓の下限は、行の下限と帯の高さの大きいほう
   */
  readonly bandHeight?: number;
}

/** 中ほどが送るか。一覧の下限＋間＋書き出しが、中ほどの高さに入らないとき */
export function midScrollNeeded({ panelHeight, listFloor, gap, exportHeight, bandHeight = 0 }: MidScrollInput): boolean {
  return panelHeight < Math.max(listFloor, bandHeight) + gap + exportHeight - EPSILON_PX;
}

export interface ScrollBox {
  readonly scrollTop: number;
  readonly clientHeight: number;
  readonly scrollHeight: number;
}

/** 続きが下にあるか（下端に隠れた中身があるか。端数 1px は無いものとする） */
export function moreBelowOf({ scrollTop, clientHeight, scrollHeight }: ScrollBox): boolean {
  return scrollTop + clientHeight < scrollHeight - 1;
}

/** 上に隠れた中身があるか（送って、上端が見える範囲の外にあるか）。開いた時に見出しの行が上へ送られたことを示す印に使う（#769 レビュー 9 回目 3） */
export function moreAboveOf({ scrollTop }: Pick<ScrollBox, 'scrollTop'>): boolean {
  return scrollTop > 1;
}
