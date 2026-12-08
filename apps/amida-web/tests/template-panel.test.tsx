import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TemplatePanel } from '../src/components/TemplatePanel';
import {
  TEMPLATE_NAME_LABEL,
  TEMPLATE_SAVE,
  TEMPLATE_STATUS,
  templateApplyLabel,
  templateDeleteLabel,
  templateOverwriteLabel,
} from '../src/copy';
import { MAX_TEMPLATES } from '../src/setup/template-rules';
import { loadTemplates, saveTemplate } from '../src/storage/templates';

const rows = [{ name: '朝会', count: 10 }];

beforeEach(() => {
  localStorage.clear();
});

function saveAs(name: string): void {
  fireEvent.change(screen.getByLabelText(TEMPLATE_NAME_LABEL), { target: { value: name } });
  fireEvent.click(screen.getByRole('button', { name: TEMPLATE_SAVE }));
}

/**
 * @requirements #735 設計 §4.7（テンプレート: 名前を付けて保存・選んで入れる・上書き・消す・件数の上限）
 */
describe('テンプレートの欄', () => {
  it('Given 行き先 / When 名前を付けて保存 / Then 一覧に出て、端末に残る', () => {
    render(<TemplatePanel rows={rows} onApply={() => undefined} />);
    saveAs('2 週の当番');
    expect(screen.getByRole('status')).toHaveTextContent(TEMPLATE_STATUS.saved);
    expect(screen.getByRole('button', { name: templateApplyLabel('2 週の当番') })).toBeInTheDocument();
    expect(loadTemplates(localStorage).map((t) => t.name)).toEqual(['2 週の当番']);
  });

  it('Given 保存したテンプレート / When 入れる / Then その行で行き先を置き換える', () => {
    saveTemplate(localStorage, { name: '当番', rows }, 1, () => 'a');
    const onApply = vi.fn();
    render(<TemplatePanel rows={[{ name: '', count: 1 }]} onApply={onApply} />);
    fireEvent.click(screen.getByRole('button', { name: templateApplyLabel('当番') }));
    expect(onApply).toHaveBeenCalledWith(rows);
  });

  it('Given 保存したテンプレート / When 上書き・消す / Then 端末の中身が替わる・無くなる', () => {
    saveTemplate(localStorage, { name: '当番', rows }, 1, () => 'a');
    render(<TemplatePanel rows={[{ name: 'レビュー', count: 2 }]} onApply={() => undefined} />);
    fireEvent.click(screen.getByRole('button', { name: templateOverwriteLabel('当番') }));
    expect(loadTemplates(localStorage)[0]?.rows).toEqual([{ name: 'レビュー', count: 2 }]);
    fireEvent.click(screen.getByRole('button', { name: templateDeleteLabel('当番') }));
    expect(loadTemplates(localStorage)).toEqual([]);
    expect(screen.queryByRole('button', { name: templateApplyLabel('当番') })).not.toBeInTheDocument();
  });

  it(`Given ${MAX_TEMPLATES} 件ある / When もう 1 件保存 / Then 上限の文を出し、増えない`, () => {
    for (let i = 0; i < MAX_TEMPLATES; i++) saveTemplate(localStorage, { name: `t${i}`, rows }, i, () => `id${i}`);
    render(<TemplatePanel rows={rows} onApply={() => undefined} />);
    saveAs('もう 1 つ');
    expect(screen.getByRole('status')).toHaveTextContent(TEMPLATE_STATUS.full);
    expect(loadTemplates(localStorage)).toHaveLength(MAX_TEMPLATES);
  });

  it('Given 同じ名前 / When 保存 / Then 上書きを促す文を出す', () => {
    saveTemplate(localStorage, { name: '当番', rows }, 1, () => 'a');
    render(<TemplatePanel rows={rows} onApply={() => undefined} />);
    saveAs('当番');
    expect(screen.getByRole('status')).toHaveTextContent(TEMPLATE_STATUS['name-taken']);
  });
});
