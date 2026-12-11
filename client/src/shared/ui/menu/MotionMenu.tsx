import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  type HTMLAttributes,
  type MutableRefObject,
  cloneElement,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactElement,
  type ReactNode,
  type Ref,
} from "react";
import { Menu, useMenu, type UseMenuProps, type UseMenuReturn } from "@ark-ui/react/menu";
import { Portal } from "@ark-ui/react/portal";
import { AnimatePresence, motion, useIsPresent } from "motion/react";
import {
  findLayerTrigger,
  isInsideMenuContent,
  layerContainer,
  MENU_CONTENT_SELECTOR,
  MENU_TRIGGER_SELECTOR,
  openLayers,
  registerContextMenuReturnTarget,
} from "../layer/layerDom";
import { layerPositioning } from "../layer/layerPositioning";
import { ignoreComposingKey, isComposingKey } from "../layer/keys";
import { disabledTriggerProps, MENU_OPEN_KEYS } from "../layer/layerTrigger";
import { useCloseOnAnchorScroll } from "../layer/useCloseOnAnchorScroll";
import { useCloseOnParentExit } from "../layer/useCloseOnParentExit";
import { usePresenceLifetime } from "../layer/usePresenceLifetime";
import { useMotionVariants } from "../useMotionVariants";
import { I } from "../Icon";
import { MENU_LABEL_CLASS, menuItemClass, menuPanelClass } from "./menuStyles";

interface MotionMenuProps extends UseMenuProps {
  /** ラジオを持つメニューの現在値。キーボードで開いたとき、先頭ではなくこの項目をハイライトする */
  initialHighlight?: string | null;
  /** 無効。フォーカスを残したまま、開く操作（ポインター・キーボード）を受けなくする */
  disabled?: boolean;
  /** 親が AnimatePresence で退出に入ったら閉じる */
  closeOnParentExit?: boolean;
  /** 閉じているときの開く操作（ポインター・Enter・Space・ArrowDown・ArrowUp）で呼ぶ。true を返すと開かない */
  interceptOpen?: () => boolean;
}

const INTERNALS = Symbol("motionMenuInternals");

interface MenuInternals {
  menu: UseMenuReturn;
  present: boolean;
  onExitComplete: () => void;
  triggerProps: HTMLAttributes<HTMLElement>;
  closeWithoutRestoringFocus: () => void;
  contextTriggerRef: MutableRefObject<HTMLElement | null>;
  returnFocusRef: MutableRefObject<(() => HTMLElement | null) | null>;
}

export interface MotionMenuHandle {
  open: boolean;
  /** フォーカスをトリガーへ戻して閉じる */
  closeAndReturn: () => void;
  readonly [INTERNALS]: MenuInternals;
}

