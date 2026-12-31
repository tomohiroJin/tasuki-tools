import { MAX_GUESTS, MAX_WHEEL } from '@tasuki/roulette-core';
import { MAX_GROUPS } from './regulars-rules';

/**
 * ルーレットの UI 文言のすべて（#94 spec §6.6）。
 *
 * **画面（`.tsx`）に日本語を直書きしない。** `tests/copy-fits-font-base.test.ts` が、ここにある
 * 文言（関数は仮の名前で呼んだ結果）だけを書体の常用の層（base）に当てて守っている。
 * 直書きした文言はその検査を素通りする。
 *
 * 使えない字がある（spec §2）: 「当たる」→「選ばれる」・「一巡」→「一周」・「名前を足す」→「名前を追加」・
 * 「候補」→「入る人」。「誰」は使わない（「誰」は 2026-12-08 に base 層へ足した。言葉はそのまま）。「以上」の「以」も外れる（「24 人まで」と書く）。
 */

export const PAGE_HEADING = '進行役ルーレット';
/** 舞台（操作の面）の見出し。目には出さず、領域の名前にする */
export const STAGE_HEADING = 'ルーレット';

// お題の添え書き（お題が無ければ出さない）
export const topicNoteText = (title: string): string => `お題「${title}」の進行役を決めます`;

// 主ボタン
export const SPIN_BUTTON = 'ルーレットを回す';
export const SPINNING_BUTTON = '回しています…';
export const SPIN_AGAIN_BUTTON = 'もう一度回す';

// 結果の札（表。円盤の指し針が差し出す 1 枚）。読み上げは一言が持つので札は aria-hidden
export const CARD_LABEL = '次の進行役';
export const CARD_SUFFIX = 'さん';

// 結果の一言（role="status"）
export const CAPTION_IDLE = '回すと、次の進行役が決まります';
export const spunByText = (name: string): string => `${name} さんが回しました`;
export const resultText = (name: string): string => `次の進行役は ${name} さんです`;
export const TOO_FEW_TEXT = '2 人から回せます';
/** 入る人が `MAX_WHEEL` を超えたとき（#458 E6）。回すボタンを押せなくし、一言をこれにする */
export const TOO_MANY_TEXT = `回せるのは ${MAX_WHEEL} 人までなので、チェックを外してください`;

// 脇: ルーレットに入る人
export const PEOPLE_HEADING = 'ルーレットに入る人';
export const SELF_SUFFIX = '（あなた）';
export const AWAY_MARK = '離席中';
/** 在室者と同じ名前のゲスト（入る人から外れている）の印 */
export const TWIN_MARK = '同じ名前の人がいます';
export const GUEST_HINT = 'ルームにいない人も、名前を追加すれば入れられます';
export const GUEST_ADD_BUTTON = '名前を追加';
export const GUEST_REMOVE_BUTTON = '名前を消す';
export const guestRemoveLabel = (name: string): string => `${name} の名前を消す`;

// 2 人以上を選ぶ（#401 spec §6.5。1 人のときは上の文言のまま）
/** 脇の「選ぶ人数」の切り替え */
export const PICK_COUNT_LABEL = '選ぶ人数';
export const pickCountOption = (k: number): string => `${k} 人`;
/** 組の札の見出し */
export const groupCardLabel = (k: number): string => `選ばれた ${k} 人`;
export const groupIdleText = (k: number): string => `回すと、${k} 人が決まります`;
/** 結果の一言（止まった順に並べる） */
export const groupResultText = (...names: string[]): string =>
  `選ばれたのは ${names.map((n) => `${n} さん`).join('、')}です`;
/** 入る人が選ぶ人数 + 1 に満たない */
export const tooFewForPickText = (k: number): string => `${k + 1} 人から回せます`;
export const groupTopicNoteText = (title: string, k: number): string => `お題「${title}」の ${k} 人を決めます`;

