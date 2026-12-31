/**
 * お題の上限と、生成の材料の許可リスト（#91）。
 *
 * **許可リストは境界の列挙検証の正本である**（`docs/adr/0012` D10）。プロンプトへ
 * 埋め込まれる値はこの中の値だけになる。画面の選択肢もここから引く ——
 * 画面と境界で別の一覧を持つと、片方だけが増えて「選べるのに拒まれる」言語が生まれる。
 */

/** タイトルの上限（かつて timer-core にあったお題のタイトルの上限を引き継ぐ。#91 PR 3 で timer-core から撤去） */
export const MAX_TOPIC_TITLE = 200;
/** 本文の上限（かつて timer-core にあったお題の本文の上限を引き継ぐ。定型バンクを畳んだ本文もこの中に収まる） */
export const MAX_TOPIC_BODY = 4000;

/**
 * AI 解錠の合言葉の上限。かつて timer-core に同じ値（同名の `MAX_AI_UNLOCK_KEY = 64`）が
 * あり、topic-core は `@tasuki/*` に依存できないため値そのものを写していた。
 * **timer-core の側は #91 PR 3 で撤去した**ので、いまはここが唯一の正本である。
 */
export const MAX_AI_UNLOCK_KEY = 64;

/** 一覧に持てる話題の数（#448） */
export const MAX_LIST_ITEMS = 30;
/** 話題 1 つの長さ（UTF-16 の長さ。進行タイマーの区切り名・投票の候補と同じ） */
export const MAX_LIST_TITLE = 40;
/** 1 回の依頼で足せる行の数 */
export const MAX_LIST_ADD_LINES = 30;
/** 境界で受ける 1 行の長さ。40 字の規則は行ごとにドメインが見る（1 行の誤りで全体を落とさない） */
export const MAX_LIST_RAW_TITLE = 200;
/** 境界で受ける話題の番号の長さ（番号はサーバーが採番する `t-1` の形） */
export const MAX_LIST_ID_LENGTH = 32;

export const LANGUAGES = [
  "TypeScript",
  "JavaScript",
  "Python",
  "Java",
  "Go",
  "Ruby",
  "Rust",
  "C#",
  "Kotlin",
  "Swift",
] as const;
export type Language = (typeof LANGUAGES)[number];

export const DIFFICULTIES = ["easy", "medium", "hard"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

/**
 * お題の種類（#634）。言語・難易度と同じく、プロンプトへ埋め込まれるのはこの中の値だけである
 * （`docs/adr/0012` D10）。並びは画面の選択肢の並びで、先頭が既定（今までの TDD のお題）。
 */
export const CATEGORIES = ["tdd", "refactoring", "design", "debugging"] as const;
export type Category = (typeof CATEGORIES)[number];

/** 足す行に添える票数の上限（消した話題を戻すための飾りの値。権限や集計には使わない・#423） */
export const MAX_LIST_VOTES = 9999;
