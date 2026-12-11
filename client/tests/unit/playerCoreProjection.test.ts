import { describe, expect, it } from "vitest";
import type { PlaybackInput } from "../../src/entities/player/model/playbackIO";
import { transition } from "../../src/entities/player/model/playbackMachine";
import { DEFAULT_PLAYBACK_SETTINGS } from "../../src/entities/player/model/playbackSettings";
import {
  initialPlaybackState,
  type PlaybackState,
} from "../../src/entities/player/model/playbackState";
import { PLAYER_CORE_INITIAL } from "../../src/entities/player/model/playerCoreState";
import { projectPlayerCore } from "../../src/entities/player/model/playerCoreProjection";
import { queueWork, trackId, wholeEntries } from "../helpers/playQueueFixtures";

function run(...inputs: PlaybackInput[]): PlaybackState {
  return inputs.reduce((state, input) => transition(state, input).state, initialPlaybackState());
}

const work = queueWork(1, 2);

describe("projectPlayerCore", () => {
  it("準備を待つ間も、キューの控えから項目・前後・次の作品を写す", () => {
    const waiting = run({
      type: "replace",
      entries: wholeEntries(1, 2),
      cursorId: "w1t0",
      positionSec: 0,
    });

    const core = projectPlayerCore(waiting, DEFAULT_PLAYBACK_SETTINGS, PLAYER_CORE_INITIAL);

    expect(core.currentTrack).toEqual({
      workId: "work-1",
      trackId: trackId(1, 0),
      title: "w1-t0",
      workTitle: "作品1",
      coverVersion: null,
      file: null,
      canNext: true,
    });
    expect(core).toMatchObject({ status: "loading", nextWorkId: "work-1" });
  });

  it("位置だけが変わったときは前回の値をそのまま返す", () => {
    const playing = run(
      { type: "replace", entries: wholeEntries(1, 2), cursorId: "w1t0", positionSec: 0 },
      { type: "workPrepared", requestId: 1, work },
      { type: "audioReady" },
      { type: "audioPlaying" },
    );
    const first = projectPlayerCore(playing, DEFAULT_PLAYBACK_SETTINGS, PLAYER_CORE_INITIAL);
    const moved = transition(playing, { type: "audioTimeChanged", audioSec: 4 }).state;

    expect(moved.positionSec).toBe(4);
    expect(projectPlayerCore(moved, DEFAULT_PLAYBACK_SETTINGS, first)).toBe(first);
  });
});
