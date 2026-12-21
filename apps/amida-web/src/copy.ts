/**
 * 画面の文言（#735）。**書体の base 層に収める**（`tests/copy-fits-font-base.test.ts` が測る）。
 * 画面（`.tsx`）に文言を直書きしない。名前などを差し込む関数は純粋に保つ（文字列と数だけを引数にとる）。
 *
 * **base 層に「縦」「線」「本」「号」「違」「位」も「当」「担」「受」「第」「図」「埋」も無い。** 縦線は「列」で数え、「担当」は「メンバー」、
 * 「当番なし」は「お休み」、「第 N 回」は「N 回目」、「ランダムに当てはめる」は「のこりをランダムに決める」と言い換える
 * （設計 `docs/superpowers/specs/2026-12-07-amida-design.md` の語はそのまま。持ち出しの字（amida-core）も同じ言い換えで揃える）。
 */
import { MAX_DESTINATION_LENGTH, MAX_DRAFT_ROWS, MAX_GUESTS, MAX_LINES, MIN_LINES, NO_DUTY_TEXT, RESULT_COLUMNS } from '@tasuki/amida-core';
import { MAX_TEMPLATES } from './setup/template-rules';

export const PAGE_HEADING = 'あみだくじ';

/** 行き先の無い列（wire では `null`）の字。持ち出し（Markdown・CSV）と同じ字を使う（amida-core の `NO_DUTY_TEXT`） */
export const NO_DUTY_LABEL = NO_DUTY_TEXT;
/** 結果の表の列の見出し。持ち出しの列と同じ（amida-core の `RESULT_COLUMNS`） */
export const TABLE_COLUMNS = RESULT_COLUMNS;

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
export const NEXT_ROW_HINT = '最後の欄に入れて Enter で、次の欄ができます';
/** 最後の空の欄の読み上げ名・目印の字 */
export const ADD_ROW_LABEL = '行き先を足す';
export const rowCountText = (lines: number): string => `${lines} 列`;
export const destinationNameLabel = (n: number): string => `行き先 ${n} の名前`;
export const countGroupLabel = (name: string): string => `「${name}」の回数`;
export const countLessLabel = (name: string): string => `「${name}」の回数を 1 つ少なく`;
export const countMoreLabel = (name: string): string => `「${name}」の回数を 1 つ多く`;
export const COUNT_LESS_TEXT = '−';
export const COUNT_MORE_TEXT = '＋';
export const countValueText = (count: number): string => `× ${count}`;
export const REMOVE_TEXT = '×';
export const removeNamedLabel = (name: string): string => `「${name}」を消す`;
export const TEMPLATE_TOGGLE = 'テンプレート';
export const CLEAR_ALL = '行き先を全部消す';
export const CLEARED_TEXT = '行き先を全部消しました。';
export const UNDO_CLEAR = '元に戻す';

/** 展開した列の数と 1 人あたりの数 */
export const estimateText = (lines: number, quota: number): string => `くじは全部で ${lines} 列。1 人あたり ${quota} 列まで選べます`;
/** 割り振る人が行き先より多いとき */
export const noDutyText = (count: number): string => `行き先が足りない ${count} 列は「${NO_DUTY_LABEL}」になります`;

export const MEMBERS_HEADING = '割り振る人';
export const MEMBERS_EMPTY = 'あみだを開いている人がいません';
export const selfName = (name: string): string => `${name}（自分）`;
export const membersSummaryText = (chosen: number, present: number, guests = 0): string =>
  `${chosen} 人（あみだを開いている ${present} 人中）${guests > 0 ? `＋ゲスト ${guests} 人` : ''}`;

