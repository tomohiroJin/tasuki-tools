/**
 * 3D の舞台の数値の表（#725）。**計画の「出発点として決めた値」の表をここ 1 か所に置き、ほかへ写さない。**
 * 試作の最終値を受け取れたらここを直し、実機で直すときもここだけを直す（直したら試験の値も同じコミットで直す）。
 * 単位は世界の単位（D6 の辺が 1.0）・秒・ラジアン・度。ブラウザの大域に触れない（純粋判断）。
 */
import type { RollPower } from '@tasuki/dice-core';
import type { DiceMaterial } from './types';

/**
 * 盤の作り（世界の単位）。床の広さは物理のダイスの個数で決める（`BOARD_TIERS`・`board.ts` の `boardFor`）。
 * 区画の大きさが変わっても、同じ個数の盤の世界の広さは変えず、カメラだけを合わせる（設計 §12.7）
 */
export const BOARD = {
  /** 床の縦横比（幅 ÷ 奥行き）。4:3 */
  aspect: 4 / 3,
  /** 縁の高さ（低くして、壁が絵を占めないようにする。物理の壁は無限の平面で、この高さに依らない） */
  wallHeight: 0.7,
  /** 縁の厚み（床の外側へ足す。カメラの合わせにも入れる） */
  wallThickness: 0.3,
} as const;

/**
 * 個数ごとの床の奥行き（幅は奥行き × `BOARD.aspect`）。`maxDice` 以下の個数がその段。
 * D6 の辺（1.0）÷ 盤の短い辺（奥行き）は、1〜2 個で 18%・4 個で 13%・6 個で 11%・10 個で 9%。
 * 2026-12-15 に利用者が「サイコロ全般的にもう少し小さくていい」と決め、奥行きを広げた（#785。2 個までは 4.5→5.5 で約 1.22 倍、4・6・10 個は 1.25 倍。盤の見かけの大きさはカメラが合わせるので変わらず、ダイスが約 8 割になる）。
 * 1280 の 1 盤（770×578）での D6 の辺の見かけの幅は、1〜2 個で約 85px・6 個で約 56px・10 個で約 44px（`stage-camera.test.ts` が下限と上限を固定）。
 * 1 回に振れる物理のダイスは 10 個まで（`MAX_PHYSICAL_DICE`）なので、段は 10 個で終わる（盤の合計 `MAX_STAGE_DICE` も 10。2026-12-07 に 11〜20 個の段を外した）。
 * 狭いほど読みやすいが、転がりが壁・ダイスに当たって傾いて止まりやすくなる（`placed` の割合・止まる時刻は PR 本文の計測の表）
 */
export const BOARD_TIERS = [
  { maxDice: 2, depth: 5.5 },
  { maxDice: 4, depth: 7.5 },
  { maxDice: 6, depth: 8.75 },
  { maxDice: 10, depth: 11.25 },
] as const;

/** ダイスの大きさ。D6 の辺を 1.0 とし、ほかの形は同じ体積に合わせる（`shapes.ts`） */
export const DIE = {
  /** 角と稜の丸みの、大きさに対する割合（8%） */
  roundRadiusRatio: 0.08,
} as const;

/** 物理（試作の値を受け取れなかったときの仮の値） */
export const PHYSICS = {
  /** 重力の大きさ（9.82 × 3。単位の大きさに合わせて速める） */
  gravity: 9.82 * 3,
  /** 計算の刻み（秒） */
  stepSec: 1 / 120,
  friction: 0.3,
  angularDamping: 0.1,
  linearDamping: 0.01,
  /**
   * 物理の計算の上限（ミリ秒）。**`durationMs` とは切り離す**: 止まる時刻は面の数・個数で 1〜4.5 秒とばらつき、
   * `durationMs` の内に入れようとすると D12・D20 が選び直しで落ちた。ここまでに止まれば、再生の速さの伸縮（`PLAYBACK`）で `durationMs` に合わせる
   */
  limitMs: 4500,
} as const;

/**
 * 再生の時間の軸の伸縮。記録の止まり始め（`settledAtMs`）が `durationMs - marginMs` に重なる倍率 `settledAtMs / (durationMs - marginMs)` で、
 * 記録を一様に伸縮して再生する。倍率は記録と `durationMs` だけから決まり、端末の速さ・時計に依らない。
 * 速める側が `maxSpeedUp` を超える記録は採らない（選び直し）。遅くする側は `minSpeed` で止め、記録は早めに止まって止まった姿で待つ。
 */