// 決め方（#401 順番に回す spec §5.2）
export const MODE_HEADING = '決め方';
export const MODE_ONCE = '1 回で決める';
export const MODE_ORDER = '順番に回す';
export const ONCE_NOTE = '1 回回して、選ぶ人数ぶんを決めます';
/** 順番に回すときの説明（決め方の面）と、回す前の一言 */
export const ORDER_NOTE = '選ばれた人から順に抜けていきます';
export const ORDER_BUTTON = '次の人を決める';
export const ORDER_LAST_BUTTON = '最後の 1 人';
export const ORDER_NEW_ROUND_BUTTON = '次の回を始める';
/** 札の見出し・脇の一覧の印 */
export const turnLabel = (n: number): string => `${n} 番`;
export const turnResultText = (n: number, name: string): string => `${n} 番は ${name} さんです`;
export const orderLastText = (name: string): string => `最後は ${name} さんです`;
export const ORDER_NOT_STARTED = 'まだ回していません';
export const orderProgressText = (done: number, left: number): string => `${done} 人済み・あと ${left} 人`;
export const ORDER_ALL_DONE = '全員の順番が決まりました';
export const ORDER_RESET_BUTTON = '最初からやり直す';

// 組に分ける（#940）。盤は回さず、入る人全員を組にする
export const MODE_GROUPS = '組に分ける';
export const GROUPS_NOTE = '入る人の全員を組に分けます。前回と同じ組だった人は、できるだけ分けます';
export const GROUP_SIZE_LABEL = '組の人数';
export const GROUP_COUNT_LABEL = 'グループの数';
export const groupSizeOption = (n: number): string => `${n} 人`;
export const groupCountOption = (n: number): string => `${n} 組`;
export const GROUPS_BUTTON = '全員を分ける';
export const GROUPS_AGAIN_BUTTON = 'もう一度分ける';
export const GROUPS_IDLE = '組に分けると、ここに出ます';
export const groupsTooFewText = (n: number): string => `${n} 人から分けられます`;
export const GROUPS_TOO_MANY_TEXT = `分けられるのは ${MAX_WHEEL} 人までなので、チェックを外してください`;
export const groupsDoneText = (k: number): string => `${k} 組に分けました`;
export const GROUPS_REPEATED = '前回も同じ組だった人がいます';
export const groupsSpunByText = (name: string): string => `${name} さんが分けました`;
export const groupHeading = (n: number): string => `${n} 組`;
export const groupSpokenText = (n: number, ...names: string[]): string =>
  `${n} 組は ${names.map((name) => `${name} さん`).join('、')}`;
export const GROUPS_LIST_LABEL = '分けた組';
export const groupsTopicNoteText = (title: string): string => `お題「${title}」の組を決めます`;
export const RESULT_MD_GROUPS = '組';

// 押して止める（#401 押して止める spec §4.1）
export const MODE_PRESS = '止めて決める';
/** 決め方の面の説明 */
export const PRESS_NOTE = '回っているルーレットを、押した瞬間に止めて決めます';
export const PRESS_IDLE = '止めたところの人に決まります';
export const PRESS_SPINNING = '止めると、指している人に決まります';
export const STOP_BUTTON = '止める';
export const pressStoppedText = (by: string): string => `${by} さんが止めました`;
export const PRESS_AUTO_TEXT = '止める人がいませんでした';
/** 止まった後の一言の読み上げにだけ足す（名前は札が出す） */
export const pressDecidedText = (name: string): string => `。${name} さんに決まりました`;

const MAX_GUESTS_TEXT = `名前は ${MAX_GUESTS} 人まで追加できます`;

