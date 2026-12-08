/**
 * 「データの扱い」（#738）。端末に残るものの全部・図の 3 つの置き場・消える時間を見る。
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { PrivacyPage } from '../../src/site/PrivacyPage.js';
import { DEVICE_STORAGE } from '../../src/site/device-storage.js';
import { RECLAIM_SWEEP_MINUTES, ROOM_IDLE_MINUTES } from '../../src/site/room-lifetime.js';

afterEach(cleanup);

const sectionOf = (name: string): HTMLElement => screen.getByRole('heading', { level: 2, name }).closest('section')!;

describe('データの扱いのページ', () => {
  it('Given データの扱いのページ / When 端末に残るものを読む / Then DEVICE_STORAGE の全部の key が字で出る', () => {
    render(<PrivacyPage />);

    const text = sectionOf('端末に残るもの').textContent ?? '';
    expect(DEVICE_STORAGE.length).toBeGreaterThanOrEqual(20);
    for (const entry of DEVICE_STORAGE) expect(text, entry.key).toContain(entry.key);
  });

  it('Given データの扱いのページ / When 端末に残るものを読む / Then 使う画面ごとの h3 で分かれ、表（table）は使わない', () => {
    render(<PrivacyPage />);

    const section = sectionOf('端末に残るもの');
    expect(within(section).getAllByRole('heading', { level: 3 }).length).toBeGreaterThanOrEqual(8);
    expect(within(section).queryByRole('table')).toBeNull();
  });

  it('Given データの扱いのページ / When 図を見る / Then 3 つの置き場（あなたの端末・Tasuki のサーバー・Anthropic の API）が並ぶ', () => {
    render(<PrivacyPage />);

    const figure = screen.getByRole('figure');
    const nodes = within(figure).getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(nodes).toEqual(['あなたの端末', 'Tasuki のサーバー', 'Anthropic の API']);
  });

  it('Given データの扱いのページ / When まとめを読む / Then 「データベースにもファイルにも書かない」はルームの中身に限り、言い切りの「ありません」は無い', () => {
    render(<PrivacyPage />);

    const text = sectionOf('まとめ').textContent ?? '';
    expect(text).toContain('ルームの中身（名前・票・お題・記録）をメモリにだけ置き、データベースにもファイルにも書きません');
    expect(text).not.toContain('データベースもファイルもありません');
  });

  it('Given データの扱いのページ / When まとめを読む / Then 言い切りの直後に、AI のお題だけは道具がディスクに記録を残すことがある但し書きがあり、道具が指示を Anthropic の API へ送ると明示する', () => {
    render(<PrivacyPage />);

    const text = sectionOf('まとめ').textContent ?? '';
    expect(text).toMatch(/ファイルにも書きません。ただし、AI\s*で作ったお題だけは別です。作るのに使う道具が、サーバーのディスクに記録を残すことがあります/);
    expect(text).toMatch(/その道具が、決まった指示を Anthropic の API へ送って、お題をもらいます/);
  });

  it('Given データの扱いのページ / When AI の節を読む / Then Claude の CLI を動かすこと・ディスクに記録が残ることがあること・環境の情報を Anthropic へ送ることを書く', () => {
    render(<PrivacyPage />);

    const text = sectionOf('AI でお題を作るとき').textContent ?? '';
    expect(text).toContain('Claude の CLI');
    expect(text).toContain('サーバーのディスクに残すことがあります');
    expect(text).toMatch(/その道具が、決まった指示を Anthropic\s*の API へ送って、お題をもらいます/);
    expect(text).toContain('サーバーの OS・日付などと、使われ方の情報も、Anthropic へ送ります');
    expect(text).not.toContain('動かしている場所');
    expect(text).toContain('あなたが書いた文字・名前・ルームのコードは入りません');
    expect(text).not.toContain('だけです');
  });

  it('Given データの扱いのページ / When 消えるときを読む / Then 30・1・31 が room-lifetime.ts の値から出る', () => {
    render(<PrivacyPage />);

    const text = sectionOf('消えるとき').textContent ?? '';
    expect(text).toContain(`${ROOM_IDLE_MINUTES} 分`);
    expect(text).toContain(`${RECLAIM_SWEEP_MINUTES} 分おき`);
    expect(text).toContain(`約 ${ROOM_IDLE_MINUTES + RECLAIM_SWEEP_MINUTES} 分`);
  });
});