export function useMotionMenu(props: MotionMenuProps = {}): MotionMenuHandle {
  const {
    onEscapeKeyDown,
    onInteractOutside,
    onPointerDownOutside,
    onHighlightChange,
    initialHighlight,
    onOpenChange,
    disabled = false,
    closeOnParentExit = false,
    interceptOpen,
    positioning,
    ...rest
  } = props;
  const keyboardOpenPending = useRef(false);
  const skipReturnFocus = useRef(false);
  const returnFocusRef = useRef<(() => HTMLElement | null) | null>(null);
  const menuRef = useRef<UseMenuReturn | null>(null);
  const menu = useMenu({
    loopFocus: true,
    ...rest,
    positioning: layerPositioning(positioning),
    onOpenChange: (details) => {
      onOpenChange?.(details);
      if (details.open) {
        skipReturnFocus.current = false;
        return;
      }
      keyboardOpenPending.current = false;
      if (skipReturnFocus.current) return;
      // 右クリックのメニューは Ark UI がフォーカスを戻さないので、アプリが決めた戻し先へ戻す。
      // フォーカスが別の要素へ移っていれば動かさない
      queueMicrotask(() => {
        const active = document.activeElement;
        if (active !== document.body && !isInsideMenuContent(active)) return;
        returnFocusRef.current?.()?.focus({ preventScroll: true });
      });
    },
    onHighlightChange: (details) => {
      onHighlightChange?.(details);
      // キーボードで開くと Ark UI が先頭（または末尾）を選ぶ。その最初の1回だけ現在値へ置き換える
      if (!keyboardOpenPending.current || details.highlightedValue === null) return;
      keyboardOpenPending.current = false;
      if (initialHighlight != null && details.highlightedValue !== initialHighlight) {
        menuRef.current?.api.setHighlightedValue(initialHighlight);
      }
    },
    onInteractOutside: (event) => {
      onInteractOutside?.(event);
      // defaultPrevented は zag のツリー判定（サブメニュー・右クリックのトリガー）の結果
      if (event.defaultPrevented) return;
      if (event.detail.originalEvent.type !== "focusin") return;
      // 外へ移ったフォーカス（プログラムの focus()、別のメニューのトリガー）をトリガーへ奪い返さず、そのまま閉じる。
      // CLOSE の restoreFocus: false は zag の内部仕様（Ark UI の版固定に依存）
      event.preventDefault();
      menuRef.current?.service.send({ type: "CLOSE", restoreFocus: false });
    },
    onPointerDownOutside: (event) => {
      onPointerDownOutside?.(event);
      // 別のメニューのトリガーは、押してもフォーカスを受けない（Ark UI が pointerdown を止める）。
      // このメニューが閉じて中身が消えるときに body へ落ちないよう、先にそのトリガーへ移す
      const target = event.detail.originalEvent.target;
      const trigger = target instanceof Element ? target.closest(MENU_TRIGGER_SELECTOR) : null;
      if (trigger instanceof HTMLElement) trigger.focus({ preventScroll: true });
    },
    onEscapeKeyDown: (event) => {
      // IME の変換中の Esc は、変換の取消に使われるので閉じない
      if (isComposingKey(event)) event.preventDefault();
      else onEscapeKeyDown?.(event);
    },
  });
  useLayoutEffect(() => {
    menuRef.current = menu;
  });
  const { open } = menu.api;
  const lifetime = usePresenceLifetime(open);

  const closeAndReturn = useCallback(() => menuRef.current?.api.setOpen(false), []);
  const closeWithoutRestoringFocus = useCallback(() => {
    skipReturnFocus.current = true;
    menuRef.current?.service.send({ type: "CLOSE", restoreFocus: false });
  }, []);
  const contentId = menu.api.getContentProps().id ?? "";
  const contextTriggerRef = useRef<HTMLElement | null>(null);
  const getAnchor = useCallback(
    () => findLayerTrigger(contentId) ?? contextTriggerRef.current,
    [contentId],
  );
  useCloseOnAnchorScroll(open, getAnchor, closeAndReturn);
  useCloseOnParentExit(closeOnParentExit, open, closeAndReturn);

  const triggerProps = {
    ...(interceptOpen && {
      onKeyDownCapture: (event: ReactKeyboardEvent) => {
        if (!open && MENU_OPEN_KEYS.has(event.key) && interceptOpen()) event.preventDefault();
      },
      onClickCapture: (event: ReactMouseEvent) => {
        if (open || !interceptOpen()) return;
        event.preventDefault();
        event.stopPropagation();
      },
    }),
    ...disabledTriggerProps(disabled, MENU_OPEN_KEYS),
    // キーボードで開いたかどうかを覚える
    onKeyDown: (event: ReactKeyboardEvent) => {
      keyboardOpenPending.current =
        !event.defaultPrevented && !open && MENU_OPEN_KEYS.has(event.key);
    },
    onPointerDown: () => {
      keyboardOpenPending.current = false;
    },
  };

  return {
    open,
    closeAndReturn,
    [INTERNALS]: {
      menu,
      ...lifetime,
      triggerProps,
      closeWithoutRestoringFocus,
      contextTriggerRef,
      returnFocusRef,
    },
  };
}

const HandleContext = createContext<MotionMenuHandle | null>(null);

function useMenuInternals(): MenuInternals {
  const handle = useContext(HandleContext);
  if (!handle) throw new Error("メニューの部品は MotionMenuRoot の中に置く");
  return handle[INTERNALS];
}

/** フォーカスをトリガーへ戻さずにメニューを閉じる。別の層を開く項目（MenuLayerItem）が使う */
export function useCloseMenuWithoutRestoringFocus(): () => void {
  return useMenuInternals().closeWithoutRestoringFocus;
}

/** Menu.RootProvider の代わり。退出アニメーションの間、Ark UI の寿命を延ばす */
export function MotionMenuRoot({
  handle,
  children,
}: {
  handle: MotionMenuHandle;
  children: ReactNode;
}) {
  const { menu, present } = handle[INTERNALS];
  return (
    <Menu.RootProvider value={menu} present={present}>
      <HandleContext.Provider value={handle}>{children}</HandleContext.Provider>
    </Menu.RootProvider>
  );
}

