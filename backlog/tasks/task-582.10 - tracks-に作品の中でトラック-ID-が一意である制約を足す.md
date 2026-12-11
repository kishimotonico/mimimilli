---
id: TASK-582.10
title: tracks に作品の中でトラック ID が一意である制約を足す
status: Done
assignee: []
created_date: '2026-12-11 01:16'
updated_date: '2026-12-11 01:22'
labels:
  - player
  - architecture
dependencies: []
parent_task_id: TASK-582
priority: high
ordinal: 757000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
設計レビュー指摘7。キューの項目とこれから作るプレイリストの項目は (workId, trackId) で指すが、catalog の tracks の主キーは (workId, variantId, id) で、作品内の一意は zod の検査にしか無い。プレイリストの項目を永続化する前に DB の制約にする。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 catalog migration で tracks に (work_id, id) の一意インデックスを足す（テストあり）
- [x] #2 同じ作品の別のバージョンに同じトラック ID を入れようとすると、スキャンでメタファイル不正になる経路が変わらず働く
- [x] #3 ADR-0052 のデータモデルの記述に、DB の制約で保証することを1行足す
- [x] #4 pnpm check && pnpm test が通る
<!-- AC:END -->
