import { useSyncExternalStore } from "react";
import type { MotionProps } from "motion/react";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(callback: () => void) {
  const mql = window.matchMedia(REDUCED_MOTION_QUERY);
  mql.addEventListener("change", callback);
  return () => mql.removeEventListener("change", callback);
}

function getReducedMotionSnapshot(): boolean {
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

/**
 * motion付属の useReducedMotion はマウント時の一度きりのスナップショットで、
 * その後の設定変更やモジュール単位のシングルトン状態を共有してしまう（テスト間で汚染しうる）ため使わない。
 * matchMedia を直接購読し、変更に反応する。
 */
function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribeReducedMotion, getReducedMotionSnapshot, () => false);
}

/** motion-utils の EasingDefinition と構造的に一致させた型（内部パッケージのため直接importしない）。 */
type Ease =
  | readonly [number, number, number, number]
  | "linear"
  | "easeIn"
  | "easeOut"
  | "easeInOut"
  | "circIn"
  | "circOut"
  | "circInOut"
  | "backIn"
  | "backOut"
  | "backInOut"
  | "anticipate";

/** duration/delay を秒単位で表現する。 */
export interface PropertyTiming {
  duration: number;
  ease?: Ease;
  delay?: number;
}

/** motion 要素へ `{...variant}` で展開可能な initial / animate / exit の束。 */
export type MotionVariant = Pick<MotionProps, "initial" | "animate" | "exit">;

/** CSS `ease`（cubic-bezier(0.25, 0.1, 0.25, 1)）相当。 */
const EASE_STANDARD = [0.25, 0.1, 0.25, 1] as const;
/** CSS `ease-out`（cubic-bezier(0, 0, 0.2, 1)）相当。 */
const EASE_OUT = [0, 0, 0.2, 1] as const;
/** overshoot（バウンド）easing。dock-bar の入退場に使う。 */
const EASE_OVERSHOOT = [0.34, 1.2, 0.64, 1] as const;
/** Material 標準の減速カーブ。colstack / preview のスライドに使う。 */
const EASE_DECEL = [0.4, 0, 0.2, 1] as const;

const DUR = {
  fade: 0.15,
  fadeSlideUp: 0.15,
  collapse: 0.15,
  dockBarTransform: 0.32,
  dockBarOpacity: 0.2,
  dockSwitch: 0.18,
  dockPopupScale: 0.18,
  lightboxScale: 0.18,
  layerScale: 0.12,
  colstackWidth: 0.24,
  previewSlide: 0.22,
  drawerSlide: 0.18,
} as const;

const DOCK_WAIT_ENTER_DELAY_S = 0.18;

/** reduced=true のとき duration/delay を 0 にする。値そのもの（opacity 等）は変えない。 */
function timing(reduced: boolean, duration: number, ease?: Ease, delay = 0): PropertyTiming {
  return reduced ? { duration: 0, delay: 0 } : { duration, ease, delay };
}

/** opacity のみのフェード。 */
export function fadeVariant(reduced: boolean): MotionVariant {
  const t = timing(reduced, DUR.fade, EASE_STANDARD);
  return {
    initial: { opacity: 0 },
    animate: { opacity: 1, transition: { opacity: t } },
    exit: { opacity: 0, transition: { opacity: t } },
  };
}

/** opacity + 上方向スライド（旧 fade-slide-up）。ポップオーバー等の出現に使う。 */
export function fadeSlideUpVariant(reduced: boolean): MotionVariant {
  const opacityT = timing(reduced, DUR.fadeSlideUp, EASE_STANDARD);
  const yT = timing(reduced, DUR.fadeSlideUp, EASE_STANDARD);
  return {
    initial: { opacity: 0, y: -8 },
    animate: { opacity: 1, y: 0, transition: { opacity: opacityT, y: yT } },
    exit: { opacity: 0, y: -8, transition: { opacity: opacityT, y: yT } },
  };
}

