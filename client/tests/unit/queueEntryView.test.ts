import { describe, expect, it } from "vitest";
import {
  queueEntryView,
  remainingSummary,
  type QueueEntryView,
} from "../../src/features/player/model/queueEntryView";
import {
  createPlayerQueueProjection,
  PLAYER_QUEUE_INITIAL,
  unplayableReason,
} from "../../src/entities/player/model/playerQueueProjection";
import { initialPlaybackState } from "../../src/entities/player/model/playbackState";
import type { Preparations } from "../../src/entities/player/model/preparationLedger";
import { fileEntry, queueWork, singleEntry, trackId } from "../helpers/playQueueFixtures";

const work = queueWork(1, 3);

describe("キューの行の表示", () => {
  it("番号は控えから、題は詳細キャッシュにあればそちら、長さは準備の結果があればそちらを使う", () => {
    const entry = singleEntry(1, 1);
    const cached = { work: "新しい作品", tracks: new Map([[trackId(1, 1), "新-w1-t1"]]) };

    expect(queueEntryView(entry, cached, { unplayable: null, preparedDurationSec: 99 })).toEqual({
      title: "新-w1-t1",
      number: 2,
      durationSec: 99,
      unplayable: null,
    });
    expect(queueEntryView(entry, null, { unplayable: null, preparedDurationSec: null })).toEqual({
      title: "w1-t1",
      number: 2,
      durationSec: 10,
      unplayable: null,
    });
  });

  it("準備の結果から長さを写すのは、控えに長さがある行も含む", () => {
    const unknown = {
      ...singleEntry(1, 1),
      label: { ...singleEntry(1, 1).label, durationSec: null },
    };
    const stale = { ...singleEntry(1, 2), label: { ...singleEntry(1, 2).label, durationSec: 3 } };
    const projected = createPlayerQueueProjection()(
      {
        ...initialPlaybackState(),
        queue: { entries: [unknown, stale], cursorId: unknown.id, repeat: "off" },
        preparations: { works: { [work.id]: { status: "ready", work } }, nextRequestId: 2 },
      },
      PLAYER_QUEUE_INITIAL,
    );

    expect([...projected.preparedDurations]).toEqual([
      [unknown.id, 10],
      [stale.id, 10],
    ]);
  });

  it("再生できない理由を、作品が無いときとトラックが無いときで分ける", () => {
    for (const cause of ["notFound", "missing", "error"] as const) {
      const unavailable: Preparations = { [work.id]: { status: "unavailable", cause } };
      expect(unplayableReason(singleEntry(1, 0), unavailable)).toBe(cause);
    }

    const ready: Preparations = { [work.id]: { status: "ready", work } };
    const missing = { ...singleEntry(1, 0), trackId: "00000000-0000-4000-8000-000000000000" };
    expect(unplayableReason(missing, ready)).toBe("missingTrack");
    expect(unplayableReason(singleEntry(1, 0), ready)).toBeNull();
    expect(unplayableReason(singleEntry(1, 0), {})).toBeNull();
    expect(unplayableReason(fileEntry("a"), ready)).toBeNull();
  });

  it("残りの長さは、1つでも分からない行があれば出さない", () => {
    const view = (durationSec: number | null): QueueEntryView => ({
      title: "t",
      number: null,
      durationSec,
      unplayable: null,
    });
    expect(remainingSummary([view(10), view(20)])).toEqual({ count: 2, durationSec: 30 });
    expect(remainingSummary([view(10), view(null), view(20)])).toEqual({
      count: 3,
      durationSec: null,
    });
    expect(remainingSummary([])).toEqual({ count: 0, durationSec: 0 });
  });
});
