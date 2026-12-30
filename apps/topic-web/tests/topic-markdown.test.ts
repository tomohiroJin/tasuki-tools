import { describe, expect, it } from 'vitest';
import { topicMarkdown } from '../src/topic-markdown';

const listOf = (...titles: string[]) => ({ items: titles.map((title, i) => ({ id: `t-${i + 1}`, title, votes: null, raised: false })), nextId: titles.length + 1 });
/** 一覧の無いお題だけの場合。 */
const only = (topic: { title: string; body: string }) => topicMarkdown({ topic, list: listOf() });

/**
 * 一覧（#448）。場のお題があれば 1 つの節にまとめ、無くても一覧だけで節を作る。
 */
describe('お題の一覧の Markdown', () => {
  it('Given 一覧だけ / When 作る / Then お題の節に番号つきで並ぶ', () => {
    expect(topicMarkdown({ topic: null, list: listOf('a', 'b') })).toBe('## お題\n\n1. a\n2. b');
  });

  it('Given 票数のある話題と無い話題 / When 作る / Then 票数を添える（0 票も。無いものは添えない）', () => {
    const list = listOf('a', 'b', 'c');
    const votes = [5, 0, null];
    expect(topicMarkdown({ topic: null, list: { ...list, items: list.items.map((i, at) => ({ ...i, votes: votes[at]! })) } })).toBe(
      '## お題\n\n1. a（5 票）\n2. b（0 票）\n3. c',
    );
  });

  it('Given 場のお題と一覧 / When 作る / Then 本文の後に一覧の小見出しで並ぶ', () => {
    expect(topicMarkdown({ topic: { title: 't', body: '本文' }, list: listOf('a') })).toBe(
      '## お題\n\n### t\n\n本文\n\n### お題の一覧\n\n1. a',
    );
  });

  it('Given 記号を含む話題 / When 作る / Then 記号を逃がす', () => {
    expect(topicMarkdown({ topic: null, list: listOf('**x** [y]', '- z') })).toBe('## お題\n\n1. \\*\\*x\\*\\* \\[y\\]\n2. \\- z');
  });

  it('Given 本文のフェンスが閉じていない / When 一覧を足す / Then 閉じてから一覧を置く（一覧がコードに飲まれない）', () => {
    expect(topicMarkdown({ topic: { title: 't', body: '````\ncode' }, list: listOf('a') })).toBe(
      '## お題\n\n### t\n\n````\ncode\n````\n\n### お題の一覧\n\n1. a',
    );
  });

  it('Given お題も一覧も無い / When 作る / Then 見出しだけ', () => {
    expect(topicMarkdown({ topic: null, list: listOf() })).toBe('## お題');
  });
});

/**
 * 持ち帰りに入れる場のお題の Markdown（#741）。見出しの段は 2 段目（`## お題`）から始め、
 * 題は 3 段目、本文の見出しは 3 段下げて（6 段で止める）貼った先の全文の見出しの木を崩さない。
 */
