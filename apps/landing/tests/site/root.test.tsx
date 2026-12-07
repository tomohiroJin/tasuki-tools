/**
 * 玄関の入口 `Root`（#738）。説明のページ（/about・/guide・/privacy・/contact）は `App` より前に分け、
 * ルームに接続しない（`App` の `useHubSync` が開く WebSocket を 1 本も作らない）。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { ScriptedWebSocket } from '@tasuki/test-css/scripted-web-socket';
import { Root } from '../../src/site/Root.js';

beforeEach(() => {
  ScriptedWebSocket.instances = [];
  vi.stubGlobal('WebSocket', ScriptedWebSocket);
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('Root', () => {
  it('Given /privacy/ / When Root を描く / Then h1 がデータの行方で、WebSocket を 1 つも作らない', () => {
    window.history.replaceState(null, '', '/privacy/');

    render(<Root />);

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('データの行方');
    expect(ScriptedWebSocket.instances).toHaveLength(0);
  });

  it('Given /about（末尾の / なし）/ When Root を描く / Then h1 が Tasuki について', () => {
    window.history.replaceState(null, '', '/about');

    render(<Root />);

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Tasuki について');
  });

  it('Given / / When Root を描く / Then 玄関の作成の画面とフッターが出る（フッターのリンクは target を持たない）', () => {
    window.history.replaceState(null, '', '/');

    render(<Root />);

    expect(screen.getByRole('button', { name: 'ルームを作る' })).toBeInTheDocument();
    const footer = screen.getByRole('contentinfo');
    const links = within(footer).getAllByRole('link');
    expect(links).toHaveLength(4);
    for (const a of links) expect(a.hasAttribute('target')).toBe(false);
  });

  it('Given /?room=ABC / When Root を描く / Then 説明のページではなく玄関が出る', () => {
    window.history.replaceState(null, '', '/?room=ABC');

    render(<Root />);

    expect(screen.queryByRole('heading', { level: 1, name: 'Tasuki について' })).toBeNull();
    // 玄関（App）は参加用 URL を見て接続を始める
    expect(ScriptedWebSocket.instances.length).toBeGreaterThan(0);
  });
});
