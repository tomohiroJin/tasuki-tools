/**
 * 壁時計の日時を「YYYY-MM-DD HH:MM」にする（純粋）。agenda・checkin・roulette の「Markdown でコピー」の見出しが使う（#676・#723）。
 *
 * 時計も時間帯もここでは読まない（`Date` を使わない）。呼ぶ側が壁時計の ms と UTC からの進み（分。日本時間は 540）を渡す。
 * `packages/track-core/src/markdown.ts` にも同じ `civilOf` がある。core はどの `@tasuki/*` にも依存しないので
 * （`docs/adr/0017`）共有先を持てず、あちらは写しのまま残る。
 */

const MS_PER_MIN = 60_000;
const MS_PER_DAY = 24 * 60 * MS_PER_MIN;
const pad2 = (n: number): string => String(n).padStart(2, '0');

/** 日の通し番号（1970-01-01 を 0 とする）を暦の年月日にする（先発グレゴリオ暦。Howard Hinnant の days-to-civil の手順）。 */
function civilOf(day: number): { year: number; month: number; date: number } {
  const z = day + 719_468;
  const era = Math.floor(z / 146_097);
  const dayOfEra = z - era * 146_097;
  const yearOfEra = Math.floor((dayOfEra - Math.floor(dayOfEra / 1_460) + Math.floor(dayOfEra / 36_524) - Math.floor(dayOfEra / 146_096)) / 365);
  const dayOfYear = dayOfEra - (365 * yearOfEra + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100));
  const shiftedMonth = Math.floor((5 * dayOfYear + 2) / 153);
  const month = shiftedMonth < 10 ? shiftedMonth + 3 : shiftedMonth - 9;
  return { year: yearOfEra + era * 400 + (month <= 2 ? 1 : 0), month, date: dayOfYear - Math.floor((153 * shiftedMonth + 2) / 5) + 1 };
}

/** `2026-11-23 14:05`（分未満は切り捨て）。`tzOffsetMin` は UTC からの進み（分） */
export function formatDateTime(wallMs: number, tzOffsetMin: number): string {
  const local = wallMs + tzOffsetMin * MS_PER_MIN;
  const day = Math.floor(local / MS_PER_DAY);
  const minuteOfDay = Math.floor((local - day * MS_PER_DAY) / MS_PER_MIN);
  const { year, month, date } = civilOf(day);
  return `${year}-${pad2(month)}-${pad2(date)} ${pad2(Math.floor(minuteOfDay / 60))}:${pad2(minuteOfDay % 60)}`;
}