// ── ゲスト（ルームにいない人・#786）──
/** 名前を入れる欄の上の説明（欄の見出しを兼ねる） */
export const GUEST_HINT = 'ルームにいない人は、名前を入れて足せます。ゲストの列は、いる人が選んだあとに自動で決まります';
export const GUEST_INPUT_LABEL = 'ゲストの名前';
export const GUEST_ADD_BUTTON = '足す';
export const guestRemoveLabel = (name: string): string => `ゲスト「${name}」を消す`;
/** 足せない理由（欄の下に出す）。同名は、いる人と足したゲストの間で見る（ほかの人は始める前にサーバーが見る） */
export const GUEST_PROBLEM_TEXT = {
  invalid: '名前の形が正しくありません',
  taken: '同じ名前の人がいます。別の名前にしてください',
  full: `ゲストは ${MAX_GUESTS} 人までです`,
} as const;

export const HIDDEN_LABEL = '行き先を開くまで伏せる';
/** 伏せるかの説明。名前は用意の段から全員に出る。伏せると、全部の列が決まるまで、どの列がどの行き先に着くかは誰にも分からない（#784） */
export const hiddenHintText = (hidden: boolean): string =>
  hidden
    ? '伏せると、全部の列が決まるまで、どの列がどの行き先に着くかは誰にも分かりません'
    : '伏せないと、選ぶ前から、どの列がどの行き先に着くかが見えます。早く選んだ人が有利です';

// ── 共有の用意（#784）──
/** まだ誰も変えていないとき */
export const DRAFT_EMPTY_TEXT = 'まだ空です。入れた行き先は、開いている全員の画面に出ます';
/** 最後に変えた人（自分なら「あなた」） */
export const draftEditedByText = (name: string, isSelf: boolean): string => (isSelf ? 'あなたが変えました' : `${name} さんが変えました`);
/** 送っていない書き換え・返事待ちの書き換えがあるとき（始めるを押しても、届くまで保留する） */
export const DRAFT_SYNCING_TEXT = '変更を全員に送っています。始めるを押すと、全員の画面に出てから始まります';
/** 打っていた行をほかの人が消したとき */
export const DRAFT_MOVED_TEXT = 'この行はほかの人が消しました。入れていた字は下の空の欄に残しています';
/** テンプレートの一覧の先頭に出す、端末に覚えた前回の行き先 */
export const LAST_DESTINATIONS_NAME = '前回の行き先';

export const START_BUTTON = '始める';
/** 送っていない書き換えがあるうちに「始める」を押したとき、返事が届くまでのボタンの字（二度押しを防ぐ） */
export const START_PENDING_TEXT = '始めています';
/** 保留中に、ほかの人が用意を変えたとき（見ていない中身で始めない） */
export const START_OTHER_CHANGED_TEXT = 'いる人か用意が変わりました。確かめてから、もう一度始めてください';
/** 保留中に、書き換えの返事が届かなかったとき */
export const START_LAPSED_TEXT = '変更が全員の画面に出たか、確かめられません。用意を見直して、もう一度始めてください';

/** 始められない理由（始めるボタンの下に出す） */
export const BLOCK_TEXT = {
  'no-destinations': '行き先を 1 つ以上入れてください',
  'empty-name': '名前の無い行き先があります',
  'name-too-long': `行き先の名前は、後ろに付く数も入れて ${MAX_DESTINATION_LENGTH} 字までです`,
  'no-members': '割り振る人を 1 人以上選んでください',
  'too-few': `行き先と割り振る人は、多い方を ${MIN_LINES} 以上にしてください`,
  'too-many': `くじは ${MAX_LINES} 列までです。行き先か割り振る人を少なくしてください`,
} as const;

