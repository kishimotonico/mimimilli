// 再生ポップアップのドラッグ移動。
// ボタン・入力・シークバー上からはドラッグを開始させず、余白部分のみを掴む。
// 位置は playerPopupOffsetAtom（localStorage）に確定値のみを書き込み、ドラッグ中は
// motion value（x/y）だけで追従させる。初期位置付近での離しは吸着してオフセットをリセットする。

import { useAtom } from "jotai";
import { animate, useDragControls, useMotionValue, type PanInfo } from "motion/react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { playerPopupOffsetAtom, type PlayerPopupOffset } from "./playerPresentationAtoms";
import { clamp } from "../../../shared/lib/clamp";
import { isFromPortaledLayer } from "../../../shared/ui/layer/layerEvents";
import { isPrimaryPointerButton } from "../../../shared/lib/pointerButton";
import { useMotionVariants } from "../../../shared/ui/useMotionVariants";

/** 離した位置が初期位置からこの距離(px)以内なら吸着して初期位置へ戻す。 */
const SNAP_DISTANCE_PX = 70;
const RESET_DURATION_S = 0.22;
/** ドラッグの起点判定から除外する操作系要素。 */
const DRAG_IGNORE_SELECTOR = "button, input, a, [role='slider'], [data-scope='slider']";

interface DragConstraints {
  top: number;
  left: number;
  right: number;
  bottom: number;
}

/** 実測前に暫定で使う無制約の範囲。0,0,0,0 にすると mount 直後に motion が x/y を 0 へ強制してしまう。 */
const UNBOUNDED_CONSTRAINTS: DragConstraints = {
  top: -Infinity,
  left: -Infinity,
  right: Infinity,
  bottom: Infinity,
};

export interface PopupDragBind {
  popupRef: React.RefObject<HTMLDivElement | null>;
  dragControls: ReturnType<typeof useDragControls>;
  dragConstraints: DragConstraints;
  x: ReturnType<typeof useMotionValue<number>>;
  y: ReturnType<typeof useMotionValue<number>>;
  onPointerDown: (e: React.PointerEvent) => void;
  onDoubleClick: (e: React.MouseEvent) => void;
  onDragEnd: (event: PointerEvent | MouseEvent | TouchEvent, info: PanInfo) => void;
}

export interface PopupLayout {
  viewportWidth: number;
  viewportHeight: number;
  /** CSS の right/bottom（transform 適用前の初期位置） */
  rightPx: number;
  bottomPx: number;
  width: number;
  height: number;
}

/** 右によける面との間 */
const AVOID_GAP_PX = 16;

/**
 * ドラッグできる範囲。avoidRight は右端から空けておく幅（キューのドロワー）。
 * 画面が狭くて空けきれないときは、左端に寄せる。
 */
export function popupConstraints(layout: PopupLayout, avoidRight: number): DragConstraints {
  const left = -(layout.viewportWidth - layout.rightPx - layout.width);
  const right =
    avoidRight > 0 ? Math.max(left, layout.rightPx - avoidRight - AVOID_GAP_PX) : layout.rightPx;
  return {
    left: Math.min(left, right),
    top: -(layout.viewportHeight - layout.bottomPx - layout.height),
    right,
    bottom: layout.bottomPx,
  };
}

function clampOffset(offset: PlayerPopupOffset, constraints: DragConstraints): PlayerPopupOffset {
  return {
    x: clamp(offset.x, constraints.left, constraints.right),
    y: clamp(offset.y, constraints.top, constraints.bottom),
  };
}

/** キューのドロワーの幅（CSS 変数 --queue-drawer-width）。読めなければ 0 */
function drawerWidthPx(el: HTMLElement): number {
  return Number.parseFloat(getComputedStyle(el).getPropertyValue("--queue-drawer-width")) || 0;
}

/**
 * avoidDrawer が true の間、キューのドロワーの幅だけ右を空ける。保存する位置は変えず、見た目の位置だけを範囲へ寄せるので、
 * 空けなくてよくなれば元の位置へ戻る。
 */
