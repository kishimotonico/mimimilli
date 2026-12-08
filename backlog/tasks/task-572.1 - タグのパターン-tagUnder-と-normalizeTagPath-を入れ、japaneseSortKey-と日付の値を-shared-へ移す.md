---
id: TASK-572.1
title: タグのパターン tagUnder と normalizeTagPath を入れ、japaneseSortKey と日付の値を shared へ移す
status: Done
assignee: []
created_date: '2026-12-07 09:32'
updated_date: '2026-12-08 20:09'
labels:
  - library
  - server
  - shared
dependencies: []
parent_task_id: TASK-572
priority: high
ordinal: 725000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
ADR-0049。依存なし（TASK-572 の最初の子）。画面に見える変化はない。

タグのパターン `path/*` の土台と、後のタスクが使うモジュールの移動。

- shared/src/tagNormalize.ts に `TagPath`（branded 型）と `normalizeTagPath` を置く。normalizeTag の前半にそろえ、最初の `/` で前後に分け、前（最初の段）は trim して小文字、後ろは先頭側だけ trim して末尾の空白は残す（途中の段の空白も残す）。最初の段が空・空の段・最後の段が `*` は不可。先頭が `/` のパス（`/*`・`/aa/*`）は不可。2段目からは大文字小文字を区別する
- 条件の木の述語 `hasPrefix{prefix}`（shared/src/condition.ts）を `tagUnder{path}` に置き換える（互換は持たない）。core（server/src/core/condition.ts）は「タグが path + "/" で始まる」を startsWith で判定。SQL（server/src/adapters/real/conditionSql.ts。今は最初の段しか見ない）は `cond_tags.name >= path + "/" AND cond_tags.name < path + "0"` の範囲比較（BINARY 照合は UTF-8 のバイト順で、0x2F の次が 0x30）。LIKE・substr は使わない
- `tagExists`（conditionSql.ts）は binding を1つしか受けないので `bindings: Array<string | number>` にする
- `normalizeTag` は、最後の段がちょうど `*` 1文字のタグ（`cv/*`・`*`）を正規化できないタグにする（null を返す）。`★*`・`a*b` のように段の一部ならふつうのタグ。こうすると `/*` で終わる文字列は型・URL・画面のどこでもパターンだけを指す
- `japaneseSortKey`（server/src/core/japaneseSortKey.ts）を shared/src/japaneseSortKey.ts へ移す（shared の compareUtf8Bytes だけに頼っている）。server の import を書き換える
- 新しい葉のモジュール shared/src/dateValue.ts を置き、`YEAR_VALUE_PATTERN`（今は shared/src/pseudoTag.ts）・`isYearValue`（今は groupFilter.ts）・`IsoDate`（実在する日付の YYYY-MM-DD の branded 型）と検証を置く。範囲は 1970〜9998 年（範囲の終わりの翌日・年の翌年の1月1日が4桁の年に収まるため）。どこも import しない葉にし、condition.ts・groupFilter.ts（後で libraryQuery.ts）が import する（libraryQuery.ts → condition.ts の循環を避ける）
- 既存のスマートフォルダーの条件で hasPrefix を使うもの（テンプレート・テスト・fixture）は tagUnder に直す
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 core と SQL の契約テストで、tagUnder が深いパス（aa/bb）、途中の段の末尾に空白のあるパス（aa/bb /* が aa/bb /cc に当たる）、path0・path. という名前のタグ、path/ の後ろにサロゲートペアの文字があるタグで同じ結果になる
- [x] #2 normalizeTagPath の単体テストで、最初の段の trim と小文字化、後ろの段の末尾の空白が残ること、先頭が / のパス・空の段・最後の段が * のパスを弾くことを確かめる
- [x] #3 normalizeTag が cv/* と * を null にし、★* と a*b はふつうのタグとして通す
- [x] #4 hasPrefix がコード・テスト・fixture に残っていない
- [x] #5 japaneseSortKey と dateValue が shared にあり、server は shared のものを使っている。dateValue は shared のほかのモジュールを import しない
- [x] #6 pnpm check と pnpm test が通る
<!-- AC:END -->
