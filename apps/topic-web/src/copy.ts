/**
 * お題ツールの UI 文言のすべて（#91）。
 *
 * **画面（`.tsx`）に日本語を直書きしない。** `tests/copy-fits-font-base.test.ts` が、ここにある
 * 文言だけを書体の常用の層（base）に当てて守っている。直書きした文言はその検査を素通りする。
 *
 * spec の「掲げる」「本文」は base 層に無い字（掲・本。「文」は 2026-12-08 に足した）を含むので、画面では
 * 「場に出す」「説明」と言う（計画「実測で spec から外したこと」・spec §10）。
 */
import type { Category, Difficulty } from '@tasuki/topic-core';

export const PAGE_HEADING = 'お題';

// 読む面（region）の名前。タブ（場のお題・下書き）のどちらを見ていても当たる名前にする（#316 最終レビュー M2）
export const READER_HEADING = 'お題';
/** 持ち帰りに入れる Markdown の見出し（#741）。貼った先で 2 段目の見出しになる */
export const TOPIC_MD_HEADING = 'お題';
export const EMPTY_TEXT = 'お題はまだありません。書くか、一覧から出してください。';
export const CLEAR_BUTTON = '場から下げる';
// 読む面（#316）。右の札に 2 つのタブを持つ。書き始めると下書きへ切り替わる
export const READER_TABS_LABEL = '読む面の切り替え';
export const TAB_CURRENT = '場のお題';
export const TAB_DRAFT = '下書き';
export const DRAFT_STAMP = 'まだ場に出していません';
/** 札の下端（下書きのタブ）の添え書き。下書きの出す先が同じルームのほかの道具にも及ぶことを伝える */
export const DRAFT_FOOT_NOTE = '場に出すと、同じルームのほかの道具にも表示されます';
export const READ_MORE = '続きを読む';
export const CLOSE = '閉じる';
export const GENERATING_TEXT = '作っています…';
export const DEGRADED_TEXT = 'AI で作れなかったため、定型のお題にしました。';

export const WRITE_HEADING = 'お題を書く';
export const TITLE_LABEL = 'タイトル';
export const BODY_LABEL = '説明（なくてもよい）';
/** 説明の欄の下の添え書き（#313）。「字」は base 層の外なので使わない（「文」は 2026-12-08 に足した。言葉はそのまま）。 */
export const BODY_HINT = 'Markdown で書けます';
// 説明の出し方の切り替え（#313 PR 2）。並べる幅では切り替えを出さず、プレビューの列の名前だけを出す
export const COMPOSE_MODE_LABEL = '説明の出し方';
export const WRITE_MODE_BUTTON = '書く';
export const PREVIEW_BUTTON = 'プレビュー';
export const PREVIEW_EMPTY = '説明を書くと、ここに見え方が出ます';
export const SET_BUTTON = '場に出す';
/** 場のお題を書く欄へ写す。**「写」は書体の base 層に無いので、ボタンの字は「下書きにコピー」**（招待リンクをコピーと同じ言い方）。札の側（場のお題のタブの下端）に置く。書く側の操作は「場に出す」だけ */
export const COPY_TO_DRAFT_BUTTON = '下書きにコピー';

export const MAKE_HEADING = '定型や AI で作る';
/** 作るの欄をたたんでいる間、生成中と分かる見出し横の印（#665）。読み上げは知らせ（`GENERATING_TEXT`・`role="status"`）の 1 か所なので、画面は `aria-hidden` で隠す */
export const MAKE_BUSY_MARK = '作成中';
/** お題の種類（#634）。選択肢の値は topic-core の許可リスト（`CATEGORIES`）から引き、名前だけをここに置く */
/** 「種類」は書体の常用の層に無い（#634 で実測）ので「お題の型」と書く */
export const CATEGORY_LABEL = 'お題の型';
export const CATEGORY_NAMES: Record<Category, string> = {
  tdd: 'TDD',
  refactoring: 'リファクタリング',
  design: '設計・モデリング',
  /** 「探」が常用の層に無いので「バグ探し」と書かない */
  debugging: 'デバッグ',
};
export const LANGUAGE_LABEL = '言語';
export const DIFFICULTY_LABEL = '難易度';
export const DIFFICULTY_NAMES: Record<Difficulty, string> = {
  easy: '初級',
  medium: '中級',
  hard: '上級',
};
export const AI_BUTTON = 'AI で作る';
export const FALLBACK_BUTTON = '定型から選ぶ';
export const UNLOCK_LABEL = 'AI 生成の合言葉';
export const UNLOCK_BUTTON = '解錠する';

