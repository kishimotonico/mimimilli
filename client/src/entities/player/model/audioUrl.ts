import { getWorkspaceMediaUrl } from "../../file-system/api";
import { getAudioUrl } from "../../work/api";
import type { LoadedTrack } from "./entryResolution";

export function audioUrlOf(track: LoadedTrack): string {
  return track.kind === "work"
    ? getAudioUrl(track.entry.workId, track.media.file)
    : getWorkspaceMediaUrl(track.entry.path);
}
