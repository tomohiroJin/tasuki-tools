/**
 * 持ち帰りの全文の組み立て（#741・設計 §5）。純粋な関数なので、手で書いた期待の文字列と比べる。
 * オラクルは組み立ての実装の定数を引かない（道具の名前と顔ぶれだけは、玄関の道具の一覧から取る）。
 */
import { OFF_HAND_TOOLS, TOOLS, toolNameOf } from '../../src/tools';
import { describe, expect, it } from 'vitest';
import { outsideBase } from '@tasuki/test-css/font-base';
import {
  closeOpenFence,
  composeTakeaway,
  pendingCount,
  sectionLabel,
  takeawayFileName,
  takeawayHeading,
  takenMarks,
  type TakeawaySectionView,
} from '../../src/hub/takeaway-markdown.js';

const NAMES: Record<string, string> = { poker: 'Planning Poker', timer: 'TDD Mob Pro Timer', checkin: 'Check-in Cards' };
const toolName = (id: string): string | undefined => NAMES[id];
const section = (tool: string, slot: string, markdown: string, putAt = 1): TakeawaySectionView => ({ tool, slot, markdown, putAt });
const heading = { dateText: '2026-12-07', title: '' };

describe('composeTakeaway', () => {
  it('Given 節が 0 / When まとめる / Then 空文字', () => {
    expect(composeTakeaway([], heading, toolName)).toBe('');
  });

  it('Given 節が 2 つ / When まとめる / Then 題の行・空行・節・空行・節の順で末尾に改行 1 つ', () => {
    const out = composeTakeaway(
      [section('poker', 'estimates', '## 見積もり\n- A: 3\n\n\n'), section('checkin', 'checkin', '## チェックイン\n- B')],
      { dateText: '2026-12-07', title: 'リファインメント' },
      toolName,
    );
    expect(out).toBe('# 2026-12-07 リファインメント（Tasuki）\n\n## 見積もり\n- A: 3\n\n## チェックイン\n- B\n');
  });

  it('Given 1 行目が ## で始まらない節（timer の形） / When まとめる / Then 前に ## と道具の名前を足す', () => {
    const out = composeTakeaway([section('timer', 'session', 'セッションまとめ\n- 5 分')], heading, toolName);
    expect(out).toBe('# 2026-12-07 会のまとめ（Tasuki）\n\n## TDD Mob Pro Timer\n\nセッションまとめ\n- 5 分\n');
  });

  it('Given ## で始まる節 / When まとめる / Then 見出しを足さない', () => {
    const out = composeTakeaway([section('poker', 'estimates', '## 見積もり\n- A')], heading, toolName);
    expect(out).toBe('# 2026-12-07 会のまとめ（Tasuki）\n\n## 見積もり\n- A\n');
  });

  it('Given 先頭に空行のある ## の節 / When まとめる / Then 最初の空でない行で判定し足さない', () => {
    const out = composeTakeaway([section('poker', 'estimates', '\n\n## 見積もり\n- A')], heading, toolName);
    expect(out).not.toContain('## Planning Poker');
  });

  it('Given 節の中に # の行 / When まとめる / Then 書き換えない', () => {
    const out = composeTakeaway([section('poker', 'x', '## 見出し\n# 大きな見出し\n### 小')], heading, toolName);
    expect(out).toContain('\n# 大きな見出し\n### 小\n');
  });

  it('Given 知らない道具の綴り / When 見出しが要る / Then 綴りをそのまま見出しに使う', () => {
    const out = composeTakeaway([section('futuretool', 'x', '本文')], heading, toolName);
    expect(out).toBe('# 2026-12-07 会のまとめ（Tasuki）\n\n## futuretool\n\n本文\n');
  });

  it('Given 節の中身にコードや名前らしきもの / When まとめる / Then 書き換えず逃がさない', () => {
    const out = composeTakeaway([section('poker', 'x', '## a\n<img src=x onerror=alert(1)> [x](javascript:1)')], heading, toolName);
    expect(out).toContain('<img src=x onerror=alert(1)> [x](javascript:1)');
  });
});

