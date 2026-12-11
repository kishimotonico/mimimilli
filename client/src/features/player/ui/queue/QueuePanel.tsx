import { useEffect, useMemo, useRef, useState } from "react";
import { useAtom, useAtomValue } from "jotai";
import { AnimatePresence, motion, useIsPresent } from "motion/react";
import {
  playerIsPlayingOrLoadingAtom,
  playerQueueAtom,
} from "../../../../entities/player/model/atoms";
import { usePlaybackService } from "../../../../entities/player/model/PlaybackServiceProvider";
import type { EntryId } from "../../../../entities/player/model/queue";
import { layerAtom } from "../../../../entities/navigation/model/appRouteStore";
import { cn } from "../../../../shared/lib/cn";
import { formatTime } from "../../../../shared/lib/format";
import { SHORTCUTS } from "../../../../shared/lib/shortcuts";
import { I } from "../../../../shared/ui/Icon";
import WithTooltip from "../../../../shared/ui/tooltip/WithTooltip";
import { useMotionVariants } from "../../../../shared/ui/useMotionVariants";
import { queueEntryView, remainingSummary, type QueueEntryView } from "../../model/queueEntryView";
import { buildQueueList } from "../../model/queueList";
import { queueCollapsedAtom, queuePanelAtom, useQueuePanelControls } from "../../model/queuePanel";
import { useCachedTitles } from "../../model/useCachedTitles";
import { useQueuePanelDismiss } from "../../model/useQueuePanelDismiss";
import NewPlaylistDialog from "../../../../entities/playlist/ui/NewPlaylistDialog";
import { useAddToPlaylist } from "../../../../entities/playlist/model/useAddToPlaylist";
import {
  queueToPlaylistItems,
  type QueueSnapshotItems,
} from "../../../../entities/player/model/queueToPlaylist";
import { QueueHeadMenu } from "./QueueMenus";
import QueueList from "./QueueList";

const NEW_ROW_MS = 1600;

/** 開いている間に足された行。置き換え・戻したとき（全部が新しい）は数えない */
function useNewEntryIds(entryIds: readonly EntryId[]): ReadonlySet<EntryId> {
  const previous = useRef<ReadonlySet<EntryId> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [fresh, setFresh] = useState<ReadonlySet<EntryId>>(new Set());
  useEffect(() => {
    const before = previous.current;
    previous.current = new Set(entryIds);
    if (before === null) return;
    const added = entryIds.filter((id) => !before.has(id));
    if (added.length === 0 || added.length === entryIds.length) return;
    setFresh(new Set(added));
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setFresh(new Set()), NEW_ROW_MS);
  }, [entryIds]);
  useEffect(() => () => clearTimeout(timer.current), []);
  return fresh;
}

