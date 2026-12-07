/**
 * 道具を置く区画（#739）。会の場面で 4 つに分ける。
 *
 * 並びの正本はここ（画面の上の区画の順）。区画の中の並びは `TOOLS`・`OFF_HAND_TOOLS` の並びのまま。
 * 見出しの字は書体の常用の層（base）に収める（`tests/table-zones.test.ts` が見る）。
 */
export const ZONES = [
  { id: 'start', title: '始める' },
  { id: 'decide', title: '決める' },
  { id: 'run', title: '進める' },
  { id: 'record', title: '記録する' },
] as const;

/** 区画の識別子。`ZONES` の `id` から導く。 */
export type ZoneId = (typeof ZONES)[number]['id'];
