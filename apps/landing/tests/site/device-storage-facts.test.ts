/**
 * 「データの扱い」の端末に残るものの一覧が、コードの保存の名前の全部と一致することを確かめる（#738・S5）。
 *
 * 道具を足すたびに保存の名前が増える（#671・#672・#725）。ページを直し忘れると、「全部です」と書いたページが黙って嘘になる。
 * 読み方: `apps/*` と `packages/*` の `src` の製品コード（テストを除く `.ts`・`.tsx`）から、引用符の中で
 * `tasuki` に `.`・`:`・`-` が続く文字列と、`tdd-mob` で始まる文字列を引き、保存ではない一致（下の `NOT_STORAGE`）を引いた集合が
 * `DEVICE_STORAGE` の `key` の集合と等しい。
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { findRepoRoot } from '../support/repo-root.js';
import { describe, expect, it } from 'vitest';
import { DEVICE_STORAGE, STORAGE_SCREENS } from '../../src/site/device-storage.js';

const ROOT = findRepoRoot() + '/';

/** 保存ではない一致。理由つき。どれも製品コードに実在すること（死んだ除外を残さない）を下で見る。 */
const NOT_STORAGE: ReadonlyArray<{ readonly text: string; readonly reason: string }> = [
  { text: 'tdd-mob:preferences:v1', reason: '古い版の鍵。読まず書かず、見つけたら消すだけ（resume-identity.ts の clearLegacyPreferences）' },
  { text: 'tdd-mob:notify-changed', reason: '同じタブの中の知らせのイベント名（local-prefs.ts の NOTIFY_CHANGED_EVENT）' },
  { text: 'tasuki-track-long-running', reason: 'OS の通知の tag（track-web の notify.ts）' },
  { text: 'tasuki-dev-hub-redirect', reason: 'dev サーバーのプラグイン名（本番に入らない）' },
  { text: 'tasuki-takeaway-', reason: '持ち帰りの「.md で保存」のダウンロードの名前の頭（takeaway-markdown.ts。利用者が押したときにファイルを渡すだけで、ブラウザの保存領域には書かない。#741）' },
  { text: 'tasuki-takeaway-2026-12-07-1530.md', reason: '上のダウンロードの名前の例（takeaway-markdown.ts の注釈の中）' },
];

function productFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist') continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) productFiles(path, out);
    else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(path);
  }
  return out;
}

function scan(): Map<string, string[]> {
  const found = new Map<string, string[]>();
  for (const group of ['apps', 'packages']) {
    for (const pkg of readdirSync(join(ROOT, group))) {
      const src = join(ROOT, group, pkg, 'src');
      if (!statSync(join(ROOT, group, pkg)).isDirectory()) continue;
      try {
        if (!statSync(src).isDirectory()) continue;
      } catch {
        continue;
      }
      for (const file of productFiles(src)) {
        const text = readFileSync(file, 'utf8');
        for (const m of text.matchAll(/(["'`])(tasuki[.:-][A-Za-z0-9:._-]*|tdd-mob[A-Za-z0-9:._-]*)(\1|\$\{)/g)) {
          const key = m[2]!;
          found.set(key, [...(found.get(key) ?? []), file]);
        }
      }
    }
  }
  return found;
}

describe('端末に残るものの一覧はコードの保存の名前と一致する', () => {
  const found = scan();

  it('Given apps と packages の製品コード / When 保存の名前の字面を引き、除外の表を引く / Then DEVICE_STORAGE の key の集合と等しい', () => {
    const excluded = new Set(NOT_STORAGE.map((e) => e.text));
    const stored = [...found.keys()].filter((k) => !excluded.has(k)).sort();
    expect(stored).toEqual(DEVICE_STORAGE.map((e) => e.key).sort());
  });

  it('Given 引いた字面 / When 数える / Then 20 以上（走査が空振りしていない）', () => {
    expect(found.size).toBeGreaterThanOrEqual(20);
    expect(DEVICE_STORAGE.length).toBeGreaterThanOrEqual(20);
  });

  it('Given 除外の表 / When 各行を見る / Then どれも理由を持ち、どれも製品コードに実在する', () => {
    for (const e of NOT_STORAGE) {
      expect(e.reason.length, e.text).toBeGreaterThan(0);
      expect(found.has(e.text), `${e.text} が製品コードに無い（死んだ除外）`).toBe(true);
    }
  });

  it('Given DEVICE_STORAGE / When 見る / Then key は重ならず、どの行も使う画面が STORAGE_SCREENS にある', () => {
    const keys = DEVICE_STORAGE.map((e) => e.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const e of DEVICE_STORAGE) expect(STORAGE_SCREENS, e.key).toContain(e.screen);
  });
});