/** Menu.Trigger asChild に、開閉キーの記録と disabled の処理を合わせる */
export function MotionMenuTrigger({ children }: { children: ReactElement }) {
  const { triggerProps } = useMenuInternals();
  return (
    <Menu.Trigger asChild {...triggerProps}>
      {children}
    </Menu.Trigger>
  );
}

function isKeyboardContextMenu(event: ReactMouseEvent): boolean {
  const { pointerType } = event.nativeEvent as PointerEvent;
  return (
    event.button === 0 &&
    !event.ctrlKey &&
    pointerType !== "mouse" &&
    pointerType !== "touch" &&
    pointerType !== "pen"
  );
}

type ChildProps = Record<string, unknown> & { ref?: Ref<HTMLElement>; style?: object };

const LONG_PRESS_HANDLERS = ["onPointerDown", "onPointerCancel", "onPointerMove", "onPointerUp"];

function chainHandlers(own: unknown, added: unknown): unknown {
  if (typeof own !== "function" || typeof added !== "function") return added ?? own;
  return (...args: unknown[]) => {
    own(...args);
    added(...args);
  };
}

/**
 * 右クリックで開くメニュー。一覧の外枠など1つの要素を children にする（行ごとには置かない）。
 * children の中身は Ark UI のメニューの context の外に描くので、中に別のメニュー（ボタン起点など）を置いても
 * サブメニューとして登録されず、独立して動く。menu はメニューの中身（MenuPopup）。
 * resolveTarget は開く前（capture 段）に呼び、対象を状態へ確定する。false を返すと開かず、
 * ブラウザのメニューも出さない。メニューキーと Shift+F10 は、フォーカス中の要素の矩形を起点に開く。
 * returnFocusTo は、メニューを閉じたとき・メニューの項目から開いた層を閉じたときにフォーカスを戻す先を返す
 */
export function MotionContextMenu({
  handle,
  resolveTarget,
  returnFocusTo,
  menu: popup,
  children,
}: {
  handle: MotionMenuHandle;
  resolveTarget: (event: ReactMouseEvent) => boolean;
  returnFocusTo: () => HTMLElement | null;
  menu: ReactNode;
  children: ReactElement<ChildProps>;
}) {
  const { menu, contextTriggerRef, returnFocusRef } = handle[INTERNALS];
  useLayoutEffect(() => {
    returnFocusRef.current = returnFocusTo;
  });
  const triggerId = menu.api.getTriggerProps().id;
  const contextTriggerId = menu.api.getContextTriggerProps().id;
  useLayoutEffect(() => {
    const ids = [triggerId, contextTriggerId].filter((id): id is string => Boolean(id));
    return registerContextMenuReturnTarget(ids, () => returnFocusRef.current?.() ?? null);
  }, [triggerId, contextTriggerId, returnFocusRef]);
  const childRef = children.props.ref;
  const setRef = useCallback(
    (el: HTMLElement | null) => {
      contextTriggerRef.current = el;
      if (typeof childRef === "function") childRef(el);
      else if (childRef) childRef.current = el;
    },
    [contextTriggerRef, childRef],
  );
  const onContextMenuCapture = (event: ReactMouseEvent<HTMLElement>) => {
    if (!resolveTarget(event)) {
      event.preventDefault();
      event.stopPropagation();
      menu.api.setOpen(false);
      return;
    }
    if (!isKeyboardContextMenu(event) || !(event.target instanceof Element)) return;
    // ポインターを伴わない contextmenu は座標が無いので、フォーカス中の要素の矩形を起点に開く。
    // ContextTrigger の onContextMenu が送るのと同じ CONTEXT_MENU は zag の内部仕様（Ark UI の版固定に依存）
    const rect = event.target.getBoundingClientRect();
    event.preventDefault();
    event.stopPropagation();
    menu.service.send({
      type: "CONTEXT_MENU",
      point: { x: rect.left + Math.min(rect.width / 2, 48), y: rect.top + rect.height / 2 },
    });
  };
  // zag 独自の長押し（pointerdown で始まるタイマー）は対象の確定を通らずに開くので使わず、タッチ・ペンは
  // ブラウザの contextmenu だけで開く（iPadOS の Safari は出さない。ADR-0045）。LONG_PRESS_HANDLERS は @zag-js/menu 1.49.0 の
  // getContextTriggerProps の内部仕様（Ark UI の版固定に依存）
  const triggerProps: ChildProps = { ...menu.api.getContextTriggerProps() };
  for (const key of LONG_PRESS_HANDLERS) delete triggerProps[key];
  const merged: ChildProps = { ...triggerProps, onContextMenuCapture, ref: setRef };
  for (const key of Object.keys(triggerProps)) {
    if (key === "style") merged.style = { ...children.props.style, ...triggerProps.style };
    else merged[key] = chainHandlers(children.props[key], triggerProps[key]);
  }
  return (
    <>
      {cloneElement(children, merged)}
      <MotionMenuRoot handle={handle}>{popup}</MotionMenuRoot>
    </>
  );
}

