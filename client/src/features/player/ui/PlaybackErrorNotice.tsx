// 再生エラーの通知（文言・再試行・閉じる）。

import type { AudioEngineError } from "../../../entities/player/model/audioEngine";
import { formatPlaybackError } from "./formatPlaybackError";
import { I } from "../../../shared/ui/Icon";
import WithTooltip from "../../../shared/ui/tooltip/WithTooltip";
import IconButton from "../../../shared/ui/IconButton";
import { cn } from "../../../shared/lib/cn";

interface PlaybackErrorNoticeProps {
  error: AudioEngineError | null;
  className?: string;
  iconSize?: number;
  /** 再試行・閉じるボタンに足すクラス（暗い面の上で色を上書きする用） */
  buttonClassName?: string;
  /** 再試行（同じ音声の読み込み直し）。省略時はボタンを出さない */
  onRetry?: () => void;
  /** 通知を閉じる。省略時はボタンを出さない */
  onDismiss?: () => void;
}

export default function PlaybackErrorNotice({
  error,
  className,
  iconSize = 11,
  buttonClassName,
  onRetry,
  onDismiss,
}: PlaybackErrorNoticeProps) {
  if (!error) return null;

  const formatted = formatPlaybackError(error);

  return (
    <output className={cn(className)}>
      <I.err size={iconSize} />
      <WithTooltip content={formatted.details}>
        <span className="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap">
          {formatted.label}
        </span>
      </WithTooltip>
      {onRetry && (
        <IconButton
          icon={I.refresh}
          label="再試行"
          size="xs"
          className={cn("shrink-0", buttonClassName)}
          onClick={onRetry}
        />
      )}
      {onDismiss && (
        <IconButton
          icon={I.x}
          label="閉じる"
          size="xs"
          className={cn("shrink-0", buttonClassName)}
          onClick={onDismiss}
        />
      )}
    </output>
  );
}
