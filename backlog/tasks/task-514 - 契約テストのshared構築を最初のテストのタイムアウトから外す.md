---
id: TASK-514
title: 契約テストのshared構築を最初のテストのタイムアウトから外す
status: Done
assignee: []
created_date: '2026-11-20 21:18'
updated_date: '2026-12-03 13:08'
labels: []
dependencies: []
priority: medium
ordinal: 597000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
defineContract(..., { shared: true }) は最初のテストの中でrealアダプタ（DB・マイグレーション・110件seed）を構築するため、その構築時間が最初のテストの30秒タイムアウトに含まれる。pnpm testでclientとserverが同時に走るなどCPU負荷が高いと、worksPagination.test.ts:16 の (real) 版などが timed out after 30000ms で落ちる（TASK-513.8の作業中に1回発生、負荷再現で12本中2本）。masterと同じ仕組みで、ブランチ起因ではない。再現手順とログは調査時のscratchpad（flaky/load-1b.log）。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 shared構築がテスト本体のタイムアウトに含まれず、構築に専用の上限がある
- [x] #2 CPU負荷下（bun test tests --parallel を3並列＋CPU負荷12本）を4ラウンド流してもshared利用の最初のテストがタイムアウトで落ちない
- [x] #3 pnpm check と pnpm test が通る
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
計測: bun test tests --parallel を3並列＋CPU負荷12本。修正前は3本中2本が 30000ms タイムアウト（worksPagination (real)）。修正後は最後の変更（smartFolders の pagedLibrary を shared 化）以降の4ラウンド12本すべて 0 fail。shared 構築は describe 内の beforeAll（上限 120 秒）で、選ばれたテストだけが構築する。
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
shared 構築を、それを使う describe（契約名 (kind)）の beforeAll に閉じ込め、専用の上限 SHARED_BUILD_TIMEOUT_MS を持たせた。名前で絞った実行では使わない shared を構築せず、構築に失敗しても巻き込まれるのはそのテストだけ。smartFolders の pagedLibrary も shared にした。dispose の失敗は残りの後片づけを止めず、すべてのエラーを表示する。負荷下（3並列＋CPU負荷12本）で、修正前は3本中2本がタイムアウトし、修正後は4ラウンド12本すべて通過した。master へ 4566d6f0 でマージ。
<!-- SECTION:FINAL_SUMMARY:END -->
