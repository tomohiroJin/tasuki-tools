/**
 * お題の一覧の面を指定する経路（#423）。
 */
import { describe, expect, it } from 'vitest';
import { isTopicListView, topicListPathFor } from '../src/room/topic-list-path.js';

describe('お題の一覧の面を指定する経路', () => {
  it('日本語のルームコードを保ち、指定を読み戻せる', () => {
    const path = topicListPathFor('/topic/', '朝会-a1b2');
    const url = new URL(path, 'https://example.test');
    expect(url.pathname).toBe('/topic/');
    expect(url.searchParams.get('room')).toBe('朝会-a1b2');
    expect(isTopicListView(url.search)).toBe(true);
  });

  it.each(['', '?room=R1', '?room=R1&view=zzz', '?room=R1&view=takeaway'])('指定の無い %j は一覧の面を指さない', (search) => {
    expect(isTopicListView(search)).toBe(false);
  });
});
