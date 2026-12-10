import type { PlaybackFile } from "../../../entities/player/model/playbackService";
import type { FsEntry } from "./types";
import { classifyFile, sortEntries } from "./types";

/** 同一フォルダー内の音声ファイルを表示順に並べ、startEntry の位置を返す */
export function buildFolderAudioQueue(
  folderEntries: readonly FsEntry[],
  startEntry: FsEntry,
): { files: PlaybackFile[]; startIndex: number } {
  const audioFiles = sortEntries(folderEntries).filter((e) => classifyFile(e) === "audio");
  const startIndex = audioFiles.findIndex((e) => e.path === startEntry.path);
  if (startIndex < 0) return { files: [], startIndex: 0 };
  const files = audioFiles.map((e) => ({ path: e.path, title: e.name }));
  return { files, startIndex };
}
