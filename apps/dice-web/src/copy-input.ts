/**
 * 「振る」欄の文言（#725）。**書体の base 層に収める**（`tests/copy-fits-font-base.test.ts` が測る）。
 * 画面（`.tsx`）に文言を直書きしない。名前などを差し込む関数は純粋に保つ（文字列と数だけを引数にとる）。
 * 共通の文言（見出し・色の名前・面の表記）は `copy.ts`。
 */

export const NOTATION_LABEL = '式';
export const NOTATION_PLACEHOLDER = '2D6+3';
export const NOTATION_HINT = '個数 D 面の数。例: 2D6+3 は 6 面を 2 個振って 3 を足す';
// 書体の base 層へ「色・修・個・央・小・目・伏・軽・透・感・影・省」を足した（2026-12-06）ので、言い換えていた語を本来の言葉へ戻した
export const SECRET_LABEL = '伏せて振る';
export const ROLL_BUTTON = '振る';
/** 「振る」の長押し（#900）の、読み上げの説明と段の名前 */
export const HOLD_HINT = '長押しすると、強さを選んで振れます';
export const HOLD_POWER_LABELS = { soft: '弱', normal: 'ふつう', strong: '強' } as const;
export const ROLLING_HINT = '前のダイスが止まるまで振れません';

export const FACES_HEADING = 'ダイスを選ぶ';
export const MODIFIER_LABEL = '修正値';
export const PREVIEW_HEADING = 'これから振るダイス';
export const PREVIEW_EMPTY = 'ダイスを選ぶか、式を打ってください';
export const CLEAR_BUTTON_INPUT = 'やり直す';
export const VARIANT_BUTTON = '色ちがいで足す';
/** 項の色の選択肢のうち、既定の「おまかせ」（1 個ずつ色を変える）。具体的な色の名前は `copy.ts` の `COLOR_NAMES` */
export const AUTO_COLOR_LABEL = '色はおまかせ';

export const addLabel = (sides: number): string => `D${sides} を 1 個足す`;
export const removeLabel = (sides: number): string => `D${sides} を 1 個へらす`;
/** 同じ式の項が並んでも名前が重ならないよう、項の番目（1 始まり）を入れる */
export const termColorLabel = (nth: number, expr: string): string => `${nth} 番目の ${expr} の色`;
/** 見える字（`VARIANT_BUTTON`）をそのまま含める（WCAG 2.5.3）。続けて、どの項かを言う */
export const variantLabel = (nth: number, expr: string): string => `${VARIANT_BUTTON}（${nth} 番目の ${expr}）`;
/** 面の行のボタンの見える字（読み上げの名前は `addLabel`・`removeLabel`） */
export const ADD_TEXT = '足す';
export const REMOVE_TEXT = 'へらす';
export const MODIFIER_UP_TEXT = '+1';
export const MODIFIER_DOWN_TEXT = '-1';

export const tooManyDiceText = (max: number): string => `ダイスは 1 回に ${max} 個まで（D100 は 2 個と数えます）`;
export const modifierLimitText = (max: number): string => `修正値は ±${max} まで`;
export const MODIFIER_NO_DICE = '先にダイスを選んでください';

// ── 保存したパターンと「式を組む・保存する」の枠（#769）──────────────────
export const PATTERNS_HEADING = '保存したパターン';
/** 札の一覧の上に添える、押すと何が起きるか（#897）。広い幅は脇の「式を組む・保存」の行、積む幅は一覧の見出しの行 */
export const PATTERN_TAP_HINT = '押すと振る';
/** 押すと何が起きるかの後ろに続ける、長押しの案内。動きを減らす設定では長押しが効かないので出さない。読み上げは `HOLD_HINT` が持つ */
export const PATTERN_HOLD_SUFFIX = '・長押しで強さ';
/** 札の読み上げの名前と `title`。見える字（名前と式）をそのまま含める（WCAG 2.5.3） */
export const patternRollLabel = (label: string): string => `${label} を振る`;
/** 広い幅の脇のタブの字（もう 1 つは `copy-result.ts` の `logTabLabel`） */
export const PATTERN_TAB = 'パターン';
/** 積む幅の札の見出し。「式を組む」の上の行に 1 行で置く（知らせがある間は隠れる） */
export const PATTERN_ROW_CAPTION = `${PATTERN_TAB}（${PATTERN_TAP_HINT}）`;
export const RAIL_LABEL = '手元';
export const RAIL_TABS_LABEL = '手元の面';
/** 枠を開くボタン。狭い幅は短く、広い幅（脇の頭）は保存もできることを言う */
export const BUILD_BUTTON = '式を組む';
export const BUILD_BUTTON_WIDE = '式を組む・保存';
export const PANEL_TITLE = '式を組む・保存する';
export const PANEL_ROLL = 'この式で振る';
export const PANEL_SAVE = 'この式を保存';
export const PANEL_UPDATE = 'この式で直す';
export const PATTERN_NAME_LABEL = '名前（なくてもよい）';
export const PATTERN_EDIT = '直す';
export const PATTERN_DELETE = '消す';
export const SAVED_EMPTY = 'パターンはまだありません。式を組んで保存すると、ここから呼び出せます';
export const PATTERN_SAVED = '保存しました';
export const PATTERN_UPDATED = '直しました';
export const PATTERN_DELETED = '消しました';
export const PATTERN_WRITE_FAILED = 'この端末には保存できませんでした。この画面を開いている間だけ使えます';
export const PATTERN_NEED_DICE = 'ダイスを選んでから保存してください';
/**
 * 上限（`max` 件）で足せないときの文。画面に出ている札の数（`shown`）と、出していない件数（`hidden`。読めない項目・上限を超えた分）を言う。
 * 消せる札が無いときに「消してから保存」とは言わない
 */
export const patternsFullText = (max: number, shown: number, hidden: number): string => {
  if (hidden === 0) return `保存できるのは ${max} 件までです。消してから保存してください`;
  if (shown === 0) return `保存できるのは ${max} 件までです。この端末には読めないパターンが ${hidden} 件あり、ここからは足せません`;
  return `保存できるのは ${max} 件までです。読めないパターン ${hidden} 件も数えます。消してから保存してください`;
};
/** 画面に出していない保存値がある（読めない項目・上限を超えた分）ときの、一覧の下の説明 */
export const patternsHiddenText = (hidden: number): string => `この端末には読めない・表示しきれないパターンが ${hidden} 件あります（消さずに残しています）`;
/** 直している途中の札を、他のタブが消したときの知らせ */
export const PATTERN_REMOVED_ELSEWHERE = 'ほかの画面でこのパターンが消されました';
export const editingNote = (label: string): string => `「${label}」を直しています`;
export const patternEditLabel = (label: string): string => `${label} を直す`;
export const patternDeleteLabel = (label: string): string => `${label} を消す`;
