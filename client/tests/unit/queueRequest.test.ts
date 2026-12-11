import { describe, expect, it } from "vitest";
import { toWorkExpansion, workspacePath, type WorkExpansion } from "@mimimilli/shared";
import {
  buildEntries,
  planExpansion,
  startAt,
  startWorkAt,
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
  const plan = planExpansion(request);
  const expansions = plan.targets.map(({ workId, variant }): WorkExpansion => {
    const work = works.get(workId);
    return work ? toWorkExpansion(work, variant) : { workId, found: false };
  });
  let n = 0;
  return buildEntries(request, plan, expansions, () => `e${n++}`);
}

const keysOf = (built: ReturnType<typeof build>) =>
  built.entries.map((entry) => (entry.kind === "track" ? entry.trackId : entry.path));

describe("項目の列から組む", () => {
  it("作品・トラック・ファイルが混ざった列を項目の順に組み、同じ作品のトラックは1つの展開で頼む", () => {
    const request: QueueRequest = {
      items: [
        { kind: "track", workId: "work-3", trackId: trackId(3, 1) },
        { kind: "file", path: workspacePath("dir/a.wav"), title: "a.wav" },
        { kind: "work", workId: "work-1" },
        { kind: "track", workId: "work-3", trackId: trackId(3, 1) },
        { kind: "track", workId: "work-9", trackId: trackId(9, 0) },
        { kind: "track", workId: "work-3", trackId: trackId(3, 0) },
      ],
      place: { kind: "insert", at: "end" },
    };

    expect(planExpansion(request).targets).toEqual([
      { workId: "work-3", variant: { kind: "tracks", trackIds: [trackId(3, 1), trackId(3, 0)] } },
      { workId: "work-1", variant: { kind: "default" } },
      { workId: "work-9", variant: { kind: "tracks", trackIds: [trackId(9, 0)] } },
    ]);
    const built = build(request);
    expect(keysOf(built)).toEqual([
      trackId(3, 1),
      "dir/a.wav",
      trackId(1, 0),
      trackId(1, 1),
      trackId(3, 1),
      trackId(3, 0),
    ]);
    expect(built.entries.map((entry) => entry.kind === "track" && entry.whole !== null)).toEqual([
      false,
      false,
      true,
      true,
      false,
      false,
    ]);
    expect(built.skipped).toBe(1);
  });

  it("2番目の作品の続きからで置き換えると、その作品だけ続きからの構成で頼み、続きからの行から始める", () => {
    const request: QueueRequest = {
      items: [
        { kind: "work", workId: "work-1" },
        { kind: "work", workId: "work-2" },
        { kind: "work", workId: "work-3" },
      ],
      place: { kind: "replace", start: startWorkAt(1, { kind: "resume" }) },
    };

    expect(planExpansion(request).targets.map((target) => target.variant.kind)).toEqual([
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
      place: { kind: "replace", start: startWorkAt(1, { kind: "resume" }) },
    });

    expect(built.skipped).toBe(1);
    expect(built.entries.find((entry) => entry.id === built.cursorId)).toMatchObject({
      trackId: trackId(3, 1),
    });
    expect(built.positionSec).toBe(0);
  });

  it("作品の始め方が作品でない項目を指していれば投げる。項目の頭からはどの項目にも使える", () => {
    const items: QueueRequest["items"] = [
      { kind: "track", workId: "work-3", trackId: trackId(3, 1) },
    ];
    expect(() =>
      planExpansion({
        items,
        place: { kind: "replace", start: startWorkAt(0, { kind: "resume" }) },
      }),
    ).toThrow();
    const built = build({ items, place: { kind: "replace", start: startAt(0) } });
    expect(built.cursorId).toBe(built.entries[0]!.id);
  });

  it("始める項目の番号が範囲外なら投げる", () => {
    const items: QueueRequest["items"] = [
      { kind: "track", workId: "work-3", trackId: trackId(3, 1) },
    ];
    expect(() => planExpansion({ items, place: { kind: "replace", start: startAt(1) } })).toThrow();
  });
});
