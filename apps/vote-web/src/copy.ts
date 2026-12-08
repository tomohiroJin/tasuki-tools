/**
 * 投票（Quick Vote・#573）の UI 文言のすべて。
 *
 * **画面（`.tsx`）に日本語を直書きしない。** `tests/copy-fits-font-base.test.ts` が、ここにある
 * 文言（関数は仮の名前で呼んだ結果）を書体の常用の層（base）に当てて守っている。
 * **「締」「肢」「立」は base 層に無い**（「文」は 2026-12-08 に足した。言葉はそのまま）。 締め切る → 開票する、選択肢 → 候補、問いを立てる → 問いを出す、と書く。
 * 足す・変えるときは `outsideBase` で実測してから使う。
 */
import { MAX_OPTION_LENGTH, MAX_OPTIONS, MAX_QUESTION_LENGTH, MIN_OPTIONS } from '@tasuki/vote-core';

export const PAGE_HEADING = '投票';

/** 操作の失敗の一言を閉じる */
export const CLOSE_BUTTON = '閉じる';

/** 参加の失敗のうち、サーバーの文言を持たない（または空の）ときの既定。 */
export const DEFAULT_ERROR_TEXT = '操作を完了できませんでした';

// 混雑で参加を拒まれたとき。**poker の「混み合っています」を写さない**（「混」「雑」が base 層外）
export const RETRY_WAITING_TEXT = '参加を待っています。自動で入り直しています…';
export const RETRY_EXHAUSTED_TEXT = '参加できません。時間をおいてから再読込してください';

/** 名前の並びの区切り（候補・名前） */
export const LIST_SEPARATOR = '、';

// ---- 始める形（設計 §4.1） ----
export const OPEN_HEADING = '問いを出す';
export const QUESTION_LABEL = '問い';
export const QUESTION_HINT = `1〜${MAX_QUESTION_LENGTH} 字`;
export const OPTIONS_LEGEND = '候補';
export const OPTIONS_HINT = `${MIN_OPTIONS}〜${MAX_OPTIONS} 個・それぞれ 1〜${MAX_OPTION_LENGTH} 字`;
export const optionLabel = (n: number): string => `候補 ${n}`;
/** 候補の欄の「消す」の見える字。読み上げ名は `removeOptionLabel` */
export const REMOVE_OPTION = '消す';
export const removeOptionLabel = (n: number): string => `候補 ${n} を消す`;
export const ADD_OPTION = '候補を足す';
// 「賛」「埋」は base 層に無い。設計 §4.1 の雛形「賛否」（賛成・反対・どちらでもない）は「同意／反対」（同意・反対・どちらでもない）と書く
export const TEMPLATES_LABEL = 'ひな形を使う';
export const TEMPLATE_YES_NO = '同意／反対';
export const TEMPLATE_AB = 'A／B';
export const TEMPLATE_YES_NO_OPTIONS: readonly string[] = ['同意', '反対', 'どちらでもない'];
export const TEMPLATE_AB_OPTIONS: readonly string[] = ['A', 'B'];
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
/** 開票後に「新しく始める」で開いた始める形から、結果の画面へ戻る（何も送らない） */
export const BACK_TO_RESULT = '結果に戻る';
/** 開票後に始める形を開いたときの添え書き（設計 §4.1: 開票した投票は新しい投票に替わる） */
export const REPLACE_NOTE = '始めると、いまの結果は消えます';
export const PROBLEMS_LABEL = '始める前に直すところ';
export const PROBLEM_QUESTION_EMPTY = '問いを書いてください';
export const problemQuestionLong = (max: number): string => `問いは ${max} 字までです`;
export const problemOptionEmpty = (n: number): string => `候補 ${n} が空です`;
export const problemOptionLong = (n: number, max: number): string => `候補 ${n} は ${max} 字までです`;
export const problemOptionDuplicate = (n: number): string => `候補 ${n} は前の候補と同じです`;

// ---- 投票中（設計 §4.2・§4.3） ----
export const openedByText = (name: string): string => `${name}さんの問い`;
export const BALLOT_LEGEND = { single: '1 つ選んでください', multiple: '入れる候補をすべて選んでください' } as const;
export const CAST_BUTTON = '入れる';
export const RECAST_BUTTON = '入れ直す';
export const yourVoteText = (choices: string): string => `あなたの票: ${choices}`;
export const progressText = (total: number, voted: number): string => `${total} 人中 ${voted} 人が入れました`;
export const ALL_VOTED = '全員が入れました';
export const VOTERS_LABEL = 'いまいる人';
export const YOU_MARK = '（あなた）';
export const VOTER_DONE = '入れました';
export const VOTER_WAITING = 'まだです';
export const CLOSE_POLL_BUTTON = '開票する';
export const CLOSE_POLL_NOTE = '開票はだれでも押せます。開票すると、もう入れられません';

// ---- 開票後（設計 §4.4・§4.5） ----
export const RESULT_LABEL = '開票の結果';
export const countText = (count: number): string => `${count} 票`;
export const TOP_MARK = '最多';
/** 記名の結果の、候補ごとの入れた人（名前は `LIST_SEPARATOR` でつないで渡す） */
export const namesText = (names: string): string => `入れた人: ${names}`;
export const ballotsText = (count: number): string => `入れた人: ${count} 人`;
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
