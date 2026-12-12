import { INITIAL_VOTE_STATE, openPoll, type SeatInput, type Visibility, type VoteState } from "../../src/index.js";

export const empty: VoteState = INITIAL_VOTE_STATE;

/** 4 人の場。d は在席していない（ルームには居る） */
export const seats: SeatInput[] = [
  { id: "p-a", name: "名-あ", present: true },
  { id: "p-b", name: "名-い", present: true },
  { id: "p-c", name: "名-う", present: true },
  { id: "p-d", name: "名-え", present: false },
];

/** 試験の手短な書き方: 3 択の投票を始める（成り立たなければ投げる） */
export const opened = (
  s: VoteState = empty,
  opts: { question?: string; multiple?: boolean; visibility?: Visibility; options?: readonly string[] } = {},
): VoteState =>
  openPoll(s, {
    question: opts.question ?? "どれにする？",
    options: opts.options ?? ["A", "B", "C"],
    multiple: opts.multiple ?? false,
    visibility: opts.visibility ?? "anonymous",
    openedByName: "名-あ",
  })._unsafeUnwrap();
