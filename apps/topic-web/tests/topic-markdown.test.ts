import { describe, expect, it } from 'vitest';
import { topicMarkdown } from '../src/topic-markdown';

/**
 * 持ち帰りに入れる場のお題の Markdown（#741）。見出しの段は 2 段目（`## お題`）から始め、
 * 題は 3 段目、本文の見出しは 3 段下げて（6 段で止める）貼った先の全文の見出しの木を崩さない。
 */
describe('場のお題の Markdown', () => {
  it('Given 題と本文 / When 作る / Then 見出し・題・本文を空行でつなぐ', () => {
    expect(topicMarkdown({ title: 'FizzBuzz', body: '3 の倍数なら Fizz' })).toBe('## お題\n\n### FizzBuzz\n\n3 の倍数なら Fizz');
  });

  it('Given 本文が空 / When 作る / Then 題までで終わる', () => {
    expect(topicMarkdown({ title: 'FizzBuzz', body: '' })).toBe('## お題\n\n### FizzBuzz');
  });

  it('Given 本文の末尾に空白と改行がある / When 作る / Then 末尾の空白を落とす', () => {
    expect(topicMarkdown({ title: 'a', body: '本文\n\n  \n' })).toBe('## お題\n\n### a\n\n本文');
  });

  it('Given 本文に見出しがある / When 作る / Then 3 段下げる', () => {
    const md = topicMarkdown({ title: 't', body: '# 一\n## 二\n### 三' });
    expect(md).toBe('## お題\n\n### t\n\n#### 一\n##### 二\n###### 三');
  });

  it('Given 4 段以上の見出し / When 作る / Then 6 段で止める', () => {
    const md = topicMarkdown({ title: 't', body: '#### 四\n##### 五\n###### 六' });
    expect(md.split('\n').slice(4)).toEqual(['###### 四', '###### 五', '###### 六']);
  });

  it('Given 行頭が # でも見出しでない行 / When 作る / Then 書き換えない', () => {
    const md = topicMarkdown({ title: 't', body: '#タグ\n####### 七\n 本文の # 記号' });
    expect(md.split('\n').slice(4)).toEqual(['#タグ', '####### 七', ' 本文の # 記号']);
  });

  it('Given 3 字までの字下げの見出し / When 作る / Then 字下げを保って下げる', () => {
    const md = topicMarkdown({ title: 't', body: '   # 一' });
    expect(md.split('\n')[4]).toBe('   #### 一');
  });

  it('Given 4 字の字下げ（コードの塊） / When 作る / Then 書き換えない', () => {
    const md = topicMarkdown({ title: 't', body: '    # 一' });
    expect(md.split('\n')[4]).toBe('    # 一');
  });

  it('Given フェンスの中に # の行がある / When 作る / Then フェンスの中は下げない', () => {
    const body = '# 外\n```sh\n# コメント\n```\n# 外 2';
    const lines = topicMarkdown({ title: 't', body }).split('\n').slice(4);
    expect(lines).toEqual(['#### 外', '```sh', '# コメント', '```', '#### 外 2']);
  });

  it('Given ~~~ のフェンスと長いフェンス / When 作る / Then 同じ種類で閉じるまで下げない', () => {
    const body = '~~~\n# a\n```\n# b\n~~~\n````\n# c\n```\n# d\n````\n# e';
    const lines = topicMarkdown({ title: 't', body }).split('\n').slice(4);
    expect(lines).toEqual(['~~~', '# a', '```', '# b', '~~~', '````', '# c', '```', '# d', '````', '#### e']);
  });

  it('Given 閉じないフェンス / When 作る / Then 以降は下げない', () => {
    const lines = topicMarkdown({ title: 't', body: '```\n# a\n# b' }).split('\n').slice(4);
    expect(lines).toEqual(['```', '# a', '# b']);
  });

  it('Given 題に Markdown の記号・改行がある / When 作る / Then 逃がして 1 行にする', () => {
    const md = topicMarkdown({ title: '**強調** [リンク](x)\n# 見出し', body: '' });
    expect(md.split('\n')[2]).toBe('### \\*\\*強調\\*\\* \\[リンク\\](x) \\# 見出し');
  });

  it('Given 題が - や数字の括弧で始まる / When 作る / Then 列に読まれないよう逃がす', () => {
    expect(topicMarkdown({ title: '- a', body: '' }).split('\n')[2]).toBe('### \\- a');
    expect(topicMarkdown({ title: '1) a', body: '' }).split('\n')[2]).toBe('### 1\\) a');
  });

  it('Given 本文に HTML やリンクがある / When 作る / Then 書き換えない（貼る先の解釈に任せる）', () => {
    const body = '<img src=x onerror=alert(1)> [a](http://x)';
    expect(topicMarkdown({ title: 't', body }).endsWith(body)).toBe(true);
  });

  it('Given CRLF の本文 / When 作る / Then 改行を LF にそろえて見出しを下げる', () => {
    const md = topicMarkdown({ title: 't', body: '# 一\r\n本文' });
    expect(md).toBe('## お題\n\n### t\n\n#### 一\n本文');
  });
});