export const PLAYBACK = {
  /** 速める側の限り（記録の 1 ミリ秒を再生の 1/1.5 ミリ秒で進める） */
  maxSpeedUp: 1.5,
  /** 遅くする側の限り（0.75 倍の速さ） */
  minSpeed: 0.75,
  /** 止まり始めを `durationMs` の何ミリ秒手前に置くか（止まった姿を見せてから、結果を出す時刻になる） */
  marginMs: 150,
} as const;

/** 記録の刻み。1/60 秒ごとに位置と向きを記録する */
export const RECORD = {
  stepSec: 1 / 60,
  /** 記録 1 コマの、ダイス 1 個あたりの数（位置 3 ＋ 向き 4） */
  floatsPerDie: 7,
} as const;

/**
 * 投げ込み（盤の手前の縁から中央へ。乱数で散らす）。
 * **初速は盤の広さに合わせる**: 投げた先（着地と転がり）が奥の壁ぎわに寄ると、手前の半分が空く。
 * 基準の初速を、投げ込みの位置（盤の中央から手前へ）の平均だけ進む速さにする。強さ（`ROLL_POWER`）がこれに倍率と上向きの初速を足すので、
 * 止まった位置の重心は、弱で手前、ふつう・強で奥へ寄る（幅は `docs/adr/0039` の追記（#900））。
 * 実測（2D6・4D6・10D6・20 個で、初速 3・4.5・6・9 のとき）: 着地と転がりで進む距離 ≈ 0.4 × 初速 ＋ 0.036 × 初速²。
 */
export const THROW = {
  travelLinear: 0.4,
  travelQuad: 0.036,
  /** 初速の散らし（±の割合） */
  speedSpread: 0.2,
  /** 初速の下限（ほとんど落とすだけの小さな盤でも、転がり出す速さ） */
  speedFloor: 2,
  /** 回転（rad/s） */
  spinMin: 10,
  spinMax: 20,
  /** 手前の縁からの余白と、ダイスどうしの間隔（D100 の組は隣り合うので、この間隔で並ぶ） */
  edgeMargin: 0.9,
  spacing: 1.5,
  /** 左右の壁から、1 列の両端のダイスの中心までの余白。1 列に並べる数は盤の幅で決まり（`throwPerRow`）、超えたら奥へ列を足す */
  sideMargin: 1,
  rowGap: 1.6,
} as const;

/** 「振る」の強さ（#900。一覧は `@tasuki/dice-core`）ごとに変える数（ほかの投げ込み・物理の数は、強さに依らず `THROW`・`PHYSICS` が持つ） */
export interface RollPowerParams {
  /** 初速（手前から奥へ）の倍率 */
  readonly speedScale: number;
  /** 回転の倍率 */
  readonly spinScale: number;
  /** 投げ込みの高さ */
  readonly height: number;
  /** 投げ込みの上向きの初速 */
  readonly lift: number;
  /** 壁・床・ダイスどうしの跳ね返り */
  readonly restitution: number;
  /** 左右の向きの散らし（速さに対する割合） */
  readonly lateralRatio: number;
}

export const ROLL_POWER: Readonly<Record<RollPower, RollPowerParams>> = {
  soft: { speedScale: 0.85, spinScale: 0.4, height: 1.1, lift: 0, restitution: 0.15, lateralRatio: 0.12 },
  normal: { speedScale: 1.1, spinScale: 1.5, height: 2.3, lift: 3, restitution: 0.3, lateralRatio: 0.35 },
  strong: { speedScale: 1.2, spinScale: 2.2, height: 2.6, lift: 5.5, restitution: 0.3, lateralRatio: 0.5 },
};

/** 材質ごとの重さの感じ（#913）。どれも `ROLL_POWER`・`PHYSICS` の数への倍率（使うのは `roll-feel.ts` の `feelOf`） */
export interface MaterialWeight {
  /** 重力（「弱」では 1 より上げない） */
  readonly gravity: number;
  /** 跳ね返り（「弱」では 1 より下げない） */
  readonly bounce: number;
  /** 投げ込みの回転（「弱」と D4 では 1 より下げない） */
  readonly spin: number;
  /** 投げ込みの上向きの初速 */
  readonly lift: number;
  readonly friction: number;
  /** 回転の減り方。大きいほど早く回り止む */
  readonly spinDamping: number;
  /** 投げ込みの、手前から奥への初速 */
  readonly speed: number;
}

/**
 * 差の強さは利用者が試作で決めた（2027-01-01）。`friction`・`spinDamping`・`speed` は、選び直しが増えない（置いた状態で出る割合が上がらない）ように詰めた:
 * よく跳ねる材質は回転を早く減らして時間の内に止め、重い石は奥へ滑らせて手前で重ならせない。変えるときは割合を、D4 と混ぜた式も含めて測り直す（`docs/adr/0039` の追記（#913 の 8））
 */
