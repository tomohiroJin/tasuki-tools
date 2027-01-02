/**
 * 投票（Quick Vote・#573）の UI 文言のすべて。
 *
 * **画面（`.tsx`）に日本語を直書きしない。** `tests/copy-fits-font-base.test.ts` が、ここにある
 * 文言（関数は仮の名前で呼んだ結果）を書体の常用の層（base）に当てて守っている。
 * **「締」「肢」「立」は base 層に無い**（「文」は 2026-12-08 に足した。言葉はそのまま）。 締め切る → 開票する、選択肢 → 候補、問いを立てる → 問いを出す、と書く。
 * 足す・変えるときは `outsideBase` で実測してから使う。
 */
import { MAX_QUESTION_LENGTH, MIN_OPTIONS } from '@tasuki/vote-core';

export const PAGE_HEADING = '投票';

/** 操作の失敗の一言を閉じる */
export const CLOSE_BUTTON = '閉じる';

/** 名前の並びの区切り（候補・名前） */
export const LIST_SEPARATOR = '、';

// ---- 始める形（設計 §4.1） ----
// ---- 始める形（設計 §4.1・#765 の補遺） ----
export const OPEN_HEADING = '問いを出す';
/** 作る段階の見出しの横に添える短い説明（段階の札・見出し・説明を 1 行にまとめる） */
export const OPEN_LEAD = '問いを書いて、ひな形か候補を選びます';
export const QUESTION_LABEL = '問い';
export const QUESTION_OPTIONAL = '（書かなくても始められます）';
export const QUESTION_PLACEHOLDER = '例: 次に取り組むのはどれ？';
export const QUESTION_HINT = `${MAX_QUESTION_LENGTH} 字まで`;
export const START_MODE_LEGEND = '始め方';
export const MODE_TEMPLATE = 'ひな形で始める';
export const MODE_OWN = '自分で書く';
export const TEMPLATE_NOTE = '押すと、その候補で投票が始まります';
export const OWN_NOTE = '「始める」で投票が始まります';
export const TEMPLATE_FOOT_NOTE = '候補を自分で書くときは、「自分で書く」を選びます';
/** ひな形で始めるまま、問いの欄で Enter を押したとき（Enter では始まらないので、一言で伝える） */
export const TEMPLATE_ENTER_NOTE = 'ひな形のボタンを押すと始まります。候補を自分で書くときは、「自分で書く」を選びます';
export const OPTIONS_LEGEND = '候補';
export const optionLabel = (n: number): string => `候補 ${n}`;
/** 候補の欄の例（1〜3 番目だけ。以降は空） */
export const OPTION_PLACEHOLDERS: readonly string[] = ['例: そば', '例: カレー', '例: パン'];
/** 候補の欄の「消す」の見える字。読み上げ名は `removeOptionLabel` */
export const REMOVE_OPTION = '消す';
export const removeOptionLabel = (n: number): string => `候補 ${n} を消す`;
export const ADD_OPTION = '候補を足す';
// 「賛」「留」「低」は base 層に無い。賛成・反対・保留は「同意／反対」（同意・反対・どちらでもない）、低い／高いは「弱い・強い」と書く
export const TEMPLATES_LABEL = 'ひな形を使う';
export const KIND_LEGEND = '選び方';
/** 型の名前（vote-core の Markdown の「型」と同じ字） */
export const KIND_LABEL = { single: '1 つ選ぶ', multiple: 'いくつでも選ぶ' } as const;
export const VISIBILITY_LEGEND = '見え方';
export const VISIBILITY_LABEL = { anonymous: '匿名', named: '記名' } as const;
export const VISIBILITY_HINT = {
  // 「誰」はいまは base 層にある（2026-12-08 に足した）。言葉はそのまま（だれ と書く）
  anonymous: 'だれが何に入れたかは、だれにも分かりません',
  named: '開票の後、だれが何に入れたかが全員に見えます',
} as const;
export const OPEN_BUTTON = '始める';
/** 始める前に決めること（脇） */
export const OPEN_SIDE_HEADING = '始める前に決めること';
export const OPEN_SIDE_SUMMARY = '選び方と見え方';
export const kindVisibilitySummary = (kind: string, visibility: string): string => `${kind}・${visibility}`;
export const OPEN_SIDE_NOTE = 'ここで決めた形で始まります。始めた後は変えられません';
/** 開票後に「新しく始める」で開いた始める形から、結果の画面へ戻る（何も送らない） */
export const BACK_TO_RESULT = '結果に戻る';
/** 開票後に始める形を開いたときの添え書き（設計 §4.1: 開票した投票は新しい投票に替わる） */
export const REPLACE_NOTE = '始めると、いまの結果は消えます';
export const PROBLEMS_LABEL = '始める前に直すところ';
export const problemQuestionLong = (max: number): string => `問いは ${max} 字までです`;
export const problemOptionEmpty = (n: number): string => `候補 ${n} が空です`;
export const problemOptionLong = (n: number, max: number): string => `候補 ${n} は ${max} 字までです`;
export const problemOptionDuplicate = (n: number): string => `候補 ${n} は前の候補と同じです`;

