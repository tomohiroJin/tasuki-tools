import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { RoomChoice } from '../src/screens/RoomChoice.js';

describe('選択画面の情報の区切り', () => {
  it('Given 同じルームに在席・切断中の人がいる / When 選択画面を開く / Then 道具・参加者・招待を区別できる', () => {
    // Given
    const roster = { code: '朝会-ab12', participants: [
      { participantId: 'a', displayName: 'あや', presence: 'online' as const, tools: ['timer'] },
      { participantId: 'b', displayName: 'いずみ', presence: 'offline' as const, tools: [] },
    ] };
    // When
    render(<RoomChoice code={roster.code} inviteUrl="https://example.test/?room=ab12" roster={roster} connection="online" topicTitle={null} passphraseProtected={false} onSetPassphrase={() => undefined} />);
    // Then
    expect(within(screen.getByRole('region', { name: '道具を選ぶ' })).getByRole('list', { name: 'ツール' })).toBeVisible();
    const people = within(screen.getByRole('region', { name: '参加者' }));
    expect(people.getByText('TDD Mob Pro Timer にいます')).toBeVisible();
    expect(people.getByText('切断中')).toBeVisible();
    expect(within(screen.getByRole('region', { name: '仲間を招く' })).getByLabelText('参加用 URL')).toHaveValue('https://example.test/?room=ab12');
  });
});

/**
 * 在席の表示の名前は、ツール ID で `TOOLS` から引く（spec §5.5）。並び順で引いていた頃は、
 * 札を足すとお題ツールに居る人が「topic にいます」と生の ID で出た。
 *
 * @requirements #91 spec §5.5
 */
describe('どのツールに居るか', () => {
  it('Given お題ツールと timer に居る人 / When 選択画面を開く / Then 札の名前で出る', () => {
    // Given
    const roster = { code: 'R1', participants: [
      { participantId: 'a', displayName: 'あや', presence: 'online' as const, tools: ['topic', 'timer'] },
    ] };
    // When
    render(<RoomChoice code="R1" inviteUrl="https://example.test/?room=R1" roster={roster} connection="online" topicTitle={null} passphraseProtected={false} onSetPassphrase={() => undefined} />);
    // Then
    expect(screen.getByText('Topic Board / TDD Mob Pro Timer にいます')).toBeVisible();
  });

  /** m169 の対象: 札に無い ID は生の綴りのまま出る（`roulette にいます`）。札の名前で出ることを見る */
  it('Given ルーレットに居る人 / When 選択画面を開く / Then Facilitator Roulette にいますと札の名前で出る', () => {
    // Given
    const roster = { code: 'R1', participants: [
      { participantId: 'a', displayName: 'あや', presence: 'online' as const, tools: ['roulette'] },
    ] };
    // When
    render(<RoomChoice code="R1" inviteUrl="https://example.test/?room=R1" roster={roster} connection="online" topicTitle={null} passphraseProtected={false} onSetPassphrase={() => undefined} />);
    // Then
    expect(screen.getByText('Facilitator Roulette にいます')).toBeVisible();
    expect(screen.queryByText(/roulette にいます/)).toBeNull();
  });

  /** 札に載せない道具（#725）の名前も引ける。在席の表示に出る名前は、札と札に載せない道具の両方から引く */
  it('Given ダイスに居る人 / When 選択画面を開く / Then Dice にいますと名前で出て、dice にいますは無い', () => {
    const roster = { code: 'R1', participants: [
      { participantId: 'a', displayName: 'あや', presence: 'online' as const, tools: ['dice'] },
    ] };
    render(<RoomChoice code="R1" inviteUrl="https://example.test/?room=R1" roster={roster} connection="online" topicTitle={null} passphraseProtected={false} onSetPassphrase={() => undefined} />);
    expect(screen.getByText('Dice にいます')).toBeVisible();
    expect(screen.queryByText(/dice にいます/)).toBeNull();
  });

  /** 知らない綴り（配布の窓で古い玄関が新しい名簿を受ける逆の形）は隠さず生のまま出す。今の振る舞いを保つ */
  it('Given 知らない綴り zzz に居る人 / When 選択画面を開く / Then zzz にいますと生の綴りのまま出る', () => {
    const roster = { code: 'R1', participants: [
      { participantId: 'a', displayName: 'あや', presence: 'online' as const, tools: ['zzz', 'timer'] },
    ] };
    render(<RoomChoice code="R1" inviteUrl="https://example.test/?room=R1" roster={roster} connection="online" topicTitle={null} passphraseProtected={false} onSetPassphrase={() => undefined} />);
    expect(screen.getByText('zzz / TDD Mob Pro Timer にいます')).toBeVisible();
  });

  /** m449 の対象: 札の ID が同期サーバーの綴り（`agenda`）とずれると、生の綴りのまま出る */
  it('Given 進行タイマーに居る人 / When 選択画面を開く / Then Agenda Timer にいますと札の名前で出る', () => {
    // Given
    const roster = { code: 'R1', participants: [
      { participantId: 'a', displayName: 'あや', presence: 'online' as const, tools: ['agenda'] },
    ] };
    // When
    render(<RoomChoice code="R1" inviteUrl="https://example.test/?room=R1" roster={roster} connection="online" topicTitle={null} passphraseProtected={false} onSetPassphrase={() => undefined} />);
    // Then
    expect(screen.getByText('Agenda Timer にいます')).toBeVisible();
    expect(screen.queryByText(/agenda にいます/)).toBeNull();
  });

  /** m518 の対象: 札の ID が同期サーバーの綴り（`checkin`）とずれると、生の綴りのまま出る */
  it('Given チェックインに居る人 / When 選択画面を開く / Then Check-in Cards にいますと札の名前で出る', () => {
    // Given
    const roster = { code: 'R1', participants: [
      { participantId: 'a', displayName: 'あや', presence: 'online' as const, tools: ['checkin'] },
    ] };
    // When
    render(<RoomChoice code="R1" inviteUrl="https://example.test/?room=R1" roster={roster} connection="online" topicTitle={null} passphraseProtected={false} onSetPassphrase={() => undefined} />);
    // Then
    expect(screen.getByText('Check-in Cards にいます')).toBeVisible();
    expect(screen.queryByText(/checkin にいます/)).toBeNull();
  });
});

/**
 * @requirements #91 E15 E16
 */
describe('玄関の場のお題', () => {
  it('Given ルームにお題がある / When 選択画面を開く / Then 札の近くにタイトルだけが出る', () => {
    // Given: ルームにお題がある
    // When: 選択画面を開く
    render(<RoomChoice code="R1" inviteUrl="https://example.test/?room=R1" roster={null} connection="online" topicTitle="FizzBuzz" passphraseProtected={false} onSetPassphrase={() => undefined} />);
    const tools = within(screen.getByRole('region', { name: '道具を選ぶ' }));
    // Then
    expect(tools.getByText('場のお題')).toBeVisible();
    expect(tools.getByText('FizzBuzz')).toBeVisible();
  });

  it('Given ルームにお題が無い / When 選択画面を開く / Then お題の行は出ない', () => {
    render(<RoomChoice code="R1" inviteUrl="https://example.test/?room=R1" roster={null} connection="online" topicTitle={null} passphraseProtected={false} onSetPassphrase={() => undefined} />);
    expect(screen.queryByText('場のお題')).toBeNull();
  });
});
