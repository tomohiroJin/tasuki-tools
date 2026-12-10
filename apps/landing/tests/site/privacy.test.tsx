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

  it('Given データの扱いのページ / When 図を見る / Then 2 つの置き場（あなたの端末・Tasuki のサーバー）が並び、AI の枝は無い（#763）', () => {
    render(<PrivacyPage />);

    const figure = screen.getByRole('figure');
    const nodes = within(figure).getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(nodes).toEqual(['あなたの端末', 'Tasuki のサーバー']);
    expect(figure.textContent ?? '').not.toContain('AI');
    // サーバーの欄は、まとめの 1 行（一部の場面ではディスクに記録が残る）と食い違わないよう「ふだんは」を付ける（#763 レビュー）
    expect(figure.textContent ?? '').toContain('ふだんはルームの中身はメモリだけ');
  });

  it('Given データの扱いのページ / When まとめを読む / Then 「データベースにもファイルにも書かない」はルームの中身に限り、言い切りの「ありません」は無い', () => {
    render(<PrivacyPage />);

    const text = sectionOf('まとめ').textContent ?? '';
    expect(text).toContain('ルームの中身（名前・票・お題・記録）をふだんはメモリにだけ置き、データベースにもファイルにも書きません');
    expect(text).not.toContain('データベースもファイルもありません');
  });

  it('Given データの扱いのページ / When まとめを読む / Then 外部の AI サービスのことは 1 行だけで、記録がサーバーのディスクに残りうることと、名前・ルームのコード・書いた文字を送らないことを書く（#763）', () => {
    render(<PrivacyPage />);

    const text = sectionOf('まとめ').textContent ?? '';
    expect(text).toContain(
      '一部の限られた場面では、外部の AI サービス（Anthropic）を使うことがあります。そのとき、選んだ言語などから作った指示と、サーバーの OS・日付や使われ方の情報が送られ、記録がサーバーのディスクに残ることがありますが、名前・ルームのコード・あなたが書いた文字は送りません。',
    );
    // AI の節も、作る道具の仕組み（CLI・ディスクの記録）の説明も載せない
    expect(screen.queryByRole('heading', { level: 2, name: 'AI でお題を作るとき' })).toBeNull();
    const all = screen.getByRole('main').textContent ?? '';
    expect(all).not.toContain('Claude');
    expect(all).not.toContain('お題を作る');
    expect(all.match(/AI/g) ?? []).toHaveLength(1);
  });

  it('Given データの扱いのページ / When まとめを読む / Then AI で作ったお題の記録がサーバーのディスクに残りうる事実が載り、ルームの中身の言い切りは「ふだんは」に限る（#763 レビュー）', () => {
    render(<PrivacyPage />);

    const text = sectionOf('まとめ').textContent ?? '';
    expect(text).toContain('記録がサーバーのディスクに残ることがあります');
    // 送り先の名前と、送る情報の種類（#763 レビュー: 1 行のまま、事実を落とさない）
    expect(text).toContain('Anthropic');
    expect(text).toContain('選んだ言語などから作った指示と、サーバーの OS・日付や使われ方の情報が送られ');
    expect(text).toContain('ふだんはメモリにだけ置き');
  });

  it('Given データの扱いのページ / When 消えるときを読む / Then 30・1・31 が room-lifetime.ts の値から出る', () => {
    render(<PrivacyPage />);

    const text = sectionOf('消えるとき').textContent ?? '';
    expect(text).toContain(`${ROOM_IDLE_MINUTES} 分`);
    expect(text).toContain(`${RECLAIM_SWEEP_MINUTES} 分おき`);
    expect(text).toContain(`約 ${ROOM_IDLE_MINUTES + RECLAIM_SWEEP_MINUTES} 分`);
  });
});
