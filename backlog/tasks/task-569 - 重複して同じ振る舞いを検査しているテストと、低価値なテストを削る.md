---
id: TASK-569
title: 重複して同じ振る舞いを検査しているテストと、低価値なテストを削る
status: To Do
assignee: []
created_date: '2026-12-06 01:38'
updated_date: '2026-12-06 09:22'
labels:
  - test
  - cleanup
dependencies: []
priority: medium
ordinal: 721000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
doc-17 の T1・T2・T3・T6・T7・T11。ページングを real の約210件のライブラリ4つで重複検査（server/tests/worksPagination.test.ts、smartFolders.test.ts:28-31,597-625）。real/dlsite.test.ts（2015行）が dlsiteFetchProduct.test.ts・dlsiteNoImplicitFetch.test.ts と同じ不変条件（カバーの先取り、カバー失敗でも成功、force でも TTL 内は再取得しない、mimimilli.json を変えない）を3〜5重に検査し、純関数の検査も real/ にあり、毎テスト files の SQLite を作る。未登録タブの RJ 編集と除外・元に戻すを scanModal.test.ts:1514-1597・UnregisteredTab.test.tsx・smoke の3層で検査。低価値: textSelection.test.ts、GroupValueList.test.tsx:82、WorkPane.test.tsx:66、tagPrefixColor.test.ts、server tagPrefixes.test.ts:109,125、real/tagPrefixMethods.test.ts、real/tagPrefixSeed.test.ts:36、api.test.ts の URL 写し、scripts/oxlint-plugins.test.mjs、check-layer-boundaries.test.mjs:214（pnpm check の check:boundaries と二重）。fixture と real の同題テスト（RJ リセット、Range が3重）。smoke と unit の同じ「入口がない」検査（library.smoke.spec.ts:429）。詳細と根拠は backlog doc-17（全体レビュー 2026-12-06）
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 作品一覧のページングは1ファイルの contract にまとまり、少数の作品と小さな limit で境界を検査する（既定 limit の検査は1件）
- [ ] #2 DLsite 取得の不変条件はそれぞれ1か所で検査され、純関数の検査は real/ の外にあり、ファイルの SQLite が要らないテストは :memory: を使う
- [ ] #3 未登録タブの中の操作は UnregisteredTab.test.tsx と smoke の通し1本だけが検査し、scanModal.test.ts はタブの切り替え・着地・登録後の遷移だけを持つ
- [ ] #4 上に挙げた低価値なテストが無くなり、api.test.ts はクエリの組み立て・分割送信・応答検証の代表だけを持つ
- [ ] #5 RJ コード変更のリセットは defineContract の1本、Range の意味論は1組だけになる
- [ ] #6 削る前後の pnpm test の実行時間を実装メモに残し、pnpm test と pnpm test:smoke が通る
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
TASK-561 の統合で行番号がずれた: check-layer-boundaries.test.mjs:214 → :241、GroupValueList.test.tsx:82 → :83。features/library の多くは widgets/work-list・widgets/work-detail・features/work-page・entities/library へ移った
<!-- SECTION:NOTES:END -->
