/**
 * ひな形（#765）。**押すと、その候補で投票が始まる**。候補の並びは wire に載せる文字列のまま（絵は載せない）。
 *
 * - 名前・候補の字は `copy.ts` が持つ（書体の base 層の検査が見る）。ここは並べ方と「親指の絵を添えるか」だけ
 * - 画面が「候補の並びがひな形と完全に同じ」ときだけ、ひな形の名前と絵を添える（`templateOf`。書き換えた候補には付かない）
 */
import { TEMPLATE_OPTIONS, TEMPLATE_SCALE_NOTE, TEMPLATE_TITLES } from './copy';

export type TemplateId = keyof typeof TEMPLATE_TITLES;

export interface Template {
  readonly id: TemplateId;
  readonly title: string;
  /** 両端の意味などの添え書き（無ければ undefined） */
  readonly note?: string | undefined;
  readonly options: readonly string[];
  /** 候補の前に親指の絵を添えるか（いいね＝上・いまいち＝下） */
  readonly thumbs: boolean;
}

const make = (id: TemplateId, extra: { note?: string; thumbs?: boolean } = {}): Template => ({
  id,
  title: TEMPLATE_TITLES[id],
  note: extra.note,
  options: TEMPLATE_OPTIONS[id],
  thumbs: extra.thumbs ?? false,
});

/** 並びは使う頻度の順（はい／いいえが先頭） */
export const TEMPLATES: readonly Template[] = [
  make('yesNo'),
  make('agree'),
  make('thumb', { thumbs: true }),
  make('scale', { note: TEMPLATE_SCALE_NOTE }),
  make('ab'),
  make('abc'),
  make('keep'),
];

const sameOptions = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

/** 候補の並びがひな形と完全に同じなら、そのひな形（先に見つかったもの） */
export function templateOf(options: readonly string[]): Template | undefined {
  return TEMPLATES.find((template) => sameOptions(template.options, options));
}