/**
 * サブメニューの Esc。Ark UI は Esc でルートまで閉じるので、操作できるメニューが2つ以上開いているときは
 * window の capture 段で受け、最前面のメニューへ ArrowLeft を送って1段だけ閉じる（ADR-0043）
 */
function useSubmenuEscape() {
  useEffect(() => {
    // インスタンスごとに別の関数を登録し、1つのアンマウントでほかが外れないようにする。
    // stopImmediatePropagation で、同時にマウントされた別のインスタンスが2度処理しない
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || isComposingKey(event)) return;
      const menus = openLayers().filter((el) => el.matches(MENU_CONTENT_SELECTOR));
      const front = menus[menus.length - 1];
      if (menus.length < 2 || !front) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      front.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true, cancelable: true }),
      );
    };
    window.addEventListener("keydown", onEscape, true);
    return () => window.removeEventListener("keydown", onEscape, true);
  }, []);
}

/** 親のメニューの中身（MenuPopup の children）に置く、右へ開くサブメニュー */
export function MotionSubMenu({
  label,
  disabled = false,
  popupClassName,
  children,
}: {
  label: string;
  disabled?: boolean;
  popupClassName?: string;
  children: ReactNode;
}) {
  if (disabled) {
    return (
      <Menu.Item value={`sub-${label}`} valueText={label} disabled className={menuItemClass()}>
        <span className={MENU_LABEL_CLASS}>{label}</span>
        <I.chev size={13} className="shrink-0" />
      </Menu.Item>
    );
  }
  return (
    <EnabledSubMenu label={label} popupClassName={popupClassName}>
      {children}
    </EnabledSubMenu>
  );
}

function EnabledSubMenu({
  label,
  popupClassName,
  children,
}: {
  label: string;
  popupClassName?: string;
  children: ReactNode;
}) {
  useSubmenuEscape();
  const menu = useMotionMenu({ positioning: { placement: "right-start", gutter: 2 } });
  return (
    <MotionMenuRoot handle={menu}>
      <Menu.TriggerItem className={menuItemClass()}>
        <span className={MENU_LABEL_CLASS}>{label}</span>
        <I.chev size={13} className="shrink-0 text-ink-3" />
      </Menu.TriggerItem>
      <MenuPopup aria-label={label} className={popupClassName}>
        {children}
      </MenuPopup>
    </MotionMenuRoot>
  );
}

interface MenuPopupProps {
  narrow?: boolean;
  /** パネルの寸法の上書き（幅の固定など） */
  className?: string;
  "aria-label"?: string;
  children: ReactNode;
}

/** AnimatePresence の直接の子。退出中は inert にして、中身を操作できないようにする */
function Popup({
  container,
  narrow,
  className,
  children,
  ...rest
}: MenuPopupProps & { container: HTMLElement | null }) {
  const isPresent = useIsPresent();
  const { layerScale } = useMotionVariants();
  const containerRef = useRef(container);
  return (
    <Portal container={containerRef}>
      <Menu.Positioner>
        <Menu.Content asChild>
          <motion.div
            {...layerScale()}
            {...rest}
            onKeyDownCapture={ignoreComposingKey}
            inert={!isPresent}
            className={menuPanelClass({ narrow, className })}
          >
            {children}
          </motion.div>
        </Menu.Content>
      </Menu.Positioner>
    </Portal>
  );
}

/** MotionMenuRoot の中に置く。開閉は Ark UI の状態、出入りの表示は AnimatePresence */
export function MenuPopup(props: MenuPopupProps) {
  const { menu, onExitComplete } = useMenuInternals();
  const { api } = menu;
  return (
    <AnimatePresence onExitComplete={onExitComplete}>
      {api.open && (
        <Popup
          key="popup"
          container={layerContainer(findLayerTrigger(api.getContentProps().id ?? ""))}
          {...props}
        />
      )}
    </AnimatePresence>
  );
}
