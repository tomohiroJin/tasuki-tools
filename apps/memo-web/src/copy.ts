/**
 * メモ（#956）の UI 文言のすべて。
 *
 * **画面（`.tsx`）に日本語を直書きしない。** `tests/copy-fits-font-base.test.ts` が、ここにある
 * 文言（関数は仮の名前で呼んだ結果）を書体の常用の層（base）に当てて守っている。
 * 断られた理由の文は memo-core の文言表（`memoErrorMessageFor`）が持つ。
 */

export const PAGE_HEADING = 'メモ';

/** 操作の失敗の一言を閉じる */
export const CLOSE_BUTTON = '閉じる';

/** 一覧（スクロールする領域）の読み上げ名 */
export const LIST_LABEL = 'メモの一覧';
export const EMPTY_LIST = 'まだメモはありません。調べたことや決めたことを、下の欄に書いて足してください';
/** キーワードと内容の両方がある 1 件の間の印 */
export const SEPARATOR = '…';

export const COMPOSER_LABEL = 'メモを足す';
export const KEYWORD_LABEL = 'キーワード';
export const BODY_LABEL = '内容';
export const ADD_BUTTON = '足す';
/**
 * 入力欄のそばに常に出す 2 つの文（設計 §5・§11）。文ごとに「。」で終える。
 * 1 つ目は短くする（EARS 19）。長くすると注意書きの行が増え、入力欄が上がって一覧が縮む
 */
export const NOTICE_EPHEMERAL = 'ルームが消えると消えます。残すには持ち帰りへ。';
export const NOTICE_SECRET = 'パスワードやトークンを書かないでください。';

/** 持ち出し（入力欄の下・設計 §11）。コピーの文はほかの道具と同じ */
export const TAKEOUT_LABEL = '持ち出し';
export const NAMES_LABEL = '書いた人の名前を入れる';
export const COPY_BUTTON = 'Markdown でコピー';
export const COPY_DONE = 'コピーしました';
export const COPY_FAILED = 'コピーできませんでした。下の欄から選んでコピーしてください。';
/** コピーに失敗したとき、手で選んで持ち出す欄の名前 */
export const COPY_MANUAL_FIELD = 'メモの Markdown';

/** 状態の行（入力欄の上の 1 行） */
export const REJOINING = '参加し直しています…';
export const unsentCount = (count: number): string => `${count} 件足せません`;
export const SEE_BUTTON = '見る';

/** 足せなかった・返事の来なかった 1 件の欄の名前と操作 */
export const UNSENT_LABEL = '足せていないメモ';
export const RESTORE_BUTTON = '欄に戻す';
export const DISCARD_BUTTON = '消す';
export const RESTORE_BLOCKED = '欄に書きかけがあるので、欄を空にすると戻せます';
export const RESTORE_BLOCKED_EDITING = '直している間は戻せません。保存するかやめると戻せます';
/** 返事が遅い 1 件に添える */
export const SENDING = '送っています';
export const UNCONFIRMED = '返事が来る前に接続が切れたので、足せたか分かりません。一覧を見てから戻してください';

/** 一覧の 1 件の「直す」。読み上げ名は、どの 1 件かを含める */
export const EDIT_BUTTON = '直す';
export const editLabel = (summary: string): string => `「${summary}」を直す`;
/** 行に出す編集中の印。1 人なら名前の後ろに付け、2 人以上は人数にする */
export const EDITING_SUFFIX = 'さんが編集中';
export const editingMany = (count: number): string => `${count} 人が編集中`;

/** 直している間の欄の名前と操作 */
export const COMPOSER_EDIT_LABEL = 'メモを直す';
export const SAVE_BUTTON = '保存';
export const ADD_AS_NEW_BUTTON = '新しく足す';
export const CANCEL_BUTTON = 'やめる';
export const REMOVE_BUTTON = 'このメモを消す';

/**
 * 直す・消す・戻すに関わる状態の行の文（長い中身は受け皿に置く）。
 * 直している間は「このメモを消す」と並び、320px でも 1 行に収める（折れると欄が下がる）
 */
