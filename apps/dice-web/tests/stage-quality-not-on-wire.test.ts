/**
 * 見た目（材質と軽い表示）の選びは、その人の端末だけのもの（利用者の決め 2026-12-07・設計 §4.7）。
 * wire・サーバーには乗せず、ほかの人の画面には効かない（A が振って B が見るとき、B の画面は B が選んだ見た目で描く）。
 * 静的に、wire のスキーマ（`packages/protocol`・`packages/dice-core`）とサーバーのダイスの処理（`apps/tasuki-sync` の dice の各ファイル）に、
 * 見た目の項目・名前が無いことを固定する（直接見る動きは E2E `dice-stage.spec.ts`）。
 */
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

function sourcesUnder(rel: string, only?: RegExp): string[] {
  const out: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.ts') && (only === undefined || only.test(entry.name))) out.push(full);
    }
  };
  walk(path.join(REPO_ROOT, rel));
  return out;
}

/** 見た目の項目・名前（材質と軽い表示の選びと、その保存の名前） */
const QUALITY_NAMES = /stage-?numerals|DiceNumerals|DICE_NUMERALS|\bnumerals\b|\bkanji\b|\bdaiji\b|\broman\b|stage-?quality|StageQuality|DICE_MATERIALS|\bquality\b|\bmaterial\b|\bcrystal\b|\bgem\b|\bmetal\b|\bstone\b|\bwood\b|\bbone\b|'lite'|\blite\??\s*:/i;

describe('見た目の選びは wire に乗らない', () => {
  it.each(['material: v.string(),', 'numerals: v.string(),', "v.picklist(['digits', 'kanji'])", "v.picklist(['digits', 'daiji'])", "v.picklist(['digits', 'roman'])", 'lite: v.boolean(),', 'readonly lite?: boolean;', "v.picklist(['standard', 'crystal'])", "look: v.picklist(['standard', 'gem'])", "look: v.picklist(['standard', 'metal'])", "look: v.picklist(['standard', 'stone'])", "look: v.picklist(['standard', 'wood'])", "look: v.picklist(['standard', 'bone'])"])('対照: 漏れた形 %s を検査が拾う', (leak) => {
    expect(QUALITY_NAMES.test(leak)).toBe(true);
  });

  const targets = [
    ...sourcesUnder('packages/protocol/src'),
    ...sourcesUnder('packages/dice-core/src'),
    ...sourcesUnder('apps/tasuki-sync/src', /dice/i),
  ];

  it('Given wire のスキーマとサーバーのダイスの処理 / When 見た目の名前を探す / Then 1 つも無い', () => {
    expect(targets.length, '調べる対象が在る').toBeGreaterThan(8);
    const hits = targets.flatMap((file) => (QUALITY_NAMES.test(readFileSync(file, 'utf8')) ? [path.relative(REPO_ROOT, file)] : []));
    expect(hits).toEqual([]);
  });
});
