/** 「いまどこ」の一行メモ（#941）の画面の文言。書体の常用の層（base）の字だけを使う（`room-note-copy-fits-font-base.test.ts`）。 */
export const ROOM_NOTE_TEXT = {
  label: 'いまどこ',
  // 見える字は短くする（timer の 320px の詰めた見出しの行に収める）。読み上げの名前は見える字を含む。
  start: 'いまどこ',
  startLabel: 'いまどこを書く',
  edit: '直す',
  editLabel: 'いまどこを直す',
  placeholder: '例: 失敗時のテストを書いている',
  hint: '空にして保存すると消えます。',
  save: '保存',
  saving: '保存中',
  cancel: 'やめる',
  removed: 'いまどこのメモが消されました',
  changedByOther: 'ほかの人が直しました',
  removedByOther: 'ほかの人が消しました',
  failed: '保存できませんでした。もう一度押してください。',
  tooSoon: '少し待ってから保存してください。',
  tooLong: (max: number): string => `${max} 字までです。短くしてください。`,
  control: '改行などの文字は使えません。',
} as const;
