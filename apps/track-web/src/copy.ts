/**
 * うちわけの UI 文言のすべて（#476）。
 *
 * **画面（`.tsx`）に日本語を直書きしない。** `tests/copy-fits-font-base.test.ts` が、ここにある
 * 文言（関数は仮の値で呼んだ結果）を書体の常用の層（base）に当てて守る。
 * 利用者が入れる作業名は判定の外。上限の数は `@tasuki/track-core` の定数から組む（直書きしない）。
 */

export const PAGE_HEADING = 'うちわけ';

// 名前（作業名の代わりに出す語）
export const UNNAMED_NAME = '（名前なし）';
export const BREAK_NAME = '休憩';
export const KIND_WORK = '作業';
export const KIND_BREAK = '休憩';

// いまやっていること
export const NOW_HEADING = 'いまやっていること';
export const NOW_IDLE = '計測していません';
export const INTRO_TEXT = '作業を切り替えるたびに押します。終わったら Markdown で持ち帰れます。ルームを閉じると記録は消えます。';
export const ELAPSED_LABEL = '経過';
export const STOP_BUTTON = '止める';
export const BREAK_BUTTON = '休憩にする';

// 取り消し
export const UNDO_BUTTON = '取り消す';
export const UNDO_NOTE_START = '切り替えました。';
export const UNDO_NOTE_STOP = '止めました。';
export const UNDO_NOTE_CLEAR = '記録を消しました。';
export const UNDO_NOTE_AWAY = '離れていた間を休憩にしました。';
export const undoRemaining = (seconds: number): string => `残り ${seconds} 秒`;

// 切り替える
export const SWITCH_HEADING = '切り替える';
export const LABEL_FIELD = '作業名';
export const LABEL_PLACEHOLDER = '空のままでも始められます';
export const SWITCH_BUTTON = '切り替える';
export const START_BUTTON = '開始';
export const BACK_FIELD = 'いつから';
export const BACK_NOW = 'いまから';
export const backOption = (minutes: number): string => `${minutes} 分前から`;
export const CANDIDATES_LABEL = '候補';
export const CANDIDATES_HINT = '数字キーでも切り替えられます。S で止める、C で直前の作業へ戻る。';
export const TOPIC_MARK = 'お題';
export const pinLabel = (label: string): string => `「${label}」を定番に固定する`;

// ここまでのうちわけ
export const TOTALS_HEADING = 'ここまでのうちわけ';
export const TOTALS_EMPTY = 'まだ記録がありません。';
export const COLUMN_NAME = '作業';
export const COLUMN_TIME = '時間';
export const COLUMN_RATIO = '割合';
export const WORK_TOTAL = '作業の合計';
export const GRAND_TOTAL = '全体';
export const percentText = (percent: number): string => `${percent}%`;

// 時系列
export const TIMELINE_HEADING = '時系列';
export const TIMELINE_EMPTY = '区切りはまだありません。';
export const RUNNING_MARK = '計測中';
export const AUTO_CLOSED_MARK = '自動で停止';
export const unnamedPrompt = (count: number): string => `名前のない区切りが ${count} 件あります。「直す」から名前を付けられます。`;
export const EDIT_BUTTON = '直す';
export const EDIT_CLOSE_BUTTON = '閉じる';
export const editLabel = (range: string, name: string): string => `${range} ${name} を直す`;

// 直す
export const EDIT_NAME_FIELD = '作業名';
export const EDIT_KIND_FIELD = '種類';
export const EDIT_APPLY_BUTTON = '名前と種類を変える';
export const EDGE_START = '始まり';
export const EDGE_END = '終わり';
export const stepText = (sign: string, minutes: number): string => `${sign}${minutes} 分`;
export const stepLabel = (edge: string, step: string): string => `${edge}を ${step}`;
export const edgeTimeLabel = (edge: string): string => `${edge}の時刻`;
export const EDGE_SET_BUTTON = 'この時刻にする';
export const EDGE_OUT_OF_RANGE = 'この時刻へは動かせません。';
export const SPLIT_HEADING = '途中で分ける';
export const SPLIT_TIME_FIELD = '分ける時刻';
export const SPLIT_NAME_FIELD = '後半の作業名';
export const SPLIT_BUTTON = 'ここで分ける';
export const SPLIT_OUT_OF_RANGE = 'この区切りの中の時刻を入れてください。';
export const REMOVE_BUTTON = '消す';

