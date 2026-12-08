// smart-folder entity の API（ADR-0040「HTTP の契約」）。
// 依存方向: shared/api/http のみを参照する。

import { deleteVoid, getParsed, patchParsed, postParsed, putParsed } from "../../shared/api/http";
import {
  smartFolderCountsSchema,
  smartFolderListSchema,
  smartFolderSchema,
  type SmartFolder,
  type SmartFolderCounts,
  type SmartFolderCreate,
  type SmartFolderOrder,
  type SmartFolderPatch,
} from "@mimimilli/shared";

const folderPath = (id: string) => `/smart-folders/${encodeURIComponent(id)}`;

export async function listSmartFolders(options?: { signal?: AbortSignal }): Promise<SmartFolder[]> {
  return getParsed(smartFolderListSchema, "/smart-folders", options);
}

export async function getSmartFolderCounts(options?: {
  signal?: AbortSignal;
}): Promise<SmartFolderCounts> {
  return getParsed(smartFolderCountsSchema, "/smart-folders/counts", options);
}

/** 通常の作成・既定から追加・削除の取り消しのすべてがこの口を通る。id と position を送ると、その行をその位置に作る */
export async function createSmartFolder(data: SmartFolderCreate): Promise<SmartFolder> {
  return postParsed(smartFolderSchema, "/smart-folders", data);
}

/** 全件の順序を置き換える。応答は並べ替え後の一覧 */
export async function reorderSmartFolders(ids: string[]): Promise<SmartFolder[]> {
  return putParsed(smartFolderListSchema, "/smart-folders/order", {
    ids,
  } satisfies SmartFolderOrder);
}

/** 送った列だけを更新する。ほかの列は触らない */
export async function updateSmartFolder(id: string, patch: SmartFolderPatch): Promise<SmartFolder> {
  return patchParsed(smartFolderSchema, folderPath(id), patch);
}

export async function deleteSmartFolder(id: string): Promise<void> {
  await deleteVoid(folderPath(id));
}
