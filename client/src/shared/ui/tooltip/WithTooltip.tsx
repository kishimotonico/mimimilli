import { Portal } from "@ark-ui/react/portal";
import { Tooltip } from "@ark-ui/react/tooltip";
import {
  useContext,
  useEffect,
  useId,
  type FocusEvent,
  type PointerEvent,
  type ReactElement,
} from "react";
import { useLatest } from "../../lib/useLatest";
import type { Shortcut } from "../../lib/shortcuts";
import { InverseTooltipContext, TooltipHostContext, type TooltipHostValue } from "./tooltipContext";

interface WithTooltipProps {
  content: string;
  shortcut?: Shortcut;
  children: ReactElement<{ id?: string }>;
}

/** 子の要素1つにツールチップを付ける。TooltipHost の外では子をそのまま返す。 */
export default function WithTooltip({ content, shortcut, children }: WithTooltipProps) {
  const host = useContext(TooltipHostContext);
  if (!host) return children;
  return (
    <HostedTooltip host={host} content={content} shortcut={shortcut}>
      {children}
    </HostedTooltip>
  );
}

// 層（メニュー・ポップオーバー）が開いている間は、ポインターを戻しても出さない
function suppressWhileExpanded(e: PointerEvent<HTMLElement>) {
  if (e.currentTarget.getAttribute("aria-expanded") === "true") e.preventDefault();
}

interface HostedTooltipProps extends WithTooltipProps {
  host: TooltipHostValue;
}

function HostedTooltip({ host, content, shortcut, children }: HostedTooltipProps) {
  const { api, isTabNavigation } = host;
  const autoId = useId();
  const value = children.props.id ?? autoId;
  const inverse = useContext(InverseTooltipContext);
  const isCurrent = api.open && api.triggerValue === value;

  const apiRef = useLatest(api);
  useEffect(
    () => () => {
      const current = apiRef.current;
      if (current.open && current.triggerValue === value) current.setOpen(false);
    },
    [apiRef, value],
  );

  const handleFocus = (e: FocusEvent<HTMLElement>) => {
    if (isTabNavigation()) return;
    e.preventDefault();
    const current = apiRef.current;
    if (current.open && current.triggerValue !== value) current.setOpen(false);
  };

  return (
    <>
      <Tooltip.Trigger
        asChild
        value={value}
        onPointerOver={suppressWhileExpanded}
        onPointerMove={suppressWhileExpanded}
        onFocus={handleFocus}
      >
        {children}
      </Tooltip.Trigger>
      {isCurrent && (
        // 層（メニューなど）の中に置かれても、その Presence を拾わないよう自前の Presence を張り直す
        <Tooltip.RootProvider value={api}>
          <Portal>
            <Tooltip.Positioner>
              <Tooltip.Content className="mle-tooltip" data-tone={inverse ? "inverse" : undefined}>
                <span>{content}</span>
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
