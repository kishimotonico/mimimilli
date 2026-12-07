// スマートフォルダーの行の不変条件（ADR-0040）。shared の smartFolderViolation を縛る。
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ALL_SMART_FOLDER_ID,
  definitionOf,
  EMPTY_QUERY,
  findSmartFolderTemplate,
  smartFolderViolation,
  type SmartFolderViolation,
} from "@mimimilli/shared";

const base = {
  id: "sf-x",
  name: "x",
  query: EMPTY_QUERY,
  sort: null,
  groupBy: null,
  groupSort: null,
};
const all = {
  ...definitionOf(findSmartFolderTemplate(ALL_SMART_FOLDER_ID)!),
  id: ALL_SMART_FOLDER_ID,
};

const fieldOf = (violation: SmartFolderViolation | null) => violation?.field ?? null;

test("グループ分けと値の並びは、どちらも持つか、どちらも持たない", () => {
  const grouped = { groupBy: { kind: "tag" } as const, groupSort: "count-desc" as const };
  assert.equal(smartFolderViolation(base), null);
  assert.equal(smartFolderViolation({ ...base, ...grouped }), null);
  assert.equal(fieldOf(smartFolderViolation({ ...base, groupBy: grouped.groupBy })), "groupSort");
  assert.equal(
    fieldOf(smartFolderViolation({ ...base, groupSort: grouped.groupSort })),
    "groupSort",
  );
});

test("「すべて」の形は、名前・空の条件・グループ分けなし", () => {
  assert.equal(smartFolderViolation(all), null);
  assert.equal(fieldOf(smartFolderViolation({ ...all, name: "全部" })), "name");
  assert.equal(
    fieldOf(smartFolderViolation({ ...all, query: { ...EMPTY_QUERY, error: true } })),
    "query",
  );
  assert.equal(
    fieldOf(smartFolderViolation({ ...all, groupBy: { kind: "tag" }, groupSort: "count-desc" })),
    "groupBy",
  );
});
