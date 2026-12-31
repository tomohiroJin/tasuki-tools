/** 投票の状態の型（#573・設計 §4・計画「文脈の契約」）。 */

export const VISIBILITIES = ["anonymous", "named"] as const;
/** 見え方。始めるときに決め、始めた後は変えない（既定は匿名。既定は画面が持つ） */
export type Visibility = (typeof VISIBILITIES)[number];

/** 締め切った時点の在席の写し（凍結） */
export interface ClosedSeat {
  readonly id: string;
  readonly name: string;
  readonly voted: boolean;
}

export interface Poll {
  /** 1 から。新しい投票ごとに +1 */
  readonly seq: number;
  /** 前後の空白を落とした問い */
  readonly question: string;
  /** 前後の空白を落とした選択肢（2〜10 個。持ち票なら 2〜30 個。互いに違う） */
  readonly options: readonly string[];
  readonly multiple: boolean;
  /** 候補と同じ長さの不透明な綴り（手で書いた候補は null）。null 以外は互いに違う。画面へは配らない（#423） */
  readonly optionKeys?: readonly (string | null)[];
  /** 持ち票の投票のときだけ: 1 人が入れられる票の数（このとき multiple は false） */
  readonly dots?: number;
  readonly visibility: Visibility;
  /** 始めた時点の、始めた人の名前 */
  readonly openedByName: string;
  readonly status: "open" | "closed";
  /** 参加者 ID → 選んだ添字（昇順。重複があるのは持ち票だけで、個数が票数） */
  readonly ballots: ReadonlyMap<string, readonly number[]>;
  /** closed のときだけ。締め切った時点の在席の人（seats の並び） */
  readonly closedSeats?: readonly ClosedSeat[];
  /** closed かつ named のときだけ。票を持つ人の ID → 締め切った時点の名前（seats の並び） */
  readonly closedNames?: ReadonlyMap<string, string>;
}

export interface VoteState {
  readonly poll: Poll | null;
  /** 最後に始めた投票の番号。投票を置き換えても戻らない（古い操作の取り違え防止） */
  readonly lastSeq: number;
  /** 順番を戻した投票の番号。まだ一度も戻していなければ null（#423） */
  readonly appliedSeq: number | null;
  /** `appliedSeq` の順を戻した時に、一覧と結べなかった候補の添字（票の多い順） */
  readonly skipped: readonly number[];
}

export const INITIAL_VOTE_STATE: VoteState = { poll: null, lastSeq: 0, appliedSeq: null, skipped: [] };
