/**
 * 「振る」欄の文言（#725）。**書体の base 層に収める**（`tests/copy-fits-font-base.test.ts` が測る）。
 * 画面（`.tsx`）に文言を直書きしない。名前などを差し込む関数は純粋に保つ（文字列と数だけを引数にとる）。
 * 共通の文言（見出し・色の名前・面の表記）は `copy.ts`。
 */

export const NOTATION_LABEL = '式';
export const NOTATION_PLACEHOLDER = '2D6+3';
export const NOTATION_HINT = 'ダイスの数 D 面の数。例: 2D6+3 は 6 面のダイスを 2 つ振って 3 を足す';
// 「伏」「転」「盤」「色」「修」「個」は base 層の外なので、ひらがな・別の語で言い換える（書体を作り直さない）
export const SECRET_LABEL = 'ふせて振る';
export const ROLL_BUTTON = '振る';
export const ROLLING_HINT = '前のダイスが止まるまで振れません';

export const PRESETS_HEADING = 'よく使う式';
export const FACES_HEADING = 'ダイスを選ぶ';
export const MODIFIER_LABEL = '足し引き';
export const PREVIEW_HEADING = 'これから振るダイス';
export const PREVIEW_EMPTY = 'ダイスを選ぶか、式を打ってください';
export const CLEAR_BUTTON_INPUT = 'やり直す';
export const VARIANT_BUTTON = 'いろちがいで足す';

export const addLabel = (sides: number): string => `D${sides} を 1 つ足す`;
export const removeLabel = (sides: number): string => `D${sides} を 1 つへらす`;
export const termColorLabel = (expr: string): string => `${expr} のいろ`;
export const variantLabel = (sides: number): string => `D${sides} をいろちがいで 1 つ足す`;
/** 面の行のボタンの見える字（読み上げの名前は `addLabel`・`removeLabel`） */
export const ADD_TEXT = '足す';
export const REMOVE_TEXT = 'へらす';
export const MODIFIER_UP_TEXT = '+1';
export const MODIFIER_DOWN_TEXT = '-1';

export const tooManyDiceText = (max: number): string => `ダイスは 1 回に ${max} つまで（D100 は 2 つと数えます）`;
export const modifierLimitText = (max: number): string => `足し引きは ±${max} まで`;
export const MODIFIER_NO_DICE = '先にダイスを選んでください';
