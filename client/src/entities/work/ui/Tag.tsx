import WithTooltip from "../../../shared/ui/tooltip/WithTooltip";
import { resolveTagPrefix, type TagPrefix } from "@mimimilli/shared";
import { parseTag } from "../model";
import { tagPrefixColorToCss } from "../tagPrefixColor";
import { cn } from "../../../shared/lib/cn";
import { I } from "../../../shared/ui/Icon";

interface TagProps {
  tag: string;
  /** このタグの prefix に対応する定義（ADR-0005）。ラベル・色をここから引く。
   *  未登録 prefix は prefix 文字列そのままのフォールバック表示 */
  definition?: TagPrefix | null;
  onRemove?: () => void;
  onClick?: (opts: { ctrlKey: boolean; metaKey: boolean }) => void;
  /** onClick を持つ操作チップのアクセシブルネーム */
  ariaLabel?: string;
  /** 削除リクエスト送信中。専用のスピナーに差し替え、クリック不可にする */
  pending?: boolean;
  /** 直前の削除が失敗した。目立たせて onRemove をリトライ導線として使う */
  failed?: boolean;
}

const TAG_BASE =
  "group inline-flex h-5 items-center gap-[3px] whitespace-nowrap rounded-1 bg-paper-2 px-[7px] font-jp text-secondary text-ink-1 hover:bg-paper-3";

// 通常時は薄く、hover/focus時だけ強調する（誤操作の的にならないようにする）。
const REMOVE_BUTTON =
  "cursor-pointer bg-transparent p-0 text-[13px] leading-none text-ink-4 opacity-40 transition-opacity duration-150 group-hover:opacity-100 group-hover:text-ink-0 focus-visible:opacity-100 focus-visible:text-ink-0";

function RemoveSlot({
  value,
  onRemove,
  pending,
  failed,
}: {
  value: string;
  onRemove?: () => void;
  pending?: boolean;
  failed?: boolean;
}) {
  if (pending) {
    return (
      <span className="inline-flex h-[13px] w-[13px] items-center justify-center" aria-hidden>
        <I.refresh
          size={10}
          className="motion-safe:animate-spin motion-reduce:animate-none text-ink-3"
        />
      </span>
    );
  }
  if (!onRemove) return null;
  const button = (
    <button
      type="button"
      className={cn(REMOVE_BUTTON, failed && "opacity-100 text-[color:var(--r-coral)]")}
      aria-label={
        failed
          ? `タグ「${value}」の削除に失敗しました。クリックして再試行`
          : `タグ「${value}」を削除`
      }
      onClick={(e) => {
        e.stopPropagation();
        onRemove();
      }}
    >
      {failed ? <I.refresh size={10} /> : "×"}
    </button>
  );
  return failed ? (
    <WithTooltip content="削除に失敗しました。押すと再試行">{button}</WithTooltip>
  ) : (
    button
  );
}

export default function Tag({
  tag,
  definition,
  onRemove,
  onClick,
  ariaLabel,
  pending,
  failed,
}: TagProps) {
  const parsed = parseTag(tag);
  const tagClass = cn(
    TAG_BASE,
    onClick && "cursor-pointer",
    failed && "ring-1 ring-[color:var(--r-coral)]",
  );

  if (parsed.kind === "flat") {
    const content = (
      <>
        {parsed.value}
        <RemoveSlot value={parsed.value} onRemove={onRemove} pending={pending} failed={failed} />
      </>
    );

    if (onClick && !onRemove) {
      return (
        <button
          type="button"
          className={tagClass}
          aria-label={ariaLabel}
          onClick={(e) => onClick({ ctrlKey: e.ctrlKey, metaKey: e.metaKey })}
        >
          {content}
        </button>
      );
    }

    return <span className={tagClass}>{content}</span>;
  }

  // ラベル・色の解決は resolveTagPrefix（shared/src/tagPrefix.ts）に集約し、
  // smartFolderDefinitions.getGroupByLabel と結果を揃える。definition は呼び出し側が
  // 既に見つけている単一の定義なので、それを1件のリストとして渡す。
  const { label: catLabel, color } = resolveTagPrefix(
    parsed.prefix,
    definition ? [definition] : [],
  );
  const valueStyle = { color: tagPrefixColorToCss(color) };

  const content = (
    <>
      <span className="max-w-[64px] overflow-hidden text-ellipsis font-mono text-label uppercase text-ink-2">
        {catLabel}
      </span>
      <span className="font-medium" style={valueStyle}>
        {parsed.value}
      </span>
      <RemoveSlot value={parsed.value} onRemove={onRemove} pending={pending} failed={failed} />
    </>
  );

  if (onClick && !onRemove) {
    return (
      <button
        type="button"
        className={tagClass}
        aria-label={ariaLabel}
        onClick={(e) => onClick({ ctrlKey: e.ctrlKey, metaKey: e.metaKey })}
      >
        {content}
      </button>
    );
  }

  return <span className={tagClass}>{content}</span>;
}