// 抜けを足す
export const INSERT_BUTTON = '抜けを足す';
export const INSERT_HEADING = '抜けていた時間を足す';
export const INSERT_NOTE = '重なる区切りは、足した区切りで上書きします。';
export const INSERT_START_FIELD = '始まり';
export const INSERT_MODE_FIELD = '時間の指定';
export const INSERT_MODE_END = '始まりと終わり';
export const INSERT_MODE_LENGTH = '始まりと長さ';
export const INSERT_END_FIELD = '終わり';
export const INSERT_LENGTH_FIELD = '長さ（分）';
export const INSERT_SUBMIT = '足す';
export const INSERT_CANCEL = 'やめる';
export const INSERT_ERROR_TIME = '時刻を入れてください。';
export const INSERT_ERROR_LENGTH = '長さは 1 分以上の整数で入れてください。';
export const INSERT_ERROR_ORDER = '終わりは始まりより後にしてください。';
export const INSERT_ERROR_FUTURE = 'いまより先の時間は足せません。';
/** 押す前に欄の中へ出す、読み取った範囲と長さ（抜けを足す欄と、始まり・終わりを合わせる欄で共通。読み上げの対象にしない）。前日に読んだ端に添える */
export const INSERT_PREVIEW_YESTERDAY = '前日';
export const insertPreviewEdgeText = (clock: string, yesterday: boolean): string => (yesterday ? `${INSERT_PREVIEW_YESTERDAY} ${clock}` : clock);
export const insertPreviewText = (startText: string, endText: string, lengthText: string): string => `読み取った時間 ${startText} から ${endText}（長さ ${lengthText}）`;
/** 前日として読み替えた時刻があるときに、誤りの文の前へ添える */
export const INSERT_YESTERDAY_NOTE = '前日の時刻として読みました。';

// 持ち帰り
export const COPY_BUTTON = 'Markdown でコピー';
export const COPY_DONE = 'コピーしました';
export const COPY_FAILED = 'コピーできませんでした。下の欄から選んでコピーしてください。';
export const COPY_MANUAL_FIELD = 'うちわけの Markdown';
export const CLEAR_BUTTON = '記録を消す';
export const CLEAR_CONFIRM_TEXT = '全員の画面から記録を消しますか';
export const CLEAR_CONFIRM_YES = '消す';
export const CLEAR_CONFIRM_NO = 'やめる';

// 端末に残す・CSV（第 2 段 B）
export const SAVE_BUTTON = 'この端末に残す';
export const CSV_BUTTON = 'CSV で保存';
export const SAVE_NOTE =
  'この端末のブラウザにだけ残ります。ほかの人には見えません。ブラウザのデータを消すと消えます。Safari では、しばらく開かないと消えることがあります。';
export const saveFullNote = (max: number): string => `残せるのは ${max} 件までです。残すと、最初に残した 1 件が消えます。`;
export const SAVE_DONE = 'この端末に残しました';
export const SAVE_FAILED = 'この端末に残せませんでした';
export const SAVED_LINK = 'この端末の記録';
/** リンクの読み上げの名前。新しいタブで開くことを伝える（見える文言は SAVED_LINK のまま） */
export const SAVED_LINK_LABEL = `${SAVED_LINK}（新しいタブで開きます）`;

// この端末の記録（第 2 段 B5）
export const SAVED_HEADING = 'この端末の記録';
export const SAVED_BACK_ROOM = 'ルームへ戻る';
export const SAVED_BACK_HOME = '最初の画面へ戻る';
export const SAVED_LOADING = '読み込んでいます';
export const SAVED_LOAD_FAILED = 'この端末の記録を読めませんでした';
export const SAVED_DELETE_FAILED = 'この端末の記録を消せませんでした';
export const SAVED_EMPTY = 'まだ残した記録はありません。ルームの画面の「この端末に残す」で残せます。';
export const savedCountNote = (count: number, max: number): string => `${count} 件（残せるのは ${max} 件まで）`;
export const savedItemText = (when: string, total: string, count: number): string => `${when} 全体 ${total} 作業名 ${count} 件`;
export const SAVED_OPEN_BUTTON = '開く';
export const SAVED_CLOSE_BUTTON = '閉じる';
export const savedOpenLabel = (when: string): string => `${when} の記録を開く`;
export const SAVED_DELETE_BUTTON = 'この記録を消す';
export const SAVED_DELETE_ALL_BUTTON = '全部消す';
export const SAVED_DELETE_ALL_CONFIRM = 'この端末に残した記録をすべて消しますか。元には戻せません';
export const SAVED_DELETE_ALL_YES = '全部消す';
export const SAVED_DELETE_ALL_NO = 'やめる';

