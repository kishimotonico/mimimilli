---
id: TASK-582.2
title: 聴了の日時を user DB に持ち、聴了を記録する API を足す
status: Done
assignee: []
created_date: '2026-12-10 17:50'
updated_date: '2026-12-10 18:19'
labels:
  - player
dependencies:
  - TASK-582.1
parent_task_id: TASK-582
priority: high
ordinal: 749000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
ADR-0052 の記録の節。work_states に最後に聴き終えた日時の列（last_completed_at）を足す。聴了を記録する API を足し、同じトランザクションで続きからを消す。再生履歴を消す・書き戻す API に聴了の日時を含める。作品の詳細と一覧の項目で返す。client は API 関数・mutation・キャッシュ更新まで（呼ぶのは TASK-582.4）。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 user migration で last_completed_at 列を足す。既存の行は NULL
- [x] #2 POST /api/works/:id/completion が聴了の日時を今の時刻で書き、同じトランザクションで続きからを NULL にする。作品が無ければ 404
- [x] #3 DELETE・PUT /api/works/:id/play-history の本文に聴了の日時が入り、消すと NULL、書き戻すと元の値に戻る
- [x] #4 Work と一覧の項目が lastCompletedAt: string | null を返す
- [x] #5 real と fixture の両方で、上の挙動を契約テストで確かめる
- [x] #6 client に API 関数と mutation、workCacheUpdates の更新関数がある
- [x] #7 pnpm check && pnpm test が通る
<!-- AC:END -->
