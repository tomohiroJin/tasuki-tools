/**
 * 玄関の道具の一覧（`TOOLS`）が正本であることを確かめるテスト（#590）。
 *
 * `ToolId` は `TOOLS` の `id` から導く。手で書いた共用体と配列が食い違う余地を残さない。
 */
import { describe, expect, it } from 'vitest';
import { TOOL_DESTINATIONS, toolDestination } from '@tasuki/web-kit/room';
import { OFF_HAND_TOOLS, TOOLS, toolNameOf, type ToolId } from '../src/tools';

describe('TOOLS', () => {
  it('id に重複が無い', () => {
    const ids = TOOLS.map((tool) => tool.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('id は小文字の英字だけ（`?tool=` は大文字小文字を区別する）', () => {
    for (const tool of TOOLS) {
      expect(tool.id).toMatch(/^[a-z]+$/);
    }
  });

  it('Given 行き先の表 / When 札と札に載せない道具を並べて比べる / Then ID は下の並びと同じ順で、名前と公開パスも同じ（同じ値を 2 か所が持つので、ずれをここで止める・#677・#725・#573・#735）', () => {
    const tableIds = Object.keys(TOOL_DESTINATIONS);
    const all = [...TOOLS, ...OFF_HAND_TOOLS];
    const allIds: string[] = all.map((tool) => tool.id);
    // 表に無い道具・道具に無い表の行が無い（順も同じ）
    expect(allIds.filter((id) => !tableIds.includes(id))).toEqual([]);
    expect(tableIds.filter((id) => !allIds.includes(id))).toEqual([]);
    expect(allIds).toEqual(tableIds);
    expect(allIds).toEqual(['timer', 'poker', 'roulette', 'topic', 'agenda', 'checkin', 'track', 'vote', 'amida', 'memo', 'dice']);
    for (const tool of all) {
      expect({ name: tool.name, href: tool.href }).toEqual(toolDestination(tool.id));
    }
  });

  it('Given 札の 8 枚目 / When 読む / Then Quick Vote（一語は「投票」・意匠は ballot・記録の道を持たない・#573。#735 で後ろに Amida を足したので、末尾でなく 8 枚目で引く）', () => {
    const vote = TOOLS[7];
    expect(vote).toEqual({
      id: 'vote',
      pip: '投票',
      name: 'Quick Vote',
      summary: 'その場の問いに票を集める',
      href: '/vote/',
      zone: 'decide',
      mark: 'ballot',
    });
    expect('recordsView' in vote).toBe(false);
  });

  it('Given 札の 10 枚目 / When 読む / Then Memo（一語は「メモ」・区画は記録する・意匠は note・記録の道を持たない・#956）', () => {
    const memo = TOOLS[9];
    expect(memo).toEqual({
      id: 'memo',
      pip: 'メモ',
      name: 'Memo',
      summary: '調べたことを全員で書き残す',
      href: '/memo/',
      zone: 'record',
      mark: 'note',
    });
    expect(toolNameOf('memo')).toBe('Memo');
  });

  it('OFF_HAND_TOOLS は札（TOOLS）の ID と重ならない', () => {
    const cardIds: string[] = TOOLS.map((tool) => tool.id);
    for (const tool of OFF_HAND_TOOLS) expect(cardIds).not.toContain(tool.id);
  });

  it('Given toolNameOf / When timer と dice と zzz を引く / Then 札の名前・"Dice"・undefined', () => {
    expect(toolNameOf('timer')).toBe('TDD Mob Pro Timer');
    expect(toolNameOf('track')).toBe('Uchiwake');
    expect(toolNameOf('vote')).toBe('Quick Vote');
    expect(toolNameOf('amida')).toBe('Amida');
    expect(toolNameOf('dice')).toBe('Dice');
    expect(toolNameOf('zzz')).toBeUndefined();
    // 原型のプロパティ名を道具として引かない
    expect(toolNameOf('constructor')).toBeUndefined();
    expect(toolNameOf('')).toBeUndefined();
  });

  it('TOOLS に無い綴りは ToolId に代入できない', () => {
    // @ts-expect-error "Timer" は TOOLS の id ではない
    const wrong: ToolId = 'Timer';
    expect(TOOLS.map((tool) => tool.id)).not.toContain(wrong);
  });
});
