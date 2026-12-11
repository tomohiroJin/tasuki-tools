/**
 * 「使い方」（#738）。道具ごとの文が全道具ぶんあること・数字がコードの定数から来ることを見る。
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { GuidePage } from '../../src/site/GuidePage.js';
import { ROOM_IDLE_MINUTES } from '../../src/site/room-lifetime.js';
import { TOOL_GUIDE } from '../../src/site/tool-guide.js';
import { OFF_HAND_TOOLS, TOOLS } from '../../src/tools.js';

afterEach(cleanup);

/** 見出しのすぐ後ろの段落の字。 */
function paragraphAfter(heading: HTMLElement): string {
  return heading.nextElementSibling?.textContent ?? '';
}

describe('使い方のページ', () => {
  it('Given TOOL_GUIDE / When キーを見る / Then TOOLS と OFF_HAND_TOOLS の ID の集合と等しい', () => {
    const ids = [...TOOLS, ...OFF_HAND_TOOLS].map((t) => t.id).sort();
    expect(Object.keys(TOOL_GUIDE).sort()).toEqual(ids);
  });

  it('Given TOOL_GUIDE / When topic の文を読む / Then AI で作る説明を載せない（#763）', () => {
    expect(TOOL_GUIDE.topic).not.toContain('AI');
  });

  it('Given 使い方のページ / When 道具ごとの使い方を読む / Then 道具の名前の見出しごとに、その道具の文が出る', () => {
    render(<GuidePage />);

    for (const tool of [...TOOLS, ...OFF_HAND_TOOLS]) {
      const heading = screen.getByRole('heading', { level: 3, name: tool.name });
      expect(paragraphAfter(heading)).toBe(TOOL_GUIDE[tool.id]);
    }
  });

  it('Given 使い方のページ / When よくある質問の記録の段落を読む / Then recordsView を持つ札の名前を全部含む', () => {
    render(<GuidePage />);

    const text = paragraphAfter(screen.getByRole('heading', { level: 3, name: 'あとから結果を見られますか。' }));
    const withRecords = TOOLS.filter((t) => 'recordsView' in t);
    expect(withRecords.length).toBeGreaterThanOrEqual(5);
    for (const tool of withRecords) expect(text, tool.name).toContain(tool.name);
  });

  it('Given 使い方のページ / When ルームが消える時間を読む / Then ROOM_IDLE_MINUTES の値が出る', () => {
    render(<GuidePage />);

    const text = paragraphAfter(screen.getByRole('heading', { level: 3, name: 'ルームはいつ消えますか。' }));
    expect(text).toContain(`約 ${ROOM_IDLE_MINUTES} 分`);
  });

  it('Given 使い方のページ / When 道具ごとの節を見る / Then 道具の数だけ絵図（ToolIllustration）があり、どれも飾り（aria-hidden）で、節は t-<id> で引ける', () => {
    render(<GuidePage />);

    const tools = [...TOOLS, ...OFF_HAND_TOOLS];
    const arts = document.querySelectorAll('.site-guide-item svg.site-il');
    expect(arts).toHaveLength(tools.length);
    for (const art of arts) expect(art.getAttribute('aria-hidden')).toBe('true');
    for (const tool of tools) expect(document.getElementById(`t-${tool.id}`), `節 t-${tool.id}`).not.toBeNull();
  });

  it('Given 使い方のページ / When 3 つの手順を見る / Then 順番のある一覧（ol）で、手順ごとの絵は飾り', () => {
    render(<GuidePage />);

    const steps = screen.getAllByRole('list').find((l) => l.tagName === 'OL')!;
    expect(steps.querySelectorAll(':scope > li')).toHaveLength(3);
    expect(steps.querySelectorAll('svg[aria-hidden="true"]')).toHaveLength(3);
  });

  it('Given 使い方のページ / When ダイスの節を見る / Then 一覧を締める横長の 1 枚（--wide）で、ルームの画面から開くことを書く（#767）', () => {
    render(<GuidePage />);

    const items = [...document.querySelectorAll('.site-guide-item')];
    expect(items.at(-1)?.id).toBe('t-dice');
    expect(items.at(-1)?.classList.contains('site-guide-item--wide')).toBe(true);
    expect(items.filter((i) => i.classList.contains('site-guide-item--wide'))).toHaveLength(1);
    expect(TOOL_GUIDE.dice).toContain('ルームの画面から開きます');
  });
});
