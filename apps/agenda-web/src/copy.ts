/**
 * 進行タイマーの UI 文言のすべて（#429）。
 *
 * **画面（`.tsx`）に日本語を直書きしない。** `tests/copy-fits-font-base.test.ts` が、ここにある
 * 文言（関数は仮の名前で呼んだ結果）だけを書体の常用の層（base）に当てて守っている。
 * 直書きした文言はその検査を素通りする。足す・変えるときは `outsideBase` で実測してから使う。
 */
import { MAX_ITEMS, MAX_PLANNED_STEPS, MAX_ROUNDS, MAX_TOTAL_SEC, MIN_ROUNDS, STEP_SEC_MAX, STEP_SEC_MIN } from '@tasuki/agenda-core';

export const PAGE_HEADING = '進行タイマー';

// 主の操作
export const START_BUTTON = '開始';
export const NEXT_BUTTON = '次へ';
export const PAUSE_BUTTON = '一時停止';
export const RESUME_BUTTON = '再開';
export const RESET_BUTTON = '最初から';

// 延長
export const EXTEND_LABEL = 'このステップに';
export const extendButton = (minutes: number): string => `+${minutes} 分`;

// 飛ばす
export const SKIP_BUTTON = 'スキップ';
export const UNSKIP_BUTTON = '戻す';

// 時間切れの振る舞い
export const ON_TIMEOUT_WAIT = '押すまで待つ';
export const ON_TIMEOUT_ADVANCE = '自動で次へ';

// 盤
export const OVERRUN_LABEL = 'オーバー';
export const PAUSED_LABEL = '一時停止中';
export const ON_PLAN_LABEL = '予定どおり';
export const driftText = (sign: '+' | '−', minutes: number): string => `予定より ${sign}${minutes} 分`;
export const projectedEndText = (clock: string): string => `${clock} に終了見込み`;
/** 盤の下の一行の前半（次のステップの名前は利用者の入力） */
export const nextStepText = (name: string): string => `次は ${name}`;
export const FOOTER_SEPARATOR = ' ・ ';
// 開始前の盤（中央の名前の段と押し巻きの段）
export const TODAY_PLAN_LABEL = '今日の進行';
export const stepCountShort = (count: number): string => `${count} ステップ`;
/** 盤では塊（`TODAY_PLAN_LABEL`・`stepCountShort`・回数 2 以上なら `roundsShort`）を別々に組み、語の中で折り返させない */
export const roundsShort = (rounds: number): string => `× ${rounds} 回`;
export const stepCountText = (count: number, rounds = 1): string =>
  rounds >= 2 ? `${TODAY_PLAN_LABEL} ${stepCountShort(count)} ${roundsShort(rounds)}` : `${TODAY_PLAN_LABEL} ${stepCountShort(count)}`;
export const NOT_STARTED_LABEL = '開始前';
// 読み上げの要約（盤の SVG と中央の文字は aria-hidden。同じ情報を文にする）
export const remainingSummary = (minutes: number): string => `残り ${minutes} 分`;
export const overrunSummary = (minutes: number): string => `オーバー ${minutes} 分`;
export const plannedSummary = (minutes: number): string => `予定 ${minutes} 分`;
export const FINISHED_LABEL = '終了';
export const SUMMARY_SEPARATOR = '、';

