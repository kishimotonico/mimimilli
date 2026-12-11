import { describe, expect, it } from "vitest";
import { resolveEntry, type LoadedTrack } from "../../src/entities/player/model/entryResolution";
import type { PlaybackEvent, PlaybackInput } from "../../src/entities/player/model/playbackIO";
import { transition } from "../../src/entities/player/model/playbackMachine";
import { initialPlaybackState } from "../../src/entities/player/model/playbackState";
import type { QueueEntry } from "../../src/entities/player/model/queue";
import { recordWrites } from "../../src/entities/player/model/recordPolicy";
import {
  fileEntry,
  queueWork,
  singleEntry,
  trackId,
  variantId,
  wholeEntries,
} from "../helpers/playQueueFixtures";

const AT = "2026-12-01T00:00:00.000Z";
const works = { "work-1": { status: "ready" as const, work: queueWork(1, 3) } };

function track(entry: QueueEntry): LoadedTrack {
  const resolution = resolveEntry(entry, works);
  if (resolution.kind !== "ready") throw new Error("unresolved");
  return resolution.track;
}

const whole = wholeEntries(1, 3);
const middle = track(whole[1]!);
const final = track(whole[2]!);
const resumedFinal = track(wholeEntries(1, 3, "g", "resume")[2]!);
const fromRowFinal = track(wholeEntries(1, 3, "g", "track")[2]!);
const single = track(singleEntry(1, 2));
const file = track(fileEntry("a.mp3"));

describe("recordWrites", () => {
  it.each<[string, PlaybackEvent, ReturnType<typeof recordWrites>]>([
    [
      "まるごとの項目に入った",
      { type: "entered", track: middle },
      [{ type: "lastPlayed", workId: "work-1", at: AT }],
    ],
    [
      "単独の項目に入った",
      { type: "entered", track: single },
      [{ type: "lastPlayed", workId: "work-1", at: AT }],
    ],
    ["ファイルに入った", { type: "entered", track: file }, []],
    [
      "まるごとの位置",
      { type: "checkpoint", reason: "interval", track: middle, positionSec: 7 },
      [
        {
          type: "resume",
          workId: "work-1",
          at: AT,
          resume: { variantId: variantId(1), trackId: trackId(1, 1), offsetSec: 7 },
          reason: "interval",
        },
      ],
    ],
    ["単独の位置", { type: "checkpoint", reason: "pause", track: single, positionSec: 7 }, []],
    ["ファイルの位置", { type: "checkpoint", reason: "pagehide", track: file, positionSec: 7 }, []],
    [
      "先頭から始めたまとまりの final を聴き終えた",
      { type: "finished", track: final },
      [{ type: "completed", workId: "work-1", at: AT }],
    ],
    [
      "続きからで始めたまとまりの final を聴き終えた",
      { type: "finished", track: resumedFinal },
      [{ type: "completed", workId: "work-1", at: AT }],
    ],
    [
      "トラック行の途中から始めたまとまりの final を聴き終えた",
      { type: "finished", track: fromRowFinal },
      [],
    ],
    ["final でない行を聴き終えた", { type: "finished", track: middle }, []],
    ["単独の最後のトラックを聴き終えた", { type: "finished", track: single }, []],
    ["ファイルを聴き終えた", { type: "finished", track: file }, []],
    ["読み込めなかった", { type: "trackFailed", track: final, skipped: true }, []],
    ["キューが変わった", { type: "queueChanged", listChanged: true }, []],
  ])("%s", (_label, event, expected) => {
    expect(recordWrites(event, AT)).toEqual(expected);
  });

  function writesOf(...inputs: PlaybackInput[]) {
    let state = initialPlaybackState();
    const events: PlaybackEvent[] = [];
    for (const input of inputs) {
      const result = transition(state, input);
      state = result.state;
      events.push(...result.events);
    }
    return events.flatMap((event) => recordWrites(event, AT)).map((write) => write.type);
  }

  const start: PlaybackInput[] = [
    { type: "replace", entries: whole, cursorId: "w1t2", positionSec: 0 },
    { type: "workPrepared", requestId: 1, work: queueWork(1, 3) },
    { type: "audioReady" },
    { type: "audioPlaying" },
  ];

  it("final を自然に聴き終えたときだけ聴了を書く", () => {
    expect(writesOf(...start, { type: "audioEnded" })).toEqual(["lastPlayed", "completed"]);
  });

  it.each<[string, PlaybackInput]>([
    ["前へで離れた", { type: "previous" }],
    ["読み込めずに止まった", { type: "audioFailed", error: { source: "media", message: "x" } }],
    ["停止した", { type: "stop" }],
  ])("%sときは聴了を書かず、続きからを書く", (_label, input) => {
    expect(writesOf(...start, input)).toEqual(
      input.type === "previous" ? ["lastPlayed", "resume", "lastPlayed"] : ["lastPlayed", "resume"],
    );
  });
});