export const MATERIAL_WEIGHT: Readonly<Record<DiceMaterial, MaterialWeight>> = {
  standard: { gravity: 1, bounce: 1, spin: 1, lift: 1, friction: 1, spinDamping: 1, speed: 1 },
  crystal: { gravity: 1.1, bounce: 1.2, spin: 0.9, lift: 1, friction: 0.6, spinDamping: 1.5, speed: 1.05 },
  gem: { gravity: 1.1, bounce: 1.6, spin: 1.3, lift: 1.1, friction: 0.5, spinDamping: 3, speed: 1 },
  metal: { gravity: 1.3, bounce: 0.6, spin: 0.65, lift: 0.8, friction: 0.6, spinDamping: 1, speed: 1 },
  stone: { gravity: 1.3, bounce: 0.4, spin: 0.45, lift: 0.7, friction: 0.5, spinDamping: 1, speed: 1.2 },
  wood: { gravity: 1, bounce: 1.7, spin: 0.9, lift: 1.15, friction: 1, spinDamping: 6, speed: 1 },
  bone: { gravity: 1, bounce: 1.35, spin: 1.15, lift: 1, friction: 0.5, spinDamping: 5, speed: 1.05 },
};

/**
 * 止まった判定: 全部の速さ（0.02）・回転（0.05 rad/s）が閾値を下回る状態が `holdSec` 続く。
 * 瞬間の速さでなく、窓の中の動き（`speed × holdSec` の距離・`spin × holdSec` の角度）で見る（`simulate.ts` の `isQuiet`）。
 * 瞬間の速さで見ると、面の上で接点が切り替わるたびに 0.02 をまたぎ（実測 0.001〜0.03）、D12・D20 が止まったと見なされなかった。
 */
export const SETTLE = {
  speed: 0.02,
  spin: 0.05,
  holdSec: 0.25,
} as const;

/**
 * 傾きの判定の上限（度）。上の面（D4 は下の面）の法線と鉛直のなす角が、形ごとの限り（`readableTiltDeg`）を超えたら傾き。
 * 縁やほかのダイスにもたれて止まったダイスを、上の面が読めるなら採る（D12 を多く振ると、0 に近い限りでは選び直しが続いて置いた状態に落ちた。
 * 4° では 10D12 の 30 回中 24 回）。
 */
export const TILT_MAX_DEG = 15;

/** 傾きの限りの安全率: 隣り合う置き場の向きの角の半分（隣の面のほうが上を向く境）のこの割合まで */
export const TILT_MARGIN = 0.7;

/** 止まった振りを初めて見たとき、残りがこれ未満なら計算せずに置いた状態で出す（ミリ秒。途中参加・再接続で一瞬だけ動く見え方を避ける） */
export const SETTLED_ON_ARRIVAL_MS = 400;

/** カメラ（鉛直から傾けた透視。設計 U5「ほぼ真上」） */
export const CAMERA = {
  /** 画角（縦。度） */
  fovDeg: 30,
  /** 鉛直からの傾き（度）。小さいほど出目が読みやすく、壁が写らない */
  tiltDeg: 8,
  /** 盤が区画に収まるときの余白（距離にかける倍率） */
  padding: 1.04,
} as const;

/** 描画（端末の画素比の上限は品質の表 `quality-settings.ts` が持つ） */
export const RENDER = {
  /** 影の地図の大きさ（クリスタル版） */
  shadowMapSize: 1024,
  /** 環境の映り込みの強さ（平らな面・稜と角） */
  flatEnvIntensity: 0.35,
  edgeEnvIntensity: 1.0,
} as const;

/**
 * クリスタルの見た目の定数（試作 `dice-spike/main.js` の最終値の移植。設計 U5・§6.4・§8）。
 * 色（ダイスの色・盤）はトークンから読む。ここにあるのは、トークンに無い光の色と、材質・光・トーン補正・環境の数。
 * 光の位置は世界の単位（D6 の辺が約 1。試作の盤〈半分の幅 8×5〉と本番の盤〈10 個で 12×9〉は同じ桁なので、そのまま使える）。
 */