/** 行き先の行が上限ちょうど（始められる。これ以上は足せない） */
export const ROW_LIMIT_FULL_TEXT = `行き先は ${MAX_DRAFT_ROWS} 行までです。これ以上は足せません`;
/** 上限を超える行の字が欄に残っている（送っていない） */
export const ROW_LIMIT_OVER_TEXT = `${MAX_DRAFT_ROWS} 行を超えた行は送られていません。行を少なくしてください`;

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
export const remainingText = (count: number): string => `あと ${count} 列選べます`;
export const VIEW_ONLY_TEXT = 'この回の割り振りに入っていないので、見るだけです';
export const startedByText = (seq: number, name: string): string => `${seq} 回目・${name} さんが始めました`;
export const HIDDEN_DESTINATION = '？';
export const FREE_LINE = 'あき';
export const LINES_LABEL = 'くじの列';
/** 名前の札の読み上げ名（選ぶ段。番目・持ち主） */
export const lineButtonLabel = (index: number, owner: string): string => `${index} 列目・${owner}`;
/** 下の伏せた札の読み上げ名 */
export const HIDDEN_FOOT_LABEL = '伏せた行き先';
/** 伏せる回の選ぶ段: 下の札は「？」のまま、行き先の名前の一覧を脇（見出しの行の札から開く）に出す。どの列かは開くまで分からない */
export const POOL_BUTTON = '行き先の一覧';
export const POOL_NOTE = 'どの列がどの行き先に着くかは、全部の列が決まるまで分かりません';
export const FILL_BUTTON = 'のこりをランダムに決める';
export const RESET_BUTTON = 'やり直す';

// ── 進み具合・枠 ───────────────────────────────────────────────
export const STEPS_LABEL = '進み具合';
export const STEP_LABELS = ['入れる', '選ぶ', '開く', '結果'] as const;

// ── 開いた ───────────────────────────────────────────────────
export const REVEALED_HEADING = '結果';
export const TRACING_HEADING = 'あみだを開いています';
export const TRACING_TEXT = 'たどっています…';
export const ladderLabel = (seq: number): string => `${seq} 回目のあみだくじ`;
export const VIEWS_LABEL = '結果の見せ方';
export const VIEW_LADDER = 'あみだ';
export const VIEW_LIST = '誰がどれか';
export const NAMES_LIST_LABEL = '名前（押すと道をたどる）';
export const DESTINATIONS_LIST_LABEL = '行き先';
export const headTraceLabel = (name: string): string => `${name} の道をたどる`;
export const footTraceLabel = (destination: string): string => `${destination} に着いた道をたどる`;
export const TRACE_PROMPT = '名前か行き先を押すと、その道をたどります';
export const traceReadoutText = (name: string, column: number, destination: string): string => `${name}（${column} 列目）→ ${destination}`;
/** 手直しで、くじの結果と担当が変わった行き先の知らせ */
export const drawnDifferenceText = (drawn: string, destination: string, now: string): string => `くじ: ${drawn} → ${destination}（手直しで ${now}）`;
export const RESULT_TABLE_LABEL = 'あみだくじの結果';
export const SWAP_COLUMN = '操作';
export const SWAP_BUTTON = '入れ替える';
export const swapButtonLabel = (destination: string): string => `「${destination}」のメンバーを入れ替える`;
/** 一覧を開いたときの知らせ（1 行。一覧の中には説明を置かず、札に高さを返す） */
export const SWAP_HINT = '2 行の「入れ替える」を順に押します';
/** 一覧の補足（ドラッグ・Esc）。見えない説明（`aria-describedby`）に回し、操作の読み上げで伝える */
export const SWAP_HINT_MORE = '行をドラッグしても入れ替えられます。Esc で選んだ行を外します';
export const swapPickedText = (destination: string): string => `「${destination}」を選びました。入れ替える相手の行を選んでください。Esc で外せます`;
export const swapDoneText = (a: string, b: string): string => `「${a}」と「${b}」のメンバーを入れ替えました`;
export const SWAP_CLEARED = '選んだ行を外しました';

// ── 持ち出し（ダイス・うちわけの文言に揃える）──────────────────
export const COPY_BUTTON = 'Markdown でコピー';
export const COPY_DONE = 'コピーしました';
export const COPY_FAILED = 'コピーできませんでした。下の欄から選んでコピーしてください。';
export const COPY_MANUAL_FIELD = 'あみだくじの結果の Markdown';
export const CSV_BUTTON = 'CSV で保存';
export const CSV_DONE = '保存しました';
