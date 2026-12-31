/**
 * お題ツールを「お題の一覧」の面で開く経路（#423）。投票の画面とお題の画面の両方が読む 1 か所。
 *
 * お題の画面は `?room=` のほかを読まないので、この指定を知らない版でもルームに入れる。
 */
const VIEW_PARAM = 'view';
const TOPIC_LIST_VIEW = 'list';

/** `base` はお題ツールの置き場（`/topic/`）。 */
export function topicListPathFor(base: string, roomCode: string): string {
  return `${base}?${new URLSearchParams({ room: roomCode, [VIEW_PARAM]: TOPIC_LIST_VIEW }).toString()}`;
}

/** `location.search` が一覧の面を指しているか。 */
export function isTopicListView(search: string): boolean {
  return new URLSearchParams(search).get(VIEW_PARAM) === TOPIC_LIST_VIEW;
}
