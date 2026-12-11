import { SHORTCUTS, type Shortcut } from "../../../shared/lib/shortcuts";
import type { RepeatMode } from "../../../entities/player/model/queue";

/** 再生操作の名前（aria-label）とツールチップの文言。複数の面で同じ操作が並ぶので、ここから引く */
export interface PlayerControlText {
  text: string;
  shortcut?: Shortcut;
}

export const PLAYER_CONTROL_TEXT = {
  prev: { text: "前のトラック" },
  next: { text: "次のトラック" },
  seekBackward: { text: "10秒戻る", shortcut: SHORTCUTS.seekBackward },
  seekForward: { text: "10秒進む", shortcut: SHORTCUTS.seekForward },
  playbackOptions: { text: "再生オプション" },
  playbackRate: { text: "再生速度" },
} as const satisfies Record<string, PlayerControlText>;

const REPEAT_TEXT: Record<RepeatMode, string> = {
  off: "リピート: オフ",
  track: "リピート: 1トラック",
  queue: "リピート: キュー全体",
};

export function repeatText(repeat: RepeatMode): PlayerControlText {
  return { text: REPEAT_TEXT[repeat] };
}

/** リピートのボタンを押したときの次の段。オフ → 1トラック → キュー全体 */
export function nextRepeatMode(repeat: RepeatMode): RepeatMode {
  return repeat === "off" ? "track" : repeat === "track" ? "queue" : "off";
}

export function togglePlayText(isPlaying: boolean): PlayerControlText {
  return { text: isPlaying ? "一時停止" : "再生", shortcut: SHORTCUTS.togglePlay };
}

export function volumeText(volume: number): string {
  return `音量 ${volume}%`;
}