// 組む画面
export const ADD_STEP_BUTTON = 'ステップを追加';
export const MOVE_UP_BUTTON = '上へ';
export const MOVE_DOWN_BUTTON = '下へ';
export const MINUTES_UNIT = '分';
/** サンプルの一覧の行の見出し（行ごとに会の名前で区別する） */
export const sampleTitle = (label: string): string => `サンプル：${label}`;
export const SAMPLE_TITLE = sampleTitle('KPT のふりかえり');
/** 組む画面の小さな開閉のボタン。押したときだけサンプルの一覧を開く（いつでも選べる） */
export const SAMPLE_MENU_BUTTON = 'サンプルから選ぶ';
/** 下書きに中身があるときに選んだら、その場で確かめる（黙って消さない） */
export const SAMPLE_REPLACE_CONFIRM = 'いまの下書きを消して読み込みますか';
export const SAMPLE_REPLACE_YES = '消して読み込む';
export const SAMPLE_REPLACE_NO = 'やめる';
/** 下書きをまとめて空に戻す（#667）。ルームのシナリオは変えない。中身があって取り戻せないときだけ確かめる */
export const CLEAR_DRAFT_BUTTON = '下書きを空にする';
export const CLEAR_DRAFT_CONFIRM = 'いまの下書きを空にしますか';
export const CLEAR_DRAFT_YES = '空にする';
export const CLEAR_DRAFT_NO = 'やめる';
export const SAVE_LOCAL_BUTTON = 'この端末に保存';
export const LOAD_TO_ROOM_BUTTON = 'ルームに読み込む';
export const SCENARIO_CHANGED_NOTE = 'シナリオが変わりました';
export const LOAD_FIRST_TEXT = 'ルームに読み込んでから開始できます';
export const BACK_TO_ROOM_SCENARIO_BUTTON = 'ルームのシナリオに戻す';
export const SCENARIO_TITLE_LABEL = '会の名前';
/** 行の部品の読み上げの名前（行の番号で区別する） */
export const stepNameLabel = (n: number): string => `ステップ ${n} の名前`;
export const stepMinutesLabel = (n: number): string => `ステップ ${n} の分`;
export const stepMinusLabel = (n: number): string => `ステップ ${n} を 1 分へらす`;
export const stepPlusLabel = (n: number): string => `ステップ ${n} を 1 分ふやす`;
export const stepTimeoutLabel = (n: number): string => `ステップ ${n} の時間切れ`;
export const stepMoveUpLabel = (n: number): string => `ステップ ${n} を上へ`;
export const stepMoveDownLabel = (n: number): string => `ステップ ${n} を下へ`;
export const stepRemoveLabel = (n: number): string => `ステップ ${n} を消す`;
export const REMOVE_BUTTON = '消す';
/** サンプルの札・保存済みの行の添え書き */
export const scenarioDetail = (steps: number, minutes: number, rounds: number): string =>
  rounds >= 2 ? `${steps} ステップ × ${rounds} 回・全部で ${minutes} 分` : `${steps} ステップ・${minutes} 分`;
export const MAX_STEPS_NOTE = `ステップは ${MAX_ITEMS} までです`;
// 「ルームに読み込む」を押せない理由（最初の 1 つだけ出す）
export const NEED_STEP_TEXT = 'ステップを追加してください';
export const TITLE_CONTROL_TEXT = '会の名前に改行やタブは使えません';
export const stepNameBlankText = (n: number): string => `ステップ ${n} の名前が空です`;
export const stepNameControlText = (n: number): string => `ステップ ${n} の名前に改行やタブは使えません`;
export const stepMinutesRangeText = (n: number): string =>
  `ステップ ${n} の分は ${STEP_SEC_MIN / 60}〜${STEP_SEC_MAX / 60} で入れてください`;
export const totalTooLongText = (minutes: number): string => `合計は ${MAX_TOTAL_SEC / 60} 分までです（いま ${minutes} 分）`;
// くりかえし（回数）
export const ROUNDS_LABEL = 'くりかえし';
export const SAMPLE_REPEAT_LABEL = 'サンプルのくりかえし';
export const ROUNDS_UNIT = '回';
export const roundsMinusLabel = `${ROUNDS_LABEL}を 1 回へらす`;
export const roundsPlusLabel = `${ROUNDS_LABEL}を 1 回ふやす`;
/** 盤の中央の回の札（例「2 / 6 回」）。回数 2 以上の進行中・一時停止中だけ出す */
export const roundBadgeText = (cur: number, total: number): string => `${cur} / ${total} ${ROUNDS_UNIT}`;
/** 進行表・終了の一覧の回の見出し（例「2 回」） */
export const roundHeading = (n: number): string => `${n} ${ROUNDS_UNIT}`;
export const roundsRangeText = (): string => `くりかえしは ${MIN_ROUNDS}〜${MAX_ROUNDS} 回で入れてください`;
/** ステップを足せないのが 60 の上限のとき */
export const MAX_PLANNED_NOTE = `ステップ × くりかえしは ${MAX_PLANNED_STEPS} までです`;
export const plannedStepsTooManyText = (count: number): string =>
  `ステップ × 回数は ${MAX_PLANNED_STEPS} までです（いま ${count}）`;
