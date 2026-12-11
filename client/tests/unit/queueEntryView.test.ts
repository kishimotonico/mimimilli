import { describe, expect, it } from "vitest";
import {
  queueEntryView,
  remainingSummary,
  type QueueEntryView,
} from "../../src/features/player/model/queueEntryView";
import { entryPlayability } from "../../src/entities/player/model/playerQueueProjection";
import type { Preparations } from "../../src/entities/player/model/preparationLedger";
import { fileEntry, queueWork, singleEntry } from "../helpers/playQueueFixtures";

const work = queueWork(1, 3);
const renamed = {
  ...work,
  variants: [
    {
      ...work.variants[0]!,
      tracks: work.variants[0]!.tracks.map((track) => ({ ...track, title: `新-${track.title}` })),
    },
  ],
};

describe("キューの行の表示", () => {
  it("詳細キャッシュを先に、無ければ準備の結果を、どちらも無ければ label を使う", () => {
    const ready: Preparations = { [work.id]: { status: "ready", work } };
    const entry = singleEntry(1, 1);

    const playability = entryPlayability(entry, ready);
    expect(queueEntryView(entry, renamed, playability)).toEqual({
      title: "新-w1-t1",
      number: 2,
      durationSec: 10,
      unplayable: null,
    });
    expect(queueEntryView(entry, null, playability)).toEqual({
      title: "w1-t1",
      number: 2,
      durationSec: 10,
      unplayable: null,
    });
    expect(queueEntryView(entry, null, entryPlayability(entry, {}))).toEqual({
      title: "w1-t1",
      number: null,
      durationSec: null,
      unplayable: null,
    });
  });

  it("再生できない理由を、作品が無いときとトラックが無いときで分ける", () => {
    for (const cause of ["notFound", "missing", "error"] as const) {
      const unavailable: Preparations = { [work.id]: { status: "unavailable", cause } };
      const entry = singleEntry(1, 0);
      expect(queueEntryView(entry, null, entryPlayability(entry, unavailable)).unplayable).toBe(
        cause,
      );
    }

    const ready: Preparations = { [work.id]: { status: "ready", work } };
    const missing = { ...singleEntry(1, 0), trackId: "00000000-0000-4000-8000-000000000000" };
    expect(queueEntryView(missing, work, entryPlayability(missing, ready)).unplayable).toBe(
      "missingTrack",
    );

    expect(queueEntryView(fileEntry("a"), null, null).unplayable).toBeNull();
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
