import { Portal } from "@ark-ui/react/portal";
import { Tooltip } from "@ark-ui/react/tooltip";
import { mergeProps } from "@ark-ui/react/utils";
import {
  cloneElement,
  useCallback,
  useContext,
  useEffect,
  useId,
  type ComponentProps,
  type FocusEvent,
  type PointerEvent,
  type ReactElement,
  type Ref,
} from "react";
import { useLatest } from "../../lib/useLatest";
import type { Shortcut } from "../../lib/shortcuts";
import { InverseTooltipContext, TooltipHostContext, type TooltipHostValue } from "./tooltipContext";

type TriggerRest = Omit<ComponentProps<"button">, "content" | "children" | "ref" | "value">;

interface WithTooltipProps extends TriggerRest {
  /** null のときはツールチップを出さない（子の要素の型は変えない） */
  content: string | null;
  /** 見出し（content）の下に等幅で添える補足（パスなど） */
  detail?: string;
  shortcut?: Shortcut;
  children: ReactElement<{ id?: string; ref?: Ref<HTMLButtonElement> }>;
  ref?: Ref<HTMLButtonElement>;
}

function setRef<T>(ref: Ref<T> | undefined, node: T | null) {
  if (typeof ref === "function") ref(node);
  else if (ref) ref.current = node;
}

/**
 * 子の要素1つにツールチップを付ける。TooltipHost の外では子をそのまま返す。
 * MotionMenuTrigger など asChild の親から渡る props と ref は、子の要素へ流す。
 */
export default function WithTooltip({
  content,
  detail,
  shortcut,
  children,
  ref,
  ...rest
}: WithTooltipProps) {
  const host = useContext(TooltipHostContext);
  const childRef = children.props.ref;
  const composedRef = useCallback(
    (node: HTMLButtonElement | null) => {
      setRef(ref, node);
      setRef(childRef, node);
    },
    [ref, childRef],
  );

  if (!host) {
    return cloneElement(children, { ...mergeProps(rest, children.props), ref: composedRef });
  }
  return (
    <HostedTooltip
      host={host}
      content={content}
      detail={detail}
      shortcut={shortcut}
      triggerProps={rest}
      triggerRef={ref}
    >
      {children}
    </HostedTooltip>
  );
}

function isExpanded(e: { currentTarget: HTMLElement }) {
  return e.currentTarget.getAttribute("aria-expanded") === "true";
}

// 層（メニュー・ポップオーバー）が開いている間は、ポインターを戻しても出さない
function suppressWhileExpanded(e: PointerEvent<HTMLElement>) {
  if (isExpanded(e)) e.preventDefault();
}

function suppressAlways(e: { preventDefault: () => void }) {
  e.preventDefault();
}

interface HostedTooltipProps {
  host: TooltipHostValue;
  content: string | null;
  detail?: string;
  shortcut?: Shortcut;
  triggerProps: TriggerRest;
  triggerRef?: Ref<HTMLButtonElement>;
  children: ReactElement<{ id?: string }>;
}

function HostedTooltip({
  host,
  content,
  detail,
  shortcut,
  triggerProps,
  triggerRef,
  children,
}: HostedTooltipProps) {
  const { api, isTabNavigation } = host;
  const autoId = useId();
  const value = triggerProps.id ?? children.props.id ?? autoId;
  const inverse = useContext(InverseTooltipContext);
  const isCurrent = api.open && api.triggerValue === value;
  const hasContent = content !== null;

  const apiRef = useLatest(api);
  useEffect(
    () => () => {
      const current = apiRef.current;
      if (current.triggerValue !== value) return;
      // pointerleave を受けずに外れても、zag の hasPointerMoveOpened を残さない
      (current.getTriggerProps({ value }).onPointerLeave as (() => void) | undefined)?.();
      current.setOpen(false);
    },
    [apiRef, value],
  );

  useEffect(() => {
    if (isCurrent && !hasContent) apiRef.current.setOpen(false);
  }, [isCurrent, hasContent, apiRef]);

  const handleFocus = (e: FocusEvent<HTMLElement>) => {
    if (hasContent && isTabNavigation() && !isExpanded(e)) return;
    e.preventDefault();
    const current = apiRef.current;
    if (current.open && current.triggerValue !== value) current.setOpen(false);
  };

  return (
    <>
      <Tooltip.Trigger
        asChild
        value={value}
        ref={triggerRef}
        {...mergeProps(triggerProps, {
          onPointerOver: hasContent ? suppressWhileExpanded : suppressAlways,
          onPointerMove: hasContent ? suppressWhileExpanded : suppressAlways,
          onFocus: handleFocus,
        })}
      >
        {children}
      </Tooltip.Trigger>
      {isCurrent &&
        hasContent && (
          // 層（メニューなど）の中に置かれても、その Presence を拾わないよう自前の Presence を張り直す
          <Tooltip.RootProvider value={api}>
            <Portal>
              <Tooltip.Positioner>
                <Tooltip.Content
                  className="mle-tooltip"
                  data-tone={inverse ? "inverse" : undefined}
                  data-detail={detail ? "" : undefined}
                >
                  {detail ? (
                    <span className="mle-tooltip__body">
                      <span className="mle-tooltip__title">{content}</span>
                      <span className="mle-tooltip__detail">{detail}</span>
                    </span>
                  ) : (
                    <span>{content}</span>
                  )}
                  {shortcut && (
                    <span className="mle-tooltip__keys">
                      {shortcut.keys.map((key) => (
                        <kbd key={key}>{key}</kbd>
                      ))}
                    </span>
                  )}
                </Tooltip.Content>
              </Tooltip.Positioner>
            </Portal>
          </Tooltip.RootProvider>
        )}
    </>
  );
}