/** 合計の行の意味の塊（例「1 回あたり 8 分」「× 6 回」「＝ 全部で 48 分」。画面は塊を折り返さず、塊の間でだけ折る） */
export const perRoundSummaryParts = (perRoundMin: number, rounds: number, totalMin: number): string[] => [
  `1 回あたり ${perRoundMin} 分`,
  `× ${rounds} 回`,
  `＝ 全部で ${totalMin} 分`,
];
// お題の一覧から時間割を作る（#423）。題そのものは利用者の入力
export const importOpenButton = (count: number): string => `お題の一覧から足す（${count} 件）`;
export const IMPORT_ALL_ADDED = 'お題の一覧はすべて足しました';
export const IMPORT_LIST_LABEL = '足すお題';
/** 中で送れる並びの窓の名前 */
export const IMPORT_WINDOW_LABEL = 'お題の一覧';
/** 場に出したことがある話題の印（お題の画面と同じ語） */
export const LIST_RAISED_MARK = '出した';
export const LIST_ADDED_MARK = '足した';
export const IMPORT_EACH_LABEL = '1 件';
export const IMPORT_MINUTES_LABEL = '1 件の分';
export const IMPORT_MINUS_LABEL = '1 件を 1 分へらす';
export const IMPORT_PLUS_LABEL = '1 件を 1 分ふやす';
/** 分が読めないときは合計を言わない */
export const importAddButton = (count: number, total: number | null): string =>
  total === null ? `${count} 件を足す` : `${count} 件（${total} 分）を足す`;
export const importAddedStatus = (count: number): string => `${count} 件を足しました`;
export const importUndoButton = (count: number): string => `足した ${count} 件を消す`;
export const importRemovedStatus = (count: number): string => `${count} 件を消しました`;
export const IMPORT_BLOCKED_ITEMS = `ステップは ${MAX_ITEMS} までです。ステップを消すと足せます`;
export const IMPORT_BLOCKED_PLANNED = `ステップ × くりかえしは ${MAX_PLANNED_STEPS} までです。ステップを消すか、くりかえしをへらすと足せます`;
export const IMPORT_BLOCKED_TOTAL = `合計は ${MAX_TOTAL_SEC / 60} 分までです。1 件の分かステップをへらすと足せます`;
export const IMPORT_BLOCKED_TOTAL_ROUNDS = `合計は ${MAX_TOTAL_SEC / 60} 分までです。1 件の分かステップ、くりかえしをへらすと足せます`;
/** 合計超過は、くりかえしが 2 回以上ならくりかえしをへらす手もある */
export const importBlockText = (block: 'items' | 'planned' | 'total', rounds: number): string =>
  ({ items: IMPORT_BLOCKED_ITEMS, planned: IMPORT_BLOCKED_PLANNED, total: rounds >= 2 ? IMPORT_BLOCKED_TOTAL_ROUNDS : IMPORT_BLOCKED_TOTAL })[block];
export const importMinutesRangeText = (): string => `1 件の分は ${STEP_SEC_MIN / 60}〜${STEP_SEC_MAX / 60} で入れてください`;

// 端末への保存
export const SAVED_HEADING = '保存済み';
export const SAVE_NAME_LABEL = '保存する名前';
export const SAVED_DONE = '保存しました';
export const savedRemoveLabel = (name: string): string => `${name} を消す`;
export const SAVE_FAILED_INVALID = '保存できません（名前とステップを見直してください）';
export const SAVE_FAILED_UNREADABLE = '保存済みの一覧を読めないため、保存を止めました';
export const SAVE_FAILED_WRITE = 'この端末に書き込めませんでした';

