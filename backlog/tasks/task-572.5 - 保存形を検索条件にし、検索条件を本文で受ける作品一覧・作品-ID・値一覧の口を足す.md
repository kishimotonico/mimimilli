---
id: TASK-572.5
title: 保存形を検索条件にし、検索条件を本文で受ける作品一覧・作品 ID・値一覧の口を足す
status: Done
assignee: []
created_date: '2026-12-07 09:34'
updated_date: '2026-12-08 20:09'
labels:
  - library
  - server
  - shared
dependencies:
  - TASK-572.4
parent_task_id: TASK-572
priority: high
ordinal: 729000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
ADR-0049。依存: TASK-572.4。画面に見える変化はない（client はまだ旧口を使う）。

保存形を検索条件にし、検索条件を本文で受ける口を server に足す。旧口（/smart-folders/:id/works など）はまだ残す。

DB（user migration）:
- smart_folders を DROP して CREATE し、app_settings の smart_folders_seeded の行を消す（ADR-0040 の前回の移行と同じやり方）。次の起動で既定のビューが入る。行は変換しない（互換の処理は書かない）
- 列: id・name・query_json TEXT NOT NULL（extra を含む）・sort・sort_fixed INTEGER NOT NULL DEFAULT 0・group_by_json・group_sort・position・created_at。CHECK (sort_fixed = 0 OR sort IS NOT NULL)
- 読み出しは保存と同じスキーマ（libraryQuerySchema、normalizeQuery を通す）で厳密に読む

shared:
- smartFolder.ts の condition を query: libraryQuerySchema に、sort を { id: SortId; fixed: boolean } | null（null は既定なし）にする。「すべて」の不変条件は「名前固定・条件空・グループ分けなし」で、ソート非 null の条件は外す。showsCount は !isEmptyQuery(query) && groupBy === null
- library.ts に INITIAL_SORT = "added-desc"
- smartFolderTemplates.ts を検索条件で書き直す: recent は lastPlayed: {kind: "exists"}・{id: "last-played", fixed: false}、added は added: {kind: "within", days: 30}・{id: "added-desc", fixed: false}、fav は bookmarked: true、error は error: true、random は {id: "random", fixed: true}、by-series は {id: "title-asc", fixed: false}、all とほかは sort null

API:
| 口 | 本文 |
| POST /api/library/works | { query, group?, sort, seed?, page?, limit?, scanRecord?, scanChange? } |
| POST /api/library/work-ids | { query, group?, sort, seed? } |
| POST /api/library/groups | { query, group?, groupBy, groupSort } |
- query は libraryQuerySchema で検証。group は { by: GroupBy, value } で normalizeGroupValue で検証して queryToCondition に渡す。木を作るのは shared の queryToCondition 1か所で、route は呼ぶだけ（ADR-0008）
- limit: 0 は件数（total）だけを返す
- random に seed が要る規則と、未知のキーを弾く規則（shared/src/smartFolderRequests.ts）は残す
- 定義の CRUD・並べ替え・件数の口は今のまま、本文の condition が query に、sort が { id, fixed } | null に替わる
- 値一覧の応答の各値に検索用のキー（groupValues.ts の search_key と同じ値）を足す。groupBy: tag の応答には、パスごとの作品数（cv/* に当たる作品の数。同じ作品が複数の cv タグを持つので client で足さない）を足す
- アダプタの口（queryWorks・groupWorks・countByConditions）は木を受けたまま変えない
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 migration のテストで、旧形の smart_folders が新しい列と CHECK で作り直され、smart_folders_seeded が消え、起動の初期化で既定のビューがテンプレートどおりに入る
- [x] #2 POST /api/library/works・work-ids・groups が、extra を含む検索条件と選んだ値で旧口と同じ作品・件数を返すことを route のテストで確かめる
- [x] #3 limit: 0 で total だけが返る
- [x] #4 定義の作成・更新が query と sort {id, fixed} を受け、sort_fixed が 1 で sort が null の本文と、検証を通らない query が 400 になる
- [x] #5 値一覧の応答に各値の検索用のキーがあり、groupBy: tag ではパスごとの作品数が複数の同じ prefix のタグを持つ作品を1回だけ数える
- [x] #6 pnpm check と pnpm test が通る
<!-- AC:END -->













## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
値一覧の「検索用のキー」は新しいフィールドを足さず、既存の GroupValueItem.sortKey（tag は tags.search_key、prefix は value_sort_key、年は年そのもの）を使う。client の型合わせはこのタスクで最小限行い、旧口のまま画面を動かす（統合ブランチの途中も check を通す）。
<!-- SECTION:NOTES:END -->
