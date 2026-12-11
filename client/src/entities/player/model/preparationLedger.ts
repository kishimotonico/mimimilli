import type { Work } from "@mimimilli/shared";
import { resolveEntry } from "./entryResolution";
import type { QueueEntry } from "./queue";

/** 再生準備の結果のうち、鳴らすのに使う作品の事実 */
export type PreparedWork = Pick<Work, "id" | "status" | "variants">;

/** notFound は作品が登録されていない。ほかは作品の状態 */
export type UnavailableCause = "notFound" | Exclude<Work["status"], "ok">;

export type WorkPreparation =
  | { status: "pending"; requestId: number }
  | { status: "ready"; work: PreparedWork }
  /** 作品が無い・再生できない。項目は灰色で残る */
  | { status: "unavailable"; cause: UnavailableCause }
  /** 通信エラー。先回りでは頼み直さず、その項目へ移るか再試行したときに頼み直す */
  | { status: "failed" };

export type Preparations = Readonly<Record<string, WorkPreparation>>;

/** 作品ごとの準備の結果と、次に頼む準備の番号 */
export interface PreparationLedger {
  works: Preparations;
  /** 台帳を空にしても戻さない。遅れて届いた古い結果を番号で見分ける */
  nextRequestId: number;
}

export const EMPTY_LEDGER: PreparationLedger = { works: {}, nextRequestId: 1 };

export interface PrepareWorkCommand {
  type: "prepareWork";
  workId: string;
  requestId: number;
}

/** 台帳へ届く知らせ。準備の結果と、作品のトラック・構成の変更 */
export type PreparationInput =
  | { type: "workPrepared"; requestId: number; work: PreparedWork }
  | {
      type: "workPrepareFailed";
      requestId: number;
      workId: string;
      reason: "unavailable" | "network";
      message: string;
    }
  /** 準備の結果を捨て、次に要るときに準備し直す */
  | { type: "workChanged"; workId: string };

export function preparationOf(work: PreparedWork): WorkPreparation {
  return work.status === "ok"
    ? { status: "ready", work }
    : { status: "unavailable", cause: work.status };
}

function withWork(
  ledger: PreparationLedger,
  workId: string,
  preparation: WorkPreparation,
): PreparationLedger {
  return { ...ledger, works: { ...ledger.works, [workId]: preparation } };
}

function isAwaited(ledger: PreparationLedger, workId: string, requestId: number): boolean {
  const current = ledger.works[workId];
  return current?.status === "pending" && current.requestId === requestId;
}

/** 待っていない結果と、捨てるものが無い変更では ledger をそのまま返す */
export function reducePreparations(
  ledger: PreparationLedger,
  input: PreparationInput,
): PreparationLedger {
  switch (input.type) {
    case "workPrepared":
      return isAwaited(ledger, input.work.id, input.requestId)
        ? withWork(ledger, input.work.id, preparationOf(input.work))
        : ledger;
    case "workPrepareFailed":
      if (!isAwaited(ledger, input.workId, input.requestId)) return ledger;
      return withWork(
        ledger,
        input.workId,
        input.reason === "unavailable"
          ? { status: "unavailable", cause: "notFound" }
          : { status: "failed" },
      );
    case "workChanged": {
      const current = ledger.works[input.workId];
      if (!current || current.status === "pending") return ledger;
      const works = Object.fromEntries(
        Object.entries(ledger.works).filter(([workId]) => workId !== input.workId),
      );
      return { ...ledger, works };
    }
  }
}

export function requestPreparation(
  ledger: PreparationLedger,
  workId: string,
): { ledger: PreparationLedger; command: PrepareWorkCommand } {
  const requestId = ledger.nextRequestId;
  return {
    ledger: {
      works: { ...ledger.works, [workId]: { status: "pending", requestId } },
      nextRequestId: requestId + 1,
    },
    command: { type: "prepareWork", workId, requestId },
  };
}

/** 結果を全部捨てる。works は準備を済ませた作品として残す */
export function resetPreparations(
  ledger: PreparationLedger,
  works: readonly PreparedWork[] = [],
): PreparationLedger {
  return {
    works: Object.fromEntries(works.map((work) => [work.id, preparationOf(work)])),
    nextRequestId: ledger.nextRequestId,
  };
}

/** キューに残っていない作品の結果を捨てる */
export function prunePreparations(
  ledger: PreparationLedger,
  entries: readonly QueueEntry[],
): PreparationLedger {
  const workIds = new Set(
    entries.flatMap((entry) => (entry.kind === "track" ? [entry.workId] : [])),
  );
  if (Object.keys(ledger.works).every((workId) => workIds.has(workId))) return ledger;
  const works = Object.fromEntries(
    Object.entries(ledger.works).filter(([workId]) => workIds.has(workId)),
  );
  return { ...ledger, works };
}

/** 先回りで準備する作品。次に鳴らす項目が準備前ならその作品。通信エラーだった作品は頼み直さない */
export function prefetchTarget(
  ledger: PreparationLedger,
  upcoming: readonly QueueEntry[],
): string | null {
  for (const entry of upcoming) {
    const resolution = resolveEntry(entry, ledger.works);
    if (resolution.kind === "unplayable") continue;
    if (resolution.kind !== "unprepared" || resolution.failed || entry.kind !== "track") {
      return null;
    }
    return entry.workId;
  }
  return null;
}

export function isPreparing(ledger: PreparationLedger, workId: string): boolean {
  return ledger.works[workId]?.status === "pending";
}

export function preparedWorkOf(ledger: PreparationLedger, workId: string): PreparedWork | null {
  const preparation = ledger.works[workId];
  return preparation?.status === "ready" ? preparation.work : null;
}

/** 鳴らすのに使う事実（状態・構成・トラックの中身）が同じか */
export function hasSamePlaybackFacts(a: PreparedWork, b: PreparedWork): boolean {
  if (a.status !== b.status || a.variants.length !== b.variants.length) return false;
  return a.variants.every((variant, index) => {
    const other = b.variants[index];
    if (!other || other.id !== variant.id || other.tracks.length !== variant.tracks.length) {
      return false;
    }
    return variant.tracks.every((track, trackIndex) => {
      const peer = other.tracks[trackIndex]!;
      return (
        peer.id === track.id &&
        peer.title === track.title &&
        peer.file === track.file &&
        peer.start === track.start &&
        peer.end === track.end &&
        peer.durationSec === track.durationSec
      );
    });
  });
}
