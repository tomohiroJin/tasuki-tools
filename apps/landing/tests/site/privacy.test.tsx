/**
 * 「データの扱い」（#738）。端末に残るものの全部・図の 3 つの置き場・消える時間を見る。
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { PrivacyPage } from '../../src/site/PrivacyPage.js';
import { DEVICE_STORAGE, STORAGE_SCREENS } from '../../src/site/device-storage.js';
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

  it('Given データの扱いのページ / When 端末に残るものを読む / Then 表（table）で、列の見出し 4 つと、使う画面ごとの行のまとまり（rowgroup の見出し）が分かれ、役割を明示している（縦に積んでも表のまま）', () => {
    render(<PrivacyPage />);

    const section = sectionOf('端末に残るもの');
    const table = within(section).getByRole('table', { name: '端末に残るもの（使う画面ごと）' });
    const columns = within(table).getAllByRole('columnheader').map((h) => h.textContent);
    expect(columns).toEqual(['中身', 'いつ残すか', '置き場', '保存の名前']);
    const groups = within(table).getAllByRole('rowheader').map((h) => h.textContent);
    expect(groups).toEqual(STORAGE_SCREENS.filter((s) => DEVICE_STORAGE.some((e) => e.screen === s)));
    expect(groups.length).toBeGreaterThanOrEqual(8);
    // 表の 1 行が 1 件（行見出しの行を除く）
    const entryRows = within(table).getAllByRole('row').filter((r) => within(r).queryAllByRole('cell').length === 4);
    expect(entryRows).toHaveLength(DEVICE_STORAGE.length);
  });

  it('Given データの扱いのページ / When 端末に残るものと、サーバーに置くものを読む / Then パターンは保存そのものは送らず、名前のあるパターンで振ると名前がルームの人に見えてルームと一緒に消えると分かる', () => {
    // Given
    render(<PrivacyPage />);

    // When
    const device = sectionOf('端末に残るもの').textContent ?? '';
    const server = sectionOf('サーバーに置くもの').textContent ?? '';

    // Then
    expect(device).toContain('保存そのものはサーバーへ送りません');
    expect(device).not.toContain('どれもサーバーへは送りません');
    expect(device).toContain('名前のあるパターンで振ると、その名前はルームの人に見えます（ダイスのログに残り、ルームが消えると消えます）');
    expect(server).toContain('ダイスの出目の記録と、振ったパターンの名前');
    expect(server).toContain('「いまどこ」の一行メモ');
    expect(server).toContain('サーバーの記録（ログ）には残しません');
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

describe('データの扱いのページの見せ方（#767）', () => {
  it('Given データの扱いのページ / When まとめを見る / Then 6 つの事実が 1 つずつの項目（li）になり、見出しの階層を飛ばさない', () => {
    render(<PrivacyPage />);

    const items = within(sectionOf('まとめ')).getAllByRole('listitem');
    expect(items).toHaveLength(6);
  });

  it('Given データの扱いのページ / When 置き場の寿命を見る / Then 端末は「あなたが消すまで残る」・サーバーは「約 30 分で消える」を字で言い、帯は飾り（aria-hidden）', () => {
    render(<PrivacyPage />);

    const figure = screen.getByRole('figure');
    expect(figure.textContent).toContain('あなたが消すまで残る');
    expect(figure.textContent).toContain(`約 ${ROOM_IDLE_MINUTES} 分で消える`);
    const bars = figure.querySelectorAll('.site-life-bar');
    expect(bars.length).toBe(2);
    for (const bar of bars) expect(bar.getAttribute('aria-hidden')).toBe('true');
  });

  it('Given データの扱いのページ / When 冒頭のページ内リンクを見る / Then サーバー・この端末・外部のサービスの節へのリンクがあり、行き先に id があり、フォーカスできる（#767）', () => {
    render(<PrivacyPage />);

    const nav = screen.getByRole('navigation', { name: 'このページの内容' });
    const links = within(nav).getAllByRole('link');
    expect(links.map((a) => a.textContent)).toEqual(['サーバーに置くもの', '端末に残るもの', '外部のサービスへ送るもの']);
    for (const link of links) {
      const id = link.getAttribute('href')!.replace(/^#/, '');
      const target = document.getElementById(id);
      expect(target, `${link.textContent} の行き先 #${id}`).not.toBeNull();
      expect(target!.getAttribute('tabindex'), '見出しにフォーカスが移る').toBe('-1');
    }
    // 見出しの行き先は、その節の見出し（h2）
    expect(document.getElementById('site-privacy-server')?.textContent).toBe('サーバーに置くもの');
    expect(document.getElementById('site-privacy-device')?.textContent).toBe('端末に残るもの');
  });
});