describe('takeawayHeading', () => {
  it('Given 題が空 / Then 会のまとめ', () => {
    expect(takeawayHeading('2026-12-07', '')).toBe('# 2026-12-07 会のまとめ（Tasuki）');
  });

  it('Given 空白だけの題 / Then 会のまとめ', () => {
    expect(takeawayHeading('2026-12-07', '  \t ')).toBe('# 2026-12-07 会のまとめ（Tasuki）');
  });

  it.each(['\n', '\r\n', '\r', '\u2028', '\u2029'])('Given 題に改行 %j / Then 空白 1 つに替える', (nl) => {
    expect(takeawayHeading('2026-12-07', `あ${nl}い`)).toBe('# 2026-12-07 あ い（Tasuki）');
  });

  it('Given 前後に空白のある題 / Then 落とす', () => {
    expect(takeawayHeading('2026-12-07', '  題  ')).toBe('# 2026-12-07 題（Tasuki）');
  });

  it('Given 60 字を超える題 / Then 60 字で切る', () => {
    expect(takeawayHeading('2026-12-07', 'あ'.repeat(70))).toBe(`# 2026-12-07 ${'あ'.repeat(60)}（Tasuki）`);
  });
});

describe('closeOpenFence（開いたままのコードフェンスを節の終わりで閉じる）', () => {
  it.each([
    ['バッククォート 3 つ（言語つき）', '本文\n```js\nconst a = 1;', '本文\n```js\nconst a = 1;\n```'],
    ['チルダ 3 つ', '本文\n~~~\ncode', '本文\n~~~\ncode\n~~~'],
    ['4 つのフェンスは 4 つで閉じる', '````md\n```js\nx', '````md\n```js\nx\n````'],
    ['5 つのチルダは 5 つで閉じる', '~~~~~\nx', '~~~~~\nx\n~~~~~'],
    ['字下げ 3 つまでは開き', '   ```\nx', '   ```\nx\n```'],
    ['開きだけで中身が無い', '```', '```\n```'],
  ])('Given %s / When 閉じる / Then 開きと同じ記号・長さの閉じを 1 行足す', (_label, input, expected) => {
    expect(closeOpenFence(input)).toBe(expected);
  });

  it.each([
    ['閉じてある', '```js\nx\n```'],
    ['チルダで閉じてある', '~~~\nx\n~~~'],
    ['開きより長い閉じ', '```\nx\n`````'],
    ['閉じの後ろの空白', '```\nx\n```  '],
    ['フェンスが無い', '# 見出し\n本文'],
    ['字下げ 4 つは開きでない（インデントのコード）', '    ```\nx'],
    ['バッククォートの開きの後ろにバッククォート（インラインのコード）', '```a`b\nx'],
    ['2 つは足りない', '``\nx'],
    ['2 つのフェンスが続けて閉じてある', '```\na\n```\n\n~~~\nb\n~~~'],
  ])('Given %s / When 閉じる / Then そのまま', (_label, input) => {
    expect(closeOpenFence(input)).toBe(input);
  });

  it.each([
    ['短い並びは閉じでない', '````\nx\n```', '````\nx\n```\n````'],
    ['別の記号は閉じでない', '```\nx\n~~~', '```\nx\n~~~\n```'],
    ['閉じの後ろに字がある行は閉じでない', '```\nx\n``` y', '```\nx\n``` y\n```'],
    ['フェンスの中のチルダの開きは入れ子にならない', '```\n~~~\nx\n~~~', '```\n~~~\nx\n~~~\n```'],
    ['閉じてから別のフェンスが開く', '```\na\n```\n~~~\nb', '```\na\n```\n~~~\nb\n~~~'],
  ])('Given %s（入れ子のように見える形） / When 閉じる / Then 外側の開きだけを閉じる', (_label, input, expected) => {
    expect(closeOpenFence(input)).toBe(expected);
  });
});