// いつものメンツ（#458 画面案 §3）。数は定数から組む。「顔」「覚」「飛」などは base 層の外なので使わない（「超」は 2026-12-08 に足した。「多」はそれ以前から base 層にある。言葉はそのまま）
export const REGULARS_HEADING = 'いつものメンツ';
export const REGULARS_WHERE = 'この端末だけ';
export const REGULARS_EMPTY = 'よく入れる名前をまとめておくと、次から一度で入れられます';
export const REGULARS_NEW_BUTTON = '新しく作る';
export const REGULARS_FROM_PEOPLE_BUTTON = 'いまの人から作る';
/** 札の右 */
export const regularPickText = (n: number): string => `${n} 人を入れる`;
export const REGULARS_EDIT_BUTTON = '直す';
export const regularEditLabel = (name: string): string => `${name} を直す`;
export const REGULARS_CREATE_TITLE = 'メンツを作る';
export const regularEditTitle = (name: string): string => `「${name}」を直す`;
export const REGULARS_NAME_LABEL = 'メンツの名前';
export const REGULARS_PEOPLE_LEGEND = 'ルーレットにいる人';
export const REGULARS_MEMBERS_LABEL = 'ほかの名前（1 行に 1 人）';
export const regularsCountText = (n: number): string => `${n} / ${MAX_GUESTS} 人`;
export const REGULARS_SAVE_BUTTON = 'この端末に保存';
export const REGULARS_CANCEL_BUTTON = 'やめる';
export const REGULARS_DELETE_BUTTON = 'このメンツを消す';
export const REGULARS_DELETE_CONFIRM_BUTTON = '消す';
export const regularDeleteConfirmText = (name: string): string => `「${name}」をこの端末から消しますか`;

// 入れたときの知らせ（role="status"）。前半は同期サーバーの `TOO_MANY_GUESTS` と同じ文
export const addedText = (n: number): string => `${n} 人を入れました`;
export const skippedText = (n: number): string => `${n} 人はもう入っているので、とばしました`;
export const overflowText = (n: number): string => `${MAX_GUESTS_TEXT}。${n} 人は入りませんでした`;
/** 上限で入らなかった人の名前（知らせの末尾）。並べる区切りもここで持つ（書体の base 層の検査が文言をここで見るため） */
export const overflowNamesText = (...names: string[]): string => `（${names.join('、')}）`;
export const restoredText = (n: number): string => `${n} 人をルーレットに戻しました`;
export const blockedText = (n: number): string => `${n} 人はいま戻せません`;
export const ALL_PRESENT_TEXT = '全員もう入っています';
export const NONE_ADDED_OVERFLOW_TEXT = `${MAX_GUESTS_TEXT}。入れられませんでした`;
/** 入れた結果、入る人が `MAX_WHEEL` を超えたとき、知らせの末尾に足す */
export const tooManyInPoolText = (n: number): string => `入る人がいま ${n} 人です。${TOO_MANY_TEXT}`;
export const REGULARS_SAVED_TEXT = 'この端末に保存しました';
export const regularDeletedText = (name: string): string => `「${name}」を消しました`;

// 保存の検証エラー（role="alert"）
export const REGULARS_ERROR_NAME_EMPTY = 'メンツの名前を入れてください';
export const REGULARS_ERROR_NO_MEMBERS = '名前を 1 人から入れてください';
export const REGULARS_ERROR_TOO_MANY_MEMBERS = `1 組は ${MAX_GUESTS} 人までです`;
export const REGULARS_ERROR_NAME_TAKEN = '同じ名前のメンツがもうあります';
export const REGULARS_ERROR_BAD_NAME = '使えない名前があります';
export const REGULARS_ERROR_FULL = `メンツは ${MAX_GROUPS} 組まで保存できます`;
export const REGULARS_ERROR_UNREADABLE = '保存したメンツを読めないため、保存を止めました';
export const REGULARS_ERROR_WRITE_FAILED = 'この端末に書き込めませんでした';

// 結果のコピー（#676）。Markdown の見出し・項目名も、手で選ぶ欄の文言もここに置く（書体の base 層の検査が見る）
export const RESULT_COPY_BUTTON = '結果をコピー';
export const RESULT_COPY_DONE = 'コピーしました';
export const RESULT_COPY_FAILED = 'コピーできませんでした。下の欄から選んでコピーしてください。';
export const RESULT_COPY_MANUAL_FIELD = '手動コピー用の Markdown';
/** 結果の近くに置く、この端末の記録（#671）への道 */
export const HISTORY_LINK = 'この端末の記録を見る';
export const RESULT_MD_HEADING = '進行役ルーレットの結果';
export const RESULT_MD_MODE = '決め方';
export const RESULT_MD_PICKED = '選ばれた人';
export const RESULT_MD_ORDER = '順番';

