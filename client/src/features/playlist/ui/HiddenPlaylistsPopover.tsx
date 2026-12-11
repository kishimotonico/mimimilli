import type { Playlist } from "@mimimilli/shared";
import { I } from "../../../shared/ui/Icon";
import {
  MotionPopoverRoot,
  PopoverPopup,
  useMotionPopover,
} from "../../../shared/ui/popover/MotionPopover";

interface HiddenPlaylistsPopoverProps {
  open: boolean;
  triggerId: string;
  playlists: readonly Playlist[];
  onClose: () => void;
  onOpenPlaylist: (playlist: Playlist) => void;
  onShow: (playlist: Playlist) => void;
}

/** 「非表示」の行の右に開く、非表示のプレイリストの一覧。名前でその画面を開き、「表示する」でサイドバーへ戻す */
export default function HiddenPlaylistsPopover({
  open,
  triggerId,
  playlists,
  onClose,
  onOpenPlaylist,
  onShow,
}: HiddenPlaylistsPopoverProps) {
  const popover = useMotionPopover({
    open,
    ids: { trigger: triggerId },
    positioning: { placement: "right-start", offset: { mainAxis: 6, crossAxis: -6 } },
    onOpenChange: ({ open: nextOpen }) => {
      if (!nextOpen) onClose();
    },
  });

  return (
    <MotionPopoverRoot handle={popover}>
      <PopoverPopup className="w-[248px] p-1.5" aria-label="非表示のプレイリスト">
        <div className="px-1.5 pt-1 pb-1.5 font-sans text-[10px] font-semibold tracking-[0.08em] text-ink-2">
          非表示
        </div>
        <ul className="m-0 max-h-[320px] list-none overflow-y-auto p-0">
          {playlists.map((playlist) => (
            <li
              key={playlist.id}
              className="flex h-7 items-center gap-1 rounded-1 pr-1 hover:bg-paper-2"
            >
              <button
                type="button"
                className="flex h-7 min-w-0 flex-1 cursor-default items-center gap-2 rounded-1 pl-2 text-left font-jp text-body text-ink-1 outline-none hover:text-ink-0 focus-visible:bg-paper-2 focus-visible:text-ink-0"
                onClick={() => {
                  popover.closeAndReturn();
                  onOpenPlaylist(playlist);
                }}
              >
                <I.playlist size={14} className="shrink-0 text-ink-3" />
                <span className="min-w-0 flex-1 truncate">{playlist.name}</span>
              </button>
              <button
                type="button"
                className="h-[22px] shrink-0 cursor-default rounded-1 px-1.5 font-sans text-[11px] font-medium text-acc-ink hover:bg-paper-3"
                aria-label={`「${playlist.name}」を表示する`}
                onClick={() => onShow(playlist)}
              >
                表示する
              </button>
            </li>
          ))}
        </ul>
      </PopoverPopup>
    </MotionPopoverRoot>
  );
}
