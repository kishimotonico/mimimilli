import { render, screen, waitFor } from "@testing-library/react";
import { Provider as JotaiProvider, createStore } from "jotai";
import { QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { describe, expect, it } from "vitest";
import { selectNowPlaying } from "../../src/entities/player/model/nowPlaying";
import { playerCoreAtom } from "../../src/entities/player/model/atoms";
import { PLAYER_CORE_INITIAL } from "../../src/entities/player/model/playerCoreState";
import { useNowPlaying } from "../../src/features/player/model/useNowPlaying";
import { WORK_QUERY_KEYS } from "../../src/entities/work/queryKeys";
import { queueWork, trackId } from "../helpers/playQueueFixtures";
import { createTestQueryClient } from "../helpers/render";
import { playingTrack } from "./fixtures/playerCore";

describe("selectNowPlaying", () => {
  it("詳細キャッシュに無い作品の項目は、label のトラック名・作品名を出す", () => {
    const playing = playingTrack("work-1", 1, { title: "控えの曲名", workTitle: "控えの作品名" });

    expect(selectNowPlaying(playing, null)).toMatchObject({
      kind: "track",
      workId: "work-1",
      trackTitle: "控えの曲名",
      workTitle: "控えの作品名",
      work: null,
    });
  });

  it("詳細キャッシュに作品があれば、作品名・トラック名・サークルをそこから引く", () => {
    const work = queueWork(1, 2);
    const playing = playingTrack(work.id, 1, {
      trackId: trackId(1, 1),
      title: "控えの曲名",
      workTitle: "控えの作品名",
    });

    expect(selectNowPlaying(playing, work)).toMatchObject({
      workTitle: "作品1",
      trackTitle: "w1-t1",
      work,
    });
  });

  it("別の作品のキャッシュは使わない", () => {
    const playing = playingTrack("work-2", 1, { workTitle: "控え" });

    expect(selectNowPlaying(playing, queueWork(1, 2))?.workTitle).toBe("控え");
  });
});

function Probe() {
  const now = useNowPlaying();
  return <p data-testid="now">{now ? `${now.workTitle}/${now.trackTitle}` : "-"}</p>;
}

describe("useNowPlaying", () => {
  it("詳細キャッシュの作品名が変わると表示に出る", async () => {
    const work = queueWork(1, 2);
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(WORK_QUERY_KEYS.detail(work.id), work);
    const store = createStore();
    store.set(playerCoreAtom, {
      ...PLAYER_CORE_INITIAL,
      currentTrack: playingTrack(work.id, 1, {
        trackId: trackId(1, 0),
        title: "w1-t0",
        workTitle: "控え",
      }),
    });
    render(
      <QueryClientProvider client={queryClient}>
        <JotaiProvider store={store}>
          <Probe />
        </JotaiProvider>
      </QueryClientProvider>,
    );
    expect(screen.getByTestId("now")).toHaveTextContent("作品1/w1-t0");

    act(() => {
      queryClient.setQueryData(WORK_QUERY_KEYS.detail(work.id), { ...work, title: "改名" });
    });

    await waitFor(() => expect(screen.getByTestId("now")).toHaveTextContent("改名/w1-t0"));
  });
});