// 知らせ
export const resumeOfferText = (name: string, clock: string): string => `全員が離れたので「${name}」を ${clock} で止めました。`;
export const RESUME_BUTTON = '再開する';
export const DISMISS_BUTTON = 'このまま';
export const longRunningText = (name: string, minutes: number): string =>
  `「${name}」が ${minutes} 分続いています。切り替え忘れではありませんか`;

// 離れていたとき（FR-27。戻ってきた本人の画面にだけ出す）
export const awayPromptText = (minutes: number): string => `${minutes} 分ほど離れていました。計測は続いています。`;
export const AWAY_KEEP_BUTTON = 'そのまま残す';
export const AWAY_CUT_BUTTON = '離れた時刻で切る';
export const AWAY_BREAK_BUTTON = 'その間を休憩にする';

// 通知（既定は切。押したときにだけ許可を求める。通知の文に作業名を出さない）
export const NOTIFY_BUTTON = '長く続いたら通知する';
/** ボタンの中に目で見せる入・切の字（#720）。状態は `aria-pressed` が読み上げに伝えるので、ボタンの名前には入れない */
export const NOTIFY_STATE_ON = '入';
export const NOTIFY_STATE_OFF = '切';
/**
 * 入の間だけ出す、通知が出る条件（#720）。休憩が長く続いても通知するので「作業や休憩」。
 * 通知は**知らせが出る瞬間**（その分数に達したとき）にタブが裏なら 1 回だけ出る（`hooks/use-long-running-notify.ts`）。
 * 「続いていて見ていないとき」と書くと、達した後に裏へ回したときも出ると読めるので、「達したとき」と書く
 */
export const notifyConditionText = (minutes: number): string =>
  `同じ作業や休憩が ${minutes} 分に達したとき、このタブを見ていなければ通知します。`;
export const NOTIFY_DENIED_TEXT = '通知が許可されませんでした。ブラウザの設定で許可すると使えます。';
export const NOTIFY_UNAVAILABLE_TEXT = 'この端末では通知を使えません。';
export const longRunningBreakNotifyTitle = (minutes: number): string => `休憩が ${minutes} 分続いています`;
export const longRunningNotifyTitle = (minutes: number): string => `同じ作業が ${minutes} 分続いています`;
export const LONG_RUNNING_NOTIFY_BODY = '切り替え忘れではありませんか';

// 読み上げ（切り替え・停止・自動の停止のときだけ差し替える）
export const announceStarted = (name: string): string => `${name} を計測しています`;
export const ANNOUNCE_STOPPED = '計測を止めました';
export const ANNOUNCE_AUTO_STOPPED = '全員が離れたので、計測を自動で止めました';

// タブの題
export const tabTitle = (name: string, duration: string): string => `${name} ${duration}｜${PAGE_HEADING}`;

// 画面の下の 1 行
export const FOOTNOTE = 'この記録はルームの全員に見えます。ルームを閉じると消えます。';

// 操作の失敗・接続
export const CLOSE_BUTTON = '閉じる';
export const DEFAULT_ERROR_TEXT = '操作を完了できませんでした';
export const RETRY_WAITING_TEXT = '参加を待っています。自動で入り直しています…';
export const RETRY_EXHAUSTED_TEXT = '参加できません。時間をおいてから再読込してください';

// 見せ方（映す画面・ミニ表示。#476 第 2 段）
export const VIEW_TOOLS_HEADING = '見せ方';
export const DISPLAY_LINK = '映す画面を開く';
export const DISPLAY_NOTE = '大きな画面に映します。読むだけで、操作は手元で行います。';
export const MINI_OPEN_BUTTON = 'ミニ表示で出す';
export const MINI_CLOSE_BUTTON = 'ミニ表示を閉じる';
export const MINI_RESUME_BUTTON = '直前を再開';
export const bandSummary = (from: string, to: string, works: number, breaks: number): string => `${from} から ${to} まで。作業 ${works} 件、休憩 ${breaks} 件。`;
export const DISPLAY_NEEDS_JOIN = 'この画面を映すには、先にこの端末でルームに入ってください。';
export const DISPLAY_JOIN_LINK = 'ルームに入る';
export const MINI_OFFLINE = '接続が切れています';
