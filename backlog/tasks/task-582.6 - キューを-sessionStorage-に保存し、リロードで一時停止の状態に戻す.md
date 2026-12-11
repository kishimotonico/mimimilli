---
id: TASK-582.6
title: キューを sessionStorage に保存し、リロードで一時停止の状態に戻す
status: Done
assignee: []
created_date: '2026-12-10 17:50'
updated_date: '2026-12-10 19:56'
labels:
  - player
dependencies:
  - TASK-582.4
parent_task_id: TASK-582
priority: medium
ordinal: 753000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
出来事を聞く保存係を足し、キューを sessionStorage にタブごとに2キー（列とリピート／現在位置と秒と保存日時）で書く。起動時に zod で検査して復元し、一時停止で待つ。復元では記録を書かない。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 列とリピートは列が変わったときだけ、現在位置と秒は位置が進むたびに、別のキーへ書かれる
- [x] #2 リロードすると同じキュー・同じ項目・同じ秒で一時停止の状態に戻る（smoke）
- [x] #3 形の合わない値（壊れた JSON、版の違う形）は捨てて空のキューで起動する（単体テスト）
- [x] #4 復元したキューで、たどれなくなった項目は灰色で残り、順が来たら飛ばされる
- [x] #5 復元のときに続きから・最後に再生・聴了のどれも送らない（単体テスト）
- [x] #6 pnpm check && pnpm test と pnpm test:smoke が通る
<!-- AC:END -->
