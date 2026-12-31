/** 「いまどこ」の一行メモ（#941）の画面の文言。書体の常用の層（base）の字だけを使う（`room-note-copy-fits-font-base.test.ts`）。 */
export const ROOM_NOTE_TEXT = {
  label: 'いまどこ',
  start: 'いまどこを書く',
  // 幅の無い見出し（timer）の見える字。読み上げの名前（`start`）は見える字を含む。
  startShort: 'いまどこ',
  edit: '直す',
  editLabel: 'いまどこを直す',
  placeholder: '例: 失敗時のテストを書いている',
  hint: '空にして保存すると消えます。',
  save: '保存',
  saving: '保存中',
  cancel: 'やめる',
  removed: 'いまどこのメモが消されました',
  changedWhileEditing: 'いまの内容が変わりました',
  removedWhileEditing: 'いまの内容が消されました',
  failed: '保存できませんでした。もう一度押してください。',
  tooSoon: '少し待ってから保存してください。',
  tooLong: (max: number): string => `${max} 字までです。短くしてください。`,
  control: '改行などの文字は使えません。',
} as const;