// ---- 持ち票（#423） ----
/** 選び方の 3 つ目。型の札・要約では数を添える */
export const DOTS_KIND = '持ち票';
export const dotsSummary = (dots: number): string => `${DOTS_KIND} ${dots}`;
/** 始める形の「1 人 [−] 3 [+] 票」の前後と、群の名前 */
export const DOTS_BEFORE = '1 人';
export const DOTS_GROUP = '1 人の持ち票の数';
export const DOTS_LESS = '持ち票から 1 票戻す';
export const DOTS_MORE = '持ち票に 1 票足す';
export const DOTS_NOTE = '同じ候補に何票でも入れられます';
export const MINUS_MARK = '−';
export const PLUS_MARK = '＋';
/** 候補の見出しの横に 1 行で出す（字数の上限は、超えたときの理由で示す） */
export const optionsHint = (max: number): string => `${MIN_OPTIONS}〜${max} 個`;
/** 持ち票から戻して、候補が多すぎるとき（候補は消さない） */
export const problemTooManyOptions = (max: number): string => `持ち票でないときの候補は ${max} 個までです`;
/** 投票中の見出し（初めての人にも、票の数と次の一手が分かる字）と、読み上げの群の名前 */
export const dotsLegendShort = (dots: number): string => `${dots} 票を、入れたい候補に分けてください`;
export const dotsLegend = (dots: number): string => `${dots} 票を、入れたい候補に分けて「入れる」を押してください`;
export const addDotLabel = (option: string): string => `${option}に 1 票足す`;
export const removeDotLabel = (option: string): string => `${option}から 1 票戻す`;
export const dotsLeft = (left: number, total: number): string => `残り ${left} 票（${total} 票中）`;
/** 持ち票で、残りがあるまままだ入れていないとき（残りの数は `dotsLeft` が言う。#974） */
export const DOTS_SHORT_OK = '残しても「入れる」で票になります';
export const DOTS_PICK = `「${PLUS_MARK}」で票を入れます`;
export const DOTS_FULL = 'ほかの候補から戻すと、こちらへ移せます';
/** 票が全部入っている候補の [+] を、さらに押したとき（ほかの候補には戻せる票が無い） */
export const DOTS_ALL_HERE = '票は全部この候補に入っています';
/** 入れた後に全部戻して「入れ直す」が押せないとき */
export const DOTS_EMPTY_RECAST = '前の票のままです。直すには票が要ります';
export const yourDots = (count: number): string => `あなた ${count} 票`;
export const rankText = (rank: number): string => `${rank} 番目`;
export const DOT_VOTER_SEPARATOR = '・';
export const DOTS_BAR_NOTE = '票の多い順に並べています';
export const DOTS_NO_VOTES = '票は入りませんでした';