describe('場のお題の Markdown', () => {
  it('Given 題と本文 / When 作る / Then 見出し・題・本文を空行でつなぐ', () => {
    expect(only({ title: 'FizzBuzz', body: '3 の倍数なら Fizz' })).toBe('## お題\n\n### FizzBuzz\n\n3 の倍数なら Fizz');
  });

  it('Given 本文が空 / When 作る / Then 題までで終わる', () => {
    expect(only({ title: 'FizzBuzz', body: '' })).toBe('## お題\n\n### FizzBuzz');
  });

  it('Given 本文の末尾に空白と改行がある / When 作る / Then 末尾の空白を落とす', () => {
    expect(only({ title: 'a', body: '本文\n\n  \n' })).toBe('## お題\n\n### a\n\n本文');
  });

  it('Given 本文に見出しがある / When 作る / Then 3 段下げる', () => {
    const md = only({ title: 't', body: '# 一\n## 二\n### 三' });
    expect(md).toBe('## お題\n\n### t\n\n#### 一\n##### 二\n###### 三');
  });

  it('Given 4 段以上の見出し / When 作る / Then 6 段で止める', () => {
    const md = only({ title: 't', body: '#### 四\n##### 五\n###### 六' });
    expect(md.split('\n').slice(4)).toEqual(['###### 四', '###### 五', '###### 六']);
  });

  it('Given 行頭が # でも見出しでない行 / When 作る / Then 書き換えない', () => {
    const md = only({ title: 't', body: '#タグ\n####### 七\n 本文の # 記号' });
    expect(md.split('\n').slice(4)).toEqual(['#タグ', '####### 七', ' 本文の # 記号']);
  });

  it('Given 3 字までの字下げの見出し / When 作る / Then 字下げを保って下げる', () => {
    const md = only({ title: 't', body: '   # 一' });
    expect(md.split('\n')[4]).toBe('   #### 一');
  });

  it('Given 4 字の字下げ（コードの塊） / When 作る / Then 書き換えない', () => {
    const md = only({ title: 't', body: '    # 一' });
    expect(md.split('\n')[4]).toBe('    # 一');
  });

  it('Given フェンスの中に # の行がある / When 作る / Then フェンスの中は下げない', () => {
    const body = '# 外\n```sh\n# コメント\n```\n# 外 2';
    const lines = only({ title: 't', body }).split('\n').slice(4);
    expect(lines).toEqual(['#### 外', '```sh', '# コメント', '```', '#### 外 2']);
  });

  it('Given ~~~ のフェンスと長いフェンス / When 作る / Then 同じ種類で閉じるまで下げない', () => {
    const body = '~~~\n# a\n```\n# b\n~~~\n````\n# c\n```\n# d\n````\n# e';
    const lines = only({ title: 't', body }).split('\n').slice(4);
    expect(lines).toEqual(['~~~', '# a', '```', '# b', '~~~', '````', '# c', '```', '# d', '````', '#### e']);
  });

  it('Given 1 行で閉じたコード / When 一覧を足す / Then フェンスと見なさず、後ろの見出しも下げる', () => {
    const body = '```npm test``` を流す\n# 見出し';
    expect(topicMarkdown({ topic: { title: 't', body }, list: listOf('a') })).toBe(
      '## お題\n\n### t\n\n```npm test``` を流す\n#### 見出し\n\n### お題の一覧\n\n1. a',
    );
  });

  it('Given 閉じないフェンス / When 作る / Then 以降は下げない', () => {
    const lines = only({ title: 't', body: '```\n# a\n# b' }).split('\n').slice(4);
    expect(lines).toEqual(['```', '# a', '# b']);
  });

  it('Given 題に Markdown の記号・改行がある / When 作る / Then 逃がして 1 行にする', () => {
    const md = only({ title: '**強調** [リンク](x)\n# 見出し', body: '' });
    expect(md.split('\n')[2]).toBe('### \\*\\*強調\\*\\* \\[リンク\\](x) \\# 見出し');
  });

  it('Given 題が - や数字の括弧で始まる / When 作る / Then 列に読まれないよう逃がす', () => {
    expect(only({ title: '- a', body: '' }).split('\n')[2]).toBe('### \\- a');
    expect(only({ title: '1) a', body: '' }).split('\n')[2]).toBe('### 1\\) a');
  });

  it('Given 本文に HTML やリンクがある / When 作る / Then 書き換えない（貼る先の解釈に任せる）', () => {
    const body = '<img src=x onerror=alert(1)> [a](http://x)';
    expect(only({ title: 't', body }).endsWith(body)).toBe(true);
  });

  it('Given CRLF の本文 / When 作る / Then 改行を LF にそろえて見出しを下げる', () => {
    const md = only({ title: 't', body: '# 一\r\n本文' });
    expect(md).toBe('## お題\n\n### t\n\n#### 一\n本文');
  });
});