export const EDITING_NOW = '直しています';
export const SAVE_OR_CANCEL_FIRST = '保存か、やめるが先です';
export const CHANGED_BY_OTHER = '先に直されました';
export const GONE = '直している 1 件が消されました';
export const REMOVED_ONE = '消しました';
export const UNDO_BUTTON = '元に戻す';
export const UNDONE = '元に戻しました';
export const UNCONFIRMED_CHANGE = '反映は一覧を見て';
/** 共通の理由の文が長いものは、短く言う */
export const BUSY = '少し待ってください';
export const NOTHING_WRITTEN = '何か書いてください';
export const UNDO_FAILED_GONE = 'もう戻せません';
export const UNDO_FAILED_FULL = '上限で戻せません';
export const UNDO_FAILED_BUSY = '待ってから戻して';
export const UNDO_FAILED = '戻せませんでした';
/** 消すの返事の前に切れて、消えていなかった */
export const REMOVE_FAILED = '消せませんでした';
/** 別の 1 件を直している時に、前の保存が断られた */
export const PREVIOUS_SAVE_FAILED = '前は保存できませんでした';

/** 下げる先の返事を待たせていた 1 件が、送れなかった理由（受け皿） */
export const CHILD_NOT_ADDED = '下げる先が足せなかったので、送っていません';
export const CHILD_NOT_SENT = '下げる先を確かめられなかったので、送っていません';

/** 受け皿に置く中身 */
export const currentContent = (summary: string): string => `いまの中身: ${summary}`;
export const goneContent = (summary: string): string => `消された中身: ${summary}`;
export const removedDetail = (summary: string): string => `「${summary}」を消しました`;

/** ほかの人が足した知らせ（画面の読み上げ） */
export const ADDED_ONE = (name: string, text: string): string => `${name}さんが足しました: ${text}`;
export const addedMany = (count: number): string => `ほかの人が ${count} 件足しました`;

/** 一覧の先頭の見出しの行 */
export const SORT_LABEL = '並べ直す';
export const SORT_TIME = '時刻の順';
export const SORT_KEYWORD = 'キーワードの順';
export const UNSORT_BUTTON = '直前の並びに戻す';
/** 並べ直した人の状態の行の結果と操作 */
export const SORTED = '並べ直しました';
export const UNSORTED = '並びを戻しました';
export const ALREADY_SORTED = 'もうその順です';
export const UNSORT_SHORT = '戻す';
export const SORT_FAILED = '並べ直せませんでした';

/** 直している 1 件を動かす帯 */
export const MOVE_BAR_LABEL = 'このメモを動かす';
export const MOVE_UP = '上へ';
export const MOVE_DOWN = '下へ';
export const NEST = 'ぶら下げる';
export const UNNEST = '外に出す';
/** 押せない理由（状態の行で「このメモを消す」と並ぶので短く） */
export const AT_TOP = 'いちばん上です';
export const AT_BOTTOM = 'いちばん下です';
export const HAS_CHILDREN = '下にメモがあります';
export const NO_ABOVE = '上にメモがありません';
export const MOVE_FAILED = '動かせませんでした';

/** ぶら下げて足す（切り替えの名前は {@link NEST}） */
export const CHILD_TARGET = { open: '「', close: '」', tail: 'の下に足します' } as const;
export const childTarget = (name: string): string => `${CHILD_TARGET.open}${name}${CHILD_TARGET.close}${CHILD_TARGET.tail}`;
/** 切り替えの名前。相手を含める（読み上げ名は頭だけ。見た目の長い名前は CSS で切る） */
export const CHILD_BUTTON = { open: '「', close: '」に' } as const;
const CHILD_HEAD = 20;
export const childButtonName = (name: string): string => {
  const chars = [...name.replace(/\s+/g, ' ')];
  const head = chars.length > CHILD_HEAD ? `${chars.slice(0, CHILD_HEAD).join('')}…` : chars.join('');
  return `${CHILD_BUTTON.open}${head}${CHILD_BUTTON.close}${NEST}`;
};
export const CHILD_PARENT_GONE = '下げる先が消されました';

