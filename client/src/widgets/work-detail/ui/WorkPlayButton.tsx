// 詳細パネルの再生スプリットボタン。主ボタン1つに再生アクションを集約し、
// 隣の▾から「最初から再生」（履歴あり/再生中のときのみ）と、キューへの追加を選べる。

import WithTooltip from "../../../shared/ui/tooltip/WithTooltip";
import { Menu } from "@ark-ui/react/menu";
import { I, type IconFC } from "../../../shared/ui/Icon";
import {
  MenuPopup,
  MotionMenuRoot,
  MotionMenuTrigger,
  useMotionMenu,
} from "../../../shared/ui/menu/MotionMenu";
import {
  MENU_LABEL_CLASS,
  MENU_SEPARATOR_CLASS,
  menuItemClass,
} from "../../../shared/ui/menu/menuStyles";

interface WorkPlayButtonProps {
  hasResume: boolean;
  isPlayable: boolean;
  /** 選択中の作品が現在プレイヤーにロードされているか（再生中・一時停止中の両方を含む） */
  isLoaded: boolean;
  /** isLoaded かつ実際に再生中か */
  isPlaying: boolean;
  resumeTime: string;
  /** 先頭（トラック0）から再生を開始する */
  onPlayFromStart: () => void;
  /** レジューム位置から再生を開始する */
  onResume: () => void;
  /** ロード中のトラックの再生/一時停止を切り替える */
  onTogglePlay: () => void;
  /** 作品まるごとをキューへ入れる */
  onEnqueue: (at: "next" | "end") => void;
}

interface MainAction {
  icon: IconFC;
  /** ボタンに表示する短い文言。時間テキストは載せない */
  text: string;
  /** 支援技術向けのアクセシブル名。textより状態が明確に伝わる言い回しにする */
  label: string;
  onClick: () => void;
}

function getMainAction(props: WorkPlayButtonProps): MainAction {
  const { isPlayable, isLoaded, isPlaying, hasResume, onPlayFromStart, onResume, onTogglePlay } =
    props;
  if (isLoaded) {
    return isPlaying
      ? { icon: I.pause, text: "一時停止", label: "一時停止", onClick: onTogglePlay }
      : { icon: I.play, text: "再生", label: "再生を再開", onClick: onTogglePlay };
  }
  if (hasResume && isPlayable) {
    return { icon: I.play, text: "続きから", label: "続きから再生", onClick: onResume };
  }
  return { icon: I.play, text: "再生", label: "最初から再生", onClick: onPlayFromStart };
}

export function WorkPlayButton(props: WorkPlayButtonProps) {
  const { isPlayable, isLoaded, hasResume, resumeTime, onPlayFromStart, onEnqueue } = props;
  const main = getMainAction(props);
  const MainIcon = main.icon;
  // ▾は「最初から再生」が主ボタンと別の意味を持つときだけ出す。ロード中（再生/一時停止）
  // か、非ロードで履歴ありのときは主ボタンが「続きから」/トグルなので▾に意味がある。
  // 非ロードで履歴なしは主ボタン自体が既に「最初から再生」なので▾は省略する。
  const showFromStart = isLoaded || hasResume;
  const showMenuTrigger = isPlayable;
  const tooltip = isLoaded
    ? main.label === main.text
      ? null
      : main.label
    : hasResume && isPlayable
      ? `続きから ${resumeTime}`
      : main.label;

  return (
    <div className="mle-prv__playsplit">
      <WithTooltip content={tooltip}>
        <button
          type="button"
          className={`mle-prv__playbtn ${showMenuTrigger ? "has-caret" : ""}`}
          disabled={!isPlayable}
          aria-label={main.label}
          onClick={main.onClick}
        >
          <MainIcon size={12} />
          <span>{main.text}</span>
        </button>
      </WithTooltip>
      {showMenuTrigger && (
        <PlayMenu
          showFromStart={showFromStart}
          onPlayFromStart={onPlayFromStart}
          onEnqueue={onEnqueue}
        />
      )}
    </div>
  );
}

/** ▾のメニュー。▾が消えるとき開いた状態を持ち越さないよう、メニューの状態ごとこの部品に閉じる */
function PlayMenu({
  showFromStart,
  onPlayFromStart,
  onEnqueue,
}: {
  showFromStart: boolean;
  onPlayFromStart: () => void;
  onEnqueue: (at: "next" | "end") => void;
}) {
  const menu = useMotionMenu({ positioning: { placement: "bottom-end" } });
  return (
    <MotionMenuRoot handle={menu}>
      <MotionMenuTrigger>
        <button type="button" className="mle-prv__playcaret" aria-label="再生メニュー">
          <I.chevD size={11} />
        </button>
      </MotionMenuTrigger>
      <MenuPopup aria-label="再生メニュー">
        {showFromStart && (
          <>
            <Menu.Item
              value="play-from-start"
              valueText="最初から再生"
              onSelect={onPlayFromStart}
              className={menuItemClass()}
            >
              <span className={MENU_LABEL_CLASS}>最初から再生</span>
            </Menu.Item>
            <Menu.Separator className={MENU_SEPARATOR_CLASS} />
          </>
        )}
        <Menu.Item
          value="play-next"
          valueText="次に再生"
          onSelect={() => onEnqueue("next")}
          className={menuItemClass()}
        >
          <span className={MENU_LABEL_CLASS}>次に再生</span>
        </Menu.Item>
        <Menu.Item
          value="add-end"
          valueText="末尾に追加"
          onSelect={() => onEnqueue("end")}
          className={menuItemClass()}
        >
          <span className={MENU_LABEL_CLASS}>末尾に追加</span>
        </Menu.Item>
      </MenuPopup>
    </MotionMenuRoot>
  );
}
