import { ApiRequestError } from "../../../shared/api/http";

export const STALE_MESSAGE = "候補が更新されたため表示を更新しました。選び直してください。";

/** 候補が更新されて選び直しが要る失敗。別の操作が使用中の一時的な競合（busy）は含めない */
export function isCandidatesStale(error: unknown): boolean {
  return error instanceof ApiRequestError && error.status === 409 && error.code !== "busy";
}
