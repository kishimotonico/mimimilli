import { describe, expect, it } from "vitest";
import {
  initialPlaybackState,
  transition,
  type PlaybackInput,
  type PlaybackState,
} from "../../src/entities/player/model/playbackMachine";
import { PLAYER_CORE_INITIAL } from "../../src/entities/player/model/playerCoreState";
import { projectPlayerCore } from "../../src/entities/player/model/playerCoreProjection";
import { queueWork, trackId, wholeEntries } from "../helpers/playQueueFixtures";

function run(...inputs: PlaybackInput[]): PlaybackState {
  return inputs.reduce((state, input) => transition(state, input).state, initialPlaybackState());
}

const work = queueWork(1, 2);
const workOf = (workId: string) => (workId === work.id ? work : null);

describe("projectPlayerCore", () => {
  it("準備を待つ間も、キューの控えから項目と前後を写す", () => {
    const waiting = run({ type: "replace", entries: wholeEntries(1, 2), cursorId: "w1t0" });

    const core = projectPlayerCore(waiting, () => null, PLAYER_CORE_INITIAL);

    expect(core.currentTrack).toEqual({
      workId: "work-1",
      trackId: trackId(1, 0),
      title: "w1-t0",
      file: null,
    });
    expect(core).toMatchObject({ status: "loading", hasPrevious: false, hasNext: true });
  });

  it("位置だけが変わったときは前回の値をそのまま返す", () => {
    const playing = run(
      { type: "replace", entries: wholeEntries(1, 2), cursorId: "w1t0", works: [work] },
      { type: "audioReady" },
      { type: "audioPlaying" },
    );
    const first = projectPlayerCore(playing, workOf, PLAYER_CORE_INITIAL);
    const moved = transition(playing, { type: "audioTimeChanged", audioSec: 4 }).state;

    expect(moved.positionSec).toBe(4);
    expect(projectPlayerCore(moved, workOf, first)).toBe(first);
    expect(first.currentWork).toBe(work);
  });
});
