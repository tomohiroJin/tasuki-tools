/**
 * 画面の文言（#735）。**書体の base 層に収める**（`tests/copy-fits-font-base.test.ts` が測る）。
 * 画面（`.tsx`）に文言を直書きしない。名前などを差し込む関数は純粋に保つ（文字列と数だけを引数にとる）。
 *
 * **base 層に「縦」「線」「本」「号」「違」「位」も「当」「担」「受」「第」「図」「埋」も無い。** 縦線は「列」で数え、「担当」は「メンバー」、
 * 「当番なし」は「お休み」、「第 N 回」は「N 回目」、「ランダムに当てはめる」は「のこりをランダムに決める」と画面だけ言い換える
 * （設計 `docs/superpowers/specs/2026-12-07-amida-design.md` の語と、持ち出しの字（amida-core）はそのまま）。
 */
import { MAX_DESTINATION_LENGTH, MAX_LINES, MIN_LINES } from '@tasuki/amida-core';
import { MAX_TEMPLATES } from './setup/template-rules';

export const PAGE_HEADING = 'あみだくじ';

/**
 * 行き先の無い列（wire では `null`）の画面の字。amida-core の `NO_DUTY_TEXT`（「当番なし」）は持ち出し（Markdown・CSV）の字で、
 * 「当」が base 層に無いので画面には出さない。
 */
export const NO_DUTY_LABEL = 'お休み';
/** 結果の表の列の見出し。amida-core の `RESULT_COLUMNS`（「担当」）は持ち出しの字で、「担」「当」が base 層に無い */
export const TABLE_COLUMNS = ['行き先', 'メンバー', '手直し'] as const;

/** 操作の失敗の一言を閉じる */
export const CLOSE_BUTTON = '閉じる';

/** 参加の失敗のうち、サーバーの文言を持たない（または空の）ときの既定。 */
export const DEFAULT_ERROR_TEXT = '操作を完了できませんでした';

// 混雑で参加を拒まれたとき（dice と同じ文。「混」「雑」が base 層外）
export const RETRY_WAITING_TEXT = '参加を待っています。自動で入り直しています…';
export const RETRY_EXHAUSTED_TEXT = '参加できません。時間をおいてから再読込してください';

/** 最初の amida フレームが届くまで */
export const WAITING_TEXT = 'あみだを読み込んでいます…';

// ── 用意 ─────────────────────────────────────────────────────
export const SETUP_HEADING = 'あみだを用意する';
export const DESTINATIONS_HEADING = '行き先';
export const DESTINATIONS_LEAD = '名前と回数を入れます。回数が 2 以上なら「朝会 1」「朝会 2」…のように分けます';
export const destinationNameLabel = (n: number): string => `行き先 ${n} の名前`;
export const destinationCountLabel = (n: number): string => `行き先 ${n} の回数`;
export const ADD_DESTINATION = '行き先を足す';
export const REMOVE_TEXT = '消す';
export const MOVE_UP_TEXT = '上へ';
export const MOVE_DOWN_TEXT = '下へ';
export const removeDestinationLabel = (n: number): string => `行き先 ${n} を消す`;
export const moveUpLabel = (n: number): string => `行き先 ${n} を上へ`;
export const moveDownLabel = (n: number): string => `行き先 ${n} を下へ`;
export const COUNT_UNIT = '回';

/** 展開した列の数と 1 人あたりの数 */
export const estimateText = (lines: number, quota: number): string => `くじは全部で ${lines} 列。1 人あたり ${quota} 列まで選べます`;
/** 割り振る人が行き先より多いとき */
export const noDutyText = (count: number): string => `行き先が足りない ${count} 列は「${NO_DUTY_LABEL}」になります`;

export const MEMBERS_HEADING = '割り振る人';
export const MEMBERS_EMPTY = 'あみだを開いている人がいません';
export const selfName = (name: string): string => `${name}（自分）`;

export const HIDDEN_LABEL = '行き先を伏せる';
export const HIDDEN_HINT = '全部の列が選ばれるまで、どの列にどの行き先があるかは見えません';

export const START_BUTTON = '始める';