/** height: 0 ↔ "auto" + opacity。ルート要素に `overflow: hidden` を呼び出し側で付与すること。 */
export function collapseVariant(reduced: boolean): MotionVariant {
  const t = timing(reduced, DUR.collapse, EASE_STANDARD);
  return {
    initial: { height: 0, opacity: 0 },
    animate: { height: "auto", opacity: 1, transition: { height: t, opacity: t } },
    exit: { height: 0, opacity: 0, transition: { height: t, opacity: t } },
  };
}

/** 集中モードの再生⇄一時停止バーストフィードバック。中央にポップして少し拡大しながら消える。 */
export function playbackBurstVariant(reduced: boolean): MotionVariant {
  const enterT = timing(reduced, 0.18, EASE_OVERSHOOT);
  const exitT = timing(reduced, 0.25, EASE_STANDARD);
  return {
    initial: { opacity: 0, scale: 0.6 },
    animate: { opacity: 1, scale: 1, transition: { opacity: enterT, scale: enterT } },
    exit: { opacity: 0, scale: 1.08, transition: { opacity: exitT, scale: exitT } },
  };
}

/** PlayerDock のバー型が下から出入りする動き。 */
export function dockBarSlideVariant(reduced: boolean): MotionVariant {
  const yT = timing(reduced, DUR.dockBarTransform, EASE_OVERSHOOT);
  const opacityT = timing(reduced, DUR.dockBarOpacity, EASE_STANDARD);
  return {
    initial: { y: "100%", opacity: 0 },
    animate: { y: 0, opacity: 1, transition: { y: yT, opacity: opacityT } },
    exit: {
      y: "100%",
      opacity: 0,
      transition: { y: yT, opacity: opacityT },
    },
  };
}

export interface WaitEnterOptions {
  /** true の間、入場（enter）側だけ180ms遅延させる。bar/popup 切替の入れ替わりに使う。退出には適用しない。 */
  waitEnter?: boolean;
}

/** PlayerDock のバー型 popup⇔bar 切替中（短い ease-out）。 */
export function dockBarSwitchVariant(reduced: boolean, opts: WaitEnterOptions = {}): MotionVariant {
  const enterDelay = opts.waitEnter ? DOCK_WAIT_ENTER_DELAY_S : 0;
  const enterT = timing(reduced, DUR.dockSwitch, EASE_OUT, enterDelay);
  const exitT = timing(reduced, DUR.dockSwitch, EASE_OUT);
  return {
    initial: { y: "100%", opacity: 0 },
    animate: { y: 0, opacity: 1, transition: { y: enterT, opacity: enterT } },
    exit: {
      y: "100%",
      opacity: 0,
      transition: { y: exitT, opacity: exitT },
    },
  };
}

/** PlayerDock のポップアップ型。transform-origin は常に bottom right（固定意匠）。 */
export function dockPopupScaleVariant(
  reduced: boolean,
  opts: WaitEnterOptions = {},
): MotionVariant {
  const enterDelay = opts.waitEnter ? DOCK_WAIT_ENTER_DELAY_S : 0;
  const enterT = timing(reduced, DUR.dockPopupScale, EASE_OUT, enterDelay);
  const exitT = timing(reduced, DUR.dockPopupScale, EASE_OUT);
  const transformOrigin = "bottom right";
  return {
    initial: { opacity: 0, scale: 0.85, transformOrigin },
    animate: {
      opacity: 1,
      scale: 1,
      transformOrigin,
      transition: { opacity: enterT, scale: enterT },
    },
    exit: {
      opacity: 0,
      scale: 0.9,
      transformOrigin,
      transition: { opacity: exitT, scale: exitT },
    },
  };
}

function scaleVariant(
  duration: number,
  from: number,
  reduced: boolean,
  transformOrigin: string,
): MotionVariant {
  const t = timing(reduced, duration, EASE_OUT);
  return {
    initial: { opacity: 0, scale: from, transformOrigin },
    animate: {
      opacity: 1,
      scale: 1,
      transformOrigin,
      transition: { opacity: t, scale: t },
    },
    exit: {
      opacity: 0,
      scale: 0.96,
      transformOrigin,
      transition: { opacity: t, scale: t },
    },
  };
}

