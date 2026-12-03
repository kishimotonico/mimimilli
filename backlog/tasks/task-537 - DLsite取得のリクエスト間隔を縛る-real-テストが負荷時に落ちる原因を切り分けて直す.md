---
id: TASK-537
title: DLsite取得のリクエスト間隔を縛る real テストが負荷時に落ちる原因を切り分けて直す
status: To Do
assignee: []
created_date: '2026-12-02 23:31'
labels:
  - test
  - server
dependencies: []
priority: medium
ordinal: 665000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
server/tests/real/dlsite.test.ts:751 の「DLsite取得はタイトル・タグを自動適用せず…」が、requestIntervalMs: 40 に対して 'request interval: 21ms' で落ちた（2026-12-03、TASK-533 の worktree で pnpm test をホスト高負荷中に実行。直後の再実行では通過。TASK-533 は server を変更していない）。計測はモックの html コールバックで Date.now() を記録しているため、1件目の呼び出しが負荷で遅れると間隔が縮んで見えるだけなのか、スケジューラが間隔を守らない実バグなのかが未確定。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 失敗の原因が、テストの計測の仕方によるものか、スケジューラが間隔を守らない不具合かを、根拠付きで特定している
- [ ] #2 原因に応じて、テストの計測かスケジューラのどちらかを直している（待ち時間を延ばすだけ・リトライ・skip で済ませない）
- [ ] #3 CPU 負荷をかけた状態で該当テストを20回連続実行し、すべて通る
<!-- AC:END -->