export function usePopupDrag(avoidDrawer = false): PopupDragBind {
  const popupRef = useRef<HTMLDivElement>(null);
  const dragControls = useDragControls();
  const [offset, setOffset] = useAtom(playerPopupOffsetAtom);
  const { reduced } = useMotionVariants();

  const offsetRef = useRef(offset);
  offsetRef.current = offset;
  const avoidDrawerRef = useRef(avoidDrawer);
  avoidDrawerRef.current = avoidDrawer;

  const x = useMotionValue(offset.x);
  const y = useMotionValue(offset.y);

  const [dragConstraints, setDragConstraints] = useState<DragConstraints>(UNBOUNDED_CONSTRAINTS);
  const dragConstraintsRef = useRef(dragConstraints);
  dragConstraintsRef.current = dragConstraints;

  const moveTo = useCallback(
    (target: PlayerPopupOffset, animated: boolean) => {
      const duration = animated && !reduced ? RESET_DURATION_S : 0;
      if (duration === 0) {
        x.set(target.x);
        y.set(target.y);
        return;
      }
      animate(x, target.x, { duration, ease: [0, 0, 0.2, 1] });
      animate(y, target.y, { duration, ease: [0, 0, 0.2, 1] });
    },
    [reduced, x, y],
  );

  const recomputeConstraints = useCallback(
    (animated = false) => {
      const el = popupRef.current;
      if (!el) return;
      // getBoundingClientRect は入場アニメ中の scale の影響を受けて縮んだ値になるため使わない。
      // offsetWidth/offsetHeight は transform の影響を受けないレイアウトサイズ、
      // 初期位置は CSS の right/bottom（transform 適用前の値）から直接求める。
      const style = getComputedStyle(el);
      const layout: PopupLayout = {
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        rightPx: Number.parseFloat(style.right) || 0,
        bottomPx: Number.parseFloat(style.bottom) || 0,
        width: el.offsetWidth,
        height: el.offsetHeight,
      };
      const next = popupConstraints(layout, avoidDrawerRef.current ? drawerWidthPx(el) : 0);
      setDragConstraints(next);

      const stored = offsetRef.current;
      const storable = clampOffset(stored, popupConstraints(layout, 0));
      if (storable.x !== stored.x || storable.y !== stored.y) setOffset(storable);
      const target = clampOffset(storable, next);
      if (target.x !== x.get() || target.y !== y.get()) moveTo(target, animated);
    },
    [moveTo, setOffset, x, y],
  );

  useLayoutEffect(() => {
    recomputeConstraints();
  }, [recomputeConstraints]);

  const avoidDrawerApplied = useRef(avoidDrawer);
  useLayoutEffect(() => {
    if (avoidDrawerApplied.current === avoidDrawer) return;
    avoidDrawerApplied.current = avoidDrawer;
    recomputeConstraints(true);
  }, [avoidDrawer, recomputeConstraints]);

  useEffect(() => {
    const onResize = () => recomputeConstraints();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [recomputeConstraints]);

  const resetToOrigin = useCallback(() => {
    moveTo(clampOffset({ x: 0, y: 0 }, dragConstraintsRef.current), true);
    // 既に原点なら書き込み・再レンダー不要（未ドラッグ状態での通常クリックが毎回ここを通るため）。
    const current = offsetRef.current;
    if (current.x === 0 && current.y === 0) return;
    setOffset({ x: 0, y: 0 });
  }, [moveTo, setOffset]);

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (!isPrimaryPointerButton(e) || isFromPortaledLayer(e)) return;
      if (e.target instanceof Element && e.target.closest(DRAG_IGNORE_SELECTOR)) return;
      dragControls.start(e);
    },
    [dragControls],
  );

  const onDoubleClick = useCallback(
    (e: React.MouseEvent) => {
      if (isFromPortaledLayer(e)) return;
      if (e.target instanceof Element && e.target.closest(DRAG_IGNORE_SELECTOR)) return;
      resetToOrigin();
    },
    [resetToOrigin],
  );

  const onDragEnd = useCallback(() => {
    const rawX = x.get();
    const rawY = y.get();
    const constraints = dragConstraintsRef.current;
    const origin = clampOffset({ x: 0, y: 0 }, constraints);
    if (Math.hypot(rawX - origin.x, rawY - origin.y) <= SNAP_DISTANCE_PX) {
      resetToOrigin();
      return;
    }
    const next: PlayerPopupOffset = {
      x: clamp(rawX, constraints.left, constraints.right),
      y: clamp(rawY, constraints.top, constraints.bottom),
    };
    if (next.x !== rawX) x.set(next.x);
    if (next.y !== rawY) y.set(next.y);
    // 移動を伴わないクリック（next が現在値と同じ）では localStorage 書き込み・再レンダーを起こさない。
    const current = offsetRef.current;
    if (next.x === current.x && next.y === current.y) return;
    setOffset(next);
  }, [resetToOrigin, setOffset, x, y]);

  return {
    popupRef,
    dragControls,
    dragConstraints,
    x,
    y,
    onPointerDown,
    onDoubleClick,
    onDragEnd,
  };
}
