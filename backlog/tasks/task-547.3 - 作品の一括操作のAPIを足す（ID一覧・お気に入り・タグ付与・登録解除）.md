---
id: TASK-547.3
title: 作品の一括操作のAPIを足す（ID一覧・お気に入り・タグ付与・登録解除）
status: Done
assignee: []
created_date: '2026-12-04 10:49'
updated_date: '2026-12-04 11:28'
labels:
  - server
  - library
dependencies: []
parent_task_id: TASK-547
ordinal: 688000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
一括操作のAPIはすべて作品IDの一覧を受け取る（doc-8）。一覧と同じ条件で作品IDだけを返すAPI、まとめてお気に入りにする／外す、まとめてタグを付ける／外す（外すは元に戻す用）、まとめて登録解除。ADR-0025 の正本変更の契約に従う。既存の単体の操作と処理を共有する。fixture と real の両 adapter を通すテストで意味を縛る。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 一覧と同じ条件・並びで作品IDだけを返すAPIがあり、ページングの有無で件数が変わらない
- [x] #2 作品ID一覧を受け取ってお気に入りの付け外し・タグの付け外し・登録解除をするAPIがある
- [x] #3 既に付いている作品へのタグ付与は変化なしとして扱い、結果で変わった作品IDが分かる（元に戻すで使う）
- [x] #4 fixture と real の両 adapter を通すテストがある
- [x] #5 作品ID一覧を受け取り、対象内でタグごとに付いている件数を返すAPIがある（タグを追加…の「N件に付与済み」用）
<!-- AC:END -->
