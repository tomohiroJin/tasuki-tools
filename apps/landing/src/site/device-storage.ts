/**
 * この端末（ブラウザ）の localStorage と IndexedDB に置くものの全部（#738）。「データの扱い」のページが並べる。
 *
 * **コードから数えた事実だけを書く。** 道具を足して保存の名前が増えたら、ここも足す
 * （`tests/site/device-storage-facts.test.ts` が、製品コードの保存の名前の字面と突き合わせる）。
 * 字は書体の base 層に収める（`tests/site/site-copy-fits-font-base.test.tsx`）。
 */

export type StoragePlace = 'localStorage' | 'IndexedDB';

export interface DeviceStorageEntry {
  /** 保存の名前（製品コードの字面そのまま。`tasuki:resume:` は後ろにルームのコードが付く接頭辞）。 */
  readonly key: string;
  readonly place: StoragePlace;
  /** 使う画面（ページでこの名前ごとに分けて並べる）。 */
  readonly screen: string;
  /** 中身。 */
  readonly what: string;
  /** いつ残すか。 */
  readonly when: string;
}

/** ページで画面ごとに分けて並べる順（この並びが、そのまま見出しの順）。 */
export const STORAGE_SCREENS = [
  'すべての道具',
  '玄関',
  'Planning Poker',
  'TDD Mob Pro Timer',
  'Agenda Timer',
  'Facilitator Roulette',
  'Check-in Cards',
  'Uchiwake',
  'Dice',
  'Amida',
] as const;

export const DEVICE_STORAGE: readonly DeviceStorageEntry[] = [
  {
    key: 'tasuki:display-name',
    place: 'localStorage',
    screen: 'すべての道具',
    what: '最後に入れた名前',
    when: '名前を入れて入ったとき',
  },
  {
    key: 'tasuki:resume:',
    place: 'localStorage',
    screen: 'すべての道具',
    what: 'ルームのコード・参加者の ID・入り直すための値・名前（名前の後ろにルームのコードが付く）',
    when: 'ルームに入ったとき。退出したとき・ルームが無いと分かったときに消す',
  },
  {
    key: 'tasuki:recent-room-names',
    place: 'localStorage',
    screen: '玄関',
    what: '前に作ったルームの名前（新しい順に 5 件まで）',
    when: 'ルームを作ったとき',
  },
  {
    key: 'tasuki.poker.keyboard',
    place: 'localStorage',
    screen: 'Planning Poker',
    what: 'キーボードの近道の入・切',
    when: '切り替えたとき',
  },
  {
    key: 'tdd-mob:notify:v1',
    place: 'localStorage',
    screen: 'TDD Mob Pro Timer',
    what: '交代の知らせの設定（音・通知など）',
    when: '設定を変えたとき',
  },
  {
    key: 'tdd-mob:notify-hint-seen:v1',
    place: 'localStorage',
    screen: 'TDD Mob Pro Timer',
    what: '知らせについての説明を閉じたか',
    when: '説明を閉じたとき',
  },
  {
    key: 'tdd-mob-pro-timer',
    place: 'IndexedDB',
    screen: 'TDD Mob Pro Timer',
    what: '完成したセッションの記録（お題の題・参加者の名前・かかった時間・交代の回数・ルームのコード）',
    when: 'セッションを完成したとき（自動）。件数に決まりは無く、いくつでも残る',
  },
  {
    key: 'tasuki.agenda.scenarios',
    place: 'localStorage',
    screen: 'Agenda Timer',
    what: '保存したシナリオ（会の名前・ステップの名前と長さ）',
    when: '保存を選んだとき',
  },
  {
    key: 'tasuki.agenda.recent',
    place: 'localStorage',
    screen: 'Agenda Timer',
    what: '前に使ったシナリオ（5 件まで）',
    when: '進行が始まったとき（自動）',
  },
  {
    key: 'tasuki.agenda.records',
    place: 'localStorage',
    screen: 'Agenda Timer',
    what: '終わったときの一覧（Markdown。「あとで話す」に置いた字も入る。50 件まで）',
    when: '進行が終わったとき（自動）',
  },
  {
    key: 'tasuki.agenda.sound',
    place: 'localStorage',
    screen: 'Agenda Timer',
    what: '音あり・音なし',
    when: '切り替えたとき',
  },
  {
    key: 'tasuki.agenda.chime',
    place: 'localStorage',
    screen: 'Agenda Timer',
    what: '時間切れの音の選択',
    when: '選んだとき',
  },
  {
    key: 'tasuki.roulette.regulars',
    place: 'localStorage',
    screen: 'Facilitator Roulette',
    what: 'いつものメンバー（組の名前・名前の並び。10 組まで）',
    when: '保存したとき',
  },
  {
    key: 'tasuki.roulette.recent',
    place: 'localStorage',
    screen: 'Facilitator Roulette',
    what: '前に回したメンバー（ゲストの名前の並び・選ぶ人数・決め方。5 件まで）',
    when: '回したとき（自動）',
  },
  {
    key: 'tasuki.roulette.records',
    place: 'localStorage',
    screen: 'Facilitator Roulette',
    what: '結果（Markdown。50 件まで）',
    when: '結果が出たとき（自動）',
  },
  {
    key: 'tasuki.checkin.records',
    place: 'localStorage',
    screen: 'Check-in Cards',
    what: '開いた回の札（Markdown。50 件まで）',
    when: '札を開いたとき（自動）',
  },
  {
    key: 'tasuki:track:notify-long-running:v1',
    place: 'localStorage',
    screen: 'Uchiwake',
    what: '長く続いたら知らせる設定',
    when: '切り替えたとき',
  },
  {
    key: 'tasuki-track',
    place: 'IndexedDB',
    screen: 'Uchiwake',
    what: '残した記録（作業の名前・始めと終わりの時刻。50 件まで）',
    when: '「この端末に残す」を押したとき',
  },
  {
    key: 'tasuki.dice.face-colors',
    place: 'localStorage',
    screen: 'Dice',
    what: '面ごとに最後に振った色の並び',
    when: '振ったとき',
  },
  {
    key: 'tasuki.dice.patterns',
    place: 'localStorage',
    screen: 'Dice',
    what: '保存したパターン（名前と式。20 件まで）。名前のあるパターンで振ると、その名前はルームの人に見えます（ダイスのログに残り、ルームが消えると消えます）',
    when: '保存・直す・消すを選んだとき',
  },
  {
    key: 'tasuki.dice.stage-quality',
    place: 'localStorage',
    screen: 'Dice',
    what: '見た目の設定',
    when: '選んだとき',
  },
  {
    key: 'tasuki.dice.numerals',
    place: 'localStorage',
    screen: 'Dice',
    what: 'ダイスの目の表記',
    when: '選んだとき',
  },
  {
    key: 'tasuki.dice.stage-note-dismissed',
    place: 'localStorage',
    screen: 'Dice',
    what: '「動きを減らす」の知らせを閉じたか',
    when: '知らせを閉じたとき',
  },
  {
    key: 'tasuki.amida.templates',
    place: 'localStorage',
    screen: 'Amida',
    what: '保存したテンプレート（名前・行き先の名前と回数の並び。20 件まで）',
    when: '保存を選んだとき',
  },
  {
    key: 'tasuki.amida.last-destinations',
    place: 'localStorage',
    screen: 'Amida',
    what: '前に始めた行き先（名前と回数の並び）',
    when: '始めたとき（自動）',
  },
];
