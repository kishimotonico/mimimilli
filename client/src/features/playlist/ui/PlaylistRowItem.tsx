import { cn } from "../../../shared/lib/cn";
import { I } from "../../../shared/ui/Icon";

interface PlaylistRowItemProps {
  id: string;
  name: string;
  pinned: boolean;
  active: boolean;
  onSelect: () => void;
}

export default function PlaylistRowItem({
  id,
  name,
  pinned,
  active,
  onSelect,
}: PlaylistRowItemProps) {
  return (
    <button
      type="button"
      data-sidebar-row={id}
      className={cn("mll-sbrow", active && "is-on")}
      aria-current={active ? "true" : undefined}
      onClick={onSelect}
    >
      <I.playlist size={15} />
      <span className="nm">{name}</span>
      {pinned && (
        <span className="pin" aria-label="ピン留め">
          <I.pin size={12} />
        </span>
      )}
    </button>
  );
}