// 確認
export const RESET_CONFIRM_TEXT = '最初からやり直しますか';
export const RESET_CONFIRM_YES = 'やり直す';
export const RESET_CONFIRM_NO = 'やめる';

// 進める画面
export const STEP_LIST_HEADING = '進行表';
export const DONE_MARK = '済';
export const NOW_MARK = 'いま';
/** 進行表の行の分（延長があれば「7 分 + 3」と添える） */
export const minutesText = (minutes: number): string => `${minutes} 分`;
export const extensionSuffix = (minutes: number): string => ` + ${minutes}`;
/** 盤の下の添え書き（spec §7.2「予定 7 分 + 3 分」） */
export const extensionNote = (planned: number, extension: number): string => `予定 ${planned} 分 + ${extension} 分`;
/** 回数 2 以上では回を前に付ける（例「3 回のステップ 1 をスキップ」）。回数 1 は `round` を渡さない */
export const skipStepLabel = (n: number, round?: number): string =>
  `${round === undefined ? '' : `${round} 回の`}ステップ ${n} をスキップ`;
/** 1 ステップの回（朝会）では行が回そのもの（例「3 回をスキップ」） */
export const skipRoundLabel = (round: number): string => `${round} ${ROUNDS_UNIT}をスキップ`;
export const unskipRoundLabel = (round: number): string => `${round} ${ROUNDS_UNIT}を戻す`;
export const unskipStepLabel = (n: number, round?: number): string =>
  `${round === undefined ? '' : `${round} 回の`}ステップ ${n} を戻す`;

// 映す表示（spec §7.5）
export const PROJECT_BUTTON = '映す表示';
export const PROJECT_EXIT_BUTTON = '手元の表示に戻る';
// ← は「前へ」（進んだ直後は取り消し・それ以外はひとつ前の済んだステップへ）。Esc は「閉じる」と語を分け、← の「前へ」と紛れさせない。
// 操作帯は 768px で 1 行に収める必要がある（長い文だと 2 行に折れ、帯の高さが 32px 増えて縦のスクロールが出た・#771 の 3 切れ目）
export const PROJECT_KEYS_HINT = '← 前へ・→ 次へ・Space 一時停止・Esc 閉じる';
/** 映す表示の知らせの横に添える、取り消しのキーの案内（映す表示にはボタンを置かず、文で言う） */
export const PROJECT_UNDO_HINT = '← で取り消し';
export const DRIFT_LABEL = '予定より';
export const NEXT_STEP_LABEL = '次';
export const PROJECTED_END_LABEL = '終了見込み';
/** 映す表示の右の列の押し巻き（見出し「予定より」の下に大きく） */
export const driftShortText = (sign: '+' | '−', minutes: number): string => `${sign}${minutes} 分`;

// 読み上げ（aria-live。spec §7.7 の 4 種と終了だけ）
export const announceStep = (name: string): string => `いまのステップは ${name}`;
export const TIMEOUT_ANNOUNCE = '時間切れです';
export const PAUSED_ANNOUNCE = '一時停止しました';
export const RESUMED_ANNOUNCE = '再開しました';
export const FINISHED_ANNOUNCE = '終了しました';
/** 盤の要約をいつでも聞くボタン（spec §7.7。押すと要約を読み上げの領域へ流す） */
export const SPEAK_SUMMARY_BUTTON = '読み上げ';

// 終了
export const SPENT_LABEL = 'かかった時間';
export const PLANNED_LABEL = '予定';
export const SUMMARY_STEP_LABEL = 'ステップ';
/** 延長の列（「延長」の字はいまは base 層にある。2026-12-08 に足した。言葉はそのまま） */
export const SUMMARY_EXTENSION_LABEL = '追加';
export const extensionCell = (minutes: number): string => `+${minutes} 分`;
export const SUMMARY_TOTAL_LABEL = '合計';
/** 終了の一覧を Markdown でコピーする（#676）。失敗したら同じ文を手で選べる欄に出す */
export const SUMMARY_COPY_BUTTON = 'Markdown でコピー';
export const SUMMARY_COPY_DONE = 'コピーしました';
export const SUMMARY_COPY_FAILED = 'コピーできませんでした。下の欄から選んでコピーしてください。';
export const SUMMARY_COPY_MANUAL_FIELD = '手動コピー用の Markdown';