describe('closeOpenFence（リスト・引用の中のフェンス・#741 の 4 回目 V3）', () => {
  it.each([
    ['リストの項目の中（2 字下げ）は同じ字下げで閉じる', '- 手順\n  ```sh\n  npm i', '- 手順\n  ```sh\n  npm i\n  ```'],
    ['番号つきのリストの項目の中（3 字下げ）', '1. 手順\n   ```sh\n   npm i', '1. 手順\n   ```sh\n   npm i\n   ```'],
    ['リストの項目の 1 行目にフェンス', '- ```sh\n  npm i', '- ```sh\n  npm i\n  ```'],
    ['入れ子のリストの中', '- a\n  - b\n    ```sh\n    x', '- a\n  - b\n    ```sh\n    x\n    ```'],
    ['引用の中は引用の印つきで閉じる', '> ```js\n> const a = 1;', '> ```js\n> const a = 1;\n> ```'],
    ['リストが終わってから開いたフェンスは字下げなしで閉じる', '- a\n\n```js\nx', '- a\n\n```js\nx\n```'],
  ])('Given %s / When 閉じる / Then 開きと同じ字下げ・印の閉じを足す', (_label, input, expected) => {
    expect(closeOpenFence(input)).toBe(expected);
  });

  it.each([
    ['次のリスト項目で終わる（正しい Markdown）', '- 手順\n  ```sh\n  npm i\n- 次の手順'],
    ['リストの外の行で終わる', '- 手順\n  ```sh\n  npm i\nあと'],
    ['リストの中で閉じてある', '- 手順\n  ```sh\n  npm i\n  ```'],
    ['空の行をはさんでも次のリスト項目で終わる', '- 手順\n  ```sh\n  npm i\n\n- 次の手順'],
    ['引用が終わる（引用の印の無い行）', '> ```js\n> const a = 1;\n\n本文'],
    ['引用の中で閉じてある', '> ```js\n> x\n> ```'],
    ['引用が終わる（印の無い字の行）', '> ```js\n> x\n本文'],
  ])('Given %s / When 閉じる / Then 何も足さない（閉じとみなす）', (_label, input) => {
    expect(closeOpenFence(input)).toBe(input);
  });

  it('Given リストの項目の中で開いたままのフェンスの節と後ろの節 / When まとめる / Then 閉じの行は項目の中にあり、後ろの ## はフェンスの外', () => {
    const out = composeTakeaway(
      [section('topic', 'topic', '## お題\n\n- 手順\n  ```sh\n  npm i'), section('poker', 'estimates', '## 見積もり\n- A: 3')],
      { dateText: '2026-12-07', title: '' },
      toolName,
    );
    expect(out).toContain('  npm i\n  ```\n\n## 見積もり');
  });
});

describe('composeTakeaway: 開いたままのフェンスが後ろの節を飲み込まない', () => {
  it('Given 先の節がフェンスを閉じずに終わる / When まとめる / Then 先の節の中で閉じ、後ろの ## は外にある', () => {
    const out = composeTakeaway(
      [section('topic', 'topic', '## お題\n\n```js\nconst a = 1;'), section('poker', 'estimates', '## 見積もり\n- A: 3')],
      heading,
      toolName,
    );
    expect(out).toBe('# 2026-12-07 会のまとめ（Tasuki）\n\n## お題\n\n```js\nconst a = 1;\n```\n\n## 見積もり\n- A: 3\n');
  });

  it('Given チルダのフェンスが開いたまま終わる / When まとめる / Then 閉じる（どの道具の節でも効く）', () => {
    const out = composeTakeaway([section('poker', 'estimates', '## a\n~~~~\nx'), section('checkin', 'checkin', '## b')], heading, toolName);
    expect(out).toContain('## a\n~~~~\nx\n~~~~\n\n## b\n');
  });

  it('Given timer の形（見出しの無い節）が開いたまま終わる / When まとめる / Then 道具の見出しを足したうえで閉じる', () => {
    const out = composeTakeaway([section('timer', 'session', '```\nx'), section('poker', 'estimates', '## a')], heading, toolName);
    expect(out).toContain('## TDD Mob Pro Timer\n\n```\nx\n```\n\n## a\n');
  });
});

describe('takeawayFileName', () => {
  it('Given 日時 / Then tasuki-takeaway-日付-時分.md（ルームのコードを入れない）', () => {
    expect(takeawayFileName('2026-12-07 15:30')).toBe('tasuki-takeaway-2026-12-07-1530.md');
  });
});

describe('sectionLabel', () => {
  it('Given 最初の空でない行が ## / Then その後ろ', () => {
    expect(sectionLabel(section('poker', 'x', '\n## 見積もりの記録\n本文'), toolName)).toBe('見積もりの記録');
  });

  it('Given ## で始まらない / Then その行そのもの（道具の名前を繰り返さない）', () => {
    expect(sectionLabel(section('timer', 'x', 'セッションまとめ'), toolName)).toBe('セッションまとめ');
  });

  it('Given 空の行しか無い / Then 道具の名前（知らなければ綴り）', () => {
    expect(sectionLabel(section('timer', 'x', '\n  \n'), toolName)).toBe('TDD Mob Pro Timer');
    expect(sectionLabel(section('zzz', 'x', ''), toolName)).toBe('zzz');
  });

  it('Given 60 字を超える見出し / Then 60 字で切る', () => {
    expect(sectionLabel(section('poker', 'x', `## ${'あ'.repeat(70)}`), toolName)).toBe('あ'.repeat(60));
  });
});

/**
 * 全道具・全部の枠の見出し（一覧で道具の名前の隣に並ぶ）。各道具の Markdown の 1 行目は、手で写した（玄関は道具の関数を読めない）。
 * 見出しが重複せず、道具の名前を繰り返さないことを固定する（#741 の 3 回目の直し）。あみだは #735 で足した。
 */
