const PER_FILE_FS_ERROR_CODES = new Set([
  "EACCES",
  "EPERM",
  "ENOENT",
  "EISDIR",
  "ENOTDIR",
  "EBUSY",
]);

/** そのファイルだけの入出力の失敗。ディスクがいっぱい（ENOSPC）など全体に効くものは含まない */
export function isPerFileFsError(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException | null)?.code;
  return typeof code === "string" && PER_FILE_FS_ERROR_CODES.has(code);
}