/** 画面中央の画像拡大（Lightbox）の拡大縮小＋フェード */
export function lightboxScaleVariant(reduced: boolean): MotionVariant {
  return scaleVariant(DUR.lightboxScale, 0.92, reduced, "center");
}

/** ダイアログの content の出入り。メニュー・ポップオーバーと同じ 0.12s・.96→1 で、起点は中央 */
export function dialogScaleVariant(reduced: boolean): MotionVariant {
  return scaleVariant(DUR.layerScale, 0.96, reduced, "center");
}

/** メニュー・ポップオーバーの出入り。起点は zag が placement から決める `--transform-origin` */
export function layerScaleVariant(reduced: boolean): MotionVariant {
  return scaleVariant(DUR.layerScale, 0.96, reduced, "var(--transform-origin)");
}

export interface ColstackWidthOptions {
  widthPx?: number;
}

/** FilesView の階層ナビ用エッジが幅方向に出入りする。ルート要素に `overflow: hidden` が必要。 */
export function colstackWidthVariant(
  reduced: boolean,
  opts: ColstackWidthOptions = {},
): MotionVariant {
  const { widthPx = 46 } = opts;
  const t = timing(reduced, DUR.colstackWidth, EASE_DECEL);
  return {
    initial: { width: 0, opacity: 0 },
    animate: { width: widthPx, opacity: 1, transition: { width: t, opacity: t } },
    exit: { width: 0, opacity: 0, transition: { width: t, opacity: t } },
  };
}

/** 作品選択プレビューが右から出入りする（ADR-0012 §3）。 */
export function previewSlideVariant(reduced: boolean): MotionVariant {
  const t = timing(reduced, DUR.previewSlide, EASE_DECEL);
  return {
    initial: { x: "100%" },
    animate: { x: 0, transition: { x: t } },
    exit: { x: "100%", transition: { x: t } },
  };
}

/** 右に重ねるドロワー（キューのパネル）が右から少し動いてフェードで出入りする。 */
export function drawerSlideVariant(reduced: boolean): MotionVariant {
  const t = timing(reduced, DUR.drawerSlide, EASE_OUT);
  return {
    initial: { x: 24, opacity: 0 },
    animate: { x: 0, opacity: 1, transition: { x: t, opacity: t } },
    exit: { x: 24, opacity: 0, transition: { x: t, opacity: t } },
  };
}

/**
 * variant トークンの唯一の入口。`prefers-reduced-motion: reduce` のとき、返す全 variant の
 * duration/delay を 0 にする（値そのものは変えないため opacity 等のアニメーションは瞬時に完了する）。
 * 各ビルダーは reduced を除いた純粋関数としても直接呼び出せる（ユニットテスト用）。
 */
export function useMotionVariants() {
  const reduced = useReducedMotion() ?? false;
  return {
    reduced,
    fade: () => fadeVariant(reduced),
    playbackBurst: () => playbackBurstVariant(reduced),
    fadeSlideUp: () => fadeSlideUpVariant(reduced),
    collapse: () => collapseVariant(reduced),
    dockBarSlide: () => dockBarSlideVariant(reduced),
    dockBarSwitch: (opts?: WaitEnterOptions) => dockBarSwitchVariant(reduced, opts),
    dockPopupScale: (opts?: WaitEnterOptions) => dockPopupScaleVariant(reduced, opts),
    lightboxScale: () => lightboxScaleVariant(reduced),
    layerScale: () => layerScaleVariant(reduced),
    dialogScale: () => dialogScaleVariant(reduced),
    colstackWidth: (opts?: ColstackWidthOptions) => colstackWidthVariant(reduced, opts),
    previewSlide: () => previewSlideVariant(reduced),
    drawerSlide: () => drawerSlideVariant(reduced),
  };
}