/** 始められない理由（始めるボタンの下に出す） */
export const BLOCK_TEXT = {
  'no-destinations': '行き先を 1 つ以上入れてください',
  'empty-name': '名前の無い行き先があります',
  'name-too-long': `行き先の名前は、後ろに付く数も入れて ${MAX_DESTINATION_LENGTH} 字までです`,
  'no-members': '割り振る人を 1 人以上選んでください',
  'too-few': `行き先と割り振る人は、多い方を ${MIN_LINES} 以上にしてください`,
  'too-many': `くじは ${MAX_LINES} 列までです。行き先か割り振る人を少なくしてください`,
} as const;

// ── テンプレート ─────────────────────────────────────────────
export const TEMPLATE_HEADING = 'テンプレート';
export const TEMPLATE_LEAD = '行き先の並びに名前を付けて、この端末に保存します';
export const TEMPLATE_NAME_LABEL = 'テンプレートの名前';
export const TEMPLATE_SAVE = '名前を付けて保存';
export const TEMPLATE_EMPTY = '保存したテンプレートはありません';
export const TEMPLATE_APPLY = '入れる';
export const TEMPLATE_OVERWRITE = '上書き';
export const TEMPLATE_DELETE = '消す';
export const templateApplyLabel = (name: string): string => `「${name}」を入れる`;
export const templateOverwriteLabel = (name: string): string => `「${name}」をいまの行き先で上書き`;
export const templateDeleteLabel = (name: string): string => `「${name}」を消す`;
export const TEMPLATE_LIST_LABEL = '保存したテンプレート';
export const TEMPLATE_STATUS = {
  saved: '保存しました',
  applied: '行き先に入れました',
  overwritten: '上書きしました',
  deleted: '消しました',
  invalid: 'テンプレートの名前と行き先を入れてください',
  full: `テンプレートは ${MAX_TEMPLATES} 件までです。消してから保存してください`,
  'name-taken': '同じ名前のテンプレートがあります。上書きを使ってください',
  unreadable: 'この端末の保存を読めません',
  'write-failed': '保存できませんでした',
} as const;

// ── 選ぶ ─────────────────────────────────────────────────────
export const PICKING_HEADING = 'くじを選ぶ';
export const PICKING_LEAD = '空いている列を押して選びます。自分の列をもう一度押すと外せます。全部の列が選ばれると開きます';
export const remainingText = (count: number): string => `あと ${count} 列選べます`;
export const VIEW_ONLY_TEXT = 'この回の割り振りに入っていないので、見るだけです';
export const startedByText = (seq: number, name: string): string => `${seq} 回目・${name} さんが始めました`;
export const HIDDEN_DESTINATION = '？';
export const FREE_LINE = 'あき';
export const LINES_LABEL = 'くじの列';
/** 列のボタンの読み上げ名（番目・持ち主・下の行き先） */
export const lineButtonLabel = (index: number, owner: string, destination: string): string => `${index} 列目・${owner}・行き先 ${destination}`;
export const FILL_BUTTON = 'のこりをランダムに決める';
export const RESET_BUTTON = 'やり直す';

// ── 開いた ───────────────────────────────────────────────────
export const REVEALED_HEADING = '結果';
export const TRACING_TEXT = 'たどっています…';
export const ladderLabel = (seq: number): string => `${seq} 回目のあみだくじ`;
export const RESULT_TABLE_LABEL = 'あみだくじの結果';
export const SWAP_COLUMN = '操作';
export const SWAP_BUTTON = '入れ替える';
export const swapButtonLabel = (destination: string): string => `「${destination}」のメンバーを入れ替える`;
export const SWAP_HINT = '「入れ替える」を 2 つ押すと、その 2 行のメンバーを入れ替えます。行をドラッグしても入れ替えられます。Esc で選んだ行を外します';
export const swapPickedText = (destination: string): string => `「${destination}」を選びました。入れ替える相手の行を選んでください`;
export const swapDoneText = (a: string, b: string): string => `「${a}」と「${b}」のメンバーを入れ替えました`;
export const SWAP_CLEARED = '選んだ行を外しました';

// ── 持ち出し（ダイス・うちわけの文言に揃える）──────────────────
export const COPY_BUTTON = 'Markdown でコピー';
export const COPY_DONE = 'コピーしました';
export const COPY_FAILED = 'コピーできませんでした。下の欄から選んでコピーしてください。';
export const COPY_MANUAL_FIELD = 'あみだくじの結果の Markdown';
export const CSV_BUTTON = 'CSV で保存';
export const CSV_DONE = '保存しました';
export const EXPORT_WAIT = 'たどり終わると持ち出せます';
