export {
  MAX_TOPIC_TITLE,
  MAX_TOPIC_BODY,
  MAX_AI_UNLOCK_KEY,
  MAX_LIST_ITEMS,
  MAX_LIST_TITLE,
  MAX_LIST_ADD_LINES,
  MAX_LIST_RAW_TITLE,
  MAX_LIST_ID_LENGTH,
  MAX_LIST_VOTES,
  LANGUAGES,
  DIFFICULTIES,
  CATEGORIES,
} from "./limits.js";
export type { Language, Difficulty, Category } from "./limits.js";

export {
  INITIAL_TOPIC_STATE,
  startGeneration,
  settleWithAi,
  settleWithFallback,
  setManualTopic,
  clearTopic,
  unlockAi,
} from "./topic.js";
export type { Topic, TopicSource, TopicState } from "./topic.js";

export {
  checkListTitle,
  splitListLines,
  addToList,
  editInList,
  removeFromList,
  moveInList,
  clearList,
  applyListOrder,
  raiseFromList,
  isOnStage,
} from "./topic-list.js";
export type { TopicList, TopicListItem, ListRejectReason, ListRejectedLine } from "./topic-list.js";

// `TopicSchema`・`TopicStateSchema`・`TopicErrorCodeSchema` は載せない（#365）。外の製品コードは
// フレーム（`TopicFrameSchema`・`TopicErrorFrameSchema`）を通して使う。
export {
  TopicFrameSchema,
  TopicCommandSchema,
  TopicListReceiptSchema,
  TOPIC_ERROR_CODES,
  TopicErrorFrameSchema,
} from "./schemas.js";
export type { TopicCommand, TopicErrorCode } from "./schemas.js";

export { topicErrorMessageFor, topicListRejectMessageFor } from "./error-messages.js";

export { validateTopicDraft } from "./validate.js";
export type { TopicDraft, TopicDraftError } from "./validate.js";

// 定型バンク（`TOPIC_BANK`）は載せない（#365）。外からは `pickTopicFallback` を通して使う。
export { pickTopicFallback } from "./fallback.js";

export { buildTopicPrompt } from "./prompt.js";
