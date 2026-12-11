import { describe, expect, it } from "vitest";
import { toWorkExpansion, type WorkExpansion } from "@mimimilli/shared";
import {
  buildEntries,
  expansionRequests,
  startAt,
  type QueueRequest,
} from "../../src/entities/player/model/queueRequest";
import { queueWork, trackId, variantId } from "../helpers/playQueueFixtures";

const works = new Map(
  [
    queueWork(1, 2),
    queueWork(2, 3, {
      resume: { variantId: variantId(2), trackId: trackId(2, 1), offsetSec: 7 },
    }),
    queueWork(3, 2),
  ].map((work) => [work.id, work]),
);

function build(request: QueueRequest) {
  const expansions = expansionRequests(request).map(({ workId, variant }): WorkExpansion => {
    const work = works.get(workId);
    return work ? toWorkExpansion(work, variant) : { workId, found: false };
  });
  let n = 0;
  return buildEntries(request, expansions, () => `e${n++}`);
}

const trackIdsOf = (built: ReturnType<typeof build>) =>
  built.entries.map((entry) => (entry.kind === "track" ? entry.trackId : entry.path));

describe("項目の列から組む", () => {
  it("作品・トラック・ファイルが混ざった列を、項目の順に1回の展開で組む", () => {
    const request: QueueRequest = {
      items: [
        { kind: "track", workId: "work-3", trackId: trackId(3, 1) },
        { kind: "work", workId: "work-1" },
        { kind: "track", workId: "work-3", trackId: trackId(3, 1) },
        { kind: "track", workId: "work-3", trackId: trackId(3, 0) },
      ],
      place: { kind: "insert", at: "end" },
    };

    expect(expansionRequests(request)).toEqual([
      { workId: "work-3", variant: { kind: "containing", trackId: trackId(3, 1) } },
      { workId: "work-1", variant: { kind: "default" } },
      { workId: "work-3", variant: { kind: "containing", trackId: trackId(3, 0) } },
    ]);
    const built = build(request);
    expect(trackIdsOf(built)).toEqual([
      trackId(3, 1),
      trackId(1, 0),
      trackId(1, 1),
      trackId(3, 1),
      trackId(3, 0),
    ]);
    expect(built.entries.map((entry) => entry.kind === "track" && entry.whole !== null)).toEqual([
      false,
      true,
      true,
      false,
      false,
    ]);
    expect(built.skipped).toBe(0);
  });

  it("2番目の作品の続きからで置き換えると、その作品だけ続きからの構成で頼み、続きからの行から始める", () => {
    const request: QueueRequest = {
      items: [
        { kind: "work", workId: "work-1" },
        { kind: "work", workId: "work-2" },
        { kind: "work", workId: "work-3" },
      ],
      place: { kind: "replace", start: startAt(1, { kind: "resume" }) },
    };

    expect(expansionRequests(request).map((target) => target.variant.kind)).toEqual([
      "default",
      "resume",
      "default",
    ]);
    const built = build(request);
    const cursor = built.entries.find((entry) => entry.id === built.cursorId);
    expect(cursor).toMatchObject({ trackId: trackId(2, 1), whole: { startedFrom: "resume" } });
    expect(built.positionSec).toBe(7);
    expect(built.entries).toHaveLength(7);
  });

  it("始める項目を入れられなければ、そのあとで最初に入った項目から始める", () => {
    const built = build({
      items: [
        { kind: "work", workId: "work-1" },
        { kind: "work", workId: "work-9" },
        { kind: "track", workId: "work-3", trackId: trackId(3, 1) },
      ],
      place: { kind: "replace", start: startAt(1, { kind: "resume" }) },
    });

    expect(built.skipped).toBe(1);
    expect(built.entries.find((entry) => entry.id === built.cursorId)).toMatchObject({
      trackId: trackId(3, 1),
    });
    expect(built.positionSec).toBe(0);
  });
});