describe('sectionLabel: 全道具・全部の枠の見出し', () => {
  /** [道具, 枠, 道具が作る Markdown の 1 行目, 一覧の見出し] */
  const TABLE: readonly (readonly [string, string, string, string])[] = [
    ['agenda', 'summary', '## 進行タイマー（2026-12-07 10:48）', '進行タイマー（2026-12-07 10:48）'],
    // amida-core の markdownHeading（`## あみだくじ N 回目`）を手で写した
    ['amida', 'result', '## あみだくじ 3 回目', 'あみだくじ 3 回目'],
    ['checkin', 'checkin', '## チェックイン・チェックアウトの記録（2026-12-07 10:02）', 'チェックインの記録（2026-12-07 10:02）'],
    ['checkin', 'checkout', '## チェックイン・チェックアウトの記録（2026-12-07 10:30）', 'チェックアウトの記録（2026-12-07 10:30）'],
    ['dice', 'log', '## ダイスのログ（2026-12-07 14:05）', 'ダイスのログ（2026-12-07 14:05）'],
    ['poker', 'estimates', '## 見積もりの記録', '見積もりの記録'],
    ['roulette', 'result', '## 進行役ルーレットの結果（2026-12-07 11:00）', '進行役ルーレットの結果（2026-12-07 11:00）'],
    ['timer', 'session', 'セッションまとめ', 'セッションまとめ'],
    ['topic', 'topic', '## お題', 'お題'],
    ['track', 'breakdown', '## うちわけ（2026-12-07 09:00–10:00）', 'うちわけ（2026-12-07 09:00–10:00）'],
    // vote-core の markdown の見出し（`## 投票の結果`）を手で写した
    ['vote', 'result', '## 投票の結果', '投票の結果'],
  ];
  const labels = TABLE.map(([tool, slot, first]) => sectionLabel(section(tool, slot, `${first}\n\n本文`), toolNameOf));

  it('Given 全道具の枠 / When 見出しを引く / Then 手で書いた見出しと一致し、表に道具の抜けが無い', () => {
    expect(labels).toEqual(TABLE.map((row) => row[3]));
    const listed: string[] = [...TOOLS, ...OFF_HAND_TOOLS].map((tool) => tool.id);
    // メモ（#956）は、持ち帰りに入れる口がまだ無いので、表に行を持たない。口を足す変更で、行を足してこの除外を外す
    expect([...new Set(TABLE.map((row) => row[0]))].sort()).toEqual(listed.filter((id) => id !== 'memo').sort());
  });

  it('Given 全部の見出し / When 比べる / Then 重複が無い（チェックインとチェックアウトも別の字）', () => {
    expect(new Set(labels).size).toBe(labels.length);
  });

  it('Given 全部の見出し / When 道具の名前と比べる / Then 道具の名前と同じ字・道具の名前から始まる字は無い（同語反復を作らない）', () => {
    TABLE.forEach(([tool], i) => {
      const name = toolNameOf(tool)!;
      expect(name, `${tool} は道具の一覧に無い`).toBeDefined();
      expect(labels[i], `${tool} の見出しが道具の名前と同じ`).not.toBe(name);
      expect(labels[i]!.startsWith(name), `${tool} の見出しが道具の名前で始まる`).toBe(false);
    });
  });

  it('Given 全部の見出し / When 常用の層の範囲に当てる / Then 外れる字は無い（210KB の ext 層を読み込ませない）', () => {
    expect(outsideBase(labels)).toEqual([]);
  });
});

describe('pendingCount / takenMarks', () => {
  const a = section('poker', 'estimates', '## a', 100);
  const b = section('checkin', 'checkin', '## b', 200);

  it('Given 何も持ち帰っていない / Then 全部', () => {
    expect(pendingCount([a, b], new Set())).toBe(2);
  });

  it('Given 全部を持ち帰った / Then 0', () => {
    expect(pendingCount([a, b], takenMarks([a, b]))).toBe(0);
  });

  it('Given コピーした後に 1 節を入れ直した（putAt が変わった） / Then 1', () => {
    const taken = takenMarks([a, b]);
    expect(pendingCount([a, { ...b, putAt: 300 }], taken)).toBe(1);
  });

  it('Given 同じ枠でも道具が違う / Then 別の節として数える', () => {
    const c = section('poker', 'checkin', '## c', 200);
    expect(pendingCount([b, c], takenMarks([b]))).toBe(1);
  });
});