function QueuePanelContent({ focusCurrent }: { focusCurrent: boolean }) {
  const queue = useAtomValue(playerQueueAtom);
  const isPlaying = useAtomValue(playerIsPlayingOrLoadingAtom);
  const playback = usePlaybackService();
  const { close } = useQueuePanelControls();
  const [collapsed, setCollapsed] = useAtom(queueCollapsedAtom);
  const { entries, cursorId, unplayable, preparedDurations } = queue;
  const { createAndAdd } = useAddToPlaylist();
  const [saving, setSaving] = useState<QueueSnapshotItems | null>(null);

  const workIds = useMemo(
    () => [...new Set(entries.flatMap((entry) => (entry.kind === "track" ? [entry.workId] : [])))],
    [entries],
  );
  const titles = useCachedTitles(workIds);
  const views = useMemo(() => {
    const map = new Map<EntryId, QueueEntryView>();
    for (const entry of entries) {
      const cached = entry.kind === "track" ? (titles.get(entry.workId) ?? null) : null;
      map.set(
        entry.id,
        queueEntryView(entry, cached, {
          unplayable: unplayable.get(entry.id) ?? null,
          preparedDurationSec: preparedDurations.get(entry.id) ?? null,
        }),
      );
    }
    return map;
  }, [entries, titles, unplayable, preparedDurations]);
  const items = useMemo(
    () => buildQueueList(entries, cursorId, collapsed),
    [entries, cursorId, collapsed],
  );
  const entryIds = useMemo(() => entries.map((entry) => entry.id), [entries]);
  const newIds = useNewEntryIds(entryIds);

  const cursorIndex = entries.findIndex((entry) => entry.id === cursorId);
  const after = cursorIndex < 0 ? [] : entries.slice(cursorIndex + 1);
  const remaining = remainingSummary(
    after.map((entry) => views.get(entry.id)!).filter((view) => view.unplayable === null),
  );
  const unplayableCount = entries.filter((entry) => views.get(entry.id)?.unplayable).length;
  const remainingDuration =
    remaining.durationSec !== null ? formatTime(remaining.durationSec) : null;

  const toggleHeading = (key: string) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  return (
    <>
      <div className="mle-queue__head">
        <span className="mle-queue__title">キュー</span>
        {entries.length > 0 && (
          <span className="mle-queue__summary">
            残り {remaining.count} トラック{remainingDuration ? ` · ${remainingDuration}` : ""}
          </span>
        )}
        <span className="mle-queue__spacer" />
        <QueueHeadMenu
          canSave={entries.some((entry) => entry.kind === "track")}
          onSave={() => setSaving(queueToPlaylistItems(entries))}
          canRestore={queue.canRestorePrevious}
          afterCount={after.length}
          unplayableCount={unplayableCount}
          onRestore={playback.restorePrevious}
          onRemoveAfter={playback.removeAfterCursor}
          onRemoveUnplayable={playback.removeUnplayable}
        />
        <WithTooltip content="閉じる" shortcut={SHORTCUTS.exitFocusMode}>
          <button
            type="button"
            aria-label="閉じる"
            className="mle-queue__icon-button"
            onClick={() => close()}
          >
            <I.x size={16} />
          </button>
        </WithTooltip>
      </div>
      <AnimatePresence>
        {saving && (
          <NewPlaylistDialog
            key="save-queue"
            refs={saving.refs}
            createAndAdd={(name, refs) => createAndAdd(name, refs, saving.skippedFiles)}
            onClose={() => setSaving(null)}
          />
        )}
      </AnimatePresence>
      {entries.length === 0 ? (
        <div className="mle-queue__empty">
          <I.queue size={22} />空
        </div>
      ) : (
        <QueueList
          items={items}
          entries={entries}
          views={views}
          titles={titles}
          isPlaying={isPlaying}
          newIds={newIds}
          focusCurrent={focusCurrent}
          onToggleHeading={toggleHeading}
        />
      )}
    </>
  );
}

function QueueSurface({ tone }: { tone: "light" | "dark" }) {
  const isPresent = useIsPresent();
  const { drawerSlide } = useMotionVariants();
  const { focusCurrent } = useAtomValue(queuePanelAtom);
  const { close } = useQueuePanelControls();
  const panelRef = useRef<HTMLElement>(null);
  useQueuePanelDismiss(panelRef, isPresent, close);
  return (
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- 集中モードの面の再生の切り替えへ伝えないだけ
    <motion.aside
      ref={panelRef}
      className={cn("mle-queue", tone === "dark" && "is-dark")}
      aria-label="キュー"
      data-queue-panel=""
      inert={!isPresent}
      onClick={tone === "dark" ? (event) => event.stopPropagation() : undefined}
      {...drawerSlide()}
    >
      <QueuePanelContent focusCurrent={focusCurrent} />
    </motion.aside>
  );
}

/** 画面の右に重ねるドロワー。集中モードの間は集中モードの暗い板が代わりに出る */
export function QueueDrawer() {
  const { open, session } = useAtomValue(queuePanelAtom);
  const focusLayerOpen = useAtomValue(layerAtom) !== null;
  return (
    <AnimatePresence initial={false}>
      {open && !focusLayerOpen && <QueueSurface key={session} tone="light" />}
    </AnimatePresence>
  );
}

/** 集中モードの中の暗い板 */
export function FocusQueueBoard() {
  const { open, session } = useAtomValue(queuePanelAtom);
  return (
    <AnimatePresence initial={false}>
      {open && <QueueSurface key={session} tone="dark" />}
    </AnimatePresence>
  );
}