export const CRYSTAL = {
  /** ACES のトーン補正の露出 */
  toneMappingExposure: 1.1,
  /** 透過の材質（`MeshPhysicalMaterial`）。ダイスの色は `attenuationColor`（厚みで乗る色）に入れる */
  material: {
    transmission: 1,
    thickness: 0.9,
    ior: 1.6,
    dispersion: 1.6,
    roughness: 0.015,
    /** 色が乗る厚み。小さいほど濃い（#913 で 3 から濃くした。淡いと赤と青を見分けにくい） */
    attenuationDistance: 0.9,
    /** ダイス自身の色でわずかに光らせる強さ。濃い色ガラスは緑の盤の光をほとんど通さず、これが無いと D4〜D10 がどの色も黒く沈む */
    glow: 0.12,
    clearcoat: 1,
    clearcoatRoughness: 0.01,
    iridescence: 0.25,
    iridescenceIOR: 1.3,
    envMapIntensity: 1.5,
    specularIntensity: 1,
  },
  /** 軽い表示の材質（透過の描画の代わりの半透明） */
  lite: { opacity: 0.72, roughness: 0.08, envMapIntensity: 1.2 },
  /** 平らな面の鏡面反射とクリアコートの強さ（稜と角は 1）。面が鏡のようにならず、稜と角のきらめきが目立つ */
  flatShine: 0.22,
  /** 数字の札を、ダイスの形より外へふくらませる割合 */
  plateScale: 1.004,
  light: {
    key: { color: 0xfff1d6, intensity: 2.6, position: [-8, 22, 10] as const, shadow: { left: -16, right: 16, top: 12, bottom: -12, near: 1, far: 60, bias: -0.0005 } },
    warm: { color: 0xffc56e, intensity: 60, distance: 60, position: [10, 9, -6] as const },
    cool: { color: 0x7fb7ff, intensity: 40, distance: 60, position: [-11, 8, 6] as const },
  },
  /**
   * 映り込みの素（`PMREMGenerator` へ渡す場面）: 暗い大きな箱の中に、強く光る板をいくつか置く。面ごとに鋭い光が入り、きらめきになる。
   * 板は `[幅, 高さ, 位置, 色, 強さ]`（原点を向く）。外のファイルも `three/addons`（RoomEnvironment）も使わず、three の本体だけで組む。
   */
  studio: {
    room: { size: 60, color: 0x3a3f4a },
    panels: [
      [14, 5, [0, 28, 0], 0xffffff, 14],
      [5, 10, [-26, 12, 8], 0xfff0d0, 18],
      [4, 9, [26, 10, -10], 0xd8e8ff, 16],
      [9, 3, [6, 14, 27], 0xffffff, 12],
      [7, 3, [-10, 9, -27], 0xffd9a0, 12],
    ] as readonly (readonly [number, number, readonly [number, number, number], number, number])[],
    /** 周りの小さな光の板の輪（暖色と寒色が交互。高さは 3 段） */
    ring: { count: 14, radius: 24, baseHeight: 16, heightStep: 4, size: 1.2, power: 40, warm: 0xfff2cc, cool: 0xcfe4ff },
  },
} as const;

/** 宝石（#913）。中へ入った光を面の内側ではね返して追う（式は `gem-material.ts`） */
export const GEM = {
  /** 屈折率（ルビー・サファイアに近い）。シェーダーへ小数で書くので、整数にしない */
  ior: 1.75,
  /** 中ではね返る回数の上限 */
  bounces: 5,
  /** 外の面のざらつきと、映り込みの強さ（平らな面は数字を読めるよう弱く、稜と角は強く） */
  roughness: 0.06,
  flatEnv: 0.08,
  edgeEnv: 1.1,
  /** 色の吸い方の強さと、全体の明るさ */
  absorb: 0.85,
  gain: 1.05,
  /** 無色（ダイヤモンド）。白い数字が埋もれないよう暗くする */
  clear: { color: 0xf4f8ff, absorb: 0.6, gain: 0.5 },
  /** 軽い表示の材質（光を追わない、つやのある地）。`shade` は地の色を深くする割合（そのままだと明るく、白い数字が埋もれる） */
  lite: { shade: 0.4, roughness: 0.12, flatEnv: 0.35, edgeEnv: 1.1 },
} as const;

/** 金属（#913）。模様の式は `solid-material.ts` */
export const METAL = {
  roughness: 0.3,
  /** 無色のダイスは銀にする（ダイスの色のままだと、くすんだ緑みが出る） */
  silver: 0xc4c8ce,
  /** 大きなむらの暗い側の明るさ（1 が地の色。シェーダーへ小数で書くので、整数にしない） */
  bandDark: 0.42,
  /**
   * 磨き筋が細かく変わる向き（単位ベクトル）。筋は、この向きと直角に並ぶ。面の法線と平行だとその面の筋が消えるので、
   * どの形のどの面の法線からも 30° ほど離れた向きを計算で選んだ（形を足したら選び直す。試験が 25° 以上を見る）
   */
  brushAxis: [0.864, -0.149, -0.481],
  /** 平らな面の映り込み。暗い字を載せる色（緑・黄・銀）は明るく、象牙の字を載せる色は暗くして、字を読めるようにする */
  flatEnv: { ruby: 0.19, sapphire: 0.19, amethyst: 0.13, emerald: 0.3, amber: 0.3, clear: 0.3 },
  /** 稜と角の映り込み */
  edgeEnv: 0.95,
} as const;