// この端末の記録（#671）。終了の一覧を端末に残し、後日見る
export const RECORDS_HEADING = 'この端末の記録';
export const RECORDS_LINK = 'この端末の記録を見る';
export const RECORDS_UNTITLED = '名前なし';
export const RECORDS_DEVICE_NOTE = '終了の一覧は、この端末にだけ残ります。';
export const recordsCountNote = (count: number, max: number): string => `${count} 件（最大 ${max} 件。あふれると前のものから消えます）`;
export const RECORDS_EMPTY = 'まだ記録はありません。進行が終わると、ここに残ります。';
export const RECORDS_OPEN_BUTTON = '開く';
export const RECORDS_CLOSE_BUTTON = '閉じる';
export const recordsOpenLabel = (when: string, title: string): string => `${when} ${title} を開く`;
export const RECORDS_DELETE_BUTTON = '消す';
/** 開いている行の「閉じる」・「消す」の読み上げの名前（どの記録の操作か分かるよう、日時と見出しを含める） */
export const recordsCloseLabel = (when: string, title: string): string => `${when} ${title} を閉じる`;
export const recordsDeleteLabel = (when: string, title: string): string => `${when} ${title} を消す`;
export const RECORDS_DELETE_ALL_BUTTON = 'すべて消す';
export const RECORDS_DELETE_ALL_CONFIRM = 'この端末の記録をすべて消しますか';
export const RECORDS_DELETE_ALL_YES = 'すべて消す';
export const RECORDS_DELETE_ALL_NO = 'やめる';
/** 端末の保存が使えない（書けない・読めない）。記録の画面と、終了の一覧の「記録を見る」の道の近くに出す */
export const RECORDS_UNAVAILABLE = 'この端末には記録を残せません';
export const RECORDS_FAILED_UNREADABLE = '記録を読めないため、残すことと消すことを止めました';
export const RECORDS_FAILED_WRITE = 'この端末に書き込めませんでした';
export const RECORDS_BACK_ROOM = 'ルームへ戻る';
export const RECORDS_BACK_HOME = '最初の画面へ戻る';
export const RECORD_SOURCE_FIELD = 'Markdown の中身';

// 最近使ったシナリオ（#672）。進行を始めた中身を覚え、組む画面から下書きへ戻す
export const RECENT_HEADING = '前に使ったシナリオ';
export const RECENT_RESTORE_BUTTON = '戻す';
export const recentRestoreLabel = (name: string): string => `${name} を下書きに戻す`;
export const recentRemoveLabel = (name: string): string => `${name} を前に使った一覧から消す`;
export const RECENT_NOTE = '進行を始めたときに、この端末だけに残ります。';
export const RECENT_FAILED = '前に使った一覧を直せませんでした';
/** 「戻す」で、いまの下書きを置き換えるとき（サンプルの置き換えと同じ作り） */
export const RECENT_REPLACE_CONFIRM = 'いまの下書きを消して戻しますか';
export const RECENT_REPLACE_YES = '消して戻す';
export const RECENT_REPLACE_NO = 'やめる';
export const RECENT_DELETE_ALL_BUTTON = 'すべて消す';
export const RECENT_DELETE_ALL_CONFIRM = '前に使った一覧をすべて消しますか';
export const RECENT_DELETE_ALL_YES = 'すべて消す';
export const RECENT_DELETE_ALL_NO = 'やめる';
/** 消した後の知らせ（フォーカスの行き先が変わるので、読み上げに伝える） */
export const RECENT_REMOVED_NOTE = '前に使った一覧から消しました';
export const RECENT_CLEARED_NOTE = '前に使った一覧をすべて消しました';

