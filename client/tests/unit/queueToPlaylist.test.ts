import { describe, expect, it } from "vitest";
import { queueToPlaylistItems } from "../../src/entities/player/model/queueToPlaylist";
import { fileEntry, singleEntry, trackId, wholeEntries } from "../helpers/playQueueFixtures";

const work = (n: number) => ({ kind: "work", workId: `work-${n}` });
const track = (n: number, i: number) => ({
  kind: "track",
  workId: `work-${n}`,
  trackId: trackId(n, i),
});

describe("queueToPlaylistItems", () => {
  it("1番から最後まで続いたまとまりは作品まるごとの項目1つにし、単独のトラックはトラックの項目にする", () => {
    const { refs, skippedFiles } = queueToPlaylistItems([
      ...wholeEntries(1, 3),
      singleEntry(2, 1),
      ...wholeEntries(3, 2),
    ]);
    expect(refs).toEqual([work(1), track(2, 1), work(3)]);
    expect(skippedFiles).toBe(0);
  });

  it("欠けのあるまとまりは、残った行をトラックの項目に1つずつ分ける", () => {
    const whole = wholeEntries(1, 4);
    const withHole = [whole[0]!, whole[1]!, whole[3]!];
    expect(queueToPlaylistItems(withHole).refs).toEqual([track(1, 0), track(1, 1), track(1, 3)]);
    expect(queueToPlaylistItems(whole.slice(0, 3)).refs).toEqual([
      track(1, 0),
      track(1, 1),
      track(1, 2),
    ]);
  });

  it("先頭を外したまとまりは、作品まるごとにせずトラックの項目に分ける", () => {
    expect(queueToPlaylistItems(wholeEntries(1, 3).slice(1)).refs).toEqual([
      track(1, 1),
      track(1, 2),
    ]);
  });

  it("既定でない構成のまとまりは、番号が揃っていてもトラックの項目に分ける", () => {
    expect(queueToPlaylistItems(wholeEntries(1, 2, "g1", "resume", false)).refs).toEqual([
      track(1, 0),
      track(1, 1),
    ]);
    expect(queueToPlaylistItems(wholeEntries(1, 2, "g1", "resume", true)).refs).toEqual([work(1)]);
  });

  it("間に別の項目が入って分かれたまとまりは、続いていないのでトラックの項目に分ける", () => {
    const whole = wholeEntries(1, 3);
    const split = [whole[0]!, singleEntry(2, 0), whole[1]!, whole[2]!];
    expect(queueToPlaylistItems(split).refs).toEqual([
      track(1, 0),
      track(2, 0),
      track(1, 1),
      track(1, 2),
    ]);
  });

  it("ファイルは入れず、数を返す", () => {
    const { refs, skippedFiles } = queueToPlaylistItems([
      fileEntry("a"),
      ...wholeEntries(1, 2),
      fileEntry("b"),
    ]);
    expect(refs).toEqual([work(1)]);
    expect(skippedFiles).toBe(2);
  });

  it("同じ作品が2回出ても、それぞれの入り方で畳む", () => {
    const { refs } = queueToPlaylistItems([
      ...wholeEntries(1, 2, "g1"),
      ...wholeEntries(1, 2, "g1b"),
      singleEntry(1, 0, "again"),
    ]);
    expect(refs).toEqual([work(1), work(1), track(1, 0)]);
  });
});