/** お題の話題ごとの区切り（PR 4） */
export const ROOM_SECTION = 'ルーム全体';
export const countOf = (count: number): string => `${count} 件`;
/** 区切りの中の操作の読み上げ名。見える字を先頭に置く */
export const inSection = (label: string, title: string): string => `${label}（${title}）`;
/** 欄のラベルの段に出す、次に足す先 */
export const DESTINATION_PREFIX = '足す先:';
/** 区切りをまたいで動かした結果（状態の行）。長い題は名前だけを縮める */
export const MOVED_TO = { open: '「', close: '」', tail: 'へ移しました' } as const;
export const movedTo = (name: string): string => `${MOVED_TO.open}${name}${MOVED_TO.close}${MOVED_TO.tail}`;
/** 区切りのあるルームの、自分の並べ直しの結果（ほかの人の知らせの下で、相手の分を戻すように読めないように、どの区切りかを言う） */
// `particle` は、名前が読めない幅で名前と一緒に見た目から外す助詞
export const SORTED_IN = { ...MOVED_TO, particle: 'を', tail: '並べ直しました' } as const;
export const UNSORTED_IN = { ...MOVED_TO, particle: 'の', tail: '並びを戻しました' } as const;
export const STAGE_CHANGED = '場の話題が替わりました';
/** 話題が消えて移った知らせ（読み上げと受け皿。だれが消したかは言わない） */
export const releasedTo = (count: number): string => `話題が消えたので、${count} 件を${ROOM_SECTION}へ移しました`;

/** ほかの人が動かした・並べ直した知らせ（読み上げと受け皿） */
export const movedBy = (name: string): string => `${name}さんがメモを動かしました`;
export const MOVED_MANY = 'メモが動かされました';
export const sortedBy = (name: string, by: 'time' | 'keyword' | 'unsort', section?: string): string => {
  const what = section === undefined ? '' : `「${section}」`;
  if (by === 'unsort') return `${name}さんが${what === '' ? '' : `${what}の`}並びを戻しました`;
  return `${name}さんが${what === '' ? '' : `${what}を`}${by === 'time' ? SORT_TIME : SORT_KEYWORD}に並べ直しました`;
};
/** 足す先が、自分の操作でなく替わった知らせ（読み上げと受け皿） */
export const destinationChanged = (title: string): string => `足す先が「${title}」に替わりました`;
/** ほかの人が同じ 1 件を直している（状態の行。人数が複数なら名前は言わない） */
export const OTHERS_EDITING = { open: '', close: '', tail: 'さんも直しています' } as const;
export const othersEditing = (count: number): string => `ほかの ${count} 人も直しています`;
/** 自分が動かした結果（読み上げだけ） */
export const MOVED_UP = '上へ動かしました';
export const MOVED_DOWN = '下へ動かしました';
export const NESTED = 'ぶら下げました';
export const UNNESTED = '外に出しました';

/**
 * 状態の行に出る文の全部（長さは `tests/status-lines.test.ts` が守る）。
 * 右端の「このメモを消す」「ぶら下げる」と並ぶもの・さらに操作のボタンが並ぶもの・ほかに何も並ばないもの。
 */
export const STATUS_BESIDE: readonly string[] = [
  EDITING_NOW, SAVE_OR_CANCEL_FIRST, CHANGED_BY_OTHER, UNCONFIRMED_CHANGE, BUSY, NOTHING_WRITTEN, REMOVE_FAILED,
  PREVIOUS_SAVE_FAILED, UNDO_FAILED, SORT_FAILED, MOVE_FAILED, ALREADY_SORTED, AT_TOP, AT_BOTTOM, HAS_CHILDREN,
  NO_ABOVE, CHILD_PARENT_GONE, STAGE_CHANGED, UNDONE, REJOINING,
];
export const STATUS_WITH_ACTION: readonly string[] = [
  REMOVED_ONE, UNDO_FAILED_GONE, UNDO_FAILED_FULL, UNDO_FAILED_BUSY, UNDO_FAILED, SORTED, UNSORTED,
];
export const STATUS_ALONE: readonly string[] = [GONE];
