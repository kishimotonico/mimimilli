---
id: TASK-586.3
title: プレイリストの中身を読む API と、展開の読み方をまとめ読みにする
status: Done
assignee: []
created_date: '2026-12-11 09:17'
updated_date: '2026-12-11 13:27'
labels:
  - server
dependencies: []
parent_task_id: TASK-586
ordinal: 769000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
doc-21 の段階2。作品 ID の集合から variants・tracks・probe をまとめて引く読み方を作り、GET /playlists/:id が事実つきで返す。POST /works/expansion も同じ読み方へ乗せ替える（設計の再レビューの N9）。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 GET /playlists/:id が項目ごとに作品・トラックの事実を返し、missing・トラック無し・作品無しが区別できる
- [x] #2 POST /works/expansion が同じ読み方を使い、既存の契約テストの結果が変わらない
- [x] #3 300作品の展開で、DB の問い合わせ数が作品の数に比例しないことをテストで確かめる
- [x] #4 pnpm check && pnpm test が通る
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
WorkReader（core/workExpansion.ts）を real（readWorksFromCatalog。詳細・タグ・構成・probe を900件ごとに各1回）と fixture（readFixtureWorks）に置き、展開とプレイリストの両方が使う。GET /playlists/:id は PlaylistContents（項目に state・work・trackCount・durationSec・track）を返す。state は ok / work_missing / work_error / track_missing / unknown_work。ADR-0053 を実装に合わせた。300作品の展開の SQL 発行数は1作品のときと同じ（tests/real/workBatchRead.test.ts）。

レビュー対応: probe の問い合わせはファイルパス900件ごと（詳細・タグ・構成は作品900件ごと）。テストは期待値を式で書き301作品も確かめ、数えるのは実行回数。まとめ読み=1件ずつの読みの同値テスト、toPlaylistContents の単体テスト、ルート未設定の GET は unknown_work で返す（ADR 追記済み）。
<!-- SECTION:NOTES:END -->