// ---- お題の一覧とつなぐ（#423） ----
export const importButton = (count: number): string => `お題の一覧を候補にする（${count} 件）`;
export const IMPORT_CONFIRM_TEXT = '書いた候補を消して、お題の一覧を候補にします';
export const IMPORT_CONFIRM_NO = 'やめる';
export const IMPORT_CONFIRM_YES = '候補を消して入れる';
/** 開いている間に一覧が減って、入口が消えた。入口のボタンより高く折り返すと下の並びが動くので、短く保つ */
export const IMPORT_GONE = 'お題が 2 件未満になりました';
/** 取り込んだ時の知らせ。持ち票なら、選び方が変わったことも言う（狭い幅では脇の要約が下にある） */
export const importedText = (count: number, dots?: number): string =>
  `${count} 件を候補にしました${dots === undefined ? '' : `。選び方は${DOTS_KIND} ${dots} です`}`;
export const APPLY_ONLY_DOTS = '順を一覧に戻せるのは持ち票の時だけです';
export const APPLY_BUTTON = 'この順をお題の一覧に戻す';
export const APPLY_NOTE = 'お題の一覧の今の順は消えて、この順になります';
export const APPLY_DONE = 'お題の一覧をこの順にしました';
export const APPLY_TOPIC_LINK = 'お題の一覧を見る';
/** 一部が一覧に無い時の行き先の字（行き先は同じ。一覧に足してから戻し直せば入る） */
export const APPLY_ADD_LINK = 'お題の一覧に足す';
export const APPLY_AGENDA_LINK = '進行タイマーで時間割を作る';
/** 戻した後も、もう一度押すと今の順（手で並べ替えた分も）が消える */
export const APPLY_AGAIN = 'もう一度戻すと、今の順は消えます';
export const APPLY_NONE = '候補が一覧に残っていないので、順は変えていません';
/** 入れなかった候補。`names` は `LIST_SEPARATOR` でつないだ名前（題は中身なので普通の字）。1 行で切るので、件数を先に書く */
export const skippedText = (names: string, count: number): string => `一覧に無い ${count} 件: ${names}`;

// ---- ひな形（#765）。名前と候補。「1〜5」は両端の意味を添える ----
export const TEMPLATE_TITLES = {
  yesNo: 'はい／いいえ',
  agree: '同意／反対',
  thumb: 'いいね／いまいち',
  scale: '1〜5',
  ab: 'A／B',
  abc: 'A／B／C',
  keep: '続ける／変える／やめる',
} as const;
export const TEMPLATE_SCALE_NOTE = '1 が弱い・5 が強い';
export const TEMPLATE_OPTIONS_SEPARATOR = '・';
export const TEMPLATE_OPTIONS = {
  yesNo: ['はい', 'いいえ'],
  agree: ['同意', '反対', 'どちらでもない'],
  thumb: ['いいね', 'いまいち'],
  scale: ['1', '2', '3', '4', '5'],
  ab: ['A', 'B'],
  abc: ['A', 'B', 'C'],
  keep: ['続ける', '変える', 'やめる'],
} as const satisfies Record<keyof typeof TEMPLATE_TITLES, readonly string[]>;

// ---- 投票中（設計 §4.2・§4.3） ----
export const STAGE_FORM = '作る';
export const STAGE_OPEN = '投票中';
export const STAGE_CLOSED = '開票';
export const startedByText = (name: string): string => `${name}さんが始めました`;
/** 問い無しの投票の見出し（ひな形と同じ候補ならその名前、そうでなければ始めた人の名前） */
export const templateHeading = (title: string): string => `${title}の投票`;
export const startedByHeading = (name: string): string => `${name}さんの投票`;
export const NO_QUESTION_TAG = '問いなし';
/** 候補の群の名前（読み上げ）。見える見出しは下の短い字（どの幅でも 1 行に収め、投票中と開票で最初の行の位置を揃える） */
export const BALLOT_LEGEND = { single: '1 つ選んで「入れる」を押してください', multiple: '入れる候補をすべて選んで「入れる」を押してください' } as const;
export const BALLOT_LEGEND_SHORT = { single: '1 つ選びます', multiple: 'いくつでも選べます' } as const;
export const CAST_BUTTON = '入れる';
export const RECAST_BUTTON = '入れ直す';
/** 候補の行の状態の字（色だけに頼らない）。選んだ（まだ送っていない）・送った */
export const ROW_SELECTED = '選んだ';
export const ROW_CAST = 'あなたの票';
export const DONE_BADGE = '入れました';
export const HINT_PICK = '候補を押して選びます';
/**
 * まだ票になっていないことの知らせ（#974）。帯の高さはいちばん長い知らせ（`HINT_READY`）で先に取る。
 * **18 字以内に保つ**: 幅 360 の帯の 1 行を超えると投票中の板が伸び、段階の間の高さの差が 48px を超える（`e2e/specs/vote-layout.spec.ts`）
 */
