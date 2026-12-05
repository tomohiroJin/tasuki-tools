/**
 * 公開パスの 4 か所を揃えるテスト（#91 spec §5.6）。
 *
 * timer の `apps/timer-web/test/ui/room-url.test.ts` が #76 F-1 の再発防止に持つ
 * 3 点比較と同じ考え方。**4 か所のうち 1 つでも取り残すと白画面か 404 になる**のに、
 * 揃っていることを機械で見る場所が無かった。
 */
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { OFF_HAND_TOOLS, TOOLS } from '../src/tools.js';
import { LOCATIONS } from './support/tool-locations.js';

const REPO_ROOT = path.resolve(__dirname, '../../..');


const read = (rel: string): string => readFileSync(path.join(REPO_ROOT, rel), 'utf8');

/**
 * @requirements #91 spec §5.6（公開パスは 4 か所を揃える）
 */
describe.each(TOOLS.map((tool) => [tool.id, tool.href] as const))('%s の公開パス', (id, href) => {
  const where = LOCATIONS[id];

  it('Given tools.ts の札 / When 置き場を引く / Then アプリと配備資材の対応がある（鍵は ToolId なので足し忘れは型でも落ちる）', () => {
    expect(where).toBeDefined();
  });

  it('Given 札の href / When vite の base・app.env・Caddy 断片を読む / Then どれも同じ公開パスを指す', () => {
    // Given
    const { app, deploy } = where;
    // When
    // 引用符は一重・二重の両方を拾う（timer は `base: "/timer/"`、poker と topic は一重）
    const base = /base:\s*['"]([^'"]+)['"]/.exec(read(`apps/${app}/vite.config.ts`))?.[1];
    const publicPath = /^PUBLIC_PATH=(.+)$/m.exec(read(`deploy/${deploy}/app.env`))?.[1];
    const caddyDir = path.join(REPO_ROOT, 'deploy', deploy, 'caddy');
    const fragments = readdirSync(caddyDir).map((name) => readFileSync(path.join(caddyDir, name), 'utf8')).join('\n');
    // Then
    expect(base).toBe(href);
    expect(publicPath).toBe(href);
    expect(fragments).toContain(`handle_path ${href}*`);
  });
});

/**
 * 札に載せない道具（`OFF_HAND_TOOLS`）の公開パスも、現物（vite の base・app.env・Caddy 断片）と揃える（#725）。
 * 戻り先の許可の一覧に載せた値が現物とずれると、名乗ったあとに 404 へ戻してしまう。
 */
const OFF_HAND_LOCATIONS: Readonly<
  Record<(typeof OFF_HAND_TOOLS)[number]['id'], { readonly app: string; readonly deploy: string }>
> = {
  dice: { app: 'dice-web', deploy: 'dice' },
};

describe.each(OFF_HAND_TOOLS.map((tool) => [tool.id, tool.href] as const))('札に載せない %s の公開パス', (id, href) => {
  it('Given 札に載せない道具の表 / When vite の base・app.env・Caddy 断片を読む / Then どれも同じ公開パスを指す', () => {
    // Given
    const where = OFF_HAND_LOCATIONS[id];
    // When
    const base = /base:\s*['"]([^'"]+)['"]/.exec(read(`apps/${where.app}/vite.config.ts`))?.[1];
    const publicPath = /^PUBLIC_PATH=(.+)$/m.exec(read(`deploy/${where.deploy}/app.env`))?.[1];
    const caddyDir = path.join(REPO_ROOT, 'deploy', where.deploy, 'caddy');
    const fragments = readdirSync(caddyDir).map((name) => readFileSync(path.join(caddyDir, name), 'utf8')).join('\n');
    // Then
    expect(base).toBe(href);
    expect(publicPath).toBe(href);
    expect(fragments).toContain(`handle_path ${href}*`);
  });

  it('Given 札に載せない道具 / When 札の ID と比べる / Then 札と ID が重ならない', () => {
    expect(TOOLS.map((tool): string => tool.id)).not.toContain(id);
  });
});

/**
 * @requirements #429（札の左上の一語は札ごとに違う。同じ語が 2 枚あると見分けにくい）
 */
describe('札の pip', () => {
  it('Given tools.ts の札 / When pip を集める / Then 重複がなく、進行タイマーは「予定」', () => {
    // Given / When
    const pips = TOOLS.map((tool) => tool.pip);
    // Then
    expect(new Set(pips).size).toBe(pips.length);
    expect(TOOLS.find((tool) => tool.id === 'agenda')?.pip).toBe('予定');
  });
});
