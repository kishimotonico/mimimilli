import { describe, expect, it, vi } from "vitest";
import type { Work } from "@mimimilli/shared";
import {
  describeEntry,
  watchWorkDescription,
  writeRecord,
} from "../../src/app/model/playbackRecords";
import { WORK_QUERY_KEYS } from "../../src/entities/work/queryKeys";
import { apiError, apiNoContent, mockApi } from "../helpers/api";
import { buildWork } from "../helpers/builders";
import { playingTrack } from "./fixtures/playerCore";
import { createTestQueryClient } from "../helpers/render";

const resume = { variantId: "v1", trackId: "t1", offsetSec: 42 };

function seeded() {
  const queryClient = createTestQueryClient();
  const work = buildWork({ id: "work-1", title: "作品1", resume: null, lastPlayedAt: null });
  queryClient.setQueryData(WORK_QUERY_KEYS.detail("work-1"), work);
  const detail = () => queryClient.getQueryData<Work>(WORK_QUERY_KEYS.detail("work-1"));
  const isStale = () =>
    queryClient.getQueryState(WORK_QUERY_KEYS.detail("work-1"))?.isInvalidated ?? false;
  return { queryClient, detail, isStale };
}

describe("writeRecord", () => {
  const signal = new AbortController().signal;

  it("止めたときの続きからは、保存できたら、返した反映で詳細の resume を差し替える", async () => {
    mockApi({ "POST /api/works/:id/resume": () => apiNoContent() });
    const { queryClient, detail, isStale } = seeded();

    const apply = await writeRecord(
      queryClient,
      { type: "resume", workId: "work-1", resume, reason: "pause" },
      signal,
    );
    expect(detail()?.resume).toBeNull();
    apply();

    expect(detail()?.resume).toEqual(resume);
    expect(isStale()).toBe(false);
  });

  it("5秒ごとの続きからは詳細を差し替えず、古いと印を付けるだけ", async () => {
    mockApi({ "POST /api/works/:id/resume": () => apiNoContent() });
    const { queryClient, detail, isStale } = seeded();

    const apply = await writeRecord(
      queryClient,
      { type: "resume", workId: "work-1", resume, reason: "interval" },
      signal,
    );
    await apply();

    expect(detail()?.resume).toBeNull();
    expect(isStale()).toBe(true);
  });

  it("保存に失敗したらキャッシュを変えない", async () => {
    mockApi({ "POST /api/works/:id/resume": () => apiError(500, "internal") });
    const { queryClient, detail, isStale } = seeded();

    await expect(
      writeRecord(
        queryClient,
        { type: "resume", workId: "work-1", resume, reason: "pause" },
        signal,
      ),
    ).rejects.toThrow();

    expect(detail()?.resume).toBeNull();
    expect(isStale()).toBe(false);
  });

  it("最後に聴いた日時を詳細へ入れる", async () => {
    const lastPlayedAt = "2026-12-01T00:00:00.000Z";
    mockApi({ "POST /api/works/:id/last-played": { lastPlayedAt } });
    const { queryClient, detail } = seeded();

    (await writeRecord(queryClient, { type: "lastPlayed", workId: "work-1" }, signal))();

    expect(detail()?.lastPlayedAt).toBe(lastPlayedAt);
  });
});

describe("watchWorkDescription", () => {
  it("今の作品の詳細が書き換わったときだけ refresh を呼び、外すと呼ばない", () => {
    const queryClient = createTestQueryClient();
    const refresh = vi.fn();
    const unwatch = watchWorkDescription(queryClient)("work-1", refresh);

    queryClient.setQueryData(WORK_QUERY_KEYS.detail("work-2"), buildWork({ id: "work-2" }));
    expect(refresh).not.toHaveBeenCalled();

    queryClient.setQueryData(WORK_QUERY_KEYS.detail("work-1"), buildWork({ id: "work-1" }));
    expect(refresh).toHaveBeenCalledTimes(1);

    unwatch();
    queryClient.setQueryData(WORK_QUERY_KEYS.detail("work-1"), buildWork({ id: "work-1" }));
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});

describe("describeEntry", () => {
  it("作品のトラックは作品名とカバーを詳細キャッシュから引く", () => {
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(
      WORK_QUERY_KEYS.detail("work-1"),
      buildWork({
        id: "work-1",
        title: "詳細の作品名",
        cover: { image: "c.jpg", dimensions: { width: 300, height: 300 }, version: "7" },
        coverKind: "measured",
        coverImage: "c.jpg",
      }),
    );

    const metadata = describeEntry(queryClient)(
      playingTrack("work-1", 1, { title: "読み込んだ曲名", workTitle: "作品1" }),
    );

    expect(metadata).toMatchObject({ title: "読み込んだ曲名", album: "詳細の作品名" });
    expect(metadata.artwork?.[0]?.src).toContain("/media/cover/work-1?v=7&w=512");
  });

  it("詳細が無ければキューの控えを出し、ファイルは名前だけ", () => {
    const describe = describeEntry(createTestQueryClient());

    expect(
      describe(playingTrack("work-1", 1, { title: "w1-t0", workTitle: "作品1" })),
    ).toMatchObject({
      title: "w1-t0",
      album: "作品1",
      artwork: [],
    });
    expect(describe(playingTrack("work-1", 1, { coverVersion: "3" })).artwork?.[0]?.src).toContain(
      "/media/cover/work-1?v=3&w=512",
    );
    expect(
      describe(
        playingTrack("work-1", 1, {
          workId: null,
          trackId: null,
          title: "a.wav",
          workTitle: "ファイル",
          file: "a.wav",
        }),
      ),
    ).toEqual({ title: "a.wav" });
  });
});