// お題の一覧（#448）。出した話題を並べて順を決める
export const LIST_HEADING = 'お題の一覧';
/** 「書く」と「一覧」を切り替えるタブの並びの名前 */
export const FACE_TABS_LABEL = '書くと一覧の切り替え';
/** 一覧のタブの読み上げの名前で、件数の後ろに付ける */
export const LIST_TAB_COUNT_SUFFIX = ' 件';
/** 持ち帰りの Markdown で、場のお題の後に一覧を分ける小見出し */
export const TOPIC_LIST_MD_HEADING = 'お題の一覧';
export const LIST_EMPTY_HINT = '話し合う話題を出して、順を決めます。';
export const LIST_ADD_LABEL = '足す話題';
export const LIST_ADD_PLACEHOLDER = '話題を書く（まとめて貼れます）';
export const LIST_ADD_BUTTON = '足す';
export const LIST_REJECTED_HEADING = '足せなかった行';
/** もう一覧にある題のまとめ（前に件数を付ける） */
export const LIST_LISTED_SUFFIX = ' 件はもう一覧にあります';
/** 出しきれない理由の行のまとめ（件数を挟む） */
export const LIST_MORE_PREFIX = 'ほか ';
export const LIST_MORE_SUFFIX = ' 件';
/** 操作のまとまりの名前の後ろ（前に話題の題を付ける） */
export const LIST_ACTIONS_SUFFIX = ' の操作';
export const LIST_EDIT_BUTTON = '直す';
export const LIST_EDIT_LABEL = '話題を直す';
/** 狭い幅で操作が 2 段に収まるよう、短い言い方にする */
export const LIST_TOP_BUTTON = '先頭へ';
export const LIST_UP_BUTTON = '上へ';
export const LIST_DOWN_BUTTON = '下へ';
export const LIST_REMOVE_BUTTON = '消す';
export const LIST_SAVE_BUTTON = '保存';
export const LIST_CANCEL_BUTTON = 'やめる';
export const LIST_CLEAR_BUTTON = '全部消す';
/** 確かめの文の後ろ（前に件数を付ける） */
export const LIST_CLEAR_TEXT_SUFFIX = ' 件を全員の画面から消します';
export const LIST_RAISED_STATUS = '場に出しました';
/** 足した知らせ（前に足せた件数を付ける） */
export const LIST_ADDED_SUFFIX = ' 件を足しました';
/** 消した知らせ（前に「題」を付ける） */
export const LIST_REMOVED_SUFFIX = 'を消しました';
export const LIST_MOVED_STATUS = '動かしました';
export const LIST_SAVED_STATUS = '直しました';
/** 全部消した知らせ（前に件数を付ける） */
export const LIST_CLEARED_SUFFIX = ' 件を消しました';
export const LIST_UNDO_BUTTON = '元に戻す';
export const LIST_UNDONE_STATUS = '元に戻しました';
/** 帯を閉じるボタンの字（名前は `CLOSE`）。狭い幅でも知らせと 1 段に並ぶように記号にする */
export const LIST_DISMISS_MARK = '×';
/** 打っていない直す欄が消された時 */
export const LIST_GONE_ONLY_STATUS = 'この話題は消されました。';
export const LIST_GONE_STATUS = `${LIST_GONE_ONLY_STATUS}打った字は足す欄へ移しました。`;
/** 行の印。色だけに頼らず字で出す */
export const LIST_STAGE_MARK = '場に出ています';
export const LIST_RAISED_MARK = '出した';
/** 投票の順を戻した話題の票数（#423） */
export const listVotes = (votes: number): string => `${votes} 票`;
/** 行の読み上げで、題と票数を区切る（目には見せない） */
export const LIST_VOTES_PAUSE = '、';
/** ほかの人が直した話題の今の題（前後で挟む） */
export const LIST_NOW_TITLE_PREFIX = '今の題は「';
export const LIST_NOW_TITLE_SUFFIX = '」です。';
