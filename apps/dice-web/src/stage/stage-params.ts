/**
 * 3D の舞台の数値の表（#725）。**計画の「出発点として決めた値」の表をここ 1 か所に置き、ほかへ写さない。**
 * 試作の最終値を受け取れたらここを直し、実機で直すときもここだけを直す（直したら試験の値も同じコミットで直す）。
 * 単位は世界の単位（D6 の辺が 1.0）・秒・ラジアン・度。ブラウザの大域に触れない（純粋判断）。
 */

/** 盤（世界の単位。縦横比 4:3）。区画の大きさが変わっても盤の世界の大きさは変えず、カメラだけを合わせる（設計 §12.7） */
export const BOARD = {
  width: 16,
  depth: 12,
  /** 縁の高さ */
  wallHeight: 3,
} as const;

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
  restitution: 0.3,
  friction: 0.3,
  angularDamping: 0.1,
  linearDamping: 0.01,
} as const;

/** 記録の刻み。1/60 秒ごとに位置と向きを記録する */
export const RECORD = {
  stepSec: 1 / 60,
  /** 記録 1 コマの、ダイス 1 個あたりの数（位置 3 ＋ 向き 4） */
  floatsPerDie: 7,
} as const;

/** 投げ込み（盤の手前の縁から中央へ。乱数で散らす） */
export const THROW = {
  speedMin: 6,
  speedMax: 9,
  /** 回転（rad/s） */
  spinMin: 10,
  spinMax: 20,
  /** 投げ込みの高さ */
  height: 2.2,
  /** 縁からの余白と、ダイスどうしの間隔（D100 の組は隣り合うので、この間隔で並ぶ） */
  edgeMargin: 1.4,
  spacing: 1.5,
  /** 1 列に並べる最大の数。超えたら奥へ列を足す */
  perRow: 8,
  rowGap: 1.6,
  /** 左右の向きの散らし（速さに対する割合） */
  lateralRatio: 0.25,
} as const;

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

/** 傾きの判定: 上の面（D4 は下の面）の法線と鉛直のなす角がこれを超えたら傾き（度） */
export const TILT_MAX_DEG = 4;

/** 止まった振りを初めて見たとき、残りがこれ未満なら計算せずに置いた状態で出す（ミリ秒。途中参加・再接続で一瞬だけ動く見え方を避ける） */
export const SETTLED_ON_ARRIVAL_MS = 400;

/** カメラ（鉛直から傾けた透視。設計 U5「ほぼ真上」） */
export const CAMERA = {
  /** 画角（縦。度） */
  fovDeg: 30,
  /** 鉛直からの傾き（度） */
  tiltDeg: 12,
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

/** 計算し直しの上限。どちらかを超えたら置いた状態から出す（設計 §6.4）。時間の上限が先に効く */
export const RETRY = {
  maxAttempts: 8,
  /** 計算に使った時間の合計（ミリ秒） */
  maxSpentMs: 300,
} as const;