// 音
export const SOUND_ON = '音あり';
export const SOUND_OFF = '音なし';
/** 「音あり」を覚えているが、開き直して解錠されていない（押すと 1 回で有効になる） */
export const SOUND_LOCKED = '音を有効に';

// 組む画面の「時間切れの音」の欄（#669）
export const SOUND_SETTINGS_HEADING = '時間切れの音';
export const CHIME_LABEL = '音の種類';
export const PREVIEW_CHIME_BUTTON = '試しに鳴らす';

/** 操作の失敗の一言を閉じる */
export const CLOSE_BUTTON = '閉じる';

/** 下書きを読み込めない理由が決まらないときの既定（同期の失敗の文は web-kit の `TOOL_ROOM_SYNC_TEXT`） */
export const DEFAULT_ERROR_TEXT = '操作を完了できませんでした';

// 直前の進みの取り消し（#771）。次へ（自動で次へ・終了を含む）の直後の短い間だけ、全員の画面に出す
export const UNDO_BUTTON = '取り消す';
export const ADVANCED_NOTICE = '次のステップへ進みました';
export const FINISHED_NOTICE = '終了しました';
/** 取り消したあとの知らせ（画面に数秒）と読み上げ（前のステップの名前の前に言う） */
export const UNDONE_NOTICE = '取り消しました';
export const UNDONE_ANNOUNCE = '取り消しました';

// 済んだステップへ戻る（#771 の 2 切れ目）。進行表（終了後は一覧）の済んだ行に置く
export const BACK_BUTTON = 'ここに戻る';
export const backStepLabel = (n: number, round?: number): string => `${round === undefined ? '' : `${round} 回の`}ステップ ${n} に戻る`;
/** 1 ステップの回（朝会）では行が回そのもの（例「3 回に戻る」） */
export const backRoundLabel = (round: number): string => `${round} ${ROUNDS_UNIT}に戻る`;
/** 終了の一覧の行のボタンの読み上げ名（一覧にはステップの番号が無いので名前で言う。名前は利用者の入力） */
export const backRowLabel = (name: string): string => `${name} に戻る`;
/** 確認の文。ステップの名前は利用者の入力 */
export const backConfirmText = (name: string): string => `${name} に戻りますか。後ろのステップの所要は消えます`;
export const BACK_CONFIRM_YES = '戻る';
export const BACK_CONFIRM_NO = 'やめる';
/** 戻ったあとの知らせ（画面に数秒）と読み上げ */
export const backedNotice = (name: string): string => `${name} に戻りました`;

// 「あとで話す」置き場（#942）。置いた字そのものは利用者の入力
export const PARKING_HEADING = 'あとで話す';
export const parkingToggle = (count: number): string => `${PARKING_HEADING}（${count} 件）`;
export const PARKING_INPUT_LABEL = 'あとで話すことを書く';
export const PARKING_ADD_BUTTON = '置く';
export const PARKING_EMPTY = '話がそれたら、ここに置いて先へ進めます。';
/** 行の「消す」の読み上げの名前（どれを消すか分かるように字を含める） */
export const parkingRemoveLabel = (text: string): string => `${text} を消す`;
export const PARKING_REMOVE_CONFIRM = '消しますか';
export const PARKING_REMOVE_NO = 'やめる';
export const PARKING_COPY_BUTTON = '一覧をコピー';
export const PARKING_COPY_MANUAL_FIELD = '手動コピー用の Markdown';
export const PARKING_PLACED_ANNOUNCE = '置きました';
/** 切れている間に送って、入り直した盤に無かった時の理由 */
export const PARKING_NOT_PLACED = '置けませんでした。もう一度置いてください';
/** 返事が来ないまま待ちを打ち切った時の理由 */
export const PARKING_UNCONFIRMED = '置けたか確かめられません。一覧を見てください';
export const parkingAddedAnnounce = (text: string): string => `${PARKING_HEADING}に足されました。${text}`;