export const HINT_READY = '「入れる」を押すまで票になりません';
export const HINT_CHANGED = '「入れ直す」を押すまで前の票です';
export const HINT_CAST = '開票まで、選び直せます';
export const HINT_NOT_SENT = 'まだ送っていません';
export const progressText = (total: number, voted: number): string => `${total} 人中 ${voted} 人が入れました`;
export const remainingText = (n: number): string => `あと ${n} 人`;
export const ALL_VOTED = '全員が入れました';
export const SIDE_VOTED_HEADING = '入れた人';
export const VOTERS_LABEL = 'いまいる人';
export const YOU_MARK = '（あなた）';
export const VOTER_DONE = '入れました';
export const VOTER_WAITING = 'まだです';
export const CLOSE_POLL_BUTTON = '開票する';
export const CLOSE_POLL_NOTE = '開票はだれでも押せます。開票すると、もう入れられません';
export const CLOSE_CONFIRM_NO = 'やめる';
/** 開票の前の確かめ（#974）。`own` は自分の選びが票になっていない、`missing` は入れていない人数（`own` のときは自分を除く）。名前は出さない */
export const closeConfirmText = (own: boolean, missing: number): string => {
  if (own) return `あなたの票が、まだ入っていません。${missing > 0 ? `ほかに ${missing} 人も入れていません。` : ''}開票しますか`;
  return missing > 0 ? `まだ ${missing} 人が入れていません。開票しますか` : `${ALL_VOTED}。開票しますか`;
};

// ---- 開票後（設計 §4.4・§4.5） ----
export const RESULT_LABEL = '開票の結果';
/** 票数の単位（数字より小さく出す） */
export const COUNT_UNIT = '票';
export const countText = (count: number): string => `${count} ${COUNT_UNIT}`;
/** 脇の大きな人数の字（「1」の後ろに続く「/ 2 人」）。読み上げは `progressText`・`ballotsText` を見えない字で別に置く */
export const headcountOf = (total: number): string => `/ ${total} 人`;
export const TOP_MARK = '最多';
/** 記名の結果の、候補ごとの入れた人（名前は `LIST_SEPARATOR` でつないで渡す） */
export const namesText = (names: string): string => `入れた人: ${names}`;
export const ballotsText = (count: number): string => `入れた人: ${count} 人`;
export const shareNote = (ballots: number): string => `割合は、入れた ${ballots} 人に対して`;
export const ALL_VOTED_CLOSED = '全員が入れて開票しました';
export const NOT_CAST_BY_YOU = 'あなたは入れていません';
export const notVotedText = (n: number): string => `${n} 人は入れないまま開票しました`;

export const NEW_POLL_BUTTON = '新しく始める';
export const closedTopAnnouncement = (options: string, count: number): string => `開票しました。最多は ${options}（${count} 票）`;
export const CLOSED_NO_VOTES_ANNOUNCEMENT = '開票しました。入れた人はいません';
export const ALL_VOTED_SUFFIX = `。${ALL_VOTED}`;

// ---- 結果の持ち出し（設計 §4.5）。Markdown の字は vote-core の `resultMarkdown` が持つ ----
export const MD_COPY_BUTTON = 'Markdown でコピー';
export const MD_COPY_DONE = 'コピーしました';
export const MD_COPY_FAILED = 'コピーできませんでした。下の欄から選んでコピーしてください。';
/** コピーに失敗したとき、手で選んで持ち出す欄の名前（checkin-web と同じ作法） */
export const MD_COPY_MANUAL_FIELD = '結果の Markdown';
