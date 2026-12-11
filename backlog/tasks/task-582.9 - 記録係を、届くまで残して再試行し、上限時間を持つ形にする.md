---
id: TASK-582.9
title: 記録係を、届くまで残して再試行し、上限時間を持つ形にする
status: Done
assignee: []
created_date: '2026-12-11 01:16'
updated_date: '2026-12-11 01:31'
labels:
  - player
  - architecture
dependencies: []
parent_task_id: TASK-582
priority: high
ordinal: 756000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
設計レビュー（feat/play-queue）指摘1。記録係が書き込みの失敗を捨て、聴了が1回きりの出来事なので失われうる。続きからを間引かず、fetch に上限時間が無いので1件で列が止まり、flushRecords も上限なしで待つ。作品ごとに未送信の書き込みを持ち、続きからは最新1件に上書き、聴了と最後に再生は届くまで再試行する形にする。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 続きからは作品ごとに最新の1件だけが送られ、古い未送信は捨てられる（単体テスト）
- [x] #2 聴了と最後に再生は、送信に失敗しても残り、再試行で届く（単体テスト）
- [x] #3 1件の送信に上限時間があり、返らない1件で後続が止まらない（単体テスト）
- [x] #4 drain（root 再設定前の flush）に上限時間があり、超えたら残りを持ったまま先へ進む
- [x] #5 pagehide では未送信の書き込みを全部 keepalive で送る
- [x] #6 pnpm check && pnpm test が通る
<!-- AC:END -->