/** 石（#913）。磨いた石の深い地に、淡い筋。模様の式は `solid-material.ts` */
export const STONE = {
  /** 色つきの石: ダイスの色を暗い色へ寄せて地（2 色のむら）を、白へ寄せて筋を作る割合。筋が字の真下に来ても、黄の象牙の字が読める明るさに抑える */
  dark: 0x0d0d12,
  ground: 0.78,
  cloud: 0.6,
  vein: 0.2,
  /** 軽い表示の色（暗い色へ寄せる割合）。筋が無いぶん地を明るくして、緑の石が緑の盤に沈まないようにする */
  lite: 0.56,
  /** 無色は白い大理石（白い地に、灰色の筋） */
  marble: { ground: 0xe6e3da, cloud: 0xcfccc4, vein: 0x6f7276, lite: 0xdbd8cf },
  surface: { roughness: 0.3, clearcoat: 0.5, clearcoatRoughness: 0.12 },
  /** 平らな面の映り込み（象牙の字を載せる色つきの石は弱く、白い大理石は強く）と、稜・角の映り込み */
  flatEnv: { colored: 0.08, marble: 0.4 },
  edgeEnv: 0.8,
} as const;

/** 木（#913）。ダイスの色に染めた木に、年輪・繊維・導管。模様の式は `solid-material.ts` */
export const WOOD = {
  /** 色つきの木: 素の木の色をダイスの色へ `tint` だけ寄せてから、暗い色へ `dark` だけ寄せる */
  shade: 0x1c120a,
  ground: { wood: 0xb07a42, tint: 0.66, dark: 0.3 },
  ring: { wood: 0x7a4a22, tint: 0.55, dark: 0.52 },
  /** 導管（細い点と筋）は、年輪の色をさらに暗くする割合 */
  pore: 0.6,
  /** 軽い表示の色は、地を暗い色へ寄せる割合（年輪と繊維のぶん） */
  lite: 0.12,
  /** 無色は染めない木 */
  plain: { ground: 0xd9b482, ring: 0xa9793f, pore: 0x542f16, lite: 0xcaa06b },
  roughness: 0.72,
  flatEnv: 0.25,
  edgeEnv: 0.4,
} as const;

/** 骨（#913）。象牙色の骨を、地ごとダイスの色へ淡く染める。模様の式は `solid-material.ts` */
export const BONE = {
  /** 染めない骨（無色はこのまま）と、ダイスの色へ寄せる割合 */
  raw: 0xf1e7cf,
  tint: 0.52,
  /** 古びて黄ばんだ所（地のむらと縦の筋）と、細い溝。地をそれぞれの色へ寄せる */
  aged: { color: 0xb08a52, amount: 0.28 },
  crack: { color: 0x4a3216, amount: 0.55 },
  /** 軽い表示の色は、地から古びた所へ寄せる割合 */
  lite: 0.4,
  surface: { roughness: 0.46, clearcoat: 0.25, clearcoatRoughness: 0.35 },
  flatEnv: 0.3,
  edgeEnv: 0.5,
} as const;

/**
 * 選ぶ計算を、メインスレッドの上で何フレームにも分けて進める。1 回の試行は 20 個で 100〜270ms（Node の実測。遅い端末ではもっと長い）かかり、
 * 1 フレームで続けて回すと長いタスクになって画面が止まる。
 * 1 フレームには `frameBudgetMs` だけ計算し（残りは描画と入力に空ける）、時計は `sliceSteps` 刻みごとに見る。
 * 計算は決まった刻みで進むので、分け方に依らず同じ種から同じ記録になる（時計は進める量だけを決める）。
 */
export const COMPUTE = {
  /** 1 フレームに計算に使う時間の予算（ミリ秒） */
  frameBudgetMs: 8,
  /** 時計を見る間隔（物理の刻みの数。1 刻み ≈ 20 個で 0.5ms） */
  sliceSteps: 4,
} as const;

/** 計算し直しの上限。どちらかを超えたら置いた状態から出す（設計 §6.4）。時間の上限が先に効く */
export const RETRY = {
  maxAttempts: 8,
  /** 計算に使った時間の合計（ミリ秒） */
  maxSpentMs: 300,
} as const;
