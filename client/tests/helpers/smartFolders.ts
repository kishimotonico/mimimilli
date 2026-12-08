import { QueryClient } from "@tanstack/react-query";
import { SMART_FOLDER_QUERY_KEYS } from "../../src/entities/smart-folder/queryKeys";
import {
  defaultGroupSort,
  EMPTY_QUERY,
  libraryQuerySchema,
  SMART_FOLDER_TEMPLATES,
  type Condition,
  type LibraryQuery,
  type SmartFolder,
  type SortId,
} from "@mimimilli/shared";
import { createTestQueryClient } from "./render";

/** groupBy を渡したときの値の並びはそのグループ分けの初期値。明示すれば上書きできる */
export function buildSmartFolder(overrides: Partial<SmartFolder> = {}): SmartFolder {
  return {
    id: "sf-00000000-0000-4000-8000-000000000001",
    name: "テスト",
    query: EMPTY_QUERY,
    sort: null,
    groupBy: null,
    groupSort: overrides.groupBy ? defaultGroupSort(overrides.groupBy) : null,
    position: 0,
    createdAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

/** 条件の木を、欄へ寄せた検索条件にする（テストで条件を書く手段） */
export function queryOfCondition(condition: Condition): LibraryQuery {
  return libraryQuerySchema.parse({ ...EMPTY_QUERY, extra: condition });
}

/** 既定の並び（固定でない）。null は既定なし */
export const sortOf = (id: SortId, fixed = false) => ({ id, fixed });

/** 初回起動時に入るテンプレート（サーバーの順） */
export function defaultSmartFolders(): SmartFolder[] {
  return SMART_FOLDER_TEMPLATES.filter((template) => template.seeded).map((template, position) =>
    buildSmartFolder({
      id: template.id,
      name: template.name,
      query: template.query,
      sort: template.sort,
      groupBy: template.groupBy,
      groupSort: template.groupSort,
      position,
    }),
  );
}

/** LibraryNavigationProvider は起動時に先読み済みの一覧を前提にする */
export function seedSmartFolders(
  queryClient: QueryClient,
  items: SmartFolder[] = defaultSmartFolders(),
): void {
  queryClient.setQueryDefaults(SMART_FOLDER_QUERY_KEYS.all(), { staleTime: Infinity });
  queryClient.setQueryData(SMART_FOLDER_QUERY_KEYS.all(), items);
}

/** スマートフォルダー一覧を先読み済みにした QueryClient（LibraryNavigationProvider の前提） */
export function createSmartFolderQueryClient(
  folders: SmartFolder[] = defaultSmartFolders(),
): QueryClient {
  const queryClient = createTestQueryClient();
  seedSmartFolders(queryClient, folders);
  return queryClient;
}
