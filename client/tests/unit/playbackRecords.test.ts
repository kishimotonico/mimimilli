import { describe, expect, it, vi } from "vitest";
import type { Work } from "@mimimilli/shared";
import {
  createRecordWriter,
  describeEntry,
  watchWorkDescription,
} from "../../src/app/model/playbackRecords";
import { WORK_QUERY_KEYS } from "../../src/entities/work/queryKeys";
import { apiError, mockApi } from "../helpers/api";
import { buildWork } from "../helpers/builders";
import { playingTrack } from "./fixtures/playerCore";
import { createTestQueryClient } from "../helpers/render";

const resume = {
  variantId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  trackId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  offsetSec: 42,
};

function seeded() {
  const queryClient = createTestQueryClient();
  const work = buildWork({ id: "work-1", title: "作品1", resume: null, lastPlayedAt: null });
  queryClient.setQueryData(WORK_QUERY_KEYS.detail("work-1"), work);
  const detail = () => queryClient.getQueryData<Work>(WORK_QUERY_KEYS.detail("work-1"));
  const isStale = () =>
    queryClient.getQueryState(WORK_QUERY_KEYS.detail("work-1"))?.isInvalidated ?? false;
  return { queryClient, detail, isStale };
}

describe("createRecordWriter", () => {
  const signal = new AbortController().signal;
  const T1 = "2026-12-01T00:00:01.000Z";
  const T2 = "2026-12-01T00:00:02.000Z";
  const T3 = "2026-12-01T00:00:03.000Z";
  const resumeAt = (at: string, offsetSec = 42) =>
    ({
      type: "resume",
      workId: "work-1",
      at,
      resume: { ...resume, offsetSec },
      reason: "pause",
    }) as const;
  const completedAt = (at: string) => ({ type: "completed", workId: "work-1", at }) as const;

  const saved = (offsetSec: number | null, resumeRecordedAt: string) => ({
    resume: offsetSec === null ? null : { ...resume, offsetSec },
    resumeRecordedAt,
  });

  it("止めたときの続きからは、時刻を付けて保存し、返した反映で詳細の resume を server に残った値へ差し替える", async () => {
    const api = mockApi({ "POST /api/works/:id/resume": saved(42, T1) });
    const { queryClient, detail, isStale } = seeded();

    const apply = await createRecordWriter(queryClient)(resumeAt(T1), signal);
    expect(api.requestsTo("POST /api/works/:id/resume")[0]?.body).toEqual({ ...resume, at: T1 });
    expect(detail()?.resume).toBeNull();
    apply();

    expect(detail()?.resume).toEqual(resume);
    expect(isStale()).toBe(false);
  });

  it("server が別のもっと新しい続きからを残していれば、詳細にはそちらを入れる", async () => {
    mockApi({ "POST /api/works/:id/resume": saved(7, T3) });
    const { queryClient, detail } = seeded();

    (await createRecordWriter(queryClient)(resumeAt(T1), signal))();

    expect(detail()?.resume).toEqual({ ...resume, offsetSec: 7 });
  });

  it("5秒ごとの続きからは詳細を差し替えず、古いと印を付けるだけ", async () => {
    mockApi({ "POST /api/works/:id/resume": saved(42, T1) });
    const { queryClient, detail, isStale } = seeded();

    const apply = await createRecordWriter(queryClient)(
      { ...resumeAt(T1), reason: "interval" },
      signal,
    );
    await apply();

    expect(detail()?.resume).toBeNull();
    expect(isStale()).toBe(true);
  });

  it("保存に失敗したらキャッシュを変えない", async () => {
    mockApi({ "POST /api/works/:id/resume": () => apiError(500, "internal") });
    const { queryClient, detail, isStale } = seeded();

    await expect(createRecordWriter(queryClient)(resumeAt(T1), signal)).rejects.toThrow();

    expect(detail()?.resume).toBeNull();
    expect(isStale()).toBe(false);
  });

  it("最後に聴いた日時を詳細へ入れる", async () => {
    const lastPlayedAt = "2026-12-01T00:00:00.000Z";
    mockApi({ "POST /api/works/:id/last-played": { lastPlayedAt } });
    const { queryClient, detail } = seeded();

    (
      await createRecordWriter(queryClient)(
        { type: "lastPlayed", workId: "work-1", at: lastPlayedAt },
        signal,
      )
    )();

    expect(detail()?.lastPlayedAt).toBe(lastPlayedAt);
  });

  it("応答が逆順に届いても、server が後に決めた続きからを古い応答で戻さない", async () => {
    // server は聴了（T2）を先に、そのあと続きから（T3）を畳んだ。応答は続きからが先に届く
    mockApi({
      "POST /api/works/:id/resume": saved(7, T3),
      "POST /api/works/:id/completion": { lastCompletedAt: T2, ...saved(null, T2) },
    });
    const { queryClient, detail } = seeded();
    const write = createRecordWriter(queryClient);
    const [completion, newerResume] = await Promise.all([
      write(completedAt(T2), signal),
      write(resumeAt(T3, 7), signal),
    ]);
    await newerResume();
    await completion();

    expect(detail()).toMatchObject({ resume: { ...resume, offsetSec: 7 }, lastCompletedAt: T2 });
  });

  it("聴了の応答が続きからを消していれば、詳細の続きからも消す", async () => {
    mockApi({ "POST /api/works/:id/completion": { lastCompletedAt: T2, ...saved(null, T2) } });
    const { queryClient, detail } = seeded();
    queryClient.setQueryData(WORK_QUERY_KEYS.detail("work-1"), {
      ...detail()!,
      resume,
    });

    await (
      await createRecordWriter(queryClient)(completedAt(T2), signal)
    )();

    expect(detail()).toMatchObject({ resume: null, lastCompletedAt: T2 });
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
