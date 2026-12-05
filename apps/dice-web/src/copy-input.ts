/**
 * 「振る」欄の文言（#725）。**書体の base 層に収める**（`tests/copy-fits-font-base.test.ts` が測る）。
 * 画面（`.tsx`）に文言を直書きしない。名前などを差し込む関数は純粋に保つ（文字列と数だけを引数にとる）。
 * 共通の文言（見出し・色の名前・面の表記）は `copy.ts`。
 */

export const NOTATION_LABEL = '式';
export const NOTATION_PLACEHOLDER = '2D6+3';
export const NOTATION_HINT = '例: 2D6+3（D のあとが面の数）';
// 「伏」「転」「盤」は base 層の外なので、ひらがな・別の語で言い換える（書体を作り直さない）
export const SECRET_LABEL = 'ふせて振る';
export const ROLL_BUTTON = '振る';
export const ROLLING_HINT = '前のダイスが止まるまで振れません';