// この端末の記録の画面（#671）。見出し・空の文言・消す操作
export const HISTORY_HEADING = 'この端末の記録';
export const HISTORY_WHERE = 'この端末だけ';
/** 端末の保存が使えない（書けない・読めない）とき、記録の画面と記録への道の近くに出す 1 行 */
export const HISTORY_UNAVAILABLE = 'この端末には記録を残せません';
export const HISTORY_BACK_HOME = '最初の画面へ戻る';
export const HISTORY_BACK_ROOM = 'ルームへ戻る';
export const HISTORY_EMPTY = 'まだ記録がありません。ルーレットで結果が出ると、ここに残ります';
export const historyCountNote = (n: number, max: number): string => `${n} 件（残せるのは ${max} 件まで）`;
/** 一覧の 1 行。日時・見出し */
export const historyItemText = (when: string, title: string): string => `${when} ${title}`;
export const HISTORY_OPEN_BUTTON = '開く';
export const HISTORY_CLOSE_BUTTON = '閉じる';
export const historyOpenLabel = (when: string): string => `${when} の記録を開く`;
export const HISTORY_COPY_BUTTON = 'Markdown でコピー';
export const HISTORY_COPY_DONE = 'コピーしました';
export const HISTORY_COPY_FAILED = 'コピーできませんでした。下の欄から選んでコピーしてください。';
export const HISTORY_MARKDOWN_FIELD = '記録の Markdown';
export const HISTORY_DELETE_BUTTON = 'この記録を消す';
export const HISTORY_DELETE_ALL_BUTTON = 'すべて消す';
export const HISTORY_DELETE_ALL_CONFIRM = 'この端末の記録をすべて消しますか。元には戻せません';
export const HISTORY_DELETE_ALL_NO = 'やめる';
export const HISTORY_DELETE_ALL_YES = 'すべて消す';
export const HISTORY_DELETE_FAILED = '消せませんでした。この端末に書き込めないか、保存を読めません';
/** 記録の見出し（一覧の 1 行・決め方と決まった人数） */
export const recordTitleText = (modeName: string, count: number): string => `${modeName}・${count} 人`;

// 最近のメンツ（#672）。回したときの名前の列と決め方を、この端末に 5 件まで残す
export const RECENT_HEADING = '前に使ったメンツ';
export const RECENT_EMPTY = '回すと、入れていた名前がここに残ります';
export const recentNamesText = (...names: string[]): string => names.join('、');
export const recentSettingText = (modeName: string, pickCount: number | null): string =>
  pickCount === null ? modeName : `${modeName}・${pickCount} 人`;
export const RECENT_RESTORE_BUTTON = '戻す';
export const RECENT_DELETE_BUTTON = '消す';
export const recentRestoreLabel = (names: string): string => `${names} を戻す`;
export const recentDeleteLabel = (names: string): string => `${names} を前に使ったメンツから消す`;
export const recentDeletedText = (names: string): string => `${names} を消しました`;
/** 順番に回す回の最中に戻したとき。決め方は変えられないので戻していない */
export const RECENT_MODE_KEPT_TEXT = '順番に回している間は、決め方を戻せません';
export const RECENT_DELETED_ALL_TEXT = '前に使ったメンツをすべて消しました';
export const RECENT_DELETE_ALL_BUTTON ='すべて消す';
export const RECENT_DELETE_ALL_CONFIRM = '前に使ったメンツをすべて消しますか';
export const RECENT_DELETE_ALL_NO = 'やめる';
export const RECENT_DELETE_ALL_YES = 'すべて消す';
export const RECENT_DELETE_FAILED = '消せませんでした。この端末に書き込めないか、保存を読めません';
