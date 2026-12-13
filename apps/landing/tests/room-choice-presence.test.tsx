/**
 * 選択画面の在席の人数（#739）。名簿の `tools` から数えた人数を、札にチップで出す（見えない文「N 人がいます」が札のリンクの名前に入る・#766）。
 * 数え方は `table-presence.test.ts`、描き方は `table-zones-render.test.tsx` が見る。ここは選択画面が両方をつないでいること。
 *
 * @requirements #739
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import type { RosterRoom } from '@tasuki/room-core';
import { RoomChoice } from '../src/screens/RoomChoice.js';

afterEach(cleanup);

const roster: RosterRoom = {
  code: 'abc',
  participants: [
    { participantId: 'p1', displayName: 'あや', presence: 'online', tools: ['poker'] },
    { participantId: 'p2', displayName: 'いずみ', presence: 'online', tools: [] },
  ],
};

describe('選択画面の在席（#739）', () => {
  it('Given 名簿で poker に 1 人 / When 選択画面を開く / Then Planning Poker の札に「1 人がいます」があり、ほかの札には無い', () => {
    render(
      <RoomChoice code="abc" inviteUrl="https://example.test/?room=abc" roster={roster} connection="online" topicTitle={null} passphraseProtected={false} onSetPassphrase={() => undefined} />,
    );

    const tools = screen.getByRole('list', { name: 'ツール' });
    expect(within(within(tools).getByRole('link', { name: /Planning Poker/ })).getByText('1 人がいます')).toBeInTheDocument();
    expect(tools.querySelectorAll('.presence-chip')).toHaveLength(1);
  });

  it('Given 名簿が無い / When 選択画面を開く / Then 在席の行は無い', () => {
    render(
      <RoomChoice code="abc" inviteUrl="https://example.test/?room=abc" roster={null} connection="online" topicTitle={null} passphraseProtected={false} onSetPassphrase={() => undefined} />,
    );

    expect(screen.queryByText(/人がいます/)).toBeNull();
  });
});
